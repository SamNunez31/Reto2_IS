import { AlojamientosV2Service } from './alojamientos-v2.service';

/** El feed de eventos del canal v2 debe llevar la moneda junto al importe (el contrato dice que "la moneda va en `currency`"). */
const FILA = {
  seq: '7', ce_tipo: 'alojamiento.reserva.confirmada', tiempo: '2026-11-01T10:00:00-05:00', correlacion: 'corr-1',
  orden_id: 'a0000000-0000-4000-8000-000000000001', codigo: 'BK-ABC123', saga_id: 'saga-9', alojamiento: 1001, total: '560.00',
};

async function feed() {
  const db = { query: jest.fn(async () => [FILA]) };
  const r = await new AlojamientosV2Service(db as never).eventos({});
  return (r.eventos as { data: Record<string, unknown> }[]);
}

describe('AlojamientosV2Service.eventos: moneda', () => {
  it('cada evento de reserva trae currency USD junto al total', async () => {
    const [e] = await feed();
    expect(e.data).toMatchObject({ total: '560.00', currency: 'USD' });
  });

  it('no cambia lo que ya devolvía (el total sigue siendo un string decimal exacto)', async () => {
    const [e] = await feed();
    expect(e.data).toMatchObject({
      orderId: FILA.orden_id, external_order_id: 'ORD-HTL-ABC123', saga_id: 'saga-9', estado: 'CONFIRMED', alojamientoId: 'HTL-1001',
    });
  });
});
