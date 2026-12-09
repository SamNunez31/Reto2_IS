import 'dart:convert';
import 'dart:math';

import 'package:uuid/uuid.dart';

import '../models/alojamiento.dart';
import '../models/reserva_item.dart';
import 'api_service.dart';

/// ¿Reintentar con la MISMA Idempotency-Key? Sí cuando no se sabe si el servidor la procesó
/// (timeout, red, 5xx) o no llegó a procesarla (401, 429, "aún en proceso").
/// Cualquier otro 4xx queda guardado en el servidor bajo la clave: hace falta una nueva.
bool conservarClave(Object error) {
  if (error is! ApiException) return true;
  final s = error.status;
  if (s < 400 || s >= 500 || s == 401 || s == 429) return true;
  return s == 409 && error.code == 'VALIDATION_FAILED' && error.retryAfter != null;
}

/// Una intención de reserva: preview + create.
class IntentoReserva {
  IntentoReserva({
    required this.api,
    required this.alojamientoId,
    required this.productoId,
    required this.adultos,
    required this.habitaciones,
  });

  final ApiService api;
  final int alojamientoId;
  final String productoId;
  final int adultos;
  final int habitaciones;

  /// Null hasta [prepararPreview], y de nuevo tras un 4xx definitivo.
  Preview? preview;

  String? _clave;
  String? _firma; // cuerpo asociado a la clave
  String? _referencia;
  Future<ReservaItem>? _enCurso;

  Future<void> prepararPreview(String token) async {
    preview ??= await api.previewOrden(
      token: token,
      alojamientoId: alojamientoId,
      productoId: productoId,
      adultos: adultos,
      habitaciones: habitaciones,
    );
  }

  /// Un segundo toque mientras se envía recibe la misma petición.
  /// [referencia]: la PAY-… que eligió la pantalla según la tarjeta (simulada);
  /// si no llega, se genera una aprobada como hasta ahora.
  Future<ReservaItem> confirmar({
    required String token,
    required bool efectivo,
    required Map<String, dynamic> cliente,
    String? referencia,
  }) =>
      _enCurso ??= _enviar(token, efectivo, cliente, referencia).whenComplete(() {
        _enCurso = null;
      });

  Future<ReservaItem> _enviar(
      String token, bool efectivo, Map<String, dynamic> cliente, String? referencia) async {
    final cuerpo = {
      'order_preview_id': preview!.id,
      'payment_method': efectivo ? 'CASH' : 'CARD',
      if (!efectivo) 'payment_reference': referencia ?? (_referencia ??= _nuevaReferencia()),
      'customer_details': cliente,
    };
    final firma = jsonEncode(cuerpo);
    if (firma != _firma) {
      // Datos distintos: clave nueva. El preview se mantiene, así el backend no duplica la reserva.
      _firma = firma;
      _clave = const Uuid().v4();
    }
    try {
      return await api.crearOrden(token: token, clave: _clave!, cuerpo: cuerpo);
    } catch (e) {
      if (!conservarClave(e)) {
        preview = null;
        _clave = _firma = _referencia = null;
      }
      rethrow;
    }
  }

  /// Pago simulado: ^PAY-[A-Z0-9]{6,}$ (docs/FLUTTER_RUTAS.md §3.7).
  static String _nuevaReferencia() {
    const letras = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    final azar = Random.secure();
    var sufijo = List.generate(10, (_) => letras[azar.nextInt(letras.length)]).join();
    // Ese prefijo está reservado para simular un rechazo.
    if (sufijo.startsWith('DECLINED')) sufijo = 'A$sufijo';
    return 'PAY-$sufijo';
  }
}

class IntentoCancelacion {
  IntentoCancelacion({required this.api, required this.reservaId});

  final ApiService api;
  final String reservaId;
  String? _clave;

  Future<void> cancelar(String token) async {
    try {
      await api.cancelarOrden(token: token, clave: _clave ??= const Uuid().v4(), id: reservaId);
    } catch (e) {
      if (!conservarClave(e)) _clave = null;
      rethrow;
    }
  }
}
