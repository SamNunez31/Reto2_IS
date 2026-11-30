import { crearResilienciaBooking, ResilienciaBooking } from '../../common/resiliencia/booking-resiliencia';
import * as grpc from '@grpc/grpc-js';
import { DbService } from '../../database/db.service';
import { BusEventos, Consumidor, EventoNegocio } from '../jobs/bus-eventos';
import { esErrorGrpcDefinitivo, StockGrpcService } from './stock-grpc.service';

/** Cada prueba usa un breaker nuevo: la instancia compartida acumularía fallos entre pruebas. */
let mockResiliencia: ResilienciaBooking;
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

const EVENTO = { id: '1', tipo: 'ReservaCreada', payload: { reservaId: 'r-1' } } as unknown as EventoNegocio;
const UNA_NOCHE = [{ item: 'HTL-1001:DOBLE', fecha: '2027-01-10', libres: 2, hora: '14:00:00' }];

/** Servicio con el canal REST activo; devuelve el consumidor que registra en el bus. */
function consumidor(bdFalla = false, noches = 1): Consumidor {
  const db = {
    query: async (sql: string) => {
      if (bdFalla) throw new Error('BD no disponible');
      return sql.includes('FROM reserva_detalle d JOIN reserva r ON r.id = d.reserva_id WHERE d.reserva_id')
        ? [{ unidad_id: 'u-1', entrada: '2027-01-10', salida: '2027-01-11' }]
        : Array.from({ length: noches }, (_, i) => ({ ...UNA_NOCHE[0], fecha: `2027-01-${10 + i}` }));
    },
  } as unknown as DbService;
  let registrado: Consumidor | undefined;
  const bus = { suscribir: (c: Consumidor) => (registrado = c) } as unknown as BusEventos;
  new StockGrpcService(db, bus).onModuleInit();
  return registrado as Consumidor;
}

const respuesta = (status: number) => new Response('{}', { status });

describe('Stock: el evento se confirma solo después de enviarlo a Booking', () => {
  const entorno = { ...process.env };
  let envio: jest.SpyInstance;

  beforeEach(() => {
    process.env.STOCK_REST_URL = 'http://booking.invalid';
    delete process.env.BUS_MODO;
    delete process.env.STOCK_GRPC_ENABLED;
    mockResiliencia = crearResilienciaBooking();
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    envio = jest.spyOn(global, 'fetch').mockImplementation(async () => respuesta(200));
  });
  afterEach(() => {
    process.env = { ...entorno };
    jest.restoreAllMocks();
  });

  it('no resuelve mientras Booking no ha respondido', async () => {
    let responder: (r: Response) => void = () => undefined;
    envio.mockImplementation(() => new Promise<Response>((r) => (responder = r)));
    let resuelto = false;
    const pendiente = Promise.resolve(consumidor()(EVENTO)).then(() => (resuelto = true));
    await new Promise((r) => setTimeout(r, 50));
    expect(resuelto).toBe(false);
    responder(respuesta(200));
    await pendiente;
    expect(resuelto).toBe(true);
  });

  it.each([503, 500, 408, 429])('HTTP %i en los 3 intentos -> lanza, para que el bus reintente', async (status) => {
    envio.mockImplementation(async () => respuesta(status));
    await expect(consumidor()(EVENTO)).rejects.toThrow('stock sin enviar');
    expect(envio).toHaveBeenCalledTimes(3);
  });

  it('error de red en los 3 intentos -> lanza', async () => {
    envio.mockRejectedValue(new TypeError('fetch failed'));
    await expect(consumidor()(EVENTO)).rejects.toThrow('stock sin enviar');
  });

  it('falla una vez y luego responde 200 -> resuelve', async () => {
    envio.mockImplementationOnce(async () => respuesta(503));
    await expect(Promise.resolve(consumidor()(EVENTO))).resolves.toBeUndefined();
    expect(envio).toHaveBeenCalledTimes(2);
  });

  it.each([400, 401, 403, 404, 409])('HTTP %i (reintentar no lo arregla) -> resuelve tras 1 intento', async (status) => {
    envio.mockImplementation(async () => respuesta(status));
    await expect(Promise.resolve(consumidor()(EVENTO))).resolves.toBeUndefined();
    expect(envio).toHaveBeenCalledTimes(1);
  });

  it('la BD falla al armar los mensajes -> lanza', async () => {
    await expect(consumidor(true)(EVENTO)).rejects.toThrow('BD no disponible');
  });

  it('bus en memoria (pruebas): no espera a Booking, para no frenar la transacción del outbox', async () => {
    process.env.BUS_MODO = 'memoria';
    envio.mockImplementation(() => new Promise<Response>(() => undefined));
    expect(await consumidor()(EVENTO)).toBeUndefined();
  });

  it('un evento que no cambia stock no envía nada', async () => {
    await consumidor()({ ...EVENTO, tipo: 'PagoRegistrado' });
    expect(envio).not.toHaveBeenCalled();
  });
});

describe('Stock: breaker, bulkhead y jitter hacia Booking', () => {
  const entorno = { ...process.env };
  let envio: jest.SpyInstance;
  const caer = async () => {
    for (let i = 0; i < 6; i++) await mockResiliencia.ejecutar(() => Promise.reject(new Error('Booking caído'))).catch(() => undefined);
  };

  beforeEach(() => {
    process.env.STOCK_REST_URL = 'http://booking.invalid';
    delete process.env.BUS_MODO;
    delete process.env.STOCK_GRPC_ENABLED;
    mockResiliencia = crearResilienciaBooking();
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    envio = jest.spyOn(global, 'fetch').mockImplementation(async () => respuesta(200));
  });
  afterEach(() => {
    process.env = { ...entorno };
    jest.restoreAllMocks();
  });

  it('con el breaker abierto no llama a Booking, deja el evento pendiente y no espera backoff', async () => {
    await caer();
    const t0 = Date.now();
    await expect(consumidor()(EVENTO)).rejects.toThrow('stock sin enviar');
    expect(envio).not.toHaveBeenCalled();
    expect(Date.now() - t0).toBeLessThan(400);
  });

  it('un rechazo definitivo de Booking (404) repetido no abre el breaker', async () => {
    envio.mockImplementation(async () => respuesta(404));
    for (let i = 0; i < 10; i++) await consumidor()(EVENTO);
    expect(mockResiliencia.estado).toBe('cerrado');
  });

  it('con Booking caído, una reserva de 3 noches hace menos llamadas que 3 noches x 3 intentos y queda pendiente', async () => {
    envio.mockImplementation(async () => respuesta(503));
    await expect(consumidor(false, 3)(EVENTO)).rejects.toThrow('stock sin enviar');
    expect(envio.mock.calls.length).toBeLessThan(9);
    expect(mockResiliencia.estado).toBe('abierto');
  });

  it('la espera entre reintentos usa jitter (aleatorio 0 => 250 ms y luego 500 ms)', async () => {
    jest.spyOn(Math, 'random').mockReturnValue(0);
    const espera = jest.spyOn(global, 'setTimeout');
    envio.mockImplementation(async () => respuesta(503));
    await expect(consumidor()(EVENTO)).rejects.toThrow('stock sin enviar');
    const plazos = espera.mock.calls.map((c) => c[1]);
    expect(plazos).toEqual(expect.arrayContaining([250, 500]));
  });
});

describe('esErrorGrpcDefinitivo', () => {
  it.each([grpc.status.INVALID_ARGUMENT, grpc.status.NOT_FOUND, grpc.status.PERMISSION_DENIED, grpc.status.UNAUTHENTICATED, grpc.status.UNIMPLEMENTED])(
    'el estado gRPC %i es definitivo: no debe abrir el breaker',
    (code) => expect(esErrorGrpcDefinitivo({ code })).toBe(true),
  );
  it.each([grpc.status.UNAVAILABLE, grpc.status.DEADLINE_EXCEEDED, grpc.status.INTERNAL])('el estado gRPC %i es recuperable: sí cuenta como fallo', (code) =>
    expect(esErrorGrpcDefinitivo({ code })).toBe(false),
  );
  it('un error de red o sin código no es definitivo', () => {
    expect(esErrorGrpcDefinitivo(new TypeError('fetch failed'))).toBe(false);
    expect(esErrorGrpcDefinitivo(undefined)).toBe(false);
  });
});
