import { CurrencyPipe } from '@angular/common';
import { Component, computed, DestroyRef, inject, input, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, debounceTime, of, switchMap, tap } from 'rxjs';
import { DetalleAlojamiento, Huespedes, Producto, Puntaje, Resena } from '../../core/models/api.models';
import { ErrorVista, leerError } from '../../core/services/api-base';
import { AuthService } from '../../core/services/auth.service';
import { CatalogoService } from '../../core/services/catalogo.service';
import { ReservasService } from '../../core/services/reservas.service';
import { LoginModalService } from '../../core/services/login-modal.service';
import { CalificacionComponent, ContadorComponent } from '../../shared/calificacion';
import { fechaMasDias, hoyEcuador, motivoFechas } from '../../shared/fechas';
import { fechaLarga, noches, plural, textoHuespedes, tituloPolitica } from '../../shared/textos';
import { AlertaErrorComponent, CargandoComponent, EstrellasComponent, VacioComponent } from '../../shared/ui';
import { MapaUbicacionComponent } from '../../shared/mapa-ubicacion';
import { lineasTramos } from '../anfitrion/politicas.service';
import { IlustracionComponent } from '../../shared/ilustracion';

/** Una opción reservable (tipo de habitación) con su precio o el motivo por el que no se puede reservar. */
interface Opcion {
  nombre: string;
  capacidad: number;
  cantidad: number | null;
  producto: Producto | null;
  motivo: string;
  /** Acción sugerida para resolver el motivo (p. ej. subir las habitaciones). */
  accion: { texto: string; habitaciones: number } | null;
}

@Component({
  selector: 'app-detalle',
  imports: [FormsModule, RouterLink, CurrencyPipe, AlertaErrorComponent, CargandoComponent, EstrellasComponent, VacioComponent, CalificacionComponent, ContadorComponent, MapaUbicacionComponent, IlustracionComponent],
  template: `
    <app-alerta-error [error]="error()" />
    @if (!aloj() && !error()) {
      <app-cargando />
      <div class="detalle-esqueleto esqueleto" aria-hidden="true">
        <div class="linea-esq titulo"></div><div class="linea-esq corta"></div><div class="bloque-foto linea-esq"></div>
        <div class="linea-esq"></div><div class="linea-esq media"></div>
      </div>
    }
    @if (aloj(); as a) {
      <a [routerLink]="desdeAdmin ? '/admin' : '/'" [queryParams]="desdeAdmin ? { tab: 'alojamientos' } : null" class="volver"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg><span>Volver</span></a>
      <header class="cabecera-detalle">
        <h1>{{ a.name }} <app-estrellas [n]="a.stars" /></h1>
        <p class="meta cabecera-calif d-flex align-items-center flex-wrap">
          <app-calificacion [nota]="a.rating.score" [resenas]="a.rating.reviews" />
          <span>· {{ a.type }} · {{ a.city.name }}, {{ a.city.province }}</span>
        </p>
        @if (resumenRapido(); as datos) {
          <ul class="resumen-rapido">
            @for (d of datos; track d) { <li>{{ d }}</li> }
          </ul>
        }
      </header>

      <section class="galeria" [attr.aria-label]="etiquetaGaleria()">
        @if (fotoMostrada(); as foto) {
          <img class="principal" [src]="foto" [alt]="'Foto de ' + a.name" width="1280" height="720" decoding="async" fetchpriority="high" />
        } @else {
          <div class="principal sin-foto"><app-ilustracion dibujo="foto" />Sin foto</div>
        }
        @if (posicionFoto(); as pos) { <p class="galeria-contador" aria-hidden="true">{{ pos.i }} / {{ pos.total }}</p> }
        <div class="miniaturas">
          @for (f of a.photos ?? []; track f.url; let i = $index) {
            <button type="button" (click)="fotoActiva.set(f.url)" [attr.aria-label]="'Ver foto ' + (i + 1) + ' de ' + (a.photos?.length ?? 0)"
                    [attr.aria-current]="fotoMostrada() === f.url ? 'true' : null" [class.activa]="fotoMostrada() === f.url">
              <img [src]="f.url" alt="" loading="lazy" decoding="async" width="200" height="150" />
            </button>
          }
        </div>
      </section>

      <div class="dos-columnas">
        <div class="detalle-principal">
          <section class="tarjeta">
            <h2>Descripción</h2>
            <p class="meta"><span class="il il-pin" aria-hidden="true"></span>{{ a.location.address }}, {{ a.city.name }}</p>
            <p class="texto">{{ a.description }}</p>
            @if (a.policies?.house_rules) { <h3>Reglas de la casa</h3><p class="texto">{{ a.policies?.house_rules }}</p> }
          </section>

          <section class="tarjeta">
            <h2>Lo que ofrece</h2>
            <ul class="chips d-flex flex-wrap p-0">
              @for (f of a.facilities ?? []; track f.id) { <li>{{ f.name }}</li> } @empty { <li>Sin comodidades registradas</li> }
            </ul>
          </section>

          @if (coordenadas(); as c) {
            <section class="tarjeta">
              <h2>Dónde vas a estar</h2>
              <p class="meta">{{ a.location.address }}, {{ a.city.name }}, {{ a.city.province }}</p>
              <app-mapa-ubicacion [lat]="c.lat" [lon]="c.lon" [titulo]="a.name" />
              <p class="ayuda">Ubicación aproximada: la dirección exacta se comparte al confirmar la reserva.</p>
            </section>
          }

          @if (a.policies; as p) {
            <section class="tarjeta">
              <h2>Cancelación: {{ titulo(p.cancellation.name) }}</h2>
              <ol class="linea-tiempo">
                @for (l of lineas(p.cancellation.rules); track l.cuando) {
                  <li [class.verde]="l.pct === 0" [class.ambar]="l.pct > 0 && l.pct < 100" [class.rojo]="l.pct === 100"><strong>{{ l.cuando }}</strong><span>{{ l.efecto }}</span></li>
                }
              </ol>
              <p class="meta">Check-in desde las {{ p.checkin_from }} · Check-out hasta las {{ p.checkout_until }} ·
                Estancia de {{ p.min_nights }} a {{ plural(p.max_nights, 'noche') }} · Reserva inmediata: se confirma al aprobarse el pago</p>
            </section>
          }

          <section class="tarjeta">
            <h2 class="titulo-resenas">Reseñas
              @if (puntaje(); as s) { <app-calificacion [nota]="s.score" [resenas]="s.number_of_reviews" /> }
            </h2>
            @for (r of resenas(); track r.id) {
              <article class="resena">
                <p class="resena-cabecera d-flex align-items-center flex-wrap gap-2"><strong>{{ r.author }}</strong> <app-calificacion [nota]="r.score" [sinConteo]="true" [chica]="true" />
                  <small>{{ fecha(r.created_at) }}</small></p>
                @if (r.comment) { <p class="texto">{{ r.comment }}</p> }
                @if (r.host_reply) { <p class="respuesta">Respuesta del alojamiento: {{ r.host_reply }}</p> }
              </article>
            } @empty { <app-vacio texto="Aún no hay reseñas: sé de los primeros en hospedarte aquí." /> }
            @if (masResenas()) { <button class="btn" type="button" (click)="cargarResenas()">Ver más reseñas</button> }
          </section>
        </div>

        <!-- Tarjeta de disponibilidad -->
        <aside id="panel-reserva" tabindex="-1" class="tarjeta reserva-lateral tarjeta-reserva" aria-label="Disponibilidad y precios">
          @if (a.price_from) { <p class="desde-precio"><strong>{{ a.price_from | currency: 'USD' }}</strong> <span>/ noche</span></p> }
          <div class="fechas-reserva row g-2">
            <label class="col-6">Entrada <input id="det-checkin" type="date" [ngModel]="checkin()" (ngModelChange)="cambiarEntrada($event)" [min]="hoy"
                   [attr.aria-invalid]="!!fechas().entrada" [attr.aria-describedby]="fechas().entrada ? 'err-det-checkin' : null" />
              @if (fechas().entrada) { <small class="msg-fecha" id="err-det-checkin" role="alert">{{ fechas().entrada }}</small> }</label>
            <label class="col-6">Salida <input type="date" [ngModel]="checkout()" (ngModelChange)="checkout.set($event)" [min]="checkin()"
                   [attr.aria-invalid]="!!fechas().salida" [attr.aria-describedby]="fechas().salida ? 'err-det-checkout' : null" />
              @if (fechas().salida) { <small class="msg-fecha" id="err-det-checkout" role="alert">{{ fechas().salida }}</small> }</label>
          </div>
          <details class="huespedes-plegable" [open]="huespedesAbierto()" (toggle)="alternarHuespedes($event)">
            <summary><span class="contador-etiqueta">Huéspedes</span> {{ resumen() }}</summary>
            <app-contador id="c-adultos" etiqueta="Adultos" singular="un adulto" detalle="13 años o más" [min]="1" [max]="30" [(valor)]="adultos" />
            <app-contador id="c-ninos" etiqueta="Niños" singular="un niño" detalle="De 0 a 12 años" [min]="0" [max]="10" [(valor)]="ninos" />
            <app-contador id="c-hab" etiqueta="Habitaciones" singular="una habitación" [min]="1" [max]="20" [(valor)]="habitaciones" />
          </details>
          <p class="meta resumen-estadia">{{ resumenEstadia() }}</p>

          <app-alerta-error [error]="errorDisp()" />
          <div aria-live="polite">
            @if (cotizando()) { <app-cargando texto="Actualizando precios…" /> }
          </div>

          @if (!cotizando() && !errorFechas() && productos() !== null) {
            @if (estanciaInvalida(); as m) {
              <p class="alerta alerta-aviso">{{ m }}</p>
            } @else {
              @if (opciones().length) {
                <div class="selector-hab" role="radiogroup" aria-label="Tipo de habitación">
                  @for (o of opciones(); track o.nombre; let i = $index) {
                    <button type="button" role="radio" class="hab-opcion" [class.activa]="elegida()?.nombre === o.nombre"
                            [class.sin-cupo]="!o.producto && !o.accion" [attr.aria-checked]="elegida()?.nombre === o.nombre"
                            [disabled]="!o.producto && !o.accion" (click)="elegir(o)">
                      <span class="hab-punto" aria-hidden="true"></span>
                      <span class="hab-texto">
                        <strong>{{ o.nombre }}</strong>
                        <small>Hasta {{ plural(o.capacidad, 'huésped', 'huéspedes') }}
                          @if (o.producto && o.producto.available_rooms <= 3) { · <span class="pocas">Quedan pocas</span> }</small>
                      </span>
                      <span class="hab-precio">
                        @if (o.producto; as p) { <strong>{{ porNoche(p) | currency: 'USD' }}</strong><small>noche</small> }
                        @else if (o.accion) { <small>Ajustar a {{ o.accion.habitaciones }} hab.</small> }
                        @else { <small>No disponible</small> }
                      </span>
                    </button>
                  }
                </div>
                @if (elegida(); as e) {
                  @if (e.producto; as p) {
                    @if (esAdmin()) {
                      <p class="ayuda">El administrador no puede reservar.</p>
                    } @else {
                      <button class="btn btn-primario ancho-total w-100 btn-reservar" type="button" (click)="reservar(p)">Reservar</button>
                    }
                    <div class="desglose-vivo" aria-live="polite">
                      <p class="desglose-titulo">Detalle del precio</p>
                      <div class="dl-fila">
                        <span class="dl-etq">Alojamiento
                          <small>{{ habitaciones() > 1 ? plural(habitaciones(), 'habitación', 'habitaciones') + ' × ' : '' }}{{ plural(p.nights, 'noche') }} × {{ porNoche(p) | currency: 'USD' }}</small></span>
                        <span class="dl-val">{{ p.price.base | currency: 'USD' }}</span>
                      </div>
                      @if (p.price.cleaning_fee) { <div class="dl-fila"><span class="dl-etq">Limpieza<small>Cargo único</small></span><span class="dl-val">{{ p.price.cleaning_fee | currency: 'USD' }}</span></div> }
                      @if (p.price.service_fee) { <div class="dl-fila"><span class="dl-etq">Servicio<small>10 % del alojamiento</small></span><span class="dl-val">{{ p.price.service_fee | currency: 'USD' }}</span></div> }
                      <div class="dl-fila"><span class="dl-etq">IVA<small>Impuesto</small></span><span class="dl-val">{{ p.price.taxes | currency: 'USD' }}</span></div>
                      <div class="dl-fila dl-total"><span class="dl-etq">Total <small>USD</small></span><span class="dl-val">{{ p.price.total | currency: 'USD' }}</span></div>
                    </div>
                  } @else {
                    <p class="aviso-capacidad">{{ e.motivo }}</p>
                  }
                }
              } @else {
                <app-vacio texto="No hay habitaciones libres para esas fechas.">
                  <button class="btn btn-secundario btn-chico" type="button" (click)="enfocarFechas()">Probar otras fechas</button>
                </app-vacio>
              }
            }
          }
        </aside>
      </div>

      <!-- Barra fija de movil: el panel de reserva queda al final de la pagina, asi se llega en un toque -->
      @if (!esAdmin()) {
        <div class="barra-reserva-movil">
          <p class="brm-precio">
            @if (precioBarra(); as pn) { <strong>{{ pn | currency: 'USD' }}</strong><span>/ noche</span> }
            @else { <strong>Ver disponibilidad</strong> }
            <small>{{ resumenCorto() }}</small>
          </p>
          <button class="btn btn-primario" type="button" (click)="irAlPanel()">Reservar</button>
        </div>
      }
    }
  `,
})
export class DetalleComponent implements OnInit {
  /** Código entero del alojamiento (parámetro de ruta :id). */
  readonly id = input.required<string>();
  /** Se llegó desde «Ver anuncio» del panel admin: «Volver» regresa a ese listado (solo en ese caso). Se lee una vez: sobrevive a los cambios de fechas en la URL. */
  readonly desdeAdmin = (typeof history !== 'undefined' ? (history.state as { desde?: string } | null)?.desde : undefined) === 'admin';
  private readonly catalogo = inject(CatalogoService);
  private readonly reservas = inject(ReservasService);
  private readonly auth = inject(AuthService);
  private readonly loginModal = inject(LoginModalService);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  /** Hoy en Ecuador (misma referencia que el backend). */
  readonly hoy = hoyEcuador();
  readonly plural = plural;
  readonly titulo = tituloPolitica;
  readonly lineas = lineasTramos;
  readonly fecha = fechaLarga;

  readonly aloj = signal<DetalleAlojamiento | null>(null);
  readonly error = signal<ErrorVista | null>(null);
  readonly fotoActiva = signal<string | null>(null);
  readonly productos = signal<Producto[] | null>(null);
  readonly cotizando = signal(false);
  readonly errorDisp = signal<ErrorVista | null>(null);
  readonly resenas = signal<Resena[]>([]);
  readonly puntaje = signal<Puntaje | null>(null);
  readonly masResenas = signal<string | null>(null);
  readonly esAdmin = this.auth.esAdmin;

  // Criterios de la tarjeta de disponibilidad
  readonly checkin = signal(fechaMasDias(14));
  readonly checkout = signal(fechaMasDias(16));
  readonly adultos = signal(2);
  readonly ninos = signal(0);
  readonly habitaciones = signal(1);
  readonly huespedesAbierto = signal(false);
  alternarHuespedes(e: Event): void { this.huespedesAbierto.set((e.target as HTMLDetailsElement).open); }
  /** Tipo de habitación elegido en el panel (por nombre); si no hay, el primero reservable. */
  readonly seleccion = signal<string | null>(null);
  readonly elegida = computed<Opcion | null>(() => {
    const ops = this.opciones();
    return ops.find((o) => o.nombre === this.seleccion()) ?? ops.find((o) => o.producto) ?? ops[0] ?? null;
  });
  elegir(o: Opcion): void {
    this.seleccion.set(o.nombre);
    if (!o.producto && o.accion) this.habitaciones.set(o.accion.habitaciones);
  }
  readonly totalHuespedes = computed(() => this.adultos() + this.ninos());
  readonly resumen = computed(() => textoHuespedes(this.totalHuespedes(), this.habitaciones()));
  /** Linea corta para la barra fija de movil (el panel muestra el resto). */
  readonly resumenCorto = computed(() => {
    const n = noches(this.checkin(), this.checkout());
    return n > 0 ? `${plural(n, 'noche')} \u00b7 ${this.resumen()}` : this.resumen();
  });
  readonly resumenEstadia = computed(() => {
    const n = noches(this.checkin(), this.checkout());
    return n > 0 ? `${fechaLarga(this.checkin())} → ${fechaLarga(this.checkout())} · ${plural(n, 'noche')}` : '';
  });
  /** Error de cada campo de fecha (se muestra bajo el campo). */
  readonly fechas = computed(() => motivoFechas(this.checkin(), this.checkout(), this.hoy));
  readonly errorFechas = computed(() => this.fechas().entrada || this.fechas().salida);
  readonly estanciaInvalida = computed(() => {
    const p = this.aloj()?.policies;
    const n = noches(this.checkin(), this.checkout());
    if (!p || n < 1) return '';
    if (n < p.min_nights || n > p.max_nights) return `Este alojamiento acepta estancias de ${p.min_nights} a ${plural(p.max_nights, 'noche')}; elegiste ${plural(n, 'noche')}.`;
    return '';
  });

  /** Tipos de habitación del alojamiento cruzados con lo que /availability devolvió para estos criterios. */
  readonly opciones = computed<Opcion[]>(() => {
    const prods = this.productos() ?? [];
    const tipos = this.aloj()?.rooms ?? [];
    const huespedes = this.totalHuespedes();
    const hab = this.habitaciones();
    const base = tipos.length ? tipos.map((t) => ({ nombre: t.name, capacidad: t.max_occupancy, cantidad: t.quantity as number | null }))
      : prods.map((p) => ({ nombre: p.name, capacidad: p.max_occupancy, cantidad: null }));
    return base.map((t) => {
      const producto = prods.find((p) => p.name === t.nombre) ?? null;
      if (producto) return { ...t, producto, motivo: '', accion: null };
      const necesarias = Math.ceil(huespedes / t.capacidad);
      if (t.capacidad * hab < huespedes) {
        const alcanza = t.cantidad === null || necesarias <= t.cantidad;
        return {
          ...t, producto: null, accion: alcanza ? { texto: `Usar ${plural(necesarias, 'habitación', 'habitaciones')}`, habitaciones: necesarias } : null,
          motivo: alcanza
            ? `Para ${plural(huespedes, 'huésped', 'huéspedes')} necesitas ${plural(necesarias, 'habitación', 'habitaciones')}.`
            : `Este tipo de habitación no alcanza para ${plural(huespedes, 'huésped', 'huéspedes')}.`,
        };
      }
      if (t.cantidad !== null && hab > t.cantidad) {
        return { ...t, producto: null, motivo: `Solo hay ${plural(t.cantidad, 'habitación', 'habitaciones')} de este tipo.`, accion: { texto: `Usar ${plural(t.cantidad, 'habitación', 'habitaciones')}`, habitaciones: t.cantidad } };
      }
      return { ...t, producto: null, motivo: 'No hay disponibilidad en esas fechas.', accion: null };
    });
  });

  private get codigo(): number {
    return Number(this.id());
  }

  constructor() {
    // Recalcula el precio solo, con una pequeña espera tras cada cambio (cancela la consulta anterior)
    const criterios = computed(() => ({ ci: this.checkin(), co: this.checkout(), a: this.adultos(), n: this.ninos(), h: this.habitaciones(), listo: !!this.aloj() }));
    toObservable(criterios)
      .pipe(
        debounceTime(600),
        switchMap((c) => {
          if (!c.listo || this.errorFechas()) return of(null);
          this.cotizando.set(true);
          this.errorDisp.set(null);
          return this.catalogo.disponibilidad(this.codigo, c.ci, c.co, this.huespedes()).pipe(
            tap(() => this.cotizando.set(false)),
            catchError((e) => {
              this.errorDisp.set(leerError(e));
              this.cotizando.set(false);
              return of([] as Producto[]);
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((p) => {
        if (p !== null) this.productos.set(p);
      });
  }

  ngOnInit(): void {
    const c = this.catalogo.criterios();
    if (c) {
      this.checkin.set(c.checkin);
      this.checkout.set(c.checkout);
      this.adultos.set(c.guests.number_of_adults);
      this.ninos.set(c.guests.children?.length ?? 0);
      this.habitaciones.set(c.guests.number_of_rooms);
    }
    this.catalogo.detalles([this.codigo], ['description', 'facilities', 'payment', 'photos', 'policies', 'rooms']).subscribe({
      next: (d) => {
        if (!d.length) this.router.navigate(['/no-encontrado']);
        else this.aloj.set(d[0]);
      },
      error: (e) => this.error.set(leerError(e)),
    });
    this.catalogo.puntajes(this.codigo).subscribe((p) => this.puntaje.set(p));
    this.cargarResenas();
  }

  cambiarEntrada(v: string): void {
    this.checkin.set(v);
    // Si la salida queda antes de la entrada, se mueve a la noche siguiente
    if (v && noches(v, this.checkout()) < 1) this.checkout.set(fechaMasDias(1, new Date(v + 'T00:00:00')));
  }

  cargarResenas(): void {
    this.catalogo.resenas(this.codigo, this.masResenas() ?? undefined).subscribe((r) => {
      this.resenas.update((l) => [...l, ...r.data]);
      this.masResenas.set(r.next_page);
    });
  }

  private huespedes(): Huespedes {
    return {
      number_of_adults: this.adultos(),
      number_of_rooms: this.habitaciones(),
      ...(this.ninos() > 0 ? { children: Array(this.ninos()).fill(8) } : {}),
    };
  }

  /**
   * Datos de un vistazo bajo el titulo: capacidad, composicion y horarios.
   * Hasta ahora solo se veian dentro de la tarjeta de cancelacion, al final de la pagina.
   */
  readonly resumenRapido = computed<string[] | null>(() => {
    const a = this.aloj();
    if (!a) return null;
    const datos: string[] = [];
    const habs = a.rooms ?? [];
    if (habs.length) {
      datos.push(`Hasta ${plural(Math.max(...habs.map((h) => h.max_occupancy)), 'huésped', 'huéspedes')} por habitación`);
      if (habs.length > 1) datos.push(`${habs.length} tipos de habitación`);
      else {
        if (habs[0].beds) datos.push(plural(habs[0].beds, 'cama'));
        if (habs[0].bathrooms) datos.push(plural(habs[0].bathrooms, 'baño'));
      }
    }
    const p = a.policies;
    if (p) {
      datos.push(`Check-in desde ${p.checkin_from}`);
      datos.push(`Check-out hasta ${p.checkout_until}`);
    }
    return datos.length ? datos : null;
  });

  /** Coordenadas del alojamiento, solo si el catalogo las trae completas. */
  readonly coordenadas = computed<{ lat: number; lon: number } | null>(() => {
    const u = this.aloj()?.location;
    const lat = Number(u?.latitude);
    const lon = Number(u?.longitude);
    return Number.isFinite(lat) && Number.isFinite(lon) && (lat !== 0 || lon !== 0) ? { lat, lon } : null;
  });

  /** Precio por noche para la barra de movil: el de la opcion elegida o el "desde" del alojamiento. */
  readonly precioBarra = computed<number | null>(() => {
    const p = this.elegida()?.producto;
    return p ? this.porNoche(p) : this.aloj()?.price_from ?? null;
  });

  /** Foto que se esta viendo: la elegida en las miniaturas o la portada. */
  readonly fotoMostrada = computed<string | null>(() => this.fotoActiva() ?? this.aloj()?.cover_photo ?? null);
  /** Posicion de esa foto dentro de la galeria, para el contador "2 / 7". */
  readonly posicionFoto = computed<{ i: number; total: number } | null>(() => {
    const fotos = this.aloj()?.photos ?? [];
    if (!fotos.length) return null;
    const i = fotos.findIndex((f) => f.url === this.fotoMostrada());
    return { i: (i < 0 ? 0 : i) + 1, total: fotos.length };
  });
  readonly etiquetaGaleria = computed(() => {
    const total = this.aloj()?.photos?.length ?? 0;
    return total ? `Galería de fotos: ${plural(total, 'foto')}` : 'Galería de fotos';
  });

  /** Estado vacio de disponibilidad: lleva el foco al campo de entrada para probar otras fechas. */
  enfocarFechas(): void {
    document.getElementById('det-checkin')?.focus();
  }

  /** Barra fija de movil: lleva la vista y el foco al panel de reserva. */
  irAlPanel(): void {
    const panel = document.getElementById('panel-reserva');
    if (!panel) return;
    const suave = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    panel.scrollIntoView({ behavior: suave ? 'smooth' : 'auto', block: 'start' });
    panel.focus({ preventScroll: true });
  }

  /** Precio por noche y por habitación (el "base" del producto es el total de hospedaje). */
  porNoche(p: Producto): number {
    return p.price.base / Math.max(1, p.nights) / Math.max(1, this.habitaciones());
  }

  reservar(p: Producto): void {
    this.reservas.seleccion.set({
      codigo: this.codigo,
      nombreAlojamiento: this.aloj()?.name ?? '',
      producto: p,
      checkin: this.checkin(),
      checkout: this.checkout(),
      guests: this.huespedes(),
      horaCheckin: this.aloj()?.policies?.checkin_from,
    });
    // ?demo=1 se conserva para mostrar la ayuda de tarjetas de prueba en el pago
    const demo = this.ruta.snapshot.queryParamMap.get('demo') === '1';
    const destino = demo ? '/reservar?demo=1' : '/reservar';
    // Sin sesión: se pide aquí mismo, en la ventana de inicio de sesión, y al entrar se continúa a la reserva
    if (!this.auth.autenticado()) {
      this.loginModal.abrir(destino);
      return;
    }
    this.router.navigateByUrl(destino);
  }
}
