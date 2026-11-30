import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles, UsuarioActual, UsuarioToken } from '../../common/auth/decorators';
import { listado, Listado, ok, RespuestaApi } from '../../common/http/respuestas';
import { invalido } from '../../common/problem/problem';
import { JobsService, ResultadoJob } from '../jobs/jobs.service';
import { EstadoEventos, OperacionEventos } from '../jobs/operacion-eventos';
import { AdminService } from './admin.service';
import {
  AmenidadDto, CerrarImpuestoDto, CiudadDto, CrearUsuarioDto, EstadoAlojamientoDto, EstadoUsuarioDto, FiltroAlojamientosDto,
  FiltroEventosDto, FiltroUsuariosDto, ImpuestoDto, ReprocesarDlqDto, RolUsuarioDto,
} from './dto/admin.dto';

type Fila = Record<string, unknown>;
const uuid = (n: string) =>
  new ParseUUIDPipe({ exceptionFactory: () => invalido(`${n} debe ser un UUID`, [{ name: n, reason: 'formato UUID requerido' }]) });
const entero = (n: string) =>
  new ParseIntPipe({ exceptionFactory: () => invalido(`${n} debe ser un entero`, [{ name: n, reason: 'entero requerido' }]) });

const paginado = (r: Listado<Fila>) => listado(r.items, r.total, r.limit, r.offset);

@ApiTags('Administración')
@ApiBearerAuth('bearer')
@Roles('ADMIN')
@Controller('admin')
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly jobs: JobsService,
    private readonly operacion: OperacionEventos,
  ) {}

  @Get('indicators')
  @ApiOperation({ summary: 'Indicadores generales (v_admin_indicadores)' })
  async indicadores(): Promise<RespuestaApi<Fila>> {
    return ok(await this.admin.indicadores());
  }

  @Get('sales-by-city')
  @ApiOperation({ summary: 'Ventas por ciudad (v_ventas_por_ciudad)' })
  async ventas(): Promise<RespuestaApi<Fila[]>> {
    return ok(await this.admin.ventasPorCiudad());
  }

  @Get('top-accommodations')
  @ApiOperation({ summary: 'Top 10 alojamientos (v_top_alojamientos)' })
  async top(): Promise<RespuestaApi<Fila[]>> {
    return ok(await this.admin.topAlojamientos());
  }

  @Get('accommodations')
  @ApiOperation({ summary: 'Todos los alojamientos (filtro por estado y búsqueda por nombre, ciudad o código)' })
  async alojamientos(@Query() f: FiltroAlojamientosDto): Promise<RespuestaApi<Listado<Fila>>> {
    return paginado(await this.admin.alojamientos(f));
  }

  @Patch('accommodations/:codigo/status')
  @ApiOperation({ summary: 'Suspender o reactivar un alojamiento' })
  async estadoAlojamiento(@Param('codigo', entero('codigo')) codigo: number, @Body() dto: EstadoAlojamientoDto): Promise<RespuestaApi<{ codigo: number; estado: string }>> {
    return ok(await this.admin.estadoAlojamiento(codigo, dto.estado), 'Estado actualizado');
  }

  @Get('users')
  @ApiOperation({ summary: 'Usuarios' })
  async usuarios(@Query() f: FiltroUsuariosDto): Promise<RespuestaApi<Listado<Fila>>> {
    return paginado(await this.admin.usuarios(f));
  }

  @Post('users')
  @ApiOperation({ summary: 'Crear un usuario activo (rol USUARIO) con correo, nombres, apellidos y clave' })
  async crearUsuario(@Body() dto: CrearUsuarioDto): Promise<RespuestaApi<Fila>> {
    return ok(await this.admin.crearUsuario(dto), 'Usuario creado');
  }

  @Patch('users/:id/status')
  @ApiOperation({ summary: 'Activar o desactivar un usuario' })
  async estadoUsuario(@Param('id', uuid('id')) id: string, @Body() dto: EstadoUsuarioDto, @UsuarioActual() u: UsuarioToken): Promise<RespuestaApi<{ id: string; activo: boolean }>> {
    return ok(await this.admin.estadoUsuario(id, dto.activo, u), dto.activo ? 'Usuario activado' : 'Usuario desactivado');
  }

  @Patch('users/:id/role')
  @ApiOperation({ summary: 'Asignar el rol de administrador a otro usuario (el usuario debe volver a iniciar sesión)' })
  async rolUsuario(@Param('id', uuid('id')) id: string, @Body() dto: RolUsuarioDto, @UsuarioActual() u: UsuarioToken): Promise<RespuestaApi<{ id: string; rol: string }>> {
    return ok(await this.admin.asignarRol(id, dto.rol, u), 'Rol actualizado: el usuario debe volver a iniciar sesión para ver el panel de administración');
  }

  @Get('catalogs')
  @ApiOperation({ summary: 'Catálogos: tipos, amenidades, políticas, ciudades' })
  async catalogos(): Promise<RespuestaApi<Record<string, Fila[]>>> {
    return ok(await this.admin.catalogos());
  }

  @Post('catalogs/amenities')
  @ApiOperation({ summary: 'Agregar amenidad' })
  async amenidad(@Body() d: AmenidadDto): Promise<RespuestaApi<Fila | null>> {
    return ok(await this.admin.crearAmenidad(d), 'Amenidad creada');
  }

  @Post('catalogs/cities')
  @ApiOperation({ summary: 'Agregar ciudad' })
  async ciudad(@Body() d: CiudadDto): Promise<RespuestaApi<Fila | null>> {
    return ok(await this.admin.crearCiudad(d), 'Ciudad creada');
  }

  @Get('taxes')
  @ApiOperation({ summary: 'Tarifas de IVA/servicio y feriados' })
  async impuestos(): Promise<RespuestaApi<Fila[]>> {
    return ok(await this.admin.impuestos());
  }

  @Post('taxes')
  @ApiOperation({ summary: 'Registrar tarifa (p. ej. feriado con IVA reducido: aplica a todos los alojamientos en esas fechas)' })
  async crearImpuesto(@Body() d: ImpuestoDto): Promise<RespuestaApi<Fila | null>> {
    return ok(await this.admin.crearImpuesto(d), 'Tarifa registrada');
  }

  @Patch('taxes/:id')
  @ApiOperation({ summary: 'Cerrar la vigencia de una tarifa' })
  async cerrarImpuesto(@Param('id', entero('id')) id: number, @Body() d: CerrarImpuestoDto): Promise<RespuestaApi<{ id: number; vigente_hasta: string }>> {
    return ok(await this.admin.cerrarImpuesto(id, d.vigente_hasta), 'Vigencia cerrada');
  }

  @Get('events')
  @ApiOperation({ summary: 'Eventos de negocio (outbox)' })
  async eventos(@Query() f: FiltroEventosDto): Promise<RespuestaApi<Listado<Fila>>> {
    return paginado(await this.admin.eventos(f));
  }

  @Get('events/status')
  @ApiOperation({ summary: 'Estado del flujo de eventos: outbox pendiente o en cuarentena y mensajes en cada DLQ' })
  async estadoEventos(): Promise<RespuestaApi<EstadoEventos>> {
    return ok(await this.operacion.estado());
  }

  @Post('events/dlq/:consumidor/replay')
  @HttpCode(200)
  @ApiOperation({ summary: 'Reprocesar la DLQ de un consumidor (auditoria, notificaciones, stock): devuelve hasta `limite` mensajes a su cola' })
  async reprocesarDlq(
    @Param('consumidor') consumidor: string,
    @Body() dto: ReprocesarDlqDto,
    @UsuarioActual() u: UsuarioToken,
  ): Promise<RespuestaApi<{ consumidor: string; reprocesados: number; restantes: number }>> {
    return ok(await this.operacion.reprocesarDlq(consumidor, dto.limite, u.sub), 'DLQ reprocesada');
  }

  @Post('events/outbox/retry')
  @HttpCode(200)
  @ApiOperation({ summary: 'Sacar de cuarentena los eventos del outbox que superaron el tope de intentos' })
  async reactivarOutbox(@UsuarioActual() u: UsuarioToken): Promise<RespuestaApi<{ reactivados: number }>> {
    return ok(await this.operacion.reactivarOutbox(u.sub), 'Eventos reactivados');
  }

  @Post('jobs/:nombre/ejecutar')
  @HttpCode(200)
  @ApiOperation({ summary: 'Ejecutar un job: completar-estancias, publicar-outbox, purgar-idempotencia' })
  async ejecutar(@Param('nombre') nombre: string): Promise<RespuestaApi<ResultadoJob>> {
    return ok(await this.jobs.ejecutar(nombre), 'Job ejecutado');
  }
}
