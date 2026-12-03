import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_flutter/services/almacen_sesion.dart';

void main() {
  group('AlmacenSesionMemoria', () {
    test('leer devuelve null si no hay nada guardado', () async {
      expect(await AlmacenSesionMemoria().leer(), isNull);
    });

    test('guardar y leer devuelven el mismo texto', () async {
      final almacen = AlmacenSesionMemoria();
      await almacen.guardar('{"a":1}');
      expect(await almacen.leer(), '{"a":1}');
    });

    test('borrar deja el almacén vacío', () async {
      final almacen = AlmacenSesionMemoria();
      await almacen.guardar('x');
      await almacen.borrar();
      expect(await almacen.leer(), isNull);
    });
  });
}
