# Acciones pendientes — Reto 3 (entrega y defensa: 7-dic-2026)

Estado al 30-nov-2026. Rama de trabajo: `feature/pipeline-reporte` (cadena: resiliencia → breaker → outbox-dlq → moneda-eventos → correlacion → interop-accept → pipeline-reporte). Todo está en commits locales; **nada se ha subido (push)**.

## A. Código que falta (lo hago yo)

| # | Pendiente | Nota |
|---|---|---|
| 1 | ~~Job de ETL con `pipeline.reporte.completado` y fallback `degradado`~~ | **Hecho** (D-09, D-10, `docs/PIPELINE.md`). Falta ejecutarlo contra la API real y exponer el reporte como endpoint. |
| 1b | ~~`docs/GAMEDAY.md`~~ | **Escrito**; tú lo ejecutas (comandos sin probar). |
| 2 | ~~Decisión `SERVICE_API_KEY` / ingress (D-01)~~ | **Hecho en código:** secreto compartido `GATEWAY_SHARED_SECRET` (`docs/SEGURIDAD.md` §5). Falta desplegarlo en Azure siguiendo el orden de ese apartado. |
| 3 | Métricas de outbox y colas más allá de los gauges actuales | Hoy los gauges son por proceso y solo los llena `integration`. |
| 4 | Pruebas Jest + Pact en CI | Falta correr `npm run pact:verificar` (nunca se ejecutó). |
| 5 | Congelar el backend: etiqueta `reto3-backend-freeze` y `docs/openapi-freeze.json` | Después de cerrar todo lo anterior. |
| 6 | Revisión independiente de los frentes moneda, correlación e interop | Ofrecida, no hecha. |
| 7 | Mejora de diseño en Flutter | Va después de las adaptaciones del Reto 3. |

## B. Lo que tienes que hacer tú

1. **Medición con Docker del breaker (#4):** `node scripts/evidencia-reto3/04-breaker.cjs antes` y luego `despues`. Nunca se ejecutó; sin esto no hay evidencia propia.
2. **Aplicar las migraciones SQL** en Docker y en Supabase **antes de desplegar**, en este orden: `migracion_outbox_tope.sql`, `migracion_moneda_eventos.sql` (opcional), `migracion_traza_eventos.sql`, `migracion_pipeline_reporte.sql` (solo si vas a usar el pipeline). Son idempotentes y transaccionales. Solo se probaron en PGlite, nunca en Supabase.
3. **Correr `npm ci && npm test` en tu máquina** antes de cualquier push (yo lo probé en una copia, no en tu entorno).
4. **Hacer push** de la cadena de ramas cuando decidas (yo no hice ninguno).
5. **Game day:** ejecutar `docs/GAMEDAY.md` y guardar tus capturas.
6. **Despliegue en Azure:** reservar el viernes 4-dic como día de margen.
7. **Enviar `docs/PREGUNTAS_DOCENTE.md`** al docente. Prioridad: ¿se aceptan cambios aditivos con el backend congelado?, sincronización, librería del circuit breaker.
8. **`docs/BITACORA_IA.md` con tus propias palabras** (Criterio 3, 20 %): qué decidiste tú, qué rechazaste de lo que propuso la IA y por qué. Yo no puedo escribirla por ti.
9. **Capturas de cierre del Reto 2.**

10. **Probar el pipeline contra la API desplegada:** `npm run pipeline:reporte` con `PIPELINE_API_BASE`, `PIPELINE_API_TOKEN` y `DATABASE_URL`; revisar `pipeline_ocupacion`, `pipeline_dead_letter` y el evento en RabbitMQ. Guarda capturas.
11. **Probar el fallback:** con el backend local, detener Postgres (`docker stop posada_reto2_db`) después de una consulta de catálogo y repetirla: debe volver con `degradado: true`; sin consulta previa, 503. Guarda capturas.
12. **Verificar el cupo hacia Booking (D-11):** con Docker, reservar una habitación, hacer check-out anticipado y marcar otra `EN_PREPARACION`; comparar `available_units` enviado (`npm run stock:falso`) con `fn_cupo_unidad`. Guarda capturas del antes (rama anterior) y el después.

13. **Seguridad (`docs/SEGURIDAD.md` §4):** comprobar ingress real en Azure, `/metrics`, variables de producción y `gitleaks`; decidir D-01 (A, B o C) y avisarme para aplicarla.
14. **Pact en CI:** el job `pact` de `.github/workflows/ci.yml` no se probó en GitHub (`continue-on-error`). Tras el primer push revisa si corre verde y, si es así, quita `continue-on-error`.

## C. Entregables por escribir

- Informe final (≥ 30 páginas).
- Simulacro de defensa (11 preguntas).

## D. Sin verificar (decirlo así en la defensa)

- Comportamiento real de RabbitMQ, Supabase y Booking: solo hay pruebas unitarias y PGlite.
- Las rutas con `Accept: application/ld+json` no se probaron contra un servidor levantado.
- Los valores de `reason` que acepta Booking están por confirmar con ellos.
- Pipeline: probado con pruebas unitarias y SQL en PGlite; no contra la API desplegada ni Supabase.
- Fallback degradado: probado con servidor HTTP de prueba, no con una BD caída de verdad; la copia es por réplica (en memoria).
- Alerta de DLQ/outbox: solo emite log; la regla de Azure Monitor no se creó.
- Hallazgos de la auditoría B.13 sin comprobar: estado del ingress en Azure, `METRICS_TOKEN`, tasa municipal 0 vs USD 2,00, regla de cancelación de 24 h.

## E. Límites conocidos ya documentados

Orden no garantizado entre eventos de una misma reserva mientras uno falla; el aviso de check-in usa un id de correlación sintético; Angular no envía `X-Correlation-Id`; sin OpenTelemetry; sin purga de DLQ ni reproceso mensaje a mensaje. Detalle en `docs/DECISIONES.md` (D-05 a D-08).
