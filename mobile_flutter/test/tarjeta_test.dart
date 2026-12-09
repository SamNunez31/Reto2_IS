import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_flutter/utils/tarjeta.dart';

/// Casos portados de frontend/src/app/shared/validadores.spec.ts y de las
/// reglas de frontend/src/app/shared/tarjeta.ts.
void main() {
  group('marca', () {
    test('reconoce Visa, Mastercard (51-55 y 2221-2720), Amex y otras', () {
      expect(marcaDe('4242 4242'), Marca.visa);
      expect(marcaDe('5555 5555'), Marca.mastercard);
      expect(marcaDe('2221 0000'), Marca.mastercard);
      expect(marcaDe('2720 9900'), Marca.mastercard);
      expect(marcaDe('3782 822463'), Marca.amex);
      expect(marcaDe('3400'), Marca.amex);
      expect(marcaDe('6011 0000'), Marca.otra);
      expect(marcaDe(''), Marca.otra);
      expect(nombreMarca[Marca.amex], 'American Express');
    });
  });

  group('Luhn', () {
    test('acepta números válidos y rechaza los demás', () {
      expect(luhn('4242 4242 4242 4242'), isTrue);
      expect(luhn('378282246310005'), isTrue);
      expect(luhn('4242 4242 4242 4241'), isFalse);
      expect(luhn(''), isFalse);
    });
  });

  group('número', () {
    test('formatea en grupos, solo dígitos y máximo 19', () {
      expect(formatearNumero('4242abc4242-4242 4242'), '4242 4242 4242 4242');
      expect(formatearNumero('4' * 25).replaceAll(' ', '').length, 19);
      expect(formatearNumero('378282246310005'), '3782 822463 10005'); // Amex 4-6-5
      expect(formatearNumero('42424'), '4242 4');
    });

    test('valida largo y dígito verificador (Luhn)', () {
      expect(motivoNumero('4242 4242 4242 4242'), isNull);
      expect(motivoNumero(''), contains('Ingresa'));
      expect(motivoNumero('4242 4242'), contains('incompleto'));
      expect(motivoNumero('4242 4242'), contains('(8 dígitos)'));
      expect(motivoNumero('4242 4242 4242 4241'), contains('no es válido'));
      expect(motivoNumero('3782 8224 6310'), contains('15 dígitos'));
    });
  });

  group('caducidad', () {
    final hoy = DateTime(2026, 12, 3);

    test('da formato MM/AA mientras se escribe', () {
      expect(formatearCaducidad('0427'), '04/27');
      expect(formatearCaducidad('04/27'), '04/27');
      expect(formatearCaducidad('0'), '0');
      expect(formatearCaducidad('123456'), '12/34');
    });

    test('vale hasta el último día del mes', () {
      expect(motivoCaducidad('12/26', hoy), isNull);
      expect(motivoCaducidad('08/28', hoy), isNull);
      expect(motivoCaducidad('11/26', hoy), 'La tarjeta está vencida');
      expect(motivoCaducidad('', hoy), contains('Ingresa'));
      expect(motivoCaducidad('1226', hoy), contains('MM/AA'));
      expect(motivoCaducidad('13/27', hoy), contains('entre 01 y 12'));
      expect(motivoCaducidad('00/27', hoy), contains('entre 01 y 12'));
      expect(motivoCaducidad('01/99', hoy), contains('año'));
    });
  });

  group('CVV', () {
    test('3 dígitos (4 en American Express)', () {
      expect(motivoCvv('123', Marca.visa), isNull);
      expect(motivoCvv('1234', Marca.amex), isNull);
      expect(motivoCvv('12', Marca.visa), contains('3 dígitos'));
      expect(motivoCvv('123', Marca.amex), contains('4 dígitos'));
      expect(motivoCvv('', Marca.visa), contains('Ingresa'));
      expect(largoCvv(Marca.amex), 4);
      expect(largoCvv(Marca.mastercard), 3);
    });
  });

  group('titular', () {
    test('letras con tildes y ñ, espacios, guion y apóstrofe', () {
      expect(motivoTitular('MARIA PEREZ'), isNull);
      expect(motivoTitular("José O'Brien-Núñez"), isNull);
      expect(motivoTitular('Maria 3'), contains('números'));
      expect(motivoTitular(r'Maria $'), contains('solo puede tener letras'));
      expect(motivoTitular(''), contains('Ingresa'));
      expect(motivoTitular('Al'), contains('nombre completo'));
      expect(motivoTitular('A' * 81), contains('80'));
    });
  });

  group('pago simulado', () {
    test('las tarjetas de prueba deciden el resultado; cualquier otra se aprueba', () {
      expect(tarjetasPrueba, hasLength(3));
      expect(resultadoSimulado('4242 4242 4242 4242'), ResultadoPrueba.aprobada);
      expect(resultadoSimulado('4000000000000002'), ResultadoPrueba.rechazada);
      expect(resultadoSimulado('4000 0000 0000 9995'), ResultadoPrueba.fondos);
      expect(resultadoSimulado('5555 5555 5555 4444'), ResultadoPrueba.aprobada);
      expect(mensajeRechazo(ResultadoPrueba.fondos), contains('fondos'));
      expect(mensajeRechazo(ResultadoPrueba.rechazada), contains('rechazó'));
    });

    test('referencia con el formato del backend y prefijo de rechazo', () {
      final valido = RegExp(r'^PAY-[A-Z0-9]{6,}$');
      final aprobada = referenciaPago(ResultadoPrueba.aprobada);
      expect(aprobada, matches(valido));
      expect(aprobada.startsWith('PAY-DECLINED'), isFalse);
      expect(referenciaPago(ResultadoPrueba.rechazada), startsWith('PAY-DECLINED'));
      expect(referenciaPago(ResultadoPrueba.rechazada), matches(valido));
      expect(referenciaPago(ResultadoPrueba.fondos), startsWith('PAY-DECLINEDNSF'));
      expect(referenciaPago(ResultadoPrueba.aprobada), isNot(aprobada));
    });
  });
}
