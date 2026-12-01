import { HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { apiInterceptor } from '../../core/interceptors/api.interceptor';
import { AnfitrionService } from '../../core/services/anfitrion.service';
import { API } from '../../core/services/api-base';
import { AuthService } from '../../core/services/auth.service';
import { AdminComponent } from './admin.component';

describe('Cierre de sesión con el API fallando', () => {
  const token = `x.${btoa(JSON.stringify({ exp: 4102444800 }))}.y`;
  const usuario = { id: 'u1', email: 'admin@ejemplo.test', nombres: 'Ana', apellidos: 'Quishpe', rol: 'ADMIN', es_anfitrion: false };

  beforeEach(() => {
    sessionStorage.setItem('sesion', JSON.stringify({ access_token: token, user: usuario }));
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(withInterceptors([apiInterceptor])), provideHttpClientTesting()],
    });
  });

  afterEach(() => sessionStorage.clear());

  for (const [caso, status] of [['un error 500', 500], ['un error de red', 0]] as const) {
    it(`tras ${caso}, salir limpia la sesión y lleva al login sin depender del API`, () => {
      const auth = TestBed.inject(AuthService);
      const http = TestBed.inject(HttpTestingController);
      const navegar = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      let fallo: HttpErrorResponse | undefined;
      // Una escritura (no se reintenta), para recibir el fallo en el acto
      TestBed.inject(AnfitrionService).sincronizarBooking().subscribe({ error: (e) => (fallo = e) });
      http.expectOne(`${API}/host/orders/sync`).error(new ProgressEvent('error'), { status });
      expect(fallo?.status).toBe(status);

      auth.logout();

      expect(auth.autenticado()).toBeFalse();
      expect(sessionStorage.getItem('sesion')).toBeNull();
      expect(navegar).toHaveBeenCalledWith(['/login'], { queryParams: {} });
      http.expectNone((r) => r.url.includes('/auth/'));
    });
  }

  for (const [pestana, ruta] of [['reservas', 'host/orders'], ['catalogos', 'admin/catalogs']] as const) {
    it(`una respuesta con otra forma en ${pestana} no rompe el pintado (el diálogo de salir seguiría funcionando)`, () => {
      const fixture = TestBed.createComponent(AdminComponent);
      const http = TestBed.inject(HttpTestingController);
      fixture.detectChanges();

      fixture.componentInstance.ir(pestana);
      for (const r of http.match((p) => p.url === `${API}/${ruta}`)) r.flush({ status: 'success', message: 'ok', data: [] });

      expect(() => fixture.detectChanges()).not.toThrow();
      expect(fixture.componentInstance.error()).not.toBeNull();
      fixture.destroy();
    });
  }
});
