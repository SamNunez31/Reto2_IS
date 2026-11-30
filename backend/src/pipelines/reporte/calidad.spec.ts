import { clasificarReservas, ReservaExtraida } from './calidad';

const base = (o: Partial<ReservaExtraida> = {}): ReservaExtraida => ({
  id: 'r1', codigo: 'BK-0001', estado: 'CONFIRMADA', alojamiento_codigo: 1001,
  fecha_entrada: '2027-01-10', fecha_salida: '2027-01-12', total: 190.5, canal_booking: false, ...o,
});
const CATALOGO = new Set([1001, 1002]);

describe('calidad de reservas', () => {
  it('una reserva sana pasa sin rechazos', () => {
    const r = clasificarReservas([base()], CATALOGO);
    expect(r.validas).toHaveLength(1);
    expect(r.rechazadas).toEqual([]);
    expect(r.duplicados).toBe(0);
  });

  it.each([
    ['total 0', { total: 0 }, /precio/i],
    ['total negativo', { total: -5 }, /precio/i],
    ['total no numérico', { total: Number.NaN }, /precio/i],
    ['salida igual a entrada', { fecha_salida: '2027-01-10' }, /salida/i],
    ['salida anterior a entrada', { fecha_salida: '2027-01-01' }, /salida/i],
    ['fecha con formato inválido', { fecha_entrada: '10/01/2027' }, /fecha/i],
    ['fecha imposible', { fecha_entrada: '2027-02-30' }, /fecha/i],
    ['alojamiento fuera del catálogo', { alojamiento_codigo: 9999 }, /cat[aá]logo/i],
  ])('rechaza (%s) con la razón y sin corregir el dato', (_n, cambio, razon) => {
    const original = base(cambio as Partial<ReservaExtraida>);
    const r = clasificarReservas([original], CATALOGO);
    expect(r.validas).toEqual([]);
    expect(r.rechazadas).toHaveLength(1);
    expect(r.rechazadas[0]).toMatchObject({ fuente: 'reservas', clave: 'BK-0001' });
    expect(r.rechazadas[0].razon).toMatch(razon);
    expect(r.rechazadas[0].registro).toEqual(original); // el registro original queda intacto para inspección
  });

  it('descarta duplicados por clave natural (codigo) conservando el primero y los cuenta', () => {
    const r = clasificarReservas([base({ id: 'a' }), base({ id: 'b' }), base({ codigo: 'BK-0002', id: 'c' })], CATALOGO);
    expect(r.validas.map((x) => x.id)).toEqual(['a', 'c']);
    expect(r.duplicados).toBe(1);
    expect(r.rechazadas).toEqual([]);
  });

  it('un duplicado inválido no se cuenta dos veces: el primero decide', () => {
    const r = clasificarReservas([base({ total: 0 }), base({ total: 0 })], CATALOGO);
    expect(r.rechazadas).toHaveLength(1);
    expect(r.duplicados).toBe(1);
  });
});
