# Preguntas para el docente

## Auditoría Fase 1 (2026-11-28)

Contexto de cada pregunta en [`RETO3_AUDITORIA.md`](RETO3_AUDITORIA.md).

1. ¿Cuál es la rúbrica completa del Reto 3 (criterios, pesos y evidencias)? Solo conocemos que el Criterio 2 pesa 60 %.
2. En el Criterio 2, ¿se exige medir antes y después (latencia, errores, duplicados) o basta identificar y corregir?
3. ¿Se exigen JSON-LD, HAL o negociación por `Accept`, o basta con `_links` y JSON versionado por URL?
4. ¿Se puede cambiar el formato de dinero de v1 (número) o solo añadir campos como `currency`?
5. El contrato v2 indica tasa municipal de USD 2,00 y el código usa 0. ¿Cuál manda?
6. ¿Circuit breaker y bulkhead deben usar una librería, puede ser código propio o vale configurarlos en Kong?
7. ¿Se acepta ingress external con `SERVICE_API_KEY` en cada servicio, o hay que volver a ingress internal?
8. ¿Basta el `correlationId` de extremo a extremo o se exige `traceparent` / OpenTelemetry?
9. Para la DLQ, ¿se espera endpoint de reproceso con RBAC y alerta real, o basta el procedimiento documentado?
10. ¿Hay un mínimo de cobertura o de pruebas de contrato en CI?
11. ¿Qué endpoints consume la app Flutter y dónde está su código? ¿Forma parte de la evaluación?

## Hallazgo de moneda en tarifas (2026-11-30)

12. `GET /api/v2/alojamientos/{id}/habitaciones` devuelve `precioBaseNoche` sin moneda y el contrato no declara `currency`. Mantenemos el JSON por defecto igual al contrato y solo declaramos USD en las variantes JSON-LD/HAL. ¿Debe el contrato incluir la moneda por tarifa?

## Versión corta a enviar (2026-12-02)

Solo preguntas que afectan que el sistema funcione como se pide. Se descartan las demás (decididas en `DECISIONES.md`). La tasa municipal (pregunta 5 original) ya no se pregunta: ver D-12.

1. ¿Cuál es la rúbrica completa del Reto 3 (criterios, pesos y evidencias)?
2. ¿Se acepta ingress external con `SERVICE_API_KEY` en cada servicio, o debe ser internal detrás del gateway?
3. Para la DLQ, ¿se exige una alerta real (Azure Monitor) o basta endpoint de reproceso con RBAC, métrica, log de alerta y procedimiento documentado?
4. ¿La app Flutter forma parte de la evaluación y qué endpoints debe consumir?
5. Con el backend congelado, ¿se permiten cambios aditivos (campos o endpoints nuevos)?
