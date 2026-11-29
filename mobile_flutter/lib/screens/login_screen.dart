import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../providers/app_state_provider.dart';
import '../services/api_service.dart';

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
    Key? key,
    String? Function(String?)? validar,
    TextInputType? teclado,
    bool oculto = false,
  }) =>
      Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: TextFormField(
          key: key,
          controller: control,
          validator: validar,
          keyboardType: teclado,
          obscureText: oculto,
          decoration: InputDecoration(labelText: etiqueta, border: const OutlineInputBorder()),
        ),
      );

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(_registro ? 'Crear cuenta' : 'Ingresar')),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: Form(
          key: _formulario,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (_registro) ...[
                _campo('Nombres', _nombres, validar: _validarNombre),
                _campo('Apellidos', _apellidos, validar: _validarNombre),
              ],
              _campo('Correo', _correo,
                  key: const Key('correo'),
                  validar: _validarCorreo,
                  teclado: TextInputType.emailAddress),
              _campo('Contraseña', _clave,
                  key: const Key('clave'), validar: _validarClave, oculto: true),
              if (_registro)
                _campo('Teléfono (opcional)', _telefono, teclado: TextInputType.phone),
              if (_error != null)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: Text(_error!,
                      style: TextStyle(color: Theme.of(context).colorScheme.error)),
                ),
              FilledButton(
                key: const Key('enviar'),
                onPressed: _enviando ? null : _enviar,
                child: Text(_enviando
                    ? 'Enviando…'
                    : (_registro ? 'Registrarme' : 'Iniciar sesión')),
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
        ),
      ),
    );
  }
}
