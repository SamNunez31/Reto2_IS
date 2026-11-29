import 'json_utils.dart';

/// Alojamiento del catálogo (elemento de `data` en POST /details).
class ServicioItem {
  final String id;
  final String nombre;
  final String? tipo;
  final String? ciudad;
  final String? provincia;
  final double? precio; // "desde", por noche. Null = no informado (no se inventa)
  final String? imagenUrl;
  final int? estrellas;
  final double? calificacion;
  final int? resenas;

  const ServicioItem({
    required this.id,
    required this.nombre,
    this.tipo,
    this.ciudad,
    this.provincia,
    this.precio,
    this.imagenUrl,
    this.estrellas,
    this.calificacion,
    this.resenas,
  });

  factory ServicioItem.fromJson(Map<String, dynamic> json) {
    final ciudad = toMapa(json['city']);
    final rating = toMapa(json['rating']);
    final precio = toDouble(json['price_from'] ?? json['precio'] ?? json['price']);
    final foto = firstString(json, const ['cover_photo', 'imagen_url', 'image_url', 'image']);
    return ServicioItem(
      id: firstString(json, const ['id', '_id', 'alojamiento_id']) ?? '',
      nombre: firstString(json, const ['name', 'nombre', 'title']) ?? 'Alojamiento sin nombre',
      tipo: firstString(json, const ['type', 'tipo']),
      ciudad: firstString(ciudad, const ['name', 'nombre']),
      provincia: firstString(ciudad, const ['province', 'provincia']),
      precio: precio != null && precio > 0 ? precio : null,
      imagenUrl: foto != null && foto.startsWith('http') ? foto : null,
      estrellas: toInt(json['stars']),
      calificacion: toDouble(rating['score']),
      resenas: toInt(rating['reviews']),
    );
  }
}
