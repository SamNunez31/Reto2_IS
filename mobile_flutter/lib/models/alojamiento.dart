import 'json_utils.dart';

/// Política de cancelación con sus tramos, tal como la envía la API.
class Politica {
  final String nombre;
  final String? descripcion;

  const Politica(this.nombre, this.descripcion);

  static Politica? fromJson(dynamic v) {
    final json = toMapa(v);
    final nombre = firstString(json, const ['name']);
    return nombre == null ? null : Politica(nombre, firstString(json, const ['description']));
  }
}

/// Tipo de habitación de POST /details (extras: rooms).
class Habitacion {
  final String nombre;
  final int? capacidad;
  final int? camas;
  final double? precioBase;

  const Habitacion({required this.nombre, this.capacidad, this.camas, this.precioBase});
}

class DetalleAlojamiento {
  final String? descripcion;
  final String? direccion;
  final List<String> fotos;
  final List<Habitacion> habitaciones;
  final List<String> servicios;
  final String? entradaDesde;
  final String? salidaHasta;
  final int? nochesMin;
  final int? nochesMax;
  final Politica? politica;

  const DetalleAlojamiento({
    this.descripcion,
    this.direccion,
    this.fotos = const [],
    this.habitaciones = const [],
    this.servicios = const [],
    this.entradaDesde,
    this.salidaHasta,
    this.nochesMin,
    this.nochesMax,
    this.politica,
  });

  factory DetalleAlojamiento.fromJson(Map<String, dynamic> json) {
    final politicas = toMapa(json['policies']);
    return DetalleAlojamiento(
      descripcion: firstString(json, const ['description']),
      direccion: firstString(toMapa(json['location']), const ['address']),
      fotos: [
        for (final f in extraerLista(json['photos']))
          if (firstString(f, const ['url'])?.startsWith('http') ?? false) '${f['url']}',
      ],
      habitaciones: [
        for (final h in extraerLista(json['rooms']))
          Habitacion(
            nombre: firstString(h, const ['name']) ?? 'Habitación',
            capacidad: toInt(h['max_occupancy']),
            camas: toInt(h['beds']),
            precioBase: toDouble(h['base_price_per_night']),
          ),
      ],
      servicios: [
        for (final s in extraerLista(json['facilities'])) ?firstString(s, const ['name']),
      ],
      entradaDesde: firstString(politicas, const ['checkin_from']),
      salidaHasta: firstString(politicas, const ['checkout_until']),
      nochesMin: toInt(politicas['min_nights']),
      nochesMax: toInt(politicas['max_nights']),
      politica: Politica.fromJson(politicas['cancellation']),
    );
  }
}

/// Producto reservable de POST /availability (el cupo y el precio los pone la API).
class Producto {
  final String id;
  final String nombre;
  final int? capacidad;
  final int? disponibles;
  final int? noches;
  final double? total;
  final double? base;
  final double? servicio;
  final double? impuestos;
  final double? limpieza;
  final Politica? politica;

  const Producto({
    required this.id,
    required this.nombre,
    this.capacidad,
    this.disponibles,
    this.noches,
    this.total,
    this.base,
    this.servicio,
    this.impuestos,
    this.limpieza,
    this.politica,
  });

  factory Producto.fromJson(Map<String, dynamic> json) {
    final precio = toMapa(json['price']);
    return Producto(
      id: firstString(json, const ['id']) ?? '',
      nombre: firstString(json, const ['name']) ?? 'Habitación',
      capacidad: toInt(json['max_occupancy']),
      disponibles: toInt(json['available_rooms']),
      noches: toInt(json['nights']),
      total: toDouble(precio['total']),
      base: toDouble(precio['base']),
      servicio: toDouble(precio['service_fee']),
      impuestos: toDouble(precio['taxes']),
      limpieza: toDouble(precio['cleaning_fee']),
      politica: Politica.fromJson(json['cancellation_policy']),
    );
  }
}

/// Precio congelado 15 minutos por POST /orders/preview.
class Preview {
  final String id;
  final double? total;

  const Preview(this.id, this.total);
}

/// Resultado de GET /orders/{id}/cancel-preview.
class Liquidacion {
  final double? penalidad;
  final double? reembolso;
  final double? porcentaje;

  const Liquidacion({this.penalidad, this.reembolso, this.porcentaje});

  factory Liquidacion.fromJson(Map<String, dynamic> json) => Liquidacion(
        penalidad: toDouble(json['penalty']),
        reembolso: toDouble(json['refund']),
        porcentaje: toDouble(json['porcentaje_aplicado']),
      );
}
