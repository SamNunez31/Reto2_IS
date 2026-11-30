import { ErrorBrokerNoDisponible, EventoNegocio } from './bus-eventos';
import { JobsService, maxIntentosOutbox } from './jobs.service';

const ev = (id: number): EventoNegocio => ({
  id, tipo: 'ReservaCreada', agregado: 'reserva', agregado_id: `r${id}`, correlacion_id: 'c', payload: {}, created_at: new Date('2026-01-01'),
});

/** BD y bus falsos: `q` registra el SQL; `fallos` indica qué eventos fallan al publicarse y con qué error. */
function crear(eventos: EventoNegocio[], fallos: Record<number, Error> = {}, vigilar: jest.Mock = jest.fn()) {
  const consultas: { sql: string; params?: unknown[] }[] = [];
  const q = jest.fn(async (sql: string, params?: unknown[]) => {
    consultas.push({ sql, params });
    if (sql.includes('pg_try_advisory_xact_lock')) return [{ ok: true }];
    if (sql.includes('FROM evento_outbox')) return eventos;
    return [];
  });
  const db = { transaccion: jest.fn(async (fn: (q: unknown) => unknown) => fn(q)) };
  const bus = { publicar: jest.fn(async (e: EventoNegocio) => { if (fallos[e.id]) throw fallos[e.id]; }) };
  const config = { get: () => undefined };
  const svc = new JobsService(db as never, bus as never, {} as never, {} as never, { vigilar } as never, config as never);
  return { svc, consultas, bus, vigilar };
}
const marcas = <T extends { sql: string }>(c: T[]) => c.filter((x) => x.sql.includes('UPDATE evento_outbox'));

const ENV = { ...process.env };
beforeEach(() => { jest.spyOn(console, 'log').mockImplementation(() => undefined); process.env = { ...ENV }; delete process.env.SERVICE_ROLE; delete process.env.OUTBOX_MAX_INTENTOS; });
afterEach(() => jest.restoreAllMocks());
afterAll(() => { process.env = ENV; });

describe('maxIntentosOutbox', () => {
  it('por defecto 5; acepta un entero >= 1 y rechaza lo demás', () => {
    expect(maxIntentosOutbox()).toBe(5);
    process.env.OUTBOX_MAX_INTENTOS = '3'; expect(maxIntentosOutbox()).toBe(3);
    for (const malo of ['0', '-1', '2.5', 'abc', '']) { process.env.OUTBOX_MAX_INTENTOS = malo; expect(maxIntentosOutbox()).toBe(5); }
  });
});

describe('JobsService.publicar-outbox con tope de intentos', () => {
  it('no vuelve a tomar los eventos en cuarentena (fallido_en)', async () => {
    const { svc, consultas } = crear([]);
    await svc.ejecutar('publicar-outbox');
    const select = consultas.find((c) => c.sql.includes('FROM evento_outbox'))!;
    expect(select.sql).toContain('fallido_en IS NULL');
  });

  it('lee traza_id para que el evento viaje con el X-Correlation-Id de la petición que lo originó', async () => {
    const { svc, consultas } = crear([]);
    await svc.ejecutar('publicar-outbox');
    expect(consultas.find((c) => c.sql.includes('FROM evento_outbox'))!.sql).toContain('traza_id');
  });

  it('si todos se publican, los marca publicados', async () => {
    const { svc, consultas } = crear([ev(1), ev(2)]);
    const r = await svc.ejecutar('publicar-outbox');
    expect(r).toMatchObject({ ejecutado: true, afectados: 2 });
    const m = marcas(consultas);
    expect(m).toHaveLength(1);
    expect(m[0].sql).toContain('publicado_en = now()');
    expect(m[0].params).toEqual([[1, 2]]);
  });

  it('un evento que falla no revierte a los demás: se marcan los publicados y al fallido se le cuenta un intento con su error', async () => {
    const { svc, consultas } = crear([ev(1), ev(2), ev(3)], { 2: new Error('nack del broker') });
    const r = await svc.ejecutar('publicar-outbox');
    expect(r.afectados).toBe(2);
    const [publicados, fallido] = marcas(consultas);
    expect(publicados.params).toEqual([[1, 3]]);
    expect(fallido.sql).toContain('intentos_publicacion = intentos_publicacion + 1');
    expect(fallido.sql).toContain('fallido_en = CASE WHEN intentos_publicacion + 1 >= $3 THEN now() END');
    expect(fallido.params).toEqual([2, 'nack del broker', 5]);
  });

  it('el tope sale de OUTBOX_MAX_INTENTOS', async () => {
    process.env.OUTBOX_MAX_INTENTOS = '2';
    const { svc, consultas } = crear([ev(1)], { 1: new Error('nack del broker') });
    await svc.ejecutar('publicar-outbox');
    expect(marcas(consultas)[0].params).toEqual([1, 'nack del broker', 2]);
  });

  it('los fallos del broker (infraestructura) no gastan intentos aunque otros eventos sí salgan', async () => {
    const { svc, consultas } = crear([ev(1), ev(2)], { 2: new ErrorBrokerNoDisponible('RabbitMQ no confirmó la publicación en 15000 ms') });
    const r = await svc.ejecutar('publicar-outbox');
    expect(r.afectados).toBe(1);
    const m = marcas(consultas);
    expect(m).toHaveLength(1);
    expect(m[0].params).toEqual([[1]]);
  });

  it('si el broker está caído y ningún evento sale, lanza el error y no marca nada (el lote queda pendiente)', async () => {
    const caido = new ErrorBrokerNoDisponible('RabbitMQ no disponible');
    const { svc, consultas } = crear([ev(1), ev(2)], { 1: caido, 2: caido });
    await expect(svc.ejecutar('publicar-outbox')).rejects.toBe(caido);
    expect(marcas(consultas)).toHaveLength(0);
  });

  it('si ningún evento sale pero alguno falló por culpa propia, cuenta su intento y no lanza', async () => {
    const { svc, consultas } = crear([ev(1), ev(2)], { 1: new Error('nack del broker'), 2: new ErrorBrokerNoDisponible('RabbitMQ no disponible') });
    const r = await svc.ejecutar('publicar-outbox');
    expect(r.afectados).toBe(0);
    const m = marcas(consultas);
    expect(m).toHaveLength(1);
    expect(m[0].params).toEqual([1, 'nack del broker', 5]);
  });

  it('un error largo se recorta antes de guardarlo', async () => {
    const { svc, consultas } = crear([ev(1)], { 1: new Error('x'.repeat(2000)) });
    await svc.ejecutar('publicar-outbox');
    expect((marcas(consultas)[0].params as unknown[])[1]).toHaveLength(500);
  });
});

describe('JobsService.vigilanciaProgramada (alerta de la DLQ)', () => {
  it('cada corrida pide a OperacionEventos que vigile', async () => {
    const { svc, vigilar } = crear([]);
    await svc.vigilanciaProgramada();
    expect(vigilar).toHaveBeenCalledTimes(1);
  });

  it('un fallo al vigilar se registra y no tumba el cron', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const { svc } = crear([], {}, jest.fn().mockRejectedValue(new Error('BD caída')));
    await expect(svc.vigilanciaProgramada()).resolves.toBeUndefined();
  });

  it('en un servicio que no es integration no hace nada', async () => {
    process.env.SERVICE_ROLE = 'catalog';
    const { svc, vigilar } = crear([]);
    await svc.vigilanciaProgramada();
    expect(vigilar).not.toHaveBeenCalled();
  });
});
