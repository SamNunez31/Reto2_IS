# Hallazgo #4 (circuit breaker, bulkhead, jitter) — Plan de implementación

> **Para quien ejecute:** usar superpowers:subagent-driven-development (recomendado) o superpowers:executing-plans. Los pasos usan casillas `- [ ]`.

**Objetivo:** que Booking caído deje de recibir tráfico inútil (breaker + bulkhead + jitter) y que la publicación a RabbitMQ tenga timeout, sin cambiar rutas, respuestas, forma de eventos ni SQL.

**Arquitectura:** un módulo pequeño `common/resiliencia/` envuelve `cockatiel` y expone una instancia compartida para todo el tráfico saliente a Booking. Stock, check-in y check-out llaman a Booking a través de ella; el bus de eventos no cambia su contrato de reintento/DLQ.

**Stack:** NestJS 10, TypeScript, Jest 29 (`rootDir src`, `.spec.ts`), `cockatiel` (dependencia nueva).

**Spec:** `docs/superpowers/specs/2026-11-30-breaker-bulkhead-design.md`

## Restricciones globales
- Cambios aditivos y retrocompatibles: no tocar controladores, rutas, forma de respuestas ni eventos; sin SQL nuevo.
- Código, comentarios, nombres y mensajes de commit **en español**, estilo del repo (`logJson`, sin comentarios en inglés).
- Rama `feature/resiliencia-breaker`; **sin push**; `.env` y el JSON de pacts fuera de Git.
- Un commit por tarea, solo tras el OK de la estudiante. Verificación de cada tarea: `cd backend && npm run lint && npm test`.
- Sin Docker en este entorno: la medición con contenedores la corre la estudiante (Tarea 5).
- El worktree no tiene `node_modules`: hacer `cd backend && npm ci` antes de la Tarea 1.

## Enfoque
- Defaults (todos por variable de entorno, inválidas o ausentes → default): `BOOKING_BREAKER_UMBRAL=0.5`, `BOOKING_BREAKER_VENTANA_MS=30000`, `BOOKING_BREAKER_MIN_RPS=0.1`, `BOOKING_BREAKER_SEMIABIERTO_MS=30000`, `BOOKING_BULKHEAD_MAX=10`, `BOOKING_BULKHEAD_COLA=50`, `AMQP_PUBLICACION_TIMEOUT_MS=5000`.
- Cuentan como fallo del breaker solo los fallos recuperables: red, timeout, 5xx, 408, 429 (en stock REST: `ack.error_code` que empieza por `HTTP_`). Los 4xx definitivos (404, 409, otros) **no** abren el breaker.
- `SamplingBreaker` de cockatiel usa `minimumRps` (llamadas por segundo), no un conteo; si esa semántica no encaja con el poco tráfico real, usar `ConsecutiveBreaker(5)` y anotar el motivo en `docs/DECISIONES.md`.

### Desviaciones del diseño (a confirmar por la estudiante)
- **Jitter solo en los reintentos de stock.** Los de check-in y check-out ya los espacia el job con SQL (`20 s × 2^intentos`); meter aleatoriedad ahí exige tocar el SQL de selección. Queda como mejora aparte.
- **Check-in/check-out con breaker abierto:** `reintentarPendientes` retorna 0 antes de reclamar filas, así no se gastan intentos.

## Orden y revisión
Tareas 1→5 en orden; cada una termina con una entrega probada.

## Review Focus
- Booking responde 404/409/otro 4xx definitivo → el breaker no se abre (Tarea 1, Tarea 2).
- Breaker abierto en medio de una reserva de varias noches → el evento queda pendiente (lanza error) y no se pierde (Tarea 2).
- Semiabierto: una sola llamada de prueba; si falla, vuelve a abrir (Tarea 1).
- Variables de entorno ausentes o no numéricas → default, nunca `NaN` (Tarea 1).
- Bulkhead con cola llena → rechazo tratado como pendiente recuperable, sin excepción sin manejar (Tarea 1, Tarea 2).

---

### Tarea 1: Módulo de resiliencia hacia Booking

**Archivos:**
- Crear: `backend/src/common/resiliencia/booking-resiliencia.ts`
- Prueba: `backend/src/common/resiliencia/booking-resiliencia.spec.ts`
- Modificar: `backend/package.json`, `backend/package-lock.json` (dependencia `cockatiel`)

**Interfaces:**
- Produce:
  - `export interface ConfigResiliencia { umbral: number; ventanaMs: number; minRps: number; semiabiertoMs: number; bulkheadMax: number; bulkheadCola: number }`
  - `export function configDesdeEntorno(env?: NodeJS.ProcessEnv): ConfigResiliencia`
  - `export type EstadoBreaker = 'cerrado' | 'abierto' | 'semiabierto'`
  - `export interface ResilienciaBooking { ejecutar<T>(fn: () => Promise<T>, opciones?: { esFallo?: (resultado: T) => boolean }): Promise<T>; readonly estado: EstadoBreaker; readonly abierto: boolean }`
  - `export function crearResilienciaBooking(config?: Partial<ConfigResiliencia>): ResilienciaBooking`
  - `export const resilienciaBooking: ResilienciaBooking` (instancia compartida, `configDesdeEntorno()`)
  - `export function esCircuitoAbierto(e: unknown): boolean` (true para `BrokenCircuitError`) y `export function esBulkheadLleno(e: unknown): boolean`
  - `export function esperaConJitter(intento: number, baseMs: number, aleatorio?: () => number): number` — entero en `[b/2, b]` con `b = baseMs * 2^(intento-1)`; `aleatorio` por defecto `Math.random`.
- `ejecutar`: pasa por bulkhead y luego breaker. Si `esFallo(resultado)` es `true`, el breaker lo cuenta como fallo pero **se devuelve el resultado** al llamador (no lanza). Una excepción de `fn` cuenta como fallo y se relanza. Cada cambio de estado se registra con `logJson('warn', 'booking_breaker_<estado>', {...})`.

- [ ] **Paso 1:** `cd backend && npm ci && npm i cockatiel`.
- [ ] **Paso 2: escribir pruebas que fallan** (reloj falso moderno de Jest) con estos nombres y aserciones:
  - `esperaConJitter(3, 500, () => 0)` → `1000`; `esperaConJitter(3, 500, () => 1)` → `2000`; `esperaConJitter(1, 500, () => 0)` → `250`.
  - `configDesdeEntorno({})` devuelve los defaults del Enfoque; `configDesdeEntorno({ BOOKING_BULKHEAD_MAX: 'abc' })` usa `10` (no `NaN`).
  - «se abre tras fallos recuperables»: N excepciones seguidas → `estado === 'abierto'` y la siguiente `ejecutar` rechaza con `esCircuitoAbierto(e) === true` **sin invocar `fn`**.
  - «un resultado con `esFallo` cuenta como fallo pero se devuelve» y «`esFallo` falso no abre aunque el resultado sea un rechazo definitivo».
  - «semiabierto deja pasar una sola llamada»: tras `semiabiertoMs`, `estado === 'semiabierto'`; si esa llamada falla vuelve a `abierto`; si tiene éxito pasa a `cerrado`.
  - «bulkhead»: con `bulkheadMax: 2, bulkheadCola: 0`, tres llamadas simultáneas → la tercera rechaza con `esBulkheadLleno(e) === true`.
- [ ] **Paso 3:** `npm test -- common/resiliencia` → FALLA (módulo inexistente).
- [ ] **Paso 4:** implementar el módulo con `circuitBreaker`, `bulkhead` y `wrap` de cockatiel según el Enfoque.
- [ ] **Paso 5:** `npm test -- common/resiliencia && npm run lint` → PASA.
- [ ] **Paso 6:** pedir OK y commit `feat(resiliencia): breaker y bulkhead compartidos hacia Booking (cockatiel)`.

### Tarea 2: Stock hacia Booking con breaker, bulkhead y jitter

**Archivos:**
- Modificar: `backend/src/modules/stock-grpc/stock-grpc.service.ts` (`enviarConReintento`, ~líneas 213-241; constante `INTENTOS`/espera `500 * 2 ** (intento - 1)`)
- Prueba: `backend/src/modules/stock-grpc/stock-grpc.service.spec.ts`

**Interfaces:**
- Consume: `resilienciaBooking.ejecutar`, `esCircuitoAbierto`, `esBulkheadLleno`, `esperaConJitter` (Tarea 1).
- Produce: sin cambios de firma pública. `enviarConReintento(m): Promise<boolean>` mantiene su contrato (`true` = agotado por fallo recuperable).

- [ ] **Paso 1: pruebas que fallan** en el spec existente (reutilizar su forma de simular `push`):
  - «con el breaker abierto no llama a Booking y deja la noche pendiente»: tras abrirlo, `enviarConReintento` devuelve `true` con **0 llamadas** a `push` y sin esperas de backoff.
  - «un 404 (`ITEM_NOT_FOUND`) no abre el breaker» tras repetirlo 20 veces: `abierto === false`.
  - «un error HTTP_503 repetido abre el breaker y la reserva de varias noches queda con `pendientes > 0`».
  - «la espera entre reintentos usa jitter»: con `Math.random` simulado, el `setTimeout` recibe el valor de `esperaConJitter`.
- [ ] **Paso 2:** `npm test -- stock-grpc` → FALLA.
- [ ] **Paso 3:** envolver `this.push(m)` con `resilienciaBooking.ejecutar(() => this.push(m), { esFallo: (ack) => !ack.success && ack.error_code.startsWith('HTTP_') })`. Si el error es `esCircuitoAbierto` o `esBulkheadLleno`, salir del bucle de intentos de inmediato (`recuperable = true`, sin esperar). Sustituir la espera fija por `esperaConJitter(intento, 500)`.
- [ ] **Paso 4:** `npm test -- stock-grpc && npm run lint` → PASA; los casos previos del #3 (`alEvento` lanza si hay pendientes) siguen verdes.
- [ ] **Paso 5:** pedir OK y commit `feat(stock): breaker, bulkhead y jitter en el envío a Booking`.

### Tarea 3: Check-in y check-out con breaker

**Archivos:**
- Modificar: `backend/src/modules/integracion/notificador-checkin.ts` (fetch ~línea 100; `reintentarPendientes`), `backend/src/modules/integracion/notificador-checkout.ts` (fetch ~línea 63; `reintentarPendientes`)
- Prueba: `notificador-checkin.spec.ts`, `notificador-checkout.spec.ts`

**Interfaces:**
- Consume: `resilienciaBooking` (Tarea 1).
- Produce: sin cambios de firma.

- [ ] **Paso 1: pruebas que fallan** en ambos specs:
  - «`reintentarPendientes` devuelve 0 sin consultar la BD cuando el breaker está abierto» (la consulta SQL no se ejecuta; no se gastan intentos).
  - «un 5xx de Booking cuenta como fallo del breaker; un 4xx definitivo no».
- [ ] **Paso 2:** `npm test -- integracion` → FALLA.
- [ ] **Paso 3:** envolver el `fetch` con `resilienciaBooking.ejecutar(..., { esFallo: (r) => r.status >= 500 || r.status === 408 || r.status === 429 })`; capturar `esCircuitoAbierto`/`esBulkheadLleno` en el mismo `catch` que ya llena `detalle` (estado 0, no definitivo). Al inicio de cada `reintentarPendientes`: `if (resilienciaBooking.abierto) return 0;`.
- [ ] **Paso 4:** `npm test -- integracion && npm run lint` → PASA.
- [ ] **Paso 5:** pedir OK y commit `feat(integracion): check-in y check-out pasan por el breaker de Booking`.

### Tarea 4: Timeout de publicación a RabbitMQ

**Archivos:**
- Modificar: `backend/src/modules/jobs/bus-eventos.ts` (`publicar`, ~líneas 112-135)
- Prueba: `backend/src/modules/jobs/bus-eventos.spec.ts`

**Interfaces:**
- Produce: `publicar(evento): Promise<void>` rechaza con `Error('RabbitMQ no confirmó la publicación en <n> ms')` si el broker no confirma en `AMQP_PUBLICACION_TIMEOUT_MS` (default 5000; inválido → default). El modo en memoria no cambia.

- [ ] **Paso 1: prueba que falla:** canal falso cuyo `publish` nunca invoca su callback → `publicar` rechaza con ese mensaje al avanzar el reloj falso; con callback inmediato resuelve; el modo en memoria sigue sin timeout.
- [ ] **Paso 2:** `npm test -- bus-eventos` → FALLA.
- [ ] **Paso 3:** competir la promesa de confirmación con un temporizador (limpiarlo siempre) en `publicar`.
- [ ] **Paso 4:** `npm test -- bus-eventos && npm run lint` → PASA.
- [ ] **Paso 5:** pedir OK y commit `feat(bus): timeout en la publicación a RabbitMQ`.

### Tarea 5: Evidencia, decisión y verificación final

**Archivos:**
- Crear: `scripts/evidencia-reto3/04-breaker.cjs` (seguir `lib.cjs` y los scripts `03-*` existentes: se niega a correr si la URL no es `localhost`)
- Crear: `docs/evidencias/pendiente-04-medicion.md` (qué correr y qué comparar)
- Modificar: `docs/DECISIONES.md` (decisión: cockatiel; umbrales iniciales; dos desviaciones del diseño; si se usó `ConsecutiveBreaker`, por qué)

- [ ] **Paso 1:** escribir el script: con Booking simulado caído (puerto 4310), publicar K eventos de stock y contar las llamadas que **llegan** al simulador; el «antes» es la rama `feature/resiliencia` y el «después» esta rama. Resultado esperado: llamadas por evento muy por debajo de las 18 del #3 una vez abierto el breaker.
- [ ] **Paso 2:** `cd backend && npm run lint && npm test && npm run build && npm run contract:check && npm run gateway:check && npm run test:roles` → todo en verde (ninguna ruta cambió).
- [ ] **Paso 3:** `git diff --stat feature/resiliencia -- backend/contracts backend/src/**/*.controller.ts` → vacío.
- [ ] **Paso 4:** pedir OK y commit `docs(evidencia): script de medición y decisión del hallazgo 4`. La estudiante corre el script en su PC con `posada_evid_db` y `posada_evid_rabbit`.
