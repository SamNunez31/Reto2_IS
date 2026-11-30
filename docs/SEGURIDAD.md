# Seguridad: revisión del Reto 3 (Fase 4)

Qué se revisó en el código, qué quedó propuesto y qué debes comprobar tú en Azure. Nada de lo propuesto está aplicado.

## 1. Rutas y protección (verificado en el código)

- `docs/INVENTARIO_RUTAS.md` se genera con `npm run rutas:inventario` desde los controladores y `rol-servicio.ts`: **103 rutas, todas con servicio dueño, ninguna de depuración**.
- `npm run rutas:check` falla si aparece una ruta sin dueño o con nombre de depuración (`debug`, `seed`, `reset`, `actuator`, etc.). Corre en CI.
- Rutas sin credenciales: las de catálogo y disponibilidad (lectura), `auth/*` (con límite de 5/min) y `health`. El detalle está en el inventario y en `RETO3_AUDITORIA.md` §A.
- Límite del inventario: lee los decoradores por texto. Una ruta registrada de forma dinámica (fuera de un `@Controller`) no aparecería.

## 2. Secretos (verificado en el repositorio, no en Azure)

- El único archivo `.env` versionado es `backend/.env.example`, sin valores.
- Búsqueda de asignaciones `password|secret|api_key|token = '…'` en código, scripts y YAML: sin coincidencias fuera de pruebas y contratos.
- `docker-compose*.yml` usa `postgres:postgres` y `llave-local-de-prueba` como valores por defecto de **desarrollo local**. Ojo: esa llave mide 21 caracteres y el guard exige 24 o más, así que en local la autenticación por `X-API-Key` falla hasta que definas una llave propia.
- En producción la app no arranca sin `JWT_SECRET` de 32+ caracteres ni `CORS_ORIGINS` (`config/entorno.ts`).
- **No revisado:** el historial de git. Corre `gitleaks detect` (o `git log -p | grep`) antes de publicar el repositorio.

## 3. D-01 (ingress de los servicios) — opción B implementada en código, pendiente de desplegar

Problema: con ingress `external` cualquiera llega a un servicio saltándose Kong (límites de 240/min y 200 KB). El estado real en Azure no está verificado.

| Opción | Qué implica | Riesgo |
|---|---|---|
| A. Volver a ingress `internal` | Solo el gateway es público; el script ya lo hace así | La causa de la regresión no se demostró: puede volver a fallar |
| B. Secreto del gateway (**implementada**, ver §5) | Kong añade `X-Gateway-Secret` (`request-transformer`) y `gateway-secreto.ts` lo exige en cada servicio (tiempo constante; exentas `/health` y `/metrics`, que tiene su propio token) | Cambia `kong.tmpl.yml` y requiere el secreto en el gateway y en los 4 servicios; el orden de despliegue importa (§5) |
| C. Reutilizar `SERVICE_API_KEY` | — | **No recomendada:** es la llave de Booking, solo vale en `/api/v2` y mezclaría dos funciones |

Decisión: B con un secreto nuevo (`GATEWAY_SHARED_SECRET`), que es independiente de la `SERVICE_API_KEY` de Booking. Con el secreto definido, un servicio alcanzado directamente (sin pasar por Kong) responde 401 `application/problem+json`; sin la variable no exige nada (desarrollo local y monolito) y con una de menos de 24 caracteres falla cerrado. Atiende el hallazgo 7 de la auditoría una vez desplegado, y es coherente con Zero Trust (cada servicio verifica de dónde viene la petición).

## 3.1 Evidencia propia: estado real del ingress (2026-11-30, Cloud Shell, grupo `rg-posada-reto2`)

`az containerapp list` mostró `external = True` en `posada-identity`, `posada-catalog`, `posada-reservations`, `posada-integration`, `posada-gateway` y `posada-alojamientos-api`. El worker no tiene ingress. Es decir, **los cuatro servicios están expuestos directamente**, como dice D-01, y el script de despliegue (`--ingress internal`) no refleja el estado real.

Prueba directa: `GET /api/v1/me/orders` sin token devolvió **401** tanto en `posada-reservations` (directo) como por `posada-gateway`. El servicio responde sin pasar por Kong, por lo que se saltan sus límites (240/min por IP y 200 KB). La autenticación sí se aplica en el servicio, así que no hay acceso sin credenciales a datos protegidos.

### Prueba de `internal` en `posada-integration` (2026-11-30, Cloud Shell)

1. Cambio de ingress a `internal` sin tocar el gateway: Azure devolvió `external: false` y el mismo `fqdn` de antes (sin `.internal.`). Por gateway, `GET /api/v1/webhooks` dio **404** con `via: kong` y `x-kong-upstream-latency: 2`, sin `x-service-name`; directo al servicio, 404 `{"error":"Not found"}` también sin `x-service-name`. El control (`posada-reservations` directo) dio 401 con `x-service-name: posada-reservations`. Conclusión: Kong llegó a Azure, pero no al servicio; el nombre público dejó de servir.
2. Segundo intento con `UPSTREAM_INTEGRATION=https://posada-integration.internal.<dominio>`: **404** tras 40 s y tras 70 s. Se revirtió solo y volvió a `OK` (401 con `x-service-name: posada-integration`).

Resultado: con esta configuración del entorno, `internal` no es alcanzable por el gateway ni con el nombre público ni con `.internal.`. La causa no está demostrada (no se probó el nombre corto `http://posada-integration` ni se revisó el tipo de entorno). La ruta de `integration` estuvo con 404 por el gateway unos minutos en cada intento.

## 4. Lo que tienes que comprobar tú

1. ~~Ingress real y llamada directa~~: hecho el 2026-11-30 (ver 3.1). Falta probar `internal` en un servicio (`posada-integration`) con reversión.
3. `METRICS_TOKEN` definido en los servicios; `/metrics` sin token debe dar 401.
4. `APP_ENV=production` y `NODE_ENV=production` en los cinco despliegues.
5. `gitleaks detect` sobre el repositorio.
6. Rotación de `SERVICE_API_KEY` ensayada (procedimiento H-09 de `BITACORA_RETO2.md`).

## 5. Secreto del gateway (`GATEWAY_SHARED_SECRET`): despliegue y verificación

**Qué cambió en el código:** `backend/src/common/middleware/gateway-secreto.ts` (probado en `gateway-secreto.spec.ts`, 7 casos), registrado en `main.ts` después de `/metrics` y de las métricas (los rechazos se cuentan); Kong añade `X-Gateway-Secret` a toda petición (`remove` antes de `add`, así un cliente no puede enviar el suyo); `gateway/entrypoint.sh` exige la variable; los composes y `desplegar-microservicios-azure.sh` la definen (en el script se genera con `openssl rand -hex 24` si no existe).

**Orden de despliegue en Azure (apps que ya existen).** Si los servicios exigen el secreto antes de que Kong lo envíe, todo devuelve 401. Por eso:

1. Construir y publicar la imagen nueva del backend y la del gateway (etiquetas nuevas; el servicio no exige nada mientras no tenga la variable).
2. Generar el secreto una vez (`openssl rand -hex 24`), sin guardarlo en el repositorio ni pegarlo en chats.
3. **Gateway primero:** `az containerapp secret set -n posada-gateway -g rg-posada-reto2 --secrets gateway-shared-secret=<valor>` y `az containerapp update -n posada-gateway -g rg-posada-reto2 --image <imagen-gateway-nueva> --set-env-vars GATEWAY_SHARED_SECRET=secretref:gateway-shared-secret`. A partir de aquí Kong envía la cabecera y los servicios aún no la exigen.
4. **Después, un servicio a la vez** (identity, catalog, reservations, integration): actualizar la imagen, `az containerapp secret set ... --secrets gateway-shared-secret=<valor>` y `az containerapp update ... --set-env-vars GATEWAY_SHARED_SECRET=secretref:gateway-shared-secret`. Comprobar cada uno antes de pasar al siguiente.
5. El worker de eventos no tiene entrada HTTP: no necesita el secreto.

**Verificación (guarda las salidas como evidencia):**

- Directo al servicio, sin cabecera: debe devolver 401 con `detail` "Este servicio solo atiende peticiones que llegan por el gateway." (cualquier ruta; ojo: otros 401 del servicio por falta de token tienen otro `detail`).
- Por el gateway, la misma ruta: el comportamiento de siempre (200 en rutas públicas, 401 de token en las protegidas).
- `GET /health` directo sigue respondiendo (exento a propósito).

**Reversión inmediata** (nueva revisión, sin tocar el gateway): `az containerapp update -n posada-<servicio> -g rg-posada-reto2 --remove-env-vars GATEWAY_SHARED_SECRET`. **Rotación:** mismo orden que el despliegue (gateway primero y luego los servicios); durante el cambio puede haber 401 breves.

**Límites:** el secreto protege contra llamadas que no pasan por Kong; no cifra el tráfico (ya va por HTTPS) ni sustituye la autenticación JWT de cada servicio. Quien obtenga el secreto puede saltarse a Kong, por eso va como secreto de Azure y se rota si se filtra.
### Estado desplegado (2026-11-30)

Se desplegó desde la rama `hotfix/secreto-gateway` (la 2.4.0 que ya estaba en producción más solo el secreto; la rama de trabajo incluye migraciones SQL sin aplicar y no se desplegó): imagen `posada-backend:2.4.1` en identity, catalog, reservations e integration, e imagen `posada-gateway:1.1.0`. El worker de eventos sigue en 2.4.0 (no recibe HTTP). Réplicas mínimas sin cambios.

Evidencia (Cloud Shell): directo a cada uno de los cuatro servicios, `GET /api/v1/search` respondió 401 con "Este servicio solo atiende peticiones que llegan por el gateway."; por el gateway, `/gateway/health`, `/health` y `/api/v2/alojamientos/health` dieron 200 y `/api/v1/me/orders`, `/api/v1/webhooks` y `/api/v1/me` respondieron 401 "Falta el token de acceso" (el de la propia autenticación, no el del secreto); `POST /api/v1/search` por el gateway llegó a la validación del servicio (400 por falta de `X-Device-Fingerprint`). Falta la prueba de extremo a extremo con login desde la app o el frontend.

Al desplegar la rama de trabajo completa, usar imágenes construidas desde ella con las mismas variables (`GATEWAY_SHARED_SECRET` ya está como secreto en el gateway y en los cuatro servicios).
