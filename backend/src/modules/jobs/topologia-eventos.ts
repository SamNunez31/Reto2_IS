/**
 * Topología de RabbitMQ de Posada EC (S5-S6: exchange, colas, DLQ, reintentos).
 *
 * La comparten los DOS lados: quien publica (la API, rol integration/monolito) y quien consume
 * (el worker). Ambos declaran las mismas colas con los mismos parámetros, así un evento publicado
 * mientras el worker está apagado se acumula en su cola y no se pierde.
 *
 *   outbox ──publica──► posada.eventos (topic) ──clave──► q.posada.<consumidor> ──► worker
 *                                                              │ falla (intentos < MAX)
 *                                                              ▼
 *                      posada.eventos.dlx (direct) ──► q.posada.<c>.retry (TTL) ──► vuelve a q.posada.<c>
 *                                                              │ falla (intentos >= MAX) o mensaje ilegible
 *                                                              ▼
 *                      posada.eventos.dlx (direct) ──► q.posada.<c>.dlq  (se revisa a mano)
 */

/** Exchange principal: tipo topic, la clave de enrutamiento es el `tipo` del evento (ReservaCancelada...). */
export const EXCHANGE_EVENTOS = 'posada.eventos';

/** Exchange de reintentos y de mensajes muertos (dead letter): tipo direct. */
export const EXCHANGE_DLX = 'posada.eventos.dlx';

/** Intentos totales por mensaje antes de mandarlo a la DLQ (el primero cuenta). */
export const MAX_INTENTOS = 3;

/** Espera fija antes de reintentar un mensaje que falló. */
export const ESPERA_REINTENTO_MS = 10_000;

/** Mensajes sin confirmar que un consumidor puede tener a la vez. */
export const PREFETCH = 10;

export interface DefConsumidor {
  /** Identifica al consumidor y da nombre a sus colas. */
  readonly nombre: string;
  /** Claves de enrutamiento a las que se suscribe ('#' = todos los eventos). */
  readonly claves: readonly string[];
}

/** Tipos de evento que emite la base de datos (triggers fn_emitir_evento, ver database/01_esquema.sql §11). */
export const TIPOS_RESERVA = [
  'ReservaCreada',
  'ReservaConfirmada',
  'ReservaCancelada',
  'ReservaRechazada',
  'ReservaExpirada',
  'EstanciaCompletada',
] as const;

/** Un consumidor = una cola propia: cada uno recibe su copia de los eventos que le interesan. */
export const CONSUMIDORES: readonly DefConsumidor[] = [
  { nombre: 'auditoria', claves: ['#'] },
  { nombre: 'notificaciones', claves: TIPOS_RESERVA },
  // StockGrpcService (sincroniza el cupo con Booking) consume de aqui; corre dentro del servicio que publica (integration o monolito)
  { nombre: 'stock', claves: TIPOS_RESERVA },
];

export const cola = (nombre: string): string => `q.posada.${nombre}`;
export const colaReintento = (nombre: string): string => `${cola(nombre)}.retry`;
export const colaMuerta = (nombre: string): string => `${cola(nombre)}.dlq`;
export const claveReintento = (nombre: string): string => `${nombre}.retry`;
export const claveMuerta = (nombre: string): string => `${nombre}.dlq`;
