import { ejecutarPipeline, Dependencias } from './pipeline';

const ALOJ = [{ codigo: 1, nombre: 'Cotopaxi', ciudad: 'Latacunga', estado: 'PUBLICADO' }];
const RES = (o = {}) => ({ id: 'x', codigo: 'c1', estado: 'CONFIRMADA', alojamiento_codigo: 1, fecha_entrada: '2027-01-10', fecha_salida: '2027-01-12', total: 100, canal_booking: false, ...o });

function deps(reservas: unknown[] = [RES()]): Dependencias & { llamadas: string[] } {
  const llamadas: string[] = [];
  return {
    llamadas,
    extractor: { alojamientos: async () => { llamadas.push('extraer-aloj'); return ALOJ; }, reservas: async () => { llamadas.push('extraer-res'); return reservas as never; } },
    repositorio: { cargar: jest.fn(async () => { llamadas.push('cargar'); }) },
    publicador: { completado: jest.fn(async () => { llamadas.push('evento'); }) },
    alerta: jest.fn(),
    idCorrida: () => '11111111-1111-4111-8111-111111111111',
    reloj: (() => { let t = 1000; return () => (t += 250); })(),
  };
}

describe('ejecutarPipeline', () => {
  it('extrae, carga y publica el evento, en ese orden', async () => {
    const d = deps();
    await ejecutarPipeline(d);
    expect(d.llamadas).toEqual(['extraer-aloj', 'extraer-res', 'cargar', 'evento']);
  });

  it('el evento resume la corrida: conteos, rechazos y duración', async () => {
    const d = deps([RES(), RES({ codigo: 'c2', total: 0 }), RES({ codigo: 'c1' })]);
    const r = await ejecutarPipeline(d);
    expect(r).toMatchObject({ corrida_id: '11111111-1111-4111-8111-111111111111', alojamientos_leidos: 1, reservas_leidas: 3, filas_cargadas: 1, rechazadas: 1, duplicados_descartados: 1 });
    expect(d.publicador.completado).toHaveBeenCalledWith(r);
  });

  it('manda los inválidos a la dead-letter con su razón y emite una alerta; no corrige nada', async () => {
    const d = deps([RES({ total: -1 })]);
    await ejecutarPipeline(d);
    const [, filas, rechazos] = (d.repositorio.cargar as jest.Mock).mock.calls[0];
    expect(rechazos).toHaveLength(1);
    expect(rechazos[0].razon).toMatch(/precio/i);
    expect(filas[0].reservas).toBe(0); // la reserva inválida no entra al reporte
    expect(d.alerta).toHaveBeenCalledWith('pipeline_reporte_rechazos', expect.objectContaining({ rechazadas: 1 }));
  });

  it('sin rechazos no alerta', async () => {
    const d = deps();
    await ejecutarPipeline(d);
    expect(d.alerta).not.toHaveBeenCalled();
  });

  it('si la extracción falla no carga ni publica el evento de éxito, y propaga el error', async () => {
    const d = deps();
    d.extractor.reservas = async () => { throw new Error('API caída'); };
    await expect(ejecutarPipeline(d)).rejects.toThrow('API caída');
    expect(d.repositorio.cargar).not.toHaveBeenCalled();
    expect(d.publicador.completado).not.toHaveBeenCalled();
  });

  it('si la carga falla no publica el evento (nadie debe enterarse de un reporte que no existe)', async () => {
    const d = deps();
    (d.repositorio.cargar as jest.Mock).mockRejectedValueOnce(new Error('BD caída'));
    await expect(ejecutarPipeline(d)).rejects.toThrow('BD caída');
    expect(d.publicador.completado).not.toHaveBeenCalled();
  });
});
