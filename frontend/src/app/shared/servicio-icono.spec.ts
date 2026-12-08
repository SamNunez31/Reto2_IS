import { claseServicio } from './servicio-icono';

describe('claseServicio (icono de cada servicio en la tarjeta)', () => {
  const esperado: Record<string, string> = {
    'Wi-Fi': 'sv-wifi',
    'Agua caliente': 'sv-agua',
    'Cocina equipada': 'sv-cocina',
    'Aire acondicionado': 'sv-aire',
    'Calefacción': 'sv-calefaccion',
    TV: 'sv-tv',
    'Parqueadero gratuito': 'sv-parqueadero',
    Piscina: 'sv-piscina',
    Jacuzzi: 'sv-jacuzzi',
    'Desayuno incluido': 'sv-desayuno',
    'Transporte desde/hacia el aeropuerto': 'sv-transporte',
    'Recepción 24 horas': 'sv-recepcion',
    'Lavandería': 'sv-lavanderia',
    'Accesible para silla de ruedas': 'sv-accesible',
    Restaurante: 'sv-restaurante',
    Gimnasio: 'sv-gimnasio',
  };

  for (const [nombre, clase] of Object.entries(esperado)) {
    it(`"${nombre}" usa ${clase}`, () => {
      expect(claseServicio(nombre)).toBe(clase);
    });
  }

  it('ningún servicio del catálogo cae en el visto genérico', () => {
    for (const nombre of Object.keys(esperado)) {
      expect(claseServicio(nombre)).withContext(nombre).not.toBe('sv-otro');
    }
  });

  it('un servicio desconocido usa el visto genérico', () => {
    expect(claseServicio('Servicio nuevo')).toBe('sv-otro');
  });
});
