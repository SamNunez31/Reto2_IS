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

## 4. Lo que tienes que comprobar tú

1. `az containerapp show` de cada servicio: ¿ingress `internal` o `external`? Guarda la salida.
2. `curl` directo a un servicio (si es `external`) y por el gateway: compara y guarda ambas respuestas.
3. `METRICS_TOKEN` definido en los servicios; `/metrics` sin token debe dar 401.
4. `APP_ENV=production` y `NODE_ENV=production` en los cinco despliegues.
5. `gitleaks detect` sobre el repositorio.
6. Rotación de `SERVICE_API_KEY` ensayada (procedimiento H-09 de `BITACORA_RETO2.md`).
