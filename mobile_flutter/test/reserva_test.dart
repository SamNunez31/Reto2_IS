import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile_flutter/services/api_service.dart';
import 'package:mobile_flutter/services/intentos.dart';

http.Response json(Object cuerpo, [int estado = 200, Map<String, String> cabeceras = const {}]) =>
    http.Response.bytes(utf8.encode(jsonEncode(cuerpo)), estado, headers: cabeceras);

/// Servidor de prueba: cada llamada a create consume la siguiente respuesta de [creates].
class Servidor {
  Servidor(this.creates);

  final List<Future<http.Response> Function()> creates;
  int previews = 0;
  final claves = <String>[];
  final cuerpos = <Map<String, dynamic>>[];

  late final api = ApiService(
    huella: 'h',
    cliente: MockClient((r) async {
      expect(r.headers['Authorization'], 'Bearer t');
      if (r.url.path.endsWith('/orders/preview')) {
        previews++;
        return json({
          'data': {'order_preview_id': 'p$previews', 'total_price': 100, 'currency': 'USD'},
        });
      }
      claves.add(r.headers['Idempotency-Key']!);
      cuerpos.add(r.body.isEmpty ? {} : jsonDecode(r.body) as Map<String, dynamic>);
      return creates[claves.length - 1]();
    }),
  );

  IntentoReserva intento() =>
      IntentoReserva(api: api, alojamientoId: 1, productoId: 'prod', adultos: 2, habitaciones: 1);
}

Future<http.Response> creada() async => json({'order_id': 'o1', 'locator': 'BK-1'}, 201);
Future<http.Response> timeout() async => throw TimeoutException('lento');
Future<http.Response> Function() problema(int estado, String code,
        [Map<String, String> cabeceras = const {}]) =>
    () async => json({'code': code, 'detail': code}, estado, cabeceras);

Future<void> confirmar(IntentoReserva i, {String nombre = 'Ana'}) =>
    i.confirmar(token: 't', efectivo: false, cliente: {'first_name': nombre});

Future<void> falla(Future<void> f) => expectLater(f, throwsA(anything));

void main() {
  test('timeout y 5xx: misma clave, mismo preview y mismo cuerpo', () async {
    final s = Servidor([timeout, problema(503, 'X'), creada]);
    final i = s.intento();
    await i.prepararPreview('t');
    await falla(confirmar(i));
    await falla(confirmar(i));
    await confirmar(i);
    expect(s.previews, 1);
    expect(s.claves.toSet(), hasLength(1));
    expect(s.cuerpos[2], s.cuerpos[0]);
    expect(s.cuerpos[0]['payment_reference'], matches(r'^PAY-[A-Z0-9]{6,}$'));
  });

  test('tarjeta: envía la referencia que elige la pantalla; efectivo no lleva referencia',
      () async {
    final s = Servidor([creada, creada]);
    final i = s.intento();
    await i.prepararPreview('t');
    await i.confirmar(
        token: 't', efectivo: false, cliente: {'first_name': 'Ana'}, referencia: 'PAY-DECLINEDAB12');
    expect(s.cuerpos[0]['payment_reference'], 'PAY-DECLINEDAB12');
    expect(s.cuerpos[0]['payment_method'], 'CARD');
    await i.confirmar(token: 't', efectivo: true, cliente: {'first_name': 'Ana'});
    expect(s.cuerpos[1].containsKey('payment_reference'), isFalse);
    expect(s.cuerpos[1]['payment_method'], 'CASH');
  });

  for (final code in ['PRICE_CHANGED', 'ROOM_NO_LONGER_AVAILABLE']) {
    test('409 $code: preview nuevo y clave nueva', () async {
      final s = Servidor([problema(409, code, {'retry-after': '1'}), creada]);
      final i = s.intento();
      await i.prepararPreview('t');
      await falla(confirmar(i));
      expect(i.preview, isNull);
      await i.prepararPreview('t');
      await confirmar(i);
      expect(s.previews, 2);
      expect(s.cuerpos[1]['order_preview_id'], 'p2');
      expect(s.claves.toSet(), hasLength(2));
    });
  }

  test('429 y "aún se está procesando" conservan la clave: no se procesó o sigue en curso', () async {
    final s = Servidor([
      problema(429, 'RATE_LIMIT_EXCEEDED', {'retry-after': '60'}),
      problema(409, 'VALIDATION_FAILED', {'retry-after': '1'}),
      creada,
    ]);
    final i = s.intento();
    await i.prepararPreview('t');
    await falla(confirmar(i));
    await falla(confirmar(i));
    await confirmar(i);
    expect(s.previews, 1);
    expect(s.claves.toSet(), hasLength(1));
  });

  test('si el usuario cambia los datos: clave nueva con el mismo preview', () async {
    final s = Servidor([timeout, creada]);
    final i = s.intento();
    await i.prepararPreview('t');
    await falla(confirmar(i));
    await confirmar(i, nombre: 'Luis');
    expect(s.previews, 1);
    expect(s.claves.toSet(), hasLength(2));
  });

  test('doble toque: una sola petición', () async {
    final respuesta = Completer<http.Response>();
    final s = Servidor([() => respuesta.future]);
    final i = s.intento();
    await i.prepararPreview('t');
    final a = confirmar(i);
    final b = confirmar(i);
    respuesta.complete(await creada());
    await Future.wait([a, b]);
    expect(s.claves, hasLength(1));
  });

  test('cancelación: reutiliza la clave tras timeout y la renueva tras un 4xx', () async {
    final s = Servidor([
      timeout,
      problema(409, 'CANCELLATION_NOT_ALLOWED'),
      () async => json({'order_id': 'o1', 'status': 'CANCELLED'}),
    ]);
    final i = IntentoCancelacion(api: s.api, reservaId: 'o1');
    await falla(i.cancelar('t'));
    await falla(i.cancelar('t'));
    await i.cancelar('t');
    expect(s.claves[1], s.claves[0]);
    expect(s.claves[2], isNot(s.claves[1]));
  });
}
