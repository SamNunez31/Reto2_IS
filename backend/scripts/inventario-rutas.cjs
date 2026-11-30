#!/usr/bin/env node
/**
 * Inventario de rutas por SERVICE_ROLE (Reto 3, Fase 4). Lee los controladores y las REGLAS de
 * src/common/middleware/rol-servicio.ts (la única fuente de verdad) y responde:
 *   - ¿qué servicio atiende cada ruta y con qué protección (pública / roles / scopes)?
 *   - ¿hay rutas sin dueño, o con nombre de depuración?
 *
 *   node scripts/inventario-rutas.cjs            escribe ../docs/INVENTARIO_RUTAS.md
 *   node scripts/inventario-rutas.cjs --check    falla (exit 1) si hay rutas sin dueño o de depuración
 */
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const SRC = path.join(__dirname, '../src');
const SALIDA = path.join(__dirname, '../../docs/INVENTARIO_RUTAS.md');

function cargarReglas() {
  const fuente = fs.readFileSync(path.join(SRC, 'common/middleware/rol-servicio.ts'), 'utf8')
    .replace(/import .*problem.*\r?\n/, '').replace(/import .*express.*\r?\n/, '');
  const js = ts.transpileModule(fuente, { compilerOptions: { module: 'commonjs', target: 'es2020' } }).outputText;
  const m = { exports: {} };
  new Function('module', 'exports', 'require', js)(m, m.exports, require);
  return m.exports;
}

function controladores(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return controladores(p);
    return /\.controller\.ts$/.test(e.name) ? [p] : [];
  });
}

const unir = (...partes) => '/' + partes.join('/').split('/').filter(Boolean).join('/');

/** Rutas completas de un controlador, con sus decoradores de protección. */
function rutasDe(archivo) {
  const lineas = fs.readFileSync(archivo, 'utf8').split(/\r?\n/);
  const clase = lineas.findIndex((l) => /^export class /.test(l));
  const ctrl = lineas.slice(0, clase).join('\n').match(/@Controller\(\s*(?:'([^']*)')?\s*\)/);
  const prefijo = ctrl?.[1] ?? '';
  const delClase = lineas.slice(0, clase).filter((l) => /^@/.test(l)).join(' ');
  const salida = [];
  lineas.forEach((l, i) => {
    const v = l.match(/^\s*@(Get|Post|Put|Patch|Delete)\(\s*(?:'([^']*)')?\s*\)/);
    if (!v) return;
    let a = i;
    while (a > 0 && /^\s*@/.test(lineas[a - 1])) a--;
    let b = i;
    while (b + 1 < lineas.length && /^\s*@/.test(lineas[b + 1])) b++;
    const deco = lineas.slice(a, b + 1).join(' ');
    const todo = `${delClase} ${deco}`;
    const base = /^(api\/v2|health)/.test(prefijo) ? prefijo : unir('api/v1', prefijo);
    salida.push({
      metodo: v[1].toUpperCase(),
      ruta: unir(base, v[2] ?? '').replace(/:([A-Za-z]+)/g, ':$1'),
      proteccion: /@Public\(/.test(todo) ? 'pública' : (todo.match(/@Roles\(([^)]*)\)/)?.[1].replace(/['"\s]/g, '') || 'autenticada'),
      scopes: todo.match(/@Scopes\(([^)]*)\)/)?.[1].replace(/['"\s]/g, '') || '',
      archivo: path.relative(SRC, archivo).replace(/\\/g, '/'),
    });
  });
  return salida;
}

const { servicioDeRuta } = cargarReglas();
const DEPURACION = /\/(debug|test|seed|dev|reset|internal|actuator|metrics|swagger)(\/|$)/i;
const rutas = controladores(SRC).flatMap(rutasDe).map((r) => {
  const rutaConcreta = r.ruta.replace(/:[A-Za-z]+/g, 'x');
  return { ...r, servicio: servicioDeRuta(rutaConcreta), depuracion: DEPURACION.test(r.ruta) };
});
rutas.sort((a, b) => a.ruta.localeCompare(b.ruta) || a.metodo.localeCompare(b.metodo));

const sinDueno = rutas.filter((r) => r.servicio === null);
const depuracion = rutas.filter((r) => r.depuracion);
const publicas = rutas.filter((r) => r.proteccion === 'pública' && r.servicio !== 'comun');

if (process.argv.includes('--check')) {
  for (const r of sinDueno) console.error(`SIN DUEÑO  ${r.metodo} ${r.ruta} (${r.archivo})`);
  for (const r of depuracion) console.error(`DEPURACIÓN ${r.metodo} ${r.ruta} (${r.archivo})`);
  console.log(`${rutas.length} rutas; sin dueño: ${sinDueno.length}; de depuración: ${depuracion.length}`);
  process.exit(sinDueno.length || depuracion.length ? 1 : 0);
}

const porRol = {};
for (const r of rutas) porRol[r.servicio ?? 'SIN DUEÑO'] = (porRol[r.servicio ?? 'SIN DUEÑO'] ?? 0) + 1;
const L = [];
L.push('# Inventario de rutas por servicio', '');
L.push('GENERADO por `backend/scripts/inventario-rutas.cjs` (`npm run rutas:inventario`); no editar a mano. Fuente del reparto: `rol-servicio.ts`.', '');
L.push(`Total: **${rutas.length}** rutas. Por servicio: ${Object.entries(porRol).map(([k, v]) => `${k} ${v}`).join(', ')}.`);
L.push(`Sin dueño: **${sinDueno.length}**. De depuración: **${depuracion.length}**. Públicas (sin contar salud): **${publicas.length}**.`, '');
L.push('| Método | Ruta | Servicio | Protección | Scopes |', '|---|---|---|---|---|');
for (const r of rutas) L.push(`| ${r.metodo} | \`${r.ruta}\` | ${r.servicio ?? '**SIN DUEÑO**'} | ${r.proteccion} | ${r.scopes || '—'} |`);
fs.writeFileSync(SALIDA, L.join('\n') + '\n');
console.log(`Escrito ${path.relative(process.cwd(), SALIDA)} (${rutas.length} rutas)`);
