import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../models/alojamiento.dart';
import '../models/reserva_item.dart';
import '../providers/app_state_provider.dart';
import '../services/api_service.dart';
import '../tema/widgets_posada.dart';
import 'comunes.dart';
import 'voucher_qr_screen.dart';

class MisReservasScreen extends StatefulWidget {
  const MisReservasScreen({super.key});

  @override
  State<MisReservasScreen> createState() => _MisReservasScreenState();
}

class _MisReservasScreenState extends State<MisReservasScreen> {
  late final AppStateProvider _estado = context.read<AppStateProvider>();
  String? _ocupada; // reserva que se está cancelando

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _estado.cargarReservas();
    });
  }

  Future<void> _recargar() async {
    if (!await asegurarSesion(context)) return;
    await _estado.cargarReservas();
  }

  void _avisar(String mensaje) {
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(mensaje)));
    }
  }

  Future<void> _cancelar(ReservaItem r) async {
    if (_ocupada != null) return;
    setState(() => _ocupada = r.id);
    try {
      final liquidacion = await _estado.api.previewCancelacion(_estado.token, r.id);
      if (!mounted || !await _confirmarCancelacion(r, liquidacion)) return;
      await _estado.cancelarReserva(r.id);
      _avisar('Reserva cancelada.');
    } catch (e) {
      _avisar(mensajeDeError(e));
      if (e is ApiException && e.status == 401) {
        await _estado.cerrarSesion();
      } else if (e is ApiException && e.status < 500) {
        await _estado.cargarReservas(); // el servidor tiene la última palabra
      }
    } finally {
      if (mounted) setState(() => _ocupada = null);
    }
  }

  Future<bool> _confirmarCancelacion(ReservaItem r, Liquidacion l) async {
    final porcentaje = l.porcentaje == null ? '' : ' (${l.porcentaje!.toStringAsFixed(0)} %)';
    final respuesta = await showDialog<bool>(
      context: context,
      builder: (dialogo) {
        final esquema = Theme.of(dialogo).colorScheme;
        final texto = Theme.of(dialogo).textTheme;
        Widget fila(String etiqueta, String valor, {Color? color}) => Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Row(children: [
                Expanded(child: Text(etiqueta, style: texto.bodyLarge)),
                Text(valor, style: texto.titleMedium?.copyWith(color: color)),
              ]),
            );
        return AlertDialog(
          icon: Icon(Icons.event_busy_outlined, color: esquema.error),
          title: const Text('Cancelar reserva'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(r.nombre, style: texto.titleMedium?.copyWith(color: esquema.onSurface)),
              const SizedBox(height: 8),
              fila(
                'Penalidad$porcentaje',
                l.penalidad == null ? 'No informada' : usd(l.penalidad),
                color: esquema.error,
              ),
              fila(
                'Reembolso',
                l.reembolso == null ? 'No informado' : usd(l.reembolso),
                color: esquema.secondary,
              ),
            ],
          ),
          actions: [
            TextButton(
                onPressed: () => Navigator.pop(dialogo, false), child: const Text('Volver')),
            FilledButton(
              style: FilledButton.styleFrom(
                backgroundColor: esquema.error,
                foregroundColor: esquema.onError,
              ),
              onPressed: () => Navigator.pop(dialogo, true),
              child: const Text('Confirmar cancelación'),
            ),
          ],
        );
      },
    );
    return respuesta ?? false;
  }

  Widget _tarjeta(ReservaItem r) => _Boleto(
        reserva: r,
        cancelando: _ocupada == r.id,
        verVoucher: r.anulada
            ? null
            : () => Navigator.push(
                context, MaterialPageRoute(builder: (_) => VoucherQrScreen(reserva: r))),
        cancelar: r.puedeCancelar && !r.anulada
            ? (_ocupada == null ? () => _cancelar(r) : null)
            : null,
        mostrarCancelar: r.puedeCancelar && !r.anulada,
      );

  @override
  Widget build(BuildContext context) {
    final estado = context.watch<AppStateProvider>();
    final reservas = estado.reservas;
    final error = estado.errorReservas;
    final cargandoInicio = estado.cargandoReservas && reservas.isEmpty;
    final ancho = MediaQuery.sizeOf(context).width;
    final margen = ancho > 672 ? (ancho - 640) / 2 : 16.0;
    return Scaffold(
      body: RefreshIndicator(
        onRefresh: _recargar,
        notificationPredicate: (_) => !cargandoInicio,
        child: CustomScrollView(
          physics: const AlwaysScrollableScrollPhysics(),
          slivers: [
            const SliverAppBar.large(title: Text('Mis Reservas')),
            if (cargandoInicio)
              const SliverFillRemaining(
                hasScrollBody: false,
                child: Center(child: CircularProgressIndicator()),
              )
            else if (reservas.isEmpty)
              SliverToBoxAdapter(
                child: Aviso(
                  mensaje: error ??
                      (estado.sesion == null
                          ? 'Ingresa para ver tus reservas.'
                          : 'Todavía no tienes reservas.'),
                  reintentar: _recargar,
                  esError: error != null,
                ),
              )
            else
              SliverPadding(
                padding: EdgeInsets.fromLTRB(margen, 4, margen, 32),
                sliver: SliverList.list(children: [
                  if (error != null)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 16),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                        BloqueError(error),
                        Align(
                          alignment: Alignment.centerRight,
                          child: TextButton(onPressed: _recargar, child: const Text('Reintentar')),
                        ),
                      ]),
                    ),
                  for (final r in reservas)
                    Padding(padding: const EdgeInsets.only(bottom: 16), child: _tarjeta(r)),
                ]),
              ),
          ],
        ),
      ),
    );
  }
}

/// Reserva como boleto: estado y alojamiento arriba, fechas grandes al centro,
/// y abajo, tras una línea perforada, el código, el total y las acciones.
class _Boleto extends StatelessWidget {
  const _Boleto({
    required this.reserva,
    required this.cancelando,
    required this.verVoucher,
    required this.cancelar,
    required this.mostrarCancelar,
  });

  final ReservaItem reserva;
  final bool cancelando;
  final VoidCallback? verVoucher;
  final VoidCallback? cancelar;
  final bool mostrarCancelar;

  @override
  Widget build(BuildContext context) {
    final esquema = Theme.of(context).colorScheme;
    final texto = Theme.of(context).textTheme;
    final r = reserva;
    final apagado = texto.bodyMedium?.copyWith(color: esquema.onSurfaceVariant);
    final pago = [r.metodoPago, r.estadoPago].nonNulls.map(textoDeEstado).join(' · ');
    final pagoPendiente = !r.anulada && r.estadoPago?.toUpperCase() == 'PENDIENTE';

    Widget fechaGrande(String etiqueta, DateTime? dia) => Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(etiqueta, style: texto.labelMedium?.copyWith(color: esquema.onSurfaceVariant)),
            const SizedBox(height: 2),
            Text(fecha(dia), style: texto.titleLarge),
          ],
        );

    return Opacity(
      opacity: r.anulada ? 0.75 : 1,
      child: Card(
        clipBehavior: Clip.antiAlias,
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 12),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              if (r.estado != null || pagoPendiente) ...[
                Wrap(spacing: 8, runSpacing: 8, children: [
                  if (r.estado != null)
                    SelloEstado(texto: textoDeEstado(r.estado!), tono: tonoDeEstado(r.estado)),
                  if (pagoPendiente)
                    const SelloEstado(texto: 'Pago pendiente', tono: TonoSello.pendiente),
                ]),
                const SizedBox(height: 10),
              ],
              Text(r.nombre, style: texto.titleLarge),
              const SizedBox(height: 14),
              Row(children: [
                Expanded(child: fechaGrande('Entrada', r.entrada)),
                Icon(Icons.arrow_forward, color: esquema.onSurfaceVariant),
                const SizedBox(width: 16),
                Expanded(child: fechaGrande('Salida', r.salida)),
              ]),
            ]),
          ),
          const _Perforacion(),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    if (r.codigo != null)
                      Text(
                        r.codigo!,
                        style: texto.titleSmall?.copyWith(
                          fontFamily: 'monospace',
                          letterSpacing: 1,
                        ),
                      ),
                    if (pago.isNotEmpty) Text('Pago: $pago', style: apagado),
                  ]),
                ),
                Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                  Text('Total', style: apagado),
                  Text(usd(r.total), style: texto.titleLarge?.copyWith(color: esquema.primary)),
                ]),
              ]),
              if (verVoucher != null || mostrarCancelar) ...[
                const SizedBox(height: 8),
                Row(children: [
                  if (verVoucher != null)
                    FilledButton.tonalIcon(
                      onPressed: verVoucher,
                      icon: const Icon(Icons.qr_code_2),
                      label: const Text('Voucher'),
                    ),
                  const Spacer(),
                  if (mostrarCancelar)
                    TextButton(
                      onPressed: cancelar,
                      style: TextButton.styleFrom(foregroundColor: esquema.error),
                      child: Text(cancelando ? 'Cancelando…' : 'Cancelar'),
                    ),
                ]),
              ],
            ]),
          ),
        ]),
      ),
    );
  }
}

/// Línea perforada con muescas a los lados, como el talón de un boleto.
class _Perforacion extends StatelessWidget {
  const _Perforacion();

  @override
  Widget build(BuildContext context) {
    final esquema = Theme.of(context).colorScheme;
    return ExcludeSemantics(
      child: SizedBox(
        height: 20,
        child: CustomPaint(
          painter: _PintorPerforacion(
            muesca: Theme.of(context).scaffoldBackgroundColor,
            borde: esquema.outlineVariant,
          ),
        ),
      ),
    );
  }
}

class _PintorPerforacion extends CustomPainter {
  _PintorPerforacion({required this.muesca, required this.borde});

  final Color muesca;
  final Color borde;

  @override
  void paint(Canvas canvas, Size size) {
    final medio = size.height / 2;
    final linea = Paint()
      ..color = borde
      ..strokeWidth = 1.5
      ..strokeCap = StrokeCap.round;
    for (var x = 18.0; x < size.width - 18; x += 10) {
      canvas.drawLine(Offset(x, medio), Offset(x + 4, medio), linea);
    }
    final relleno = Paint()..color = muesca;
    final contorno = Paint()
      ..color = borde
      ..style = PaintingStyle.stroke;
    for (final x in [0.0, size.width]) {
      canvas.drawCircle(Offset(x, medio), 9, relleno);
      canvas.drawCircle(Offset(x, medio), 9, contorno);
    }
  }

  @override
  bool shouldRepaint(_PintorPerforacion anterior) =>
      anterior.muesca != muesca || anterior.borde != borde;
}
