import { cabecerasCorrelacion, correlacionActual, correlacionDeCabeceras, ejecutarConCorrelacion } from './contexto';
import { logJson } from '../logging/log-json';
import { correlacionMiddleware } from '../middleware/http-middlewares';

const UUID = '3f2b8c1e-9d4a-4b6f-8a2e-1c5d7e9f0a3b';
const TRAZA = '3f2b8c1e9d4a4b6f8a2e1c5d7e9f0a3b';

describe('contexto de correlación', () => {
  it('fuera de una petición no hay correlación y no se inventan cabeceras', () => {
    expect(correlacionActual()).toBeUndefined();
    expect(cabecerasCorrelacion()).toEqual({});
  });

  it('el id sobrevive a los await dentro del contexto', async () => {
    const visto = await ejecutarConCorrelacion(UUID, async () => {
      await new Promise((r) => setTimeout(r, 5));
      await Promise.resolve();
      return correlacionActual();
    });
    expect(visto).toBe(UUID);
    expect(correlacionActual()).toBeUndefined();
  });

  it('dos contextos concurrentes no se mezclan', async () => {
    const leer = (id: string, ms: number) => ejecutarConCorrelacion(id, async () => { await new Promise((r) => setTimeout(r, ms)); return correlacionActual(); });
    await expect(Promise.all([leer('aaaa-1', 20), leer('bbbb-2', 1)])).resolves.toEqual(['aaaa-1', 'bbbb-2']);
  });

  it('las cabeceras salientes llevan X-Correlation-Id y un traceparent W3C cuyo trace-id es el UUID sin guiones', () => {
    const h = ejecutarConCorrelacion(UUID, () => cabecerasCorrelacion());
    expect(h['x-correlation-id']).toBe(UUID);
    expect(h.traceparent).toMatch(new RegExp(`^00-${TRAZA}-[0-9a-f]{16}-01$`));
  });

  it('si el id no puede ser un trace-id (no es de 32 hex), solo va X-Correlation-Id', () => {
    expect(ejecutarConCorrelacion('checkin-abc12345', () => cabecerasCorrelacion())).toEqual({ 'x-correlation-id': 'checkin-abc12345' });
  });
});

describe('correlacionDeCabeceras', () => {
  it('prefiere un X-Correlation-Id válido', () => {
    expect(correlacionDeCabeceras('mi-id-123', `00-${TRAZA}-00f067aa0ba902b7-01`)).toBe('mi-id-123');
  });

  it('sin X-Correlation-Id válido usa el trace-id del traceparent', () => {
    expect(correlacionDeCabeceras(undefined, `00-${TRAZA}-00f067aa0ba902b7-01`)).toBe(TRAZA);
    expect(correlacionDeCabeceras('x', `00-${TRAZA}-00f067aa0ba902b7-01`)).toBe(TRAZA); // "x" es demasiado corto
  });

  it('un traceparent mal formado o con trace-id en ceros se ignora y se genera un UUID', () => {
    for (const malo of ['basura', `00-${'0'.repeat(32)}-00f067aa0ba902b7-01`, `ff-${TRAZA}-00f067aa0ba902b7-01`]) {
      expect(correlacionDeCabeceras(undefined, malo)).toMatch(/^[0-9a-f-]{36}$/);
    }
    expect(correlacionDeCabeceras(undefined, undefined)).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('un X-Correlation-Id inválido (caracteres raros) no se acepta', () => {
    expect(correlacionDeCabeceras('hola mundo\nmalo', undefined)).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('correlacionMiddleware con contexto', () => {
  function pedir(cabeceras: Record<string, string>) {
    const req = { header: (n: string) => cabeceras[n.toLowerCase()], method: 'GET', path: '/x' } as never;
    const res = { setHeader: jest.fn(), on: jest.fn() } as never;
    let dentro: string | undefined;
    correlacionMiddleware(req, res, () => { dentro = correlacionActual(); });
    return { dentro, req: req as { correlationId?: string }, res: res as { setHeader: jest.Mock } };
  }

  it('el resto de la petición corre con la correlación activa y la devuelve en la respuesta', () => {
    const r = pedir({ 'x-correlation-id': 'kong-123456' });
    expect(r.dentro).toBe('kong-123456');
    expect(r.req.correlationId).toBe('kong-123456');
    expect(r.res.setHeader).toHaveBeenCalledWith('X-Correlation-Id', 'kong-123456');
  });

  it('acepta solo traceparent (clientes con OpenTelemetry)', () => {
    expect(pedir({ traceparent: `00-${TRAZA}-00f067aa0ba902b7-01` }).dentro).toBe(TRAZA);
  });
});

describe('logJson con contexto', () => {
  let salida: jest.SpyInstance;
  beforeEach(() => { salida = jest.spyOn(console, 'log').mockImplementation(() => undefined); });
  afterEach(() => jest.restoreAllMocks());
  const ultimo = () => JSON.parse(String(salida.mock.calls[0][0]));

  it('añade correlation_id a cada log escrito dentro de una petición', () => {
    ejecutarConCorrelacion(UUID, () => logJson('info', 'prueba', { a: 1 }));
    expect(ultimo()).toMatchObject({ msg: 'prueba', a: 1, correlation_id: UUID });
  });

  it('respeta un correlation_id explícito y no inventa uno fuera del contexto', () => {
    ejecutarConCorrelacion(UUID, () => logJson('info', 'prueba', { correlation_id: 'otro-1234' }));
    expect(ultimo().correlation_id).toBe('otro-1234');
    salida.mockClear();
    logJson('info', 'prueba');
    expect(ultimo()).not.toHaveProperty('correlation_id');
  });
});
