import { Module } from '@nestjs/common';
import { BusEventos } from './bus-eventos';
import { NotificadorCheckin } from '../integracion/notificador-checkin';
import { NotificadorCheckout } from '../integracion/notificador-checkout';
import { JobsService } from './jobs.service';
import { OperacionEventos } from './operacion-eventos';

// Los consumidores (auditoría, notificaciones) ya no viven aquí: corren en el worker (npm run worker:eventos).
@Module({
  providers: [BusEventos, JobsService, OperacionEventos, NotificadorCheckin, NotificadorCheckout],
  exports: [JobsService, OperacionEventos, BusEventos],
})
export class JobsModule {}
