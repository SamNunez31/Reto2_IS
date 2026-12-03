import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../models/alojamiento.dart';
import '../providers/app_state_provider.dart';
import '../services/api_service.dart';
import '../services/intentos.dart';
import '../tema/widgets_posada.dart';
import 'comunes.dart';
import 'voucher_qr_screen.dart';

/// Preview al abrir; "Confirmar" hace un único POST /orders/create.
class ConfirmarScreen extends StatefulWidget {
  const ConfirmarScreen({
    super.key,
    required this.alojamientoId,
    required this.alojamiento,
    required this.producto,
    required this.fechas,
    required this.adultos,
    required this.habitaciones,
  });

  final int alojamientoId;
  final String alojamiento;
  final Producto producto;
  final DateTimeRange fechas;
  final int adultos;
  final int habitaciones;

  @override
  State<ConfirmarScreen> createState() => _ConfirmarScreenState();
}

class _ConfirmarScreenState extends State<ConfirmarScreen> {
  late final AppStateProvider _estado = context.read<AppStateProvider>();
  late final IntentoReserva _intento = IntentoReserva(
    api: _estado.api,
    alojamientoId: widget.alojamientoId,
    productoId: widget.producto.id,
    adultos: widget.adultos,
    habitaciones: widget.habitaciones,
  );

  final _formulario = GlobalKey<FormState>();
  late final _nombres = TextEditingController(text: _estado.sesion?.nombres);
  late final _apellidos = TextEditingController(text: _estado.sesion?.apellidos);
  late final _correo = TextEditingController(text: _estado.sesion?.email);

  bool _efectivo = false;
  bool _cotizando = false;
  bool _enviando = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _cotizar();
  }

  @override
  void dispose() {
    _nombres.dispose();
    _apellidos.dispose();
    _correo.dispose();
    super.dispose();
  }

  Future<void> _cotizar({bool conservarError = false}) async {
    setState(() {
      _cotizando = true;
      if (!conservarError) _error = null;
    });
    try {
      await _intento.prepararPreview(_estado.token);
    } catch (e) {
      await _manejar(e);
    } finally {
      if (mounted) setState(() => _cotizando = false);
    }
  }

  Future<void> _manejar(Object e) async {
    if (!mounted) return;
    setState(() => _error = mensajeDeError(e));
    if (e is ApiException && e.status == 401) {
      await _estado.cerrarSesion();
      if (mounted) await asegurarSesion(context);
    }
  }

  Future<void> _confirmar() async {
    if (_enviando || !_formulario.currentState!.validate()) return;
    setState(() {
      _enviando = true;
      _error = null;
    });
    try {
      final reserva = await _intento.confirmar(
        token: _estado.token,
        efectivo: _efectivo,
        cliente: {
          'first_name': _nombres.text.trim(),
          'last_name': _apellidos.text.trim(),
          'email': _correo.text.trim(),
        },
      );
      if (!mounted) return;
      Navigator.pushAndRemoveUntil(
        context,
        MaterialPageRoute(
            builder: (_) => VoucherQrScreen(reserva: reserva, pagoEnEfectivo: _efectivo)),
        (ruta) => ruta.isFirst,
      );
    } catch (e) {
      await _manejar(e);
      if (!mounted) return;
      if (_intento.preview == null) {
        // 4xx definitivo: preview nuevo (y clave nueva) antes de volver a confirmar.
        await _cotizar(conservarError: true);
      } else if (conservarClave(e) && (e is! ApiException || e.status >= 500)) {
        setState(() => _error = '$_error\nReintenta: no se duplicará tu reserva.');
      }
    } finally {
      if (mounted) setState(() => _enviando = false);
    }
  }

  Widget _campo(String etiqueta, TextEditingController control, IconData icono,
          {TextInputType? teclado}) =>
      Padding(
        padding: const EdgeInsets.only(bottom: 16),
        child: TextFormField(
          controller: control,
          enabled: !_enviando,
          keyboardType: teclado,
          validator: (v) => (v ?? '').trim().isEmpty ? 'Campo obligatorio' : null,
          decoration: InputDecoration(labelText: etiqueta, prefixIcon: Icon(icono)),
        ),
      );

  /// Línea del resumen con ícono al inicio.
  Widget _dato(IconData icono, String texto) {
    final esquema = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Row(children: [
        Icon(icono, size: 20, color: esquema.onSurfaceVariant),
        const SizedBox(width: 10),
        Expanded(child: Text(texto, style: Theme.of(context).textTheme.bodyMedium)),
      ]),
    );
  }

  String _plural(int n, String uno, String varios) => '$n ${n == 1 ? uno : varios}';

  /// Total congelado por el preview; mientras se calcula o si falla, se dice.
  Widget _total(Preview? preview) {
    final esquema = Theme.of(context).colorScheme;
    final texto = Theme.of(context).textTheme;
    final Widget valor = _cotizando
        ? Text('Calculando total…', style: texto.bodyLarge)
        : preview == null
            ? Text('Total no disponible',
                style: texto.bodyLarge?.copyWith(color: esquema.onSurfaceVariant))
            : Text(usd(preview.total),
                style: texto.headlineMedium?.copyWith(color: esquema.primary));
    return Semantics(
      liveRegion: true,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.baseline,
        textBaseline: TextBaseline.alphabetic,
        children: [
          Expanded(
            child: Text('Total a pagar',
                style: texto.titleMedium?.copyWith(color: esquema.onSurfaceVariant)),
          ),
          valor,
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final esquema = Theme.of(context).colorScheme;
    final texto = Theme.of(context).textTheme;
    final preview = _intento.preview;
    final politica = widget.producto.politica;
    return PopScope(
      canPop: !_enviando,
      child: Scaffold(
        appBar: AppBar(title: const Text('Confirmar reserva')),
        body: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 640),
              child: Form(
                key: _formulario,
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  // Resumen de la estancia y total.
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                        Text(widget.alojamiento, style: texto.titleLarge),
                        const SizedBox(height: 2),
                        Text(widget.producto.nombre,
                            style: texto.bodyLarge?.copyWith(color: esquema.onSurfaceVariant)),
                        _dato(Icons.event_outlined,
                            '${fecha(widget.fechas.start)} – ${fecha(widget.fechas.end)}'),
                        _dato(
                          Icons.group_outlined,
                          '${_plural(widget.adultos, 'adulto', 'adultos')} · '
                          '${_plural(widget.habitaciones, 'habitación', 'habitaciones')}',
                        ),
                        const Divider(height: 32),
                        _total(preview),
                      ]),
                    ),
                  ),
                  if (politica != null) ...[
                    const SizedBox(height: 12),
                    BloquePolitica(nombre: politica.nombre, descripcion: politica.descripcion),
                  ],
                  const Seccion('Datos del huésped', icono: Icons.person_outline),
                  _campo('Nombres', _nombres, Icons.badge_outlined),
                  _campo('Apellidos', _apellidos, Icons.badge_outlined),
                  _campo('Correo', _correo, Icons.mail_outline,
                      teclado: TextInputType.emailAddress),
                  const Seccion('Forma de pago', icono: Icons.account_balance_wallet_outlined),
                  SegmentedButton<bool>(
                    segments: const [
                      ButtonSegment(
                        value: false,
                        icon: Icon(Icons.credit_card),
                        label: Text('Tarjeta (simulada)'),
                      ),
                      ButtonSegment(
                        value: true,
                        icon: Icon(Icons.payments_outlined),
                        label: Text('Efectivo'),
                      ),
                    ],
                    selected: {_efectivo},
                    onSelectionChanged:
                        _enviando ? null : (s) => setState(() => _efectivo = s.first),
                  ),
                  const SizedBox(height: 10),
                  Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Icon(Icons.info_outline, size: 18, color: esquema.onSurfaceVariant),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        _efectivo
                            ? 'Pagas al llegar: la reserva queda con pago pendiente.'
                            : 'Pago simulado: no se piden datos de tarjeta.',
                        style: texto.bodyMedium?.copyWith(color: esquema.onSurfaceVariant),
                      ),
                    ),
                  ]),
                  if (_error != null) ...[
                    const SizedBox(height: 20),
                    BloqueError(_error!),
                  ],
                ]),
              ),
            ),
          ),
        ),
        // Acción principal fija abajo, siempre a la vista.
        bottomNavigationBar: _BarraConfirmar(
          enviando: _enviando,
          puedeConfirmar: !(_enviando || _cotizando || preview == null),
          mostrarReintentar: preview == null && !_cotizando,
          confirmar: _confirmar,
          reintentar: _cotizar,
        ),
      ),
    );
  }
}

class _BarraConfirmar extends StatelessWidget {
  const _BarraConfirmar({
    required this.enviando,
    required this.puedeConfirmar,
    required this.mostrarReintentar,
    required this.confirmar,
    required this.reintentar,
  });

  final bool enviando;
  final bool puedeConfirmar;
  final bool mostrarReintentar;
  final VoidCallback confirmar;
  final VoidCallback reintentar;

  @override
  Widget build(BuildContext context) {
    final esquema = Theme.of(context).colorScheme;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: esquema.surfaceContainerLow,
        border: Border(top: BorderSide(color: esquema.outlineVariant)),
      ),
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
          child: Row(children: [
            if (mostrarReintentar) ...[
              Expanded(
                child: OutlinedButton(onPressed: reintentar, child: const Text('Reintentar')),
              ),
              const SizedBox(width: 12),
            ],
            Expanded(
              child: FilledButton(
                onPressed: puedeConfirmar ? confirmar : null,
                child: Text(enviando ? 'Confirmando…' : 'Confirmar'),
              ),
            ),
          ]),
        ),
      ),
    );
  }
}
