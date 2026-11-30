// Hallazgo #3, DESPUÉS de corregir el ack: (a) Booking sigue caído; (b) falla una vuelta y se recupera.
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
const BUS = ['bus_reintento_programado', 'bus_mensaje_a_dlq'];
const resumenBus = (logs) => E.filtrarLogs(logs, ...BUS)
  .filter((l) => l.includes('"q.posada.stock"'))
  .map((l) => { const j = JSON.parse(l); return `${j.msg} · intento ${j.intento} de ${j.de}`; });

(async () => {
  const out = E.informe('despues-03-stock-perdido.md', 'Hallazgo #3: ack después de enviar el stock', 'Después de corregir');
  E.entornoNuevo();
  const c = await E.bd();
  await c.query(`UPDATE evento_outbox SET publicado_en = now() WHERE publicado_en IS NULL`);
  const booking = await E.bookingFalso({ estado: 503, demoraMs: 4000 });
  const back = await E.arrancarBackend({ STOCK_REST_URL: E.BOOKING, STOCK_REST_API_KEY: 'llave-local-de-evidencia' });
  const crear = async (desde) => {
    const r = await E.crearOrden(await E.prepararOrden(c, { desde, noches: 2 }));
    if (r.estado !== 201) throw new Error(`orders/create ${r.estado}: ${JSON.stringify(r.json)}`);
    return r;
  };
  try {
    out.titulo('(a) Booking sigue caído (503)');
    const t0 = Date.now();
    const a = await crear(40);
    await esperar(() => booking.recibidas.length > 0, 30_000, 'la primera petición');
    const durante = estadoColas();
    out.bloque([
      `orders/create: HTTP ${a.estado} en ${a.ms} ms (la reserva no espera a Booking)`,
      `Con la 1.ª petición aún sin respuesta (4 s): ${durante}  <- el mensaje sigue sin confirmar`,
    ]);
    booking.modo.demoraMs = 200;
    await esperar(() => (E.colas()['q.posada.stock.dlq'] ?? 0) === 1, 150_000, 'el mensaje en la DLQ');
    const total = booking.recibidas.length;
    await E.dormir(15_000);
    const colasA = E.colas();
    out.bloque([
      `Peticiones a Booking: ${total} (3 vueltas × 2 noches × 3 intentos = 18)`,
      ...resumenBus(back.logs),
      `Tiempo hasta la DLQ: ~${Math.round((Date.now() - t0) / 1000) - 15} s`,
      `Colas 15 s después: ${estadoColas()}`,
      `Peticiones nuevas tras llegar a la DLQ: ${booking.recibidas.length - total}`,
    ]);

    out.titulo('(b) Booking falla una vuelta completa y se recupera');
    booking.modo.demoraMs = 0;
    const antes = booking.recibidas.length;
    const logsAntes = back.logs.length;
    await crear(60);
    await esperar(() => booking.recibidas.length >= antes + 6, 60_000, 'la 1.ª vuelta fallida');
    booking.modo.estado = 200;
    await E.dormir(1500);
    const trasVuelta = estadoColas();
    await esperar(() => booking.recibidas.length >= antes + 8, 60_000, 'el reenvío');
    await E.dormir(15_000);
    const nuevas = booking.recibidas.slice(antes);
    const ok = nuevas.filter((r) => r.estado === 200);
    const colasB = E.colas();
    out.bloque([
      `1.ª vuelta: ${nuevas.filter((r) => r.estado === 503).length} peticiones con 503`,
      `Mientras espera el reintento: ${trasVuelta}`,
      `Reintento (${Math.round((ok[0].t - nuevas[5].t) / 1000)} s después): ${ok.length} peticiones con 200`,
      ...ok.map((r) => `  entregado: ${r.cuerpo}`),
      ...resumenBus(back.logs.slice(logsAntes)),
      `Colas finales: ${estadoColas()}  (el mensaje de la DLQ es el del caso a)`,
    ]);

    out.titulo('Resultado');
    out.escribir(colasA['q.posada.stock.dlq'] === 1 ? '**(a) CUMPLE:** tras 3 vueltas el evento queda en `q.posada.stock.dlq` en lugar de perderse.' : '**(a) NO CUMPLE.**');
    out.escribir(ok.length === 2 && colasB['q.posada.stock.dlq'] === 1 && colasB['q.posada.stock'] === 0
      ? '**(b) CUMPLE:** el evento llega a Booking en el reintento y no queda nada pendiente.' : '**(b) NO CUMPLE.**');
    out.titulo('Antes y después');
    out.escribir('| | Antes | Después |\n|---|---|---|\n| Ack con Booking sin responder | ya confirmado | sin confirmar |\n| Booking caído: peticiones | 6 | 18 |\n| Booking caído: dónde queda el evento | en ninguna cola | `q.posada.stock.dlq` |\n| Reenvío al recuperarse (dentro de las 3 vueltas) | 0 | sí |');
    out.titulo('Límites');
    out.escribir('- Lo que llega a la DLQ se reprocesa a mano (hallazgo #5).\n- Las modificaciones de fechas siguen sin enviarse: [`pendiente-03-modificaciones.md`](pendiente-03-modificaciones.md).\n- Antes: [`antes-03-stock-perdido.md`](antes-03-stock-perdido.md).');
  } finally {
    out.guardar();
    await back.detener();
    booking.cerrar();
    await c.end();
  }
})().catch((e) => { console.error(e); process.exit(1); });
