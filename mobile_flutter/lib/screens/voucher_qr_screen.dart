import 'package:material_ui/material_ui.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../models/reserva_item.dart';
import '../tema/tema_posada.dart';
import '../tema/widgets_posada.dart';
import 'comunes.dart';

/// Voucher para el check-in. El QR lleva el locator que devolvió el backend.
class VoucherQrScreen extends StatelessWidget {
  const VoucherQrScreen({super.key, required this.reserva, this.pagoEnEfectivo = false});

  final ReservaItem reserva;
  final bool pagoEnEfectivo;

  @override
  Widget build(BuildContext context) {
    final esquema = Theme.of(context).colorScheme;
    final texto = Theme.of(context).textTheme;
    final codigo = reserva.codigo;
    final pagoPendiente = pagoEnEfectivo || reserva.estadoPago?.toUpperCase() == 'PENDIENTE';
    final apagado = texto.bodyMedium?.copyWith(color: esquema.onSurfaceVariant);

    Widget fechaGrande(String etiqueta, DateTime? dia, CrossAxisAlignment alineacion) => Column(
          crossAxisAlignment: alineacion,
          children: [
            Text(etiqueta, style: texto.labelMedium?.copyWith(color: esquema.onSurfaceVariant)),
            const SizedBox(height: 2),
            Text(fecha(dia), style: texto.titleLarge),
          ],
        );

    return Scaffold(
      appBar: AppBar(title: const Text('Voucher')),
      body: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 480),
            child: Card(
              clipBehavior: Clip.antiAlias,
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                const FajaAndina(alto: 18),
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 20, 20, 12),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    if (reserva.estado != null || pagoPendiente) ...[
                      Wrap(spacing: 8, runSpacing: 8, children: [
                        if (reserva.estado != null)
                          SelloEstado(
                            texto: textoDeEstado(reserva.estado!),
                            tono: tonoDeEstado(reserva.estado),
                          ),
                        if (pagoPendiente)
                          const SelloEstado(texto: 'Pago pendiente', tono: TonoSello.pendiente),
                      ]),
                      const SizedBox(height: 12),
                    ],
                    Text(reserva.nombre, style: texto.headlineSmall),
                    const SizedBox(height: 16),
                    Row(children: [
                      Expanded(
                        child: fechaGrande('Entrada', reserva.entrada, CrossAxisAlignment.start),
                      ),
                      Icon(Icons.arrow_forward, color: esquema.onSurfaceVariant),
                      Expanded(
                        child: fechaGrande('Salida', reserva.salida, CrossAxisAlignment.end),
                      ),
                    ]),
                    const SizedBox(height: 16),
                    Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
                      Expanded(
                        child: reserva.huespedes == null
                            ? const SizedBox.shrink()
                            : Row(children: [
                                Icon(Icons.group_outlined,
                                    size: 20, color: esquema.onSurfaceVariant),
                                const SizedBox(width: 6),
                                Flexible(
                                  child: Text('${reserva.huespedes} huéspedes', style: apagado),
                                ),
                              ]),
                      ),
                      Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                        Text('Total', style: apagado),
                        Text(
                          usd(reserva.total),
                          style: texto.titleLarge?.copyWith(color: esquema.primary),
                        ),
                      ]),
                    ]),
                  ]),
                ),
                const Perforacion(),
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 12, 20, 24),
                  child: codigo == null
                      ? Column(children: [
                          Icon(Icons.qr_code_2, size: 48, color: esquema.outline),
                          const SizedBox(height: 8),
                          Text('Código no disponible',
                              style: texto.bodyLarge, textAlign: TextAlign.center),
                        ])
                      : Column(children: [
                          Text(
                            'Presenta este código en el check-in.',
                            style: apagado,
                            textAlign: TextAlign.center,
                          ),
                          const SizedBox(height: 16),
                          // El QR va siempre sobre blanco, también en modo oscuro,
                          // para que cualquier lector lo pueda escanear.
                          Semantics(
                            image: true,
                            label: 'Código QR de la reserva $codigo',
                            child: ExcludeSemantics(
                              child: DecoratedBox(
                                decoration: BoxDecoration(
                                  color: Colors.white,
                                  borderRadius: BorderRadius.circular(Formas.campo),
                                  border: Border.all(color: esquema.outlineVariant),
                                ),
                                child: Padding(
                                  padding: const EdgeInsets.all(14),
                                  child: QrImageView(
                                    data: 'BOOKING-RESERVA:$codigo',
                                    version: QrVersions.auto,
                                    size: 220,
                                    padding: EdgeInsets.zero,
                                    backgroundColor: Colors.white,
                                  ),
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(height: 16),
                          Text('Código de reserva', style: apagado),
                          const SizedBox(height: 2),
                          SelectableText(
                            codigo,
                            textAlign: TextAlign.center,
                            style: texto.headlineSmall?.copyWith(
                              fontFamily: 'monospace',
                              letterSpacing: 2,
                            ),
                          ),
                        ]),
                ),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}
