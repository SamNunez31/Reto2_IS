import { aHal, jsonLdAlojamiento, jsonLdOrden } from './representaciones';

const ORDEN = {
  order_id: 'a0000000-0000-4000-8000-000000000001', locator: 'BK-4DDB587F', status: 'CONFIRMED',
  accommodation_details: { id: 1001, name: 'Hotel Cotopaxi', checkin: '2027-01-10', checkout: '2027-01-12', guests: 2, units: [{ name: 'Doble', quantity: 1 }], url: 'https://x.ec/alojamientos/1001' },
  total_price: 190.5, currency: 'USD', creation_date: '2026-11-01T15:00:00.000Z',
  _links: { self: 'https://x.ec/api/v1/orders/a0', modify: 'https://x.ec/api/v1/orders/a0/modify', cancel: 'https://x.ec/api/v1/orders/a0/cancel' },
};

const ALOJ = {
  id: 'HTL-1001', nombre: 'Hotel Cotopaxi', descripcion: 'Frente al volcán', destino: 'Latacunga', direccion: 'Av. Amazonas 1',
  coordenadasGps: { latitud: -0.93, longitud: -78.61 }, estrellas: 4, scoreCalificacion: 8.6, checkInPermitidoDesde: '14:00', checkOutHoraMaxima: '12:00',
  amenidades: ['WiFi', 'Parqueadero'], galeriaFotos: ['https://img/1.jpg'], actualizadoEn: '2026-11-01T10:00:00-05:00',
  _links: { self: { href: 'https://x.ec/api/v2/alojamientos/HTL-1001', method: 'GET' }, habitaciones: { href: 'https://x.ec/api/v2/alojamientos/HTL-1001/habitaciones', method: 'GET' } },
};

describe('aHal', () => {
  it('convierte los enlaces planos de v1 en objetos {href} y conserva el resto del recurso', () => {
    const r = aHal(ORDEN);
    expect(r._links).toEqual({
      self: { href: 'https://x.ec/api/v1/orders/a0' },
      modify: { href: 'https://x.ec/api/v1/orders/a0/modify' },
      cancel: { href: 'https://x.ec/api/v1/orders/a0/cancel' },
    });
    expect(r).toMatchObject({ order_id: ORDEN.order_id, total_price: 190.5, currency: 'USD' });
  });

  it('respeta los enlaces que ya son objetos (v2) y no muta el original', () => {
    const r = aHal(ALOJ);
    expect(r._links).toEqual(ALOJ._links);
    expect(ORDEN._links.self).toBe('https://x.ec/api/v1/orders/a0');
  });

  it('un recurso sin enlaces queda sin _links', () => {
    expect(aHal({ a: 1 })).toEqual({ a: 1 });
  });
});

describe('jsonLdOrden (schema.org LodgingReservation)', () => {
  const ld = jsonLdOrden(ORDEN);
  it('declara contexto y tipo', () => {
    expect(ld).toMatchObject({ '@context': 'https://schema.org', '@type': 'LodgingReservation', '@id': ORDEN._links.self });
  });
  it('traduce estado, importe, fechas y alojamiento al vocabulario de schema.org', () => {
    expect(ld).toMatchObject({
      reservationId: ORDEN.order_id, reservationNumber: 'BK-4DDB587F', reservationStatus: 'https://schema.org/Confirmed',
      bookingTime: ORDEN.creation_date, checkinTime: '2027-01-10', checkoutTime: '2027-01-12', numAdults: 2,
      totalPrice: 190.5, priceCurrency: 'USD',
      reservationFor: { '@type': 'LodgingBusiness', name: 'Hotel Cotopaxi', url: 'https://x.ec/alojamientos/1001' },
      lodgingUnitDescription: 'Doble x1',
    });
  });
  it('cada estado del dominio tiene su equivalente', () => {
    const e = (status: string) => (jsonLdOrden({ ...ORDEN, status }) as { reservationStatus: string }).reservationStatus;
    expect([e('CONFIRMED'), e('CANCELLED'), e('PENDING')]).toEqual(['https://schema.org/Confirmed', 'https://schema.org/Cancelled', 'https://schema.org/Pending']);
  });
  it('no incluye datos personales del huésped', () => {
    expect(JSON.stringify(ld)).not.toMatch(/email|huesped|owner|identificacion/i);
  });
});

describe('jsonLdAlojamiento (schema.org LodgingBusiness)', () => {
  const ld = jsonLdAlojamiento(ALOJ) as Record<string, unknown>;
  it('mapea ficha, dirección, coordenadas y estrellas', () => {
    expect(ld).toMatchObject({
      '@context': 'https://schema.org', '@type': 'LodgingBusiness', '@id': 'https://x.ec/api/v2/alojamientos/HTL-1001', identifier: 'HTL-1001',
      name: 'Hotel Cotopaxi', description: 'Frente al volcán', checkinTime: '14:00', checkoutTime: '12:00', image: ['https://img/1.jpg'],
      address: { '@type': 'PostalAddress', streetAddress: 'Av. Amazonas 1', addressLocality: 'Latacunga', addressCountry: 'EC' },
      geo: { '@type': 'GeoCoordinates', latitude: -0.93, longitude: -78.61 },
      starRating: { '@type': 'Rating', ratingValue: 4 },
      aggregateRating: { '@type': 'AggregateRating', ratingValue: 8.6, bestRating: 10, worstRating: 1 },
      dateModified: '2026-11-01T10:00:00-05:00',
    });
  });
  it('las amenidades son LocationFeatureSpecification', () => {
    expect(ld.amenityFeature).toEqual([
      { '@type': 'LocationFeatureSpecification', name: 'WiFi', value: true },
      { '@type': 'LocationFeatureSpecification', name: 'Parqueadero', value: true },
    ]);
  });
  it('sin calificación no inventa aggregateRating', () => {
    expect(jsonLdAlojamiento({ ...ALOJ, scoreCalificacion: undefined })).not.toHaveProperty('aggregateRating');
  });
});
