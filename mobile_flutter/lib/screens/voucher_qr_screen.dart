import 'package:material_ui/material_ui.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../models/reserva_item.dart';
import 'comunes.dart';

/// Voucher para el check-in. El QR lleva el locator que devolvió el backend.
class VoucherQrScreen extends StatelessWidget {
  const VoucherQrScreen({super.key, required this.reserva, this.pagoEnEfectivo = false});

  final ReservaItem reserva;
  final bool pagoEnEfectivo;

  @override
  Widget build(BuildContext context) {
    final texto = Theme.of(context).textTheme;
    final codigo = reserva.codigo;
    return Scaffold(
      appBar: AppBar(title: const Text('Voucher')),
      body: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Column(children: [
            Text(reserva.nombre, style: texto.titleLarge, textAlign: TextAlign.center),
            Text('${fecha(reserva.entrada)} – ${fecha(reserva.salida)}'),
            if (reserva.huespedes != null) Text('${reserva.huespedes} huéspedes'),
            Text('Total: ${usd(reserva.total)}'),
            if (reserva.estado != null) Text('Estado: ${reserva.estado}'),
            if (pagoEnEfectivo || reserva.estadoPago == 'PENDIENTE') const Text('Pago pendiente'),
            const SizedBox(height: 16),
            if (codigo == null)
              const Text('Código no disponible')
            else ...[
              ColoredBox(
                color: Colors.white,
                child: QrImageView(
                  data: 'BOOKING-RESERVA:$codigo',
                  version: QrVersions.auto,
                  size: 220,
                ),
              ),
              const SizedBox(height: 8),
              SelectableText(codigo, style: texto.headlineSmall),
            ],
          ]),
        ),
      ),
    );
  }
}
