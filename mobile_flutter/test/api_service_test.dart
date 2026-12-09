import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile_flutter/services/api_service.dart';
import 'package:mobile_flutter/services/dispositivo.dart';
import 'package:shared_preferences/shared_preferences.dart';

http.Response json(Object cuerpo, [int estado = 200]) =>
    http.Response.bytes(utf8.encode(jsonEncode(cuerpo)), estado);

void main() {
  test('catálogo: POST /details con rows acotado, cabeceras y cursor', () async {
    late http.Request enviada;
    final api = ApiService(
      huella: 'huella-1',
      cliente: MockClient((r) async {
        enviada = r;
        return json({
          'data': [{'id': 1, 'name': 'Cabaña'}],
          'next_page': 'abc',
        });
      }),
    );
    final pagina = await api.getCatalogo();
    expect(enviada.method, 'POST');
    expect(enviada.url.path, endsWith('/api/v1/details'));
    expect(jsonDecode(enviada.body), {'rows': 100});
    expect(enviada.headers['X-Device-Fingerprint'], 'huella-1');
    expect(enviada.headers['X-Correlation-Id'], isNotEmpty);
    expect(enviada.headers['Accept'], 'application/json');
    expect(pagina.items.single.nombre, 'Cabaña');
    expect(pagina.siguiente, 'abc');
  });

  test('login lee la sesión de la respuesta envuelta', () async {
    final api = ApiService(
      huella: 'h',
      cliente: MockClient((r) async {
        expect(r.url.path, endsWith('/auth/login'));
        return json({
          'status': 'success',
          'data': {'access_token': 't', 'user': {'email': 'a@b.ec', 'rol': 'USUARIO'}},
        });
      }),
    );
    final s = await api.login('a@b.ec', 'Clave123');
    expect(s.token, 't');
    expect(s.email, 'a@b.ec');
  });

  test('registro no envía teléfono vacío', () async {
    late Map<String, dynamic> cuerpo;
    final api = ApiService(
      huella: 'h',
      cliente: MockClient((r) async {
        cuerpo = jsonDecode(r.body) as Map<String, dynamic>;
        return json({'data': {'access_token': 't', 'user': {}}}, 201);
      }),
    );
    await api.registrar(
        email: 'a@b.ec', clave: 'Clave123', nombres: 'Ana', apellidos: 'Paz', telefono: ' ');
    expect(cuerpo.keys, unorderedEquals(['email', 'password', 'nombres', 'apellidos']));
  });

  test('error ProblemDetails: detail, code e invalidParams', () async {
    final api = ApiService(
      huella: 'h',
      cliente: MockClient((r) async => json({
            'title': 'Solicitud inválida',
            'detail': 'Revisa los datos',
            'code': 'VALIDATION_FAILED',
            'invalidParams': [{'name': 'email', 'reason': 'correo inválido'}],
          }, 400)),
    );
    await expectLater(
      api.login('x', 'y'),
      throwsA(isA<ApiException>()
          .having((e) => e.status, 'status', 400)
          .having((e) => e.code, 'code', 'VALIDATION_FAILED')
          .having((e) => e.mensaje, 'mensaje', 'Revisa los datos\nemail: correo inválido')),
    );
  });

  test('una respuesta 200 que no es JSON es un error, no un catálogo vacío', () async {
    final api = ApiService(
        huella: 'h', cliente: MockClient((r) async => http.Response('<html>', 200)));
    await expectLater(api.getCatalogo(), throwsA(isA<ApiException>()));
  });

  test('un 200 sin la lista data es un error, no un catálogo vacío', () async {
    final api = ApiService(huella: 'h', cliente: MockClient((r) async => json({'ok': true})));
    await expectLater(api.getCatalogo(), throwsA(isA<ApiException>()));
  });

  test('la huella del dispositivo se genera una vez y se conserva', () async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    final primera = await huellaDispositivo(prefs);
    expect(primera, isNotEmpty);
    expect(await huellaDispositivo(prefs), primera);
  });
}
