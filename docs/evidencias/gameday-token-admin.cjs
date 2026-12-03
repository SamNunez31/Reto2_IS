/**
 * Game day: imprime un token Bearer de ADMIN para la BD LOCAL del compose de microservicios.
 * Debe estar en backend/scripts/ (busca jsonwebtoken en backend/node_modules, relativo al propio script).
 *
 *   node backend\scripts\gameday-token-admin.cjs
 *
 * Firma con el JWT_SECRET por defecto del compose local; no usa contraseñas.
 * Solo para el entorno local de pruebas. No usar contra Supabase ni Azure.
 * Contenedor de Postgres: BD_CONTENEDOR (por defecto reto2_gameday-postgres-1).
 */
const path = require('path');
const { execFileSync } = require('child_process');
const jwt = require(path.join(__dirname, '..', 'node_modules', 'jsonwebtoken'));

const CONTENEDOR = process.env.BD_CONTENEDOR || 'reto2_gameday-postgres-1';
const SECRET = process.env.JWT_SECRET || 'clave-local-solo-para-desarrollo-32-caracteres-min';
const sql = (q) =>
  execFileSync('docker', ['exec', CONTENEDOR, 'psql', '-U', 'postgres', '-d', 'posada_reto2', '-tA', '-F', '|', '-c', q], { encoding: 'utf8' }).trim();

const fila = sql(`SELECT id, email FROM booking.usuario WHERE rol='ADMIN' AND activo ORDER BY email LIMIT 1`);
if (!fila) { console.error('No hay un usuario ADMIN activo en la BD local'); process.exit(1); }
const [id, email] = fila.split('|');
const token = jwt.sign({ sub: id, email, rol: 'ADMIN' }, SECRET, { algorithm: 'HS256', expiresIn: '15m' });
console.error(`Admin: ${email} (token válido 15 min)`);
console.log(token);
