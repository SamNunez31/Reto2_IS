import { crearResilienciaBooking, ResilienciaBooking } from '../../common/resiliencia/booking-resiliencia';
import { DbService } from '../../database/db.service';
import { NotificadorCheckin, rutaCheckin } from './notificador-checkin';

/** Cada prueba usa un breaker nuevo: la instancia compartida acumularía fallos entre pruebas. */
let mockResiliencia: ResilienciaBooking = crearResilienciaBooking();
jest.mock('../../common/resiliencia/booking-resiliencia', () => ({
  ...jest.requireActual('../../common/resiliencia/booking-resiliencia'),
  resilienciaBooking: {
    ejecutar: (...a: unknown[]) => (mockResiliencia.ejecutar as (...x: unknown[]) => unknown)(...a),
    get estado() {
      return mockResiliencia.estado;
    },
    get abierto() {
      return mockResiliencia.abierto;
    },
  },
}));

describe('NotificadorCheckin', () => {
  const env = { ...process.env };
  afterEach(() => {
    process.env = { ...env };
    jest.restoreAllMocks();
  });

  it('la ruta por defecto es la v1 de Booking y se puede cambiar con CHECKIN_REST_PATH', () => {
    delete process.env.CHECKIN_REST_PATH;
    expect(rutaCheckin('ORD-HTL-1')).toBe('/api/v1/reservas/ORD-HTL-1/checkin');
    process.env.CHECKIN_REST_PATH = '/api/v2/reservas/{id}/checkin';
    expect(rutaCheckin('ORD-HTL-1')).toBe('/api/v2/reservas/ORD-HTL-1/checkin');
  });

  it('envía POST con X-API-Key y el cuerpo mínimo (external_order_id, estado, huespedes_reales)', async () => {
    process.env.CHECKIN_REST_URL = 'https://booking.test';
    process.env.CHECKIN_REST_API_KEY = 'clave-de-prueba';
    delete process.env.CHECKIN_REST_PATH;
    const fila = { external: 'BK-ABC123', cliente_id: 'c1', num_huespedes: 2, huespedes: 3, admin: null, observaciones: null, fecha: '2026-11-22T15:00:00.000Z', titular: null };
    const sqls: string[] = [];
    const db = {
      query: async (s: string) => { sqls.push(s); return /UPDATE orden_v2 SET checkin_notif_intentos/.test(s) ? [{ intentos: 1 }] : []; },
      uno: async () => fila,
      transaccion: async () => ({}),
    } as unknown as DbService;
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));

    const ok = await new NotificadorCheckin(db).notificar('11111111-1111-4111-8111-111111111111');

    expect(ok).toBe(true);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://booking.test/api/v1/reservas/ORD-HTL-ABC123/checkin');
    expect((init as RequestInit).method).toBe('POST');
    expect((init as RequestInit).headers).toMatchObject({ 'x-api-key': 'clave-de-prueba', 'content-type': 'application/json' });
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({ external_order_id: 'ORD-HTL-ABC123', estado: 'CONFIRMADO_ASISTIDO', huespedes_reales: 3 });
    expect(sqls.some((s) => /checkin_notificado_en = now\(\)/.test(s))).toBe(true);
  });
});

describe('NotificadorCheckin con breaker', () => {
  const env = { ...process.env };
  const fila = { external: 'BK-ABC123', cliente_id: 'c1', num_huespedes: 2, huespedes: 3, admin: null, observaciones: null, fecha: '2026-11-22T15:00:00.000Z', titular: null };
  const dbConReclamo = (query = jest.fn(async (s: string) => (/UPDATE orden_v2 SET checkin_notif_intentos/.test(s) ? [{ intentos: 1 }] : []))) =>
    ({ query, uno: async () => fila, transaccion: async () => ({}) }) as unknown as DbService;

  beforeEach(() => {
    process.env.CHECKIN_REST_URL = 'https://booking.test';
    process.env.CHECKIN_REST_API_KEY = 'k';
    delete process.env.CHECKIN_REST_PATH;
    mockResiliencia = crearResilienciaBooking();
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    process.env = { ...env };
    jest.restoreAllMocks();
  });

  it('con el breaker abierto reintentarPendientes devuelve 0 sin consultar la BD (no gasta intentos)', async () => {
    for (let i = 0; i < 6; i++) await mockResiliencia.ejecutar(() => Promise.reject(new Error('caído'))).catch(() => undefined);
    const query = jest.fn(async () => []);
    expect(await new NotificadorCheckin({ query } as unknown as DbService).reintentarPendientes()).toBe(0);
    expect(query).not.toHaveBeenCalled();
  });

  it('un 503 repetido de Booking abre el breaker', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(async () => new Response('no', { status: 503 }));
    const n = new NotificadorCheckin(dbConReclamo());
    for (let i = 0; i < 8; i++) await n.notificar('11111111-1111-4111-8111-111111111111');
    expect(mockResiliencia.estado).toBe('abierto');
  });

  it('un 404 definitivo repetido no abre el breaker', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(async () => new Response('no', { status: 404 }));
    const n = new NotificadorCheckin(dbConReclamo());
    for (let i = 0; i < 10; i++) await n.notificar('11111111-1111-4111-8111-111111111111');
    expect(mockResiliencia.estado).toBe('cerrado');
  });

  it('reintentarPendientes deja de reclamar filas en cuanto el breaker se abre a mitad del lote', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(async () => new Response('no', { status: 503 }));
    let reclamos = 0;
    const query = jest.fn(async (s: string) => {
      if (/SELECT reserva_id/.test(s)) return Array.from({ length: 20 }, (_, i) => ({ id: `id-${i}` }));
      if (/RETURNING checkin_notif_intentos/.test(s)) {
        reclamos++;
        return [{ intentos: 1 }];
      }
      return [];
    });
    await new NotificadorCheckin({ query, uno: async () => fila, transaccion: async () => ({}) } as unknown as DbService).reintentarPendientes(20);
    expect(reclamos).toBeLessThan(6);
  });
});
