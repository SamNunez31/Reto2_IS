import { Component, computed, input } from '@angular/core';
import { ICONOS } from './iconos';

/** Icono de línea decorativo a partir de ICONOS: el texto de al lado es el que informa. */
@Component({
  selector: 'app-icono',
  host: { 'aria-hidden': 'true', class: 'icono-linea' },
  template: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path [attr.d]="d()" /></svg>`,
})
export class IconoComponent {
  readonly nombre = input.required<string>();
  readonly d = computed(() => ICONOS[this.nombre()] ?? ICONOS['marca']);
}
