// Utilidades de los scripts de evidencia del Reto 3. SOLO entorno local desechable.
// Requiere: Docker, Node 20+, `npm ci && npm run build` en backend/.
const path = require('path');
const fs = require('fs');
const http = require('http');
const crypto = require('crypto');
const { spawn, execFileSync } = require('child_process');

const RAIZ = path.resolve(__dirname, '..', '..');
const BACKEND = path.join(RAIZ, 'backend');
const COMPOSE = path.join(__dirname, 'docker-compose.evidencia.yml');
const { Client } = require(path.join(BACKEND, 'node_modules', 'pg'));

// Direcciones fijas en localhost: no se leen del entorno para no apuntar nunca a Azure, Supabase o CloudAMQP.
const DB_URL = 'postgresql://postgres:postgres@127.0.0.1:55433/posada_evid';
const AMQP_URL = 'amqp://guest:guest@127.0.0.1:55673';
const MGMT = 'http://127.0.0.1:55674/api';
const API = 'http://127.0.0.1:3300';
const PUERTO_BOOKING = 4310;
const BOOKING = `http://127.0.0.1:${PUERTO_BOOKING}`;
const LLAVE_SERVICIO = crypto.randomBytes(24).toString('hex');
const JWT_SECRET = crypto.randomBytes(48).toString('hex');

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

/** Recrea SOLO los contenedores del proyecto posada-evidencia (BD y broker vacíos). */
function entornoNuevo() {
  docker('compose', '-f', COMPOSE, 'down'); // sin -v: no se borra ningún volumen (Postgres es tmpfs)
  docker('compose', '-f', COMPOSE, 'up', '-d', '--wait');
}
const apagarEntorno = () => docker('compose', '-f', COMPOSE, 'stop');

async function bd() {
  const c = new Client({ connectionString: DB_URL });
  await c.connect();
  await c.query('SET search_path = booking, public, extensions');
  return c;
}

/** Arranca el backend compilado con un entorno explícito (sin heredar STOCK_*, CHECKIN_*, etc.). */
async function arrancarBackend(extra = {}) {
  const base = {};
  for (const k of ['PATH', 'Path', 'SystemRoot', 'TEMP', 'TMP']) if (process.env[k]) base[k] = process.env[k];
  const env = {
    ...base,
    DATABASE_URL: DB_URL,
    DB_SSL: 'false',
    AMQP_URL,
    PORT: '3300',
    HOST: '127.0.0.1',
    APP_ENV: 'development',
    JWT_SECRET,
    SERVICE_API_KEY: LLAVE_SERVICIO,
    ...extra,
  };
  const logs = [];
  const proc = spawn(process.execPath, ['dist/main'], { cwd: BACKEND, env });
  const anotar = (d) => String(d).split('\n').filter(Boolean).forEach((l) => logs.push(l));
  proc.stdout.on('data', anotar);
  proc.stderr.on('data', anotar);
  for (let i = 0; i < 120; i++) {
    if (proc.exitCode !== null) break;
    try {
      const r = await fetch(`${API}/health`);
      if (r.ok) return { logs, detener: () => new Promise((res) => { proc.once('exit', res); proc.kill(); }) };
    } catch {}
    await dormir(500);
  }
  proc.kill();
  throw new Error(`El backend no arrancó:\n${logs.slice(-20).join('\n')}`);
}

/** Booking simulado: modo.estado y modo.demoraMs se pueden cambiar en caliente. */
function bookingFalso(inicial = {}) {
  const modo = { estado: 200, demoraMs: 0, ...inicial };
  const recibidas = [];
  const srv = http.createServer((req, res) => {
    let cuerpo = '';
    req.on('data', (d) => (cuerpo += d));
    req.on('end', () => {
      recibidas.push({ t: Date.now(), ruta: req.url, cuerpo, estado: modo.estado });
      setTimeout(() => {
        res.writeHead(modo.estado, { 'content-type': 'application/json' });
        res.end('{}');
      }, modo.demoraMs);
    });
  });
  return new Promise((ok) => srv.listen(PUERTO_BOOKING, '127.0.0.1', () => ok({ modo, recibidas, cerrar: () => { srv.closeAllConnections(); srv.close(); } })));
}

async function api(metodo, ruta, { cuerpo, cabeceras = {} } = {}) {
  const t0 = Date.now();
  const r = await fetch(`${API}${ruta}`, {
    method: metodo,
    headers: { ...(cuerpo ? { 'content-type': 'application/json' } : {}), ...cabeceras },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  const texto = await r.text();
  let json = null;
  try { json = JSON.parse(texto); } catch {}
  return { estado: r.status, json, cabeceras: r.headers, ms: Date.now() - t0 };
}

/** JWT firmado con el secreto temporal de esta ejecución (no se usa ninguna contraseña). */
function token(sub, rol, scope = '') {
  const b = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const ahora = Math.floor(Date.now() / 1000);
  const datos = `${b({ alg: 'HS256', typ: 'JWT' })}.${b({ sub, email: 'evidencia@example.com', rol, scope, iat: ahora, exp: ahora + 900 })}`;
  return `${datos}.${crypto.createHmac('sha256', JWT_SECRET).update(datos).digest('base64url')}`;
}

const fecha = (dias) => new Date(Date.now() + dias * 86_400_000).toISOString().slice(0, 10);

/** Cotiza en v2 y devuelve el cuerpo listo para orders/create. */
async function prepararOrden(c, { desde = 30, noches = 2, saga = crypto.randomUUID() } = {}) {
  const { rows } = await c.query(
    `SELECT a.codigo, u.codigo_tipo FROM alojamiento a JOIN unidad_alojamiento u ON u.alojamiento_id = a.id
      WHERE a.estado = 'PUBLICADO' AND u.activa AND a.noches_min = 1 ORDER BY u.cantidad DESC, a.codigo LIMIT 1`,
  );
  const base = {
    alojamientoId: `HTL-${rows[0].codigo}`, tipoHabitacionCodigo: rows[0].codigo_tipo,
    fechaInicio: fecha(desde), fechaFin: fecha(desde + noches), cantidadHabitaciones: 1, ocupantes: { adultos: 1, ninos: 0 },
  };
  const q = await api('POST', '/api/v2/alojamientos/availability', { cuerpo: base });
  if (q.estado !== 200) throw new Error(`Cotización ${q.estado}: ${JSON.stringify(q.json)}`);
  return {
    ...base, cotizacionId: q.json.cotizacionId, totalPagar: q.json.precioTotalCotizado, currency: 'USD',
    payment_method: 'TARJETA_CREDITO', payment_reference: 'EVIDENCIA-001', saga_id: saga,
    huespedTitular: { nombreCompleto: 'Huesped Evidencia', tipoDocumento: 'CEDULA', identificacion: '1712345675', email: 'evidencia@example.com', telefono: '+593991234567' },
  };
}

const crearOrden = (cuerpo, clave = crypto.randomUUID()) =>
  api('POST', '/api/v2/alojamientos/orders/create', { cuerpo, cabeceras: { 'x-api-key': LLAVE_SERVICIO, 'idempotency-key': clave } });

/** Mensajes por cola según el propio broker. */
function colas() {
  const salida = docker('exec', 'posada_evid_rabbit', 'rabbitmqctl', '-q', 'list_queues', 'name', 'messages_ready', 'messages_unacknowledged', '--formatter', 'json');
  const r = {};
  for (const q of JSON.parse(salida)) r[q.name] = q.messages_ready + q.messages_unacknowledged;
  return r;
}

async function gestion(metodo, ruta, cuerpo) {
  const r = await fetch(`${MGMT}${ruta}`, {
    method: metodo,
    headers: { authorization: `Basic ${Buffer.from('guest:guest').toString('base64')}`, 'content-type': 'application/json' },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  if (!r.ok) throw new Error(`RabbitMQ ${metodo} ${ruta}: ${r.status} ${await r.text()}`);
  return r.status === 204 || r.status === 201 ? null : r.json();
}

/** Acumula la salida y la guarda en docs/evidencias/. */
function informe(archivo, titulo, momento = 'Antes de corregir') {
  const commit = execFileSync('git', ['-C', RAIZ, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
  const l = [`# ${titulo}`, '', `${momento}. Commit \`${commit}\` · ${new Date().toISOString()} · entorno local desechable (\`scripts/evidencia-reto3/docker-compose.evidencia.yml\`), Booking simulado.`, ''];
  const escribir = (x = '') => { l.push(x); console.log(x); };
  return {
    escribir,
    titulo: (x) => escribir(`\n## ${x}\n`),
    bloque: (x) => escribir(['```text', ...[].concat(x), '```'].join('\n')),
    guardar: () => {
      const dir = path.join(RAIZ, 'docs', 'evidencias');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, archivo), `${l.join('\n')}\n`);
    },
  };
}

/** Líneas de log del backend con alguno de esos `msg`, sin la marca de tiempo. */
const filtrarLogs = (logs, ...msgs) => logs.filter((x) => msgs.some((m) => x.includes(`"msg":"${m}"`))).map((x) => x.replace(/"ts":"[^"]*",/, ''));

module.exports = {
  API, BOOKING, LLAVE_SERVICIO, dormir, docker, entornoNuevo, apagarEntorno, bd, arrancarBackend, bookingFalso,
  api, token, fecha, prepararOrden, crearOrden, colas, gestion, informe, filtrarLogs,
};
