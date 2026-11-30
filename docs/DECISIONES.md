# Decisiones

Decisiones ya tomadas al inicio del Reto 3.

## D-01. Microservicios con ingress external en Azure Container Apps Express

- **Decisión:** los microservicios se exponen con ingress `external`.
- **Motivo:** medida temporal para recuperar el servicio.
- **Objetivo:** volver a ingress `internal` o, si no es viable, exigir `SERVICE_API_KEY` en cada servicio.
- **Revisión:** Fase 4.
- **Causa de la regresión del ingress internal:** no demostrada.
- **Estado en el repositorio:** `scripts/desplegar-microservicios-azure.sh` todavía despliega identity, catalog, reservations e integration con `--ingress internal` (el gateway, `external`). El script no refleja esta medida.

## D-02. Una sola imagen Docker desplegada como 4 roles

- **Decisión:** la misma imagen del backend se despliega como identity, catalog, reservations e integration, diferenciados por `SERVICE_ROLE`.
- **Detalle:** las rutas de cada rol se definen en `backend/src/common/middleware/rol-servicio.ts`; sin `SERVICE_ROLE` (o con `all`) funciona como monolito. El worker de eventos usa esa misma imagen con otro comando (`dist/worker-eventos`).

## D-03. RabbitMQ con outbox, idempotencia y DLQ

- **Decisión:** los eventos se escriben en `evento_outbox` y se publican en RabbitMQ; los consumidores son idempotentes mediante la tabla `evento_procesado`; los fallos se reintentan y terminan en una cola `.dlq`.
- **Detalle:** `docs/RABBITMQ.md`.
- **Límite conocido:** el evento se marca como procesado después de ejecutar la acción, así que un reintento puede repetirla.

## D-04. Circuit breaker, bulkhead y jitter hacia Booking (hallazgo #4)

- **Decisión:** todo el tráfico saliente a Booking (stock, check-in y check-out) pasa por un breaker y un bulkhead compartidos (`backend/src/common/resiliencia/booking-resiliencia.ts`, librería `cockatiel`). Los reintentos de stock usan jitter. La publicación a RabbitMQ tiene plazo (`AMQP_PUBLICACION_TIMEOUT_MS`, 15000 ms).
- **Por qué cockatiel 3.x:** la 4.x es solo ESM y el backend compila a CommonJS. Se eligió librería (y no código propio ni Kong) por ser el patrón que enseña la semana 15 y porque Kong no cubre las llamadas del worker y de los jobs hacia Booking.
- **Qué cuenta como fallo:** red, timeout, 5xx, 408 y 429. Los 4xx definitivos (404, 409...) no abren el breaker.
- **Con el breaker abierto:** el envío de stock falla al instante con el mismo error recuperable de antes (el bus reintenta y, agotados los intentos, va a `q.posada.stock.dlq`); `reintentarPendientes` de check-in y check-out no reclama filas ni gasta intentos.
- **Valores iniciales:** umbral 0,5, ventana 30 s, mínimo 0,1 llamadas por segundo (con 30 s, bastan 3 llamadas para poder abrir), semiabierto a los **8 s**, bulkhead de 10 con cola de **200**, plazo de publicación **15 s**. Son una propuesta sin calibrar: se ajustan con `docs/evidencias/pendiente-04-medicion.md`.
- **Por qué 8 s y no 30 s:** el bus entrega cada evento 3 veces con 10 s de espera entre entregas (`ESPERA_REINTENTO_MS`). Un breaker abierto más de 10 s haría fallar las entregas 2 y 3 de un evento por un fallo corto de Booking y lo mandaría a la DLQ. Un test fija que el valor por defecto sea menor que esa espera.
- **Por qué cola 200:** hasta `PREFETCH` (10) eventos x 10 noches en paralelo = 100 llamadas; con 10 + 50 se rechazaba tráfico legítimo.
- **Variables inválidas:** fuera de rango (p. ej. `BOOKING_BREAKER_UMBRAL=1`) se usa el valor por defecto; antes tumbaba el arranque.
- **Errores definitivos:** en gRPC, INVALID_ARGUMENT, NOT_FOUND, PERMISSION_DENIED, UNAUTHENTICATED y similares no cuentan para el breaker (`esErrorGrpcDefinitivo`).
- **Semiabierto:** `abierto` deja de ser true pasado el plazo para que `reintentarPendientes` pueda hacer la llamada de prueba (cockatiel solo pasa a semiabierto dentro de una llamada). El job se detiene en cuanto el breaker se abre a mitad del lote.
- **Fuera de alcance:** el jitter de check-in y check-out (su espera la calcula SQL), el `sync` de 160 s (espera la respuesta del docente) y `statement_timeout` en la BD.
- **Límite conocido (RabbitMQ):** un mensaje que se confirme después del plazo puede duplicarse al reintentar; los consumidores son idempotentes (`evento_procesado`). El outbox publica hasta 100 eventos con `Promise.all`: si uno pasa del plazo, se republica el lote completo.
- **Límite conocido (un breaker por proceso):** la instancia vive en cada proceso, así que el check-in de recepción (rol `reservations`) y el stock y los jobs (rol `integration`) tienen breakers separados; "compartido" solo es literal en el monolito. Stock, check-in y check-out comparten breaker dentro de un proceso aunque `CHECKIN_REST_URL` apunte a otro host.
- **Límite conocido (gastar intentos):** `notificar()` reclama la fila antes de llamar; si el breaker se abre justo entre el reclamo y la llamada, se gasta un intento sin llegar a Booking.

## D-05. Tope del outbox, vigilancia de la DLQ y reproceso con RBAC (hallazgo #5)

- **Decisión:** el outbox cuenta los intentos de publicación fallidos por evento y, al llegar a `OUTBOX_MAX_INTENTOS` (5), lo deja en cuarentena (`fallido_en`) en vez de reintentarlo cada 5 s para siempre. Cada minuto un job de solo lectura registra el estado en `/metrics` y escribe un log `error` si una DLQ tiene mensajes o hay eventos en cuarentena. Un ADMIN puede ver el estado, reprocesar una DLQ y reactivar la cuarentena.
- **Cambio de comportamiento:** antes cualquier fallo revertía el lote entero; ahora los eventos que sí salen se marcan publicados aunque otro falle.
- **Qué cuenta como intento:** solo los fallos atribuibles al evento (el broker lo rechaza, no se puede serializar). Un broker caído, sin respuesta o con el canal cerrado (`esErrorDeInfraestructura`) no gasta intentos: de lo contrario una caída de 30 s mandaría todo el outbox a cuarentena. Si ningún evento sale y todos los fallos son de infraestructura, el job lanza el error y el lote sigue pendiente, como antes.
- **BD:** `database/migracion_outbox_tope.sql` (3 columnas en `evento_outbox`, idempotente). Hay que aplicarla antes de desplegar el backend; las composes de Docker ya la montan para BD nuevas.
- **Rutas nuevas (solo ADMIN, servicio `integration`, sin cambiar `rol-servicio.ts`):** `GET /api/v1/admin/events/status`, `POST /api/v1/admin/events/dlq/:consumidor/replay` (cuerpo opcional `{limite}`, 1-500, por defecto 100) y `POST /api/v1/admin/events/outbox/retry`. El reproceso lee la DLQ con un canal propio, republica a la cola principal del consumidor con confirmación del broker y solo entonces hace ack; si falla, el mensaje vuelve a la DLQ. No exige `Idempotency-Key` (repetirlo es inofensivo) y deja una línea `auditoria` con el administrador.
- **Alerta:** el código solo emite el log `dlq_con_mensajes` / `outbox_con_fallidos` y los gauges `posada_dlq_mensajes{consumidor}`, `posada_outbox_pendientes` y `posada_outbox_fallidos`. La notificación real (correo) es una regla de Azure Monitor sobre ese log; no se creó desde el código.
- **Límites conocidos:** mientras un evento falla, otros posteriores del mismo agregado pueden publicarse antes (los consumidores son idempotentes, pero no hay orden garantizado entre eventos de una misma reserva); los gauges son por proceso y solo los llena `integration`; no hay purga de DLQ ni reproceso mensaje a mensaje.

## D-06. Moneda explícita en los eventos (interoperabilidad semántica)

- **Decisión:** los importes de los eventos llevan `currency` (`USD`). En el outbox lo añade un trigger `BEFORE INSERT` (`database/migracion_moneda_eventos.sql`) a todo payload con `monto`, `totalAnterior`, `totalNuevo` o `total` que no declare moneda; en el feed v2 se añade `data.currency` en `alojamientos-v2.service.ts`.
- **Por qué un trigger y no tocar las funciones SQL:** la moneda del evento de modificación se emite desde `fn_modificar_reserva`, una función grande; reemplazarla para añadir un campo arriesga regresiones. Un trigger genérico cubre también los eventos futuros.
- **Aditivo:** no se quita ni cambia ningún campo. No se reescriben los eventos ya guardados: los anteriores a la migración no traen `currency` y se interpretan como USD (documentado en el AsyncAPI).
- **Fuera de alcance:** importes sin moneda en las respuestas HTTP (reembolso, penalidad, consumos, precio por noche); queda pendiente en la auditoría.
- **Verificado en Postgres real:** la migración (aplicada dos veces) y el trigger se ejecutaron en PGlite (Postgres en WebAssembly): añade USD a pagos y modificaciones, respeta una moneda ya declarada y no toca eventos sin importes. No se ejecutó contra Supabase.
