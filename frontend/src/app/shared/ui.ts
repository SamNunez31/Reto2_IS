import { Component, input } from '@angular/core';
import { ErrorVista } from '../core/services/api-base';
import { Dibujo, IlustracionComponent } from './ilustracion';

/** Mensaje de error (ProblemDetails.detail + invalidParams por campo). */
@Component({
  selector: 'app-alerta-error',
  template: `
    @if (error(); as e) {
      <div class="alerta alerta-error" role="alert">
        <svg class="alerta-icono" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5 22 20H2z"/><path d="M12 10v4.5M12 17.4v.1"/></svg>
        <strong>{{ e.mensaje }}</strong>
        @if (camposLista(e).length) {
          <ul>
            @for (c of camposLista(e); track c[0]) {
              <li><code>{{ c[0] }}</code>: {{ c[1] }}</li>
            }
          </ul>
        }
      </div>
    }
  `,
})
export class AlertaErrorComponent {
  readonly error = input<ErrorVista | null>(null);
  camposLista(e: ErrorVista): [string, string][] {
    return Object.entries(e.campos);
  }
}

@Component({
  selector: 'app-cargando',
  template: `<div class="cargando" role="status" aria-live="polite"><span class="tejiendo" aria-hidden="true"><i></i><i></i><i></i></span>{{ texto() }}</div>`,
})
export class CargandoComponent {
  readonly texto = input('Cargando…');
}

@Component({
  selector: 'app-vacio',
  imports: [IlustracionComponent],
  template: `<div class="vacio"><app-ilustracion [dibujo]="dibujo()" /><p>{{ texto() }}</p><ng-content /></div>`,
})
export class VacioComponent {
  readonly texto = input('No hay resultados');
  readonly dibujo = input<Dibujo>('hamaca');
}

@Component({
  selector: 'app-estrellas',
  template: `@if (n(); as v) {<span class="estrellas" role="img" [attr.aria-label]="v === 1 ? '1 estrella' : v + ' estrellas'">{{ '★'.repeat(v) }}</span>}`,
})
export class EstrellasComponent {
  readonly n = input<number | null>(null);
}

/** Etiqueta de estado de una reserva. */
@Component({
  selector: 'app-estado',
  template: `<span class="badge" [class]="'badge badge-' + estado().toLowerCase()">{{ etiqueta() }}</span>`,
})
export class EstadoComponent {
  readonly estado = input.required<string>();
  /** Nombre a mostrar cuando una pantalla llama a ese estado de otra forma (p. ej. BORRADOR = «Suspendido» en el panel). */
  readonly nombre = input<string | null>(null);
  etiqueta(): string {
    const propio = this.nombre();
    if (propio) return propio;
    const nombres: Record<string, string> = {
      CONFIRMADA: 'Confirmada', PENDIENTE: 'Pendiente', CANCELADA: 'Cancelada', RECHAZADA: 'Rechazada',
      EXPIRADA: 'Expirada', COMPLETADA: 'Completada', PUBLICADO: 'Publicado', BORRADOR: 'Borrador', SUSPENDIDO: 'Suspendido',
      RESUELTO: 'Resuelto', DESCARTADO: 'Descartado',
    };
    return nombres[this.estado()] ?? this.estado();
  }
}
