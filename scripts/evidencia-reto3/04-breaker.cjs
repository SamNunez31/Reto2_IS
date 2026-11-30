// Hallazgo #4: con Booking caído el backend sigue golpeándolo (hasta 18 llamadas por evento de stock, hallazgo #3).
// Mide cuántas peticiones llegan a un Booking simulado que responde 503, y si el sistema se recupera cuando vuelve.
// Uso: `node scripts/evidencia-reto3/04-breaker.cjs antes` en la rama feature/resiliencia (sin breaker)
//      `node scripts/evidencia-reto3/04-breaker.cjs despues` en feature/resiliencia-breaker. Requiere `npm run build` en backend/.
const E = require('./lib.cjs');

const momento = process.argv[2] === 'antes' ? 'antes' : 'despues';
const ORDENES = 6;
const NOCHES = 2;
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
const silencio = (booking, quieto) =>
  esperar(() => booking.recibidas.length > 0 && Date.now() - booking.recibidas.at(-1).t > quieto, 180_000, 'que Booking deje de recibir');

(async () => {
  const out = E.informe(`${momento}-04-breaker.md`, 'Hallazgo #4: Booking caído sigue recibiendo tráfico', momento === 'antes' ? 'Antes de corregir' : 'Después de corregir');
  E.entornoNuevo();
  const c = await E.bd();
  // Las reservas semilla dejan eventos pendientes: se dan por publicados para medir solo las órdenes de esta prueba.
  await c.query(`UPDATE evento_outbox SET publicado_en = now() WHERE publicado_en IS NULL`);
  const booking = await E.bookingFalso({ estado: 503, demoraMs: 0 });
  const back = await E.arrancarBackend({ STOCK_REST_URL: E.BOOKING, STOCK_REST_API_KEY: 'llave-local-de-evidencia' });
  try {
    out.titulo(`A. Booking caído (503): ${ORDENES} órdenes de ${NOCHES} noches`);
    for (let i = 0; i < ORDENES; i++) {
      const r = await E.crearOrden(await E.prepararOrden(c, { desde: 40 + i * 4, noches: NOCHES }));
      if (r.estado !== 201) throw new Error(`orders/create ${r.estado}: ${JSON.stringify(r.json)}`);
    }
    await esperar(() => booking.recibidas.length > 0, 30_000, 'la primera petición de stock');
    await silencio(booking, 25_000); // la cola .retry espera 10 s entre vueltas
    const total = booking.recibidas.length;
    const aperturas = E.filtrarLogs(back.logs, 'booking_breaker_abierto');
    out.bloque([
      `Peticiones recibidas por Booking caído: ${total} (${(total / ORDENES).toFixed(1)} por orden; sin breaker se esperan hasta ${NOCHES * 18} por orden)`,
      `Colas: ${estadoColas()}`,
      `Aperturas del breaker registradas: ${aperturas.length}`,
      ...aperturas.slice(0, 3),
    ]);

    out.titulo('B. Booking se recupera');
    booking.modo.estado = 200;
    const antes = booking.recibidas.length;
    await E.dormir(35_000); // más que BOOKING_BREAKER_SEMIABIERTO_MS (30 s por defecto)
    const r = await E.crearOrden(await E.prepararOrden(c, { desde: 80, noches: NOCHES }));
    if (r.estado !== 201) throw new Error(`orders/create ${r.estado}: ${JSON.stringify(r.json)}`);
    await esperar(() => booking.recibidas.length >= antes + NOCHES, 60_000, 'el stock de la orden nueva');
    out.bloque([
      `Peticiones recibidas tras volver a 200: ${booking.recibidas.length - antes}`,
      `Colas: ${estadoColas()}`,
      ...E.filtrarLogs(back.logs, 'booking_breaker_semiabierto', 'booking_breaker_cerrado'),
    ]);

    out.titulo('Resultado');
    out.escribir(`Total de peticiones a Booking caído: **${total}** para ${ORDENES} órdenes (${momento === 'antes' ? 'sin breaker' : 'con breaker'}).`);
  } finally {
    out.guardar();
    await back.detener();
    booking.cerrar();
    await c.end();
  }
})().catch((e) => { console.error(e); process.exit(1); });
