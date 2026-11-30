import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { DataSource, QueryRunner } from 'typeorm';
import { correlacionActual } from '../common/correlacion/contexto';

/** Ejecuta SQL parametrizado ($1, $2...) dentro de una conexión o transacción. */
export type Consulta = <T>(sql: string, params?: unknown[]) => Promise<T[]>;

// 31 con evento_procesado (10_evento_procesado.sql). 25 base + cotizacion_v2 y orden_v2 (04) + contrato_promociones (05_v2_checkin.sql) = 28; + cliente_v2 (06) = 29; + habitacion (07) = 30.
// Se aceptan todas para poder desplegar la imagen antes o después de ejecutar cada migración sin que el servicio se niegue a arrancar.
export const TABLAS_ESPERADAS = 31;
// 32 y 33: BD con migracion_pipeline_reporte.sql aplicada (añade pipeline_ocupacion y pipeline_dead_letter).
export const TABLAS_ACEPTADAS: readonly number[] = [28, 29, 30, 31, 32, 33];

/**
 * Acceso a datos: SQL parametrizado sobre el DataSource de TypeORM.
 * La lógica crítica vive en la BD (funciones fn_* y vistas v_*); aquí solo se invocan.
 */
@Injectable()
export class DbService implements OnApplicationBootstrap {
  private readonly logger = new Logger(DbService.name);

  constructor(private readonly dataSource: DataSource) {}

  /** Filas devueltas por la consulta (SELECT, o INSERT/UPDATE/DELETE ... RETURNING). */
  async query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
    const qr = this.dataSource.createQueryRunner();
    try {
      return await this.ejecutar<T>(qr, sql, params);
    } finally {
      await qr.release();
    }
  }

  /** Primera fila o null. */
  async uno<T>(sql: string, params: unknown[] = []): Promise<T | null> {
    const filas = await this.query<T>(sql, params);
    return filas[0] ?? null;
  }

  /** Ejecuta `trabajo` en una transacción; si lanza, hace ROLLBACK. */
  async transaccion<R>(trabajo: (q: Consulta) => Promise<R>): Promise<R> {
    const qr = this.dataSource.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();
    try {
      await this.marcarTraza(qr);
      const resultado = await trabajo(<T>(sql: string, params: unknown[] = []) => this.ejecutar<T>(qr, sql, params));
      await qr.commitTransaction();
      return resultado;
    } catch (e) {
      await qr.rollbackTransaction();
      throw e;
    } finally {
      await qr.release();
    }
  }

  /** Ejecuta `trabajo` y SIEMPRE deshace los cambios (simulaciones, p. ej. previsualizar una cancelación). */
  async simular<R>(trabajo: (q: Consulta) => Promise<R>): Promise<R> {
    const qr = this.dataSource.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();
    try {
      await this.marcarTraza(qr);
      return await trabajo(<T>(sql: string, params: unknown[] = []) => this.ejecutar<T>(qr, sql, params));
    } finally {
      await qr.rollbackTransaction();
      await qr.release();
    }
  }

  /**
   * Deja el id de la petición en la transacción (`app.traza_id`, solo durante ella) para que el trigger del outbox lo guarde
   * en cada evento que se escriba. Sin petición activa (jobs, scripts) no hace nada.
   */
  private async marcarTraza(qr: QueryRunner): Promise<void> {
    const id = correlacionActual();
    if (id) await qr.query(`SELECT set_config('app.traza_id', $1, true)`, [id]);
  }

  private async ejecutar<T>(qr: QueryRunner, sql: string, params: unknown[]): Promise<T[]> {
    const r = await qr.query(sql, params, true);
    return (r.records ?? []) as T[];
  }

  /** Verificación de arranque: el schema booking debe tener las 25 tablas. */
  async onApplicationBootstrap(): Promise<void> {
    const fila = await this.uno<{ n: number }>(
      `SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'booking' AND table_type = 'BASE TABLE'`,
    );
    if (!fila || !TABLAS_ACEPTADAS.includes(fila.n)) {
      const msg = `La BD tiene ${fila?.n ?? 0} tablas en booking (se esperaban ${TABLAS_ESPERADAS}). Si aún existen las tablas aeropuerto y alojamiento_aeropuerto, ejecuta database/migracion_sin_aeropuertos.sql; si aún existe la tabla reporte, ejecuta database/migracion_admin_dueno.sql y database/migracion_sin_reportes.sql; si aún existe alojamiento_codigo, ejecuta antes database/migracion_codigo_en_alojamiento.sql; si faltan las tablas de integración, ejecuta 03_integracion.sql; si faltan cotizacion_v2 y orden_v2, ejecuta 04_v2_integracion.sql; si falta contrato_promociones, ejecuta 05_v2_checkin.sql (y luego 06_v2_clientes_checkin.sql y 07_habitaciones_checkout.sql); si falta evento_procesado, ejecuta 10_evento_procesado.sql.`;
      this.logger.error(msg);
      throw new Error(msg);
    }
    this.logger.log(`BD verificada: ${fila.n} tablas en el schema booking`);
  }
}
