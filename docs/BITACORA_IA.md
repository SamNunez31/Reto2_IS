# Bitácora de uso de IA (Reto 3)

Una sección por fase. Los apartados "Qué acepté", "Qué rechacé o corregí" y "Qué verifiqué yo" los completa la persona, no la IA.

## Fase 0 — 2026-11-28

### Qué propuso la IA
- Línea base: resumen del repositorio, esta bitácora, `docs/PREGUNTAS_DOCENTE.md` y `docs/DECISIONES.md` en la rama `chore/baseline-reto3`.
- Como no existe un subagente `lector`, usar un agente de solo lectura con modelo Haiku en su lugar.
- Leer `CLAUDE.md` desde la rama `rediseno-frontend` (`git show`), porque no está en la rama de trabajo.

### Qué acepté y por qué


### Qué rechacé o corregí y por qué


### Qué verifiqué yo con mis ojos


### Qué quedó como hipótesis no probada
- La causa de la regresión del ingress internal en Azure Container Apps no está demostrada.
- El estado actual del ingress en Azure no se consultó: el script del repo todavía declara `internal` para los 4 servicios.
- `CLAUDE.md` (rama `rediseno-frontend`) tiene datos que parecen desactualizados: scripts SQL hasta el 09 (ya existe el 10) y contenedor `booking_db_container` (el compose define `posada_reto2_db`).
