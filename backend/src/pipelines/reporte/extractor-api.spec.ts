import { crearExtractorApi } from './extractor-api';

const pagina = (items: unknown[], total: number, offset: number) => ({ ok: true, status: 200, json: async () => ({ status: 'success', data: { items, total, limit: 2, offset } }) });

describe('extractor por API', () => {
  it('pide las páginas hasta completar el total, con Bearer y correlación', async () => {
    const f = jest.fn()
      .mockResolvedValueOnce(pagina([{ codigo: 1, nombre: 'A', ciudad: 'Q', estado: 'PUBLICADO' }, { codigo: 2, nombre: 'B', ciudad: 'Q', estado: 'PUBLICADO' }], 3, 0))
      .mockResolvedValueOnce(pagina([{ codigo: 3, nombre: 'C', ciudad: 'Q', estado: 'PUBLICADO' }], 3, 2));
    const ex = crearExtractorApi({ base: 'http://api/', token: 'T', correlacion: 'corr-1', fetchFn: f as never, tamanoPagina: 2 });
    const r = await ex.alojamientos();
    expect(r.map((a) => a.codigo)).toEqual([1, 2, 3]);
    expect(f).toHaveBeenCalledTimes(2);
    expect(f.mock.calls[0][0]).toBe('http://api/api/v1/admin/accommodations?limit=2&offset=0');
    expect(f.mock.calls[1][0]).toBe('http://api/api/v1/admin/accommodations?limit=2&offset=2');
    expect(f.mock.calls[0][1].headers).toMatchObject({ authorization: 'Bearer T', 'x-correlation-id': 'corr-1' });
  });

  it('mapea las reservas del host y convierte el total a número sin corregirlo (texto no numérico queda NaN)', async () => {
    const f = jest.fn().mockResolvedValueOnce(pagina([
      { id: 'u1', codigo: 'BK-1', estado: 'CONFIRMADA', alojamiento_codigo: 1001, fecha_entrada: '2027-01-10', fecha_salida: '2027-01-12', total: '190.50', canal_booking: true },
      { id: 'u2', codigo: 'BK-2', estado: 'CONFIRMADA', alojamiento_codigo: 1001, fecha_entrada: '2027-01-10', fecha_salida: '2027-01-12', total: 'abc', canal_booking: false },
    ], 2, 0));
    const r = await crearExtractorApi({ base: 'http://api', token: 'T', correlacion: 'c', fetchFn: f as never }).reservas();
    expect(f.mock.calls[0][0]).toContain('/api/v1/host/orders?limit=100&offset=0');
    expect(r[0]).toEqual({ id: 'u1', codigo: 'BK-1', estado: 'CONFIRMADA', alojamiento_codigo: 1001, fecha_entrada: '2027-01-10', fecha_salida: '2027-01-12', total: 190.5, canal_booking: true });
    expect(Number.isNaN(r[1].total)).toBe(true);
  });

  it('un estado HTTP de error corta la corrida con un mensaje claro', async () => {
    const f = jest.fn().mockResolvedValue({ ok: false, status: 503, json: async () => ({}) });
    await expect(crearExtractorApi({ base: 'http://api', token: 'T', correlacion: 'c', fetchFn: f as never }).alojamientos()).rejects.toThrow(/503/);
  });

  it('una página vacía antes del total corta el bucle (no se queda dando vueltas)', async () => {
    const f = jest.fn().mockResolvedValue(pagina([], 50, 0));
    const r = await crearExtractorApi({ base: 'http://api', token: 'T', correlacion: 'c', fetchFn: f as never }).alojamientos();
    expect(r).toEqual([]);
    expect(f).toHaveBeenCalledTimes(1);
  });
});
