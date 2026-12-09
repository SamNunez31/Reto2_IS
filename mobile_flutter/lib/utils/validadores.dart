// Validaciones de formularios con las mismas reglas del backend, para avisar
// mientras se escribe. Fuentes:
// - RegisterDto (backend/src/modules/auth/dto/auth.dto.ts)
// - NOMBRE_PERSONA (en auth.dto.ts) y TELEFONO_EC (backend/src/common/validation/validadores-ec.ts)
// - DatosClienteDto (backend/src/modules/alojamientos/dto/ordenes.dto.ts)
// No se agregan reglas que el backend no tenga.

/// Letras (con tildes, ñ, ü), separadas por un espacio, apóstrofe o guion.
final _nombrePersona = RegExp("^[A-Za-zÀ-ÖØ-öø-ÿ]+(?:[ '’-][A-Za-zÀ-ÖØ-öø-ÿ]+)*\$");

/// Celular 09XXXXXXXX, fijo 0[2-7]XXXXXXX, o los mismos con +593.
final _telefonoEc = RegExp(r'^(09\d{8}|0[2-7]\d{7}|\+5939\d{8}|\+593[2-7]\d{7})$');

const mensajeTelefono =
    'Ingresa un teléfono de Ecuador: celular 09XXXXXXXX o fijo 02XXXXXXX (también con +593)';

/// Nombres o apellidos del registro: 2 a 80 caracteres, sin números.
String? validarNombrePersona(String? v) {
  final t = (v ?? '').trim();
  if (t.isEmpty) return 'Campo obligatorio';
  if (RegExp(r'\d').hasMatch(t)) return 'No puede tener números';
  if (!_nombrePersona.hasMatch(t)) {
    return "Usa solo letras, espacios, guion (-) y apóstrofe (')";
  }
  if (t.length < 2) return 'Mínimo 2 letras';
  if (t.length > 80) return 'Máximo 80 caracteres';
  return null;
}

/// Quita espacios y guiones, como NormalizarTelefono del backend.
String normalizarTelefono(String v) => v.replaceAll(RegExp(r'[\s-]'), '');

/// Teléfono opcional: vacío no es error.
String? validarTelefono(String? v) {
  final t = normalizarTelefono(v ?? '');
  if (t.isEmpty) return null;
  return _telefonoEc.hasMatch(t) ? null : mensajeTelefono;
}

/// Correo (IsEmail, máximo 160).
String? validarCorreo(String? v) {
  final t = (v ?? '').trim();
  if (!RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(t)) return 'Escribe un correo válido';
  if (t.length > 160) return 'Máximo 160 caracteres';
  return null;
}

/// Nombres o apellidos del huésped al confirmar. DatosClienteDto solo pide
/// máximo 80; la app ya los exigía, así que se mantiene "Campo obligatorio".
String? validarNombreHuesped(String? v) {
  final t = (v ?? '').trim();
  if (t.isEmpty) return 'Campo obligatorio';
  if (t.length > 80) return 'Máximo 80 caracteres';
  return null;
}
