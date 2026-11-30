import { configDesdeEntorno, crearResilienciaBooking, esBulkheadLleno, esCircuitoAbierto, esperaConJitter, ResilienciaBooking } from './booking-resiliencia';

jest.mock('../logging/log-json', () => ({ logJson: jest.fn() }));

const CONFIG = { umbral: 0.5, ventanaMs: 30_000, minRps: 0.1, semiabiertoMs: 30_000, bulkheadMax: 10, bulkheadCola: 50 };
const fallar = (): Promise<never> => Promise.reject(new Error('Booking caído'));

async function abrir(r: ResilienciaBooking): Promise<void> {
  for (let i = 0; i < 6; i++) await r.ejecutar(fallar).catch(() => undefined);
}

describe('esperaConJitter', () => {
  it('con aleatorio 0 devuelve la mitad de la espera exponencial', () => {
    expect(esperaConJitter(1, 500, () => 0)).toBe(250);
    expect(esperaConJitter(3, 500, () => 0)).toBe(1000);
  });
  it('con aleatorio 1 devuelve la espera exponencial completa', () => {
    expect(esperaConJitter(3, 500, () => 1)).toBe(2000);
  });
});

describe('configDesdeEntorno', () => {
  it('sin variables usa los valores por defecto', () => {
    expect(configDesdeEntorno({})).toEqual(CONFIG);
  });
  it('una variable no numérica usa el valor por defecto, nunca NaN', () => {
    const c = configDesdeEntorno({ BOOKING_BULKHEAD_MAX: 'abc', BOOKING_BREAKER_UMBRAL: '' });
    expect(c.bulkheadMax).toBe(10);
    expect(c.umbral).toBe(0.5);
  });
  it('lee los valores válidos del entorno', () => {
    expect(configDesdeEntorno({ BOOKING_BULKHEAD_MAX: '3', BOOKING_BREAKER_SEMIABIERTO_MS: '1000' })).toMatchObject({ bulkheadMax: 3, semiabiertoMs: 1000 });
  });
});

describe('ResilienciaBooking', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('se abre tras fallos recuperables y rechaza sin invocar la función', async () => {
    const r = crearResilienciaBooking(CONFIG);
    await abrir(r);
    expect(r.estado).toBe('abierto');
    expect(r.abierto).toBe(true);
    const fn = jest.fn().mockResolvedValue('ok');
    const error = await r.ejecutar(fn).catch((e: unknown) => e);
    expect(esCircuitoAbierto(error)).toBe(true);
    expect(fn).not.toHaveBeenCalled();
  });

  it('un resultado marcado como fallo cuenta para el breaker pero se devuelve al llamador', async () => {
    const r = crearResilienciaBooking(CONFIG);
    const ack = { success: false, error_code: 'HTTP_503' };
    const esFallo = (x: typeof ack) => x.error_code.startsWith('HTTP_');
    await expect(r.ejecutar(() => Promise.resolve(ack), { esFallo })).resolves.toBe(ack);
    for (let i = 0; i < 6; i++) await r.ejecutar(() => Promise.resolve(ack), { esFallo }).catch(() => undefined);
    expect(r.estado).toBe('abierto');
  });

  it('un rechazo definitivo (no marcado como fallo) no abre el breaker', async () => {
    const r = crearResilienciaBooking(CONFIG);
    const ack = { success: false, error_code: 'ITEM_NOT_FOUND' };
    for (let i = 0; i < 20; i++) {
      await r.ejecutar(() => Promise.resolve(ack), { esFallo: (x) => x.error_code.startsWith('HTTP_') });
    }
    expect(r.estado).toBe('cerrado');
  });

  it('semiabierto deja pasar una llamada de prueba: si falla vuelve a abrir', async () => {
    const r = crearResilienciaBooking(CONFIG);
    await abrir(r);
    jest.advanceTimersByTime(CONFIG.semiabiertoMs + 1);
    await r.ejecutar(fallar).catch(() => undefined);
    expect(r.estado).toBe('abierto');
  });

  it('semiabierto: si la llamada de prueba tiene éxito, el breaker se cierra', async () => {
    const r = crearResilienciaBooking(CONFIG);
    await abrir(r);
    jest.advanceTimersByTime(CONFIG.semiabiertoMs + 1);
    await expect(r.ejecutar(() => Promise.resolve('ok'))).resolves.toBe('ok');
    expect(r.estado).toBe('cerrado');
  });

  it('el bulkhead rechaza las llamadas que no caben en el límite ni en la cola', async () => {
    const r = crearResilienciaBooking({ ...CONFIG, bulkheadMax: 2, bulkheadCola: 0 });
    const liberar: Array<() => void> = [];
    const lenta = () => new Promise<void>((res) => liberar.push(res));
    const p1 = r.ejecutar(lenta);
    const p2 = r.ejecutar(lenta);
    const error = await r.ejecutar(lenta).catch((e: unknown) => e);
    expect(esBulkheadLleno(error)).toBe(true);
    liberar.forEach((f) => f());
    await Promise.all([p1, p2]);
  });
});
