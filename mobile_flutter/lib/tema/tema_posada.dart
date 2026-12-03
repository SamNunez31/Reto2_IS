import 'package:material_ui/material_ui.dart';

import 'colores_posada.dart';

/// Tema "Andino cálido" de Posada EC: tierra, tejido y páramo.
///
/// Los colores salen de esquemas hechos a mano (no `fromSeed`) para que la
/// terracota y el verde páramo no se laven. Las pantallas usan roles
/// (`colorScheme.primary`, `PosadaColores.de(context).pendiente`…), nunca hex.

const _familiaTitulos = 'Fraunces';

/// Fraunces es variable: peso, suavidad de las serifas y tamaño óptico.
List<FontVariation> _fraunces(double peso, {double optico = 48}) => [
      FontVariation('wght', peso),
      const FontVariation('SOFT', 100), // serifas redondeadas, más cálidas
      FontVariation('opsz', optico),
    ];

TextStyle _titulo(double tamano, double alto, double peso, {double optico = 48, double espaciado = 0}) =>
    TextStyle(
      fontFamily: _familiaTitulos,
      fontSize: tamano,
      height: alto / tamano,
      fontWeight: peso >= 600 ? FontWeight.w600 : FontWeight.w500,
      fontVariations: _fraunces(peso, optico: optico),
      letterSpacing: espaciado,
    );

/// Escala tipográfica: Fraunces en display, headline y titleLarge; el resto
/// queda en la fuente del sistema (Roboto en Android). Todo en sp.
TextTheme _tipos(TextTheme base) => base.copyWith(
      displayLarge: _titulo(52, 60, 560, optico: 144, espaciado: -1),
      displayMedium: _titulo(42, 50, 560, optico: 120, espaciado: -0.8),
      displaySmall: _titulo(34, 42, 580, optico: 96, espaciado: -0.5),
      headlineLarge: _titulo(30, 38, 600, optico: 72, espaciado: -0.4),
      headlineMedium: _titulo(26, 34, 600, optico: 60, espaciado: -0.3),
      headlineSmall: _titulo(22, 30, 600, optico: 48, espaciado: -0.2),
      titleLarge: _titulo(20, 28, 600, optico: 36),
      titleMedium: base.titleMedium?.copyWith(fontWeight: FontWeight.w600, letterSpacing: 0.1),
      titleSmall: base.titleSmall?.copyWith(fontWeight: FontWeight.w600),
      bodyLarge: base.bodyLarge?.copyWith(height: 1.5),
      bodyMedium: base.bodyMedium?.copyWith(height: 1.45),
      labelLarge: base.labelLarge?.copyWith(fontWeight: FontWeight.w600, letterSpacing: 0.2),
    );

const _esquemaClaro = ColorScheme(
  brightness: Brightness.light,
  primary: Color(0xFFA8471E), // terracota
  onPrimary: Color(0xFFFFFFFF),
  primaryContainer: Color(0xFFF6D9C8),
  onPrimaryContainer: Color(0xFF4A1A06),
  secondary: Color(0xFF3F6B4E), // verde páramo
  onSecondary: Color(0xFFFFFFFF),
  secondaryContainer: Color(0xFFD3E6D6),
  onSecondaryContainer: Color(0xFF13301F),
  tertiary: Color(0xFF8A5A00), // ocre
  onTertiary: Color(0xFFFFFFFF),
  tertiaryContainer: Color(0xFFF7DFA8),
  onTertiaryContainer: Color(0xFF2E1F00),
  // Carmín: se distingue de la terracota de acción.
  error: Color(0xFFA3123A),
  onError: Color(0xFFFFFFFF),
  errorContainer: Color(0xFFFFD9DE),
  onErrorContainer: Color(0xFF3F0014),
  surface: Color(0xFFFBF6EE), // crema
  onSurface: Color(0xFF2B1D14), // café
  onSurfaceVariant: Color(0xFF5E4A3B),
  surfaceContainerLowest: Color(0xFFFFFFFF),
  surfaceContainerLow: Color(0xFFF5EDE0),
  surfaceContainer: Color(0xFFEFE4D3),
  surfaceContainerHigh: Color(0xFFE8DAC5),
  surfaceContainerHighest: Color(0xFFE1D1BA),
  outline: Color(0xFF8C7666),
  outlineVariant: Color(0xFFD9C8B6),
  inverseSurface: Color(0xFF3A2C22),
  onInverseSurface: Color(0xFFFBF0E4),
  inversePrimary: Color(0xFFF0A27C),
  shadow: Color(0xFF000000),
  scrim: Color(0xFF000000),
  surfaceTint: Color(0xFFA8471E),
);

const _esquemaOscuro = ColorScheme(
  brightness: Brightness.dark,
  primary: Color(0xFFF0A27C), // terracota encendida
  onPrimary: Color(0xFF4F1C06),
  primaryContainer: Color(0xFF7E3516),
  onPrimaryContainer: Color(0xFFFFDBCB),
  secondary: Color(0xFFA3CFAF),
  onSecondary: Color(0xFF0D3820),
  secondaryContainer: Color(0xFF285239),
  onSecondaryContainer: Color(0xFFC9EBD1),
  tertiary: Color(0xFFE9C16C),
  onTertiary: Color(0xFF3F2C00),
  tertiaryContainer: Color(0xFF5C3F00),
  onTertiaryContainer: Color(0xFFFFE0A0),
  error: Color(0xFFFFB2BE),
  onError: Color(0xFF5C0020),
  errorContainer: Color(0xFF8C0A2E),
  onErrorContainer: Color(0xFFFFD9DE),
  surface: Color(0xFF1C1410), // café profundo
  onSurface: Color(0xFFF2E6DA),
  onSurfaceVariant: Color(0xFFD2BFAE),
  surfaceContainerLowest: Color(0xFF150F0B),
  surfaceContainerLow: Color(0xFF251B16),
  surfaceContainer: Color(0xFF2E231D),
  surfaceContainerHigh: Color(0xFF382B24),
  surfaceContainerHighest: Color(0xFF43352D),
  outline: Color(0xFF9E8877),
  outlineVariant: Color(0xFF4E3F35),
  inverseSurface: Color(0xFFF2E6DA),
  onInverseSurface: Color(0xFF3A2C22),
  inversePrimary: Color(0xFFA8471E),
  shadow: Color(0xFF000000),
  scrim: Color(0xFF000000),
  surfaceTint: Color(0xFFF0A27C),
);

/// Radios del sistema de formas.
abstract final class Formas {
  static const tarjeta = 20.0;
  static const campo = 14.0;
  static const sello = 10.0;
}

const _altoBoton = Size(64, 52);
const _pildora = StadiumBorder();

ThemeData temaClaro() => _tema(_esquemaClaro, PosadaColores.claro);

ThemeData temaOscuro() => _tema(_esquemaOscuro, PosadaColores.oscuro);

ThemeData _tema(ColorScheme c, PosadaColores marca) {
  final base = ThemeData(colorScheme: c, useMaterial3: true);
  final tipos = _tipos(base.textTheme).apply(bodyColor: c.onSurface, displayColor: c.onSurface);
  final bordeCampo = OutlineInputBorder(
    borderRadius: BorderRadius.circular(Formas.campo),
    borderSide: BorderSide(color: c.outline),
  );
  final etiquetaBoton = tipos.labelLarge?.copyWith(fontSize: 16);

  return base.copyWith(
    textTheme: tipos,
    scaffoldBackgroundColor: c.surface,
    extensions: [marca],
    appBarTheme: AppBarThemeData(
      backgroundColor: c.surface,
      foregroundColor: c.onSurface,
      surfaceTintColor: Colors.transparent,
      scrolledUnderElevation: 0,
      centerTitle: false,
      titleTextStyle: tipos.titleLarge,
    ),
    cardTheme: CardThemeData(
      color: c.surfaceContainerLow,
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(Formas.tarjeta),
        side: BorderSide(color: c.outlineVariant),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        minimumSize: _altoBoton,
        shape: _pildora,
        textStyle: etiquetaBoton,
        padding: const EdgeInsets.symmetric(horizontal: 24),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        minimumSize: _altoBoton,
        shape: _pildora,
        textStyle: etiquetaBoton,
        foregroundColor: c.primary,
        side: BorderSide(color: c.outline),
        padding: const EdgeInsets.symmetric(horizontal: 24),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        minimumSize: const Size(48, 48),
        shape: _pildora,
        textStyle: tipos.labelLarge,
      ),
    ),
    iconButtonTheme: IconButtonThemeData(
      style: IconButton.styleFrom(minimumSize: const Size(48, 48)),
    ),
    inputDecorationTheme: InputDecorationThemeData(
      filled: true,
      fillColor: c.surfaceContainerLowest,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
      border: bordeCampo,
      enabledBorder: bordeCampo,
      focusedBorder: bordeCampo.copyWith(borderSide: BorderSide(color: c.primary, width: 2)),
      errorBorder: bordeCampo.copyWith(borderSide: BorderSide(color: c.error)),
      focusedErrorBorder: bordeCampo.copyWith(borderSide: BorderSide(color: c.error, width: 2)),
      disabledBorder: bordeCampo.copyWith(borderSide: BorderSide(color: c.outlineVariant)),
      prefixIconColor: c.onSurfaceVariant,
    ),
    chipTheme: ChipThemeData(
      backgroundColor: c.surfaceContainer,
      side: BorderSide.none,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Formas.sello)),
      labelStyle: tipos.labelLarge?.copyWith(color: c.onSurface),
      padding: const EdgeInsets.symmetric(horizontal: 4),
    ),
    segmentedButtonTheme: SegmentedButtonThemeData(
      style: SegmentedButton.styleFrom(
        minimumSize: const Size(48, 52),
        selectedBackgroundColor: c.secondaryContainer,
        selectedForegroundColor: c.onSecondaryContainer,
        side: BorderSide(color: c.outline),
        textStyle: tipos.labelLarge,
      ),
    ),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: c.inverseSurface,
      contentTextStyle: tipos.bodyMedium?.copyWith(color: c.onInverseSurface),
      actionTextColor: c.inversePrimary,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Formas.campo)),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: c.surfaceContainerLow,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(28)),
      titleTextStyle: tipos.headlineSmall,
      contentTextStyle: tipos.bodyLarge?.copyWith(color: c.onSurfaceVariant),
    ),
    datePickerTheme: DatePickerThemeData(
      backgroundColor: c.surface,
      surfaceTintColor: Colors.transparent,
      headerBackgroundColor: c.primaryContainer,
      headerForegroundColor: c.onPrimaryContainer,
      headerHeadlineStyle: tipos.headlineSmall,
      rangePickerHeaderHeadlineStyle: tipos.titleMedium,
      rangePickerHeaderForegroundColor: c.onSurface,
      rangeSelectionBackgroundColor: c.primaryContainer,
    ),
    progressIndicatorTheme: ProgressIndicatorThemeData(
      color: c.primary,
      circularTrackColor: c.surfaceContainerHigh,
    ),
    dividerTheme: DividerThemeData(color: c.outlineVariant, thickness: 1, space: 1),
    listTileTheme: ListTileThemeData(
      iconColor: c.onSurfaceVariant,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Formas.campo)),
    ),
    popupMenuTheme: PopupMenuThemeData(
      color: c.surfaceContainerLow,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Formas.campo)),
    ),
  );
}
