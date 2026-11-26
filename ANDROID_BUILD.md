# Panduan Build & Rilis Aplikasi Android MitaStock (APK & AAB)

> **Aplikasi:** MitaStock (`com.mitakeuna.mitastock`) — `UD. MITA KEUNA`  
> **Versi Saat Ini:** `2.3.0` (`versionCode: 230`)  
> **Kredit Pengembang:** **Mulky Malikul Dhaher** (`mulkymalikuldhaher@email.com`)

Dokumen ini menjelaskan arsitektur native Android MitaStock serta langkah-langkah praktis untuk menghasilkan file **APK** (sideload / instalasi langsung) dan **AAB** (*Android App Bundle* untuk Google Play Store) dengan performa optimal.

---

## 1. Arsitektur Android MitaStock

MitaStock Android menggunakan pendekatan **Hybrid Offline-First Native Shell**:
- **Entry Native (`MainActivity.java`)**: Menjalankan `androidx.webkit.WebViewAssetLoader` pada origin aman `https://appassets.androidplatform.net/assets/public/index.html` sehingga modul ES, `localStorage`, IndexedDB, dan aset PWA berjalan penuh secara offline.
- **Keamanan Jaringan**:
  - `android:usesCleartextTraffic="false"` pada `AndroidManifest.xml`
  - `network_security_config.xml` memblokir trafik HTTP tidak terenkripsi secara global (hanya mengizinkan loopback lokal untuk pengujian).
  - `MIXED_CONTENT_NEVER_ALLOW` pada `WebSettings`.
- **Izin, Lokasi GPS & Pintasan Peluncur**:
  - Izin kamera (`CAMERA`, `required="false"`), mikrofon (`RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`), dan lokasi (`ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`) dimintakan izin runtime secara sopan saat fitur pemindai barcode/QR, Voice AI Agent, atau sinkronisasi cuaca GPS dipakai.
  - Mendukung pintasan peluncur Android (`res/xml/shortcuts.xml`) untuk membuka langsung **AI Agent**, **Kasir POS**, dan **Cek Stok** via `mitastock://open?tab=...` serta deep-link WebView.
  - `FileProvider` dikonfigurasi melalui `res/xml/file_paths.xml` untuk berbagi nota/ekspor secara aman.
- **Optimasi R8 & Gradle**:
  - R8 Full Mode (`android.enableR8.fullMode=true`), build paralel & configuration cache di `gradle.properties`.
  - Release build mengaktifkan `minifyEnabled true`, `shrinkResources true`, dan `crunchPngs true`.
  - `proguard-rules.pro` menjaga bridge WebView/Capacitor serta menghapus log verbose/debug (`Log.v`, `Log.d`) pada rilis produksi.
  - Mendukung pemecahan APK per arsitektur (`armeabi-v7a`, `arm64-v8a`, `x86_64`) + *universal APK*, serta bundle splits (`language`, `density`, `abi`) untuk AAB.

---

## 2. Prasyarat Lingkungan Build

Pastikan perangkat build Anda memiliki:
1. **Node.js >= 20** dan **npm**
2. **JDK 17** (`sourceCompatibility` & `targetCompatibility` dikonfigurasi ke Java 17)
3. **Android SDK** (`compileSdk 35`, `targetSdk 35`, `minSdk 24`) — paling mudah melalui **Android Studio**

---

## 3. Langkah Cepat Build APK & AAB

### Tahap 1 — Jalankan Quality Gate & Sinkronisasi Aset
Jalankan perintah berikut di root proyek:
```bash
npm install
npm run release:check
npm run android:sync
```
Perintah `npm run android:sync` akan mem-build bundel produksi Vite (`dist/`) dan menyalin seluruh berkasnya ke dalam folder aset native Android (`android/app/src/main/assets/public/`).

### Tahap 2 — Build via Command Line (Gradle)

> **Catatan:** Jika folder `android/gradle/wrapper/gradle-wrapper.jar` belum diinisialisasi di komputer Anda, buka folder `android/` sekali di **Android Studio** atau jalankan `gradle wrapper` di dalam folder `android/` untuk menghasilkan executable `gradlew`.

- **Membangun APK Release:**
  ```bash
  npm run android:apk
  ```
  Output APK akan tersedia di:
  `android/app/build/outputs/apk/release/`

- **Membangun AAB (Google Play Store):**
  ```bash
  npm run android:aab
  ```
  Output AAB akan tersedia di:
  `android/app/build/outputs/bundle/release/app-release.aab`

### Tahap 3 — Penandatanganan Rilis (*Release Signing*) untuk Produksi
Sebelum mengunggah AAB ke Google Play Store atau menyebarkan APK rilis resmi:
1. Buat keystore produksi (simpan baik-baik dan **jangan** masukkan ke repository Git):
   ```bash
   keytool -genkey -v -keystore mitastock-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias mitastock
   ```
2. Tambahkan blok `signingConfigs` pada `android/app/build.gradle` atau gunakan fitur **Android Studio -> Build -> Generate Signed Bundle / APK**.

---

## 4. Checklist Sebelum Pengiriman Akhir Android
- [x] `npm run release:check` lulus **13/13 (100/100)**
- [x] Aset Web produksi tersinkronisasi (`npm run android:sync`)
- [x] `usesCleartextTraffic="false"` & `network_security_config.xml` aktif
- [x] Seluruh ikon `mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}` dan `res/xml/shortcuts.xml` valid
- [ ] APK / AAB ditandatangani menggunakan keystore rilis milik pengembang/toko
- [ ] Uji instalasi langsung pada perangkat Android fisik (uji kamera barcode/QR, Voice AI Agent, GPS cuaca, kasir offline, & tombol back)

---

**Disiapkan oleh:** **Mulky Malikul Dhaher** (`mulkymalikuldhaher@email.com`)
