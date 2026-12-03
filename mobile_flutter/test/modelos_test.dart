import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_flutter/models/json_utils.dart';
import 'package:mobile_flutter/models/reserva_item.dart';
import 'package:mobile_flutter/models/servicio_item.dart';
import 'package:mobile_flutter/models/sesion.dart';

void main() {
  test('toDouble interpreta texto y objetos, sin inventar valores', () {
    expect(toDouble('\$1,250.50'), 1250.50);
    expect(toDouble({'total': '45.00'}), 45);
    expect(toDouble(null), isNull);
    expect(toDouble('sin precio'), isNull);
  });

  test('extraerLista acepta lista o {data:[...]} y descarta lo que no es objeto', () {
    expect(extraerLista([{'id': 1}, 'x']), hasLength(1));
    expect(extraerLista({'data': [{'id': 1}]}), hasLength(1));
    expect(extraerLista({'data': 'nada'}), isEmpty);
  });

  test('alojamiento de /details', () {
    final s = ServicioItem.fromJson({
      'id': 7,
      'name': 'Hostal Uno',
      'type': 'Hostal',
      'city': {'id': 1, 'name': 'Quito', 'province': 'Pichincha'},
      'stars': 3,
      'rating': {'score': 4.5, 'reviews': 2},
      'price_from': 25.5,
      'cover_photo': 'https://x/y.jpg',
    });
    expect(s.id, '7');
    expect(s.nombre, 'Hostal Uno');
    expect(s.tipo, 'Hostal');
    expect(s.precio, 25.5);
    expect(s.ciudad, 'Quito');
    expect(s.estrellas, 3);
    expect(s.calificacion, 4.5);
    expect(s.imagenUrl, 'https://x/y.jpg');
  });

  test('campos ausentes quedan en null, no se rellenan', () {
    final s = ServicioItem.fromJson(
        {'id': 'a', 'price_from': null, 'cover_photo': null, 'city': 'x', 'rating': null});
    expect(s.precio, isNull);
    expect(s.imagenUrl, isNull);
    expect(s.ciudad, isNull);
    expect(s.calificacion, isNull);
  });

  test('reserva de /me/orders: locator y cancelable según _links', () {
    final r = ReservaItem.fromJson({
      'order_id': 'o1',
      'locator': 'BK-AAAA1111',
      'status': 'CONFIRMED',
      'estado_interno': 'CONFIRMADA',
      'accommodation_details': {
        'name': 'Hostal Uno',
        'checkin': '2027-01-10',
        'checkout': '2027-01-12',
        'guests': 2,
      },
      'total_price': 60,
      '_links': {'self': 's', 'cancel': 'c'},
    });
    expect(r.codigo, 'BK-AAAA1111');
    expect(r.estado, 'CONFIRMADA');
    expect(r.nombre, 'Hostal Uno');
    expect(r.entrada, DateTime(2027, 1, 10));
    expect(r.total, 60);
    expect(r.puedeCancelar, isTrue);
    final otra = ReservaItem.fromJson({'order_id': 'o2', '_links': {'self': 's'}});
    expect(otra.puedeCancelar, isFalse);
  });

  test('sesión: vence según el claim exp del JWT', () {
    // El segundo segmento es {"exp":1000}
    final s = Sesion.fromJson({
      'access_token': 'a.eyJleHAiOjEwMDB9.c',
      'user': {'email': 'a@b.ec', 'nombres': 'Ana', 'rol': 'USUARIO'},
    });
    expect(s.email, 'a@b.ec');
    expect(s.vencida(DateTime.fromMillisecondsSinceEpoch(999000)), isFalse);
    expect(s.vencida(DateTime.fromMillisecondsSinceEpoch(1001000)), isTrue);
    expect(Sesion.fromJson(s.toJson()).token, s.token);
  });
}
