import { Injectable, OnModuleInit } from '@nestjs/common';
import { DbService } from '../../database/db.service';
import { logJson } from '../../common/logging/log-json';
import { BusEventos, EventoNegocio } from './bus-eventos';

/** Registro de eventos ya procesados por cada consumidor (idempotencia persistente). */
export interface RegistroProcesados {
  yaProcesado(consumidor: string, eventoId: number): Promise<boolean>;
  marcar(consumidor: string, eventoId: number): Promise<void>;
}

/** Implementación sobre la tabla `evento_procesado`: sobrevive a reinicios y es compartida por todas las instancias. */
@Injectable()
export class EventosProcesados implements RegistroProcesados {
  constructor(private readonly db: DbService) {}

  async yaProcesado(consumidor: string, eventoId: number): Promise<boolean> {
    const filas = await this.db.query<{ existe: number }>(
      'SELECT 1 AS existe FROM evento_procesado WHERE consumidor = $1 AND evento_id = $2',
      [consumidor, eventoId],
    );
    return filas.length > 0;
  }

  async marcar(consumidor: string, eventoId: number): Promise<void> {
    await this.db.query(
      'INSERT INTO evento_procesado (consumidor, evento_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [consumidor, eventoId],
    );
  }
}

/**
 * Base de todo consumidor: entrega "al menos una vez" de RabbitMQ + registro de procesados = efecto "exactamente una vez".
 * Si `manejar` lanza, NO se marca como procesado: el bus reintenta y, agotados los intentos, va a la DLQ.
 */
export abstract class ConsumidorIdempotente implements OnModuleInit {
  protected abstract readonly nombre: string;

  constructor(
    protected readonly bus: BusEventos,
    protected readonly procesados: RegistroProcesados,
  ) {}

  onModuleInit(): void {
    this.bus.suscribir((e) => this.recibir(e), this.nombre);
  }

  async recibir(evento: EventoNegocio): Promise<void> {
    if (await this.procesados.yaProcesado(this.nombre, evento.id)) {
      logJson('info', 'evento_duplicado_ignorado', { consumidor: this.nombre, evento_id: evento.id, tipo: evento.tipo });
      return;
    }
    await this.manejar(evento);
    await this.procesados.marcar(this.nombre, evento.id);
  }

  protected abstract manejar(evento: EventoNegocio): void | Promise<void>;
}

/** Auditoría: deja traza estructurada de TODOS los eventos (clave `#`). Solo identificadores, sin datos personales. */
@Injectable()
export class AuditoriaConsumidor extends ConsumidorIdempotente {
  protected readonly nombre = 'auditoria';

  constructor(bus: BusEventos, procesados: EventosProcesados) {
    super(bus, procesados);
  }

  protected manejar(e: EventoNegocio): void {
    logJson('info', 'auditoria_evento', {
      evento_id: e.id,
      tipo: e.tipo,
      agregado: e.agregado,
      agregado_id: e.agregado_id,
      correlacion_id: e.correlacion_id,
    });
  }
}

const MENSAJES: Record<string, string> = {
  ReservaCreada: 'reserva_recibida',
  ReservaConfirmada: 'reserva_confirmada',
  ReservaCancelada: 'reserva_cancelada',
  ReservaRechazada: 'reserva_rechazada',
  ReservaExpirada: 'reserva_expirada',
  EstanciaCompletada: 'estancia_completada',
};

/** Notificaciones (simuladas): por cada evento de reserva registra qué aviso se enviaría al huésped. */
@Injectable()
export class NotificacionesConsumidor extends ConsumidorIdempotente {
  protected readonly nombre = 'notificaciones';

  constructor(bus: BusEventos, procesados: EventosProcesados) {
    super(bus, procesados);
  }

  protected manejar(e: EventoNegocio): void {
    logJson('info', 'notificacion_simulada', {
      plantilla: MENSAJES[e.tipo] ?? 'evento_generico',
      evento_id: e.id,
      tipo: e.tipo,
      reserva_id: e.agregado_id,
      correlacion_id: e.correlacion_id,
    });
  }
}
