# Pendiente del hallazgo #3: las modificaciones de fechas no se envían a Booking

Estado: **no implementado** (decisión del equipo: en esta ronda solo se corrige el ack). Evidencia del problema: caso B de [`antes-03-stock-perdido.md`](antes-03-stock-perdido.md).

## Punto 2: `ReservaModificada` no está suscrita a stock

- La emite `database/03_integracion.sql:178`.
- No figura en `backend/src/modules/stock-grpc/stock-grpc.service.ts` (`EVENTOS_QUE_CAMBIAN_STOCK`) ni en las claves de `q.posada.stock` (`backend/src/modules/jobs/topologia-eventos.ts:40-55`).
- Propuesta: dar a `stock` sus propias claves (las actuales más `ReservaModificada`), sin cambiar las de `notificaciones`.

## Punto 3: las noches liberadas quedan desactualizadas

- El payload de `ReservaModificada` solo trae las fechas nuevas (`database/03_integracion.sql:178-180`), y `publicarReserva` lee el `reserva_detalle` actual.
- Propuesta: reenviar también las fechas anteriores, tomadas del historial de la reserva en `evento_outbox`. No requiere SQL nuevo; el valor enviado es el cupo absoluto actual, así que una noche de más es inocua.

## Mientras tanto

`npm run stock:cargar` reenvía el inventario completo y corrige el desfase a mano.
