# Acciones pendientes — Reto 3 (entrega y defensa: 7-dic-2026)

Estado al 30-nov-2026. Rama de trabajo: `feature/interop-accept` (cadena: resiliencia → breaker → outbox-dlq → moneda-eventos → correlacion → interop-accept). Todo está en commits locales; **nada se ha subido (push)**.

## A. Código que falta (lo hago yo)

| # | Pendiente | Nota |
|---|---|---|
| 1 | Job de ETL/reporte con evento `pipeline.completado` y fallback `degradado` | **Bloqueado:** no encuentro el enunciado exacto (campos del evento, qué reporte, cuándo se considera degradado). Necesito el texto del Reto 3 (RDA3) de esa sección. |
| 2 | Decisión `SERVICE_API_KEY` / ingress (D-01) | Define cómo se protege la llamada entre servicios. |
| 3 | Métricas de outbox y colas más allá de los gauges actuales | Hoy los gauges son por proceso y solo los llena `integration`. |
| 4 | Pruebas Jest + Pact en CI | Falta correr `npm run pact:verificar` (nunca se ejecutó). |
| 5 | Congelar el backend: etiqueta `reto3-backend-freeze` y `docs/openapi-freeze.json` | Después de cerrar todo lo anterior. |
| 6 | Revisión independiente de los frentes moneda, correlación e interop | Ofrecida, no hecha. |
| 7 | Mejora de diseño en Flutter | Va después de las adaptaciones del Reto 3. |

## B. Lo que tienes que hacer tú

1. **Medición con Docker del breaker (#4):** `node scripts/evidencia-reto3/04-breaker.cjs antes` y luego `despues`. Nunca se ejecutó; sin esto no hay evidencia propia.
2. **Aplicar las migraciones SQL** en Docker y en Supabase **antes de desplegar**, en este orden: `migracion_outbox_tope.sql`, `migracion_moneda_eventos.sql` (opcional), `migracion_traza_eventos.sql`. Son idempotentes y transaccionales. Solo se probaron en PGlite, nunca en Supabase.
3. **Correr `npm ci && npm test` en tu máquina** antes de cualquier push (yo lo probé en una copia, no en tu entorno).
4. **Hacer push** de la cadena de ramas cuando decidas (yo no hice ninguno).
5. **Game day:** ejecutar `docs/GAMEDAY.md` (aún por escribir) y guardar tus capturas.
6. **Despliegue en Azure:** reservar el viernes 4-dic como día de margen.
7. **Enviar `docs/PREGUNTAS_DOCENTE.md`** al docente. Prioridad: ¿se aceptan cambios aditivos con el backend congelado?, sincronización, librería del circuit breaker.
8. **`docs/BITACORA_IA.md` con tus propias palabras** (Criterio 3, 20 %): qué decidiste tú, qué rechazaste de lo que propuso la IA y por qué. Yo no puedo escribirla por ti.
9. **Capturas de cierre del Reto 2.**

## C. Entregables por escribir

- Informe final (≥ 30 páginas).
- Simulacro de defensa (11 preguntas).
- `docs/GAMEDAY.md`.

## D. Sin verificar (decirlo así en la defensa)

- Comportamiento real de RabbitMQ, Supabase y Booking: solo hay pruebas unitarias y PGlite.
- Las rutas con `Accept: application/ld+json` no se probaron contra un servidor levantado.
- Los valores de `reason` que acepta Booking están por confirmar con ellos.
- Alerta de DLQ/outbox: solo emite log; la regla de Azure Monitor no se creó.
- Hallazgos de la auditoría B.13 sin comprobar: estado del ingress en Azure, `METRICS_TOKEN`, tasa municipal 0 vs USD 2,00, regla de cancelación de 24 h.

## E. Límites conocidos ya documentados

Orden no garantizado entre eventos de una misma reserva mientras uno falla; el aviso de check-in usa un id de correlación sintético; Angular no envía `X-Correlation-Id`; sin OpenTelemetry; sin purga de DLQ ni reproceso mensaje a mensaje. Detalle en `docs/DECISIONES.md` (D-05 a D-08).
