import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_flutter/utils/validadores.dart';

/// Reglas del backend: RegisterDto (auth.dto.ts), TELEFONO_EC (validadores-ec.ts)
/// y DatosClienteDto (ordenes.dto.ts).
void main() {
  group('nombres y apellidos del registro (NOMBRE_PERSONA, 2 a 80)', () {
    test('acepta letras con tildes, ñ y ü separadas por espacio, guion o apóstrofe', () {
      expect(validarNombrePersona('Ana'), isNull);
      expect(validarNombrePersona('María José'), isNull);
      expect(validarNombrePersona("D'Alessandro-Peña"), isNull);
      expect(validarNombrePersona('Güemes Núñez'), isNull);
      expect(validarNombrePersona('O’Brien'), isNull);
      expect(validarNombrePersona('  Ana  '), isNull); // el backend recorta
    });

    test('rechaza vacío, números, símbolos, separadores dobles y largo fuera de rango', () {
      expect(validarNombrePersona(''), 'Campo obligatorio');
      expect(validarNombrePersona('   '), 'Campo obligatorio');
      expect(validarNombrePersona('Juan2'), contains('números'));
      expect(validarNombrePersona('Juan_'), contains('solo letras'));
      expect(validarNombrePersona('Ana  Paula'), contains('solo letras'));
      expect(validarNombrePersona('Ana-'), contains('solo letras'));
      expect(validarNombrePersona('A'), 'Mínimo 2 letras');
      expect(validarNombrePersona('A' * 81), 'Máximo 80 caracteres');
      expect(validarNombrePersona('A' * 80), isNull);
    });
  });

  group('teléfono opcional (TELEFONO_EC)', () {
    test('quita espacios y guiones', () {
      expect(normalizarTelefono(' 099-123 4567 '), '0991234567');
      expect(normalizarTelefono('+593 99 123 4567'), '+593991234567');
    });

    test('vacío no es error', () {
      expect(validarTelefono(''), isNull);
      expect(validarTelefono('  '), isNull);
    });

    test('acepta celular y fijo de Ecuador, también con +593', () {
      expect(validarTelefono('0991234567'), isNull);
      expect(validarTelefono('099 123 4567'), isNull);
      expect(validarTelefono('022345678'), isNull);
      expect(validarTelefono('02-234-5678'), isNull);
      expect(validarTelefono('+593991234567'), isNull);
      expect(validarTelefono('+59322345678'), isNull);
    });

    test('rechaza otros formatos con el mensaje del backend', () {
      const mensaje =
          'Ingresa un teléfono de Ecuador: celular 09XXXXXXXX o fijo 02XXXXXXX (también con +593)';
      expect(validarTelefono('12345'), mensaje);
      expect(validarTelefono('099123456'), mensaje); // le falta un dígito
      expect(validarTelefono('0812345678'), mensaje);
      expect(validarTelefono('+5939912345'), mensaje);
      expect(validarTelefono('09912345ab'), mensaje);
    });
  });

  group('correo (IsEmail, máximo 160)', () {
    test('acepta un correo y rechaza lo demás', () {
      expect(validarCorreo('ana@ejemplo.ec'), isNull);
      expect(validarCorreo('  ana@ejemplo.ec '), isNull);
      expect(validarCorreo(''), 'Escribe un correo válido');
      expect(validarCorreo('ana@'), 'Escribe un correo válido');
      expect(validarCorreo('ana ejemplo.ec'), 'Escribe un correo válido');
      expect(validarCorreo('${'a' * 150}@ejemplo.ec'), 'Máximo 160 caracteres');
    });
  });

  group('datos del huésped al confirmar (DatosClienteDto)', () {
    test('nombres y apellidos: obligatorios en la app y máximo 80, sin más reglas', () {
      expect(validarNombreHuesped('Ana'), isNull);
      expect(validarNombreHuesped('Ana 2'), isNull); // el backend no exige solo letras aquí
      expect(validarNombreHuesped(''), 'Campo obligatorio');
      expect(validarNombreHuesped('A' * 81), 'Máximo 80 caracteres');
    });
  });
}
