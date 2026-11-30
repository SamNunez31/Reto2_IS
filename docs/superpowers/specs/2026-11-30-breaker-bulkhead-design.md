# Diseño corto — Hallazgo #4: circuit breaker, bulkhead y jitter hacia Booking

Fecha: 2026-11-30 · Rama: `feature/resiliencia-breaker` (desde `feature/resiliencia`, `56c4ae3`) · Estado: aprobado por la estudiante en conversación (librería `cockatiel` elegida por ella).

## Intención
Con Booking caído, cada evento de stock genera hasta 18 llamadas (hallazgo #3) y los jobs de check-in y check-out siguen golpeándolo. Se busca que Booking caído deje de recibir tráfico inútil, sin perder eventos y sin cambiar ningún contrato (S15, `RETO3_AUDITORIA.md` C.1).

## Alcance
- Un **circuit breaker compartido para Booking** (cockatiel): abre por porcentaje de fallos en una ventana corta y pasa a half-open tras un tiempo.
- Un **bulkhead global** de envíos simultáneos a Booking.
- **Jitter** en los reintentos de stock, check-in y check-out.
- **Timeout** en la publicación a RabbitMQ (`bus-eventos.ts`).
- Con el breaker abierto, el envío de stock falla al instante con el mismo error recuperable de hoy: el bus sigue reintentando y enviando a `q.posada.stock.dlq`. Los jobs de check-in y check-out saltan el ciclo sin gastar intentos (decisión mía, a confirmar).
- Umbrales y tiempos por variables de entorno (valores iniciales propuestos por mí; se calibran con la medición).

## Fuera de alcance
- `POST /host/orders/sync` (espera la respuesta del docente).
- `statement_timeout` de la BD (afecta a todas las rutas; decisión aparte).
- Cualquier cambio de rutas, respuestas, forma de eventos o SQL.

## Restricciones
Cambios aditivos y retrocompatibles; código y commits en español; sin push; `.env` fuera de Git; sin Docker en este entorno: la medición con contenedores la corre la estudiante.

## Alternativas consideradas
1. **cockatiel (elegida)**: patrón conocido del libro (S15), menos código propio que defender.
2. Código propio (~80 líneas): sin dependencia nueva, pero más para probar y defender.
3. Configurarlo en Kong: no cubre las llamadas del worker ni de los jobs hacia Booking.

## Qué queda al implementador
Nombres de variables de entorno, valores por defecto, ubicación del módulo (`common/resiliencia/`) y forma de las pruebas con reloj falso.

## Evidencia esperada
Pruebas unitarias (breaker abre, half-open, cierra; bulkhead limita; jitter acotado) y un script de medición antes/después para correr en local con `posada_evid_db` y `posada_evid_rabbit`.
