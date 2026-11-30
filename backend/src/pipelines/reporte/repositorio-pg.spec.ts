import { crearPublicadorPg, crearRepositorioPg } from './repositorio-pg';

function pool(fallaEn?: RegExp) {
  const sqls: Array<{ sql: string; params?: unknown[] }> = [];
  const cliente = {
    query: jest.fn(async (sql: string, params?: unknown[]) => {
      sqls.push({ sql, params });
      if (fallaEn?.test(sql)) throw new Error('boom');
      return { rows: [] };
    }),
    release: jest.fn(),
  };
  return { pool: { connect: async () => cliente, query: cliente.query } as never, sqls, cliente };
}
const FILA = { alojamiento_codigo: 1, nombre: 'A', ciudad: 'Q', reservas: 1, noches: 2, ingresos: 100, reservas_booking: 0, reservas_directas: 1, reservas_canceladas: 0 };
const CORRIDA = '11111111-1111-4111-8111-111111111111';

describe('repositorio Postgres del reporte', () => {
  it('carga en una transacción: upsert por clave natural, dead-letter y limpieza de lo que ya no existe', async () => {
    const { pool: p, sqls, cliente } = pool();
    await crearRepositorioPg(p).cargar(CORRIDA, [FILA], [{ fuente: 'reservas', clave: 'BK-9', razon: 'Precio inválido', registro: { total: 0 } }]);
    const textos = sqls.map((s) => s.sql.replace(/\s+/g, ' ').trim());
    expect(textos[0]).toBe('BEGIN');
    expect(textos.some((t) => /INSERT INTO pipeline_ocupacion/.test(t) && /ON CONFLICT \(alojamiento_codigo\) DO UPDATE/.test(t))).toBe(true);
    expect(textos.some((t) => /INSERT INTO pipeline_dead_letter/.test(t) && /ON CONFLICT \(fuente, clave, razon\) DO UPDATE/.test(t))).toBe(true);
    expect(textos.some((t) => /DELETE FROM pipeline_ocupacion WHERE corrida_id <> \$1/.test(t))).toBe(true);
    expect(textos[textos.length - 1]).toBe('COMMIT');
    expect(cliente.release).toHaveBeenCalled();
    const dl = sqls.find((s) => /INSERT INTO pipeline_dead_letter/.test(s.sql))!;
    expect(dl.params).toEqual(['reservas', 'BK-9', 'Precio inválido', JSON.stringify({ total: 0 }), CORRIDA]);
  });

  it('si algo falla hace ROLLBACK, libera la conexión y propaga el error', async () => {
    const { pool: p, sqls, cliente } = pool(/INSERT INTO pipeline_dead_letter/);
    await expect(crearRepositorioPg(p).cargar(CORRIDA, [FILA], [{ fuente: 'reservas', clave: 'x', razon: 'r', registro: {} }])).rejects.toThrow('boom');
    expect(sqls[sqls.length - 1].sql).toBe('ROLLBACK');
    expect(cliente.release).toHaveBeenCalled();
  });
});

describe('publicador del evento de cierre', () => {
  it('inserta en el outbox pipeline.reporte.completado con la corrida como agregado y correlación', async () => {
    const { pool: p, sqls } = pool();
    const resumen = { corrida_id: CORRIDA, alojamientos_leidos: 1, reservas_leidas: 2, filas_cargadas: 1, rechazadas: 0, duplicados_descartados: 0, duracion_ms: 10 };
    await crearPublicadorPg(p).completado(resumen);
    expect(sqls[0].sql).toMatch(/INSERT INTO evento_outbox/);
    expect(sqls[0].params).toEqual(['pipeline.reporte.completado', 'reporte', CORRIDA, CORRIDA, JSON.stringify(resumen)]);
  });
});
