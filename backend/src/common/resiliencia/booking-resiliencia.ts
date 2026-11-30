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
   * como fallo pero el resultado se devuelve igual al llamador. Una excepción cuenta como fallo y se relanza, salvo que
   * `noCuenta(error)` sea true (error definitivo del destino: se relanza sin contar para el breaker).
   */
  ejecutar<T>(fn: () => Promise<T>, opciones?: { esFallo?: (resultado: T) => boolean; noCuenta?: (error: unknown) => boolean }): Promise<T>;
  readonly estado: EstadoBreaker;
  readonly abierto: boolean;
}

/**
 * `semiabiertoMs` debe ser menor que ESPERA_REINTENTO_MS del bus (10 s): si el breaker siguiera abierto en la siguiente
 * entrega, un fallo corto de Booking mandaría el evento a la DLQ. `bulkheadMax + bulkheadCola` debe cubrir la concurrencia
 * máxima de stock (PREFETCH eventos x 10 noches en paralelo).
 */
const POR_DEFECTO: ConfigResiliencia = { umbral: 0.5, ventanaMs: 30_000, minRps: 0.1, semiabiertoMs: 8_000, bulkheadMax: 10, bulkheadCola: 200 };

/** Lee un número del entorno; ausente, no numérico o fuera de rango = valor por defecto (nunca NaN ni una excepción al arrancar). */
function numero(valor: string | undefined, defecto: number, valido: (n: number) => boolean): number {
  if (valor === undefined || valor.trim() === '') return defecto;
  const n = Number(valor);
  return Number.isFinite(n) && valido(n) ? n : defecto;
}

export function configDesdeEntorno(env: NodeJS.ProcessEnv = process.env): ConfigResiliencia {
  const positivo = (n: number) => n > 0;
  return {
    umbral: numero(env.BOOKING_BREAKER_UMBRAL, POR_DEFECTO.umbral, (n) => n > 0 && n < 1),
    ventanaMs: numero(env.BOOKING_BREAKER_VENTANA_MS, POR_DEFECTO.ventanaMs, positivo),
    minRps: numero(env.BOOKING_BREAKER_MIN_RPS, POR_DEFECTO.minRps, positivo),
    semiabiertoMs: numero(env.BOOKING_BREAKER_SEMIABIERTO_MS, POR_DEFECTO.semiabiertoMs, positivo),
    bulkheadMax: numero(env.BOOKING_BULKHEAD_MAX, POR_DEFECTO.bulkheadMax, (n) => Number.isInteger(n) && n >= 1),
    bulkheadCola: numero(env.BOOKING_BULKHEAD_COLA, POR_DEFECTO.bulkheadCola, (n) => Number.isInteger(n) && n >= 0),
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

/** Excepción que el llamador marcó como definitiva: viaja como resultado exitoso dentro del breaker y se relanza afuera. */
class ErrorNoContado {
  constructor(readonly error: unknown) {}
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
  let abiertoDesde = 0;
  breaker.onStateChange((s) => {
    if (s === CircuitState.Open) abiertoDesde = Date.now();
    logJson('warn', `booking_breaker_${NOMBRE_ESTADO[s] ?? 'otro'}`, { estado: NOMBRE_ESTADO[s] ?? String(s) });
  });
  const politica = wrap(bulkhead(cfg.bulkheadMax, cfg.bulkheadCola), breaker);

  return {
    async ejecutar<T>(fn: () => Promise<T>, opciones?: { esFallo?: (resultado: T) => boolean; noCuenta?: (error: unknown) => boolean }): Promise<T> {
      try {
        const r = await politica.execute(async () => {
          let resultado: T;
          try {
            resultado = await fn();
          } catch (e) {
            if (opciones?.noCuenta?.(e)) return new ErrorNoContado(e) as unknown as T;
            throw e;
          }
          if (opciones?.esFallo?.(resultado)) throw new ResultadoFallido(resultado);
          return resultado;
        });
        if (r instanceof ErrorNoContado) throw r.error;
        return r;
      } catch (e) {
        if (e instanceof ResultadoFallido) return e.resultado as T;
        throw e;
      }
    },
    get estado(): EstadoBreaker {
      return NOMBRE_ESTADO[breaker.state] ?? 'abierto';
    },
    get abierto(): boolean {
      if (breaker.state === CircuitState.Isolated) return true;
      // cockatiel solo pasa de abierto a semiabierto dentro de execute(): pasado el plazo se deja de bloquear para que el llamador haga la llamada de prueba
      if (breaker.state === CircuitState.Open) return Date.now() - abiertoDesde < cfg.semiabiertoMs;
      return false;
    },
  };
}

/** Instancia compartida por todo el tráfico saliente a Booking (stock, check-in y check-out). */
export const resilienciaBooking: ResilienciaBooking = crearResilienciaBooking(configDesdeEntorno());
