import { fijarGauge, renderizarMetricas } from './metricas';

describe('fijarGauge', () => {
  beforeEach(() => { delete process.env.SERVICE_ROLE; });

  it('publica el gauge con sus etiquetas y el servicio', () => {
    fijarGauge('posada_dlq_mensajes', { consumidor: 'stock' }, 3);
    const t = renderizarMetricas();
    expect(t).toContain('# TYPE posada_dlq_mensajes gauge');
    expect(t).toContain('posada_dlq_mensajes{servicio="all",consumidor="stock"} 3');
  });

  it('un valor nuevo reemplaza al anterior (no se acumula)', () => {
    fijarGauge('posada_dlq_mensajes', { consumidor: 'stock' }, 3);
    fijarGauge('posada_dlq_mensajes', { consumidor: 'stock' }, 0);
    const t = renderizarMetricas();
    expect(t).toContain('posada_dlq_mensajes{servicio="all",consumidor="stock"} 0');
    expect(t).not.toContain('consumidor="stock"} 3');
  });

  it('un gauge sin etiquetas propias solo lleva el servicio', () => {
    process.env.SERVICE_ROLE = 'integration';
    fijarGauge('posada_outbox_pendientes', {}, 7);
    expect(renderizarMetricas()).toContain('posada_outbox_pendientes{servicio="integration"} 7');
  });
});
