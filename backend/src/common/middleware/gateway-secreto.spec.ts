import { Request, Response } from 'express';
import { gatewaySecretoMiddleware, CABECERA_SECRETO_GATEWAY } from './gateway-secreto';

const SECRETO = 'secreto-del-gateway-de-prueba-0123456789';

function peticion(ruta: string, cabeceras: Record<string, string> = {}, metodo = 'GET'): Request {
  return {
    method: metodo,
    path: ruta,
    correlationId: 'corr-1',
    header: (nombre: string) => cabeceras[nombre.toLowerCase()],
  } as unknown as Request;
}

interface RespuestaFalsa {
  codigo?: number;
  tipo?: string;
  cuerpo?: unknown;
  status(c: number): RespuestaFalsa;
  type(t: string): RespuestaFalsa;
  json(b: unknown): RespuestaFalsa;
}

function respuesta(): RespuestaFalsa & Response {
  const res: RespuestaFalsa = {
    status: (c) => ((res.codigo = c), res),
    type: (t) => ((res.tipo = t), res),
    json: (b) => ((res.cuerpo = b), res),
  };
  return res as RespuestaFalsa & Response;
}

describe('gatewaySecretoMiddleware (D-01: los servicios solo atienden lo que llega por Kong)', () => {
  const original = process.env.GATEWAY_SHARED_SECRET;
  afterEach(() => {
    if (original === undefined) delete process.env.GATEWAY_SHARED_SECRET;
    else process.env.GATEWAY_SHARED_SECRET = original;
  });

  it('sin GATEWAY_SHARED_SECRET configurado no exige nada (desarrollo local y monolito)', () => {
    delete process.env.GATEWAY_SHARED_SECRET;
    const next = jest.fn();
    gatewaySecretoMiddleware(peticion('/api/v1/search'), respuesta(), next);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('con el secreto correcto en la cabecera deja pasar', () => {
    process.env.GATEWAY_SHARED_SECRET = SECRETO;
    const next = jest.fn();
    gatewaySecretoMiddleware(peticion('/api/v1/search', { [CABECERA_SECRETO_GATEWAY]: SECRETO }), respuesta(), next);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('sin la cabecera responde 401 problem+json y no llama a next', () => {
    process.env.GATEWAY_SHARED_SECRET = SECRETO;
    const next = jest.fn();
    const res = respuesta();
    gatewaySecretoMiddleware(peticion('/api/v1/search'), res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.codigo).toBe(401);
    expect(res.tipo).toBe('application/problem+json');
    expect(res.cuerpo).toMatchObject({ status: 401, code: 'UNAUTHORIZED' });
  });

  it('rechaza un secreto distinto, de igual o distinta longitud', () => {
    process.env.GATEWAY_SHARED_SECRET = SECRETO;
    for (const mal of [SECRETO.replace('0', '1'), 'corto', SECRETO + 'x']) {
      const next = jest.fn();
      const res = respuesta();
      gatewaySecretoMiddleware(peticion('/api/v1/search', { [CABECERA_SECRETO_GATEWAY]: mal }), res, next);
      expect(next).not.toHaveBeenCalled();
      expect(res.codigo).toBe(401);
    }
  });

  it('la respuesta de rechazo no revela el secreto esperado', () => {
    process.env.GATEWAY_SHARED_SECRET = SECRETO;
    const res = respuesta();
    gatewaySecretoMiddleware(peticion('/api/v1/search', { [CABECERA_SECRETO_GATEWAY]: 'otro' }), res, jest.fn());
    expect(JSON.stringify(res.cuerpo)).not.toContain(SECRETO);
  });

  it('las rutas de salud quedan exentas para poder sondear el servicio', () => {
    process.env.GATEWAY_SHARED_SECRET = SECRETO;
    for (const ruta of ['/health', '/api/v1/health', '/api/v2/alojamientos/health']) {
      const next = jest.fn();
      gatewaySecretoMiddleware(peticion(ruta), respuesta(), next);
      expect(next).toHaveBeenCalledTimes(1);
    }
  });

  it('falla cerrado si el secreto configurado es demasiado corto (<24 caracteres)', () => {
    process.env.GATEWAY_SHARED_SECRET = 'corto';
    const next = jest.fn();
    const res = respuesta();
    gatewaySecretoMiddleware(peticion('/api/v1/search', { [CABECERA_SECRETO_GATEWAY]: 'corto' }), res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.codigo).toBe(401);
  });
});
