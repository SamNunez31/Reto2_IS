import { DbService } from '../../database/db.service';
import { BusEventos, Consumidor, EventoNegocio } from '../jobs/bus-eventos';
import { StockGrpcService } from './stock-grpc.service';

const EVENTO = { id: '1', tipo: 'ReservaCreada', payload: { reservaId: 'r-1' } } as unknown as EventoNegocio;
const UNA_NOCHE = [{ item: 'HTL-1001:DOBLE', fecha: '2027-01-10', libres: 2, hora: '14:00:00' }];

/** Servicio con el canal REST activo; devuelve el consumidor que registra en el bus. */
function consumidor(bdFalla = false): Consumidor {
  const db = {
    query: async (sql: string) => {
      if (bdFalla) throw new Error('BD no disponible');
      return sql.includes('FROM reserva_detalle d JOIN reserva r ON r.id = d.reserva_id WHERE d.reserva_id')
        ? [{ unidad_id: 'u-1', entrada: '2027-01-10', salida: '2027-01-11' }]
        : UNA_NOCHE;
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
