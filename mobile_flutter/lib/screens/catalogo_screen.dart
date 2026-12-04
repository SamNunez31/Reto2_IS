import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../models/servicio_item.dart';
import '../providers/app_state_provider.dart';
import '../tema/colores_posada.dart';
import '../tema/tema_posada.dart';
import 'comunes.dart';
import 'detalle_screen.dart';

class CatalogoScreen extends StatefulWidget {
  const CatalogoScreen({super.key});

  @override
  State<CatalogoScreen> createState() => _CatalogoScreenState();
}

class _CatalogoScreenState extends State<CatalogoScreen> {
  Timer? _sondeo;

  AppStateProvider get _estado => context.read<AppStateProvider>();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _estado.cargarCatalogo();
    });
    // Sondeo silencioso: refleja lo que se crea en Azure sin recargar la app.
    _sondeo = Timer.periodic(const Duration(seconds: 12), (_) {
      if (ModalRoute.of(context)?.isCurrent ?? true) {
        _estado.cargarCatalogo(silencioso: true);
      }
    });
  }

  @override
  void dispose() {
    _sondeo?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final estado = context.watch<AppStateProvider>();
    final cargandoInicio = estado.cargando && estado.catalogo.isEmpty;
    return Scaffold(
      body: RefreshIndicator(
        onRefresh: estado.cargarCatalogo,
        notificationPredicate: (_) => !cargandoInicio,
        child: CustomScrollView(
          physics: const AlwaysScrollableScrollPhysics(),
          slivers: [
            SliverAppBar.large(
              title: const Text('Alojamientos'),
              actions: [
                TextButton.icon(
                  onPressed: () async {
                    if (await asegurarSesion(context) && context.mounted) {
                      Navigator.pushNamed(context, '/mis-reservas');
                    }
                  },
                  icon: const Icon(Icons.luggage_outlined),
                  label: const Text('Mis Reservas'),
                ),
                _Cuenta(estado),
                const SizedBox(width: 8),
              ],
            ),
            if (cargandoInicio)
              const SliverFillRemaining(
                hasScrollBody: false,
                child: Center(child: CircularProgressIndicator()),
              )
            else if (estado.catalogo.isEmpty)
              SliverToBoxAdapter(
                child: Aviso(
                  mensaje: estado.error ?? 'No hay servicios disponibles',
                  reintentar: estado.cargarCatalogo,
                  esError: estado.error != null,
                ),
              )
            else
              SliverLayoutBuilder(
                // En pantallas anchas la lista no pasa de 640 y queda centrada.
                builder: (_, limites) => SliverPadding(
                  padding: EdgeInsets.fromLTRB(
                    _margen(limites.crossAxisExtent),
                    4,
                    _margen(limites.crossAxisExtent),
                    32,
                  ),
                  sliver: SliverList.list(
                    children: [
                      if (estado.error != null)
                        _ErrorEnLinea(mensaje: estado.error!, reintentar: estado.cargarCatalogo),
                      for (final s in estado.catalogo)
                        Padding(padding: const EdgeInsets.only(bottom: 16), child: _Tarjeta(s)),
                      if (estado.hayMas)
                        Padding(
                          padding: const EdgeInsets.only(top: 4),
                          child: OutlinedButton.icon(
                            onPressed: estado.cargando ? null : estado.cargarMas,
                            icon: const Icon(Icons.expand_more),
                            label: const Text('Cargar más'),
                          ),
                        ),
                    ],
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

double _margen(double ancho) => ancho > 672 ? (ancho - 640) / 2 : 16;

/// Fallo al refrescar cuando ya hay datos en pantalla: no tapa el catálogo.
class _ErrorEnLinea extends StatelessWidget {
  const _ErrorEnLinea({required this.mensaje, required this.reintentar});

  final String mensaje;
  final VoidCallback reintentar;

  @override
  Widget build(BuildContext context) {
    final esquema = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: Container(
        padding: const EdgeInsets.fromLTRB(16, 8, 8, 8),
        decoration: BoxDecoration(
          color: esquema.errorContainer,
          borderRadius: BorderRadius.circular(Formas.campo),
        ),
        child: Row(
          children: [
            Icon(Icons.cloud_off, color: esquema.onErrorContainer),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                mensaje,
                style: Theme.of(context).textTheme.bodyMedium
                    ?.copyWith(color: esquema.onErrorContainer),
              ),
            ),
            TextButton(
              onPressed: reintentar,
              style: TextButton.styleFrom(foregroundColor: esquema.onErrorContainer),
              child: const Text('Reintentar'),
            ),
          ],
        ),
      ),
    );
  }
}

class _Cuenta extends StatelessWidget {
  const _Cuenta(this.estado);

  final AppStateProvider estado;

  /// Pide confirmación antes de cerrar la sesión; tono normal, con los colores del tema.
  Future<void> _confirmarSalida(BuildContext context) async {
    final salir = await showDialog<bool>(
      context: context,
      builder: (dialogo) => AlertDialog(
        title: const Text('¿Cerrar sesión?'),
        content: const Text('Para ver tus reservas tendrás que ingresar de nuevo.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogo, false),
            child: const Text('Cancelar'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialogo, true),
            child: const Text('Cerrar sesión'),
          ),
        ],
      ),
    );
    if (salir ?? false) await estado.cerrarSesion();
  }

  @override
  Widget build(BuildContext context) {
    final sesion = estado.sesion;
    if (sesion == null) {
      return IconButton(
        tooltip: 'Ingresar',
        onPressed: () => Navigator.pushNamed(context, '/login'),
        icon: const Icon(Icons.login),
      );
    }
    final esquema = Theme.of(context).colorScheme;
    final base = sesion.nombres.trim().isNotEmpty ? sesion.nombres.trim() : sesion.email.trim();
    final inicial = base.isEmpty ? null : base[0].toUpperCase();
    return PopupMenuButton<String>(
      tooltip: 'Mi cuenta',
      onSelected: (_) => _confirmarSalida(context),
      icon: CircleAvatar(
        radius: 16,
        backgroundColor: esquema.primaryContainer,
        foregroundColor: esquema.onPrimaryContainer,
        child: inicial == null
            ? const Icon(Icons.person_outline, size: 20)
            : Text(inicial, style: const TextStyle(fontWeight: FontWeight.w700)),
      ),
      itemBuilder: (_) => [
        PopupMenuItem(enabled: false, child: Text(sesion.email)),
        const PopupMenuItem(
          value: 'salir',
          child: Row(children: [Icon(Icons.logout), SizedBox(width: 12), Text('Cerrar sesión')]),
        ),
      ],
    );
  }
}

class _Tarjeta extends StatelessWidget {
  const _Tarjeta(this.s);

  final ServicioItem s;

  @override
  Widget build(BuildContext context) {
    final esquema = Theme.of(context).colorScheme;
    final texto = Theme.of(context).textTheme;
    final lugar = [s.ciudad, s.provincia].nonNulls.join(' · ');
    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: () =>
            Navigator.push(context, MaterialPageRoute(builder: (_) => DetalleScreen(servicio: s))),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // Con foto, 16:10; sin foto, una franja baja para no gastar pantalla.
            if (s.imagenUrl != null)
              AspectRatio(
                aspectRatio: 16 / 10,
                child: Stack(
                  fit: StackFit.expand,
                  children: [
                    Image.network(
                      s.imagenUrl!,
                      fit: BoxFit.cover,
                      semanticLabel: 'Foto de ${s.nombre}',
                      loadingBuilder: (_, imagen, progreso) =>
                          progreso == null ? imagen : ColoredBox(color: esquema.surfaceContainer),
                      errorBuilder: (_, _, _) => const _SinFoto(),
                    ),
                    if (s.tipo != null)
                      Positioned(left: 12, top: 12, child: _EtiquetaTipo(s.tipo!)),
                  ],
                ),
              )
            else
              SizedBox(
                height: 88,
                child: Stack(
                  fit: StackFit.expand,
                  children: [
                    const _SinFoto(),
                    if (s.tipo != null)
                      Positioned(left: 12, top: 12, child: _EtiquetaTipo(s.tipo!)),
                  ],
                ),
              ),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 14, 16, 16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(s.nombre, style: texto.titleLarge),
                  if (lugar.isNotEmpty) ...[
                    const SizedBox(height: 4),
                    Row(
                      children: [
                        Icon(Icons.place_outlined, size: 18, color: esquema.onSurfaceVariant),
                        const SizedBox(width: 4),
                        Expanded(
                          child: Text(
                            lugar,
                            style: texto.bodyMedium?.copyWith(color: esquema.onSurfaceVariant),
                          ),
                        ),
                      ],
                    ),
                  ],
                  if (s.estrellas != null || s.calificacion != null) ...[
                    const SizedBox(height: 10),
                    _Valoracion(s),
                  ],
                  const SizedBox(height: 14),
                  _Precio(s.precio),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Tipo de alojamiento sobre la foto, legible sobre cualquier imagen.
class _EtiquetaTipo extends StatelessWidget {
  const _EtiquetaTipo(this.tipo);

  final String tipo;

  @override
  Widget build(BuildContext context) {
    final esquema = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: esquema.surface,
        borderRadius: BorderRadius.circular(Formas.sello),
      ),
      child: Text(
        tipo,
        style: Theme.of(context).textTheme.labelMedium
            ?.copyWith(color: esquema.onSurface, fontWeight: FontWeight.w600),
      ),
    );
  }
}

/// Categoría en estrellas (íconos) y calificación de huéspedes.
class _Valoracion extends StatelessWidget {
  const _Valoracion(this.s);

  final ServicioItem s;

  @override
  Widget build(BuildContext context) {
    final esquema = Theme.of(context).colorScheme;
    final marca = PosadaColores.de(context);
    final texto = Theme.of(context).textTheme;
    final estrellas = (s.estrellas ?? 0).clamp(0, 5);
    final calificacion = s.calificacion;
    final resenas = s.resenas ?? 0;
    return Wrap(
      spacing: 12,
      runSpacing: 8,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        if (estrellas > 0)
          Semantics(
            label: '$estrellas ${estrellas == 1 ? 'estrella' : 'estrellas'}',
            child: ExcludeSemantics(
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  for (var i = 0; i < estrellas; i++)
                    Icon(Icons.star_rounded, size: 18, color: marca.estrella),
                ],
              ),
            ),
          ),
        if (calificacion != null)
          Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: esquema.secondaryContainer,
                  borderRadius: BorderRadius.circular(Formas.sello),
                ),
                child: Text(
                  calificacion.toStringAsFixed(1),
                  semanticsLabel: 'Calificación ${calificacion.toStringAsFixed(1)} de 10',
                  style: texto.labelLarge?.copyWith(color: esquema.onSecondaryContainer),
                ),
              ),
              const SizedBox(width: 6),
              Text(
                '$resenas ${resenas == 1 ? 'reseña' : 'reseñas'}',
                style: texto.bodySmall?.copyWith(color: esquema.onSurfaceVariant),
              ),
            ],
          ),
      ],
    );
  }
}

/// Precio "desde" por noche. Sin dato, se dice; no se inventa.
class _Precio extends StatelessWidget {
  const _Precio(this.precio);

  final double? precio;

  @override
  Widget build(BuildContext context) {
    final esquema = Theme.of(context).colorScheme;
    final texto = Theme.of(context).textTheme;
    final precio = this.precio;
    if (precio == null) {
      return Text(
        'Precio no disponible',
        style: texto.bodyMedium?.copyWith(color: esquema.onSurfaceVariant),
      );
    }
    final apagado = texto.bodyMedium?.copyWith(color: esquema.onSurfaceVariant);
    return Text.rich(
      TextSpan(
        children: [
          TextSpan(text: 'Desde ', style: apagado),
          TextSpan(
            text: 'US\$ ${precio.toStringAsFixed(2)}',
            style: texto.titleLarge?.copyWith(color: esquema.primary),
          ),
          TextSpan(text: ' / noche', style: apagado),
        ],
      ),
    );
  }
}

class _SinFoto extends StatelessWidget {
  const _SinFoto();

  @override
  Widget build(BuildContext context) {
    final esquema = Theme.of(context).colorScheme;
    return ColoredBox(
      color: esquema.surfaceContainer,
      child: Align(
        alignment: const Alignment(0.85, 0),
        child: Icon(Icons.holiday_village_outlined, size: 40, color: esquema.onSurfaceVariant),
      ),
    );
  }
}
