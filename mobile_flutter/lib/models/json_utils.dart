/// Helpers tolerantes: nunca lanzan ante un tipo inesperado.
library;

/// Primer valor no vacío entre [keys], como texto. Ignora mapas y listas.
String? firstString(Map<String, dynamic> json, List<String> keys) {
  for (final k in keys) {
    final v = json[k];
    if (v == null || v is Map || v is List) continue;
    final s = v.toString().trim();
    if (s.isNotEmpty) return s;
  }
  return null;
}

/// Número desde 45, "45.00", "$1,250.50" o {total|amount|...}. Null si no se puede.
double? toDouble(dynamic v) {
  if (v == null || v is bool) return null;
  if (v is num) return v.toDouble();
  if (v is String) {
    return double.tryParse(v.replaceAll(RegExp(r'[^0-9.\-]'), ''));
  }
  if (v is Map) {
    for (final k in const ['total', 'amount', 'adult', 'value', 'precio', 'price']) {
      final r = toDouble(v[k]);
      if (r != null) return r;
    }
  }
  return null;
}

int? toInt(dynamic v) => toDouble(v)?.round();

/// Mapa con claves de texto, o vacío si [v] no es un mapa.
Map<String, dynamic> toMapa(dynamic v) =>
    v is Map ? Map<String, dynamic>.from(v) : <String, dynamic>{};

/// Lista de objetos desde `[...]`, `{data: [...]}`, `{items: [...]}` o `{results: [...]}`.
List<Map<String, dynamic>> extraerLista(dynamic decoded) {
  dynamic lista = decoded;
  if (decoded is Map) {
    lista = decoded['data'] ?? decoded['items'] ?? decoded['results'] ?? decoded['content'];
  }
  if (lista is! List) return const [];
  return lista.whereType<Map>().map((m) => Map<String, dynamic>.from(m)).toList();
}
