/**
 * Adaptador de Booking: único lugar donde el modelo canónico de Posada EC se traduce al formato de
 * Booking (contrato v2.2.0, canal de stock). El resto del código habla en términos de dominio
 * (eventos de reserva, noches libres) y delega aquí el vocabulario del socio.
 * Puro: sin red, sin BD. Mapa de campos documentado en docs/MAPEO_INTEROPERABILIDAD.md.
 */
import type { StockUpdateAck, StockUpdateMessage } from '../stock-grpc/stock-grpc.service';

/** Puerto: lo que el dominio necesita de un destino de stock, sea REST o gRPC. */
export interface PuertoStockBooking {
  push(m: StockUpdateMessage): Promise<StockUpdateAck>;
}

/** Motivo (`reason`) de Booking por evento de dominio. Confirmar con Booking los valores aceptados. */
const MOTIVO_POR_EVENTO: Record<string, string> = {
  ReservaCreada: 'ORDER_CREATED',
  ReservaConfirmada: 'ORDER_CREATED',
  ReservaCancelada: 'ORDER_CANCELLED',
  ReservaRechazada: 'ORDER_CANCELLED',
  ReservaExpirada: 'ORDER_EXPIRED',
  EstanciaCompletada: 'STAY_COMPLETED',
};

export function motivoBooking(evento: string): string {
  return MOTIVO_POR_EVENTO[evento] ?? 'MANUAL_ADJUSTMENT';
}

/** Una noche de una unidad en términos canónicos (lo que sale de la BD). */
export interface NocheCanonica {
  item: string; // HTL-<código>:<tipo>
  fecha: string; // YYYY-MM-DD
  hora: string; // HH:MM[:SS] de check-in
  libres: number;
}

export function aMensajeStock(n: NocheCanonica, serviceId: string, ahora: number): StockUpdateMessage {
  const hhmm = n.hora.slice(0, 5);
  return {
    service_id: serviceId,
    item_id: n.item,
    date: n.fecha,
    time_slot: hhmm,
    available_units: n.libres,
    timestamp: ahora,
    slot_id: `slot-${n.fecha.replace(/-/g, '')}-${hhmm.replace(':', '')}`, // slot-YYYYMMDD-HHMM
  };
}

/** Cuerpo del canal REST (POST /api/v3/inventory/stock). */
export function aCuerpoRestStock(m: StockUpdateMessage): { item_id: string; available_units: number; date: string; reason: string } {
  return { item_id: m.item_id, available_units: m.available_units, date: m.date, reason: m.reason ?? 'MANUAL_ADJUSTMENT' };
}

/**
 * Respuesta HTTP de Booking → acuse canónico. 404: item no registrado; 409: dato más nuevo ya aplicado;
 * 408, 429 y 5xx se reintentan (HTTP_<n>); los demás 4xx son definitivos.
 */
export function ackDesdeHttp(r: { ok: boolean; status: number }, detalle: string, disponible: number): StockUpdateAck {
  if (r.ok) return { success: true, message: 'OK', processed_at: Date.now(), error_code: 'OK', current_available: disponible };
  const definitivo = r.status >= 400 && r.status < 500 && r.status !== 408 && r.status !== 429;
  const codigo = r.status === 404 ? 'ITEM_NOT_FOUND' : r.status === 409 ? 'STALE_TIMESTAMP_IGNORED' : definitivo ? 'INVALID_SLOT' : `HTTP_${r.status}`;
  return { success: false, message: `HTTP ${r.status} ${detalle}`, processed_at: Date.now(), error_code: codigo, current_available: 0 };
}
