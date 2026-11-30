import { Consulta, DbService } from '../../database/db.service';
import { ProblemException } from '../problem/problem';

/**
 * Marca de "recurso ya confirmado" en la fila de idempotencia. Se escribe en `respuesta` mientras `estado_http`
 * sigue NULL y dentro de la MISMA transacción que crea el recurso: o se confirman ambos o ninguno. Así, si falla
 * el guardado de la respuesta o muere el proceso, el reintento reconstruye la respuesta en vez de volver a crear.
 */
export interface RecursoCreado {
  recurso_creado: string;
  /** Lo lee GET /alojamientos/orders?idempotency_key= */
  external_order_id: string;
}

/** Id del recurso que una ejecución anterior de esta clave dejó confirmado sin llegar a guardar la respuesta. */
export async function recursoYaCreado(db: DbService, propietario: string, clave: string, operacion: string): Promise<string | null> {
  const fila = await db.uno<{ id: string | null }>(
    `SELECT respuesta->>'recurso_creado' AS id FROM idempotencia
      WHERE propietario = $1 AND clave = $2 AND operacion = $3 AND estado_http IS NULL`,
    [propietario, clave, operacion],
  );
  return fila?.id ?? null;
}

/** Llamar dentro de la transacción de negocio. Si otra ejecución ya marcó la clave, lanza y la transacción se deshace. */
export async function marcarRecurso(q: Consulta, propietario: string, clave: string, recurso: RecursoCreado): Promise<void> {
  const marcada = await q(
    `UPDATE idempotencia SET respuesta = $3::jsonb
      WHERE propietario = $1 AND clave = $2 AND estado_http IS NULL AND respuesta IS NULL RETURNING clave`,
    [propietario, clave, JSON.stringify(recurso)],
  );
  if (!marcada.length) {
    throw new ProblemException(409, 'IDEMPOTENCY_IN_PROGRESS', 'La petición con esta Idempotency-Key aún se está procesando', undefined, 1);
  }
}
