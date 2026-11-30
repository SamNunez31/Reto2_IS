import { BrokenCircuitError, BulkheadRejectedError, CircuitState, SamplingBreaker, bulkhead, circuitBreaker, handleAll, wrap } from 'cockatiel';
import { logJson } from '../logging/log-json';

/** Parámetros del breaker y del bulkhead hacia Booking (todos con variable de entorno; inválida o ausente = valor por defecto). */
export interface ConfigResiliencia {
  /** Fracción de fallos en la ventana (0-1) que abre el breaker. */
  umbral: number;
  ventanaMs: number;
  /** Llamadas por segundo mínimas en la ventana para que el breaker pueda abrirse (evita abrir con una sola llamada). */
  minRps: number;
  /** Tiempo abierto antes de dejar pasar una llamada de prueba (semiabierto). */
  semiabiertoMs: number;
  bulkheadMax: number;
  bulkheadCola: number;
}

export type EstadoBreaker = 'cerrado' | 'abierto' | 'semiabierto';

export interface ResilienciaBooking {
  /**
   * Ejecuta una llamada a Booking dentro del bulkhead y el breaker. Si `esFallo(resultado)` es true, el breaker la cuenta
   * como fallo pero el resultado se devuelve igual al llamador. Una excepción cuenta como fallo y se relanza.
   */
  ejecutar<T>(fn: () => Promise<T>, opciones?: { esFallo?: (resultado: T) => boolean }): Promise<T>;
  readonly estado: EstadoBreaker;
  readonly abierto: boolean;
}

const POR_DEFECTO: ConfigResiliencia = { umbral: 0.5, ventanaMs: 30_000, minRps: 0.1, semiabiertoMs: 30_000, bulkheadMax: 10, bulkheadCola: 50 };

function numero(valor: string | undefined, defecto: number, permiteCero = false): number {
  if (valor === undefined || valor.trim() === '') return defecto;
  const n = Number(valor);
  if (!Number.isFinite(n) || n < 0 || (n === 0 && !permiteCero)) return defecto;
  return n;
}

export function configDesdeEntorno(env: NodeJS.ProcessEnv = process.env): ConfigResiliencia {
  return {
    umbral: numero(env.BOOKING_BREAKER_UMBRAL, POR_DEFECTO.umbral),
    ventanaMs: numero(env.BOOKING_BREAKER_VENTANA_MS, POR_DEFECTO.ventanaMs),
    minRps: numero(env.BOOKING_BREAKER_MIN_RPS, POR_DEFECTO.minRps),
    semiabiertoMs: numero(env.BOOKING_BREAKER_SEMIABIERTO_MS, POR_DEFECTO.semiabiertoMs),
    bulkheadMax: numero(env.BOOKING_BULKHEAD_MAX, POR_DEFECTO.bulkheadMax),
    bulkheadCola: numero(env.BOOKING_BULKHEAD_COLA, POR_DEFECTO.bulkheadCola, true),
  };
}

/** Espera exponencial con jitter ("equal jitter"): un entero entre la mitad y el total de `baseMs * 2^(intento-1)`. */
export function esperaConJitter(intento: number, baseMs: number, aleatorio: () => number = Math.random): number {
  const tope = baseMs * 2 ** (intento - 1);
  return Math.floor(tope / 2 + aleatorio() * (tope / 2));
}

export function esCircuitoAbierto(e: unknown): boolean {
  return e instanceof BrokenCircuitError;
}

export function esBulkheadLleno(e: unknown): boolean {
  return e instanceof BulkheadRejectedError;
}

/** Resultado que el llamador marcó como fallo: viaja como excepción dentro del breaker y se devuelve intacto afuera. */
class ResultadoFallido<T> extends Error {
  constructor(readonly resultado: T) {
    super('resultado marcado como fallo');
  }
}

const NOMBRE_ESTADO: Record<number, EstadoBreaker> = {
  [CircuitState.Closed]: 'cerrado',
  [CircuitState.Open]: 'abierto',
  [CircuitState.HalfOpen]: 'semiabierto',
};

export function crearResilienciaBooking(parcial: Partial<ConfigResiliencia> = {}): ResilienciaBooking {
  const cfg = { ...POR_DEFECTO, ...parcial };
  const breaker = circuitBreaker(handleAll, {
    halfOpenAfter: cfg.semiabiertoMs,
    breaker: new SamplingBreaker({ threshold: cfg.umbral, duration: cfg.ventanaMs, minimumRps: cfg.minRps }),
  });
  breaker.onStateChange((s) => logJson('warn', `booking_breaker_${NOMBRE_ESTADO[s] ?? 'otro'}`, { estado: NOMBRE_ESTADO[s] ?? String(s) }));
  const politica = wrap(bulkhead(cfg.bulkheadMax, cfg.bulkheadCola), breaker);

  return {
    async ejecutar<T>(fn: () => Promise<T>, opciones?: { esFallo?: (resultado: T) => boolean }): Promise<T> {
      try {
        return await politica.execute(async () => {
          const r = await fn();
          if (opciones?.esFallo?.(r)) throw new ResultadoFallido(r);
          return r;
        });
      } catch (e) {
        if (e instanceof ResultadoFallido) return e.resultado as T;
        throw e;
      }
    },
    get estado(): EstadoBreaker {
      return NOMBRE_ESTADO[breaker.state] ?? 'abierto';
    },
    get abierto(): boolean {
      return breaker.state === CircuitState.Open || breaker.state === CircuitState.Isolated;
    },
  };
}

/** Instancia compartida por todo el tráfico saliente a Booking (stock, check-in y check-out). */
export const resilienciaBooking: ResilienciaBooking = crearResilienciaBooking(configDesdeEntorno());
