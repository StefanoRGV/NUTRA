# Nutra

Aplicación móvil personal (iOS y Android) de seguimiento nutricional tipo Fitia, construida con **Expo (React Native + TypeScript)** bajo una arquitectura **Local-First (SQLite)**.

## Arquitectura del repositorio

```text
NUTRA/
├── packages/
│   ├── core/                  # Lógica pura en TypeScript (macros, porciones, TDEE, búsqueda, Open Food Facts)
│   └── catalog/               # Catálogo base (124 alimentos y 24 recetas en foods.json)
├── apps/
│   └── mobile/                # App nativa Expo (Expo Router + expo-sqlite + expo-camera)
│       ├── app/               # Pantallas nativas por pestañas (Diario, Plan, Recetas, Progreso, Ajustes)
│       └── src/
│           ├── db/            # Esquema SQLite normalizado, migraciones y repositorios
│           ├── components/    # Componentes nativos (anillo de calorías SVG, etc.)
│           └── theme/         # Paleta y estilos Nutra
├── sql/                       # Esquema PostgreSQL/Supabase reservado para sincronización futura
└── .github/workflows/         # Compilación automática de Android (.apk) e iOS sin firma (.ipa)
```

## Cómo funciona el almacenamiento

- **Catálogo y recetas locales:** `packages/catalog/foods.json` se siembra automáticamente en SQLite (`nutra.db`) en el teléfono. Funciona **100% sin conexión**.
- **Códigos de barras (caché en 3 niveles):** L1 SQLite local → L2 caché global compartido en Supabase (`sql/barcode_cache.sql`, opcional vía `apps/mobile/.env`) → L3 Open Food Facts.
- **Datos personales:** guardados en tablas normalizadas (`diary_entries` con snapshot nutricional, `water_logs`, `weight_logs`, `goal_history`, `user_profile`, `custom_recipes`, `meal_plan_items`, `shopping_checks`).

### Activar caché global de códigos de barras en Supabase (opcional)

1. Ejecuta [sql/barcode_cache.sql](sql/barcode_cache.sql) en el **SQL Editor** de tu proyecto Supabase.
2. Copia `apps/mobile/.env.example` como `apps/mobile/.env` y completa `EXPO_PUBLIC_SUPABASE_URL` y `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
3. Reinicia `npm start` (o configura esas dos variables en GitHub Actions Secrets antes de compilar el `.apk`/`.ipa`).

## Desarrollo local (Windows / macOS / Linux)

Requisitos: **Node.js 24+** y la app **Expo Go** en tu iPhone o Android.

```powershell
npm install
npm test
npm start
```

Escanea el código QR con Expo Go para probar cambios en tiempo real desde tu celular.

## Compilar `.apk` (Android) e `.ipa` (iOS para sideloading)

El repositorio incluye dos flujos de **GitHub Actions** ejecutables manualmente desde la pestaña **Actions**:

1. **Build Android APK** (`.github/workflows/build-android.yml`): genera `Nutra-Android-APK` (`app-release.apk`).
2. **Build iOS Unsigned IPA** (`.github/workflows/build-ios-unsigned.yml`): compila en `macos-latest` sin firma (`CODE_SIGNING_ALLOWED=NO`) y genera `Nutra-unsigned.ipa` listo para instalar con **AltStore**, **SideStore** o **Sideloadly**.
