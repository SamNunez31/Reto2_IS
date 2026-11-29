# Posada EC · App móvil (Reto 3)

Cliente Flutter para huéspedes. Solo consume la API ya desplegada; no modifica el backend.
Probado con Flutter 3.50.1.

## Ejecutar

Desde `mobile_flutter/` (un comando por línea):

```powershell
flutter pub get
```

```powershell
flutter run --dart-define=API_URL=https://posada-gateway.thankfulglacier-a27c5a77.northcentralus.azurecontainerapps.io/api/v1
```

`API_URL` incluye `/api/v1`. Sin `--dart-define` se usa esa misma URL (`lib/config/api_config.dart`).
Usar emulador o celular Android: en Chrome, CORS puede bloquear las peticiones.

## Verificar y compilar el APK

```powershell
flutter analyze
```

```powershell
flutter test
```

```powershell
flutter build apk --release --dart-define=API_URL=https://posada-gateway.thankfulglacier-a27c5a77.northcentralus.azurecontainerapps.io/api/v1
```

El APK queda en `build/app/outputs/flutter-apk/app-release.apk`.

## Rutas que usa la app (tras `/api/v1`)

| Función | Ruta | Sesión |
| :-- | :-- | :-- |
| Catálogo y detalle | `POST /details` | no |
| Disponibilidad y precio | `POST /availability` | no |
| Registro e inicio de sesión | `POST /auth/register`, `POST /auth/login` | no |
| Reserva, paso 1 | `POST /orders/preview` | sí |
| Reserva, paso 2 | `POST /orders/create` (con `Idempotency-Key`) | sí |
| Mis reservas | `GET /me/orders` | sí |
| Previsualizar cancelación | `GET /orders/{id}/cancel-preview` | sí |
| Cancelar | `POST /orders/{id}/cancel` (con `Idempotency-Key`) | sí |

Cuerpos, respuestas y errores: [docs/FLUTTER_RUTAS.md](../docs/FLUTTER_RUTAS.md).

## Diferencias con la guía

- **Cancelación sin regla fija de 24 h.** El botón aparece cuando el backend envía `_links.cancel`.
  Antes de confirmar se muestran penalidad y reembolso con `cancel-preview`: el backend permite
  cancelar a última hora y cobra según la política del alojamiento.
- **Catálogo con `/details`, no `/search`.** `/search` exige fechas y devuelve solo ids. `/details`
  lista todo lo publicado (100 por página, con "Cargar más"). No hay filtro por fechas en el catálogo.
- **Reservar son dos llamadas:** `preview` (congela el precio 15 minutos) y `create`.
- **`Idempotency-Key`:**
  - Timeout, error de red o 5xx: se reutiliza la misma clave.
  - 4xx definitivo (`PRICE_CHANGED`, `ROOM_NO_LONGER_AVAILABLE`, etc.): preview y clave nuevos,
    porque el backend guarda ese error bajo la clave.
  - Excepciones que conservan la clave: 401, 429 y "la petición aún se está procesando".
  - Si el usuario cambia los datos: clave nueva con el mismo preview.
- **Cuentas ADMIN rechazadas:** la app es solo para huéspedes.
- **Firma de depuración:** el APK de release usa la clave de depuración de la plantilla. Sirve para
  instalarlo y entregarlo, no para publicarlo en Play Store.
- **Dependencias:** `material_ui` (en este SDK `package:flutter/material.dart` está obsoleto) e
  `intl ^0.20.3`.
- **Login obligatorio** solo al reservar o abrir "Mis Reservas".

## Límites conocidos

- Se eligen adultos y habitaciones; no niños.
- "Mis reservas" muestra hasta 100.
- La sesión dura 30 minutos y no se renueva.
