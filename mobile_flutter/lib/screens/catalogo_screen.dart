import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../models/servicio_item.dart';
import '../providers/app_state_provider.dart';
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
    return Scaffold(
      appBar: AppBar(
        title: const Text('Alojamientos'),
        actions: [
          TextButton(
            onPressed: () async {
              if (await asegurarSesion(context) && context.mounted) {
                Navigator.pushNamed(context, '/mis-reservas');
              }
            },
            child: const Text('Mis Reservas'),
          ),
          _Cuenta(estado),
        ],
      ),
      body: estado.cargando && estado.catalogo.isEmpty
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: estado.cargarCatalogo,
              child: estado.catalogo.isEmpty
                  ? _lista([
                      Aviso(
                        mensaje: estado.error ?? 'No hay servicios disponibles',
                        reintentar: estado.cargarCatalogo,
                        esError: estado.error != null,
                      ),
                    ])
                  : _lista([
                      if (estado.error != null)
                        ListTile(
                          leading: const Icon(Icons.cloud_off),
                          title: Text(estado.error!),
                          trailing: TextButton(
                            onPressed: estado.cargarCatalogo,
                            child: const Text('Reintentar'),
                          ),
                        ),
                      for (final s in estado.catalogo) _Tarjeta(s),
                      if (estado.hayMas)
                        Padding(
                          padding: const EdgeInsets.all(16),
                          child: OutlinedButton(
                            onPressed: estado.cargando ? null : estado.cargarMas,
                            child: const Text('Cargar más'),
                          ),
                        ),
                    ]),
            ),
    );
  }

  Widget _lista(List<Widget> hijos) => ListView.builder(
    physics: const AlwaysScrollableScrollPhysics(),
    padding: const EdgeInsets.symmetric(vertical: 8),
    itemCount: hijos.length,
    itemBuilder: (_, i) => hijos[i],
  );
}

class _Cuenta extends StatelessWidget {
  const _Cuenta(this.estado);

  final AppStateProvider estado;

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
    return PopupMenuButton<String>(
      tooltip: 'Mi cuenta',
      icon: const Icon(Icons.account_circle),
      onSelected: (_) => estado.cerrarSesion(),
      itemBuilder: (_) => [
        PopupMenuItem(enabled: false, child: Text(sesion.email)),
        const PopupMenuItem(value: 'salir', child: Text('Cerrar sesión')),
      ],
    );
  }
}

class _Tarjeta extends StatelessWidget {
  const _Tarjeta(this.s);

  final ServicioItem s;

  @override
  Widget build(BuildContext context) {
    final texto = Theme.of(context).textTheme;
    final lugar = [s.tipo, s.ciudad, s.provincia].nonNulls.join(' · ');
    final notas = [
      if (s.estrellas != null) '${s.estrellas} ★',
      if (s.calificacion != null)
        'Calificación ${s.calificacion!.toStringAsFixed(1)} (${s.resenas ?? 0})',
    ].join(' · ');
    return Card(
      margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: () =>
            Navigator.push(context, MaterialPageRoute(builder: (_) => DetalleScreen(servicio: s))),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (s.imagenUrl != null)
              Image.network(
                s.imagenUrl!,
                height: 160,
                fit: BoxFit.cover,
                errorBuilder: (_, _, _) => const _SinFoto(),
              )
            else
              const _SinFoto(),
            Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(s.nombre, style: texto.titleMedium),
                  if (lugar.isNotEmpty) Text(lugar),
                  if (notas.isNotEmpty) Text(notas, style: texto.bodySmall),
                  const SizedBox(height: 8),
                  Text(
                    s.precio != null
                        ? 'Desde US\$ ${s.precio!.toStringAsFixed(2)} por noche'
                        : 'Precio no disponible',
                    style: texto.titleSmall,
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _SinFoto extends StatelessWidget {
  const _SinFoto();

  @override
  Widget build(BuildContext context) =>
      const SizedBox(height: 80, child: Center(child: Icon(Icons.image_not_supported)));
}
