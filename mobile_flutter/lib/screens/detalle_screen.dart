import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../models/alojamiento.dart';
import '../models/servicio_item.dart';
import '../providers/app_state_provider.dart';
import '../services/api_service.dart';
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

  Widget _contador(String etiqueta, int valor, int maximo, ValueChanged<int> cambiar) {
    void aplicar(int nuevo) {
      cambiar(nuevo);
      _consultar();
    }

    return Row(children: [
      Expanded(child: Text(etiqueta)),
      IconButton(
        tooltip: 'Quitar $etiqueta',
        onPressed: valor > 1 ? () => aplicar(valor - 1) : null,
        icon: const Icon(Icons.remove_circle_outline),
      ),
      Text('$valor'),
      IconButton(
        tooltip: 'Agregar $etiqueta',
        onPressed: valor < maximo ? () => aplicar(valor + 1) : null,
        icon: const Icon(Icons.add_circle_outline),
      ),
    ]);
  }

  List<Widget> _informacion(DetalleAlojamiento d) {
    final texto = Theme.of(context).textTheme;
    final horario = [
      if (d.entradaDesde != null) 'Entrada desde ${d.entradaDesde}',
      if (d.salidaHasta != null) 'Salida hasta ${d.salidaHasta}',
      if (d.nochesMin != null && d.nochesMax != null)
        'Estancia de ${d.nochesMin} a ${d.nochesMax} noches',
    ].join(' · ');
    return [
      if (d.fotos.isNotEmpty)
        SizedBox(
          height: 200,
          child: PageView(children: [
            for (final url in d.fotos)
              Image.network(url,
                  fit: BoxFit.cover,
                  errorBuilder: (_, _, _) => const Icon(Icons.image_not_supported)),
          ]),
        ),
      if (d.direccion != null) Text(d.direccion!),
      if (d.descripcion != null) Text(d.descripcion!),
      if (d.servicios.isNotEmpty) Text(d.servicios.join(' · '), style: texto.bodySmall),
      if (horario.isNotEmpty) Text(horario, style: texto.bodySmall),
      if (d.politica != null)
        Text('Cancelación ${d.politica!.nombre}: ${d.politica!.descripcion ?? ''}',
            style: texto.bodySmall),
    ];
  }

  Widget _producto(Producto p) {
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
        padding: const EdgeInsets.all(12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(p.nombre, style: Theme.of(context).textTheme.titleMedium),
          Text(cupo),
          Text('Total: ${usd(p.total)}', style: Theme.of(context).textTheme.titleSmall),
          if (desglose.isNotEmpty) Text(desglose, style: Theme.of(context).textTheme.bodySmall),
          const SizedBox(height: 8),
          FilledButton(
            onPressed: reservable ? () => _reservar(p) : null,
            child: const Text('Reservar'),
          ),
        ]),
      ),
    );
  }

  /// Tipos sin cupo (o antes de consultar): se muestran deshabilitados.
  Widget _habitacion(Habitacion h, String estado) => Card(
        child: ListTile(
          enabled: false,
          title: Text(h.nombre),
          subtitle: Text([
            if (h.capacidad != null) 'Hasta ${h.capacidad} huéspedes',
            if (h.camas != null) '${h.camas} camas',
            if (h.precioBase != null) 'Desde ${usd(h.precioBase)} por noche',
            estado,
          ].join(' · ')),
        ),
      );

  List<Widget> _disponibilidad(DetalleAlojamiento d) {
    final fechas = _fechas;
    final productos = _productos;
    final conCupo = {for (final p in productos ?? const <Producto>[]) p.nombre};
    return [
      OutlinedButton.icon(
        onPressed: _elegirFechas,
        icon: const Icon(Icons.date_range),
        label: Text(fechas == null
            ? 'Elegir fechas'
            : '${fecha(fechas.start)} – ${fecha(fechas.end)}'),
      ),
      _contador('Adultos', _adultos, 30, (v) => _adultos = v),
      _contador('Habitaciones', _habitaciones, 20, (v) => _habitaciones = v),
      if (_consultando) const Center(child: CircularProgressIndicator()),
      if (_errorCupo != null) Aviso(mensaje: _errorCupo!, reintentar: _consultar),
      if (productos != null && productos.isEmpty)
        Aviso(
          mensaje: 'No hay servicios disponibles para esas fechas y huéspedes.',
          reintentar: _consultar,
          esError: false,
        ),
      for (final p in productos ?? const <Producto>[]) _producto(p),
      for (final h in d.habitaciones)
        if (!conCupo.contains(h.nombre))
          _habitacion(h, productos == null ? 'Elige fechas' : 'Sin cupo'),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final detalle = _detalle;
    return Scaffold(
      appBar: AppBar(title: Text(widget.servicio.nombre)),
      body: _errorDetalle != null
          ? Aviso(mensaje: _errorDetalle!, reintentar: _cargarDetalle)
          : detalle == null
              ? const Center(child: CircularProgressIndicator())
              : ListView(
                  padding: const EdgeInsets.all(16),
                  children: [
                    for (final w in [..._informacion(detalle), ..._disponibilidad(detalle)])
                      Padding(padding: const EdgeInsets.only(bottom: 8), child: w),
                  ],
                ),
    );
  }
}
