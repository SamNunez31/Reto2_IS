import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { DbService } from '../../database/db.service';
import { AuthService } from './auth.service';

const WEB = 'http://localhost:4200';

/** AuthService con una cuenta activa existente y las variables de entorno indicadas. */
function servicio(entorno: Record<string, string>) {
  const db = {
    uno: async () => ({ id: 'u-1' }),
    query: async () => [],
  } as unknown as DbService;
  const variables: Record<string, string> = { PUBLIC_WEB_URL: WEB, ...entorno };
  const config = { get: (clave: string) => variables[clave] } as unknown as ConfigService;
  return new AuthService(db, {} as JwtService, config);
}

describe('Recuperación de clave: el enlace con el token no sale de desarrollo', () => {
  it.each<[string, Record<string, string>]>([
    ['sin APP_ENV ni NODE_ENV', {}],
    ['sin APP_ENV y NODE_ENV=production', { NODE_ENV: 'production' }],
    ['APP_ENV=development y NODE_ENV=production', { APP_ENV: 'development', NODE_ENV: 'production' }],
    ['APP_ENV=production', { APP_ENV: 'production' }],
    ['APP_ENV=prod (valor no previsto)', { APP_ENV: 'prod' }],
    ['APP_ENV=Production (otras mayúsculas)', { APP_ENV: 'Production' }],
    ['APP_ENV=staging', { APP_ENV: 'staging' }],
  ])('%s -> respuesta sin enlace', async (_caso, entorno) => {
    await expect(servicio(entorno).olvideClave({ email: 'ana@correo.com' })).resolves.toEqual({});
  });

  it.each<[string, Record<string, string>]>([
    ['APP_ENV=development', { APP_ENV: 'development' }],
    ['APP_ENV=development y NODE_ENV=development', { APP_ENV: 'development', NODE_ENV: 'development' }],
  ])('%s -> devuelve el enlace simulado', async (_caso, entorno) => {
    const respuesta = await servicio(entorno).olvideClave({ email: 'ana@correo.com' });
    expect(respuesta.enlace_simulado).toMatch(new RegExp(`^${WEB}/restablecer-clave\\?token=[0-9a-f]{64}$`));
  });
});
