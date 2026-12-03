# Panduan Build & Rilis Aplikasi Android MitaStock (APK & AAB)

> **Aplikasi:** MitaStock (`com.mitakeuna.mitastock`) — `UD. MITA KEUNA`  
> **Versi Saat Ini:** `2.4.0` (`versionCode: 240`)  
> **Kredit Pengembang:** **Mulky Malikul Dhaher** (`mulkymalikuldhaher@email.com`)

Dokumen ini menjelaskan arsitektur native Android MitaStock serta langkah-langkah praktis untuk menghasilkan file **APK** (sideload / instalasi langsung) dan **AAB** (*Android App Bundle* untuk Google Play Store) dengan signing produksi dan optimasi R8 penuh.

---

## 1. Arsitektur Android MitaStock

MitaStock Android menggunakan pendekatan **Hybrid Offline-First Native Shell**:
- **Entry Native (`MainActivity.java`)**: Menjalankan `androidx.webkit.WebViewAssetLoader` pada origin aman `https://appassets.androidplatform.net/assets/public/index.html` sehingga modul ES, `localStorage`, **IndexedDB** (antrean sinkronisasi offline), dan aset PWA berjalan penuh secara offline.
- **Keamanan Jaringan**:
  - `android:usesCleartextTraffic="false"` pada `AndroidManifest.xml`
  - `network_security_config.xml` memblokir trafik HTTP tidak terenkripsi secara global (hanya mengizinkan loopback lokal untuk pengujian).
  - `MIXED_CONTENT_NEVER_ALLOW` pada `WebSettings`.
- **Izin, Lokasi GPS & Pintasan Peluncur**:
  - Izin kamera (`CAMERA`, `required="false"`), mikrofon (`RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`), dan lokasi (`ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`) dimintakan izin runtime secara sopan saat fitur pemindai barcode/QR, Voice AI Agent, atau sinkronisasi cuaca GPS dipakai.
  - Mendukung pintasan peluncur Android (`res/xml/shortcuts.xml`) untuk membuka langsung **AI Agent**, **Kasir POS**, dan **Cek Stok** via `mitastock://open?tab=...` serta deep-link WebView.
  - `FileProvider` dikonfigurasi melalui `res/xml/file_paths.xml` untuk berbagi nota/ekspor Excel/CSV/PDF secara aman.
- **Optimasi R8, Signing & Gradle**:
  - R8 Full Mode (`android.enableR8.fullMode=true`), build paralel & configuration cache di `gradle.properties`.
  - Release build mengaktifkan `minifyEnabled true`, `shrinkResources true`, dan `crunchPngs true`.
  - `signingConfigs.release` membaca `android/keystore.properties` atau variabel lingkungan `MITASTOCK_KEYSTORE_*` (dengan fallback otomatis ke signing debug agar APK rilis sideload tetap langsung dapat diinstal bila keystore produksi belum dibuat).
  - `proguard-rules.pro` menjaga bridge WebView/Capacitor serta menghapus log verbose/debug (`Log.v`, `Log.d`) pada rilis produksi.
  - Mendukung pemecahan APK per arsitektur (`armeabi-v7a`, `arm64-v8a`, `x86_64`) + *universal APK*, serta bundle splits (`language`, `density`, `abi`) untuk AAB.

---

## 2. Prasyarat Lingkungan Build

Pastikan perangkat build Anda memiliki:
1. **Node.js >= 20** dan **npm**
2. **JDK 17** (`sourceCompatibility` & `targetCompatibility` dikonfigurasi ke Java 17)
3. **Android SDK** (`compileSdk 35`, `targetSdk 35`, `minSdk 24`) — melalui **Android Studio** atau `commandlinetools`
4. **Gradle 8.9** (atau inisialisasi wrapper via `cd android && gradle wrapper` / buka folder `android/` di Android Studio)

---

## 3. Langkah Cepat Build APK & AAB

### Tahap 1 — Jalankan Quality Gate & Sinkronisasi Aset
Jalankan perintah berikut di root proyek:
```bash
npm install
npm run android:prepare
```
Perintah di atas menjalankan `npm run release:check` (`tsc --noEmit`, `vite build`, `qa-preflight.mjs` 13/13 checks), menyalin seluruh bundel web ke `android/app/src/main/assets/public/`, dan memeriksa kesiapan keystore & toolchain Android pada perangkat Anda.

### Tahap 2 — Penandatanganan Rilis (*Release Signing*) untuk Produksi
Sebelum menyebarkan APK rilis resmi atau mengunggah AAB ke Google Play Store:
1. Buat keystore produksi (simpan baik-baik dan **jangan** commit ke repository Git — sudah diblokir oleh `.gitignore`):
   ```bash
   keytool -genkey -v -keystore android/mitastock-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias mitastock
   ```
2. Salin template konfigurasi signing lalu isi kredensial keystore Anda:
   ```bash
   cp android/keystore.properties.example android/keystore.properties
   ```
   Atau atur melalui variabel lingkungan CI/shell:
   `MITASTOCK_KEYSTORE_PATH`, `MITASTOCK_KEYSTORE_PASSWORD`, `MITASTOCK_KEY_ALIAS`, dan `MITASTOCK_KEY_PASSWORD`.

### Tahap 3 — Kompilasi APK & AAB

#### Opsi A: Build Lokal (Android Studio / Command Line)
> **Catatan:** Jika `android/gradlew` belum ada di repo Anda, jalankan `gradle wrapper` satu kali di dalam folder `android/` atau buka folder `android/` dengan **Android Studio**.

- **Membangun APK Release (Universal + Split ABI):**
  ```bash
  npm run android:apk
  ```
  Output APK akan tersedia di:
  - `android/app/build/outputs/apk/release/app-universal-release.apk`
  - `android/app/build/outputs/apk/release/app-arm64-v8a-release.apk`
  - `android/app/build/outputs/apk/release/app-armeabi-v7a-release.apk`
  - `android/app/build/outputs/apk/release/app-x86_64-release.apk`

- **Membangun AAB (Google Play Store):**
  ```bash
  npm run android:aab
  ```
  Output AAB akan tersedia di:
  `android/app/build/outputs/bundle/release/app-release.aab`

#### Opsi B: Build Otomatis via GitHub Actions
Repository telah dilengkapi workflow [`.github/workflows/android-release.yml`](./.github/workflows/android-release.yml). Cukup push tag `v2.4.0` atau jalankan *workflow dispatch* di GitHub untuk otomatis menjalankan QA, mengunduh Android SDK + JDK 17 + Gradle 8.9, mengkompilasi APK & AAB, serta mengunduhnya dari tab **Artifacts**. (Tambahkan repository secrets `MITASTOCK_KEYSTORE_BASE64`, `MITASTOCK_KEYSTORE_PASSWORD`, `MITASTOCK_KEY_ALIAS`, dan `MITASTOCK_KEY_PASSWORD` untuk rilis Play Store bertanda tangan produksi).

---

## 4. Checklist Sebelum Pengiriman Akhir Android
- [x] `npm run release:check` lulus **13/13 (100/100)**
- [x] Aset Web produksi (`dist/`) tersinkronisasi ke `android/app/src/main/assets/public/`
- [x] `usesCleartextTraffic="false"` & `network_security_config.xml` aktif
- [x] Seluruh ikon `mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}` dan `res/xml/shortcuts.xml` valid
- [x] `signingConfigs.release` + `android/keystore.properties.example` & CI workflow `.github/workflows/android-release.yml` terpasang
- [ ] Kompilasi biner `.apk` / `.aab` pada host dengan JDK 17 + Android SDK dan uji langsung pada perangkat Android fisik (kamera barcode/QR, Voice AI Agent, GPS cuaca, kasir offline, diagram Cashflow Sankey, & tombol back)

---

**Disiapkan oleh:** **Mulky Malikul Dhaher** (`mulkymalikuldhaher@email.com`)
