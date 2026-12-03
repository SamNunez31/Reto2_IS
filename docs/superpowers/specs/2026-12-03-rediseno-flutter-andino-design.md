# Rediseño visual de la app Flutter: "Andino cálido"

Fecha: 2026-12-03 · Alcance: `mobile_flutter/` (app de huéspedes)

## Intención

La app usaba el tema por defecto de Material con un color semilla teal y se veía genérica.
Queremos que se vea cuidada y con identidad propia, como una app real de alojamientos en
Ecuador, sin cambiar su comportamiento.

## Metas, no metas y anti-metas

- **Metas:** identidad visual propia (color, tipografía, formas), contraste AA, acciones
  principales claras, modo claro y oscuro.
- **No metas:** cambiar lógica, flujos, textos funcionales o el API. `services/`,
  `providers/`, `models/`, `config/` y `almacen_sesion.dart` quedan intactos.
- **Anti-metas:** que algún flujo (login, catálogo, detalle, confirmar, mis reservas, voucher
  con QR) deje de funcionar, que bajen los tests o que la app deje de sentirse Android.

## Decisiones del usuario

- Estilo **Andino cálido**: terracota, ocre y crema, con verde páramo de acento y texto café
  oscuro.
- **Fraunces** (OFL) solo en títulos y precios; el resto usa Roboto del sistema. Los `.ttf`
  van como assets, sin paquetes nuevos.
- **Claro y oscuro**, siguiendo el ajuste del sistema.

## Enfoques considerados

- **A · Tema Material completo + `ThemeExtension` de marca + pocos widgets compartidos.**
  **Elegido.** Un solo lugar para el sistema visual y un modo oscuro consistente, porque las
  pantallas usan roles de color.
- **B · Solo `ThemeData` y estilos sueltos por pantalla.** Descartado: los colores de estado
  se repetirían y el modo oscuro se rompería en cada copia.
- **C · Componentes propios en lugar de Material.** Descartado: se aleja de lo que espera un
  usuario Android y cambia mucho más código.

## Diseño

- `lib/tema/tema_posada.dart`: `temaClaro()` y `temaOscuro()` con `ColorScheme` a mano,
  escala tipográfica y temas de componentes.
- `lib/tema/colores_posada.dart`: `PosadaColores` (ocre, páramo, estados y faja).
- `lib/tema/widgets_posada.dart`: `FajaAndina` (banda textil, el elemento firma), `SelloEstado`
  y `Seccion`.
- Después, una pantalla por commit: login, catálogo, detalle, confirmar, mis reservas y voucher.

## Lo que queda a criterio del constructor

Los espaciados finos, los íconos concretos y el dibujo exacto de la faja, siempre dentro de la
paleta y con contraste AA.
