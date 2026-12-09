import 'package:material_ui/material_ui.dart';

/// Colores de marca que Material no trae como rol: estados de una reserva
/// y los hilos de la faja andina. Se leen con `PosadaColores.de(context)`.
@immutable
class PosadaColores extends ThemeExtension<PosadaColores> {
  const PosadaColores({
    required this.confirmada,
    required this.sobreConfirmada,
    required this.pendiente,
    required this.sobrePendiente,
    required this.anulada,
    required this.sobreAnulada,
    required this.estrella,
    required this.hilos,
  });

  /// Sello verde páramo: reserva confirmada o pagada.
  final Color confirmada;
  final Color sobreConfirmada;

  /// Sello ocre: pago pendiente o a la espera.
  final Color pendiente;
  final Color sobrePendiente;

  /// Sello apagado: anulada o sin cupo.
  final Color anulada;
  final Color sobreAnulada;

  /// Color de las estrellas y la calificación.
  final Color estrella;

  /// Hilos de la faja textil, en orden: fondo, rombo, zigzag, punto.
  final List<Color> hilos;

  static const claro = PosadaColores(
    confirmada: Color(0xFFD3E6D6),
    sobreConfirmada: Color(0xFF13301F),
    pendiente: Color(0xFFF7DFA8),
    sobrePendiente: Color(0xFF2E1F00),
    anulada: Color(0xFFE8DAC5),
    sobreAnulada: Color(0xFF5E4A3B),
    estrella: Color(0xFF8A5A00),
    hilos: [Color(0xFFA8471E), Color(0xFFF7DFA8), Color(0xFF3F6B4E), Color(0xFFFBF6EE)],
  );

  static const oscuro = PosadaColores(
    confirmada: Color(0xFF285239),
    sobreConfirmada: Color(0xFFC9EBD1),
    pendiente: Color(0xFF5C3F00),
    sobrePendiente: Color(0xFFFFE0A0),
    anulada: Color(0xFF382B24),
    sobreAnulada: Color(0xFFD2BFAE),
    estrella: Color(0xFFE9C16C),
    hilos: [Color(0xFF7E3516), Color(0xFFE9C16C), Color(0xFFA3CFAF), Color(0xFF1C1410)],
  );

  static PosadaColores de(BuildContext context) =>
      Theme.of(context).extension<PosadaColores>() ?? claro;

  @override
  PosadaColores copyWith({
    Color? confirmada,
    Color? sobreConfirmada,
    Color? pendiente,
    Color? sobrePendiente,
    Color? anulada,
    Color? sobreAnulada,
    Color? estrella,
    List<Color>? hilos,
  }) =>
      PosadaColores(
        confirmada: confirmada ?? this.confirmada,
        sobreConfirmada: sobreConfirmada ?? this.sobreConfirmada,
        pendiente: pendiente ?? this.pendiente,
        sobrePendiente: sobrePendiente ?? this.sobrePendiente,
        anulada: anulada ?? this.anulada,
        sobreAnulada: sobreAnulada ?? this.sobreAnulada,
        estrella: estrella ?? this.estrella,
        hilos: hilos ?? this.hilos,
      );

  @override
  PosadaColores lerp(PosadaColores? otro, double t) {
    if (otro == null) return this;
    Color mezcla(Color a, Color b) => Color.lerp(a, b, t)!;
    return PosadaColores(
      confirmada: mezcla(confirmada, otro.confirmada),
      sobreConfirmada: mezcla(sobreConfirmada, otro.sobreConfirmada),
      pendiente: mezcla(pendiente, otro.pendiente),
      sobrePendiente: mezcla(sobrePendiente, otro.sobrePendiente),
      anulada: mezcla(anulada, otro.anulada),
      sobreAnulada: mezcla(sobreAnulada, otro.sobreAnulada),
      estrella: mezcla(estrella, otro.estrella),
      hilos: [for (var i = 0; i < hilos.length; i++) mezcla(hilos[i], otro.hilos[i])],
    );
  }
}
