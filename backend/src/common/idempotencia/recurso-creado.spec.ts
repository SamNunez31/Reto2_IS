import { CallHandler, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { defer, lastValueFrom } from 'rxjs';
import { Consulta, DbService } from '../../database/db.service';
import { IdempotenciaInterceptor } from './idempotencia.interceptor';
import { marcarRecurso, recursoYaCreado } from './recurso-creado';

const CLAVE = '22222222-2222-4222-8222-222222222222';
const OPERACION = 'orders.create.v2';

interface Fila {
  hash: string;
  estado: number | null;
  respuesta: Record<string, unknown> | null;
}

/**
 * Tabla `idempotencia` de una sola clave. Respeta la condición `respuesta IS NULL` solo si la consulta la pide.
 * `fallarGuardado` hace fallar el UPDATE que guarda la respuesta (fallo posterior al COMMIT).
 */
function tabla() {
  const estado = { fila: null as Fila | null, fallarGuardado: false };
  const query = async (sql: string, p: unknown[] = []): Promise<unknown[]> => {
    const f = estado.fila;
    const bloqueada = /respuesta IS NULL/.test(sql) && f?.respuesta != null;
    if (/^\s*INSERT INTO idempotencia/.test(sql)) {
      if (f) return [];
      estado.fila = { hash: p[3] as string, estado: null, respuesta: null };
      return [{ clave: CLAVE }];
    }
    if (/SET hash_solicitud/.test(sql)) return []; // la fila nunca está vencida en estas pruebas
    if (/SELECT respuesta->>'recurso_creado'/.test(sql)) return f && f.estado === null ? [{ id: f.respuesta?.recurso_creado ?? null }] : [];
    if (/^\s*SELECT hash_solicitud/.test(sql)) return f ? [{ hash_solicitud: f.hash, estado_http: f.estado, respuesta: f.respuesta }] : [];
    if (/UPDATE idempotencia SET estado_http/.test(sql)) {
      if (estado.fallarGuardado) throw new Error('conexión perdida al guardar la respuesta');
      if (f && !bloqueada) Object.assign(f, { estado: p[2], respuesta: JSON.parse(p[3] as string) });
      return [];
    }
    if (/UPDATE idempotencia SET respuesta/.test(sql)) {
      if (!f || f.estado !== null || bloqueada) return [];
      f.respuesta = JSON.parse(p[2] as string);
      return [{ clave: CLAVE }];
    }
    if (/DELETE FROM idempotencia/.test(sql)) {
      if (!bloqueada) estado.fila = null;
      return [];
    }
    throw new Error(`consulta no prevista: ${sql}`);
  };
  const db = { query, uno: async (s: string, p: unknown[]) => (await query(s, p))[0] ?? null } as unknown as DbService;
  return { db, q: query as unknown as Consulta, estado };
}

/** Un "servicio" que crea órdenes como lo hace el de v2: consulta la marca, crea y marca en la misma transacción. */
function escenario() {
  const t = tabla();
  const creadas: string[] = [];
  const control = { fallarAntesDeConfirmar: false };
  const servicio = async () => {
    const previa = await recursoYaCreado(t.db, 'u1', CLAVE, OPERACION);
    if (previa) return { orderId: previa };
    if (control.fallarAntesDeConfirmar) throw new Error('rollback');
    const id = `orden-${creadas.length + 1}`;
    await marcarRecurso(t.q, 'u1', CLAVE, { recurso_creado: id, external_order_id: `ORD-HTL-${id}` });
    creadas.push(id);
    return { orderId: id };
  };
  const reflector = { get: (k: string) => (k === 'operacionIdempotente' ? OPERACION : 201) } as unknown as Reflector;
  const interceptor = new IdempotenciaInterceptor(reflector, t.db);
  const pedir = (cuerpo: unknown = { a: 1 }) => {
    const res = { status: jest.fn(), setHeader: jest.fn() };
    const req = { user: { sub: 'u1' }, path: '/api/v2/alojamientos/orders/create', body: cuerpo, header: () => CLAVE };
    const ctx = { getHandler: () => () => undefined, switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }) } as unknown as ExecutionContext;
    const next: CallHandler = { handle: () => defer(servicio) };
    return { res, respuesta: lastValueFrom(interceptor.intercept(ctx, next)) };
  };
  return { ...t, creadas, control, pedir };
}

describe('Idempotencia: la orden ya confirmada no se vuelve a crear', () => {
  it('falla el guardado de la respuesta tras confirmar: la clave se conserva y el reintento devuelve la misma orden', async () => {
    const e = escenario();
    e.estado.fallarGuardado = true;
    await expect(e.pedir().respuesta).rejects.toThrow('conexión perdida');
    expect(e.estado.fila).not.toBeNull();
    e.estado.fallarGuardado = false;
    const reintento = e.pedir();
    await expect(reintento.respuesta).resolves.toEqual({ orderId: 'orden-1' });
    expect(reintento.res.setHeader).toHaveBeenCalledWith('Idempotent-Replayed', 'true');
    expect(e.creadas).toEqual(['orden-1']);
    expect(e.estado.fila?.estado).toBe(201);
  });

  it('el proceso muere antes de responder: el reintento inmediato recupera la orden sin esperar el plazo', async () => {
    const e = escenario();
    await e.pedir().respuesta;
    // Como quedaría la fila si el proceso hubiera muerto tras el COMMIT
    Object.assign(e.estado.fila as Fila, { estado: null, respuesta: { recurso_creado: 'orden-1', external_order_id: 'ORD-HTL-orden-1' } });
    await expect(e.pedir().respuesta).resolves.toEqual({ orderId: 'orden-1' });
    expect(e.creadas).toEqual(['orden-1']);
  });

  it('misma clave con otro cuerpo sobre una clave marcada: 422 y no ejecuta', async () => {
    const e = escenario();
    e.estado.fallarGuardado = true;
    await expect(e.pedir().respuesta).rejects.toThrow();
    e.estado.fallarGuardado = false;
    await expect(e.pedir({ a: 2 }).respuesta).rejects.toMatchObject({ status: 422 });
    expect(e.creadas).toEqual(['orden-1']);
  });

  it('si la transacción no confirma, la clave se libera y el reintento crea la orden', async () => {
    const e = escenario();
    e.control.fallarAntesDeConfirmar = true;
    await expect(e.pedir().respuesta).rejects.toThrow('rollback');
    expect(e.estado.fila).toBeNull();
    e.control.fallarAntesDeConfirmar = false;
    await expect(e.pedir().respuesta).resolves.toEqual({ orderId: 'orden-1' });
  });

  it('dos ejecuciones sobre la misma clave: la segunda no puede marcar y debe deshacer su transacción', async () => {
    const t = tabla();
    t.estado.fila = { hash: 'x', estado: null, respuesta: null };
    await marcarRecurso(t.q, 'u1', CLAVE, { recurso_creado: 'orden-1', external_order_id: 'A' });
    await expect(marcarRecurso(t.q, 'u1', CLAVE, { recurso_creado: 'orden-2', external_order_id: 'B' })).rejects.toMatchObject({ status: 409 });
    expect(t.estado.fila?.respuesta?.recurso_creado).toBe('orden-1');
  });
});
