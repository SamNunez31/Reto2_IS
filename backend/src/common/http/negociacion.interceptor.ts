import {
  CallHandler, ExecutionContext, Injectable, NestInterceptor, NotAcceptableException, SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { aHal, jsonLdAlojamiento, jsonLdHabitaciones, jsonLdOrden } from './representaciones';

const MONEDA_CATALOGO = 'USD';

export type TipoRecurso = 'orden' | 'alojamiento' | 'habitaciones';
const CLAVE = 'representacion:tipo';

/** Marca la ruta como negociable e indica de qué recurso es el cuerpo. */
export const Representacion = (tipo: TipoRecurso) => SetMetadata(CLAVE, tipo);

const JSON_PLANO = 'application/json';
const HAL = 'application/hal+json';
const LD = 'application/ld+json';
const OFRECIDOS = [JSON_PLANO, HAL, LD];

/** Elige el tipo según Accept y q; un comodín (asterisco/asterisco o application/asterisco) equivale al JSON de siempre. */
export function elegirTipo(accept: string | undefined): string | null {
  if (!accept || !accept.trim()) return JSON_PLANO;
  const pedidos = accept
    .split(',')
    .map((p, i) => {
      const [tipo, ...params] = p.trim().split(';');
      const q = params.map((x) => x.trim()).find((x) => x.startsWith('q='));
      const peso = q ? Number(q.slice(2)) : 1;
      return { tipo: tipo.trim().toLowerCase(), q: Number.isNaN(peso) ? 0 : peso, i };
    })
    .filter((p) => p.tipo && p.q > 0)
    .sort((a, b) => b.q - a.q || a.i - b.i);
  for (const p of pedidos) {
    if (OFRECIDOS.includes(p.tipo)) return p.tipo;
    if (p.tipo === '*/*' || p.tipo === 'application/*') return JSON_PLANO;
  }
  return null;
}

@Injectable()
export class NegociacionInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const tipoRecurso = this.reflector.get<TipoRecurso | undefined>(CLAVE, ctx.getHandler());
    if (!tipoRecurso) return next.handle();

    const http = ctx.switchToHttp();
    const req = http.getRequest();
    const res = http.getResponse();

    const previo = res.getHeader?.('Vary');
    res.setHeader('Vary', previo && !/\bAccept\b/i.test(String(previo)) ? `${previo}, Accept` : (previo ?? 'Accept'));

    const elegido = elegirTipo(req.headers?.accept);
    if (!elegido) {
      throw new NotAcceptableException(
        `Representaciones disponibles: ${OFRECIDOS.join(', ')}`,
      );
    }
    if (elegido === JSON_PLANO) return next.handle();

    return next.handle().pipe(
      map((cuerpo) => {
        if (cuerpo === undefined || cuerpo === null) return cuerpo;
        res.type(elegido);
        // El JSON por defecto no lleva moneda (contrato v2); en las variantes negociadas los precios se declaran en la moneda del catálogo.
        const recurso = tipoRecurso === 'habitaciones' ? { currency: MONEDA_CATALOGO, ...(cuerpo as Record<string, unknown>) } : (cuerpo as Record<string, unknown>);
        if (elegido === HAL) return aHal(recurso, tipoRecurso === 'habitaciones' ? ['habitaciones'] : []);
        if (tipoRecurso === 'orden') return jsonLdOrden(recurso);
        return tipoRecurso === 'habitaciones' ? jsonLdHabitaciones(recurso) : jsonLdAlojamiento(recurso);
      }),
    );
  }
}
