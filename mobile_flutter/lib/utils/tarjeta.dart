// Validación de tarjeta (pago SIMULADO), portada de frontend/src/app/shared/tarjeta.ts.
// Funciones puras: los datos de la tarjeta solo se usan en la pantalla para validar;
// nunca se envían al backend, ni se guardan, ni se escriben en logs o almacenamiento.
// Al backend solo viaja la referencia PAY-… de [referenciaPago].
import 'dart:math';

enum Marca { visa, mastercard, amex, otra }

const nombreMarca = {
  Marca.visa: 'Visa',
  Marca.mastercard: 'Mastercard',
  Marca.amex: 'American Express',
  Marca.otra: 'Tarjeta',
};

String soloDigitos(String v) => v.replaceAll(RegExp(r'\D'), '');

Marca marcaDe(String numero) {
  final n = soloDigitos(numero);
  if (n.startsWith('4')) return Marca.visa;
  if (RegExp(r'^3[47]').hasMatch(n)) return Marca.amex;
  if (RegExp(r'^5[1-5]').hasMatch(n)) return Marca.mastercard;
  if (n.length >= 6) {
    final seis = int.parse(n.substring(0, 6));
    if (seis >= 222100 && seis <= 272099) return Marca.mastercard;
  }
  return Marca.otra;
}

/// Longitudes válidas por marca.
const longitudes = {
  Marca.visa: [13, 16, 19],
  Marca.mastercard: [16],
  Marca.amex: [15],
  Marca.otra: [12, 13, 14, 15, 16, 17, 18, 19],
};

int maxDigitos(Marca m) => longitudes[m]!.reduce(max);

/// Algoritmo de Luhn (dígito verificador de la tarjeta).
bool luhn(String numero) {
  final n = soloDigitos(numero);
  if (n.isEmpty) return false;
  var suma = 0;
  for (var i = 0; i < n.length; i++) {
    var d = int.parse(n[n.length - 1 - i]);
    if (i.isOdd) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    suma += d;
  }
  return suma % 10 == 0;
}

/// "4242424242424242" -> "4242 4242 4242 4242"; Amex 4-6-5.
String formatearNumero(String numero) {
  final m = marcaDe(numero);
  final todos = soloDigitos(numero);
  final n = todos.substring(0, min(todos.length, maxDigitos(m)));
  if (m == Marca.amex) {
    return [
      for (final (desde, hasta) in [(0, 4), (4, 10), (10, 15)])
        if (n.length > desde) n.substring(desde, min(n.length, hasta)),
    ].join(' ');
  }
  return n.replaceAllMapped(RegExp(r'(\d{4})(?=\d)'), (g) => '${g[1]} ');
}

String? motivoNumero(String numero) {
  final n = soloDigitos(numero);
  if (n.isEmpty) return 'Ingresa el número de la tarjeta';
  final m = marcaDe(n);
  if (!longitudes[m]!.contains(n.length)) {
    return m == Marca.amex
        ? 'Una tarjeta American Express tiene 15 dígitos'
        : 'El número está incompleto (${n.length} dígitos)';
  }
  if (!luhn(n)) return 'El número de tarjeta no es válido; revísalo';
  return null;
}

/// "0427" o "04/27" -> "04/27" mientras se escribe.
String formatearCaducidad(String v) {
  final todos = soloDigitos(v);
  final d = todos.substring(0, min(todos.length, 4));
  return d.length > 2 ? '${d.substring(0, 2)}/${d.substring(2)}' : d;
}

/// La tarjeta vale hasta el último día del mes indicado.
String? motivoCaducidad(String v, [DateTime? hoy]) {
  final ahora = hoy ?? DateTime.now();
  final texto = v.trim();
  if (texto.isEmpty) return 'Ingresa la fecha de caducidad';
  final m = RegExp(r'^(\d{2})/(\d{2})$').firstMatch(texto);
  if (m == null) return 'Usa el formato MM/AA (ej.: 08/28)';
  final mes = int.parse(m[1]!);
  final anio = 2000 + int.parse(m[2]!);
  if (mes < 1 || mes > 12) return 'El mes debe estar entre 01 y 12';
  final finDeMes = DateTime(anio, mes + 1, 0, 23, 59, 59);
  if (finDeMes.isBefore(ahora)) return 'La tarjeta está vencida';
  if (anio > ahora.year + 20) return 'Revisa el año de caducidad';
  return null;
}

int largoCvv(Marca m) => m == Marca.amex ? 4 : 3;

String? motivoCvv(String cvv, Marca marca) {
  final d = soloDigitos(cvv);
  if (d.isEmpty) return 'Ingresa el código de seguridad';
  if (d.length != largoCvv(marca)) {
    return marca == Marca.amex
        ? 'El código tiene 4 dígitos (al frente de la tarjeta)'
        : 'El código tiene 3 dígitos (al reverso de la tarjeta)';
  }
  return null;
}

/// Titular: letras (con tildes, ñ), espacios, apóstrofe y guion.
final _titular = RegExp("^[A-Za-zÀ-ÖØ-öø-ÿ]+(?:[ '’-][A-Za-zÀ-ÖØ-öø-ÿ]+)*\$");

String? motivoTitular(String v) {
  final t = v.trim().replaceAll(RegExp(r'\s+'), ' ');
  if (t.isEmpty) return 'Ingresa el nombre como aparece en la tarjeta';
  if (RegExp(r'\d').hasMatch(t)) return 'El nombre no puede tener números';
  if (!_titular.hasMatch(t)) {
    return "El nombre solo puede tener letras, espacios, guion (-) y apóstrofe (')";
  }
  if (t.length < 3) return 'Escribe el nombre completo';
  if (t.length > 80) return 'El nombre puede tener máximo 80 caracteres';
  return null;
}

/// Tarjetas de prueba (modo demo). Cualquier otra con Luhn válido se aprueba.
enum ResultadoPrueba { aprobada, rechazada, fondos }

typedef TarjetaPrueba = ({String numero, ResultadoPrueba resultado, String texto});

const List<TarjetaPrueba> tarjetasPrueba = [
  (numero: '4242 4242 4242 4242', resultado: ResultadoPrueba.aprobada, texto: 'Pago aprobado'),
  (
    numero: '4000 0000 0000 0002',
    resultado: ResultadoPrueba.rechazada,
    texto: 'Pago rechazado por el banco',
  ),
  (numero: '4000 0000 0000 9995', resultado: ResultadoPrueba.fondos, texto: 'Fondos insuficientes'),
];

ResultadoPrueba resultadoSimulado(String numero) {
  final n = soloDigitos(numero);
  for (final t in tarjetasPrueba) {
    if (soloDigitos(t.numero) == n) return t.resultado;
  }
  return ResultadoPrueba.aprobada;
}

/// Mensaje cuando el backend no autoriza el pago (402 PAYMENT_NOT_AUTHORIZED).
String mensajeRechazo(ResultadoPrueba resultado) => resultado == ResultadoPrueba.fondos
    ? 'La tarjeta no tiene fondos suficientes. Prueba con otra tarjeta.'
    : 'Tu banco rechazó el pago. Prueba con otra tarjeta.';

/// Referencia de pago simulada con el formato que valida el backend (^PAY-[A-Z0-9]{6,}$).
/// Un rechazo usa el prefijo PAY-DECLINED, que el backend responde con 402 PAYMENT_NOT_AUTHORIZED.
String referenciaPago(ResultadoPrueba resultado) {
  const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  final azar = Random.secure();
  final sufijo = List.generate(8, (_) => letras[azar.nextInt(letras.length)]).join();
  return switch (resultado) {
    ResultadoPrueba.aprobada =>
      // Ese prefijo está reservado para simular un rechazo.
      'PAY-${sufijo.startsWith('DECLINED') ? 'A$sufijo' : sufijo}',
    ResultadoPrueba.rechazada => 'PAY-DECLINED$sufijo',
    ResultadoPrueba.fondos => 'PAY-DECLINEDNSF$sufijo',
  };
}
