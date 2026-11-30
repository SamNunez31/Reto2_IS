import { ejecutarConCorrelacion } from '../common/correlacion/contexto';
import { DbService } from './db.service';

/** DataSource falso: registra en orden lo que ocurre en la conexión. */
function crear() {
  const orden: string[] = [];
  const qr = {
    connect: jest.fn(async () => { orden.push('connect'); }),
    startTransaction: jest.fn(async () => { orden.push('begin'); }),
    commitTransaction: jest.fn(async () => { orden.push('commit'); }),
    rollbackTransaction: jest.fn(async () => { orden.push('rollback'); }),
    release: jest.fn(async () => { orden.push('release'); }),
    query: jest.fn(async (sql: string, params?: unknown[]) => { orden.push(`sql:${sql.slice(0, 40)}|${JSON.stringify(params ?? [])}`); return { records: [] }; }),
  };
  const db = new DbService({ createQueryRunner: () => qr } as never);
  return { db, orden, qr };
}
const ID = '3f2b8c1e-9d4a-4b6f-8a2e-1c5d7e9f0a3b';
const MARCA = `sql:SELECT set_config('app.traza_id', $1, tr|["${ID}"]`;

describe('DbService: la traza viaja a la BD', () => {
  it('transaccion marca la transacción con el id de la petición antes de ejecutar el trabajo', async () => {
    const { db, orden } = crear();
    await ejecutarConCorrelacion(ID, () => db.transaccion(async (q) => { await q('SELECT 1'); }));
    expect(orden).toEqual(['connect', 'begin', MARCA, 'sql:SELECT 1|[]', 'commit', 'release']);
  });

  it('simular también (y sigue deshaciendo siempre)', async () => {
    const { db, orden } = crear();
    await ejecutarConCorrelacion(ID, () => db.simular(async (q) => { await q('SELECT 1'); }));
    expect(orden).toEqual(['connect', 'begin', MARCA, 'sql:SELECT 1|[]', 'rollback', 'release']);
  });

  it('sin petición activa (jobs, scripts) no hay marca y no se gasta una consulta de más', async () => {
    const { db, orden } = crear();
    await db.transaccion(async (q) => { await q('SELECT 1'); });
    expect(orden).toEqual(['connect', 'begin', 'sql:SELECT 1|[]', 'commit', 'release']);
  });

  it('si el trabajo falla, hace rollback y relanza (la marca no cambia eso)', async () => {
    const { db, orden } = crear();
    await expect(ejecutarConCorrelacion(ID, () => db.transaccion(async () => { throw new Error('boom'); }))).rejects.toThrow('boom');
    expect(orden).toEqual(['connect', 'begin', MARCA, 'rollback', 'release']);
  });
});

describe('DbService: verificación de tablas al arrancar', () => {
  const conTablas = (n: number) => {
    const qr = { release: jest.fn(), query: jest.fn(async () => ({ records: [{ n }] })) };
    return new DbService({ createQueryRunner: () => qr } as never);
  };
  it.each([31, 33])('acepta %i tablas (antes y después de la migración del pipeline de reporte)', async (n) => {
    await expect(conTablas(n).onApplicationBootstrap()).resolves.toBeUndefined();
  });
  it.each([27, 34])('rechaza %i tablas', async (n) => {
    await expect(conTablas(n).onApplicationBootstrap()).rejects.toThrow(/tablas en booking/);
  });
});
