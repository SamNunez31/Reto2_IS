class ApiConfig {
  /// Se cambia con --dart-define=API_URL=...
  static const String baseUrl = String.fromEnvironment(
    'API_URL',
    defaultValue:
        'https://posada-gateway.thankfulglacier-a27c5a77.northcentralus.azurecontainerapps.io/api/v1',
  );
  static const Duration timeoutLectura = Duration(seconds: 20);
  static const Duration timeoutReserva = Duration(seconds: 45);

  /// Alojamientos por página del catálogo (máximo del backend: 100).
  static const int filasCatalogo = 100;
}
