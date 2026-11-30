import { timingSafeEqual } from 'crypto';
import { NextFunction, Request, Response } from 'express';
import { construirProblema } from '../problem/problem';

/** Cabecera que solo Kong añade; el servicio la compara con GATEWAY_SHARED_SECRET (D-01). */
export const CABECERA_SECRETO_GATEWAY = 'x-gateway-secret';
export const LARGO_MINIMO_SECRETO_GATEWAY = 24;

/** Salud: se deja sondear directamente (no expone datos). */
const SALUD = /^\/(health|api\/v1\/health|api\/v2\/alojamientos\/health)\/?$/;

/**
 * D-01: con ingress `external` un servicio es alcanzable saltándose a Kong. Si GATEWAY_SHARED_SECRET está definido,
 * solo se atiende lo que trae el secreto que Kong inyecta; el resto recibe 401. Sin la variable (desarrollo local,
 * monolito) no exige nada. Un secreto definido pero corto falla cerrado: nunca deja el servicio abierto por error de configuración.
 * `/metrics` se registra antes en main.ts y conserva su propio METRICS_TOKEN.
 */
export function gatewaySecretoMiddleware(req: Request, res: Response, next: NextFunction): void {
  const esperado = process.env.GATEWAY_SHARED_SECRET ?? '';
  if (esperado === '' || SALUD.test(req.path)) {
    next();
    return;
  }
  const recibido = req.header(CABECERA_SECRETO_GATEWAY) ?? '';
  const a = Buffer.from(recibido);
  const b = Buffer.from(esperado);
  if (esperado.length >= LARGO_MINIMO_SECRETO_GATEWAY && a.length === b.length && timingSafeEqual(a, b)) {
    next();
    return;
  }
  const problema = construirProblema(401, 'UNAUTHORIZED', 'Este servicio solo atiende peticiones que llegan por el gateway.', undefined, {
    instance: req.path,
    correlation_id: req.correlationId,
  });
  res.status(401).type('application/problem+json').json(problema);
}
