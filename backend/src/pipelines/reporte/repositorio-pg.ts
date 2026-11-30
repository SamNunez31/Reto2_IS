import { Rechazo } from './calidad';
import { Publicador, Repositorio, ResumenCorrida } from './pipeline';
import { FilaReporte } from './transformar';

/** Lo mínimo que se usa de `pg.Pool` (así se prueba sin base de datos). */
export interface PoolMinimo {
  connect(): Promise<{ query(sql: string, params?: unknown[]): Promise<unknown>; release(): void }>;
  query(sql: string, params?: unknown[]): Promise<unknown>;
}

export const TIPO_EVENTO_PIPELINE = 'pipeline.reporte.completado';

/** Carga atómica e idempotente: repetir la corrida deja el mismo reporte. La tabla refleja solo la última corrida. */
export function crearRepositorioPg(pool: PoolMinimo): Repositorio {
  return {
    async cargar(corridaId: string, filas: FilaReporte[], rechazos: Rechazo[]): Promise<void> {
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        for (const f of filas) {
          await c.query(
            `INSERT INTO pipeline_ocupacion (alojamiento_codigo, nombre, ciudad, reservas, noches, ingresos, reservas_booking, reservas_directas, reservas_canceladas, corrida_id, generado_en)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, now())
             ON CONFLICT (alojamiento_codigo) DO UPDATE SET nombre = EXCLUDED.nombre, ciudad = EXCLUDED.ciudad, reservas = EXCLUDED.reservas,
               noches = EXCLUDED.noches, ingresos = EXCLUDED.ingresos, reservas_booking = EXCLUDED.reservas_booking,
               reservas_directas = EXCLUDED.reservas_directas, reservas_canceladas = EXCLUDED.reservas_canceladas,
               corrida_id = EXCLUDED.corrida_id, generado_en = now()`,
            [f.alojamiento_codigo, f.nombre, f.ciudad, f.reservas, f.noches, f.ingresos, f.reservas_booking, f.reservas_directas, f.reservas_canceladas, corridaId],
          );
        }
        await c.query('DELETE FROM pipeline_ocupacion WHERE corrida_id <> $1', [corridaId]);
        for (const r of rechazos) {
          await c.query(
            `INSERT INTO pipeline_dead_letter (fuente, clave, razon, registro, corrida_id)
             VALUES ($1,$2,$3,$4::jsonb,$5)
             ON CONFLICT (fuente, clave, razon) DO UPDATE SET registro = EXCLUDED.registro, corrida_id = EXCLUDED.corrida_id,
               veces = pipeline_dead_letter.veces + 1, visto_en = now()`,
            [r.fuente, r.clave, r.razon, JSON.stringify(r.registro), corridaId],
          );
        }
        await c.query('COMMIT');
      } catch (e) {
        await c.query('ROLLBACK');
        throw e;
      } finally {
        c.release();
      }
    },
  };
}

/** El evento sale por el outbox, igual que los de reservas: el job lo publica a `posada.eventos` con reintentos y DLQ. */
export function crearPublicadorPg(pool: PoolMinimo): Publicador {
  return {
    async completado(resumen: ResumenCorrida): Promise<void> {
      await pool.query(
        `INSERT INTO evento_outbox (tipo, agregado, agregado_id, correlacion_id, payload) VALUES ($1,$2,$3,$4,$5::jsonb)`,
        [TIPO_EVENTO_PIPELINE, 'reporte', resumen.corrida_id, resumen.corrida_id, JSON.stringify(resumen)],
      );
    },
  };
}
