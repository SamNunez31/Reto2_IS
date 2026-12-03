---
name: Posada EC (app móvil Flutter)
description: Alojamientos en Ecuador para el huésped; tema "Andino cálido" de tierra, tejido y páramo.
colors:
  terracota: "#A8471E"
  sobre-terracota: "#FFFFFF"
  terracota-contenedor: "#F6D9C8"
  sobre-terracota-contenedor: "#4A1A06"
  paramo: "#3F6B4E"
  paramo-contenedor: "#D3E6D6"
  sobre-paramo-contenedor: "#13301F"
  ocre: "#8A5A00"
  ocre-contenedor: "#F7DFA8"
  sobre-ocre-contenedor: "#2E1F00"
  carmin: "#A3123A"
  carmin-contenedor: "#FFD9DE"
  sobre-carmin-contenedor: "#3F0014"
  crema: "#FBF6EE"
  cafe: "#2B1D14"
  cafe-variante: "#5E4A3B"
  contenedor-mas-bajo: "#FFFFFF"
  contenedor-bajo: "#F5EDE0"
  contenedor: "#EFE4D3"
  contenedor-alto: "#E8DAC5"
  contenedor-mas-alto: "#E1D1BA"
  contorno: "#8C7666"
  contorno-variante: "#D9C8B6"
  superficie-inversa: "#3A2C22"
  terracota-encendida: "#F0A27C"
  sobre-terracota-encendida: "#4F1C06"
  terracota-contenedor-oscuro: "#7E3516"
  paramo-claro: "#A3CFAF"
  paramo-contenedor-oscuro: "#285239"
  sobre-paramo-contenedor-oscuro: "#C9EBD1"
  ocre-claro: "#E9C16C"
  ocre-contenedor-oscuro: "#5C3F00"
  sobre-ocre-contenedor-oscuro: "#FFE0A0"
  carmin-claro: "#FFB2BE"
  carmin-contenedor-oscuro: "#8C0A2E"
  cafe-profundo: "#1C1410"
  crema-sobre-oscuro: "#F2E6DA"
  variante-sobre-oscuro: "#D2BFAE"
  contenedor-bajo-oscuro: "#251B16"
  contenedor-oscuro: "#2E231D"
  contenedor-alto-oscuro: "#382B24"
  contorno-oscuro: "#9E8877"
  contorno-variante-oscuro: "#4E3F35"
  blanco-qr: "#FFFFFF"
typography:
  display-small:
    fontFamily: "Fraunces"
    fontSize: "34px"
    fontWeight: 580
    lineHeight: 1.24
    letterSpacing: "-0.5px"
    fontVariation: "'SOFT' 100, 'opsz' 96"
  headline-medium:
    fontFamily: "Fraunces"
    fontSize: "26px"
    fontWeight: 600
    lineHeight: 1.31
    letterSpacing: "-0.3px"
    fontVariation: "'SOFT' 100, 'opsz' 60"
  headline-small:
    fontFamily: "Fraunces"
    fontSize: "22px"
    fontWeight: 600
    lineHeight: 1.36
    letterSpacing: "-0.2px"
    fontVariation: "'SOFT' 100, 'opsz' 48"
  title-large:
    fontFamily: "Fraunces"
    fontSize: "20px"
    fontWeight: 600
    lineHeight: 1.4
    fontVariation: "'SOFT' 100, 'opsz' 36"
  title-medium:
    fontFamily: "Roboto"
    fontSize: "16px"
    fontWeight: 600
    letterSpacing: "0.1px"
  body-large:
    fontFamily: "Roboto"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
  body-medium:
    fontFamily: "Roboto"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
  label-large:
    fontFamily: "Roboto"
    fontSize: "14px"
    fontWeight: 600
    letterSpacing: "0.2px"
  label-medium:
    fontFamily: "Roboto"
    fontSize: "12px"
    fontWeight: 600
rounded:
  sello: "10px"
  campo: "14px"
  tarjeta: "20px"
  dialogo: "28px"
  pildora: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  xxl: "32px"
components:
  boton-principal:
    backgroundColor: "{colors.terracota}"
    textColor: "{colors.sobre-terracota}"
    typography: "{typography.label-large}"
    rounded: "{rounded.pildora}"
    padding: "0 24px"
    height: "52px"
  boton-contorno:
    backgroundColor: "transparent"
    textColor: "{colors.terracota}"
    rounded: "{rounded.pildora}"
    padding: "0 24px"
    height: "52px"
  tarjeta:
    backgroundColor: "{colors.contenedor-bajo}"
    rounded: "{rounded.tarjeta}"
    padding: "16px"
  campo:
    backgroundColor: "{colors.contenedor-mas-bajo}"
    textColor: "{colors.cafe}"
    rounded: "{rounded.campo}"
    padding: "16px"
  sello-confirmada:
    backgroundColor: "{colors.paramo-contenedor}"
    textColor: "{colors.sobre-paramo-contenedor}"
    typography: "{typography.label-medium}"
    rounded: "{rounded.sello}"
    padding: "6px 10px"
  sello-pendiente:
    backgroundColor: "{colors.ocre-contenedor}"
    textColor: "{colors.sobre-ocre-contenedor}"
    typography: "{typography.label-medium}"
    rounded: "{rounded.sello}"
    padding: "6px 10px"
  sello-anulada:
    backgroundColor: "{colors.contenedor-alto}"
    textColor: "{colors.cafe-variante}"
    typography: "{typography.label-medium}"
    rounded: "{rounded.sello}"
    padding: "6px 10px"
  bloque-error:
    backgroundColor: "{colors.carmin-contenedor}"
    textColor: "{colors.sobre-carmin-contenedor}"
    rounded: "{rounded.campo}"
    padding: "14px"
  bloque-politica:
    backgroundColor: "{colors.ocre-contenedor}"
    textColor: "{colors.sobre-ocre-contenedor}"
    rounded: "{rounded.campo}"
    padding: "14px"
---

# Design System: Posada EC (app móvil Flutter)

Alcance: `mobile_flutter/lib/tema/` (tokens y widgets compartidos) y `mobile_flutter/lib/screens/` (pantallas). El frontend Angular no sigue este sistema. Los valores del frontmatter reflejan el código entregado; si divergen, manda el código de `tema_posada.dart` y `colores_posada.dart`, y este archivo se actualiza.

## Overview

**Creative North Star: "La posada andina en el bolsillo"**

Calidez de tierra y tejido en lugar del Material genérico: fondo crema (café profundo en oscuro), terracota para la acción, verde páramo para lo confirmado, ocre para lo pendiente y carmín solo para el error. La personalidad la dan tres cosas, y nada más: Fraunces con serifas suaves en títulos y precios, la faja andina de rombos como único ornamento y el boleto perforado como forma de la reserva.

Es Material 3 tematizado a mano, no un sistema propio: los componentes de Material (`FilledButton`, `Card`, `SegmentedButton`, `AlertDialog`, `showDateRangePicker`) se usan tal cual y el tema les da forma y color. Densidad tranquila: una columna, margen de 16, tarjetas a todo el ancho, mucho aire vertical. Claro y oscuro siguen al sistema (`ThemeMode.system`).

**Key Characteristics:**
- `ColorScheme` claro y oscuro hechos a mano (nunca `fromSeed`), para que la terracota y el páramo no se laven.
- Colores de estado fuera de Material, en la `ThemeExtension` `PosadaColores` (`PosadaColores.de(context)`).
- Fraunces (variable, `SOFT 100`, `opsz` según tamaño) en display, headline, titleLarge y precios; Roboto en el resto.
- Tres radios: tarjeta 20, campo 14, sello 10; botones píldora de 52 de alto.
- Plano: profundidad por capas tonales y bordes `outlineVariant`, sin sombras.

## Colors

Paleta de tierra cálida con tres acentos semánticos (acción, confirmado, pendiente) y un error carmín que nunca se confunde con la acción. Las pantallas leen **roles**, nunca hex.

### Primary
- **Terracota** (`primary`; claro {colors.terracota}, oscuro {colors.terracota-encendida}): botones principales, precios y totales, ícono de `Seccion`, título de marca del login. `primaryContainer` (terracota contenedor) va en el avatar de cuenta y la cabecera del selector de fechas.

### Secondary
- **Verde páramo** (`secondary`; claro {colors.paramo}, oscuro {colors.paramo-claro}): lo que salió bien. `secondaryContainer` en el segmento elegido de `SegmentedButton`, la nota de calificación y el sello *confirmada*. El reembolso del diálogo de cancelación se pinta en `secondary`.

### Tertiary
- **Ocre** (`tertiary`; claro {colors.ocre}, oscuro {colors.ocre-claro}): lo que espera. `tertiaryContainer` en `BloquePolitica` y el sello *pendiente*; `PosadaColores.estrella` (mismo ocre) en las estrellas de categoría.

### Error
- **Carmín** (`error`; claro {colors.carmin}, oscuro {colors.carmin-claro}): errores, penalidad, la acción destructiva de cancelar. `errorContainer` en `BloqueError`, `Aviso` de error y el error en línea del catálogo.

### Neutral
- **Crema / café profundo** (`surface`; {colors.crema} / {colors.cafe-profundo}): fondo de scaffold y barras.
- **Café** (`onSurface`; {colors.cafe} / {colors.crema-sobre-oscuro}): texto principal. **Café variante** (`onSurfaceVariant`) para texto secundario, etiquetas e íconos de dato.
- **Contenedores** (`surfaceContainerLowest`…`Highest`): `Low` en tarjetas, diálogos, menús y la barra fija; `Lowest` (blanco / casi negro) en campos; `surfaceContainer` en placeholders de foto y chips; `High` en el sello neutro/anulado.
- **Contornos**: `outline` en campos y botones de contorno; `outlineVariant` en bordes de tarjeta, divisores y perforación.

### PosadaColores (ThemeExtension)
`confirmada/sobreConfirmada`, `pendiente/sobrePendiente`, `anulada/sobreAnulada` (fondo y texto de cada sello), `estrella`, y `hilos` (4 colores de la faja: fondo terracota, rombo ocre, centro páramo, ribete crema). Cada valor tiene versión clara y oscura.

### Named Rules
**The Carmín Rule.** El error es carmín y la acción es terracota; no se reutiliza `primary` para avisar de un fallo ni `error` para una acción normal. Cancelar una reserva (destructivo) sí usa `error`.

**The Roles-Not-Hex Rule.** Ninguna pantalla escribe `Color(0x…)`. Si falta un color, se añade como rol en el esquema o en `PosadaColores`. Única excepción: el blanco del QR.

**The QR-On-White Rule.** El QR se dibuja siempre sobre blanco puro ({colors.blanco-qr}), también en modo oscuro, para que cualquier lector lo escanee.

## Typography

**Display Font:** Fraunces variable (`assets/fonts/Fraunces-Variable.ttf`, OFL), ejes `wght`, `SOFT` fijo en 100, `opsz` según el tamaño.
**Body Font:** fuente del sistema (Roboto en Android).
**Label/Mono Font:** `monospace` del sistema, solo para el código de reserva.

**Character:** Una serifa cálida y redondeada para lo que el huésped recuerda (nombres, fechas grandes, precios) sobre un sans neutro para todo lo que se lee de corrido.

### Hierarchy
Tamaños en sp (el frontmatter los escribe en px por compatibilidad del formato).
- **Display small** (Fraunces 580, 34/42): solo la marca "Posada EC" del login. `displayLarge` (52) y `displayMedium` (42) existen en el tema pero no se usan.
- **Headline** (Fraunces 600; 30, 26, 22): título de detalle y de login (`headlineMedium`), total a pagar en confirmar (`headlineMedium`, terracota), nombre en voucher y título de diálogos (`headlineSmall`), código del voucher (`headlineSmall` + monospace).
- **Title large** (Fraunces 600, 20/28): títulos de AppBar, nombre en tarjeta y boleto, `Seccion`, fechas grandes de Entrada/Salida y precios.
- **Title medium / small** (Roboto 600): nombres de habitación, filas del diálogo de cancelación, nombre de la política.
- **Body** (Roboto 400; 16/1.5 y 14/1.45): descripción, lugares, notas; el texto apagado va en `onSurfaceVariant`.
- **Label** (Roboto 600; 14, botones a 16; sellos y etiquetas de fecha en `labelMedium` 12).

### Named Rules
**The Price-In-Serif Rule.** Todo importe va en Fraunces (`titleLarge` o `headline*`) color `primary`, formateado con `usd()` (espacio duro entre "US$" y la cifra). "Desde"/"/ noche"/"Total" quedan en body apagado.

**The Serif Ceiling Rule.** Fraunces termina en `titleLarge`; `titleMedium` y todo lo menor es Roboto. No subir el peso de Fraunces sobre 600.

## Layout

- Una columna. Margen lateral 16; en pantallas de más de 672 de ancho, el contenido se limita a 640 y se centra (`_margen`, catálogo, detalle, mis reservas, confirmar). Login y voucher se limitan a 480.
- Ritmo vertical en múltiplos de 4: 4, 8, 12, 16, 20, 24, 32. Entre tarjetas de lista 16 (catálogo) o 12 (habitaciones); padding interno de tarjeta 16 (voucher 20); final de lista 32.
- `Seccion`: 24 arriba, 8 abajo; separa bloques dentro de una pantalla.
- Listas principales con `SliverAppBar.large` (título grande que colapsa). El detalle usa `SliverAppBar` con la galería como `flexibleSpace` (alto 10/16 del ancho, entre 200 y 360) y el título aparece al colapsar.
- La acción que cierra un flujo (Confirmar) va fija abajo en `bottomNavigationBar` con `SafeArea`, sobre `surfaceContainerLow` y borde superior `outlineVariant`.
- Fotos de catálogo a 16:10; sin foto, una franja de 88 con ícono, para no gastar pantalla.

## Elevation & Depth

Plano por completo. Tarjetas con `elevation: 0`, AppBar con `scrolledUnderElevation: 0` y `surfaceTintColor` transparente. La profundidad sale de la escalera tonal `surface` → `surfaceContainerLow` → `surfaceContainer` → `High` y de un borde de 1 en `outlineVariant`. La única superposición es el contador de fotos (`inverseSurface` al 85 %) y la etiqueta de tipo (`surface`) sobre la foto.

**The Flat Rule.** Sin `BoxShadow` ni elevación. Para separar algo, sube un escalón de contenedor o añade el borde `outlineVariant`.

## Shapes

- **Tarjeta** ({rounded.tarjeta}): `Card`, boleto, voucher. Con imagen o faja arriba, `clipBehavior: Clip.antiAlias`.
- **Campo** ({rounded.campo}): campos de texto, `BloqueError`, `BloquePolitica`, snackbar, menús, ListTile, marco del QR.
- **Sello** ({rounded.sello}): `SelloEstado`, chips, etiqueta de tipo, contador de fotos.
- **Píldora**: `FilledButton`, `OutlinedButton`, `TextButton` (`StadiumBorder`).
- **Diálogo** ({rounded.dialogo}): `AlertDialog`, valor por defecto de M3.
- **Boleto**: tarjeta partida por `Perforacion`, una línea de trazos con dos muescas semicirculares (radio 9) del color del scaffold en los bordes.

## Components

### Buttons
- **Shape:** píldora, mínimo 52 de alto (`Size(64, 52)`), padding horizontal 24, etiqueta `labelLarge` a 16.
- **Primary (`FilledButton`):** una acción principal por vista: Iniciar sesión, Reservar, Confirmar.
- **Tonal (`FilledButton.tonal`/`tonalIcon`):** acción secundaria positiva: Reintentar en `Aviso`, Voucher en el boleto.
- **Outlined:** selector de fechas, Cargar más, Reintentar junto a Confirmar.
- **Text:** acciones menores (cambiar entre ingresar y registrarse, Volver); mínimo 48×48. "Cancelar" del boleto es `TextButton` con `foregroundColor: error`; la confirmación final es `FilledButton` con fondo `error`.
- **Icon:** `IconButton` mínimo 48×48, siempre con `tooltip`. El atrás del detalle es `IconButton.filledTonal` para leerse sobre la foto.
- Estado de envío: el botón se deshabilita y su texto cambia a gerundio ("Enviando…", "Confirmando…", "Cancelando…").

### Chips
- **`Chip`** sobre `surfaceContainer`, sin borde, radio sello: lista de servicios del alojamiento. Son informativos, no filtros.
- **`SegmentedButton`** (alto 52) para elecciones exclusivas cortas (forma de pago); seleccionado en `secondaryContainer`.

### Cards / Containers
- **Corner Style:** {rounded.tarjeta}.
- **Background:** `surfaceContainerLow` con borde `outlineVariant`. Variante **atenuada**: `color: surface` para lo que no se puede usar (habitación sin cupo o sin fechas, reserva anulada); el texto conserva contraste.
- **Shadow Strategy:** ninguna (ver Elevation & Depth).
- **Internal Padding:** 16 (voucher 20).

### Inputs / Fields
- **Style:** `OutlinedInputBorder` radio 14, borde `outline`, relleno `surfaceContainerLowest`, padding 16, `prefixIcon` en `onSurfaceVariant`. Siempre `labelText` (no solo hint) e ícono al inicio.
- **Focus:** borde `primary` de 2.
- **Error / Disabled:** borde `error` (2 al enfocar); deshabilitado `outlineVariant`. Los campos se deshabilitan mientras se envía.

### Navigation
- AppBar sobre `surface`, título `titleLarge` a la izquierda. El catálogo lleva en acciones "Mis Reservas" (`TextButton.icon`) y la cuenta: `IconButton` "Ingresar" sin sesión, avatar con inicial en `primaryContainer` y menú "Mi cuenta" con sesión. Sin barra de navegación inferior.

### SelloEstado (firma)
Pastilla de estado: fondo y texto de `PosadaColores`, ícono de 16 y `labelMedium` 600. Tonos: `confirmada` (check), `pendiente` (reloj), `anulada` (bloqueo), `neutro`. Usar `tonoDeEstado(estado)` y `textoDeEstado(estado)`, que aceptan estados en español y del contrato; no mapear estados a mano en las pantallas.

### Boleto y Perforacion (firma)
Forma de toda reserva: arriba sellos, nombre y fechas grandes (Entrada → Salida, `titleLarge`); `Perforacion`; abajo código en monospace, pago, total en Fraunces terracota y acciones. Se usa en Mis Reservas y en el voucher; no en otro sitio.

### FajaAndina (firma)
Banda pintada (rombos ocre con centro páramo sobre terracota, ribetes crema) a todo el ancho, 18–22 de alto, excluida de semántica. Aparece en exactamente dos lugares: el pie de la cabecera del login y el borde superior del voucher.

### Bloques
- **`BloqueError`**: error de formulario o acción, `errorContainer`, radio 14, región viva.
- **`BloquePolitica`**: política de cancelación en ocre, porque define el reembolso (detalle y confirmar).
- **`Aviso`**: estado vacío o de error de pantalla completa, círculo de 72 con ícono y `Reintentar` tonal.
- **`Seccion`**: título de bloque `titleLarge` con ícono `primary` opcional, marcado como encabezado.

### Pantallas (patrones)
- **Login:** cabecera `surfaceContainerLow` con marca + `FajaAndina`; formulario de 480; error en `BloqueError` sobre el botón.
- **Catálogo:** `SliverAppBar.large` "Alojamientos"; tarjetas con foto 16:10, etiqueta de tipo, lugar, estrellas ocre + nota páramo, precio "Desde … / noche"; `RefreshIndicator`; sondeo silencioso cada 12 s; un fallo con datos en pantalla se muestra en línea sin taparlos.
- **Detalle:** galería `PageView` con contador; información con `Seccion`; "Tu estancia" con fechas y contadores; productos con total y "Reservar"; habitaciones sin cupo atenuadas.
- **Confirmar:** tarjeta resumen con total en vivo (región viva), política, datos del huésped, `SegmentedButton` de pago con nota explicativa, barra fija con Confirmar.
- **Mis Reservas:** lista de boletos; cancelar abre `AlertDialog` con penalidad (carmín) y reembolso (páramo).
- **Voucher:** boleto con faja arriba, sellos, fechas, total, perforación y QR sobre blanco con el código seleccionable.

## Do's and Don'ts

### Do:
- **Do** leer colores por rol (`Theme.of(context).colorScheme.*`, `PosadaColores.de(context).*`) y radios por `Formas.tarjeta/campo/sello`.
- **Do** probar cada cambio en claro y en oscuro; todo color nuevo necesita sus dos valores.
- **Do** poner precios con `usd()` en Fraunces `primary`, y fechas con `fecha()` (dd/MM/yyyy).
- **Do** dar `tooltip` a todo `IconButton`, `semanticLabel` a las fotos y `Semantics(header: true)` a los títulos de bloque (ya lo hace `Seccion`).
- **Do** usar `SelloEstado` con `tonoDeEstado()` para cualquier estado de reserva o pago.
- **Do** conservar los textos, tooltips y keys que usan los tests (`mobile_flutter/test/app_test.dart`): tooltips `Ingresar` y `Mi cuenta`; keys `correo`, `clave`, `enviar`; textos `Reintentar`, `Cargar más`, `Cerrar sesión`, `Crear una cuenta`, `No hay servicios disponibles`, `Precio no disponible`, `Escribe un correo válido`; el `CircularProgressIndicator` de carga inicial del catálogo.
- **Do** mantener el rediseño en la capa visual (`tema/`, `screens/`). `services/`, `providers/`, `models/` y `config/` quedan fuera: no se tocan para cambiar la apariencia.

### Don't:
- **Don't** generar el esquema con `ColorScheme.fromSeed`.
- **Don't** usar `primary` (terracota) para errores ni `error` (carmín) para acciones que no sean destructivas.
- **Don't** añadir sombras, elevación o `surfaceTint`.
- **Don't** usar `FajaAndina` fuera del login y del voucher, ni inventar otros ornamentos.
- **Don't** usar la forma de boleto (`Perforacion`) para algo que no sea una reserva.
- **Don't** pintar el QR sobre `surface` u otro color que no sea blanco.
- **Don't** usar Fraunces por debajo de `titleLarge` ni para texto de párrafo.
- **Don't** introducir radios fuera de 10 / 14 / 20 / 28 / píldora.

## Accesibilidad

- **Contraste (WCAG AA, medido sobre los valores del tema):** claro: terracota sobre crema 5,4:1 y sobre contenedor bajo 5,0:1; blanco sobre terracota 5,9:1; carmín sobre crema 7,2:1; café variante sobre contenedor bajo 7,2:1; ocre 5,1:1 y páramo 5,3:1 sobre contenedor bajo; sellos ≥ 6:1. Oscuro: terracota encendida sobre fondo 8,8:1; carmín claro 9,9:1; texto variante 9,5:1; sellos ≥ 6,9:1. Una pareja nueva debe medirse y llegar a 4,5:1.
- **Objetivos táctiles:** botones de 52 de alto; `IconButton`, `TextButton` y segmentos con mínimo 48.
- **Semántica:** faja y perforación excluidas (`ExcludeSemantics`); el QR se anuncia como imagen "Código QR de la reserva …"; estrellas como "N estrellas"; nota como "Calificación X de 10"; contador de fotos "Foto i de n"; `BloqueError` y el total de confirmar son regiones vivas.
- **Texto:** todo en sp; los textos largos usan `Flexible`/`Expanded` y `Wrap` para no desbordar.

## Huecos conocidos (sin probar en dispositivo)

Las revisiones se hicieron sobre renders web de 412×915 (claro y oscuro, en `.impeccable/review/`). Falta verificar en Android real:
- **Monospace en Android:** el código de reserva usa `fontFamily: 'monospace'`; la fuente de respaldo varía por fabricante.
- **Escaneo del QR:** no se ha escaneado el QR del voucher con un lector real (en claro ni en oscuro).
- **Letra grande:** diseños con escala de texto del sistema alta (1,3–2,0), sobre todo fechas grandes del boleto, barra fija de confirmar y `SegmentedButton` de pago.
- **Rango de fechas en pantallas muy estrechas:** la cabecera de `showDateRangePicker` (`titleMedium`) en anchos menores a 360.
