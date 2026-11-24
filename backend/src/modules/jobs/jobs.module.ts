import { Module } from '@nestjs/common';
import { BusEventos } from './bus-eventos';
import { NotificadorCheckin } from '../integracion/notificador-checkin';
import { NotificadorCheckout } from '../integracion/notificador-checkout';
import { JobsService } from './jobs.service';

// Los consumidores (auditoría, notificaciones) ya no viven aquí: corren en el worker (npm run worker:eventos).
@Module({
  providers: [BusEventos, JobsService, NotificadorCheckin, NotificadorCheckout],
  exports: [JobsService, BusEventos],
})
export class JobsModule {}
