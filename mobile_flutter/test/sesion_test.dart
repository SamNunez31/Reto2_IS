import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile_flutter/models/sesion.dart';
import 'package:mobile_flutter/providers/app_state_provider.dart';
import 'package:mobile_flutter/services/almacen_sesion.dart';
import 'package:mobile_flutter/services/api_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

String _b64(Object o) => base64Url.encode(utf8.encode(jsonEncode(o))).replaceAll('=', '');

/// JWT sin firma real: la app solo lee el claim `exp`.
String jwt({required DateTime vence}) =>
    '${_b64({'alg': 'HS256'})}.${_b64({'exp': vence.millisecondsSinceEpoch ~/ 1000})}.firma';

Sesion sesionDe(String token) =>
    Sesion(token: token, email: 'a@b.ec', nombres: 'Ana', apellidos: 'Paz', rol: 'USUARIO');

Future<AppStateProvider> crear(
  AlmacenSesion almacen, {
  Map<String, Object> prefsIniciales = const {},
  Future<http.Response> Function(http.Request)? responder,
}) async {
  SharedPreferences.setMockInitialValues(prefsIniciales);
  final estado = AppStateProvider(
    api: ApiService(
      huella: 'h',
      cliente: MockClient(responder ?? (_) async => http.Response('{"data":[]}', 200)),
    ),
    prefs: await SharedPreferences.getInstance(),
    almacen: almacen,
  );
  await estado.restaurada;
  return estado;
}

void main() {
  final vigente = jwt(vence: DateTime.now().add(const Duration(minutes: 20)));
  final vencido = jwt(vence: DateTime.now().subtract(const Duration(minutes: 1)));

  test('una sesión guardada en el almacén se restaura al arrancar', () async {
    final almacen = AlmacenSesionMemoria(jsonEncode(sesionDe(vigente).toJson()));
    final estado = await crear(almacen);
    expect(estado.sesion?.email, 'a@b.ec');
    expect(estado.sesion?.token, vigente);
  });

  test('una sesión vencida no se restaura', () async {
    final almacen = AlmacenSesionMemoria(jsonEncode(sesionDe(vencido).toJson()));
    final estado = await crear(almacen);
    expect(estado.sesion, isNull);
  });

  test('cerrarSesion borra la sesión del almacén y de SharedPreferences', () async {
    final almacen = AlmacenSesionMemoria(jsonEncode(sesionDe(vigente).toJson()));
    final estado = await crear(almacen);
    await estado.cerrarSesion();
    expect(estado.sesion, isNull);
    expect(await almacen.leer(), isNull);
    expect(estado.prefs.containsKey('sesion'), isFalse);
  });

  test('la sesión no se escribe en SharedPreferences', () async {
    final almacen = AlmacenSesionMemoria();
    final estado = await crear(almacen, responder: (_) async => http.Response.bytes(
          utf8.encode(jsonEncode({'data': sesionDe(vigente).toJson()})),
          200,
        ));
    await estado.iniciarSesion('a@b.ec', 'Clave123');
    expect(await almacen.leer(), isNotNull);
    expect(estado.prefs.containsKey('sesion'), isFalse);
  });

  group('migración desde SharedPreferences', () {
    test('pasa la sesión vigente al almacén seguro y la borra de prefs', () async {
      final almacen = AlmacenSesionMemoria();
      final texto = jsonEncode(sesionDe(vigente).toJson());
      final estado = await crear(almacen, prefsIniciales: {'sesion': texto});
      expect(await almacen.leer(), texto);
      expect(estado.prefs.containsKey('sesion'), isFalse);
      expect(estado.sesion?.email, 'a@b.ec');
    });

    test('si la sesión vieja ya venció, solo se borra', () async {
      final almacen = AlmacenSesionMemoria();
      final estado = await crear(almacen,
          prefsIniciales: {'sesion': jsonEncode(sesionDe(vencido).toJson())});
      expect(await almacen.leer(), isNull);
      expect(estado.prefs.containsKey('sesion'), isFalse);
      expect(estado.sesion, isNull);
    });

    test('si el almacén ya tiene sesión, no se pisa con la vieja', () async {
      final nueva = jsonEncode(sesionDe(vigente).toJson());
      final almacen = AlmacenSesionMemoria(nueva);
      final vieja = jsonEncode(sesionDe(jwt(vence: DateTime.now().add(const Duration(hours: 1)))).toJson());
      final estado = await crear(almacen, prefsIniciales: {'sesion': vieja});
      expect(await almacen.leer(), nueva);
      expect(estado.prefs.containsKey('sesion'), isFalse);
    });
  });
}
