import { Component, input } from '@angular/core';

export type Dibujo = 'brujula' | 'maleta' | 'montana' | 'sol' | 'casa' | 'foto' | 'puerta' | 'reloj' | 'aviso' | 'pregunta' | 'hamaca';

/**
 * Dibujo de línea para estados vacíos, de error y diálogos. Es decorativo (aria-hidden): el texto
 * de al lado siempre dice lo mismo. Trazo único y un relleno de toquilla detrás.
 */
@Component({
  selector: 'app-ilustracion',
  host: { 'aria-hidden': 'true', class: 'ilustracion' },
  template: `
    <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" focusable="false">
      <circle class="ilustracion-fondo" cx="38" cy="36" r="22" stroke="none" />
      @switch (dibujo()) {
        @case ('brujula') { <circle cx="32" cy="32" r="22" /><path d="m41 23-5 13-13 5 5-13z" /><path d="M32 10v4M32 50v4M10 32h4M50 32h4" /> }
        @case ('maleta') { <rect x="12" y="21" width="40" height="30" rx="5" /><path d="M24 21v-5a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v5M22 21v30M42 21v30M18 55v-4M46 55v-4" /> }
        @case ('montana') { <path d="M7 50 25 21l8 12 5-7 19 24z" /><path d="m19 31 6 4 4-4M7 56h50" /><circle cx="46" cy="14" r="5" /> }
        @case ('sol') { <circle cx="32" cy="30" r="11" /><path d="M32 9v5M32 46v5M11 30h5M48 30h5M17 15l4 4M43 41l4 4M17 45l4-4M43 19l4-4M10 57h44" /> }
        @case ('casa') { <path d="M8 30 32 11l24 19" /><path d="M14 27v27h36V27M27 54V40h10v14M10 54h44" /> }
        @case ('foto') { <rect x="9" y="14" width="46" height="36" rx="5" /><circle cx="23" cy="26" r="4" /><path d="m13 47 15-15 9 9 6-6 11 11" /> }
        @case ('puerta') { <path d="M17 55V11h30v44M10 55h44" /><circle cx="39" cy="34" r="2" /> }
        @case ('reloj') { <circle cx="32" cy="32" r="22" /><path d="M32 19v13l9 6" /> }
        @case ('aviso') { <path d="M32 11 56 52H8z" /><path d="M32 27v11M32 45v.5" /> }
        @case ('pregunta') { <circle cx="32" cy="32" r="22" /><path d="M25 26a7 7 0 1 1 10 6.5c-2 1-3 2.3-3 4.5M32 45v.5" /> }
        @default { <path d="M8 16v38M56 16v38M8 28c8 20 40 20 48 0M8 28c8 8 40 8 48 0M20 40l4-6M32 44v-9M44 40l-4-6" /> }
      }
    </svg>
  `,
})
export class IlustracionComponent {
  readonly dibujo = input<Dibujo>('hamaca');
}
