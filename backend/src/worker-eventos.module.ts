import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validarEntorno } from './config/entorno';
import { DatabaseModule } from './database/database.module';
import { BusEventos } from './modules/jobs/bus-eventos';
import { AuditoriaConsumidor, EventosProcesados, NotificacionesConsumidor } from './modules/jobs/consumidores-eventos';

/** Módulo del worker: solo bus + consumidores + base de datos (para la idempotencia). Sin HTTP, sin jobs. */
@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env', validate: validarEntorno }), DatabaseModule],
  providers: [BusEventos, EventosProcesados, AuditoriaConsumidor, NotificacionesConsumidor],
})
export class WorkerEventosModule {}
