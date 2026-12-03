import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../models/reserva_item.dart';
import '../models/servicio_item.dart';
import '../models/sesion.dart';
import '../services/almacen_sesion.dart';
import '../services/api_service.dart';
import '../services/intentos.dart';

class AppStateProvider extends ChangeNotifier {
  AppStateProvider({required this.api, required this.prefs, required this.almacen}) {
    restaurada = _restaurarSesion();
  }

  /// Clave que usaban las versiones anteriores en SharedPreferences (texto plano).
  static const _claveSesion = 'sesion';

  final ApiService api;
  final SharedPreferences prefs;
  final AlmacenSesion almacen;

  /// Se completa cuando ya se intentó restaurar la sesión guardada.
  late final Future<void> restaurada;

  // ---- Sesión ----
  Sesion? _sesion;

  /// Null si no hay sesión o ya venció (el JWT dura 30 minutos).
  Sesion? get sesion => _sesion?.vencida() == true ? null : _sesion;

  /// Versiones anteriores guardaban la sesión en SharedPreferences (texto plano).
  /// Si el almacén seguro está vacío y el JWT sigue vigente, se pasa allí; en
  /// cualquier caso se borra la copia vieja. Si falla el almacén, se conserva.
  Future<void> _migrarSesionAntigua() async {
    final vieja = prefs.getString(_claveSesion);
    if (vieja == null) return;
    try {
      if (await almacen.leer() == null && _vigente(vieja)) await almacen.guardar(vieja);
    } catch (_) {
      return; // No se pudo escribir en el almacén: no se pierde la copia vieja.
    }
    await prefs.remove(_claveSesion);
  }

  bool _vigente(String texto) {
    try {
      final s = Sesion.fromJson(Map<String, dynamic>.from(jsonDecode(texto) as Map));
      return s.token.isNotEmpty && !s.vencida();
    } catch (_) {
      return false;
    }
  }

  Future<void> _restaurarSesion() async {
    await _migrarSesionAntigua();
    String? guardada;
    try {
      guardada = await almacen.leer();
    } catch (_) {
      return; // Almacén ilegible: se vuelve a iniciar sesión.
    }
    if (guardada == null) return;
    try {
      final s = Sesion.fromJson(Map<String, dynamic>.from(jsonDecode(guardada) as Map));
      if (s.token.isNotEmpty && !s.vencida()) {
        _sesion = s;
        notifyListeners();
      }
    } catch (_) {
      // Dato guardado ilegible: se vuelve a iniciar sesión.
    }
  }

  Future<void> iniciarSesion(String email, String clave) async =>
      _guardarSesion(await api.login(email, clave));

  Future<void> registrar({
    required String email,
    required String clave,
    required String nombres,
    required String apellidos,
    String telefono = '',
  }) async =>
      _guardarSesion(await api.registrar(
        email: email,
        clave: clave,
        nombres: nombres,
        apellidos: apellidos,
        telefono: telefono,
      ));

  Future<void> _guardarSesion(Sesion s) async {
    if (s.rol == 'ADMIN') {
      throw ApiException(403, 'Esta app es solo para huéspedes. Usa la web para administrar.');
    }
    _sesion = s;
    await almacen.guardar(jsonEncode(s.toJson()));
    notifyListeners();
  }

  Future<void> cerrarSesion() async {
    _sesion = null;
    reservas = [];
    errorReservas = null;
    cargandoReservas = false;
    _versionReservas++;
    _cancelaciones.clear();
    await almacen.borrar();
    await prefs.remove(_claveSesion);
    notifyListeners();
  }

  /// Token vigente, o 401 para que la pantalla pida iniciar sesión.
  String get token =>
      sesion?.token ?? (throw ApiException(401, 'Tu sesión venció. Vuelve a ingresar.'));

  // ---- Mis reservas ----
  List<ReservaItem> reservas = [];
  bool cargandoReservas = false;
  String? errorReservas;
  int _versionReservas = 0;
  final _cancelaciones = <String, IntentoCancelacion>{};

  Future<void> cargarReservas() async {
    final version = ++_versionReservas;
    cargandoReservas = true;
    errorReservas = null;
    notifyListeners();
    try {
      final lista = await api.misReservas(token);
      // Una respuesta anterior a otra carga o a una cancelación no pisa el estado.
      if (version != _versionReservas) return;
      reservas = lista;
      cargandoReservas = false;
    } catch (e) {
      if (version != _versionReservas) return;
      if (e is ApiException && e.status == 401) await cerrarSesion();
      errorReservas = mensajeDeError(e);
      cargandoReservas = false;
    }
    notifyListeners();
  }

  /// Cancela, marca la reserva al instante y recarga lo que registró el servidor.
  Future<void> cancelarReserva(String id) async {
    final intento = _cancelaciones[id] ??= IntentoCancelacion(api: api, reservaId: id);
    await intento.cancelar(token);
    _cancelaciones.remove(id);
    reservas = [for (final r in reservas) r.id == id ? r.cancelada() : r];
    notifyListeners();
    await cargarReservas();
  }

  // ---- Catálogo ----
  List<ServicioItem> catalogo = [];
  bool cargando = true;
  bool hayMas = false;
  String? error;

  int _paginas = 1;
  int _version = 0; // descarta respuestas anteriores a una acción del usuario
  bool _enCurso = false;

  /// [silencioso] es el sondeo: no muestra carga y, si falla, conserva los datos.
  Future<void> cargarCatalogo({bool silencioso = false}) async {
    if (silencioso && _enCurso) return;
    final version = ++_version;
    _enCurso = true;
    if (!silencioso) {
      cargando = true;
      error = null;
      notifyListeners();
    }
    try {
      final items = <ServicioItem>[];
      String? cursor;
      for (var i = 0; i < _paginas; i++) {
        final pagina = await api.getCatalogo(pagina: cursor);
        items.addAll(pagina.items);
        cursor = pagina.siguiente;
        if (cursor == null) break;
      }
      if (version != _version) return;
      catalogo = items;
      hayMas = cursor != null;
      error = null;
    } catch (e) {
      if (version != _version || silencioso) return;
      error = mensajeDeError(e);
    } finally {
      if (version == _version) {
        _enCurso = false;
        cargando = false;
        notifyListeners();
      }
    }
  }

  Future<void> cargarMas() {
    _paginas++;
    return cargarCatalogo();
  }
}
