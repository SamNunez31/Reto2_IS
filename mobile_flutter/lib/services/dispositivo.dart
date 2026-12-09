import 'package:shared_preferences/shared_preferences.dart';
import 'package:uuid/uuid.dart';

const _clave = 'huella_dispositivo';

/// Valor de X-Device-Fingerprint: se genera una vez y se conserva.
Future<String> huellaDispositivo(SharedPreferences prefs) async {
  final guardada = prefs.getString(_clave);
  if (guardada != null && guardada.isNotEmpty) return guardada;
  final nueva = const Uuid().v4();
  await prefs.setString(_clave, nueva);
  return nueva;
}
