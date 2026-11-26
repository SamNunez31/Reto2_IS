# Evidencias del Reto 2 — cómo generarlas

Cada bloque dice qué comando correr y qué captura guardar para el entregable. Reemplaza `GW` por la URL del gateway (`https://posada-gateway....azurecontainerapps.io`) o `http://localhost:8080` en local.

## A. Arquitectura y gateway (entregables 1 y 5)
```bash
curl -i $GW/gateway/health                       # 200 {"status":"UP","gateway":"kong",...}
curl -i $GW/api/v2/alojamientos/health           # health (lo atiende catalog); ver X-Service-Name y X-Gateway
curl -i $GW/api/v2/alojamientos/categorias       # responde catalog
curl -i $GW/api/v1/auth/login -X POST -H "content-type: application/json" -d "{}"   # responde identity (400 validación)
```
Captura: cabeceras `X-Service-Name: posada-reservations | posada-catalog | posada-identity`, `X-Gateway: posada-kong` y `X-Correlation-Id`. Azure Portal → Container Apps: captura de las 5 apps en *Running*.

## B. Aislamiento por servicio
Con las URLs internas no se puede llamar desde fuera; en local (`docker compose -f docker-compose.microservicios.yml up`) los servicios no publican puerto. Para demostrar que un servicio rechaza rutas ajenas en local, ejecutar dentro de la red:
```bash
docker compose -f docker-compose.microservicios.yml exec catalog wget -qO- http://identity:3000/api/v1/auth/login || true
docker compose -f docker-compose.microservicios.yml exec gateway kong version
docker run --rm --network posada_default curlimages/curl -si http://catalog:3000/api/v1/auth/login   # 404 problem+json "no pertenece al servicio catalog"
```

## C. Pruebas de integración (entregable 7)
```bash
cd backend
npm test                                   # unitarias + contrato de consumidor (genera pacts/*.json)
npm run test:roles                         # reparto de rutas por servicio
npm run gateway:check                      # kong.tmpl.yml al día
BASE_URL=$GW DATABASE_URL=... JWT_SECRET=... node scripts/prueba-v2.cjs   # 125 comprobaciones contra el sistema desplegado
PROVIDER_URL=$GW SERVICE_API_KEY=... npm run pact:verificar   # el proveedor cumple el contrato de Booking (5 interacciones OK contra el gateway en Azure; usa pact-core directo porque el proxy de pact-js rompe los POST con cuerpo)
```
Capturas: salida de cada comando. Para demostrar que el contrato *protege*: en `alojamientos-v2.service.ts` renombrar temporalmente `vertical` a `rubro`, correr `npm run pact:verificar` (falla) y revertir.

## D. Observabilidad y trazabilidad (entregable 8)
```bash
curl -i $GW/api/v2/alojamientos/health -H "X-Correlation-Id: demo-reto2-0001"   # el mismo id vuelve en la respuesta
curl -s http://localhost:8100/metrics | grep -E "kong_http_requests_total|kong_latency" | head            # métricas de Kong (local)
curl -s http://localhost:3000/metrics | head -30     # métricas de un servicio (compose: docker compose exec reservations wget -qO- localhost:3000/metrics)
```
Azure Portal → `posada-reservations` → Registro de consola (o Log Analytics): buscar `demo-reto2-0001` y capturar la línea JSON `{"msg":"http","correlation_id":"demo-reto2-0001",...,"ms":...}`.

## E. Seguridad y auditoría (entregable 8)
```bash
curl -i $GW/api/v2/alojamientos/orders/create -X POST -H "content-type: application/json" -d "{}"            # 401 sin credenciales
curl -i $GW/api/v2/alojamientos/orders/create -X POST -H "X-API-Key: $SERVICE_API_KEY" -d "{}" -H "content-type: application/json"   # 400 falta Idempotency-Key
for i in $(seq 1 260); do curl -s -o /dev/null -w "%{http_code} " $GW/api/v2/alojamientos/categorias; done     # aparece 429 (rate limit 240/min por IP)
```
Captura de auditoría: en el registro de consola de `posada-reservations` buscar `"msg":"auditoria"` con `"evento":"operacion_critica"` (quién, scope, ruta, resultado, `idempotency_key`).

## F. Despliegue en Azure (PowerShell en tu PC, luego Cloud Shell)
```powershell
cd C:\Users\pc\Desktop\Reto2_IS
docker build -t samlu31/posada-backend:2.4.0 ./backend
docker push samlu31/posada-backend:2.4.0
docker build -t samlu31/posada-gateway:1.0.0 ./gateway
docker push samlu31/posada-gateway:1.0.0
```
En Docker Hub confirma que el repositorio `posada-gateway` quedó **Public** (Settings → Visibility). Luego en Azure Cloud Shell (bash), subiendo `scripts/desplegar-microservicios-azure.sh`:
```bash
RG=<tu-grupo-de-recursos> bash desplegar-microservicios-azure.sh
```
Al final imprime la URL base nueva. Esa URL es la que se manda a Joselyn y la que va en `frontend/src/environments/environment.ts` (`apiUrl: '<URL>/api/v1'`) y en el `connect-src` de `frontend/vercel.json`; además agrega la URL del frontend de Vercel en `CORS_ORIGINS` si cambió.
Al terminar la demostración, para no gastar crédito: `az containerapp update -n posada-gateway -g <RG> --min-replicas 0` (igual para reservations e integration).

## G. Mensaje para Joselyn
> Hola Joselyn, la URL base de NODE_ALO_PEC ahora es `https://<gateway>…azurecontainerapps.io` (pasa por el API Gateway). El resto de la ficha sigue igual: mismo contrato v2.2.0, mismas llaves, mismo node id. La URL anterior sigue activa unos días por si necesitas comparar.

## H. Mensajería con RabbitMQ (semana 5: SOA, ESB y mensajería)
Requisitos: Postgres con `database/10_evento_procesado.sql` aplicado (31 tablas en `booking`) y `AMQP_URL` en `backend/.env` (local: `amqp://guest:guest@localhost:5672`, con `docker compose up -d rabbitmq`; nube: la URL `amqps://...` de CloudAMQP). Dos terminales en `backend/`:
```powershell
npm run start:dev        # API + publicador del outbox (job publicar-outbox, cada 5 s)
npm run worker:eventos   # worker independiente: consumidores auditoria y notificaciones
```
1. **Evento publicado.** Cancela una reserva desde la aplicación (o por la API). Captura: log del API `"msg":"job","job":"publicar-outbox"`; y en `evento_outbox` el evento con `publicado_en` lleno.
2. **Consumidores independientes.** Captura: log del worker con `auditoria_evento` y `notificacion_simulada` (`plantilla: reserva_cancelada`) para el mismo `evento_id`; y la tabla `evento_procesado` con una fila por consumidor.
3. **Topología en la consola de RabbitMQ** (`http://localhost:15672`, guest/guest, o el panel de CloudAMQP). Capturas: *Exchanges* (`posada.eventos`, `posada.eventos.dlx`), *Queues* (`q.posada.auditoria`, `q.posada.notificaciones`, `q.posada.stock`, cada una con `.retry` y `.dlq`) y *Connections* (una del API y una del worker).
4. **Idempotencia.** En la consola: *Exchanges → posada.eventos → Publish message*, routing key `ReservaCancelada`, propiedad `message_id` y cuerpo JSON con el `id` de un evento ya procesado (`{"id": <id>, "tipo": "ReservaCancelada", "agregado": "reserva", "agregado_id": "x", "correlacion_id": "x", "payload": {}, "created_at": "2026-01-01T00:00:00Z"}`). Captura: log del worker con `evento_duplicado_ignorado` y una sola fila en `evento_procesado`.
5. **Reintentos y DLQ.** Con el worker corriendo, detén Postgres (`docker stop posada_reto2_db`) y publica un mensaje nuevo desde la consola con un `id` que no exista (p. ej. 900001). Captura: log del worker con `bus_reintento_programado` (intentos 1 y 2, cada 10 s) y `bus_mensaje_a_dlq` (intento 3), y la cola `q.posada.notificaciones.dlq` con 1 mensaje. Después `docker start posada_reto2_db`, y vacía la DLQ (*Purge Messages*).
6. **Recuperación.** Detén el worker, cancela una reserva y observa el mensaje esperando en `q.posada.notificaciones` (columna *Ready*); al iniciar el worker se procesa. Captura antes y después.
Detalle de la topología: `docs/RABBITMQ.md`; contrato de los eventos: `docs/asyncapi.yaml`.
