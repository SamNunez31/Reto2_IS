# Decisiones

Decisiones ya tomadas al inicio del Reto 3.

## D-01. Microservicios con ingress external en Azure Container Apps Express

- **Decisión:** los microservicios se exponen con ingress `external`.
- **Motivo:** medida temporal para recuperar el servicio.
- **Objetivo:** volver a ingress `internal` o, si no es viable, exigir `SERVICE_API_KEY` en cada servicio.
- **Revisión:** Fase 4. **Estado verificado el 2026-11-30:** los cuatro servicios siguen en `external` (ver `docs/SEGURIDAD.md` §3.1); la decisión sigue abierta.
- **Causa de la regresión del ingress internal:** no demostrada.
- **Defensa añadida (2026-11-30):** secreto compartido `GATEWAY_SHARED_SECRET`. Kong inyecta `X-Gateway-Secret` y cada servicio rechaza con 401 lo que no lo trae (`gateway-secreto.ts`; exentas `/health` y `/metrics`). Implementado y probado en código; **pendiente de desplegar** en Azure en el orden de `docs/SEGURIDAD.md` §5.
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

## D-07. Correlación de extremo a extremo

- **Decisión:** el `X-Correlation-Id` de la petición (o el trace-id de un `traceparent` si el cliente solo manda ese) viaja por un contexto asíncrono (`backend/src/common/correlacion/contexto.ts`) y llega a: los logs (`logJson` añade `correlation_id` solo), la transacción de BD, el outbox, RabbitMQ, el consumidor y las llamadas de stock a Booking.
- **Camino:** Kong (`correlation-id`) → middleware HTTP → `DbService.transaccion/simular` deja `app.traza_id` en la transacción → trigger `trg_outbox_traza` (`database/migracion_traza_eventos.sql`) lo copia a `evento_outbox.traza_id` → el job lo publica (cuerpo del evento y cabecera AMQP `x-traza-id`) → el consumidor corre con esa correlación → el envío de stock lleva `X-Correlation-Id` y `traceparent` (REST) o metadata gRPC.
- **`traceparent` saliente:** si el id es un UUID (o 32 hex) se envía `traceparent: 00-<id sin guiones>-<span aleatorio>-01`; así el trace-id coincide con el id de correlación y las herramientas de trazas pueden unirlos. No hay spans propios ni OpenTelemetry (queda como evolución).
- **`correlacion_id` no cambia:** sigue siendo el id de la reserva y agrupa el flujo de negocio; `traza_id` es la petición HTTP. Un evento creado por un job (`fn_completar_estancias`, expiraciones) queda con `traza_id` NULL y el consumidor usa `correlacion_id` como correlación.
- **Solo se marcan las transacciones** (`transaccion`/`simular`): todas las escrituras que emiten eventos pasan por ahí. Una escritura suelta fuera de transacción saldría sin `traza_id` (se degrada a `correlacion_id`, no falla).
- **Límites conocidos:** el aviso de check-in a Booking sigue usando un id sintético (`checkin-<reserva>-<intento>`) porque lo envía un job desacoplado de la petición de recepción; el frontend Angular todavía no envía `X-Correlation-Id` (Kong lo genera); los errores v1 no lo ponen en el cuerpo; la cabecera `traceparent` entrante no se propaga más allá de usar su trace-id.
- **Verificado en Postgres real:** trigger y columna se ejecutaron en PGlite (dos veces, idempotente): la marca de la transacción llega a la fila, no se filtra a la siguiente transacción y una `traza_id` explícita se respeta.

## D-08. Negociación de contenido (`Accept`) e interoperabilidad semántica

- **Decisión:** `GET /api/v1/orders/{orderId}` y `GET /api/v2/alojamientos/{id}` negocian la representación por `Accept`: `application/json` (por defecto, sin cambios), `application/hal+json` (enlaces como `{href}`) y `application/ld+json` (schema.org: `LodgingReservation` / `LodgingBusiness`). Un `Accept` que solo pide otros tipos responde 406 `application/problem+json`; `*/*`, `application/*`, ausencia de `Accept` o un navegador (`text/html,…,*/*;q=0.8`) reciben el JSON de siempre. La respuesta lleva `Vary: Accept`.
- **Aditivo:** quien no manda `Accept` no ve diferencia. La implementación son proyecciones puras del JSON canónico (`common/http/representaciones.ts`) aplicadas por un interceptor por ruta (`@Representacion`); no se toca el servicio ni la BD.
- **ETag (v2):** el ETag débil incluye la variante negociada cuando no es JSON plano, para que una caché no sirva JSON-LD a quien pidió JSON; el del JSON plano no cambia.
- **Privacidad:** el JSON-LD de la orden no incluye datos del huésped (ni identificación ni correo); solo reserva, fechas, importe y alojamiento.
- **Adaptador de Booking:** el vocabulario de Booking (motivo `reason`, `item_id`, `slot_id`, cuerpo REST, traducción de códigos HTTP a códigos de acuse) vive en `modules/integracion/booking-adapter.ts`, con el puerto `PuertoStockBooking`. `stock-grpc.service.ts` lo usa y ya no conoce el formato del socio. Comportamiento idéntico (pruebas del servicio sin cambios).
- **Mapa de campos:** `docs/MAPEO_INTEROPERABILIDAD.md`.
- **Fuera de alcance:** otros recursos (búsqueda, listados) no negocian; HAL no añade `_embedded` ni plantillas; el JSON-LD no declara un `@context` propio con términos de Posada.

## D-09. Pipeline de reporte (ETL ligero)

- **Decisión:** script versionado `npm run pipeline:reporte` que extrae por API, valida calidad, consolida, carga con upsert y publica `pipeline.reporte.completado` por el outbox. Detalle y justificación en `docs/PIPELINE.md`.
- **Nombre del evento:** el libro de la semana 14 lo llama `pipeline.completado` y la guía de la fase 5 pide un nombre semántico específico; se usa `pipeline.reporte.completado`.
- **Dos tablas nuevas** (`pipeline_ocupacion`, `pipeline_dead_letter`) en `database/migracion_pipeline_reporte.sql`. El arranque del backend validaba 28–31 tablas; ahora acepta hasta 33 (con o sin la migración).
- **Evento por el outbox y no directo a RabbitMQ:** reutiliza reintentos, tope de intentos, DLQ, correlación y métricas ya hechos; el script no necesita conexión AMQP.
- **Carga y evento en transacciones distintas:** si el evento no se encola, el reporte ya existe; se vuelve a ejecutar (idempotente) y se encola.
- **Fuera de alcance:** exponer el reporte como API; programación automática; adaptadores por fuente (solo hay dos fuentes y ambas son la API propia).

## D-10. Fallback honesto del catálogo (`degradado: true`)

- **Decisión:** las lecturas públicas del catálogo (`POST /api/v1/search`, `POST /api/v1/details`, `GET /api/v2/alojamientos` y `GET /api/v2/alojamientos/{id}`) recuerdan la última respuesta buena en memoria (`FallbackDegradadoInterceptor`, `common/resiliencia/fallback-degradado.ts`). Si la BD no responde y hay una copia vigente, devuelven ese dato con `degradado: true` y `antiguedad_segundos`, más las cabeceras `X-Degradado: true` y `Cache-Control: no-store`. Sin copia vigente responden **503 problem+json** con `Retry-After: 5`.
- **Nunca inventa valores:** no hay precio 0 ni valores por defecto. Un dato demasiado viejo es peor que un error honesto, por eso la copia vence (`FALLBACK_MAX_EDAD_S`, por defecto 3600 s; `FALLBACK_MAX_ENTRADAS`, por defecto 500).
- **Qué cuenta como fallo de la dependencia:** conexión rechazada o cortada, tiempo agotado, SQLSTATE de clase 08, 53, 57P0x y 58, y respuestas 502/503/504. Un 403, un 404, un error de validación o un bug (`TypeError`) se propagan: taparlos con datos viejos escondería el problema.
- **No se aplica** a disponibilidad, cotización ni operaciones de reserva: un cupo o un precio de cotización viejo se vendería como real. Tampoco a datos por usuario (la clave no incluye al usuario).
- **Límites:** la copia vive en la memoria de cada réplica (tras un reinicio o en otra réplica puede no existir, y entonces es 503); no cubre fallos de Booking (el catálogo no lo llama); el JSON-LD y HAL conservan `degradado` solo si el cliente pide JSON o HAL, pero `X-Degradado` va siempre.
- **Contrato:** aditivo (campos y cabecera nuevos, 503 documentado aquí). No se regeneró el OpenAPI.
- **Verificado:** pruebas unitarias y una prueba con servidor HTTP real de Nest (cabeceras y 503). No se probó con una BD caída de verdad.

## D-11. El stock hacia Booking usa la misma regla de cupo que el catálogo

- **Hallazgo:** `StockGrpcService.mensajesDeRango` recalculaba el cupo con una consulta propia (`cantidad_a_la_venta` menos reservas vivas). Era la versión inicial de `fn_cupo_unidad`. Las migraciones `07` y `08` la ampliaron (habitaciones `EN_PREPARACION` y noches liberadas por salida anticipada) y la copia en línea quedó atrás: Booking podía ver más cupo del que el catálogo vende.
- **Decisión:** el cupo de cada noche sale de `fn_cupo_unidad(unidad, noche, noche + 1)`. La regla vive solo en la base de datos.
- **Revisión de `integracion/` y `stock-grpc/`:** fuera de ese cálculo no hay reglas de negocio (precios, tarifas, estados); solo traducen y reintentan. Por eso no se crea un tipo canónico nuevo: `aMensajeStock` ya es el adaptador puro del cupo.
- **Verificado:** prueba unitaria (la consulta delega en `fn_cupo_unidad`). **No verificado con BD real:** falta reservar, hacer check-out anticipado y comparar el stock enviado con el catálogo (anotado en `docs/PENDIENTES_RETO3.md`).

## D-12. Tasa municipal en 0 en la cotización v2

- **Contexto:** el contrato v2 menciona una tasa municipal de USD 2,00 y el código calcula 0.
- **Decisión (de Sam):** se mantiene en 0. Según Sam, Booking ya aplica la tasa municipal por su lado, por lo que cobrarla aquí la duplicaría.
- **No verificado:** esta afirmación sobre Booking viene de Sam; no se comprobó contra el contrato de Booking ni contra el docente. Si el docente indica lo contrario, es un cambio de cálculo y debe revisarse antes de cambiarlo.
