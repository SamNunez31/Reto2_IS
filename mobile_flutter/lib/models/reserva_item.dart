import 'json_utils.dart';

/// Reserva (OrderDetail plano o elemento de GET /me/orders).
class ReservaItem {
  final String id;
  final String? codigo; // locator: contenido del QR
  final String? estado; // estado_interno si viene; si no, status
  final String nombre;
  final DateTime? entrada;
  final DateTime? salida;
  final int? huespedes;
  final double? total;
  final String? metodoPago;
  final String? estadoPago;
  final bool puedeCancelar; // el backend lo indica con _links.cancel

  const ReservaItem({
    required this.id,
    this.codigo,
    this.estado,
    required this.nombre,
    this.entrada,
    this.salida,
    this.huespedes,
    this.total,
    this.metodoPago,
    this.estadoPago,
    this.puedeCancelar = false,
  });

  ReservaItem cancelada() => ReservaItem(
        id: id,
        codigo: codigo,
        estado: 'CANCELADA',
        nombre: nombre,
        entrada: entrada,
        salida: salida,
        huespedes: huespedes,
        total: total,
        metodoPago: metodoPago,
        estadoPago: estadoPago,
      );

  /// CANCELADA, RECHAZADA o EXPIRADA (o CANCELLED en OrderDetail).
  bool get anulada => const {'CANCELADA', 'CANCELLED', 'RECHAZADA', 'EXPIRADA'}.contains(estado);

  factory ReservaItem.fromJson(Map<String, dynamic> json) {
    final aloj = toMapa(json['accommodation_details']);
    return ReservaItem(
      id: firstString(json, const ['order_id', 'id']) ?? '',
      codigo: firstString(json, const ['locator']),
      estado: firstString(json, const ['estado_interno', 'status']),
      nombre: firstString(aloj, const ['name']) ?? 'Alojamiento',
      entrada: DateTime.tryParse(firstString(aloj, const ['checkin']) ?? ''),
      salida: DateTime.tryParse(firstString(aloj, const ['checkout']) ?? ''),
      huespedes: toInt(aloj['guests']),
      total: toDouble(json['total_price']),
      metodoPago: firstString(json, const ['metodo_pago']),
      estadoPago: firstString(json, const ['estado_pago']),
      puedeCancelar: toMapa(json['_links']).containsKey('cancel'),
    );
  }
}
