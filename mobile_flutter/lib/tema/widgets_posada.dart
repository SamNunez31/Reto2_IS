import 'package:material_ui/material_ui.dart';

import 'colores_posada.dart';
import 'tema_posada.dart';

/// Banda textil andina: rombos ocre con centro verde sobre fondo terracota.
/// Es el único ornamento de la app; se usa en la cabecera del login y en el
/// voucher. Es decorativa, así que no se anuncia al lector de pantalla.
class FajaAndina extends StatelessWidget {
  const FajaAndina({super.key, this.alto = 20});

  final double alto;

  @override
  Widget build(BuildContext context) {
    return ExcludeSemantics(
      child: RepaintBoundary(
        child: SizedBox(
          height: alto,
          width: double.infinity,
          child: CustomPaint(painter: _PintorFaja(PosadaColores.de(context).hilos)),
        ),
      ),
    );
  }
}

class _PintorFaja extends CustomPainter {
  _PintorFaja(this.hilos);

  final List<Color> hilos;

  @override
  void paint(Canvas canvas, Size size) {
    final fondo = Paint()..color = hilos[0];
    final rombo = Paint()..color = hilos[1];
    final centro = Paint()..color = hilos[2];
    final linea = Paint()..color = hilos[3];

    final h = size.height;
    canvas.drawRect(Offset.zero & size, fondo);

    // Ribetes finos arriba y abajo, como el borde de una faja tejida.
    final ribete = (h * 0.08).clamp(1.0, 2.0);
    canvas.drawRect(Rect.fromLTWH(0, h * 0.12, size.width, ribete), linea);
    canvas.drawRect(Rect.fromLTWH(0, h * 0.88 - ribete, size.width, ribete), linea);

    // Rombos repetidos; el ancho se ajusta para que la fila cierre completa.
    final alturaRombo = h * 0.56;
    final paso = alturaRombo * 1.5;
    final cantidad = (size.width / paso).ceil().clamp(1, 400);
    final ancho = size.width / cantidad;
    final medio = h / 2;
    for (var i = 0; i < cantidad; i++) {
      final cx = ancho * i + ancho / 2;
      canvas.drawPath(_rombo(cx, medio, alturaRombo * 0.62, alturaRombo / 2), rombo);
      canvas.drawPath(_rombo(cx, medio, alturaRombo * 0.26, alturaRombo * 0.21), centro);
      // Punto entre rombo y rombo.
      canvas.drawPath(_rombo(ancho * i, medio, h * 0.06, h * 0.06), linea);
    }
  }

  Path _rombo(double cx, double cy, double rx, double ry) => Path()
    ..moveTo(cx, cy - ry)
    ..lineTo(cx + rx, cy)
    ..lineTo(cx, cy + ry)
    ..lineTo(cx - rx, cy)
    ..close();

  @override
  bool shouldRepaint(_PintorFaja anterior) => anterior.hilos != hilos;
}

/// Tonos del sello de estado.
enum TonoSello { confirmada, pendiente, anulada, neutro }

/// Tono según el estado que devuelve el backend (en español o del contrato).
TonoSello tonoDeEstado(String? estado) {
  switch (estado?.toUpperCase()) {
    case 'CONFIRMADA' || 'CONFIRMED' || 'PAGADA' || 'PAGADO' || 'COMPLETADA' || 'COMPLETED' ||
          'EN_CURSO':
      return TonoSello.confirmada;
    case 'PENDIENTE' || 'PENDING':
      return TonoSello.pendiente;
    case 'CANCELADA' || 'CANCELLED' || 'RECHAZADA' || 'EXPIRADA':
      return TonoSello.anulada;
    default:
      return TonoSello.neutro;
  }
}

/// "CONFIRMADA" / "EN_CURSO" → "Confirmada" / "En curso".
String textoDeEstado(String estado) {
  final limpio = estado.replaceAll('_', ' ').toLowerCase();
  return limpio.isEmpty ? limpio : limpio[0].toUpperCase() + limpio.substring(1);
}

/// Sello compacto para estados: reserva confirmada, pago pendiente, sin cupo…
class SelloEstado extends StatelessWidget {
  const SelloEstado({super.key, required this.texto, this.tono = TonoSello.neutro, this.icono});

  final String texto;
  final TonoSello tono;
  final IconData? icono;

  @override
  Widget build(BuildContext context) {
    final marca = PosadaColores.de(context);
    final esquema = Theme.of(context).colorScheme;
    final (fondo, frente) = switch (tono) {
      TonoSello.confirmada => (marca.confirmada, marca.sobreConfirmada),
      TonoSello.pendiente => (marca.pendiente, marca.sobrePendiente),
      TonoSello.anulada => (marca.anulada, marca.sobreAnulada),
      TonoSello.neutro => (esquema.surfaceContainerHigh, esquema.onSurfaceVariant),
    };
    final icono = this.icono ??
        switch (tono) {
          TonoSello.confirmada => Icons.check_circle_outline,
          TonoSello.pendiente => Icons.schedule,
          TonoSello.anulada => Icons.block,
          TonoSello.neutro => null,
        };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: fondo,
        borderRadius: BorderRadius.circular(Formas.sello),
      ),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        if (icono != null) ...[
          Icon(icono, size: 16, color: frente),
          const SizedBox(width: 6),
        ],
        Flexible(
          child: Text(
            texto,
            style: Theme.of(context).textTheme.labelMedium?.copyWith(
                  color: frente,
                  fontWeight: FontWeight.w600,
                ),
          ),
        ),
      ]),
    );
  }
}

/// Error de un formulario o de una acción, en un bloque tonal con ícono.
/// Se anuncia como región viva para el lector de pantalla.
class BloqueError extends StatelessWidget {
  const BloqueError(this.mensaje, {super.key});

  final String mensaje;

  @override
  Widget build(BuildContext context) {
    final esquema = Theme.of(context).colorScheme;
    return Semantics(
      liveRegion: true,
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: esquema.errorContainer,
          borderRadius: BorderRadius.circular(Formas.campo),
        ),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(Icons.error_outline, color: esquema.onErrorContainer),
          const SizedBox(width: 12),
          Expanded(
            child: Text(
              mensaje,
              style: Theme.of(context)
                  .textTheme
                  .bodyMedium
                  ?.copyWith(color: esquema.onErrorContainer),
            ),
          ),
        ]),
      ),
    );
  }
}

/// Política de cancelación en un bloque ocre, porque define el reembolso.
class BloquePolitica extends StatelessWidget {
  const BloquePolitica({super.key, required this.nombre, this.descripcion});

  final String nombre;
  final String? descripcion;

  @override
  Widget build(BuildContext context) {
    final esquema = Theme.of(context).colorScheme;
    final texto = Theme.of(context).textTheme;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: esquema.tertiaryContainer,
        borderRadius: BorderRadius.circular(Formas.campo),
      ),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Icon(Icons.policy_outlined, color: esquema.onTertiaryContainer),
        const SizedBox(width: 12),
        Expanded(
          child: Text.rich(
            TextSpan(children: [
              TextSpan(
                text: 'Cancelación $nombre',
                style: texto.titleSmall?.copyWith(color: esquema.onTertiaryContainer),
              ),
              if (descripcion != null)
                TextSpan(
                  text: '\n$descripcion',
                  style: texto.bodyMedium?.copyWith(color: esquema.onTertiaryContainer),
                ),
            ]),
          ),
        ),
      ]),
    );
  }
}

/// Título de un bloque dentro de una pantalla (más aire arriba que abajo).
class Seccion extends StatelessWidget {
  const Seccion(this.titulo, {super.key, this.icono});

  final String titulo;
  final IconData? icono;

  @override
  Widget build(BuildContext context) {
    final esquema = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.only(top: 24, bottom: 8),
      child: Semantics(
        header: true,
        child: Row(children: [
          if (icono != null) ...[
            Icon(icono, size: 20, color: esquema.primary),
            const SizedBox(width: 8),
          ],
          Expanded(child: Text(titulo, style: Theme.of(context).textTheme.titleLarge)),
        ]),
      ),
    );
  }
}

/// Línea perforada con muescas a los lados, como el talón de un boleto.
class Perforacion extends StatelessWidget {
  const Perforacion({super.key});

  @override
  Widget build(BuildContext context) {
    final esquema = Theme.of(context).colorScheme;
    return ExcludeSemantics(
      child: SizedBox(
        height: 20,
        child: CustomPaint(
          painter: _PintorPerforacion(
            muesca: Theme.of(context).scaffoldBackgroundColor,
            borde: esquema.outlineVariant,
          ),
        ),
      ),
    );
  }
}

class _PintorPerforacion extends CustomPainter {
  _PintorPerforacion({required this.muesca, required this.borde});

  final Color muesca;
  final Color borde;

  @override
  void paint(Canvas canvas, Size size) {
    final medio = size.height / 2;
    final linea = Paint()
      ..color = borde
      ..strokeWidth = 1.5
      ..strokeCap = StrokeCap.round;
    for (var x = 18.0; x < size.width - 18; x += 10) {
      canvas.drawLine(Offset(x, medio), Offset(x + 4, medio), linea);
    }
    final relleno = Paint()..color = muesca;
    final contorno = Paint()
      ..color = borde
      ..style = PaintingStyle.stroke;
    for (final x in [0.0, size.width]) {
      canvas.drawCircle(Offset(x, medio), 9, relleno);
      canvas.drawCircle(Offset(x, medio), 9, contorno);
    }
  }

  @override
  bool shouldRepaint(_PintorPerforacion anterior) =>
      anterior.muesca != muesca || anterior.borde != borde;
}
