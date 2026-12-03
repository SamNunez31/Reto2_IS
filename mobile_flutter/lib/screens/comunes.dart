import 'package:intl/intl.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../providers/app_state_provider.dart';

/// El espacio entre "US$" y la cifra no se parte en dos líneas.
String usd(double? valor) =>
    valor == null ? 'Precio no disponible' : 'US\$\u00A0${valor.toStringAsFixed(2)}';

String fecha(DateTime? d) => d == null ? '—' : DateFormat('dd/MM/yyyy').format(d);

/// Formato que espera la API.
String fechaApi(DateTime d) => DateFormat('yyyy-MM-dd').format(d);

/// Pide iniciar sesión solo si hace falta. True si al volver hay sesión.
Future<bool> asegurarSesion(BuildContext context) async {
  final estado = context.read<AppStateProvider>();
  if (estado.sesion != null) return true;
  await Navigator.pushNamed(context, '/login');
  return estado.sesion != null;
}

/// Estados de error y vacío con Reintentar.
class Aviso extends StatelessWidget {
  const Aviso({super.key, required this.mensaje, required this.reintentar, this.esError = true});

  final String mensaje;
  final VoidCallback reintentar;
  final bool esError;

  @override
  Widget build(BuildContext context) {
    final esquema = Theme.of(context).colorScheme;
    final fondo = esError ? esquema.errorContainer : esquema.surfaceContainer;
    final frente = esError ? esquema.onErrorContainer : esquema.onSurfaceVariant;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 40),
      child: Column(children: [
        Container(
          width: 72,
          height: 72,
          decoration: BoxDecoration(color: fondo, shape: BoxShape.circle),
          child: Icon(esError ? Icons.cloud_off : Icons.holiday_village_outlined,
              size: 34, color: frente),
        ),
        const SizedBox(height: 16),
        Text(
          mensaje,
          textAlign: TextAlign.center,
          style: Theme.of(context).textTheme.bodyLarge,
        ),
        const SizedBox(height: 20),
        FilledButton.tonalIcon(
          onPressed: reintentar,
          icon: const Icon(Icons.refresh),
          label: const Text('Reintentar'),
        ),
      ]),
    );
  }
}
