import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../models/alojamiento.dart';
import '../providers/app_state_provider.dart';
import '../services/api_service.dart';
import '../services/intentos.dart';
import '../tema/tema_posada.dart';
import '../tema/widgets_posada.dart';
import '../utils/tarjeta.dart';
import '../utils/validadores.dart';
import 'comunes.dart';
import 'voucher_qr_screen.dart';

/// Preview al abrir; "Confirmar" (o "Pagar") hace un único POST /orders/create.
/// Con tarjeta, los datos solo se validan aquí y nunca salen de la pantalla:
/// al backend viaja solo la referencia PAY-…, como en la web.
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

  // Tarjeta (simulada): solo vive en estos controles, en memoria.
  final _numero = TextEditingController();
  final _titular = TextEditingController();
  final _caducidad = TextEditingController();
  final _cvv = TextEditingController();
  String? _referencia; // estable entre reintentos con la misma tarjeta
  ResultadoPrueba? _resultadoReferencia;
  int _rechazos = 0; // tras un rechazo el CVV vuelve a empezar, sin error a la vista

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
    _numero.dispose();
    _titular.dispose();
    _caducidad.dispose();
    _cvv.dispose();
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

  void _limpiarTarjeta() {
    for (final c in [_numero, _titular, _caducidad, _cvv]) {
      c.clear();
    }
  }

  Future<void> _confirmar() async {
    if (_enviando || !_formulario.currentState!.validate()) return;
    setState(() {
      _enviando = true;
      _error = null;
    });
    // Tarjeta: el resultado simulado decide la referencia (PAY-… o PAY-DECLINED…).
    final resultado = _efectivo ? null : resultadoSimulado(_numero.text);
    if (resultado != null && resultado != _resultadoReferencia) {
      _referencia = referenciaPago(resultado);
      _resultadoReferencia = resultado;
    }
    try {
      if (resultado != null) {
        await Future<void>.delayed(const Duration(milliseconds: 1500)); // "procesando", como la web
      }
      final reserva = await _intento.confirmar(
        token: _estado.token,
        efectivo: _efectivo,
        cliente: {
          'first_name': _nombres.text.trim(),
          'last_name': _apellidos.text.trim(),
          'email': _correo.text.trim(),
        },
        referencia: _efectivo ? null : _referencia,
      );
      _limpiarTarjeta();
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
      if (resultado != null && e is ApiException && e.code == 'PAYMENT_NOT_AUTHORIZED') {
        // Pago rechazado: se conserva todo menos el código de seguridad.
        _cvv.clear();
        _rechazos++;
        setState(() => _error = mensajeRechazo(
            resultado == ResultadoPrueba.aprobada ? ResultadoPrueba.rechazada : resultado));
      }
      if (_intento.preview == null) {
        _referencia = _resultadoReferencia = null; // 4xx definitivo: referencia nueva
        // 4xx definitivo: preview nuevo (y clave nueva) antes de volver a confirmar.
        await _cotizar(conservarError: true);
      } else if (conservarClave(e) && (e is! ApiException || e.status >= 500)) {
        setState(() => _error = '$_error\nReintenta: no se duplicará tu reserva.');
      }
    } finally {
      if (mounted) setState(() => _enviando = false);
    }
  }

  // Reglas de DatosClienteDto (lib/utils/validadores.dart), avisadas mientras se escribe.
  Widget _campo(String etiqueta, TextEditingController control, IconData icono,
          {required String? Function(String?) validar, TextInputType? teclado}) =>
      Padding(
        padding: const EdgeInsets.only(bottom: 16),
        child: TextFormField(
          controller: control,
          enabled: !_enviando,
          keyboardType: teclado,
          validator: validar,
          autovalidateMode: AutovalidateMode.onUserInteraction,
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
                  _campo('Nombres', _nombres, Icons.badge_outlined,
                      validar: validarNombreHuesped),
                  _campo('Apellidos', _apellidos, Icons.badge_outlined,
                      validar: validarNombreHuesped),
                  _campo('Correo', _correo, Icons.mail_outline,
                      validar: validarCorreo, teclado: TextInputType.emailAddress),
                  const Seccion('Forma de pago', icono: Icons.account_balance_wallet_outlined),
                  SegmentedButton<bool>(
                    segments: const [
                      ButtonSegment(
                        value: false,
                        icon: Icon(Icons.credit_card),
                        label: Text('Tarjeta'),
                      ),
                      ButtonSegment(
                        value: true,
                        icon: Icon(Icons.payments_outlined),
                        label: Text('Efectivo'),
                      ),
                    ],
                    selected: {_efectivo},
                    // Como en la web: al cambiar de método se borra el aviso anterior.
                    onSelectionChanged: _enviando
                        ? null
                        : (s) => setState(() {
                              _efectivo = s.first;
                              _error = null;
                            }),
                  ),
                  const SizedBox(height: 16),
                  if (_efectivo)
                    Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Icon(Icons.info_outline, size: 18, color: esquema.onSurfaceVariant),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          'Pagas al llegar: la reserva queda con pago pendiente.',
                          style: texto.bodyMedium?.copyWith(color: esquema.onSurfaceVariant),
                        ),
                      ),
                    ])
                  else
                    _FormularioTarjeta(
                      numero: _numero,
                      titular: _titular,
                      caducidad: _caducidad,
                      cvv: _cvv,
                      claveCvv: ValueKey(_rechazos),
                      habilitado: !_enviando,
                    ),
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
          // Con tarjeta el botón dice cuánto se paga.
          etiqueta: _efectivo
              ? (_enviando ? 'Confirmando…' : 'Confirmar')
              : _enviando
                  ? 'Procesando pago…'
                  : preview?.total == null
                      ? 'Pagar'
                      : 'Pagar ${usd(preview!.total)}',
          pagoSeguro: !_efectivo,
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
    required this.etiqueta,
    required this.pagoSeguro,
    required this.confirmar,
    required this.reintentar,
  });

  final bool enviando;
  final bool puedeConfirmar;
  final bool mostrarReintentar;
  final String etiqueta;
  final bool pagoSeguro;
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
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Row(children: [
              if (mostrarReintentar) ...[
                Expanded(
                  child: OutlinedButton(onPressed: reintentar, child: const Text('Reintentar')),
                ),
                const SizedBox(width: 12),
              ],
              Expanded(
                child: FilledButton(
                  onPressed: puedeConfirmar ? confirmar : null,
                  child: Text(etiqueta),
                ),
              ),
            ]),
            if (pagoSeguro) ...[
              const SizedBox(height: 8),
              Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                Icon(Icons.lock_outline, size: 14, color: esquema.onSurfaceVariant),
                const SizedBox(width: 6),
                Flexible(
                  child: Text(
                    'Pago seguro · tus datos de tarjeta no se guardan',
                    style: Theme.of(context)
                        .textTheme
                        .bodySmall
                        ?.copyWith(color: esquema.onSurfaceVariant),
                  ),
                ),
              ]),
            ],
          ]),
        ),
      ),
    );
  }
}

/// Formulario de tarjeta (pago simulado): vista previa, número, titular,
/// caducidad y CVV con los mensajes de la web, y las tarjetas de prueba plegadas.
/// Sin autocompletado ni sugerencias del teclado: nada de la tarjeta se guarda.
class _FormularioTarjeta extends StatelessWidget {
  const _FormularioTarjeta({
    required this.numero,
    required this.titular,
    required this.caducidad,
    required this.cvv,
    required this.claveCvv,
    required this.habilitado,
  });

  final Key claveCvv;
  final TextEditingController numero;
  final TextEditingController titular;
  final TextEditingController caducidad;
  final TextEditingController cvv;
  final bool habilitado;

  void _usarPrueba(String n) {
    numero.text = n;
    titular.text = 'TITULAR DE PRUEBA';
    caducidad.text = '12/30';
    cvv.text = '123';
  }

  InputDecoration _decoracion(String etiqueta, IconData icono, {String? ayuda}) =>
      InputDecoration(
        labelText: etiqueta,
        hintText: ayuda,
        prefixIcon: Icon(icono),
        errorMaxLines: 3,
      );

  @override
  Widget build(BuildContext context) {
    final esquema = Theme.of(context).colorScheme;
    final texto = Theme.of(context).textTheme;
    return ListenableBuilder(
      listenable: Listenable.merge([numero, titular, caducidad]),
      builder: (context, _) {
        final marca = marcaDe(numero.text);
        return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          _VistaTarjeta(
            numero: numero.text,
            titular: titular.text,
            caducidad: caducidad.text,
            marca: marca,
          ),
          const SizedBox(height: 20),
          TextFormField(
            controller: numero,
            enabled: habilitado,
            keyboardType: TextInputType.number,
            autocorrect: false,
            enableSuggestions: false,
            autovalidateMode: AutovalidateMode.onUserInteraction,
            inputFormatters: [_Formato(formatearNumero)],
            validator: (v) => motivoNumero(v ?? ''),
            decoration: _decoracion('Número de tarjeta', Icons.credit_card,
                    ayuda: '1234 5678 9012 3456')
                .copyWith(
              suffixText: marca == Marca.otra ? null : nombreMarca[marca],
            ),
          ),
          const SizedBox(height: 16),
          TextFormField(
            controller: titular,
            enabled: habilitado,
            keyboardType: TextInputType.name,
            textCapitalization: TextCapitalization.characters,
            autocorrect: false,
            enableSuggestions: false,
            maxLength: 80,
            autovalidateMode: AutovalidateMode.onUserInteraction,
            validator: (v) => motivoTitular(v ?? ''),
            decoration: _decoracion('Titular', Icons.person_outline,
                    ayuda: 'Como aparece en la tarjeta')
                .copyWith(counterText: ''),
          ),
          const SizedBox(height: 16),
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Expanded(
              child: TextFormField(
                controller: caducidad,
                enabled: habilitado,
                keyboardType: TextInputType.number,
                autocorrect: false,
                enableSuggestions: false,
                autovalidateMode: AutovalidateMode.onUserInteraction,
                inputFormatters: [_Formato(formatearCaducidad)],
                validator: (v) => motivoCaducidad(v ?? ''),
                decoration: _decoracion('Caducidad', Icons.event_outlined, ayuda: 'MM/AA'),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: TextFormField(
                key: claveCvv,
                controller: cvv,
                enabled: habilitado,
                keyboardType: TextInputType.number,
                obscureText: true,
                autocorrect: false,
                enableSuggestions: false,
                autovalidateMode: AutovalidateMode.onUserInteraction,
                inputFormatters: [
                  _Formato((v) {
                    final d = soloDigitos(v);
                    final largo = largoCvv(marcaDe(numero.text));
                    return d.length > largo ? d.substring(0, largo) : d;
                  }),
                ],
                validator: (v) => motivoCvv(v ?? '', marcaDe(numero.text)),
                decoration: _decoracion('CVV', Icons.lock_outline,
                    ayuda: marca == Marca.amex ? '4 dígitos' : '3 dígitos'),
              ),
            ),
          ]),
          const SizedBox(height: 12),
          // Tarjetas de prueba: plegadas, para no distraer del pago.
          Theme(
            data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
            child: ExpansionTile(
              tilePadding: EdgeInsets.zero,
              leading: Icon(Icons.science_outlined, color: esquema.onSurfaceVariant),
              title: Text('Tarjetas de prueba', style: texto.titleSmall),
              children: [
                for (final t in tarjetasPrueba)
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    enabled: habilitado,
                    title: Text(t.numero, style: const TextStyle(fontFamily: 'monospace')),
                    subtitle: Text(t.texto),
                    trailing: const Icon(Icons.north_west),
                    onTap: () => _usarPrueba(t.numero),
                  ),
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Text(
                    'Cualquier otra tarjeta válida se aprueba. Usa una fecha futura y cualquier código.',
                    style: texto.bodySmall?.copyWith(color: esquema.onSurfaceVariant),
                  ),
                ),
              ],
            ),
          ),
        ]);
      },
    );
  }
}

/// Vista previa de la tarjeta mientras se escribe. El CVV nunca se muestra.
class _VistaTarjeta extends StatelessWidget {
  const _VistaTarjeta({
    required this.numero,
    required this.titular,
    required this.caducidad,
    required this.marca,
  });

  final String numero;
  final String titular;
  final String caducidad;
  final Marca marca;

  String get _numeroVisible {
    final d = soloDigitos(numero);
    final grupos = marca == Marca.amex ? [4, 6, 5] : [4, 4, 4, 4];
    final total = grupos.reduce((a, b) => a + b);
    final base = (d + '•' * total).substring(0, total);
    var i = 0;
    return [
      for (final g in grupos) base.substring(i, i += g),
    ].join(' ');
  }

  @override
  Widget build(BuildContext context) {
    final esquema = Theme.of(context).colorScheme;
    final texto = Theme.of(context).textTheme;
    final sobre = esquema.onPrimary;
    final nombre = titular.trim().toUpperCase();
    return Semantics(
      image: true,
      label: 'Vista previa de tu tarjeta: ${nombre.isEmpty ? 'sin nombre' : nombre}',
      child: ExcludeSemantics(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 380),
          child: AspectRatio(
            aspectRatio: 1.6,
            child: DecoratedBox(
              decoration: BoxDecoration(
                color: esquema.primary,
                borderRadius: BorderRadius.circular(Formas.tarjeta),
              ),
              child: Padding(
                padding: const EdgeInsets.all(20),
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Row(children: [
                    Icon(Icons.memory, color: sobre.withValues(alpha: 0.85), size: 30),
                    const Spacer(),
                    Text(
                      marca == Marca.otra ? '' : nombreMarca[marca]!,
                      style: texto.titleMedium?.copyWith(color: sobre, fontWeight: FontWeight.w700),
                    ),
                  ]),
                  const Spacer(),
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: Alignment.centerLeft,
                    child: Text(
                      _numeroVisible,
                      style: texto.titleLarge?.copyWith(
                        color: sobre,
                        fontFamily: 'monospace',
                        letterSpacing: 1.5,
                      ),
                    ),
                  ),
                  const SizedBox(height: 14),
                  Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('Titular', style: texto.labelSmall?.copyWith(color: sobre)),
                        Text(
                          nombre.isEmpty ? 'NOMBRE DEL TITULAR' : nombre,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: texto.titleSmall?.copyWith(color: sobre),
                        ),
                      ]),
                    ),
                    const SizedBox(width: 12),
                    Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                      Text('Vence', style: texto.labelSmall?.copyWith(color: sobre)),
                      Text(caducidad.isEmpty ? 'MM/AA' : caducidad,
                          style: texto.titleSmall?.copyWith(color: sobre)),
                    ]),
                  ]),
                ]),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Aplica una función de formato pura al texto y deja el cursor al final.
class _Formato extends TextInputFormatter {
  _Formato(this.formatear);

  final String Function(String) formatear;

  @override
  TextEditingValue formatEditUpdate(TextEditingValue anterior, TextEditingValue nuevo) {
    final texto = formatear(nuevo.text);
    return TextEditingValue(
      text: texto,
      selection: TextSelection.collapsed(offset: texto.length),
    );
  }
}
