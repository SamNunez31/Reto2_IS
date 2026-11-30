import { CallHandler, ExecutionContext, ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { lastValueFrom, Observable, of, throwError } from 'rxjs';
import { CacheDegradada, esFalloDeDependencia, FallbackDegradadoInterceptor } from './fallback-degradado';

describe('esFalloDeDependencia', () => {
  it.each([
    [Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' })],
    [Object.assign(new Error('terminating connection'), { code: '57P01' })],
    [Object.assign(new Error('too many connections'), { code: '53300' })],
    [Object.assign(new Error('x'), { code: '08006' })],
    [new Error('Connection terminated unexpectedly')],
    [new Error('timeout exceeded when trying to connect')],
    [new ServiceUnavailableException()],
  ])('%p es un fallo de la dependencia', (e) => expect(esFalloDeDependencia(e)).toBe(true));

  it.each([
    [new ForbiddenException()],
    [new TypeError('x is undefined')],
    [Object.assign(new Error('duplicate key'), { code: '23505' })],
  ])('%p NO lo es (un bug o un error del cliente no se tapa con caché)', (e) => expect(esFalloDeDependencia(e)).toBe(false));
});

describe('CacheDegradada', () => {
  it('devuelve lo guardado con su antigüedad en segundos y expira por edad máxima', () => {
    const c = new CacheDegradada(60, 10);
    c.guardar('k', { a: 1 }, 1_000);
    expect(c.leer('k', 31_000)).toEqual({ cuerpo: { a: 1 }, antiguedad_segundos: 30 });
    expect(c.leer('k', 62_000)).toBeUndefined();
  });
  it('guarda una copia: mutar el original no cambia lo cacheado', () => {
    const c = new CacheDegradada(60, 10);
    const o = { a: { b: 1 } };
    c.guardar('k', o, 0);
    o.a.b = 99;
    expect(c.leer('k', 1000)!.cuerpo).toEqual({ a: { b: 1 } });
  });
  it('tiene tope de entradas: descarta la más antigua', () => {
    const c = new CacheDegradada(60, 2);
    c.guardar('a', { n: 1 }, 0); c.guardar('b', { n: 2 }, 0); c.guardar('c', { n: 3 }, 0);
    expect(c.leer('a', 1)).toBeUndefined();
    expect(c.leer('c', 1)).toBeDefined();
  });
});

function ctx(req: Record<string, unknown>) {
  const cab: Record<string, string> = {};
  const res = { setHeader: (k: string, v: string) => { cab[k.toLowerCase()] = v; } };
  return { cab, ejecucion: { switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }) } as unknown as ExecutionContext };
}
const GET = { method: 'GET', originalUrl: '/api/v2/alojamientos/HTL-1', body: undefined };
const manejador = (obs: Observable<unknown>): CallHandler => ({ handle: () => obs });

describe('FallbackDegradadoInterceptor', () => {
  const caida = Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' });

  it('respuesta sana: la devuelve tal cual y la recuerda', async () => {
    const cache = new CacheDegradada(60, 10);
    const i = new FallbackDegradadoInterceptor(cache, () => 0);
    const { ejecucion, cab } = ctx(GET);
    const out = await lastValueFrom(i.intercept(ejecucion, manejador(of({ id: 'HTL-1', precio: 80 }))));
    expect(out).toEqual({ id: 'HTL-1', precio: 80 });
    expect(cab['x-degradado']).toBeUndefined();
  });

  it('si la dependencia falla y hay copia: devuelve el último dato con degradado:true y antigüedad, y lo avisa en cabecera', async () => {
    const cache = new CacheDegradada(60, 10);
    let t = 0;
    const i = new FallbackDegradadoInterceptor(cache, () => t);
    await lastValueFrom(i.intercept(ctx(GET).ejecucion, manejador(of({ id: 'HTL-1', precio: 80 }))));
    t = 12_000;
    const { ejecucion, cab } = ctx(GET);
    const out = await lastValueFrom(i.intercept(ejecucion, manejador(throwError(() => caida))));
    expect(out).toEqual({ id: 'HTL-1', precio: 80, degradado: true, antiguedad_segundos: 12 });
    expect(cab['x-degradado']).toBe('true');
  });

  it('si falla y no hay copia: 503 problem+json con Retry-After; nunca inventa un valor', async () => {
    const i = new FallbackDegradadoInterceptor(new CacheDegradada(60, 10), () => 0);
    await expect(lastValueFrom(i.intercept(ctx(GET).ejecucion, manejador(throwError(() => caida))))).rejects.toMatchObject({ status: 503, retryAfter: 5 });
  });

  it('copia vencida: 503 (un dato demasiado viejo es peor que un error honesto)', async () => {
    const cache = new CacheDegradada(60, 10);
    let t = 0;
    const i = new FallbackDegradadoInterceptor(cache, () => t);
    await lastValueFrom(i.intercept(ctx(GET).ejecucion, manejador(of({ id: 1 }))));
    t = 120_000;
    await expect(lastValueFrom(i.intercept(ctx(GET).ejecucion, manejador(throwError(() => caida))))).rejects.toMatchObject({ status: 503 });
  });

  it('un error del cliente (404, 403) o un bug se propaga igual, aunque haya copia', async () => {
    const cache = new CacheDegradada(60, 10);
    const i = new FallbackDegradadoInterceptor(cache, () => 0);
    await lastValueFrom(i.intercept(ctx(GET).ejecucion, manejador(of({ id: 1 }))));
    const prohibido = new ForbiddenException();
    await expect(lastValueFrom(i.intercept(ctx(GET).ejecucion, manejador(throwError(() => prohibido))))).rejects.toBe(prohibido);
  });

  it('la clave incluye el cuerpo (POST search distintos no se mezclan)', async () => {
    const cache = new CacheDegradada(60, 10);
    const i = new FallbackDegradadoInterceptor(cache, () => 0);
    const p = (body: unknown) => ({ method: 'POST', originalUrl: '/api/v1/search', body });
    await lastValueFrom(i.intercept(ctx(p({ ciudad: 'Quito' })).ejecucion, manejador(of({ ciudad: 'Quito', n: 3 }))));
    await expect(lastValueFrom(i.intercept(ctx(p({ ciudad: 'Cuenca' })).ejecucion, manejador(throwError(() => caida))))).rejects.toMatchObject({ status: 503 });
  });

  it('una respuesta vacía (304) no se cachea ni rompe nada', async () => {
    const i = new FallbackDegradadoInterceptor(new CacheDegradada(60, 10), () => 0);
    expect(await lastValueFrom(i.intercept(ctx(GET).ejecucion, manejador(of(undefined))))).toBeUndefined();
  });
});
