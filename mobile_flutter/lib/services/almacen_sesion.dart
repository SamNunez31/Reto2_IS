import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Dónde se guarda la sesión (JWT + datos del usuario) serializada como texto.
abstract class AlmacenSesion {
  Future<String?> leer();
  Future<void> guardar(String valor);
  Future<void> borrar();
}

/// Almacenamiento seguro del sistema (Keystore en Android, Keychain en iOS).
class AlmacenSesionSeguro implements AlmacenSesion {
  AlmacenSesionSeguro([FlutterSecureStorage? almacen])
      : _almacen = almacen ?? const FlutterSecureStorage();

  static const _clave = 'sesion';

  final FlutterSecureStorage _almacen;

  @override
  Future<String?> leer() => _almacen.read(key: _clave);

  @override
  Future<void> guardar(String valor) => _almacen.write(key: _clave, value: valor);

  @override
  Future<void> borrar() => _almacen.delete(key: _clave);
}

/// Para pruebas: no toca el sistema.
class AlmacenSesionMemoria implements AlmacenSesion {
  AlmacenSesionMemoria([this._valor]);

  String? _valor;

  @override
  Future<String?> leer() async => _valor;

  @override
  Future<void> guardar(String valor) async => _valor = valor;

  @override
  Future<void> borrar() async => _valor = null;
}
