import { AlojamientoExtraido, ReservaExtraida } from './calidad';
import { Extractor } from './pipeline';

export interface OpcionesExtractor {
  base: string; // p. ej. https://gateway.example.com
  token: string; // JWT de un ADMIN
  correlacion: string;
  fetchFn?: typeof fetch;
  tamanoPagina?: number;
}

type Fila = Record<string, unknown>;

/**
 * Extrae SOLO por la API pública del sistema (nunca desde la BD de otro servicio): una fuente de catálogo
 * (`/admin/accommodations`) y una de reservas (`/host/orders`, el admin es el dueño del catálogo). El tipo del
 * importe se normaliza a número, pero un valor no numérico queda NaN para que la calidad lo rechace; no se corrige.
 */
export function crearExtractorApi(o: OpcionesExtractor): Extractor {
  const fetchFn = o.fetchFn ?? fetch;
  const limite = o.tamanoPagina ?? 100;
  const base = o.base.replace(/\/+$/, '');

  async function paginas(ruta: string): Promise<Fila[]> {
    const todas: Fila[] = [];
    for (let offset = 0; ; ) {
      const r = await fetchFn(`${base}${ruta}?limit=${limite}&offset=${offset}`, {
        headers: { authorization: `Bearer ${o.token}`, 'x-correlation-id': o.correlacion, accept: 'application/json' },
      });
      if (!r.ok) throw new Error(`La API respondió ${r.status} en ${ruta}`);
      const cuerpo = (await r.json()) as { data?: { items?: Fila[]; total?: number } };
      const items = cuerpo.data?.items ?? [];
      todas.push(...items);
      offset += items.length;
      if (items.length === 0 || offset >= (cuerpo.data?.total ?? 0)) return todas;
    }
  }

  return {
    async alojamientos(): Promise<AlojamientoExtraido[]> {
      return (await paginas('/api/v1/admin/accommodations')).map((f) => ({
        codigo: Number(f.codigo), nombre: String(f.nombre), ciudad: String(f.ciudad), estado: String(f.estado),
      }));
    },
    async reservas(): Promise<ReservaExtraida[]> {
      return (await paginas('/api/v1/host/orders')).map((f) => ({
        id: String(f.id), codigo: String(f.codigo), estado: String(f.estado), alojamiento_codigo: Number(f.alojamiento_codigo),
        fecha_entrada: String(f.fecha_entrada), fecha_salida: String(f.fecha_salida), total: Number(f.total), canal_booking: Boolean(f.canal_booking),
      }));
    },
  };
}
