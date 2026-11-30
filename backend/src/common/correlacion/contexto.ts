import { AsyncLocalStorage } from 'async_hooks';
import { randomBytes, randomUUID } from 'crypto';

/**
 * Correlación de extremo a extremo: el id de la petición (X-Correlation-Id) viaja por el contexto asíncrono
 * para que los logs, la BD (outbox), RabbitMQ y las llamadas a Booking lo compartan sin pasarlo por parámetro.
 */
const almacen = new AsyncLocalStorage<{ id: string }>();

/** Mismo formato que acepta el middleware HTTP. */
export const CORRELACION_VALIDA = /^[A-Za-z0-9._:-]{4,64}$/;
const TRACEPARENT = /^00-([0-9a-f]{32})-[0-9a-f]{16}-[0-9a-f]{2}$/;

export function ejecutarConCorrelacion<T>(id: string, fn: () => T): T {
  return almacen.run({ id }, fn);
}

export function correlacionActual(): string | undefined {
  return almacen.getStore()?.id;
}

/** Elige el id de una petición: X-Correlation-Id válido > trace-id del traceparent (W3C) > UUID nuevo. */
export function correlacionDeCabeceras(correlacion: string | undefined, traceparent: string | undefined): string {
  if (correlacion && CORRELACION_VALIDA.test(correlacion)) return correlacion;
  const traza = traceparent ? TRACEPARENT.exec(traceparent)?.[1] : undefined;
  if (traza && !/^0+$/.test(traza)) return traza;
  return randomUUID();
}

/**
 * Cabeceras para llamadas salientes (Booking). Vacío fuera de una petición. Si el id es un UUID (o 32 hex) se añade
 * un `traceparent` W3C cuyo trace-id es ese mismo valor sin guiones, así el rastro se une con herramientas de trazas.
 */
export function cabecerasCorrelacion(): Record<string, string> {
  const id = correlacionActual();
  if (!id) return {};
  const traza = id.replace(/-/g, '');
  const cabeceras: Record<string, string> = { 'x-correlation-id': id };
  if (/^[0-9a-f]{32}$/.test(traza) && !/^0+$/.test(traza)) cabeceras.traceparent = `00-${traza}-${randomBytes(8).toString('hex')}-01`;
  return cabeceras;
}
