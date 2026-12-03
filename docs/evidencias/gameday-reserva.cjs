/**
 * Game day: crea UNA reserva por el gateway local y muestra hora, código BK y estado HTTP.
 * Debe estar en backend/scripts/ (busca jsonwebtoken en backend/node_modules, relativo al propio script).
 *
 *   node scripts/gameday-reserva.cjs            (gateway por defecto: http://localhost:8080)
 *   BASE_URL=http://localhost:3000 node scripts/gameday-reserva.cjs
 *
 * Solo para el entorno LOCAL del compose de microservicios (valores por defecto del compose).
 * Obtiene la unidad y la cuenta de servicio desde el contenedor de Postgres del compose de microservicios
 * (por defecto reto2_gameday-postgres-1; se cambia con BD_CONTENEDOR si tu carpeta se llama distinto).
 */
const path = require('path');
const { execFileSync } = require('child_process');
const jwt = require(path.join(__dirname, '..', 'node_modules', 'jsonwebtoken'));

const BASE = process.env.BASE_URL || 'http://localhost:8080';
const SECRET = process.env.JWT_SECRET || 'clave-local-solo-para-desarrollo-32-caracteres-min';
const CONTENEDOR = process.env.BD_CONTENEDOR || 'reto2_gameday-postgres-1';
const sql = (q) =>
  execFileSync('docker', ['exec', CONTENEDOR, 'psql', '-U', 'postgres', '-d', 'posada_reto2', '-tA', '-F', '|', '-c', q], { encoding: 'utf8' }).trim();
const sumaFecha = (n) => new Date(Date.now() - 5 * 3600e3 + n * 86400e3).toISOString().slice(0, 10);

async function http(method, ruta, { token, body, headers = {} } = {}) {
  const h = { 'content-type': 'application/json', ...headers };
  if (token) h.authorization = 'Bearer ' + token;
  const r = await fetch(BASE + ruta, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const txt = await r.text();
  let json;
  try { json = txt ? JSON.parse(txt) : undefined; } catch { json = txt; }
  return { status: r.status, json };
}

(async () => {
  const usuarioId = sql(`SELECT id FROM booking.usuario WHERE email='esb-booking@servicio.posada.ec' AND activo`);
  if (!usuarioId) throw new Error('No existe la cuenta de servicio esb-booking@servicio.posada.ec');
  const [codigo, tipo] = sql(
    `SELECT a.codigo, u.codigo_tipo FROM booking.alojamiento a JOIN booking.unidad_alojamiento u ON u.alojamiento_id=a.id WHERE a.estado='PUBLICADO' AND u.activa ORDER BY a.codigo LIMIT 1`,
  ).split('|');
  if (!codigo || !tipo) throw new Error('No hay alojamiento publicado con unidad activa');

  const token = jwt.sign(
    { sub: usuarioId, email: 'esb-booking@servicio.posada.ec', rol: 'USUARIO', scope: 'alojamientos:read alojamientos:book alojamientos:cancel alojamientos:checkin alojamientos:inventory' },
    SECRET,
    { algorithm: 'HS256', expiresIn: '10m' },
  );

  // Fechas aleatorias dentro de ~60 días para no chocar con reservas anteriores del game day.
  const desde = 30 + Math.floor(Math.random() * 60);
  const req = {
    alojamientoId: 'HTL-' + codigo, tipoHabitacionCodigo: tipo, fechaInicio: sumaFecha(desde), fechaFin: sumaFecha(desde + 2),
    cantidadHabitaciones: 1, ocupantes: { adultos: 1, ninos: 0 },
  };
  const cot = await http('POST', '/api/v2/alojamientos/availability', { body: req });
  if (cot.status !== 200) { console.log('availability falló:', cot.status, JSON.stringify(cot.json).slice(0, 400)); process.exit(1); }

  const orden = {
    ...req, cotizacionId: cot.json.cotizacionId, totalPagar: cot.json.precioTotalCotizado, currency: 'USD',
    payment_method: 'TARJETA_CREDITO', payment_reference: 'AUTH-GAMEDAY-' + Date.now(),
    saga_id: require('crypto').randomUUID(),
    huespedTitular: { nombreCompleto: 'Prueba GameDay', tipoDocumento: 'CEDULA', identificacion: '1712345675', email: 'gameday@example.com', telefono: '+593991234567', nacionalidad: 'Ecuatoriana' },
  };
  const t0 = Date.now();
  const hora = new Date().toLocaleTimeString('es-EC', { timeZone: 'America/Guayaquil' });
  const r = await http('POST', '/api/v2/alojamientos/orders/create', {
    token, body: orden, headers: { 'idempotency-key': require('crypto').randomUUID(), 'x-correlation-id': 'gameday-' + Date.now() },
  });
  console.log(`hora=${hora} estadoHTTP=${r.status} ms=${Date.now() - t0} codigoReserva=${r.json?.codigoReserva ?? '-'} estado=${r.json?.estado ?? '-'}`);
  if (r.status >= 300) console.log(JSON.stringify(r.json).slice(0, 500));
})().catch((e) => { console.error('Error:', e.message); process.exit(1); });
