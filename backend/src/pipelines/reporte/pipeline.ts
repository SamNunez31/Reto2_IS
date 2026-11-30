import { AlojamientoExtraido, clasificarReservas, Rechazo, ReservaExtraida } from './calidad';
import { consolidar, FilaReporte } from './transformar';

/** Puertos: el pipeline no sabe si la fuente es HTTP ni si el destino es Postgres. */
export interface Extractor {
  alojamientos(): Promise<AlojamientoExtraido[]>;
  reservas(): Promise<ReservaExtraida[]>;
}
export interface Repositorio {
  /** Idempotente: repetir la misma corrida deja el mismo reporte (upsert por clave natural). */
  cargar(corridaId: string, filas: FilaReporte[], rechazos: Rechazo[]): Promise<void>;
}
export interface Publicador {
  completado(resumen: ResumenCorrida): Promise<void>;
}

export interface ResumenCorrida {
  corrida_id: string;
  alojamientos_leidos: number;
  reservas_leidas: number;
  filas_cargadas: number;
  rechazadas: number;
  duplicados_descartados: number;
  duracion_ms: number;
}

export interface Dependencias {
  extractor: Extractor;
  repositorio: Repositorio;
  publicador: Publicador;
  alerta: (evento: string, datos: Record<string, unknown>) => void;
  idCorrida: () => string;
  reloj: () => number;
}

/**
 * Extraer (por API) → validar calidad → consolidar → cargar → publicar `pipeline.reporte.completado`.
 * El evento solo sale si la carga terminó: no se anuncia un reporte que no existe.
 */
export async function ejecutarPipeline(d: Dependencias): Promise<ResumenCorrida> {
  const inicio = d.reloj();
  const corridaId = d.idCorrida();
  const alojamientos = await d.extractor.alojamientos();
  const reservas = await d.extractor.reservas();
  const { validas, rechazadas, duplicados } = clasificarReservas(reservas, new Set(alojamientos.map((a) => a.codigo)));
  const filas = consolidar(validas, alojamientos);
  await d.repositorio.cargar(corridaId, filas, rechazadas);
  if (rechazadas.length) d.alerta('pipeline_reporte_rechazos', { corrida_id: corridaId, rechazadas: rechazadas.length, razones: [...new Set(rechazadas.map((r) => r.razon))] });
  const resumen: ResumenCorrida = {
    corrida_id: corridaId,
    alojamientos_leidos: alojamientos.length,
    reservas_leidas: reservas.length,
    filas_cargadas: filas.length,
    rechazadas: rechazadas.length,
    duplicados_descartados: duplicados,
    duracion_ms: d.reloj() - inicio,
  };
  await d.publicador.completado(resumen);
  return resumen;
}
