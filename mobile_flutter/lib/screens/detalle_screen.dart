import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../models/alojamiento.dart';
import '../models/servicio_item.dart';
import '../providers/app_state_provider.dart';
import '../services/api_service.dart';
import '../tema/tema_posada.dart';
import '../tema/widgets_posada.dart';
import 'comunes.dart';
import 'confirmar_screen.dart';

/// Detalle público: fechas, disponibilidad y elección de habitación.
class DetalleScreen extends StatefulWidget {
  const DetalleScreen({super.key, required this.servicio});

  final ServicioItem servicio;

  @override
  State<DetalleScreen> createState() => _DetalleScreenState();
}

class _DetalleScreenState extends State<DetalleScreen> {
  DetalleAlojamiento? _detalle;
  String? _errorDetalle;

  DateTimeRange? _fechas;
  int _adultos = 1;
  int _habitaciones = 1;
  List<Producto>? _productos;
  String? _errorCupo;
  bool _consultando = false;
  int _consulta = 0; // descarta respuestas de una consulta anterior

  // Solo visual: foto visible de la galería y barra colapsada.
  int _foto = 0;
  bool _colapsado = false;

  ApiService get _api => context.read<AppStateProvider>().api;
  int? get _id => int.tryParse(widget.servicio.id);

  @override
  void initState() {
    super.initState();
    _cargarDetalle();
  }

  Future<void> _cargarDetalle() async {
    setState(() => _errorDetalle = null);
    final id = _id;
    if (id == null) {
      setState(() => _errorDetalle = 'Este alojamiento no tiene un identificador válido.');
      return;
    }
    try {
      final detalle = await _api.getDetalle(id);
      if (mounted) setState(() => _detalle = detalle);
    } catch (e) {
      if (mounted) setState(() => _errorDetalle = mensajeDeError(e));
    }
  }

  Future<void> _elegirFechas() async {
    final hoy = DateUtils.dateOnly(DateTime.now());
    final elegidas = await showDateRangePicker(
      context: context,
      firstDate: hoy, // sin fechas pasadas
      lastDate: hoy.add(const Duration(days: 365)),
      initialDateRange: _fechas,
      helpText: 'Entrada y salida',
    );
    if (elegidas == null || !mounted) return;
    if (!elegidas.end.isAfter(elegidas.start)) {
      ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('La salida debe ser posterior a la entrada.')));
      return;
    }
    _fechas = elegidas;
    _consultar();
  }

  Future<void> _consultar() async {
    final fechas = _fechas;
    final consulta = ++_consulta;
    setState(() {
      _productos = null;
      _errorCupo = null;
      _consultando = fechas != null;
    });
    if (fechas == null) return;
    try {
      final productos = await _api.getDisponibilidad(
        alojamientoId: _id!,
        entrada: fechaApi(fechas.start),
        salida: fechaApi(fechas.end),
        adultos: _adultos,
        habitaciones: _habitaciones,
      );
      if (mounted && consulta == _consulta) setState(() => _productos = productos);
    } catch (e) {
      if (mounted && consulta == _consulta) setState(() => _errorCupo = mensajeDeError(e));
    } finally {
      if (mounted && consulta == _consulta) setState(() => _consultando = false);
    }
  }

  Future<void> _reservar(Producto p) async {
    final fechas = _fechas!;
    final adultos = _adultos;
    final habitaciones = _habitaciones;
    if (!await asegurarSesion(context) || !mounted) return;
    await Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => ConfirmarScreen(
          alojamientoId: _id!,
          alojamiento: widget.servicio.nombre,
          producto: p,
          fechas: fechas,
          adultos: adultos,
          habitaciones: habitaciones,
        ),
      ),
    );
    if (mounted) _consultar(); // el cupo pudo cambiar
  }

  Widget _contador(
    String etiqueta,
    IconData icono,
    int valor,
    int maximo,
    ValueChanged<int> cambiar,
  ) {
    void aplicar(int nuevo) {
      cambiar(nuevo);
      _consultar();
    }

    final esquema = Theme.of(context).colorScheme;
    return Row(
      children: [
        Icon(icono, color: esquema.onSurfaceVariant),
        const SizedBox(width: 12),
        Expanded(child: Text(etiqueta, style: Theme.of(context).textTheme.bodyLarge)),
        IconButton.outlined(
          tooltip: 'Quitar $etiqueta',
          onPressed: valor > 1 ? () => aplicar(valor - 1) : null,
          icon: const Icon(Icons.remove),
        ),
        SizedBox(
          width: 44,
          child: Text(
            '$valor',
            textAlign: TextAlign.center,
            style: Theme.of(context).textTheme.titleMedium,
          ),
        ),
        IconButton.outlined(
          tooltip: 'Agregar $etiqueta',
          onPressed: valor < maximo ? () => aplicar(valor + 1) : null,
          icon: const Icon(Icons.add),
        ),
      ],
    );
  }

  /// Fotos a todo el ancho con contador; sin fotos, un bloque tonal.
  Widget _galeria(DetalleAlojamiento d) {
    final esquema = Theme.of(context).colorScheme;
    if (d.fotos.isEmpty) {
      return ColoredBox(
        color: esquema.surfaceContainer,
        child: Center(
          child: Icon(Icons.holiday_village_outlined, size: 56, color: esquema.onSurfaceVariant),
        ),
      );
    }
    return Stack(
      fit: StackFit.expand,
      children: [
        PageView(
          onPageChanged: (i) => setState(() => _foto = i),
          children: [
            for (final url in d.fotos)
              Image.network(
                url,
                fit: BoxFit.cover,
                semanticLabel: 'Foto de ${widget.servicio.nombre}',
                loadingBuilder: (_, imagen, progreso) =>
                    progreso == null ? imagen : ColoredBox(color: esquema.surfaceContainer),
                errorBuilder: (_, _, _) => ColoredBox(
                  color: esquema.surfaceContainer,
                  child: Icon(Icons.image_not_supported_outlined, color: esquema.onSurfaceVariant),
                ),
              ),
          ],
        ),
        if (d.fotos.length > 1)
          Positioned(
            right: 16,
            bottom: 16,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
              decoration: BoxDecoration(
                color: esquema.inverseSurface.withValues(alpha: 0.85),
                borderRadius: BorderRadius.circular(Formas.sello),
              ),
              child: Text(
                '${_foto + 1} / ${d.fotos.length}',
                semanticsLabel: 'Foto ${_foto + 1} de ${d.fotos.length}',
                style: Theme.of(context).textTheme.labelMedium
                    ?.copyWith(color: esquema.onInverseSurface, fontWeight: FontWeight.w600),
              ),
            ),
          ),
      ],
    );
  }

  /// Línea con ícono al inicio, para dirección y horarios.
  Widget _dato(IconData icono, String texto) {
    final esquema = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icono, size: 20, color: esquema.onSurfaceVariant),
          const SizedBox(width: 10),
          Expanded(child: Text(texto, style: Theme.of(context).textTheme.bodyMedium)),
        ],
      ),
    );
  }

  List<Widget> _informacion(DetalleAlojamiento d) {
    final esquema = Theme.of(context).colorScheme;
    final texto = Theme.of(context).textTheme;
    final s = widget.servicio;
    final lugar = [s.tipo, s.ciudad, s.provincia].nonNulls.join(' · ');
    final hayHorario =
        d.entradaDesde != null ||
        d.salidaHasta != null ||
        (d.nochesMin != null && d.nochesMax != null);
    return [
      Text(s.nombre, style: texto.headlineMedium),
      if (lugar.isNotEmpty) ...[
        const SizedBox(height: 4),
        Text(lugar, style: texto.bodyLarge?.copyWith(color: esquema.onSurfaceVariant)),
      ],
      if (d.direccion != null) ...[
        const SizedBox(height: 12),
        _dato(Icons.place_outlined, d.direccion!),
      ],
      if (d.descripcion != null) ...[
        const Seccion('Sobre el alojamiento'),
        Text(d.descripcion!, style: texto.bodyLarge),
      ],
      if (d.servicios.isNotEmpty) ...[
        const Seccion('Servicios'),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [for (final servicio in d.servicios) Chip(label: Text(servicio))],
        ),
      ],
      if (hayHorario || d.politica != null) ...[
        const Seccion('Horarios y política'),
        if (d.entradaDesde != null) _dato(Icons.login, 'Entrada desde ${d.entradaDesde}'),
        if (d.salidaHasta != null) _dato(Icons.logout, 'Salida hasta ${d.salidaHasta}'),
        if (d.nochesMin != null && d.nochesMax != null)
          _dato(Icons.nights_stay_outlined, 'Estancia de ${d.nochesMin} a ${d.nochesMax} noches'),
        if (d.politica != null) _Politica(d.politica!),
      ],
    ];
  }

  Widget _producto(Producto p) {
    final esquema = Theme.of(context).colorScheme;
    final texto = Theme.of(context).textTheme;
    final desglose = [
      if (p.base != null) 'Hospedaje ${usd(p.base)}',
      if (p.servicio != null) 'Servicio ${usd(p.servicio)}',
      if (p.impuestos != null) 'Impuestos ${usd(p.impuestos)}',
      if (p.limpieza != null) 'Limpieza ${usd(p.limpieza)}',
    ].join(' · ');
    final cupo = [
      if (p.capacidad != null) 'Hasta ${p.capacidad} huéspedes',
      if (p.disponibles != null) '${p.disponibles} disponibles',
      if (p.noches != null) '${p.noches} noches',
    ].join(' · ');
    final reservable = p.id.isNotEmpty && p.total != null && p.disponibles != 0;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(child: Text(p.nombre, style: texto.titleLarge)),
                const SizedBox(width: 8),
                const SelloEstado(texto: 'Disponible', tono: TonoSello.confirmada),
              ],
            ),
            if (cupo.isNotEmpty) ...[
              const SizedBox(height: 4),
              Text(cupo, style: texto.bodyMedium?.copyWith(color: esquema.onSurfaceVariant)),
            ],
            const SizedBox(height: 14),
            Text.rich(
              TextSpan(
                children: [
                  TextSpan(
                    text: 'Total ',
                    style: texto.bodyMedium?.copyWith(color: esquema.onSurfaceVariant),
                  ),
                  TextSpan(
                    text: usd(p.total),
                    style: texto.headlineSmall?.copyWith(color: esquema.primary),
                  ),
                ],
              ),
            ),
            if (desglose.isNotEmpty) ...[
              const SizedBox(height: 4),
              Text(desglose, style: texto.bodySmall?.copyWith(color: esquema.onSurfaceVariant)),
            ],
            const SizedBox(height: 16),
            FilledButton(
              onPressed: reservable ? () => _reservar(p) : null,
              child: const Text('Reservar'),
            ),
          ],
        ),
      ),
    );
  }

  /// Tipos sin cupo (o antes de consultar): se muestran atenuados.
  Widget _habitacion(Habitacion h, String estado) {
    final esquema = Theme.of(context).colorScheme;
    final texto = Theme.of(context).textTheme;
    final datos = [
      if (h.capacidad != null) 'Hasta ${h.capacidad} huéspedes',
      if (h.camas != null) '${h.camas} camas',
      if (h.precioBase != null) 'Desde ${usd(h.precioBase)} por noche',
    ].join(' · ');
    return Card(
      color: esquema.surface,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(h.nombre, style: texto.titleMedium),
                  if (datos.isNotEmpty)
                    Text(datos, style: texto.bodySmall?.copyWith(color: esquema.onSurfaceVariant)),
                ],
              ),
            ),
            const SizedBox(width: 8),
            SelloEstado(
              texto: estado,
              tono: estado == 'Sin cupo' ? TonoSello.anulada : TonoSello.neutro,
            ),
          ],
        ),
      ),
    );
  }

  List<Widget> _disponibilidad(DetalleAlojamiento d) {
    final fechas = _fechas;
    final productos = _productos;
    final conCupo = {for (final p in productos ?? const <Producto>[]) p.nombre};
    return [
      const Seccion('Tu estancia', icono: Icons.event_available_outlined),
      Card(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              OutlinedButton.icon(
                onPressed: _elegirFechas,
                icon: const Icon(Icons.date_range),
                label: Text(
                  fechas == null
                      ? 'Elegir fechas'
                      : '${fecha(fechas.start)} – ${fecha(fechas.end)}',
                ),
              ),
              const SizedBox(height: 8),
              _contador('Adultos', Icons.person_outline, _adultos, 30, (v) => _adultos = v),
              const Divider(height: 8),
              _contador(
                'Habitaciones',
                Icons.bed_outlined,
                _habitaciones,
                20,
                (v) => _habitaciones = v,
              ),
            ],
          ),
        ),
      ),
      const SizedBox(height: 16),
      if (_consultando)
        const Padding(
          padding: EdgeInsets.all(24),
          child: Center(child: CircularProgressIndicator()),
        ),
      if (_errorCupo != null) Aviso(mensaje: _errorCupo!, reintentar: _consultar),
      if (productos != null && productos.isEmpty)
        Aviso(
          mensaje: 'No hay servicios disponibles para esas fechas y huéspedes.',
          reintentar: _consultar,
          esError: false,
        ),
      for (final p in productos ?? const <Producto>[])
        Padding(padding: const EdgeInsets.only(bottom: 12), child: _producto(p)),
      for (final h in d.habitaciones)
        if (!conCupo.contains(h.nombre))
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: _habitacion(h, productos == null ? 'Elige fechas' : 'Sin cupo'),
          ),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final detalle = _detalle;
    if (_errorDetalle != null || detalle == null) {
      return Scaffold(
        appBar: AppBar(title: Text(widget.servicio.nombre)),
        body: _errorDetalle != null
            ? Aviso(mensaje: _errorDetalle!, reintentar: _cargarDetalle)
            : const Center(child: CircularProgressIndicator()),
      );
    }
    final ancho = MediaQuery.sizeOf(context).width;
    final margen = ancho > 672 ? (ancho - 640) / 2 : 16.0;
    final altoFoto = (ancho * 10 / 16).clamp(200.0, 360.0);
    return Scaffold(
      body: NotificationListener<ScrollUpdateNotification>(
        // El título aparece solo cuando la foto ya se fue; expandida, manda la foto.
        onNotification: (n) {
          final colapsado = n.metrics.pixels > altoFoto - kToolbarHeight - 24;
          if (n.depth == 0 && colapsado != _colapsado) setState(() => _colapsado = colapsado);
          return false;
        },
        child: CustomScrollView(
          slivers: [
            SliverAppBar(
              pinned: true,
              expandedHeight: altoFoto,
              title: AnimatedOpacity(
                opacity: _colapsado ? 1 : 0,
                duration: const Duration(milliseconds: 150),
                child: Text(widget.servicio.nombre),
              ),
              flexibleSpace: FlexibleSpaceBar(background: _galeria(detalle)),
              // Botón atrás legible sobre la foto.
              leading: Padding(
                padding: const EdgeInsets.all(4),
                child: IconButton.filledTonal(
                  tooltip: MaterialLocalizations.of(context).backButtonTooltip,
                  onPressed: () => Navigator.maybePop(context),
                  icon: const Icon(Icons.arrow_back),
                ),
              ),
            ),
            SliverPadding(
              padding: EdgeInsets.fromLTRB(margen, 20, margen, 32),
              sliver: SliverList.list(
                children: [..._informacion(detalle), ..._disponibilidad(detalle)],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Política de cancelación en un bloque tonal, porque afecta al reembolso.
class _Politica extends StatelessWidget {
  const _Politica(this.politica);

  final Politica politica;

  @override
  Widget build(BuildContext context) {
    final esquema = Theme.of(context).colorScheme;
    final texto = Theme.of(context).textTheme;
    return Container(
      margin: const EdgeInsets.only(top: 4),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: esquema.tertiaryContainer,
        borderRadius: BorderRadius.circular(Formas.campo),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(Icons.policy_outlined, color: esquema.onTertiaryContainer),
          const SizedBox(width: 12),
          Expanded(
            child: Text.rich(
              TextSpan(
                children: [
                  TextSpan(
                    text: 'Cancelación ${politica.nombre}',
                    style: texto.titleSmall?.copyWith(color: esquema.onTertiaryContainer),
                  ),
                  if (politica.descripcion != null)
                    TextSpan(
                      text: '\n${politica.descripcion}',
                      style: texto.bodyMedium?.copyWith(color: esquema.onTertiaryContainer),
                    ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
