// Hallazgo #2, DESPUÉS: la clave de idempotencia se marca en la misma transacción que crea la reserva.
const crypto = require('crypto');
const E = require('./lib.cjs');

(async () => {
  const out = E.informe('despues-02-duplicados-v2.md', 'Hallazgo #2: la orden confirmada no se vuelve a crear', 'Después de corregir');
  E.entornoNuevo();
  const c = await E.bd();
  let back = await E.arrancarBackend();
  const contar = async (saga) => (await c.query(
    `SELECT count(DISTINCT o.reserva_id)::int AS reservas, count(p.id)::int AS cobros, coalesce(sum(p.monto), 0)::text AS cobrado
       FROM orden_v2 o LEFT JOIN pago p ON p.reserva_id = o.reserva_id AND p.tipo = 'COBRO' WHERE o.saga_id::text = $1`, [saga])).rows[0];
  const fila = async (clave) => (await c.query(`SELECT estado_http, respuesta ? 'recurso_creado' AS marca FROM idempotencia WHERE clave = $1`, [clave])).rows[0] ?? 'sin fila';
  const trigger = async (nombre, tabla, momento, cuando, cuerpo) => {
    await c.query(`CREATE FUNCTION booking.${nombre}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF ${cuando} THEN ${cuerpo} END IF; RETURN NEW; END $$`);
    await c.query(`CREATE TRIGGER ${nombre} BEFORE ${momento} ON booking.${tabla} FOR EACH ROW EXECUTE FUNCTION booking.${nombre}()`);
    return () => c.query(`DROP TRIGGER ${nombre} ON booking.${tabla}; DROP FUNCTION booking.${nombre}()`);
  };
  const FALLO = `RAISE EXCEPTION 'FALLO_INYECTADO' USING ERRCODE = 'XX000';`;
  const linea = (n, r) => `${n}: HTTP ${r.estado} · Idempotent-Replayed=${r.cabeceras.get('idempotent-replayed')}`;
  const resultados = {};
  const nueva = async (desde) => ({ orden: await E.prepararOrden(c, { desde }), clave: crypto.randomUUID() });
  const uno = (x) => x.reservas === 1 && x.cobros === 1;
  try {
    out.titulo('1. Falla el guardado de la respuesta tras el COMMIT (el caso de «antes»)');
    let { orden, clave } = await nueva(40);
    let quitar = await trigger('tmp_fallo_idem', 'idempotencia', 'UPDATE', 'NEW.estado_http = 201', FALLO);
    const a1 = await E.crearOrden(orden, clave);
    const filaA = await fila(clave);
    const lista = await E.api('GET', `/api/v2/alojamientos/orders?idempotency_key=${clave}`, { cabeceras: { 'x-api-key': E.LLAVE_SERVICIO } });
    await quitar();
    const a2 = await E.crearOrden(orden, clave);
    const a3 = await E.crearOrden(orden, clave);
    const finA = await contar(orden.saga_id);
    out.bloque([
      linea('1.er intento', a1),
      `Fila de la clave: ${JSON.stringify(filaA)}`,
      `GET orders?idempotency_key= : HTTP ${lista.estado}, ${lista.json.data.length} orden`,
      linea('Reintento', a2), linea('Tercer intento', a3),
      `Mismo orderId en reintento, tercero y listado: ${a2.json.orderId === a3.json.orderId && lista.json.data[0]?.orderId === a2.json.orderId}`,
      `BD: ${JSON.stringify(finA)}`,
    ]);
    resultados['Fallo tras el COMMIT: 1 reserva y 1 cobro'] = a2.estado === 201 && a2.json.orderId === a3.json.orderId && uno(finA);

    out.titulo('2. El proceso muere después del COMMIT y antes de responder');
    ({ orden, clave } = await nueva(50));
    quitar = await trigger('tmp_lento_idem', 'idempotencia', 'UPDATE', 'NEW.estado_http = 201', `PERFORM pg_sleep(8); ${FALLO}`);
    const perdida = E.crearOrden(orden, clave).catch((e) => ({ error: e.cause?.code ?? e.message }));
    for (let i = 0; i < 60 && (await contar(orden.saga_id)).reservas === 0; i++) await E.dormir(250);
    await back.detener();
    const b1 = await perdida;
    await E.dormir(10_000);
    await quitar();
    const filaB = await fila(clave);
    back = await E.arrancarBackend();
    const b2 = await E.crearOrden(orden, clave);
    const finB = await contar(orden.saga_id);
    out.bloque([
      `1.er intento: sin respuesta (${b1.error ?? `HTTP ${b1.estado}`})`,
      `Fila de la clave tras reiniciar: ${JSON.stringify(filaB)}`,
      linea('Reintento inmediato (sin esperar 2 min)', b2),
      `BD: ${JSON.stringify(finB)}`,
    ]);
    resultados['Proceso muerto: el reintento inmediato recupera la orden'] = b2.estado === 201 && uno(finB);

    out.titulo('3. La transacción no llega a confirmar: la clave se libera');
    ({ orden, clave } = await nueva(60));
    quitar = await trigger('tmp_fallo_orden', 'orden_v2', 'INSERT', 'true', FALLO);
    const c1 = await E.crearOrden(orden, clave);
    const filaC = await fila(clave);
    const medioC = await contar(orden.saga_id);
    await quitar();
    const c2 = await E.crearOrden(orden, clave);
    const finC = await contar(orden.saga_id);
    out.bloque([linea('1.er intento', c1), `Fila de la clave: ${JSON.stringify(filaC)} · BD: ${JSON.stringify(medioC)}`, linea('Reintento', c2), `BD: ${JSON.stringify(finC)}`]);
    resultados['Rollback: la clave se libera y el reintento crea una sola'] = c2.estado === 201 && medioC.reservas === 0 && uno(finC);

    out.titulo('4. Dos peticiones simultáneas con la misma clave');
    ({ orden, clave } = await nueva(70));
    const d = await Promise.all([E.crearOrden(orden, clave), E.crearOrden(orden, clave)]);
    const finD = await contar(orden.saga_id);
    out.bloque([`Estados: ${d.map((r) => `${r.estado}${r.json.code ? ` ${r.json.code}` : ''}`).join(' · ')}`, `BD: ${JSON.stringify(finD)}`]);
    resultados['Concurrencia: 1 reserva y 1 cobro'] = uno(finD);

    out.titulo('Resultado');
    for (const [k, v] of Object.entries(resultados)) out.escribir(`- **${v ? 'CUMPLE' : 'NO CUMPLE'}:** ${k}.`);
    out.titulo('Antes y después (caso 1)');
    out.escribir('| | Antes | Después |\n|---|---|---|\n| Fila de la clave tras el fallo | borrada | conservada con la marca |\n| Reservas / cobros tras reintentar | 2 / 2 | 1 / 1 |\n| `GET orders?idempotency_key=` tras el fallo | no medido (la fila se borraba) | la devuelve |');
    out.titulo('Límites');
    out.escribir('- El primer intento sigue respondiendo 500; es el reintento el que es seguro.\n- Un reintento con una clave **nueva** crea otra reserva.\n- Solo cubre crear órdenes en v2.\n- La fila marcada se purga a las 24 h, como las demás.\n- Antes: [`antes-02-duplicados-v2.md`](antes-02-duplicados-v2.md).');
  } finally {
    out.guardar();
    await back.detener().catch(() => undefined);
    await c.end();
  }
})().catch((e) => { console.error(e); process.exit(1); });
