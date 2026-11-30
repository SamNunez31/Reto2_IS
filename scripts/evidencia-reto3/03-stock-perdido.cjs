// Hallazgo #3: el consumidor de stock confirma (ack) antes de enviar a Booking, así que un fallo pierde
// la actualización; además, modificar una reserva no se envía. Fallo inyectado: Booking simulado lento y con 503.
const crypto = require('crypto');
const E = require('./lib.cjs');

const STOCK = ['q.posada.stock', 'q.posada.stock.retry', 'q.posada.stock.dlq'];
const estadoColas = () => {
  const q = E.colas();
  return STOCK.map((n) => `${n}=${q[n] ?? 'no existe'}`).join(' · ');
};
async function esperar(condicion, ms, que) {
  for (const fin = Date.now() + ms; Date.now() < fin; await E.dormir(250)) if (await condicion()) return;
  throw new Error(`Tiempo agotado esperando: ${que}`);
}
/** Espera a que dejen de llegar peticiones al Booking simulado durante `quieto` ms. */
const silencio = (booking, quieto = 8000) =>
  esperar(() => booking.recibidas.length > 0 && Date.now() - booking.recibidas.at(-1).t > quieto, 90_000, 'que Booking deje de recibir');

(async () => {
  const out = E.informe('antes-03-stock-perdido.md', 'Hallazgo #3: eventos de stock perdidos por ack anticipado');
  E.entornoNuevo();
  const c = await E.bd();
  // Las reservas semilla dejan eventos pendientes: se dan por publicados para medir solo las órdenes de esta prueba.
  await c.query(`UPDATE evento_outbox SET publicado_en = now() WHERE publicado_en IS NULL`);
  const booking = await E.bookingFalso({ estado: 503, demoraMs: 4000 });
  const back = await E.arrancarBackend({ STOCK_REST_URL: E.BOOKING, STOCK_REST_API_KEY: 'llave-local-de-evidencia' });
  const outbox = async (reservaId) => (await c.query(
    `SELECT tipo, publicado_en IS NOT NULL AS publicado FROM evento_outbox WHERE agregado_id = $1 ORDER BY id`, [reservaId])).rows;
  try {
    out.titulo('A. Booking responde 503 (tras 4 s)');
    const cuerpo = await E.prepararOrden(c, { desde: 40, noches: 2 });
    const r = await E.crearOrden(cuerpo);
    if (r.estado !== 201) throw new Error(`orders/create ${r.estado}: ${JSON.stringify(r.json)}`);
    await esperar(() => booking.recibidas.length > 0, 30_000, 'la primera petición de stock');
    const durante = estadoColas();
    const sinRespuesta = Date.now() - booking.recibidas[0].t < 4000;
    out.bloque([
      `orders/create: HTTP ${r.estado}`,
      `Booking acaba de recibir la 1.ª petición y aún no respondió (${sinRespuesta ? 'comprobado' : 'NO comprobado: la consulta tardó más de 4 s'})`,
      `Colas en ese instante: ${durante}`,
    ]);

    await silencio(booking);
    const intentos = booking.recibidas.length;
    out.escribir('\nTras agotarse los intentos:');
    out.bloque([
      `Peticiones recibidas por Booking: ${intentos} (2 noches × 3 intentos), todas respondidas con 503`,
      `Colas: ${estadoColas()}`,
      `Outbox: ${JSON.stringify(await outbox(r.json.orderId))}`,
      ...E.filtrarLogs(back.logs, 'stock_grpc_fallo'),
    ]);

    booking.modo.estado = 200;
    booking.modo.demoraMs = 0;
    await E.dormir(45_000);
    const reenvios = booking.recibidas.length - intentos;
    out.escribir('\nBooking vuelve a responder 200 y se espera 45 s (más de cuatro veces la espera de 10 s de la cola de reintento):');
    out.bloque([`Reenvíos recibidos: ${reenvios}`, `Colas: ${estadoColas()}`]);

    out.titulo('B. Booking sano: modificar las fechas de una reserva');
    const cuerpo2 = await E.prepararOrden(c, { desde: 60, noches: 2 });
    const antesCrear = booking.recibidas.length;
    const r2 = await E.crearOrden(cuerpo2);
    if (r2.estado !== 201) throw new Error(`orders/create ${r2.estado}: ${JSON.stringify(r2.json)}`);
    await esperar(() => booking.recibidas.length >= antesCrear + 2, 30_000, 'el stock de la creación');
    await E.dormir(3000);
    const trasCrear = booking.recibidas.length;
    const servicio = (await c.query(`SELECT huesped_id::text AS id FROM reserva WHERE id = $1`, [r2.json.orderId])).rows[0].id;
    const jwt = E.token(servicio, 'USUARIO', 'alojamientos:read alojamientos:book');
    const mod = await E.api('POST', `/api/v1/orders/${r2.json.orderId}/modify`, {
      cuerpo: { checkin: E.fecha(70), checkout: E.fecha(72) },
      cabeceras: { authorization: `Bearer ${jwt}`, 'idempotency-key': crypto.randomUUID() },
    });
    if (mod.estado !== 200) throw new Error(`modify ${mod.estado}: ${JSON.stringify(mod.json)}`);
    await E.dormir(20_000);
    const trasModificar = booking.recibidas.length - trasCrear;
    out.bloque([
      `Creación: Booking recibió ${trasCrear - antesCrear} actualizaciones`,
      `Modificación (${E.fecha(60)} → ${E.fecha(70)}): HTTP ${mod.estado}`,
      `Outbox: ${JSON.stringify(await outbox(r2.json.orderId))}`,
      `Actualizaciones de stock recibidas en los 20 s siguientes: ${trasModificar}`,
    ]);

    out.titulo('Resultado');
    out.escribir(reenvios === 0 && intentos > 0 ? `**REPRODUCIDO (A):** tras ${intentos} intentos fallidos la actualización no queda en ninguna cola ni DLQ y no se reenvía.` : '**NO REPRODUCIDO (A).**');
    out.escribir(trasModificar === 0 ? '**REPRODUCIDO (B):** `ReservaModificada` se publica pero Booking no recibe nada: ni las noches liberadas ni las ocupadas.' : '**NO REPRODUCIDO (B).**');
    out.titulo('Código implicado');
    out.escribir('- `backend/src/modules/stock-grpc/stock-grpc.service.ts:112-119`: `alEvento` devuelve `void` y no espera a `publicarReserva`.');
    out.escribir('- `backend/src/modules/jobs/bus-eventos.ts:199-201`: al resolver `await fn(evento)` se hace `ack`.');
    out.escribir('- `stock-grpc.service.ts:190-216`: tras 3 intentos solo queda un log y un contador; no lanza.');
    out.escribir('- `stock-grpc.service.ts:54` y `backend/src/modules/jobs/topologia-eventos.ts:40-47`: falta `ReservaModificada` (la emite `database/03_integracion.sql:178`).');
  } finally {
    out.guardar();
    await back.detener();
    booking.cerrar();
    await c.end();
  }
})().catch((e) => { console.error(e); process.exit(1); });
