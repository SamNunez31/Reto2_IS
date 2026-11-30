# Mapeo de interoperabilidad

Cómo se traduce el modelo canónico de Posada EC a cada vocabulario externo. Los mapeos viven en código puro y con pruebas: `common/http/representaciones.ts` (schema.org, HAL) y `modules/integracion/booking-adapter.ts` (Booking).

## 1. Orden (v1) → schema.org `LodgingReservation` (`Accept: application/ld+json`)

| Campo canónico (`OrderDetail`) | schema.org | Nota |
|---|---|---|
| `_links.self` | `@id` | |
| `locator` | `reservationId` | código visible `BK-…`; schema.org no define `reservationNumber` |
| `order_id` | `identifier` | UUID interno (propiedad de `Thing`) |
| `status` `CONFIRMED` / `CANCELLED` / `PENDING` | `reservationStatus` `Confirmed` / `Cancelled` / `Pending` (URL de schema.org) | otro estado → `Pending` |
| `creation_date` | `bookingTime` | |
| `accommodation_details.checkin` / `checkout` | `checkinTime` / `checkoutTime` | fecha, no hora |
| `accommodation_details.guests` | `numAdults` | el modelo no separa niños |
| `total_price`, `currency` | `totalPrice`, `priceCurrency` | |
| `accommodation_details.units[]` | `lodgingUnitDescription` | `"Doble x1, …"` |
| `accommodation_details.name`, `url` | `reservationFor` (`LodgingBusiness`) | |
| datos del huésped | — | no se exponen |

## 2. Alojamiento (v2) → schema.org `LodgingBusiness`

| Campo canónico | schema.org | Nota |
|---|---|---|
| `_links.self.href` | `@id` | |
| `id` | `identifier` | |
| `nombre`, `descripcion` | `name`, `description` | |
| `direccion`, `destino` | `address.streetAddress`, `address.addressLocality` | `addressCountry` fijo `EC` |
| `coordenadasGps.latitud/longitud` | `geo.latitude/longitude` | |
| `estrellas` | `starRating.ratingValue` | |
| `scoreCalificacion` | `aggregateRating.ratingValue` (escala 1–10) | solo si existe; no se inventa |
| `checkInPermitidoDesde`, `checkOutHoraMaxima` | `checkinTime`, `checkoutTime` | |
| `amenidades[]` | `amenityFeature[]` (`LocationFeatureSpecification`, `value: true`) | |
| `galeriaFotos[]` | `image[]` | |
| `actualizadoEn` | — | sin equivalente: `dateModified` no figura en `LodgingBusiness` y no se inventa |

## 2.1 Tarifas (v2 `/habitaciones`) → `LodgingBusiness.makesOffer[]`

| Campo canónico | schema.org | Nota |
|---|---|---|
| `nombre` | `Offer.name`, `itemOffered.name` | |
| `codigo` | `itemOffered.identifier` | `itemOffered` es `HotelRoom` |
| `precioBaseNoche` (texto `"80.00"`) | `Offer.price` (número) | |
| moneda del catálogo (`USD`, constante del interceptor) | `Offer.priceCurrency` | el JSON por defecto no cambia; `jsonLdHabitaciones` sin moneda no emite ofertas |
| `habitacionesDisponibles` | `Offer.availability` `InStock` / `SoldOut` | |
| `capacidadAdultos`, camas, totales | — | sin equivalente verificado en `Offer`/`HotelRoom` |

Estas respuestas no usan el fallback degradado porque incluyen disponibilidad. Propiedades verificadas contra schema.org el 2026-11-30.

## 3. HAL (`Accept: application/hal+json`)

Solo cambia la forma de `_links`: enlaces planos de v1 (`"cancel": "https://…"`) pasan a `{ "cancel": { "href": "https://…" } }`. Los que ya son objetos (v2, con `method`) se conservan. El resto del recurso no se toca, salvo `/habitaciones`, donde el arreglo `habitaciones` pasa a `_embedded.habitaciones`.

## 4. Stock hacia Booking (canal REST / gRPC)

| Canónico (noche de una unidad) | Booking | Nota |
|---|---|---|
| `HTL-<código>:<tipo>` | `item_id` | |
| fecha de la noche | `date` | |
| hora de check-in `HH:MM` | `time_slot` | |
| fecha + hora | `slot_id` = `slot-YYYYMMDD-HHMM` | |
| unidades libres | `available_units` | absoluto, no delta |
| ahora (ms) | `timestamp` | regla monotónica: Booking ignora datos más viejos |
| evento de dominio | `reason` | ver tabla siguiente; solo canal REST |

| Evento de dominio | `reason` |
|---|---|
| `ReservaCreada`, `ReservaConfirmada` | `ORDER_CREATED` |
| `ReservaCancelada`, `ReservaRechazada` | `ORDER_CANCELLED` |
| `ReservaExpirada` | `ORDER_EXPIRED` |
| `EstanciaCompletada` | `STAY_COMPLETED` |
| otro / carga manual | `MANUAL_ADJUSTMENT` (`INITIAL_LOAD` en la carga inicial) |

Los valores de `reason` están por confirmar con Booking.

Respuesta HTTP de Booking → acuse canónico: 2xx `OK`; 404 `ITEM_NOT_FOUND` (definitivo); 409 `STALE_TIMESTAMP_IGNORED` (no es fallo); otros 4xx `INVALID_SLOT` (definitivo); 408, 429 y 5xx `HTTP_<n>` (recuperable: reintento y breaker).

## 5. Qué no se mapea todavía

Moneda en importes de respuestas HTTP sueltas (reembolso, penalidad), reseñas, búsqueda y listados, y el feed de eventos v2 hacia schema.org.
