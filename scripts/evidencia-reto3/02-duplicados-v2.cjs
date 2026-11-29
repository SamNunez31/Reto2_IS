// Hallazgo #2: reserva y pago duplicados en v2 si falla algo DESPUÉS del COMMIT.
// Fallo inyectado: un trigger temporal hace fallar el UPDATE que guarda la respuesta idempotente.
const crypto = require('crypto');
const E = require('./lib.cjs');

(async () => {
  const out = E.informe('antes-02-duplicados-v2.md', 'Hallazgo #2: reserva y pago duplicados en /api/v2');
  E.entornoNuevo();
  const c = await E.bd();
  const back = await E.arrancarBackend();
  const contar = async (saga) => (await c.query(
    `SELECT count(DISTINCT o.reserva_id)::int AS reservas, count(p.id)::int AS cobros, coalesce(sum(p.monto), 0)::text AS cobrado
       FROM orden_v2 o LEFT JOIN pago p ON p.reserva_id = o.reserva_id AND p.tipo = 'COBRO' WHERE o.saga_id::text = $1`, [saga])).rows[0];
  try {
    out.titulo('Control: sin fallo, repetir la misma Idempotency-Key no duplica');
    const sano = await E.prepararOrden(c, { desde: 40 });
    const claveSana = crypto.randomUUID();
    const a = await E.crearOrden(sano, claveSana);
    const b = await E.crearOrden(sano, claveSana);
    out.bloque([
      `1.er intento: HTTP ${a.estado}`,
      `2.º intento:  HTTP ${b.estado} · Idempotent-Replayed=${b.cabeceras.get('idempotent-replayed')} · mismo orderId=${a.json.orderId === b.json.orderId}`,
      `BD: ${JSON.stringify(await contar(sano.saga_id))}`,
    ]);

    out.titulo('Fallo inyectado: falla el UPDATE de booking.idempotencia tras el COMMIT');
    await c.query(`CREATE FUNCTION booking.tmp_fallo_idem() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.estado_http = 201 THEN RAISE EXCEPTION 'FALLO_INYECTADO' USING ERRCODE = 'XX000'; END IF; RETURN NEW; END $$`);
    await c.query(`CREATE TRIGGER tmp_fallo_idem BEFORE UPDATE ON booking.idempotencia FOR EACH ROW EXECUTE FUNCTION booking.tmp_fallo_idem()`);
    const orden = await E.prepararOrden(c, { desde: 50 });
    const clave = crypto.randomUUID();
    const r1 = await E.crearOrden(orden, clave);
    const tras1 = await contar(orden.saga_id);
    const filaClave = (await c.query(`SELECT count(*)::int AS n FROM idempotencia WHERE clave = $1`, [clave])).rows[0].n;
    out.bloque([
      `1.er intento: HTTP ${r1.estado} (el cliente cree que falló)`,
      `BD tras el error: ${JSON.stringify(tras1)}`,
      `Filas de la clave en idempotencia: ${filaClave} (se borró)`,
    ]);

    await c.query(`DROP TRIGGER tmp_fallo_idem ON booking.idempotencia`);
    const r2 = await E.crearOrden(orden, clave);
    const tras2 = await contar(orden.saga_id);
    out.titulo('El cliente reintenta con la MISMA clave y el MISMO cuerpo');
    out.bloque([`2.º intento: HTTP ${r2.estado} · Idempotent-Replayed=${r2.cabeceras.get('idempotent-replayed')}`, `BD: ${JSON.stringify(tras2)}`]);

    out.titulo('Resultado');
    out.escribir(tras2.reservas > 1 && tras2.cobros > 1
      ? `**REPRODUCIDO:** una sola intención de compra dejó ${tras2.reservas} reservas y ${tras2.cobros} cobros (USD ${tras2.cobrado}).`
      : '**NO REPRODUCIDO.**');
    out.titulo('Código implicado');
    out.escribir('- `backend/src/common/idempotencia/idempotencia.interceptor.ts:53-60`: el UPDATE va después de que el servicio ya confirmó; su error cae en `registrarError`.');
    out.escribir('- `idempotencia.interceptor.ts:121-123`: un error no mapeado borra la clave.');
    out.escribir('- `backend/src/modules/alojamientos-v2/alojamientos-v2.service.ts:367-383`: cada ejecución inserta una reserva y un pago sin comprobar `saga_id` ni la cotización.');
  } finally {
    out.guardar();
    await back.detener();
    await c.end();
  }
})().catch((e) => { console.error(e); process.exit(1); });
