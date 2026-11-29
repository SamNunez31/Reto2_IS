import 'dart:convert';

import 'json_utils.dart';

/// Sesión devuelta por /auth/login y /auth/register. No hay refresh: vence con el JWT.
class Sesion {
  final String token;
  final String email;
  final String nombres;
  final String apellidos;
  final String rol;

  const Sesion({
    required this.token,
    required this.email,
    required this.nombres,
    required this.apellidos,
    required this.rol,
  });

  factory Sesion.fromJson(Map<String, dynamic> json) {
    final user = toMapa(json['user']);
    return Sesion(
      token: firstString(json, const ['access_token']) ?? '',
      email: firstString(user, const ['email']) ?? '',
      nombres: firstString(user, const ['nombres']) ?? '',
      apellidos: firstString(user, const ['apellidos']) ?? '',
      rol: firstString(user, const ['rol']) ?? '',
    );
  }

  Map<String, dynamic> toJson() => {
        'access_token': token,
        'user': {'email': email, 'nombres': nombres, 'apellidos': apellidos, 'rol': rol},
      };

  /// Según el claim `exp` del JWT. Si no se puede leer, decide el servidor (401).
  bool vencida([DateTime? ahora]) {
    try {
      final partes = token.split('.');
      final claims = jsonDecode(utf8.decode(base64Url.decode(base64Url.normalize(partes[1]))));
      final exp = toInt(toMapa(claims)['exp']);
      if (exp == null) return false;
      return (ahora ?? DateTime.now()).millisecondsSinceEpoch >= exp * 1000;
    } catch (_) {
      return false;
    }
  }
}
