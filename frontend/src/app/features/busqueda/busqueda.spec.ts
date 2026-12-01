import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { CatalogoService } from '../../core/services/catalogo.service';
import { BusquedaComponent, motivoBusqueda } from './busqueda.component';

describe('Búsqueda: botón "Más filtros"', () => {
  function montar() {
    TestBed.configureTestingModule({
      imports: [BusquedaComponent],
      providers: [
        provideRouter([]),
        {
          provide: CatalogoService,
          useValue: {
            constantes: () => of({ accommodation_types: [], provinces: [], cities: [] }),
            criterios: Object.assign(() => null, { set: () => undefined }),
            buscar: () => of({ data: [], next_page: null }),
            detalles: () => of([]),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(BusquedaComponent);
    fixture.detectChanges();
    const boton = (fixture.nativeElement as HTMLElement).querySelector('.btn-filtros') as HTMLButtonElement;
    return { fixture, boton };
  }

  it('sin filtros no muestra la insignia ni cambia el nombre accesible', () => {
    const { boton } = montar();
    expect(boton.querySelector('.filtros-num')).toBeNull();
    expect(boton.getAttribute('aria-label')).toBeNull();
  });

  it('con filtros muestra el número y lo anuncia en el nombre del botón', () => {
    const { fixture, boton } = montar();
    fixture.componentInstance.form.controls.estrellas.setValue(3);
    fixture.detectChanges();
    expect(boton.querySelector('.filtros-num')?.textContent?.trim()).toBe('1');
    expect(boton.getAttribute('aria-label')).toBe('Más filtros, 1 filtro activo');
  });

  it('un precio borrado (texto vacío) no cuenta como filtro activo', () => {
    const { fixture } = montar();
    fixture.componentInstance.form.controls.precio.setValue('' as unknown as number);
    expect(fixture.componentInstance.filtrosActivos()).toBe(0);
  });
});

describe('Búsqueda: validación de criterios', () => {
  const hoy = '2026-10-06';
  const base = { checkin: '2026-10-20', checkout: '2026-10-22', adultos: 2, ninos: 0, habitaciones: 1 };

  it('acepta criterios válidos', () => {
    expect(motivoBusqueda(base, hoy)).toBe('');
  });

  it('rechaza fechas pasadas o salida no posterior a la entrada', () => {
    expect(motivoBusqueda({ ...base, checkin: '2026-10-01' }, hoy)).toBe('La fecha de entrada no puede ser anterior a hoy.');
    expect(motivoBusqueda({ ...base, checkin: '1998-11-12', checkout: '1998-11-13' }, hoy)).toContain('anterior a hoy');
    expect(motivoBusqueda({ ...base, checkin: hoy, checkout: '2026-10-07' }, hoy)).toBe('');
    expect(motivoBusqueda({ ...base, checkout: '2026-10-20' }, hoy)).toContain('salida');
    expect(motivoBusqueda({ ...base, checkout: '2026-10-19' }, hoy)).toContain('salida');
  });

  it('rechaza huéspedes y habitaciones fuera de rango o con decimales', () => {
    expect(motivoBusqueda({ ...base, adultos: 0 }, hoy)).toContain('adultos');
    expect(motivoBusqueda({ ...base, adultos: 31 }, hoy)).toContain('adultos');
    expect(motivoBusqueda({ ...base, adultos: 1.5 }, hoy)).toContain('adultos');
    expect(motivoBusqueda({ ...base, ninos: 11 }, hoy)).toContain('niños');
    expect(motivoBusqueda({ ...base, habitaciones: 21 }, hoy)).toContain('habitaciones');
  });
});
