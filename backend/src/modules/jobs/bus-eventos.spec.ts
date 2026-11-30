/* eslint-disable @typescript-eslint/no-explicit-any -- dobles de prueba de amqplib/registro sin tipado estricto */
import { BusEventos, EventoNegocio } from './bus-eventos';
import { EXCHANGE_DLX, EXCHANGE_EVENTOS, MAX_INTENTOS, cola, colaMuerta, colaReintento } from './topologia-eventos';

// --- amqplib simulado: canal con consumo manual para poder entregar mensajes a mano ---
type Pub = { exchange: string; clave: string; contenido: Buffer; opts: any };
const estado: {
  pubs: Pub[]; asserts: any[]; binds: any[]; exchanges: any[]; acks: any[]; nacks: any[];
  consumidores: Map<string, (m: any) => void>; rechazarPublish: boolean; noConfirmar: boolean; setup?: (m: any) => Promise<void>;
} = { pubs: [], asserts: [], binds: [], exchanges: [], acks: [], nacks: [], consumidores: new Map(), rechazarPublish: false, noConfirmar: false };

function canalFalso() {
  return {
    prefetch: jest.fn(async () => undefined),
    assertExchange: jest.fn(async (n: string, t: string, o: any) => { estado.exchanges.push({ n, t, o }); }),
    assertQueue: jest.fn(async (n: string, o: any) => { estado.asserts.push({ n, o }); }),
    bindQueue: jest.fn(async (q: string, e: string, k: string) => { estado.binds.push({ q, e, k }); }),
    consume: jest.fn(async (q: string, fn: (m: any) => void) => { estado.consumidores.set(q, fn); }),
    publish: jest.fn((exchange: string, clave: string, contenido: Buffer, opts: any, cb: (e?: Error) => void) => {
      estado.pubs.push({ exchange, clave, contenido, opts });
      if (!estado.noConfirmar) cb(estado.rechazarPublish ? new Error('nack del broker') : undefined);
      return true;
    }),
    ack: jest.fn((m: any) => estado.acks.push(m)),
    nack: jest.fn((m: any, all: boolean, requeue: boolean) => estado.nacks.push({ m, all, requeue })),
  };
}
const conectar = jest.fn();
jest.mock('amqplib', () => ({
  connect: (...a: unknown[]) => conectar(...a),
}));

const evento: EventoNegocio = {
  id: 7, tipo: 'ReservaCancelada', agregado: 'reserva', agregado_id: '42',
  correlacion_id: 'corr-1', payload: {}, created_at: new Date('2026-01-01'),
};
const mensaje = (e: unknown, headers: Record<string, unknown> = {}) => ({
  content: Buffer.from(typeof e === 'string' ? e : JSON.stringify(e)),
  properties: { messageId: '7', correlationId: 'corr-1', type: 'ReservaCancelada', contentType: 'application/json', headers },
});
const esperar = () => new Promise((r) => setImmediate(r));

const ENV = { ...process.env };
beforeEach(() => {
  process.env = { ...ENV };
  delete process.env.SERVICE_ROLE; delete process.env.BUS_MODO; delete process.env.BUS_FORZAR_CONEXION;
  process.env.AMQP_URL = 'amqp://x';
  Object.assign(estado, { pubs: [], asserts: [], binds: [], exchanges: [], acks: [], nacks: [], rechazarPublish: false });
  estado.noConfirmar = false;
  estado.consumidores.clear();
  conectar.mockReset();
  conectar.mockImplementation(async (_url: string, opts: any) => {
    const pub = canalFalso(); const con = canalFalso();
    const modelo = { createConfirmChannel: async () => pub, createChannel: async () => con };
    await opts.recovery.setup(modelo);
    return { on: jest.fn(), close: jest.fn(async () => undefined) };
  });
});
afterAll(() => { process.env = ENV; });

describe('BusEventos (RabbitMQ obligatorio)', () => {
  it('no arranca sin AMQP_URL', async () => {
    delete process.env.AMQP_URL;
    await expect(new BusEventos().onModuleInit()).rejects.toThrow(/AMQP_URL es obligatoria/);
  });

  it('BUS_MODO=memoria entrega en el mismo proceso sin conectar', async () => {
    process.env.BUS_MODO = 'memoria'; delete process.env.AMQP_URL;
    const bus = new BusEventos(); await bus.onModuleInit();
    const fn = jest.fn(); bus.suscribir(fn, 'auditoria');
    await bus.publicar(evento);
    expect(fn).toHaveBeenCalledWith(evento);
    expect(conectar).not.toHaveBeenCalled();
  });

  it('un servicio que no publica (SERVICE_ROLE=catalog) no se conecta', async () => {
    process.env.SERVICE_ROLE = 'catalog'; delete process.env.AMQP_URL;
    await new BusEventos().onModuleInit();
    expect(conectar).not.toHaveBeenCalled();
  });

  it('declara exchange, DLX y por consumidor cola principal + retry + dlq con sus bindings', async () => {
    await new BusEventos().onModuleInit();
    expect(estado.exchanges).toEqual(expect.arrayContaining([
      expect.objectContaining({ n: EXCHANGE_EVENTOS, t: 'topic' }),
      expect.objectContaining({ n: EXCHANGE_DLX, t: 'direct' }),
    ]));
    const nombres = estado.asserts.map((a) => a.n);
    for (const c of ['auditoria', 'notificaciones']) {
      expect(nombres).toEqual(expect.arrayContaining([cola(c), colaReintento(c), colaMuerta(c)]));
    }
    const principal = estado.asserts.find((a) => a.n === cola('auditoria'));
    expect(principal.o.arguments['x-dead-letter-exchange']).toBe(EXCHANGE_DLX);
    expect(estado.asserts.find((a) => a.n === colaReintento('auditoria')).o.arguments['x-message-ttl']).toBe(10_000);
    expect(estado.binds).toEqual(expect.arrayContaining([
      { q: cola('auditoria'), e: EXCHANGE_EVENTOS, k: '#' },
      { q: cola('notificaciones'), e: EXCHANGE_EVENTOS, k: 'ReservaCancelada' },
    ]));
  });

  it('publica con confirmación, mensaje persistente y correlationId', async () => {
    const bus = new BusEventos(); await bus.onModuleInit();
    await bus.publicar(evento);
    const p = estado.pubs[0];
    expect(p.exchange).toBe(EXCHANGE_EVENTOS);
    expect(p.clave).toBe('ReservaCancelada');
    expect(p.opts).toMatchObject({ persistent: true, messageId: '7', correlationId: 'corr-1' });
  });

  it('si el broker no confirma, publicar rechaza (el outbox queda pendiente)', async () => {
    const bus = new BusEventos(); await bus.onModuleInit();
    estado.rechazarPublish = true;
    await expect(bus.publicar(evento)).rejects.toThrow('nack del broker');
  });

  it('publicar sin conexión lanza error', async () => {
    await expect(new BusEventos().publicar(evento)).rejects.toThrow(/RabbitMQ no disponible/);
  });

  it('el consumidor stock (StockGrpcService) esta definido en la topologia', () => {
    expect(() => new BusEventos().suscribir(jest.fn(), 'stock')).not.toThrow();
  });

  it('suscribir con un nombre no definido falla', () => {
    expect(() => new BusEventos().suscribir(jest.fn(), 'otro')).toThrow(/no definido/);
  });

  describe('consumo', () => {
    async function listo(fn: jest.Mock) {
      const bus = new BusEventos(); bus.suscribir(fn, 'auditoria'); await bus.onModuleInit();
      return estado.consumidores.get(cola('auditoria'))!;
    }

    it('ack si el consumidor termina bien', async () => {
      const fn = jest.fn().mockResolvedValue(undefined); const entregar = await listo(fn);
      const m = mensaje(evento); entregar(m); await esperar();
      expect(fn).toHaveBeenCalledWith(expect.objectContaining({ id: 7 }));
      expect(estado.acks).toContain(m); expect(estado.nacks).toHaveLength(0);
    });

    it('si falla programa reintento en la cola .retry con x-intentos y hace ack', async () => {
      const fn = jest.fn().mockRejectedValue(new Error('boom')); const entregar = await listo(fn);
      const m = mensaje(evento); entregar(m); await esperar();
      const r = estado.pubs.find((p) => p.exchange === EXCHANGE_DLX)!;
      expect(r.clave).toBe('auditoria.retry');
      expect(r.opts.headers['x-intentos']).toBe(1);
      expect(estado.acks).toContain(m);
    });

    it('al agotar los intentos hace nack sin reencolar (va a la DLQ)', async () => {
      const fn = jest.fn().mockRejectedValue(new Error('boom')); const entregar = await listo(fn);
      const m = mensaje(evento, { 'x-intentos': MAX_INTENTOS - 1 }); entregar(m); await esperar();
      expect(estado.nacks).toEqual([{ m, all: false, requeue: false }]);
      expect(estado.pubs.some((p) => p.exchange === EXCHANGE_DLX)).toBe(false);
    });

    it('mensaje que no es JSON va directo a la DLQ sin invocar al consumidor', async () => {
      const fn = jest.fn(); const entregar = await listo(fn);
      const m = mensaje('esto no es json'); entregar(m); await esperar();
      expect(fn).not.toHaveBeenCalled();
      expect(estado.nacks).toEqual([{ m, all: false, requeue: false }]);
    });

    it('si no se puede programar el reintento, devuelve el mensaje a la cola (nack con requeue)', async () => {
      const fn = jest.fn().mockRejectedValue(new Error('boom')); const entregar = await listo(fn);
      estado.rechazarPublish = true;
      const m = mensaje(evento); entregar(m); await esperar();
      expect(estado.nacks).toEqual([{ m, all: false, requeue: true }]);
    });
  });
});

describe('BusEventos: timeout de publicación', () => {
  afterEach(() => jest.useRealTimers());

  it('si el broker no confirma en AMQP_PUBLICACION_TIMEOUT_MS, publicar rechaza (el outbox lo reintenta)', async () => {
    process.env.AMQP_PUBLICACION_TIMEOUT_MS = '1000';
    const bus = new BusEventos(); await bus.onModuleInit();
    jest.useFakeTimers();
    estado.noConfirmar = true;
    const resultado = expect(bus.publicar(evento)).rejects.toThrow('RabbitMQ no confirmó la publicación en 1000 ms');
    jest.advanceTimersByTime(1000);
    await resultado;
  });

  it('sin variable (o inválida) el plazo por defecto es 15000 ms (más que un lote lento del outbox, menos que colgarse)', async () => {
    process.env.AMQP_PUBLICACION_TIMEOUT_MS = 'abc';
    const bus = new BusEventos(); await bus.onModuleInit();
    jest.useFakeTimers();
    estado.noConfirmar = true;
    const resultado = expect(bus.publicar(evento)).rejects.toThrow('en 15000 ms');
    jest.advanceTimersByTime(15000);
    await resultado;
  });

  it('si el broker confirma a tiempo, publicar resuelve y no deja temporizadores pendientes', async () => {
    const bus = new BusEventos(); await bus.onModuleInit();
    jest.useFakeTimers();
    await expect(bus.publicar(evento)).resolves.toBeUndefined();
    expect(jest.getTimerCount()).toBe(0);
  });
});
