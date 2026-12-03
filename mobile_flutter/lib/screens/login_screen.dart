import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../providers/app_state_provider.dart';
import '../services/api_service.dart';
import '../tema/tema_posada.dart';
import '../tema/widgets_posada.dart';

/// Inicio de sesión y registro de huéspedes.
class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _formulario = GlobalKey<FormState>();
  final _correo = TextEditingController();
  final _clave = TextEditingController();
  final _nombres = TextEditingController();
  final _apellidos = TextEditingController();
  final _telefono = TextEditingController();
  bool _registro = false;
  bool _enviando = false;
  bool _claveOculta = true;
  String? _error;

  @override
  void dispose() {
    for (final c in [_correo, _clave, _nombres, _apellidos, _telefono]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _enviar() async {
    if (_enviando || !_formulario.currentState!.validate()) return;
    setState(() {
      _enviando = true;
      _error = null;
    });
    final estado = context.read<AppStateProvider>();
    try {
      if (_registro) {
        await estado.registrar(
          email: _correo.text,
          clave: _clave.text,
          nombres: _nombres.text,
          apellidos: _apellidos.text,
          telefono: _telefono.text,
        );
      } else {
        await estado.iniciarSesion(_correo.text, _clave.text);
      }
      if (mounted) Navigator.pop(context);
    } catch (e) {
      if (mounted) setState(() => _error = mensajeDeError(e));
    } finally {
      if (mounted) setState(() => _enviando = false);
    }
  }

  // Mismas reglas que el backend; él tiene la última palabra.
  String? _validarCorreo(String? v) =>
      RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch((v ?? '').trim())
          ? null
          : 'Escribe un correo válido';

  String? _validarClave(String? v) {
    final clave = v ?? '';
    if (!_registro) return clave.isEmpty ? 'Escribe tu contraseña' : null;
    return RegExp(r'^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,72}$').hasMatch(clave)
        ? null
        : 'Mínimo 8, con mayúscula, minúscula y número';
  }

  String? _validarNombre(String? v) =>
      (v ?? '').trim().length < 2 ? 'Mínimo 2 letras' : null;

  Widget _campo(
    String etiqueta,
    TextEditingController control, {
    required IconData icono,
    Key? key,
    String? Function(String?)? validar,
    TextInputType? teclado,
    bool oculto = false,
    Widget? sufijo,
  }) =>
      Padding(
        padding: const EdgeInsets.only(bottom: 16),
        child: TextFormField(
          key: key,
          controller: control,
          validator: validar,
          keyboardType: teclado,
          obscureText: oculto,
          enabled: !_enviando,
          decoration: InputDecoration(
            labelText: etiqueta,
            prefixIcon: Icon(icono),
            suffixIcon: sufijo,
          ),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final esquema = Theme.of(context).colorScheme;
    final texto = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(backgroundColor: esquema.surfaceContainerLow),
      body: SingleChildScrollView(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const _Cabecera(),
            Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 480),
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(24, 28, 24, 32),
                  child: Form(
                    key: _formulario,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Semantics(
                          header: true,
                          child: Text(
                            _registro ? 'Crear cuenta' : 'Ingresar',
                            style: texto.headlineMedium,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          _registro
                              ? 'Tus datos se usan para tus reservas y vouchers.'
                              : 'Entra para reservar y ver tus vouchers.',
                          style: texto.bodyMedium?.copyWith(color: esquema.onSurfaceVariant),
                        ),
                        const SizedBox(height: 24),
                        if (_registro) ...[
                          _campo('Nombres', _nombres,
                              icono: Icons.person_outline, validar: _validarNombre),
                          _campo('Apellidos', _apellidos,
                              icono: Icons.badge_outlined, validar: _validarNombre),
                        ],
                        _campo('Correo', _correo,
                            key: const Key('correo'),
                            icono: Icons.mail_outline,
                            validar: _validarCorreo,
                            teclado: TextInputType.emailAddress),
                        _campo(
                          'Contraseña',
                          _clave,
                          key: const Key('clave'),
                          icono: Icons.lock_outline,
                          validar: _validarClave,
                          oculto: _claveOculta,
                          sufijo: IconButton(
                            tooltip: _claveOculta ? 'Mostrar contraseña' : 'Ocultar contraseña',
                            onPressed: () => setState(() => _claveOculta = !_claveOculta),
                            icon: Icon(_claveOculta
                                ? Icons.visibility_outlined
                                : Icons.visibility_off_outlined),
                          ),
                        ),
                        if (_registro)
                          _campo('Teléfono (opcional)', _telefono,
                              icono: Icons.phone_outlined, teclado: TextInputType.phone),
                        if (_error != null) _ErrorFormulario(_error!),
                        const SizedBox(height: 8),
                        FilledButton(
                          key: const Key('enviar'),
                          onPressed: _enviando ? null : _enviar,
                          child: Text(_enviando
                              ? 'Enviando…'
                              : (_registro ? 'Registrarme' : 'Iniciar sesión')),
                        ),
                        const SizedBox(height: 20),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Flexible(
                              child: Text(
                                _registro ? '¿Ya tienes cuenta?' : '¿Primera vez aquí?',
                                style: texto.bodyMedium
                                    ?.copyWith(color: esquema.onSurfaceVariant),
                              ),
                            ),
                            TextButton(
                              onPressed: _enviando
                                  ? null
                                  : () => setState(() {
                                        _registro = !_registro;
                                        _error = null;
                                      }),
                              child: Text(_registro ? 'Ya tengo cuenta' : 'Crear una cuenta'),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Marca de la app sobre fondo tonal, cerrada por la faja andina.
class _Cabecera extends StatelessWidget {
  const _Cabecera();

  @override
  Widget build(BuildContext context) {
    final esquema = Theme.of(context).colorScheme;
    final texto = Theme.of(context).textTheme;
    return ColoredBox(
      color: esquema.surfaceContainerLow,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(24, 8, 24, 28),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('Posada EC', style: texto.displaySmall?.copyWith(color: esquema.primary)),
              const SizedBox(height: 6),
              Text(
                'Reserva tu alojamiento en Ecuador.',
                style: texto.bodyLarge?.copyWith(color: esquema.onSurfaceVariant),
              ),
            ]),
          ),
          const FajaAndina(alto: 22),
        ],
      ),
    );
  }
}

/// Error del servidor (credenciales, cuenta de admin…) en un bloque tonal.
class _ErrorFormulario extends StatelessWidget {
  const _ErrorFormulario(this.mensaje);

  final String mensaje;

  @override
  Widget build(BuildContext context) {
    final esquema = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: Semantics(
        liveRegion: true,
        child: Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: esquema.errorContainer,
            borderRadius: BorderRadius.circular(Formas.campo),
          ),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Icon(Icons.error_outline, color: esquema.onErrorContainer),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                mensaje,
                style: Theme.of(context)
                    .textTheme
                    .bodyMedium
                    ?.copyWith(color: esquema.onErrorContainer),
              ),
            ),
          ]),
        ),
      ),
    );
  }
}
