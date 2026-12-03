# Rutas reales de la API para la app Flutter (Reto 3, §2.1)

Vertical ALOJAMIENTOS (Posada EC). Obtenido **leyendo** el código de `backend/` y `database/` en la rama `feature/flutter-app`. No se ejecutó ninguna petición contra la API.

**URL base (`--dart-define=API_URL=...`):**
`https://posada-gateway.thankfulglacier-a27c5a77.northcentralus.azurecontainerapps.io/api/v1`
(tomada de `frontend/src/environments/environment.ts`).

## 1. Tabla §2.1

"Envuelta" = `{status:"success", message, data}`. "Contrato" = `{request_id, data, ...}`. "Plana" = el objeto directamente.

| Función | Método y ruta (tras `/api/v1`) | Auth | Cabeceras propias | Body / query | Respuesta de éxito |
| :-- | :-- | :-- | :-- | :-- | :-- |
| Opciones (ciudades, tipos) | `POST /constants` | pública | — | `{constants?:["cities","accommodation_types",...]}` | 200 contrato: `{request_id, data:{cities:[...], ...}}` |
| Catálogo / listado | `POST /details` | pública | — | `{extras:["photos"], rows?, page?, city?}` | 200 contrato: `{request_id, data:[Detalle], next_page}` |
| Búsqueda con fechas | `POST /search` | pública | **`X-Device-Fingerprint`** | `{booker, checkin, checkout, guests, city?, ...}` | 200 contrato: `{request_id, data:[{id,url}], next_page}` |
| Detalle | `POST /details` | pública | — | `{accommodations:[id], extras:[...]}` | 200 contrato: `data[0]` |
| Disponibilidad y precio | `POST /availability` | pública | — | `{accommodation, booker, checkin, checkout, guests}` | 200 contrato: `{request_id, data:{id, currency, products:[...], url}}` |
| Reserva, paso 1 | `POST /orders/preview` | JWT (`alojamientos:read`) | `Authorization` | `{accommodation_id, product_id, guests}` | 200 contrato: `{request_id, data:{order_preview_id, total_price, currency}}` |
| Reserva, paso 2 | `POST /orders/create` | JWT (`alojamientos:book`) | `Authorization`, **`Idempotency-Key`** | `{order_preview_id, payment_method?, payment_reference, customer_details}` | **201 plana**: `OrderDetail` |
| Mis reservas | `GET /me/orders` | JWT | `Authorization` | query `limit` (1–100, def. 20), `offset` | 200 **envuelta**: `data:{items:[MiOrden], total, limit, offset}` |
| Detalle de reserva | `GET /orders/{orderId}` | JWT (`alojamientos:read`) | `Authorization` | — | 200 plana: `OrderDetail` |
| Previsualizar cancelación | `GET /orders/{id}/cancel-preview` | JWT | `Authorization` | — | 200 **envuelta**: `data:Liquidacion` |
| Cancelar | `POST /orders/{orderId}/cancel` | JWT (`alojamientos:cancel`) | `Authorization`, **`Idempotency-Key`** | sin body | 200 plana: `{order_id, status:"CANCELLED", penalty, refund, currency}` |
| Registro | `POST /auth/register` | pública | — | `{email, password, nombres, apellidos, telefono?, tipo_documento?, numero_documento?}` | 201 **envuelta**: `data:Sesion` |
| Login | `POST /auth/login` | pública | — | `{email, password}` | 200 **envuelta**: `data:Sesion` |
| Perfil (opcional) | `GET /me`, `PATCH /me` | JWT | `Authorization` | ver §3.5 | 200 envuelta: `data:Perfil` |

Todas las peticiones: `Content-Type` y `Accept: application/json`. `X-Correlation-Id` es opcional (4–64 caracteres `[A-Za-z0-9._:-]`) y se devuelve en la respuesta.

## 2. Cabeceras

| Cabecera | Dónde | Regla |
| :-- | :-- | :-- |
| `Authorization: Bearer <jwt>` | rutas con JWT | sin ella o vencida: 401 |
| `X-Device-Fingerprint` | **obligatoria solo en `POST /search`** | texto de 1 a 200 caracteres; el web genera un UUID por dispositivo y lo guarda |
| `Idempotency-Key` | `orders/create`, `orders/{id}/cancel` (y `modify`) | formato UUID; sin ella: 400 |

Comportamiento de `Idempotency-Key` (`common/idempotencia/idempotencia.interceptor.ts`):

- Misma clave y mismo body: devuelve la respuesta guardada, con `Idempotent-Replayed: true`.
- Misma clave y otro body: 409. Clave aún en proceso: 409 con `Retry-After: 1`.
- **Los errores 4xx también se guardan.** Tras un 402 o un 409 de precio o disponibilidad hay que usar **clave nueva** (y preview nuevo).
- Un 5xx libera la clave. Ante timeout, error de red o 5xx se **reutiliza** la misma clave.

## 3. Formas exactas

### 3.1 Objetos comunes de la petición

- `booker`: `{country:"ec", platform:"android"}` (obligatorios; `country` solo admite `ec`).
- `guests`: `{number_of_adults:1..30, number_of_rooms:1..20, children?:[edades 0..17]}`. `children` es una lista de **edades**, no un contador.
- `checkin`, `checkout`: `YYYY-MM-DD`. Entrada desde hoy (hora de Ecuador), de 1 a 90 noches.
- `currency?`: solo `"USD"`.
- **Cualquier campo no declarado da 400** (`forbidNonWhitelisted`).

`POST /search` admite además `city`, `province`, `accommodation_type`, `max_price`, `min_stars`, `sort_by` (`relevancia|precio_asc|precio_desc|calificacion`), `rows` (10–100), `page`. Solo devuelve `id` y `url`: para pintar tarjetas hay que pedir `/details` con esos ids.

### 3.2 `Detalle` (`POST /details`)

Siempre: `id` (entero), `name`, `type`, `url`, `country`, `city{id,name,province}`, `location{address,latitude,longitude}`, `stars` (puede ser null), `rating{score|null, reviews}`, `price_from` (puede ser null), `currency`, `cover_photo` (puede ser null).

Según `extras`:

- `description` → `description`
- `photos` → `[{url, order, cover}]`
- `facilities` → `[{id, name, category}]`
- `rooms` → `[{name, max_occupancy, bedrooms, beds, bathrooms, quantity, base_price_per_night}]` (sin `id`; no sirve para reservar)
- `policies` → `{cancellation:{name, description, rules:[{hours_before, penalty_percent}]}, checkin_from, checkout_until, min_nights, max_nights, booking_mode, house_rules}`

### 3.3 Productos (`POST /availability`)

`products[]`: `{id, name, max_occupancy, available_rooms, nights, price:{base, service_fee, taxes, cleaning_fee, total}, cancellation_policy}`

- `id` es opaco y ya incluye las fechas. Es el `product_id` del preview.
- `products: []` significa sin cupo para esas fechas y huéspedes.
- Alojamiento inexistente o no publicado: 404.

### 3.4 Reserva

**Preview.** El precio queda congelado 15 minutos.

**Create.** Ejemplo con tarjeta simulada:

```json
{
  "order_preview_id": "<uuid>",
  "payment_method": "CARD",
  "payment_reference": "PAY-ABC123",
  "customer_details": { "first_name": "...", "last_name": "...", "email": "..." }
}
```

- `customer_details` se envía siempre (puede llevar solo nombre, apellido y correo). Para factura admite `document_type` (`CEDULA|RUC|PASAPORTE|CONSUMIDOR_FINAL`), `document_number`, `business_name`.
- `payment_method:"CASH"` omite `payment_reference`; el pago queda `PENDIENTE`.
- `payment_reference` debe cumplir `^PAY-[A-Z0-9]{6,}$`. Las que empiezan por `PAY-DECLINED` dan 402.
- No hace falta completar el perfil antes de reservar. Un usuario ADMIN no puede reservar.

**`OrderDetail`** (plana):

```
order_id, locator ("BK-XXXXXXXX"), status ("CONFIRMED"|"PENDING"|"CANCELLED"),
accommodation_details { id, name, checkin, checkout, guests, units:[{name,quantity}], url },
total_price, currency, creation_date,
_links { self, modify?, cancel? }
```

**`MiOrden`** (`/me/orders`) = `OrderDetail` + `estado_interno` (`PENDIENTE|CONFIRMADA|CANCELADA|RECHAZADA|EXPIRADA|COMPLETADA`), `portada`, `tiene_resena`, `metodo_pago` (`TARJETA|EFECTIVO|null`), `estado_pago` (`PENDIENTE|APROBADO|null`). Orden: más recientes primero.

El código para el QR del voucher es `locator`.

### 3.5 Sesión y perfil

- `Sesion`: `{access_token, token_type:"Bearer", expires_in:"30m", scope, user:{id, email, nombres, apellidos, rol, es_anfitrion}}`. `expires_in` es **texto**. No hay refresh token: a los 30 minutos se vuelve a iniciar sesión.
- Contraseña de registro: 8–72 caracteres con minúscula, mayúscula y número. Nombres y apellidos: 2–80, solo letras. Teléfono: formato de Ecuador.
- `Perfil`: `{id, email, nombres, apellidos, telefono, tipo_documento, numero_documento, razon_social, rol, es_anfitrion, created_at}`.

### 3.6 Cancelación

`Liquidacion`: `{order_id, simulada, horas_anticipacion, porcentaje_aplicado, penalty, refund, currency}`. No modifica nada.

**El backend no bloquea la cancelación por plazo.** Se puede cancelar mientras la reserva esté `PENDIENTE` o `CONFIRMADA` (es decir, mientras venga `_links.cancel`). El plazo solo cambia la penalidad:

| Política | Sin penalidad | 50 % | 100 % |
| :-- | :-- | :-- | :-- |
| FLEXIBLE | ≥ 48 h | 24–48 h | < 24 h |
| MODERADA | ≥ 120 h | 48–120 h | < 48 h |
| NO_REEMBOLSABLE | — | — | siempre |

(Datos iniciales de `database/01_esquema.sql`; los tramos vigentes llegan en `policies` y `cancellation_policy`.)

### 3.7 Valores permitidos en el pago

| Campo | Valores | Regla |
| :-- | :-- | :-- |
| `payment_method` | `CARD`, `CASH`, o ausente | ausente equivale a `CARD`; otro valor: 400 `VALIDATION_FAILED` |
| `payment_reference` con `CARD` | `PAY-` + al menos 6 caracteres `A-Z` o `0-9`, máximo 60 en total | obligatoria; formato inválido: 400 `PAYMENT_REFERENCE_INVALID` |
| `payment_reference` = `PAY-DECLINED...` | simula rechazo | 402 `PAYMENT_NOT_AUTHORIZED` (la web usa `PAY-DECLINED` + `NSF` opcional + sufijo) |
| `payment_reference` con `CASH` | no se envía | la reserva queda confirmada y el pago `PENDIENTE` |

El pago es **simulado**: al backend solo viaja la referencia, nunca datos de tarjeta.

## 4. Errores y límites

`application/problem+json`: `{type, title, status, detail?, code, invalidParams?:[{name, reason}]}`.

| HTTP | `code` | Cuándo |
| :-- | :-- | :-- |
| 400 | `VALIDATION_FAILED`, `PAYMENT_REFERENCE_INVALID` | datos o cabeceras inválidos |
| 401 | `VALIDATION_FAILED` | sin sesión, vencida o credenciales erróneas |
| 402 | `PAYMENT_NOT_AUTHORIZED` | pago simulado rechazado |
| 403 | `VALIDATION_FAILED` y similares | rol o scope sin permiso, reserva propia |
| 404 | `VALIDATION_FAILED` | no existe o no es tuya |
| 409 | `ROOM_NO_LONGER_AVAILABLE`, `PRICE_CHANGED` (también preview vencido), `CANCELLATION_NOT_ALLOWED`, `VALIDATION_FAILED` (reserva duplicada o idempotencia) | conflicto |
| 429 | `RATE_LIMIT_EXCEEDED` | con `Retry-After` |

Límites: backend 100 peticiones/min por IP; login y registro 5/min; gateway Kong 240/min por IP.

CORS solo permite los orígenes configurados en el servidor: `flutter run -d chrome` probablemente falle. Probar en Android. No se toca el backend.

## 5. Diferencias con la guía (aprobadas)

Ajustes acordados para la app:

- Tras un 4xx de reserva (`PRICE_CHANGED`, `ROOM_NO_LONGER_AVAILABLE`, etc.): **preview nuevo y clave nueva**. Tras timeout, error de red o 5xx: la misma clave.
- El QR del voucher usa el `locator` devuelto por el backend.
- `X-Device-Fingerprint` se genera una vez y se guarda en `shared_preferences`.
- El catálogo usa `/details` con `rows` acotado (y paginación con `next_page`).

Propuestas aprobadas:

1. **Reservar son dos llamadas** (`preview` y `create`), no un único `POST`. Sigue siendo una reserva atómica; la `Idempotency-Key` va en `create`.
2. **Regla de 24 h.** La guía pide ocultar "Cancelar" si faltan menos de 24 h; el backend sí permite cancelar (con penalidad). Propuesta: mostrar el botón cuando venga `_links.cancel` y enseñar penalidad y reembolso con `cancel-preview` antes de confirmar.
3. **Catálogo.** `/search` exige fechas y huéspedes y solo devuelve ids. Propuesta: catálogo inicial con `/details` sin `accommodations` (todos los publicados, así aparece lo recién creado) y `/search` cuando el usuario filtre por fechas.
4. **Login obligatorio** para reservar y ver reservas; no hay consulta por correo. La app necesita pantallas de login y registro, que la navegación mínima de la guía no menciona.
5. **Rutas.** Los `/catalogo` y `/reservas` de la guía no existen; se usan las de §1.

## 6. Sin verificar

- No se llamó a la API desplegada: ni disponibilidad, ni que producción coincida con este código.
- No se comprobó qué migraciones de `database/` están aplicadas en la base de producción.
- Variables de entorno de producción (`CORS_ORIGINS`, `API_PUBLIC_URL`, etc.) no leídas. Usar las rutas de §1 en vez de las URLs de `_links`.
- Qué IP ve el límite por IP del backend detrás del gateway.
