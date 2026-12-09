import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'providers/app_state_provider.dart';
import 'screens/catalogo_screen.dart';
import 'screens/login_screen.dart';
import 'screens/mis_reservas_screen.dart';
import 'services/almacen_sesion.dart';
import 'services/api_service.dart';
import 'services/dispositivo.dart';
import 'tema/tema_posada.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final prefs = await SharedPreferences.getInstance();
  final api = ApiService(huella: await huellaDispositivo(prefs));
  final estado = AppStateProvider(api: api, prefs: prefs, almacen: AlmacenSesionSeguro());
  await estado.restaurada; // evita mostrar "sin sesión" un instante al arrancar
  runApp(PosadaApp(estado: estado));
}

class PosadaApp extends StatelessWidget {
  const PosadaApp({super.key, required this.estado});

  final AppStateProvider estado;

  @override
  Widget build(BuildContext context) {
    return ChangeNotifierProvider.value(
      value: estado,
      child: MaterialApp(
        title: 'Posada EC',
        debugShowCheckedModeBanner: false,
        locale: const Locale('es'),
        supportedLocales: const [Locale('es')],
        localizationsDelegates: GlobalMaterialLocalizations.delegates,
        theme: temaClaro(),
        darkTheme: temaOscuro(),
        themeMode: ThemeMode.system,
        routes: {
          '/': (_) => const CatalogoScreen(),
          '/login': (_) => const LoginScreen(),
          '/mis-reservas': (_) => const MisReservasScreen(),
        },
      ),
    );
  }
}
