import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:uuid/uuid.dart';

import '../config/api_config.dart';
import '../models/alojamiento.dart';
import '../models/json_utils.dart';
import '../models/reserva_item.dart';
import '../models/servicio_item.dart';
import '../models/sesion.dart';

class ApiException implements Exception {
  final int status;
  final String mensaje;
  final String? code;
  final String? retryAfter;
  ApiException(this.status, this.mensaje, {this.code, this.retryAfter});

  @override
  String toString() => mensaje;
}

/// Texto para el usuario ante cualquier fallo de una llamada.
String mensajeDeError(Object e) {
  if (e is ApiException) return e.mensaje;
  if (e is TimeoutException) return 'El servidor tardó demasiado en responder.';
  return 'No se pudo conectar con el servidor. Revisa tu conexión.';
}

class PaginaCatalogo {
  final List<ServicioItem> items;
  final String? siguiente; // cursor next_page
  const PaginaCatalogo(this.items, this.siguiente);
}

/// HTTP centralizado: cabeceras, tiempos de espera y errores ProblemDetails.
class ApiService {
  ApiService({required this.huella, http.Client? cliente, this.baseUrl = ApiConfig.baseUrl})
      : _cliente = cliente ?? http.Client();

  static const _uuid = Uuid();

  final String huella;
  final String baseUrl;
  final http.Client _cliente;

  static const _booker = {'country': 'ec', 'platform': 'android'};

  Map<String, String> _cabeceras({String? token, String? clave}) => {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'X-Correlation-Id': _uuid.v4(),
        'X-Device-Fingerprint': huella,
        if (token != null) 'Authorization': 'Bearer $token',
        'Idempotency-Key': ?clave,
      };

  Future<Map<String, dynamic>> _post(
    String ruta,
    Map<String, dynamic>? cuerpo, {
    String? token,
    String? clave,
    Duration espera = ApiConfig.timeoutLectura,
  }) async {
    final res = await _cliente
        .post(
          Uri.parse('$baseUrl$ruta'),
          headers: _cabeceras(token: token, clave: clave),
          body: cuerpo == null ? null : jsonEncode(cuerpo),
        )
        .timeout(espera);
    return _decodificar(res);
  }

  Future<Map<String, dynamic>> _get(String ruta, {required String token}) async {
    final res = await _cliente
        .get(Uri.parse('$baseUrl$ruta'), headers: _cabeceras(token: token))
        .timeout(ApiConfig.timeoutLectura);
    return _decodificar(res);
  }

  Map<String, dynamic> _decodificar(http.Response res) {
    dynamic json;
    try {
      json = jsonDecode(utf8.decode(res.bodyBytes));
    } on FormatException {
      json = null;
    }
    final ok = res.statusCode >= 200 && res.statusCode < 300;
    if (ok && json is Map) return toMapa(json);
    if (ok) throw ApiException(res.statusCode, 'El servidor respondió en un formato inesperado.');
    throw _problema(res, toMapa(json));
  }

  ApiException _problema(http.Response res, Map<String, dynamic> d) {
    final status = res.statusCode;
    var mensaje = firstString(d, const ['detail', 'message', 'title']) ??
        'Error del servidor (HTTP $status).';
    for (final p in extraerLista(d['invalidParams'])) {
      mensaje += '\n${p['name']}: ${p['reason']}';
    }
    return ApiException(status, mensaje,
        code: firstString(d, const ['code']), retryAfter: res.headers['retry-after']);
  }

  /// POST /details sin ids: todos los alojamientos publicados, paginados.
  Future<PaginaCatalogo> getCatalogo({String? pagina}) async {
    final r = await _post('/details', {
      'rows': ApiConfig.filasCatalogo,
      'page': ?pagina,
    });
    if (r['data'] is! List) {
      throw ApiException(200, 'El servidor respondió en un formato inesperado.');
    }
    final items = <ServicioItem>[];
    for (final json in extraerLista(r)) {
      try {
        items.add(ServicioItem.fromJson(json));
      } catch (_) {
        // Un ítem malformado no tumba todo el catálogo.
      }
    }
    return PaginaCatalogo(items, firstString(r, const ['next_page']));
  }

  ApiException _inesperado() =>
      ApiException(200, 'El servidor respondió en un formato inesperado.');

  Future<DetalleAlojamiento> getDetalle(int id) async {
    final r = await _post('/details', {
      'accommodations': [id],
      'extras': ['description', 'photos', 'rooms', 'facilities', 'policies'],
    });
    if (r['data'] is! List) throw _inesperado();
    final datos = extraerLista(r);
    if (datos.isEmpty) throw ApiException(404, 'Este alojamiento ya no está publicado.');
    return DetalleAlojamiento.fromJson(datos.first);
  }

  static Map<String, dynamic> _huespedes(int adultos, int habitaciones) =>
      {'number_of_adults': adultos, 'number_of_rooms': habitaciones};

  /// Fechas en formato YYYY-MM-DD. Lista vacía = sin cupo.
  Future<List<Producto>> getDisponibilidad({
    required int alojamientoId,
    required String entrada,
    required String salida,
    required int adultos,
    required int habitaciones,
  }) async {
    final r = await _post('/availability', {
      'accommodation': alojamientoId,
      'booker': _booker,
      'checkin': entrada,
      'checkout': salida,
      'guests': _huespedes(adultos, habitaciones),
    });
    final productos = toMapa(r['data'])['products'];
    if (productos is! List) throw _inesperado();
    return [for (final p in extraerLista(productos)) Producto.fromJson(p)];
  }

  Future<Preview> previewOrden({
    required String token,
    required int alojamientoId,
    required String productoId,
    required int adultos,
    required int habitaciones,
  }) async {
    final r = await _post(
      '/orders/preview',
      {
        'accommodation_id': alojamientoId,
        'product_id': productoId,
        'guests': _huespedes(adultos, habitaciones),
      },
      token: token,
      espera: ApiConfig.timeoutReserva,
    );
    final data = toMapa(r['data']);
    final id = firstString(data, const ['order_preview_id']);
    if (id == null) throw _inesperado();
    return Preview(id, toDouble(data['total_price']));
  }

  /// La clave la gestiona IntentoReserva (ver intentos.dart).
  Future<ReservaItem> crearOrden({
    required String token,
    required String clave,
    required Map<String, dynamic> cuerpo,
  }) async {
    final r = await _post('/orders/create', cuerpo,
        token: token, clave: clave, espera: ApiConfig.timeoutReserva);
    final reserva = ReservaItem.fromJson(r);
    if (reserva.id.isEmpty) throw _inesperado();
    return reserva;
  }

  Future<List<ReservaItem>> misReservas(String token) async {
    final r = await _get('/me/orders?limit=100&offset=0', token: token);
    final items = toMapa(r['data'])['items'];
    if (items is! List) throw _inesperado();
    return [for (final j in extraerLista(items)) ReservaItem.fromJson(j)];
  }

  Future<Liquidacion> previewCancelacion(String token, String id) async {
    final r = await _get('/orders/${Uri.encodeComponent(id)}/cancel-preview', token: token);
    final data = toMapa(r['data']);
    if (data.isEmpty) throw _inesperado();
    return Liquidacion.fromJson(data);
  }

  Future<void> cancelarOrden({
    required String token,
    required String clave,
    required String id,
  }) async {
    await _post('/orders/${Uri.encodeComponent(id)}/cancel', null,
        token: token, clave: clave, espera: ApiConfig.timeoutReserva);
  }

  Future<Sesion> login(String email, String clave) =>
      _sesion('/auth/login', {'email': email.trim(), 'password': clave});

  Future<Sesion> registrar({
    required String email,
    required String clave,
    required String nombres,
    required String apellidos,
    String telefono = '',
  }) =>
      _sesion('/auth/register', {
        'email': email.trim(),
        'password': clave,
        'nombres': nombres.trim(),
        'apellidos': apellidos.trim(),
        if (telefono.trim().isNotEmpty) 'telefono': telefono.trim(),
      });

  Future<Sesion> _sesion(String ruta, Map<String, dynamic> cuerpo) async {
    final r = await _post(ruta, cuerpo);
    final sesion = Sesion.fromJson(toMapa(r['data']));
    if (sesion.token.isEmpty) {
      throw ApiException(200, 'El servidor no devolvió una sesión.');
    }
    return sesion;
  }
}
