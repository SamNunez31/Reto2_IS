import 'reflect-metadata';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { ROLES } from '../../common/auth/decorators';
import { AdminController } from './admin.controller';
import { ReprocesarDlqDto } from './dto/admin.dto';

const admin = { sub: 'a0000000-0000-4000-8000-000000000001', rol: 'ADMIN' } as never;

function crear() {
  const operacion = {
    estado: jest.fn(async () => ({ outbox: { pendientes: 1, fallidos: 0 }, broker_disponible: true, dlq: [] })),
    reprocesarDlq: jest.fn(async () => ({ consumidor: 'stock', reprocesados: 2, restantes: 0 })),
    reactivarOutbox: jest.fn(async () => ({ reactivados: 3 })),
  };
  return { c: new AdminController({} as never, {} as never, operacion as never), operacion };
}

describe('AdminController: operación de eventos', () => {
  it('GET events/status devuelve el estado envuelto en data', async () => {
    const { c } = crear();
    await expect(c.estadoEventos()).resolves.toMatchObject({ data: { outbox: { pendientes: 1, fallidos: 0 }, broker_disponible: true } });
  });

  it('POST events/dlq/:consumidor/replay usa el límite del cuerpo (100 por defecto) y el usuario del token', async () => {
    const { c, operacion } = crear();
    await c.reprocesarDlq('stock', plainToInstance(ReprocesarDlqDto, { limite: 25 }), admin);
    expect(operacion.reprocesarDlq).toHaveBeenCalledWith('stock', 25, (admin as { sub: string }).sub);
    await c.reprocesarDlq('stock', plainToInstance(ReprocesarDlqDto, {}), admin);
    expect(operacion.reprocesarDlq).toHaveBeenLastCalledWith('stock', 100, (admin as { sub: string }).sub);
  });

  it('POST events/outbox/retry reactiva y devuelve cuántos', async () => {
    const { c, operacion } = crear();
    await expect(c.reactivarOutbox(admin)).resolves.toMatchObject({ data: { reactivados: 3 } });
    expect(operacion.reactivarOutbox).toHaveBeenCalledWith((admin as { sub: string }).sub);
  });

  it('RBAC: todo el controlador es solo para ADMIN (las rutas nuevas heredan el rol y ninguna es pública)', () => {
    expect(Reflect.getMetadata(ROLES, AdminController)).toEqual(['ADMIN']);
    for (const m of ['estadoEventos', 'reprocesarDlq', 'reactivarOutbox']) {
      expect(Reflect.getMetadata('esPublico', AdminController.prototype[m as keyof AdminController])).toBeUndefined();
    }
  });
});

describe('ReprocesarDlqDto', () => {
  const errores = async (o: object) => (await validate(plainToInstance(ReprocesarDlqDto, o))).map((e) => e.property);

  it('acepta vacío y límites de 1 a 500', async () => {
    expect(await errores({})).toEqual([]);
    expect(await errores({ limite: 1 })).toEqual([]);
    expect(await errores({ limite: 500 })).toEqual([]);
  });

  it('rechaza 0, 501, decimales y texto', async () => {
    for (const limite of [0, 501, 2.5, 'mucho', -1]) expect(await errores({ limite })).toEqual(['limite']);
  });
});
