import { ackDesdeHttp, aCuerpoRestStock, aMensajeStock, motivoBooking } from './booking-adapter';

describe('adaptador de Booking (modelo canónico → formato de Booking)', () => {
  it('traduce el evento de dominio al motivo de Booking y usa MANUAL_ADJUSTMENT si no hay equivalente', () => {
    expect(motivoBooking('ReservaCreada')).toBe('ORDER_CREATED');
    expect(motivoBooking('ReservaRechazada')).toBe('ORDER_CANCELLED');
    expect(motivoBooking('EstanciaCompletada')).toBe('STAY_COMPLETED');
    expect(motivoBooking('Inventado')).toBe('MANUAL_ADJUSTMENT');
  });

  it('arma el mensaje de stock: item HTL-<código>:<tipo>, turno slot-YYYYMMDD-HHMM y timestamp', () => {
    const m = aMensajeStock({ item: 'HTL-1001:DOB', fecha: '2027-01-10', hora: '14:00:00', libres: 3 }, 'NODE_ALO_PEC', 1700000000000);
    expect(m).toEqual({
      service_id: 'NODE_ALO_PEC', item_id: 'HTL-1001:DOB', date: '2027-01-10', time_slot: '14:00',
      available_units: 3, timestamp: 1700000000000, slot_id: 'slot-20270110-1400',
    });
  });

  it('el cuerpo REST solo lleva item_id, available_units, date y reason (por defecto MANUAL_ADJUSTMENT)', () => {
    const base = { service_id: 's', item_id: 'i', date: 'd', time_slot: 't', available_units: 2, timestamp: 1, slot_id: 'x' };
    expect(aCuerpoRestStock({ ...base, reason: 'ORDER_CANCELLED' })).toEqual({ item_id: 'i', available_units: 2, date: 'd', reason: 'ORDER_CANCELLED' });
    expect(aCuerpoRestStock(base)).toMatchObject({ reason: 'MANUAL_ADJUSTMENT' });
  });

  describe('respuesta HTTP de Booking → acuse canónico', () => {
    const ack = (status: number, ok = false) => ackDesdeHttp({ ok, status }, 'detalle', 4);
    it('2xx es OK', () => expect(ack(200, true)).toMatchObject({ success: true, error_code: 'OK', current_available: 4 }));
    it('404 → ITEM_NOT_FOUND, 409 → STALE_TIMESTAMP_IGNORED', () => {
      expect(ack(404).error_code).toBe('ITEM_NOT_FOUND');
      expect(ack(409).error_code).toBe('STALE_TIMESTAMP_IGNORED');
    });
    it('otros 4xx son definitivos (INVALID_SLOT) salvo 408 y 429, que son recuperables', () => {
      expect(ack(422).error_code).toBe('INVALID_SLOT');
      expect(ack(408).error_code).toBe('HTTP_408');
      expect(ack(429).error_code).toBe('HTTP_429');
    });
    it('5xx es recuperable', () => expect(ack(503)).toMatchObject({ success: false, error_code: 'HTTP_503', message: 'HTTP 503 detalle' }));
  });
});
