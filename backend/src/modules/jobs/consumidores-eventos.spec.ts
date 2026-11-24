/* eslint-disable @typescript-eslint/no-explicit-any -- dobles de prueba de amqplib/registro sin tipado estricto */
import { BusEventos, EventoNegocio } from './bus-eventos';
import { AuditoriaConsumidor, NotificacionesConsumidor, RegistroProcesados } from './consumidores-eventos';

const evento: EventoNegocio = {
  id: 9, tipo: 'ReservaCancelada', agregado: 'reserva', agregado_id: '1',
  correlacion_id: 'c', payload: {}, created_at: new Date(),
};

function registroEnMemoria(): RegistroProcesados & { set: Set<string> } {
  const set = new Set<string>();
  return {
    set,
    yaProcesado: async (c, id) => set.has(`${c}:${id}`),
    marcar: async (c, id) => { set.add(`${c}:${id}`); },
  };
}
const busFalso = () => ({ suscribir: jest.fn() }) as unknown as BusEventos & { suscribir: jest.Mock };

describe('consumidores idempotentes', () => {
  it('se suscriben al bus con su nombre de cola', () => {
    const bus = busFalso();
    new AuditoriaConsumidor(bus, registroEnMemoria() as any).onModuleInit();
    new NotificacionesConsumidor(bus, registroEnMemoria() as any).onModuleInit();
    expect(bus.suscribir.mock.calls.map((c) => c[1])).toEqual(['auditoria', 'notificaciones']);
  });

  it('un evento duplicado se procesa una sola vez', async () => {
    const reg = registroEnMemoria();
    const c = new NotificacionesConsumidor(busFalso(), reg as any);
    const espia = jest.spyOn(c as any, 'manejar');
    await c.recibir(evento); await c.recibir(evento);
    expect(espia).toHaveBeenCalledTimes(1);
    expect(reg.set.has('notificaciones:9')).toBe(true);
  });

  it('cada consumidor lleva su propio registro (auditoría y notificaciones ven el mismo evento)', async () => {
    const reg = registroEnMemoria();
    await new AuditoriaConsumidor(busFalso(), reg as any).recibir(evento);
    await new NotificacionesConsumidor(busFalso(), reg as any).recibir(evento);
    expect([...reg.set].sort()).toEqual(['auditoria:9', 'notificaciones:9']);
  });

  it('si manejar falla, NO marca el evento como procesado (se podrá reintentar)', async () => {
    const reg = registroEnMemoria();
    const c = new AuditoriaConsumidor(busFalso(), reg as any);
    jest.spyOn(c as any, 'manejar').mockRejectedValue(new Error('x'));
    await expect(c.recibir(evento)).rejects.toThrow('x');
    expect(reg.set.size).toBe(0);
  });
});
