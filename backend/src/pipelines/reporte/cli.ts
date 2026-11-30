/**
 * Ejecuta el pipeline de reporte de ocupación e ingresos:
 *   npm run pipeline:reporte
 *
 * Variables: DATABASE_URL (destino y outbox), PIPELINE_API_BASE (gateway o servicio), y una de
 *   PIPELINE_API_TOKEN (JWT de un ADMIN)  |  PIPELINE_ADMIN_EMAIL + PIPELINE_ADMIN_PASSWORD (inicia sesión por la API).
 * Código de salida 0 = corrida completa y evento encolado; 1 = fallo (no se publica el evento de éxito).
 */
import { randomUUID } from 'crypto';
import { Pool } from 'pg';
import { logJson } from '../../common/logging/log-json';
import { crearExtractorApi } from './extractor-api';
import { ejecutarPipeline } from './pipeline';
import { crearPublicadorPg, crearRepositorioPg } from './repositorio-pg';

/** Carga backend/.env si existe (Node ≥ 20.12); en un despliegue las variables ya vienen del entorno. */
function cargarEnv(): void {
  try {
    (process as unknown as { loadEnvFile?: (p?: string) => void }).loadEnvFile?.('.env');
  } catch {
    /* sin .env: se usa el entorno */
  }
}

async function obtenerToken(base: string): Promise<string> {
  if (process.env.PIPELINE_API_TOKEN) return process.env.PIPELINE_API_TOKEN;
  const { PIPELINE_ADMIN_EMAIL: email, PIPELINE_ADMIN_PASSWORD: password } = process.env;
  if (!email || !password) throw new Error('Falta PIPELINE_API_TOKEN o PIPELINE_ADMIN_EMAIL + PIPELINE_ADMIN_PASSWORD');
  const r = await fetch(`${base.replace(/\/+$/, '')}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!r.ok) throw new Error(`El inicio de sesión del pipeline respondió ${r.status}`);
  return ((await r.json()) as { data: { access_token: string } }).data.access_token;
}

async function main(): Promise<void> {
  cargarEnv();
  const base = process.env.PIPELINE_API_BASE;
  if (!process.env.DATABASE_URL || !base) throw new Error('Faltan DATABASE_URL o PIPELINE_API_BASE');
  const idCorrida = randomUUID();
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, options: '-c search_path=booking,public', max: 2 });
  try {
    const token = await obtenerToken(base);
    const resumen = await ejecutarPipeline({
      extractor: crearExtractorApi({ base, token, correlacion: idCorrida }),
      repositorio: crearRepositorioPg(pool),
      publicador: crearPublicadorPg(pool),
      alerta: (evento, datos) => logJson('error', evento, datos),
      idCorrida: () => idCorrida,
      reloj: Date.now,
    });
    logJson('info', 'pipeline_reporte_completado', resumen as unknown as Record<string, unknown>);
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  logJson('error', 'pipeline_reporte_fallido', { error: e instanceof Error ? e.message : String(e) });
  process.exit(1);
});
