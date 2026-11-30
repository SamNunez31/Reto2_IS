/* eslint-disable @typescript-eslint/no-explicit-any -- dobles de prueba de amqplib/registro sin tipado estricto */
import { correlacionActual } from '../../common/correlacion/contexto';
import { BusEventos, ErrorBrokerNoDisponible, esErrorDeInfraestructura, EventoNegocio } from './bus-eventos';
import { EXCHANGE_DLX, EXCHANGE_EVENTOS, MAX_INTENTOS, cola, colaMuerta, colaReintento } from './topologia-eventos';

// --- amqplib simulado: canal con consumo manual para poder entregar mensajes a mano ---
type Pub = { exchange: string; clave: string; contenido: Buffer; opts: any };
const estado: {
  pubs: Pub[]; asserts: any[]; binds: any[]; exchanges: any[]; acks: any[]; nacks: any[];
  consumidores: Map<string, (m: any) => void>; rechazarPublish: boolean; noConfirmar: boolean; setup?: (m: any) => Promise<void>; dlq: Map<string, any[]>; cierres: number;
} = { pubs: [], asserts: [], binds: [], exchanges: [], acks: [], nacks: [], consumidores: new Map(), rechazarPublish: false, noConfirmar: false, dlq: new Map(), cierres: 0 };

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
    checkQueue: jest.fn(async (q: string) => ({ queue: q, messageCount: estado.dlq.get(q)?.length ?? 0 })),
    get: jest.fn(async (q: string) => estado.dlq.get(q)?.shift() ?? false),
    close: jest.fn(async () => { estado.cierres++; }),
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
  estado.consumidores.clear(); estado.dlq.clear(); estado.cierres = 0;
  conectar.mockReset();
  conectar.mockImplementation(async (_url: string, opts: any) => {
    const pub = canalFalso(); const con = canalFalso();
    const modelo = { createConfirmChannel: async () => pub, createChannel: async () => con };
    await opts.recovery.setup(modelo);
    return { on: jest.fn(), close: jest.fn(async () => undefined), createChannel: async () => canalFalso() };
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

  it('si el evento nació de una petición HTTP, la cabecera x-traza-id lleva su X-Correlation-Id (visible en el panel del broker)', async () => {
    const bus = new BusEventos(); await bus.onModuleInit();
    await bus.publicar({ ...evento, traza_id: 'traza-http-1' });
    expect(estado.pubs[0].opts.headers).toEqual({ 'x-traza-id': 'traza-http-1' });
    estado.pubs.length = 0;
    await bus.publicar(evento);
    expect(estado.pubs[0].opts.headers).toBeUndefined();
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

    it('el consumidor corre con la traza del evento como correlación (y la de la reserva si no hubo petición)', async () => {
      const vistos: (string | undefined)[] = [];
      const fn = jest.fn(async () => { await Promise.resolve(); vistos.push(correlacionActual()); });
      const entregar = await listo(fn);
      entregar(mensaje({ ...evento, traza_id: 'traza-http-1' })); await esperar();
      entregar(mensaje({ ...evento, traza_id: null })); await esperar();
      expect(vistos).toEqual(['traza-http-1', 'corr-1']);
      expect(correlacionActual()).toBeUndefined();
    });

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

describe('BusEventos: operación de la DLQ', () => {
  const muerto = (id: number) => ({ ...mensaje({ ...evento, id }), properties: { ...mensaje(evento).properties, messageId: String(id), headers: { 'x-intentos': 2, 'x-death': [{ count: 1 }] } } });

  it('mensajesEnDlq devuelve cuántos mensajes hay en la .dlq de cada consumidor y cierra su canal', async () => {
    estado.dlq.set(colaMuerta('stock'), [muerto(1), muerto(2)]);
    const bus = new BusEventos(); await bus.onModuleInit();
    const r = await bus.mensajesEnDlq();
    expect(r).toEqual({ auditoria: 0, notificaciones: 0, stock: 2 });
    expect(estado.cierres).toBe(1);
  });

  it('reprocesarDlq republica cada mensaje a la cola principal de ese consumidor, con x-intentos en 0, y hace ack tras la confirmación', async () => {
    const [m1, m2] = [muerto(1), muerto(2)];
    estado.dlq.set(colaMuerta('stock'), [m1, m2]);
    const bus = new BusEventos(); await bus.onModuleInit();
    const r = await bus.reprocesarDlq('stock', 100);
    expect(r).toEqual({ reprocesados: 2, restantes: 0 });
    const reenvios = estado.pubs.filter((p) => p.exchange === '');
    expect(reenvios.map((p) => p.clave)).toEqual([cola('stock'), cola('stock')]);
    expect(reenvios[0].opts).toMatchObject({ persistent: true, messageId: '1', correlationId: 'corr-1', headers: { 'x-intentos': 0 } });
    expect(reenvios[0].opts.headers['x-death']).toBeUndefined();
    expect(estado.acks).toEqual([m1, m2]);
  });

  it('reprocesarDlq respeta el límite y dice cuántos quedan', async () => {
    estado.dlq.set(colaMuerta('stock'), [muerto(1), muerto(2), muerto(3)]);
    const bus = new BusEventos(); await bus.onModuleInit();
    const r = await bus.reprocesarDlq('stock', 2);
    expect(r).toEqual({ reprocesados: 2, restantes: 1 });
  });

  it('si el broker no confirma el reenvío, devuelve el mensaje a la DLQ (nack con requeue) y rechaza', async () => {
    const m = muerto(1);
    estado.dlq.set(colaMuerta('stock'), [m]);
    const bus = new BusEventos(); await bus.onModuleInit();
    estado.rechazarPublish = true;
    await expect(bus.reprocesarDlq('stock', 10)).rejects.toThrow('nack del broker');
    expect(estado.nacks).toEqual([{ m, all: false, requeue: true }]);
    expect(estado.acks).toHaveLength(0);
    expect(estado.cierres).toBe(1);
  });

  it('con BUS_MODO=memoria no hay DLQ: ceros y sin conectar', async () => {
    process.env.BUS_MODO = 'memoria'; delete process.env.AMQP_URL;
    const bus = new BusEventos(); await bus.onModuleInit();
    expect(await bus.mensajesEnDlq()).toEqual({ auditoria: 0, notificaciones: 0, stock: 0 });
    expect(await bus.reprocesarDlq('stock', 10)).toEqual({ reprocesados: 0, restantes: 0 });
  });

  it('sin conexión, las operaciones de DLQ lanzan ErrorBrokerNoDisponible', async () => {
    await expect(new BusEventos().mensajesEnDlq()).rejects.toBeInstanceOf(ErrorBrokerNoDisponible);
  });
});

describe('esErrorDeInfraestructura', () => {
  it('el broker caído, sin confirmar o con el canal cerrado no es culpa del evento', async () => {
    expect(esErrorDeInfraestructura(new ErrorBrokerNoDisponible('RabbitMQ no disponible'))).toBe(true);
    expect(esErrorDeInfraestructura(new Error('Channel closed'))).toBe(true);
    expect(esErrorDeInfraestructura(Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' }))).toBe(true);
    expect(esErrorDeInfraestructura(new Error('Connection closed: 320 (CONNECTION-FORCED)'))).toBe(true);
  });

  it('el timeout de confirmación cuenta como infraestructura', async () => {
    process.env.AMQP_PUBLICACION_TIMEOUT_MS = '10';
    const bus = new BusEventos(); await bus.onModuleInit();
    estado.noConfirmar = true;
    const e = await bus.publicar(evento).catch((x) => x);
    expect(esErrorDeInfraestructura(e)).toBe(true);
  });

  it('un nack del broker o un error de serialización sí es del evento', () => {
    expect(esErrorDeInfraestructura(new Error('nack del broker'))).toBe(false);
    expect(esErrorDeInfraestructura(new TypeError('Do not know how to serialize a BigInt'))).toBe(false);
    expect(esErrorDeInfraestructura('texto')).toBe(false);
  });
});
