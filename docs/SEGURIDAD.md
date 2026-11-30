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

## 3. Propuesta para D-01 (ingress de los servicios) — SIN APLICAR

Problema: con ingress `external` cualquiera llega a un servicio saltándose Kong (límites de 240/min y 200 KB). El estado real en Azure no está verificado.

| Opción | Qué implica | Riesgo |
|---|---|---|
| A. Volver a ingress `internal` | Solo el gateway es público; el script ya lo hace así | La causa de la regresión no se demostró: puede volver a fallar |
| B. Secreto del gateway (recomendada si A no funciona) | Kong añade `X-Gateway-Key` (`request-transformer`) y un middleware del servicio lo exige (tiempo constante, salvo `/health`) | Cambia `kong.tmpl.yml` y requiere el secreto en 5 despliegues |
| C. Reutilizar `SERVICE_API_KEY` | — | **No recomendada:** es la llave de Booking, solo vale en `/api/v2` y mezclaría dos funciones |

Mi recomendación: probar A en un entorno aparte; si vuelve a fallar, B con un secreto nuevo (`GATEWAY_SHARED_SECRET`). Antes de decidir, registra la respuesta directa al servicio y por el gateway como evidencia (hallazgo 7 de la auditoría).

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
