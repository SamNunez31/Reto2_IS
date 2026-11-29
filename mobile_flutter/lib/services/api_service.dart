import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:uuid/uuid.dart';

import '../config/api_config.dart';
import '../models/json_utils.dart';
import '../models/servicio_item.dart';
import '../models/sesion.dart';

class ApiException implements Exception {
  final int status;
  final String mensaje;
  final String? code;
  ApiException(this.status, this.mensaje, {this.code});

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

  Map<String, String> _cabeceras() => {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'X-Correlation-Id': _uuid.v4(),
        'X-Device-Fingerprint': huella,
      };

  Future<Map<String, dynamic>> _post(String ruta, Map<String, dynamic> cuerpo) async {
    final res = await _cliente
        .post(Uri.parse('$baseUrl$ruta'), headers: _cabeceras(), body: jsonEncode(cuerpo))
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
    throw _problema(res.statusCode, toMapa(json));
  }

  ApiException _problema(int status, Map<String, dynamic> d) {
    var mensaje = firstString(d, const ['detail', 'message', 'title']) ??
        'Error del servidor (HTTP $status).';
    for (final p in extraerLista(d['invalidParams'])) {
      mensaje += '\n${p['name']}: ${p['reason']}';
    }
    return ApiException(status, mensaje, code: firstString(d, const ['code']));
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
