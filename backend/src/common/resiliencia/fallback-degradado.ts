import { CallHandler, ExecutionContext, HttpException, Injectable, NestInterceptor, Optional } from '@nestjs/common';
import { Observable, of, throwError } from 'rxjs';
import { catchError, tap } from 'rxjs/operators';
import { logJson } from '../logging/log-json';
import { ProblemException } from '../problem/problem';

const CODIGOS_NODE = new Set(['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EPIPE', 'EAI_AGAIN']);
const MENSAJE_CONEXION = /connection terminated|connect timeout|timeout exceeded|too many clients|server closed the connection|ECONN|socket hang up/i;

/**
 * ¿El error viene de que la dependencia (BD) no responde? Solo en ese caso se sirve una copia. Un 403, un 404, un
 * error de validación o un bug (TypeError) se propagan: taparlos con datos viejos escondería el problema real.
 */
export function esFalloDeDependencia(e: unknown): boolean {
  if (e instanceof HttpException) return [502, 503, 504].includes(e.getStatus());
  const err = e as { code?: unknown; message?: unknown } | null;
  const codigo = typeof err?.code === 'string' ? err.code : '';
  if (CODIGOS_NODE.has(codigo)) return true;
  // SQLSTATE: 08 conexión, 53 recursos insuficientes, 57P0x apagado/reinicio del servidor, 58 error del sistema.
  if (/^(08|53|58)/.test(codigo) || /^57P0/.test(codigo)) return true;
  return typeof err?.message === 'string' && MENSAJE_CONEXION.test(err.message);
}

interface Entrada {
  cuerpo: unknown;
  guardadoEn: number;
}

/** Último dato bueno por petición, en memoria del proceso. Con tope de entradas y edad máxima. */
export class CacheDegradada {
  private readonly datos = new Map<string, Entrada>();
  constructor(
    private readonly edadMaxSegundos: number,
    private readonly maxEntradas: number,
  ) {}

  guardar(clave: string, cuerpo: unknown, ahoraMs: number): void {
    this.datos.delete(clave); // reinsertar = pasa a ser la más reciente
    this.datos.set(clave, { cuerpo: structuredClone(cuerpo), guardadoEn: ahoraMs });
    while (this.datos.size > this.maxEntradas) this.datos.delete(this.datos.keys().next().value as string);
  }

  leer(clave: string, ahoraMs: number): { cuerpo: unknown; antiguedad_segundos: number } | undefined {
    const e = this.datos.get(clave);
    if (!e) return undefined;
    const antiguedad = Math.floor((ahoraMs - e.guardadoEn) / 1000);
    if (antiguedad > this.edadMaxSegundos) return undefined;
    return { cuerpo: structuredClone(e.cuerpo), antiguedad_segundos: antiguedad };
  }
}

const numeroEnv = (nombre: string, def: number): number => {
  const n = Number(process.env[nombre]);
  return Number.isFinite(n) && n > 0 ? n : def;
};

/** Caché compartida del proceso para las rutas de lectura del catálogo. */
let cacheGlobal: CacheDegradada | undefined;
export function cacheCatalogo(): CacheDegradada {
  return (cacheGlobal ??= new CacheDegradada(numeroEnv('FALLBACK_MAX_EDAD_S', 3600), numeroEnv('FALLBACK_MAX_ENTRADAS', 500)));
}

/**
 * Fallback honesto para lecturas del catálogo: si la BD no responde y hay una copia reciente, devuelve el último dato
 * conocido marcado `degradado: true` con su antigüedad (y `X-Degradado: true`). Sin copia vigente responde 503
 * problem+json con Retry-After. Nunca inventa ni sustituye valores.
 * Solo para lecturas de datos públicos: la clave no incluye al usuario. No usar en disponibilidad ni en operaciones de escritura.
 */
@Injectable()
export class FallbackDegradadoInterceptor implements NestInterceptor {
  private readonly cache: CacheDegradada;
  private readonly reloj: () => number;

  constructor(@Optional() cache?: CacheDegradada, @Optional() reloj?: () => number) {
    this.cache = cache ?? cacheCatalogo();
    this.reloj = reloj ?? Date.now;
  }

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = ctx.switchToHttp();
    const req = http.getRequest<{ method: string; originalUrl: string; body?: unknown }>();
    const res = http.getResponse<{ setHeader(k: string, v: string): void }>();
    const clave = `${req.method} ${req.originalUrl} ${req.body === undefined ? '' : JSON.stringify(req.body)}`;

    return next.handle().pipe(
      tap((cuerpo) => {
        if (cuerpo !== undefined && cuerpo !== null) this.cache.guardar(clave, cuerpo, this.reloj());
      }),
      catchError((err) => {
        if (!esFalloDeDependencia(err)) return throwError(() => err);
        const copia = this.cache.leer(clave, this.reloj());
        const motivo = err instanceof Error ? err.message : String(err);
        if (!copia) {
          logJson('error', 'fallback_sin_copia', { ruta: req.originalUrl, error: motivo });
          return throwError(
            () => new ProblemException(503, 'INTERNAL_ERROR', 'El catálogo no está disponible en este momento y no hay una copia reciente. Reintenta en unos segundos.', undefined, 5),
          );
        }
        logJson('warn', 'fallback_degradado', { ruta: req.originalUrl, antiguedad_segundos: copia.antiguedad_segundos, error: motivo });
        res.setHeader('X-Degradado', 'true');
        res.setHeader('Cache-Control', 'no-store'); // un dato viejo no debe quedarse en cachés del cliente ni de proxies
        const c = copia.cuerpo;
        const marcado = c && typeof c === 'object' && !Array.isArray(c) ? { ...(c as object), degradado: true, antiguedad_segundos: copia.antiguedad_segundos } : c;
        return of(marcado);
      }),
    );
  }
}
