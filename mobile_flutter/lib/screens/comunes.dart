import 'package:intl/intl.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../providers/app_state_provider.dart';

String usd(double? valor) =>
    valor == null ? 'Precio no disponible' : 'US\$ ${valor.toStringAsFixed(2)}';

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
    return Padding(
      padding: const EdgeInsets.all(32),
      child: Column(children: [
        Icon(esError ? Icons.cloud_off : Icons.inventory_2_outlined, size: 48),
        const SizedBox(height: 12),
        Text(mensaje, textAlign: TextAlign.center),
        const SizedBox(height: 12),
        FilledButton(onPressed: reintentar, child: const Text('Reintentar')),
      ]),
    );
  }
}
