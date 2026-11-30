import { AlojamientoExtraido, ReservaExtraida } from './calidad';

/** Modelo canónico del reporte: una fila por alojamiento del catálogo. */
export interface FilaReporte {
  alojamiento_codigo: number;
  nombre: string;
  ciudad: string;
  reservas: number;
  noches: number;
  ingresos: number;
  reservas_booking: number;
  reservas_directas: number;
  reservas_canceladas: number;
}

/** Estados que no generan ingreso ni ocupan noches. */
const NO_VIGENTES = new Set(['CANCELADA', 'RECHAZADA', 'EXPIRADA']);
const MS_DIA = 86_400_000;

function noches(entrada: string, salida: string): number {
  return Math.round((Date.parse(`${salida}T00:00:00Z`) - Date.parse(`${entrada}T00:00:00Z`)) / MS_DIA);
}

/** Recibe solo reservas ya validadas. Los importes se suman en centavos para no arrastrar error de coma flotante. */
export function consolidar(reservas: readonly ReservaExtraida[], alojamientos: readonly AlojamientoExtraido[]): FilaReporte[] {
  const centavos = new Map<number, number>();
  const filas = new Map<number, FilaReporte>();
  for (const a of [...alojamientos].sort((x, y) => x.codigo - y.codigo)) {
    filas.set(a.codigo, { alojamiento_codigo: a.codigo, nombre: a.nombre, ciudad: a.ciudad, reservas: 0, noches: 0, ingresos: 0, reservas_booking: 0, reservas_directas: 0, reservas_canceladas: 0 });
    centavos.set(a.codigo, 0);
  }
  for (const r of reservas) {
    const fila = filas.get(r.alojamiento_codigo);
    if (!fila) continue;
    if (NO_VIGENTES.has(r.estado)) {
      fila.reservas_canceladas++;
      continue;
    }
    fila.reservas++;
    fila.noches += noches(r.fecha_entrada, r.fecha_salida);
    centavos.set(r.alojamiento_codigo, (centavos.get(r.alojamiento_codigo) ?? 0) + Math.round(r.total * 100));
    if (r.canal_booking) fila.reservas_booking++;
    else fila.reservas_directas++;
  }
  for (const [codigo, fila] of filas) fila.ingresos = (centavos.get(codigo) ?? 0) / 100;
  return [...filas.values()];
}
