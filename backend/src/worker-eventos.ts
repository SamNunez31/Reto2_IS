import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { WorkerEventosModule } from './worker-eventos.module';
import { busEnMemoria } from './modules/jobs/bus-eventos';
import { logJson } from './common/logging/log-json';

/**
 * Worker de eventos: proceso independiente del API que consume de RabbitMQ.
 * Se puede detener o escalar sin tocar los servicios HTTP; si está caído, los eventos esperan en las colas.
 */
async function main(): Promise<void> {
  if (busEnMemoria()) {
    throw new Error('El worker necesita RabbitMQ real: quita BUS_MODO=memoria y define AMQP_URL.');
  }
  process.env.BUS_FORZAR_CONEXION = '1';
  const app = await NestFactory.createApplicationContext(WorkerEventosModule);
  app.enableShutdownHooks();
  logJson('info', 'worker_eventos_iniciado', { consumidores: ['auditoria', 'notificaciones'] });
}

main().catch((err: Error) => {
  logJson('error', 'worker_eventos_fallo_arranque', { error: err.message });
  process.exit(1);
});
