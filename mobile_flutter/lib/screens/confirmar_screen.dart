import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../models/alojamiento.dart';
import '../providers/app_state_provider.dart';
import '../services/api_service.dart';
import '../services/intentos.dart';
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

  Widget _campo(String etiqueta, TextEditingController control) => Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: TextFormField(
          controller: control,
          enabled: !_enviando,
          validator: (v) => (v ?? '').trim().isEmpty ? 'Campo obligatorio' : null,
          decoration: InputDecoration(labelText: etiqueta, border: const OutlineInputBorder()),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final texto = Theme.of(context).textTheme;
    final preview = _intento.preview;
    final politica = widget.producto.politica;
    return PopScope(
      canPop: !_enviando,
      child: Scaffold(
        appBar: AppBar(title: const Text('Confirmar reserva')),
        body: SingleChildScrollView(
          padding: const EdgeInsets.all(16),
          child: Form(
            key: _formulario,
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text(widget.alojamiento, style: texto.titleLarge),
              Text(widget.producto.nombre),
              Text('${fecha(widget.fechas.start)} – ${fecha(widget.fechas.end)}'),
              Text('${widget.adultos} adultos · ${widget.habitaciones} habitaciones'),
              if (politica != null)
                Text('Cancelación ${politica.nombre}: ${politica.descripcion ?? ''}',
                    style: texto.bodySmall),
              const SizedBox(height: 8),
              Text(
                _cotizando
                    ? 'Calculando total…'
                    : preview == null
                        ? 'Total no disponible'
                        : 'Total: ${usd(preview.total)}',
                style: texto.titleMedium,
              ),
              const SizedBox(height: 16),
              _campo('Nombres', _nombres),
              _campo('Apellidos', _apellidos),
              _campo('Correo', _correo),
              SegmentedButton<bool>(
                segments: const [
                  ButtonSegment(value: false, label: Text('Tarjeta (simulada)')),
                  ButtonSegment(value: true, label: Text('Efectivo')),
                ],
                selected: {_efectivo},
                onSelectionChanged:
                    _enviando ? null : (s) => setState(() => _efectivo = s.first),
              ),
              Text(
                _efectivo
                    ? 'Pagas al llegar: la reserva queda con pago pendiente.'
                    : 'Pago simulado: no se piden datos de tarjeta.',
                style: texto.bodySmall,
              ),
              const SizedBox(height: 16),
              if (_error != null)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: Text(_error!,
                      style: TextStyle(color: Theme.of(context).colorScheme.error)),
                ),
              if (preview == null && !_cotizando)
                OutlinedButton(onPressed: _cotizar, child: const Text('Reintentar')),
              FilledButton(
                onPressed: _enviando || _cotizando || preview == null ? null : _confirmar,
                child: Text(_enviando ? 'Confirmando…' : 'Confirmar'),
              ),
            ]),
          ),
        ),
      ),
    );
  }
}
