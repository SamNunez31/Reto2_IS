import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../models/alojamiento.dart';
import '../models/reserva_item.dart';
import '../providers/app_state_provider.dart';
import '../services/api_service.dart';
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
      builder: (dialogo) => AlertDialog(
        title: const Text('Cancelar reserva'),
        content: Text('${r.nombre}\n\n'
            'Penalidad: ${l.penalidad == null ? 'no informada' : usd(l.penalidad)}$porcentaje\n'
            'Reembolso: ${l.reembolso == null ? 'no informado' : usd(l.reembolso)}'),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(dialogo, false), child: const Text('Volver')),
          FilledButton(
              onPressed: () => Navigator.pop(dialogo, true),
              child: const Text('Confirmar cancelación')),
        ],
      ),
    );
    return respuesta ?? false;
  }

  Widget _tarjeta(ReservaItem r) {
    final pago = [r.metodoPago, r.estadoPago].nonNulls.join(' · ');
    return Card(
      margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(r.nombre, style: Theme.of(context).textTheme.titleMedium),
          Text('${fecha(r.entrada)} – ${fecha(r.salida)}'),
          if (r.codigo != null) Text(r.codigo!),
          Text('Total: ${usd(r.total)}'),
          if (pago.isNotEmpty) Text('Pago: $pago'),
          if (r.estado != null) Chip(label: Text(r.estado!)),
          Wrap(spacing: 8, children: [
            if (!r.anulada)
              TextButton(
                onPressed: () => Navigator.push(context,
                    MaterialPageRoute(builder: (_) => VoucherQrScreen(reserva: r))),
                child: const Text('Voucher'),
              ),
            if (r.puedeCancelar && !r.anulada)
              TextButton(
                onPressed: _ocupada == null ? () => _cancelar(r) : null,
                child: Text(_ocupada == r.id ? 'Cancelando…' : 'Cancelar'),
              ),
          ]),
        ]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final estado = context.watch<AppStateProvider>();
    final reservas = estado.reservas;
    final error = estado.errorReservas;
    final List<Widget> hijos = reservas.isEmpty
        ? [
            Aviso(
              mensaje: error ??
                  (estado.sesion == null
                      ? 'Ingresa para ver tus reservas.'
                      : 'Todavía no tienes reservas.'),
              reintentar: _recargar,
              esError: error != null,
            ),
          ]
        : [
            if (error != null)
              ListTile(
                leading: const Icon(Icons.cloud_off),
                title: Text(error),
                trailing: TextButton(onPressed: _recargar, child: const Text('Reintentar')),
              ),
            for (final r in reservas) _tarjeta(r),
          ];
    return Scaffold(
      appBar: AppBar(title: const Text('Mis Reservas')),
      body: estado.cargandoReservas && reservas.isEmpty
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _recargar,
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                children: hijos,
              ),
            ),
    );
  }
}
