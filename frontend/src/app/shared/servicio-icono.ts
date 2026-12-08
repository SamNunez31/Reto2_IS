/**
 * Clase CSS (`sv-*`, definida en styles.css) del icono de un servicio en la tarjeta de búsqueda.
 * Cubre los 16 servicios del catálogo (database/01_esquema.sql); lo desconocido usa el visto `sv-otro`.
 */
export function claseServicio(nombre: string): string {
  const n = (nombre ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  if (n.includes('wi-fi') || n.includes('wifi') || n.includes('internet')) return 'sv-wifi';
  if (n.includes('aire')) return 'sv-aire';
  if (n.includes('agua caliente') || n.includes('ducha')) return 'sv-agua';
  if (n.includes('lavander')) return 'sv-lavanderia';
  if (n.includes('desayuno')) return 'sv-desayuno';
  if (n.includes('parque') || n.includes('estacion')) return 'sv-parqueadero';
  if (n === 'tv' || n.includes('televis') || n.includes('cable')) return 'sv-tv';
  if (n.includes('cocina')) return 'sv-cocina';
  if (n.includes('calefac')) return 'sv-calefaccion';
  if (n.includes('recepci')) return 'sv-recepcion';
  if (n.includes('transporte') || n.includes('traslado') || n.includes('aeropuerto')) return 'sv-transporte';
  if (n.includes('accesible') || n.includes('silla de ruedas')) return 'sv-accesible';
  if (n.includes('restaurante')) return 'sv-restaurante';
  if (n.includes('gimnasio')) return 'sv-gimnasio';
  if (n.includes('piscina')) return 'sv-piscina';
  if (n.includes('jacuzzi')) return 'sv-jacuzzi';
  return 'sv-otro';
}
