import { renderizarMetricas } from '../../common/metricas/metricas';
import { ErrorBrokerNoDisponible } from './bus-eventos';
import { OperacionEventos } from './operacion-eventos';

type Fila = Record<string, unknown>;

function crear(opts: { outbox?: Fila; dlq?: Record<string, number> | Error; reprocesar?: unknown; reactivados?: number } = {}) {
  const consultas: { sql: string; params?: unknown[] }[] = [];
  const db = {
    uno: jest.fn(async (sql: string) => { consultas.push({ sql }); return opts.outbox ?? { pendientes: 0, fallidos: 0 }; }),
    query: jest.fn(async (sql: string, params?: unknown[]) => {
      consultas.push({ sql, params });
      return Array.from({ length: opts.reactivados ?? 0 }, (_, i) => ({ id: i + 1 }));
    }),
  };
  const bus = {
    mensajesEnDlq: jest.fn(async () => { if (opts.dlq instanceof Error) throw opts.dlq; return opts.dlq ?? { auditoria: 0, notificaciones: 0, stock: 0 }; }),
    reprocesarDlq: jest.fn(async () => { if (opts.reprocesar instanceof Error) throw opts.reprocesar; return opts.reprocesar ?? { reprocesados: 2, restantes: 1 }; }),
  };
  return { op: new OperacionEventos(db as never, bus as never), db, bus, consultas };
}

let salida: jest.SpyInstance; let errores: jest.SpyInstance;
beforeEach(() => {
  salida = jest.spyOn(console, 'log').mockImplementation(() => undefined);
  errores = jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe('OperacionEventos.estado', () => {
  it('junta el outbox (pendientes y en cuarentena) con los mensajes de cada DLQ', async () => {
    const { op } = crear({ outbox: { pendientes: 4, fallidos: 1 }, dlq: { auditoria: 0, notificaciones: 0, stock: 2 } });
    await expect(op.estado()).resolves.toEqual({
      outbox: { pendientes: 4, fallidos: 1 },
      broker_disponible: true,
      dlq: [
        { consumidor: 'auditoria', cola: 'q.posada.auditoria.dlq', mensajes: 0 },
        { consumidor: 'notificaciones', cola: 'q.posada.notificaciones.dlq', mensajes: 0 },
        { consumidor: 'stock', cola: 'q.posada.stock.dlq', mensajes: 2 },
      ],
    });
  });

  it('si RabbitMQ no responde igual devuelve el outbox y avisa que el broker no está disponible', async () => {
    const { op } = crear({ outbox: { pendientes: 3, fallidos: 0 }, dlq: new ErrorBrokerNoDisponible('RabbitMQ no disponible') });
    await expect(op.estado()).resolves.toEqual({ outbox: { pendientes: 3, fallidos: 0 }, broker_disponible: false, dlq: [] });
  });
});

describe('OperacionEventos.reactivarOutbox', () => {
  it('saca de cuarentena los eventos y reinicia su conteo; informa cuántos', async () => {
    const { op, consultas } = crear({ reactivados: 3 });
    await expect(op.reactivarOutbox('admin-1')).resolves.toEqual({ reactivados: 3 });
    expect(consultas[0].sql).toContain('fallido_en = NULL');
    expect(consultas[0].sql).toContain('intentos_publicacion = 0');
    expect(consultas[0].sql).toContain('WHERE fallido_en IS NOT NULL');
  });

  it('deja constancia de quién lo hizo', async () => {
    const { op } = crear({ reactivados: 1 });
    await op.reactivarOutbox('admin-1');
    expect(salida.mock.calls.map((c) => String(c[0])).join('\n')).toMatch(/"usuario_id":"admin-1".*"reactivados":1/);
  });
});

describe('OperacionEventos.reprocesarDlq', () => {
  it('consumidor desconocido: 404 y no toca el broker', async () => {
    const { op, bus } = crear();
    await expect(op.reprocesarDlq('otro', 10, 'admin-1')).rejects.toMatchObject({ status: 404 });
    expect(bus.reprocesarDlq).not.toHaveBeenCalled();
  });

  it('delega en el bus con el límite y devuelve lo reprocesado', async () => {
    const { op, bus } = crear();
    await expect(op.reprocesarDlq('stock', 50, 'admin-1')).resolves.toEqual({ consumidor: 'stock', reprocesados: 2, restantes: 1 });
    expect(bus.reprocesarDlq).toHaveBeenCalledWith('stock', 50);
  });

  it('audita al administrador, el consumidor y el resultado', async () => {
    const { op } = crear();
    await op.reprocesarDlq('stock', 50, 'admin-1');
    const log = salida.mock.calls.map((c) => String(c[0])).join('\n');
    expect(log).toContain('"msg":"auditoria"');
    expect(log).toContain('"usuario_id":"admin-1"');
    expect(log).toContain('"consumidor":"stock"');
    expect(log).toContain('"reprocesados":2');
  });

  it('RabbitMQ caído: 503 en vez de un error genérico', async () => {
    const { op } = crear({ reprocesar: new ErrorBrokerNoDisponible('RabbitMQ no disponible') });
    await expect(op.reprocesarDlq('stock', 10, 'admin-1')).rejects.toMatchObject({ status: 503 });
  });

  it('otros errores se propagan tal cual', async () => {
    const { op } = crear({ reprocesar: new Error('nack del broker') });
    await expect(op.reprocesarDlq('stock', 10, 'admin-1')).rejects.toThrow('nack del broker');
  });
});

describe('OperacionEventos.vigilar (alerta de la DLQ)', () => {
  it('publica los gauges de outbox y de cada DLQ', async () => {
    const { op } = crear({ outbox: { pendientes: 9, fallidos: 2 }, dlq: { auditoria: 0, notificaciones: 0, stock: 4 } });
    await op.vigilar();
    const t = renderizarMetricas();
    expect(t).toContain('posada_outbox_pendientes{servicio="all"} 9');
    expect(t).toContain('posada_outbox_fallidos{servicio="all"} 2');
    expect(t).toContain('posada_dlq_mensajes{servicio="all",consumidor="stock"} 4');
    expect(t).toContain('posada_dlq_mensajes{servicio="all",consumidor="auditoria"} 0');
  });

  it('con mensajes en una DLQ escribe un log de error (la alerta) con la cola y la cantidad', async () => {
    const { op } = crear({ dlq: { auditoria: 0, notificaciones: 0, stock: 4 } });
    await op.vigilar();
    const log = errores.mock.calls.map((c) => String(c[0])).join('\n');
    expect(log).toContain('"msg":"dlq_con_mensajes"');
    expect(log).toContain('"cola":"q.posada.stock.dlq"');
    expect(log).toContain('"mensajes":4');
  });

  it('con eventos del outbox en cuarentena escribe un log de error', async () => {
    const { op } = crear({ outbox: { pendientes: 0, fallidos: 3 } });
    await op.vigilar();
    expect(errores.mock.calls.map((c) => String(c[0])).join('\n')).toContain('"msg":"outbox_con_fallidos"');
  });

  it('todo en cero: sin alertas', async () => {
    const { op } = crear();
    await op.vigilar();
    expect(errores).not.toHaveBeenCalled();
  });

  it('si el broker no responde, no lanza ni alerta de DLQ (la caída ya la reportan otros logs)', async () => {
    const { op } = crear({ dlq: new ErrorBrokerNoDisponible('RabbitMQ no disponible') });
    await expect(op.vigilar()).resolves.toBeUndefined();
    expect(errores).not.toHaveBeenCalled();
  });
});
