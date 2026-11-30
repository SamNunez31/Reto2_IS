import { consolidar } from './transformar';
import { ReservaExtraida } from './calidad';

const r = (o: Partial<ReservaExtraida>): ReservaExtraida => ({
  id: 'x', codigo: 'c', estado: 'CONFIRMADA', alojamiento_codigo: 1, fecha_entrada: '2027-01-10', fecha_salida: '2027-01-12',
  total: 100, canal_booking: false, ...o,
});
const ALOJ = [
  { codigo: 1, nombre: 'Cotopaxi', ciudad: 'Latacunga', estado: 'PUBLICADO' },
  { codigo: 2, nombre: 'Quilotoa', ciudad: 'Zumbahua', estado: 'PUBLICADO' },
];

describe('consolidar ocupación e ingresos', () => {
  it('suma reservas, noches e ingresos por alojamiento y separa canal Booking de directo', () => {
    const filas = consolidar([
      r({ codigo: 'a', total: 100.1 }),
      r({ codigo: 'b', total: 50.2, fecha_salida: '2027-01-11', canal_booking: true }),
    ], ALOJ);
    expect(filas.find((f) => f.alojamiento_codigo === 1)).toMatchObject({
      nombre: 'Cotopaxi', ciudad: 'Latacunga', reservas: 2, noches: 3, ingresos: 150.3, reservas_booking: 1, reservas_directas: 1, reservas_canceladas: 0,
    });
  });

  it('las canceladas, rechazadas y expiradas no suman ingresos ni noches, pero se cuentan aparte', () => {
    const filas = consolidar([r({ codigo: 'a' }), r({ codigo: 'b', estado: 'CANCELADA' }), r({ codigo: 'c', estado: 'EXPIRADA' }), r({ codigo: 'd', estado: 'RECHAZADA' })], ALOJ);
    expect(filas[0]).toMatchObject({ reservas: 1, noches: 2, ingresos: 100, reservas_canceladas: 3 });
  });

  it('un alojamiento sin reservas aparece con ceros (el reporte es del catálogo completo)', () => {
    const filas = consolidar([], ALOJ);
    expect(filas).toHaveLength(2);
    expect(filas[1]).toMatchObject({ alojamiento_codigo: 2, reservas: 0, noches: 0, ingresos: 0 });
  });

  it('suma en centavos: 0.1 + 0.2 da 0.3, no 0.30000000000000004', () => {
    const filas = consolidar([r({ codigo: 'a', total: 0.1 }), r({ codigo: 'b', total: 0.2 })], ALOJ);
    expect(filas[0].ingresos).toBe(0.3);
  });

  it('ordena por código de alojamiento (salida determinista)', () => {
    expect(consolidar([], [...ALOJ].reverse()).map((f) => f.alojamiento_codigo)).toEqual([1, 2]);
  });
});
