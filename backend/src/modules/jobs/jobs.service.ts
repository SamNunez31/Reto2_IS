import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { logJson } from '../../common/logging/log-json';
import { noEncontrado } from '../../common/problem/problem';
import { Consulta, DbService } from '../../database/db.service';
import { NotificadorCheckin } from '../integracion/notificador-checkin';
import { NotificadorCheckout } from '../integracion/notificador-checkout';
import { BusEventos, esErrorDeInfraestructura, EventoNegocio } from './bus-eventos';
import { OperacionEventos } from './operacion-eventos';

export const JOBS = ['completar-estancias', 'publicar-outbox', 'purgar-idempotencia', 'notificar-checkin'] as const;
export type NombreJob = (typeof JOBS)[number];

/** Llave numérica de pg_try_advisory_xact_lock por job (evita que dos instancias lo corran a la vez). */
const LLAVE: Record<NombreJob, number> = {
  'completar-estancias': 71002,
  'publicar-outbox': 71003,
  'purgar-idempotencia': 71004,
  'notificar-checkin': 71005,
};

/** Intentos de publicación por evento antes de la cuarentena (OUTBOX_MAX_INTENTOS; ausente o inválido = 5). */
export function maxIntentosOutbox(): number {
  const n = Number(process.env.OUTBOX_MAX_INTENTOS);
  return Number.isInteger(n) && n >= 1 ? n : 5;
}

export interface ResultadoJob {
  job: NombreJob;
  ejecutado: boolean;
  afectados: number;
}

/**
 * Jobs periódicos. Cada uno corre dentro de una transacción con pg_try_advisory_xact_lock:
 * si otra instancia ya lo tiene, se salta. (Se usa la variante "xact" porque el pooler de
 * Supabase en modo transacción no conserva bloqueos de sesión.)
 */
@Injectable()
export class JobsService {
  private readonly habilitados: boolean;

  constructor(
    private readonly db: DbService,
    private readonly bus: BusEventos,
    private readonly checkin: NotificadorCheckin,
    private readonly checkout: NotificadorCheckout,
    private readonly operacion: OperacionEventos,
    config: ConfigService,
  ) {
    // Reto 2: los jobs (outbox, completar estancias) solo corren en el servicio de integración o en el monolito
    const rol = (process.env.SERVICE_ROLE ?? '').trim().toLowerCase();
    this.habilitados = config.get<string>('JOBS_ENABLED') !== 'false' && (rol === '' || rol === 'all' || rol === 'integration');
  }

  @Cron(CronExpression.EVERY_HOUR)
  completarProgramado(): Promise<void> {
    return this.programado('completar-estancias');
  }

  @Cron(CronExpression.EVERY_5_SECONDS)
  outboxProgramado(): Promise<void> {
    return this.programado('publicar-outbox');
  }

  @Cron(CronExpression.EVERY_30_SECONDS)
  checkinProgramado(): Promise<void> {
    return this.programado('notificar-checkin');
  }

  /** Alerta de la DLQ y del outbox en cuarentena: solo lee y registra (gauges y logs de error), por eso no necesita bloqueo. */
  @Cron(CronExpression.EVERY_MINUTE)
  async vigilanciaProgramada(): Promise<void> {
    if (!this.habilitados) return;
    try {
      await this.operacion.vigilar();
    } catch (e) {
      logJson('error', 'vigilancia_eventos_fallida', { error: e instanceof Error ? e.message : String(e) });
    }
  }

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  purgaProgramada(): Promise<void> {
    return this.programado('purgar-idempotencia');
  }

  /** Ejecución manual (panel admin). */
  async ejecutar(nombre: string): Promise<ResultadoJob> {
    if (!(JOBS as readonly string[]).includes(nombre)) throw noEncontrado(`Job desconocido. Disponibles: ${JOBS.join(', ')}`);
    return this.correr(nombre as NombreJob);
  }

  private async programado(nombre: NombreJob): Promise<void> {
    if (!this.habilitados) return;
    try {
      const r = await this.correr(nombre);
      if (r.afectados > 0) logJson('info', 'job', { ...r });
    } catch (e) {
      logJson('error', 'job_fallido', { job: nombre, error: e instanceof Error ? e.message : String(e) });
    }
  }

  private correr(nombre: NombreJob): Promise<ResultadoJob> {
    return this.db.transaccion(async (q) => {
      const [{ ok }] = await q<{ ok: boolean }>(`SELECT pg_try_advisory_xact_lock($1) AS ok`, [LLAVE[nombre]]);
      if (!ok) return { job: nombre, ejecutado: false, afectados: 0 };
      const afectados = await this.trabajo(nombre, q);
      return { job: nombre, ejecutado: true, afectados };
    });
  }

  private async trabajo(nombre: NombreJob, q: Consulta): Promise<number> {
    switch (nombre) {
      case 'completar-estancias':
        return (await q<{ n: number }>(`SELECT fn_completar_estancias() AS n`))[0].n;
      case 'purgar-idempotencia':
        return (await q(`DELETE FROM idempotencia WHERE creado_en < now() - interval '24 hours' RETURNING clave`)).length;
      case 'publicar-outbox':
        return this.publicarOutbox(q);
      case 'notificar-checkin':
        return this.checkin.reintentarPendientes(); // el check-out ya no se avisa a Booking
    }
  }

  /**
   * Outbox: lee eventos pendientes (sin cuarentena), los entrega al bus y marca publicado_en (misma transacción).
   * Cada evento se juzga por separado: los que salen se marcan aunque otro falle. Al que falla por culpa propia
   * (el broker lo rechaza) se le cuenta un intento y, al llegar al tope, queda en cuarentena (fallido_en).
   * Los fallos del broker (caído, sin confirmar) no gastan intentos; si por eso no sale ninguno, se lanza el error
   * y el lote queda pendiente para la siguiente corrida.
   */
  private async publicarOutbox(q: Consulta): Promise<number> {
    const eventos = await q<EventoNegocio>(
      `SELECT id, tipo, agregado, agregado_id, correlacion_id, traza_id, payload, created_at
         FROM evento_outbox WHERE publicado_en IS NULL AND fallido_en IS NULL ORDER BY id LIMIT 100 FOR UPDATE SKIP LOCKED`,
    );
    if (!eventos.length) return 0;
    const resultados = await Promise.allSettled(eventos.map((e) => this.bus.publicar(e)));
    const publicados: number[] = [];
    const propios: { id: number; error: string }[] = [];
    let infra: unknown;
    resultados.forEach((r, i) => {
      if (r.status === 'fulfilled') publicados.push(eventos[i].id);
      else if (esErrorDeInfraestructura(r.reason)) infra ??= r.reason;
      else propios.push({ id: eventos[i].id, error: (r.reason instanceof Error ? r.reason.message : String(r.reason)).slice(0, 500) });
    });
    if (!publicados.length && !propios.length) throw infra; // solo infraestructura: nada que guardar, el lote sigue pendiente
    if (publicados.length) await q(`UPDATE evento_outbox SET publicado_en = now() WHERE id = ANY($1::bigint[])`, [publicados]);
    const tope = maxIntentosOutbox();
    for (const f of propios) {
      await q(
        `UPDATE evento_outbox
            SET intentos_publicacion = intentos_publicacion + 1, ultimo_error = $2,
                fallido_en = CASE WHEN intentos_publicacion + 1 >= $3 THEN now() END
          WHERE id = $1`,
        [f.id, f.error, tope],
      );
      logJson('warn', 'outbox_evento_fallido', { evento_id: f.id, error: f.error, tope });
    }
    return publicados.length;
  }
}
