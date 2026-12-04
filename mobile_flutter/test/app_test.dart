import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mobile_flutter/main.dart';
import 'package:mobile_flutter/providers/app_state_provider.dart';
import 'package:mobile_flutter/services/almacen_sesion.dart';
import 'package:mobile_flutter/services/api_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

http.Response json(Object cuerpo, [int estado = 200]) =>
    http.Response.bytes(utf8.encode(jsonEncode(cuerpo)), estado);

http.Response catalogo(List<String> nombres, {String? siguiente}) => json({
      'data': [for (final n in nombres) {'id': n, 'name': n}],
      'next_page': siguiente,
    });

Future<AppStateProvider> montar(
  WidgetTester tester,
  Future<http.Response> Function(http.Request) responder,
) async {
  SharedPreferences.setMockInitialValues({});
  final estado = AppStateProvider(
    api: ApiService(huella: 'h', cliente: MockClient(responder)),
    prefs: await SharedPreferences.getInstance(),
    almacen: AlmacenSesionMemoria(),
  );
  await tester.pumpWidget(PosadaApp(estado: estado));
  return estado;
}

/// Desmonta la app para que se cancele el Timer del sondeo.
Future<void> desmontar(WidgetTester tester) => tester.pumpWidget(const SizedBox());

void main() {
  testWidgets('cargando y luego datos', (tester) async {
    final respuesta = Completer<http.Response>();
    await montar(tester, (_) => respuesta.future);
    await tester.pump();
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    respuesta.complete(catalogo(['Hostal Uno']));
    await tester.pumpAndSettle();
    expect(find.text('Hostal Uno'), findsOneWidget);
    expect(find.text('Precio no disponible'), findsOneWidget);
    await desmontar(tester);
  });

  testWidgets('vacío con Reintentar', (tester) async {
    await montar(tester, (_) async => catalogo([]));
    await tester.pumpAndSettle();
    expect(find.text('No hay servicios disponibles'), findsOneWidget);
    expect(find.text('Reintentar'), findsOneWidget);
    await desmontar(tester);
  });

  testWidgets('error con detail y Reintentar que recupera', (tester) async {
    var falla = true;
    await montar(tester, (_) async {
      if (falla) return json({'detail': 'Base de datos caída'}, 503);
      return catalogo(['Cabaña']);
    });
    await tester.pumpAndSettle();
    expect(find.text('Base de datos caída'), findsOneWidget);
    falla = false;
    await tester.tap(find.text('Reintentar'));
    await tester.pumpAndSettle();
    expect(find.text('Cabaña'), findsOneWidget);
    await desmontar(tester);
  });

  testWidgets('el sondeo trae lo nuevo y no borra los datos si falla', (tester) async {
    var llamada = 0;
    await montar(tester, (_) async {
      llamada++;
      if (llamada == 1) return catalogo(['Uno']);
      if (llamada == 2) return catalogo(['Uno', 'Dos']);
      return json({'detail': 'fallo'}, 500);
    });
    await tester.pumpAndSettle();
    await tester.pump(const Duration(seconds: 12));
    await tester.pumpAndSettle();
    expect(find.text('Dos'), findsOneWidget);
    await tester.pump(const Duration(seconds: 12));
    await tester.pumpAndSettle();
    expect(llamada, 3);
    expect(find.text('Dos'), findsOneWidget);
    expect(find.text('fallo'), findsNothing);
    await desmontar(tester);
  });

  testWidgets('Cargar más sigue el cursor next_page', (tester) async {
    await montar(tester, (r) async {
      final pagina = (jsonDecode(r.body) as Map)['page'];
      return pagina == null ? catalogo(['Uno'], siguiente: 'p2') : catalogo(['Dos']);
    });
    await tester.pumpAndSettle();
    await tester.tap(find.text('Cargar más'));
    await tester.pumpAndSettle();
    expect(find.text('Uno'), findsOneWidget);
    expect(find.text('Dos'), findsOneWidget);
    expect(find.text('Cargar más'), findsNothing);
    await desmontar(tester);
  });

  http.Response sesion(String rol) => json({
        'data': {
          'access_token': 't',
          'user': {'email': 'a@b.ec', 'nombres': 'Ana', 'rol': rol},
        },
      });

  testWidgets('ingresar guarda la sesión y permite cerrarla', (tester) async {
    final estado = await montar(tester, (r) async {
      return r.url.path.endsWith('/auth/login') ? sesion('USUARIO') : catalogo(['Uno']);
    });
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Ingresar'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('correo')), 'a@b.ec');
    await tester.enterText(find.byKey(const Key('clave')), 'Clave123');
    await tester.tap(find.byKey(const Key('enviar')));
    await tester.pumpAndSettle();
    expect(estado.sesion?.email, 'a@b.ec');
    expect(find.text('Uno'), findsOneWidget);

    // Cerrar sesión pide confirmación; Cancelar deja la sesión como estaba.
    await tester.tap(find.byTooltip('Mi cuenta'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Cerrar sesión'));
    await tester.pumpAndSettle();
    expect(find.text('¿Cerrar sesión?'), findsOneWidget);
    expect(estado.sesion, isNotNull);
    await tester.tap(find.widgetWithText(TextButton, 'Cancelar'));
    await tester.pumpAndSettle();
    expect(find.text('¿Cerrar sesión?'), findsNothing);
    expect(estado.sesion?.email, 'a@b.ec');

    // Confirmar la cierra.
    await tester.tap(find.byTooltip('Mi cuenta'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Cerrar sesión'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Cerrar sesión'));
    await tester.pumpAndSettle();
    expect(find.text('¿Cerrar sesión?'), findsNothing);
    expect(estado.sesion, isNull);
    await desmontar(tester);
  });

  testWidgets('una cuenta ADMIN no entra en la app', (tester) async {
    final estado = await montar(tester, (r) async {
      return r.url.path.endsWith('/auth/login') ? sesion('ADMIN') : catalogo(['Uno']);
    });
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Ingresar'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('correo')), 'a@b.ec');
    await tester.enterText(find.byKey(const Key('clave')), 'Clave123');
    await tester.tap(find.byKey(const Key('enviar')));
    await tester.pumpAndSettle();
    expect(estado.sesion, isNull);
    expect(find.textContaining('solo para huéspedes'), findsOneWidget);
    await desmontar(tester);
  });

  testWidgets('el registro valida antes de llamar a la API', (tester) async {
    var registros = 0;
    await montar(tester, (r) async {
      if (r.url.path.endsWith('/auth/register')) registros++;
      return catalogo(['Uno']);
    });
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Ingresar'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Crear una cuenta'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.byKey(const Key('enviar')));
    await tester.tap(find.byKey(const Key('enviar')));
    await tester.pumpAndSettle();
    expect(registros, 0);
    expect(find.text('Escribe un correo válido'), findsOneWidget);
    await desmontar(tester);
  });

  testWidgets('el registro avisa mientras se escribe, con las reglas del backend', (tester) async {
    await montar(tester, (r) async => catalogo(['Uno']));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Ingresar'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Crear una cuenta'));
    await tester.pumpAndSettle();

    Finder campo(String etiqueta) => find.widgetWithText(TextFormField, etiqueta);
    const mensajeTelefono =
        'Ingresa un teléfono de Ecuador: celular 09XXXXXXXX o fijo 02XXXXXXX (también con +593)';

    await tester.enterText(campo('Nombres'), 'Juan2');
    await tester.ensureVisible(campo('Teléfono (opcional)'));
    await tester.enterText(campo('Teléfono (opcional)'), '12345');
    await tester.pump();
    expect(find.text('No puede tener números'), findsOneWidget);
    expect(find.text(mensajeTelefono), findsOneWidget);
    // Lo que no se ha tocado todavía no muestra error.
    expect(find.text('Escribe un correo válido'), findsNothing);

    await tester.enterText(campo('Nombres'), 'Juan');
    await tester.enterText(campo('Teléfono (opcional)'), '099 123 4567');
    await tester.pump();
    expect(find.text('No puede tener números'), findsNothing);
    expect(find.text(mensajeTelefono), findsNothing);

    // Borrar el teléfono no es error: es opcional.
    await tester.enterText(campo('Teléfono (opcional)'), '');
    await tester.pump();
    expect(find.text(mensajeTelefono), findsNothing);
    await desmontar(tester);
  });
}
