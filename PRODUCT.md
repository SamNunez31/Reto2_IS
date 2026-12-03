# Product

<!-- impeccable:product-schema 1 -->

## Platform

android

## Users

Huéspedes que buscan y reservan alojamiento en Ecuador desde el teléfono. Las cuentas ADMIN
no entran en la app móvil: el operador administra el catálogo desde la web.

## Product Purpose

Posada EC (proyecto académico PUCE, Integración de Sistemas) es una plataforma de alojamientos
en Ecuador. La app móvil permite ver el catálogo, consultar disponibilidad por fechas y
huéspedes, confirmar una reserva, ver mis reservas, cancelarlas y presentar el voucher con QR
en el check-in.

## Operating Context

Flujos: login/registro, catálogo con paginación y sondeo cada 12 s, detalle con fechas y
contadores, confirmar (preview + un único POST idempotente), mis reservas con cancelación
previsualizada y voucher con QR `BOOKING-RESERVA:<código>`.

## Capabilities and Constraints

- Los pagos y las facturas son **simulados**: tarjeta simulada o efectivo (pago pendiente).
- Confirmación inmediata; no hay solicitud ni moderación.
- Tipos de alojamiento: Hotel, Hostal, Cabaña, Casa y Departamento.
- Código, nombres y textos en español. Flutter con `material_ui`, `provider` y `qr_flutter`.
- No se agregan dependencias sin aprobación del equipo.

## Brand Commitments

- Nombre: **Posada EC**.
- Dirección visual fijada por el usuario (2026-12-03): "Andino cálido", Fraunces en títulos,
  modo claro y oscuro.

## Evidence on Hand

No hay logotipo, testimonios ni fotos propias. Las fotos de alojamientos vienen del API. No se
deben inventar reseñas, calificaciones ni precios.

## Accessibility & Inclusion

Contraste de texto AA como mínimo, tamaño de letra que respete la escala del sistema y toques
de 48 dp o más.
