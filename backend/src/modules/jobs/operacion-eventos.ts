import { Injectable } from '@nestjs/common';
import { logJson } from '../../common/logging/log-json';
import { fijarGauge } from '../../common/metricas/metricas';
import { noEncontrado, ProblemException } from '../../common/problem/problem';
import { DbService } from '../../database/db.service';
import { BusEventos, ErrorBrokerNoDisponible } from './bus-eventos';
import { CONSUMIDORES, colaMuerta } from './topologia-eventos';

export interface EstadoEventos {
  outbox: { pendientes: number; fallidos: number };
  broker_disponible: boolean;
  dlq: { consumidor: string; cola: string; mensajes: number }[];
}

/**
 * Operación del flujo de eventos para el ADMIN: ver cuánto hay pendiente, en cuarentena o en las DLQ,
 * reprocesar una DLQ y reactivar los eventos que el outbox puso en cuarentena. También alimenta las métricas
 * y escribe los logs de error que sirven de alerta (la notificación real es una regla de Azure Monitor sobre ese log).
 */
@Injectable()
export class OperacionEventos {
  constructor(
    private readonly db: DbService,
    private readonly bus: BusEventos,
  ) {}

  async estado(): Promise<EstadoEventos> {
    const outbox = await this.contarOutbox();
    try {
      const mensajes = await this.bus.mensajesEnDlq();
      return {
        outbox,
        broker_disponible: true,
        dlq: CONSUMIDORES.map((c) => ({ consumidor: c.nombre, cola: colaMuerta(c.nombre), mensajes: mensajes[c.nombre] ?? 0 })),
      };
    } catch (e) {
      if (!(e instanceof ErrorBrokerNoDisponible)) throw e;
      return { outbox, broker_disponible: false, dlq: [] };
    }
  }

  /** Saca de cuarentena los eventos que el job dejó de publicar y reinicia su conteo de intentos. */
  async reactivarOutbox(usuarioId: string): Promise<{ reactivados: number }> {
    const filas = await this.db.query(
      `UPDATE evento_outbox SET fallido_en = NULL, intentos_publicacion = 0 WHERE fallido_en IS NOT NULL RETURNING id`,
    );
    this.auditar(usuarioId, 'outbox_reactivado', { reactivados: filas.length });
    return { reactivados: filas.length };
  }

  /** Devuelve hasta `limite` mensajes de la DLQ de un consumidor a su cola principal. */
  async reprocesarDlq(consumidor: string, limite: number, usuarioId: string): Promise<{ consumidor: string; reprocesados: number; restantes: number }> {
    if (!CONSUMIDORES.some((c) => c.nombre === consumidor)) {
      throw noEncontrado(`Consumidor desconocido. Disponibles: ${CONSUMIDORES.map((c) => c.nombre).join(', ')}`);
    }
    try {
      const r = await this.bus.reprocesarDlq(consumidor, limite);
      this.auditar(usuarioId, 'dlq_reprocesada', { consumidor, ...r });
      return { consumidor, ...r };
    } catch (e) {
      if (e instanceof ErrorBrokerNoDisponible) throw new ProblemException(503, 'INTERNAL_ERROR', 'RabbitMQ no está disponible; inténtalo de nuevo en unos minutos');
      throw e;
    }
  }

  /** Corre cada minuto: actualiza los gauges y escribe un log de error por cada DLQ con mensajes y por el outbox en cuarentena. */
  async vigilar(): Promise<void> {
    const e = await this.estado();
    fijarGauge('posada_outbox_pendientes', {}, e.outbox.pendientes);
    fijarGauge('posada_outbox_fallidos', {}, e.outbox.fallidos);
    if (e.outbox.fallidos > 0) logJson('error', 'outbox_con_fallidos', { fallidos: e.outbox.fallidos, accion: 'POST /api/v1/admin/events/outbox/retry' });
    for (const d of e.dlq) {
      fijarGauge('posada_dlq_mensajes', { consumidor: d.consumidor }, d.mensajes);
      if (d.mensajes > 0) logJson('error', 'dlq_con_mensajes', { cola: d.cola, mensajes: d.mensajes, accion: `POST /api/v1/admin/events/dlq/${d.consumidor}/replay` });
    }
  }

  private async contarOutbox(): Promise<EstadoEventos['outbox']> {
    const f = await this.db.uno<{ pendientes: number; fallidos: number }>(
      `SELECT (SELECT count(*) FROM evento_outbox WHERE publicado_en IS NULL AND fallido_en IS NULL)::int AS pendientes,
              (SELECT count(*) FROM evento_outbox WHERE fallido_en IS NOT NULL)::int AS fallidos`,
    );
    return { pendientes: f?.pendientes ?? 0, fallidos: f?.fallidos ?? 0 };
  }

  private auditar(usuarioId: string, evento: string, campos: Record<string, unknown>): void {
    logJson('info', 'auditoria', { evento: 'operacion_critica', operacion: evento, usuario_id: usuarioId, ...campos });
  }
}
