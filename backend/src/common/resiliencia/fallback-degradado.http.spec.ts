import 'reflect-metadata';
import { Controller, Get, Header, INestApplication, Module, Post, UseInterceptors } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { CacheDegradada, FallbackDegradadoInterceptor } from './fallback-degradado';

let caida = false;
const cache = new CacheDegradada(3600, 50);

@Controller('t')
class Ctrl {
  @Get('detalle')
  @Header('Cache-Control', 'public, max-age=300')
  @UseInterceptors(new FallbackDegradadoInterceptor(cache))
  detalle(): Record<string, unknown> {
    if (caida) throw Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' });
    return { id: 'HTL-1', desde: 80 };
  }
  @Post('otra')
  @UseInterceptors(new FallbackDegradadoInterceptor(cache))
  otra(): Record<string, unknown> {
    throw Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' });
  }
}
@Module({ controllers: [Ctrl] })
class Mod {}

describe('fallback degradado sobre HTTP real', () => {
  let app: INestApplication;
  let base: string;
  beforeAll(async () => {
    app = await NestFactory.create(Mod, { logger: false });
    await app.listen(0);
    base = await app.getUrl();
  });
  afterAll(async () => { await app.close(); });

  it('sano: 200 con el dato y la cabecera de caché del endpoint', async () => {
    const r = await fetch(`${base}/t/detalle`);
    expect(r.status).toBe(200);
    expect(r.headers.get('cache-control')).toBe('public, max-age=300');
    expect(await r.json()).toEqual({ id: 'HTL-1', desde: 80 });
  });

  it('con la BD caída: 200 degradado, X-Degradado y NO cacheable por el cliente ni por proxies', async () => {
    caida = true;
    const r = await fetch(`${base}/t/detalle`);
    expect(r.status).toBe(200);
    expect(r.headers.get('x-degradado')).toBe('true');
    expect(r.headers.get('cache-control')).toBe('no-store');
    const cuerpo = (await r.json()) as Record<string, unknown>;
    expect(cuerpo).toMatchObject({ id: 'HTL-1', desde: 80, degradado: true });
    expect(typeof cuerpo.antiguedad_segundos).toBe('number');
  });

  it('con la BD caída y sin copia: 503', async () => {
    caida = true;
    const r = await fetch(`${base}/t/otra`, { method: 'POST' });
    expect(r.status).toBe(503);
  });
});
