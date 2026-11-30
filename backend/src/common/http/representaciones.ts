/**
 * Representaciones alternativas de un recurso (negociación de contenido).
 * Son proyecciones puras del JSON canónico: no consultan la BD y no exponen
 * datos personales del huésped.
 */
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const ESTADO_SCHEMA: Record<string, string> = {
  CONFIRMED: 'https://schema.org/Confirmed',
  CANCELLED: 'https://schema.org/Cancelled',
  PENDING: 'https://schema.org/Pending',
};

function hrefDe(enlace: unknown): string | undefined {
  if (typeof enlace === 'string') return enlace;
  if (enlace && typeof enlace === 'object') return (enlace as { href?: string }).href;
  return undefined;
}

/** HAL: cada enlace pasa a ser un objeto `{ href }`; los que ya son objetos se conservan. */
export function aHal(recurso: Json): Json {
  const { _links, ...resto } = recurso;
  if (!_links) return { ...resto };
  const enlaces: Record<string, unknown> = {};
  for (const [rel, valor] of Object.entries(_links as Json)) {
    enlaces[rel] = typeof valor === 'string' ? { href: valor } : valor;
  }
  return { ...resto, _links: enlaces };
}

/** schema.org LodgingReservation a partir de OrderDetail (v1). */
export function jsonLdOrden(o: Json): Json {
  const d = o.accommodation_details ?? {};
  const unidades = (d.units ?? []) as Array<{ name: string; quantity: number }>;
  return {
    '@context': 'https://schema.org',
    '@type': 'LodgingReservation',
    '@id': hrefDe(o._links?.self),
    reservationId: o.order_id,
    reservationNumber: o.locator,
    reservationStatus: ESTADO_SCHEMA[o.status] ?? 'https://schema.org/Pending',
    bookingTime: o.creation_date,
    checkinTime: d.checkin,
    checkoutTime: d.checkout,
    numAdults: d.guests,
    totalPrice: o.total_price,
    priceCurrency: o.currency,
    lodgingUnitDescription: unidades.map((u) => `${u.name} x${u.quantity}`).join(', '),
    reservationFor: { '@type': 'LodgingBusiness', name: d.name, url: d.url },
  };
}

/** schema.org LodgingBusiness a partir del detalle de alojamiento (v2). */
export function jsonLdAlojamiento(a: Json): Json {
  const ld: Json = {
    '@context': 'https://schema.org',
    '@type': 'LodgingBusiness',
    '@id': hrefDe(a._links?.self),
    identifier: a.id,
    name: a.nombre,
    description: a.descripcion,
    checkinTime: a.checkInPermitidoDesde,
    checkoutTime: a.checkOutHoraMaxima,
    image: a.galeriaFotos ?? [],
    address: {
      '@type': 'PostalAddress',
      streetAddress: a.direccion,
      addressLocality: a.destino,
      addressCountry: 'EC',
    },
    geo: {
      '@type': 'GeoCoordinates',
      latitude: a.coordenadasGps?.latitud,
      longitude: a.coordenadasGps?.longitud,
    },
    starRating: { '@type': 'Rating', ratingValue: a.estrellas },
    amenityFeature: ((a.amenidades ?? []) as string[]).map((n) => ({
      '@type': 'LocationFeatureSpecification',
      name: n,
      value: true,
    })),
    dateModified: a.actualizadoEn,
  };
  if (a.scoreCalificacion !== undefined && a.scoreCalificacion !== null) {
    ld.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: a.scoreCalificacion,
      bestRating: 10,
      worstRating: 1,
    };
  }
  return ld;
}
