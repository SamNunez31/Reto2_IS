/** Reglas de calidad del pipeline de reporte. Un registro que no las cumple NO se corrige: va a la dead-letter con su razón. */

export interface ReservaExtraida {
  id: string;
  codigo: string; // clave natural de la reserva
  estado: string;
  alojamiento_codigo: number;
  fecha_entrada: string;
  fecha_salida: string;
  total: number;
  canal_booking: boolean;
}

export interface AlojamientoExtraido {
  codigo: number;
  nombre: string;
  ciudad: string;
  estado: string;
}

export interface Rechazo {
  fuente: 'reservas' | 'catalogo';
  clave: string;
  razon: string;
  registro: unknown;
}

/** `YYYY-MM-DD` que además existe en el calendario (rechaza 2027-02-30). */
export function esFechaIso(valor: unknown): valor is string {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const d = new Date(`${valor}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === valor;
}

function razonDeRechazo(r: ReservaExtraida, catalogo: ReadonlySet<number>): string | null {
  if (!esFechaIso(r.fecha_entrada) || !esFechaIso(r.fecha_salida)) return 'Fecha con formato inválido (se espera YYYY-MM-DD)';
  if (r.fecha_salida <= r.fecha_entrada) return 'La fecha de salida no es posterior a la de entrada';
  if (typeof r.total !== 'number' || !Number.isFinite(r.total) || r.total <= 0) return 'Precio inválido: el total debe ser mayor que 0';
  if (!catalogo.has(r.alojamiento_codigo)) return 'El alojamiento no existe en el catálogo';
  return null;
}

export function clasificarReservas(
  reservas: readonly ReservaExtraida[],
  catalogo: ReadonlySet<number>,
): { validas: ReservaExtraida[]; rechazadas: Rechazo[]; duplicados: number } {
  const vistos = new Set<string>();
  const validas: ReservaExtraida[] = [];
  const rechazadas: Rechazo[] = [];
  let duplicados = 0;
  for (const r of reservas) {
    // Duplicado exacto por clave natural: se descarta conservando el primero (el primero decide si es válido o no).
    if (vistos.has(r.codigo)) {
      duplicados++;
      continue;
    }
    vistos.add(r.codigo);
    const razon = razonDeRechazo(r, catalogo);
    if (razon) rechazadas.push({ fuente: 'reservas', clave: r.codigo, razon, registro: r });
    else validas.push(r);
  }
  return { validas, rechazadas, duplicados };
}
