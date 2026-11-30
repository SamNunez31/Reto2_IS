import { NextFunction, Request, Response } from 'express';
import { construirProblema } from '../problem/problem';
import { correlacionDeCabeceras, ejecutarConCorrelacion } from '../correlacion/contexto';
import { logJson } from '../logging/log-json';

declare module 'express-serve-static-core' {
  interface Request {
    correlationId?: string;
  }
}

/**
 * Toma X-Correlation-Id del cliente (o el trace-id de un `traceparent`; si no, genera uno), lo devuelve, registra la petición
 * y deja el id en el contexto asíncrono: todo lo que ocurra durante la petición (logs, BD, eventos) lo hereda.
 */
export function correlacionMiddleware(req: Request, res: Response, next: NextFunction): void {
  const id = correlacionDeCabeceras(req.header('x-correlation-id'), req.header('traceparent'));
  req.correlationId = id;
  res.setHeader('X-Correlation-Id', id);
  const inicio = Date.now();
  res.on('finish', () => {
    logJson('info', 'http', {
      correlation_id: id,
      method: req.method,
      path: req.path, // sin query string: puede llevar datos personales
      status: res.statusCode,
      ms: Date.now() - inicio,
    });
  });
  ejecutarConCorrelacion(id, next);
}

/** En producción (detrás del proxy/ingress) redirige HTTP -> HTTPS. */
export function redireccionHttpsMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (req.header('x-forwarded-proto') === 'http') {
    res.redirect(301, `https://${req.get('host')}${req.originalUrl}`);
    return;
  }
  next();
}

/** Errores del parser JSON (cuerpo mal formado o > 100 kb) también como ProblemDetails. */
export function errorParserMiddleware(err: { type?: string; status?: number }, _req: Request, res: Response, next: NextFunction): void {
  if (!err || !err.type) {
    next(err);
    return;
  }
  const status = err.type === 'entity.too.large' ? 413 : 400;
  const detail = status === 413 ? 'El cuerpo supera el límite de 100 kb' : 'El cuerpo no es un JSON válido';
  res.status(status).type('application/problem+json').send(JSON.stringify(construirProblema(status, 'VALIDATION_FAILED', detail)));
}
