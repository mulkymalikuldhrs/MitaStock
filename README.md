# MitaStock v2.4.0 — Sistem Inventaris Toko, Kasir POS, Suite Keuangan & AI Agent Otonom (`UD. MITA KEUNA`)

> **Kredit Pengembang:** **Mulky Malikul Dhaher** (`mulkymalikuldhaher@email.com`)  
> **Lisensi:** Apache-2.0 · **Target Platform:** Android (APK/AAB Prioritas), Web PWA Offline, Windows, macOS, dan iOS

MitaStock adalah aplikasi full-stack *offline-first* untuk operasional toko ritel dan grosir yang menggabungkan **kasir POS cepat**, penerimaan faktur pemasok dengan kalkulasi **HPP rata-rata bergerak (*Moving Weighted Average*)**, buku besar stok audit-immutable, generator **QRIS EMVCo dinamis**, **Suite Analitik & Pembukuan Keuangan** (*Cashflow Sankey*, *Neraca Aset & Kewajiban / Net Worth*, *Anggaran Bulanan Donut*, *Aturan Otomatis*, *Impor Mutasi CSV*, & *Bulk Edit*), sinkronisasi **Google Drive & Google Sheets** lengkap dengan **Log Sinkronisasi**, antrean sinkronisasi offline **IndexedDB**, serta **AI Agent Otonom** berbasis Cloud Gemini maupun model AI lokal offline.

---

## Fitur Utama

### 1. Suite Keuangan Terpadu, Cashflow Sankey, Neraca & Anggaran Bulanan
Terinspirasi oleh prinsip pelaporan keuangan yang jernih dan taktil:
- **Beranda `Finance Pulse` & Widget Modular (`DashboardView`)**: Ringkasan 3 kolom bersih (*Kekayaan Bersih / Net Worth*, *Arus Kas Bulan Ini*, dan *Serapan Anggaran Bulanan*), plus widget grafik komparasi (**Tren Omzet**, **Komparasi Produk**, **Komparasi Periode**, **Cashflow Sankey** yang dipin dari Analitik, serta **External / Custom Widget**) yang posisinya (*drag-and-drop* / `↑↓`), ukuran, dan sudutnya dapat diatur bebas.
- **Studio Grafik & Tab *Arus Kas & Neraca* (`AnalyticsView`)**:
  - **Diagram SVG *Cashflow Sankey* (`CashflowSankeyChart`)**: Visualisasi aliran dana masuk (Penjualan Kasir, Pemasukan Lain) menuju HPP, Biaya Operasional per kategori, dan Sisa Laba / Arus Kas Bersih secara interaktif, dapat dipasang langsung (*Pin to Dashboard*).
  - **Neraca Aset & Kewajiban (`BalanceSheetPanel`)**: Kelola akun kas toko, rekening bank, dompet digital/QRIS, piutang, nilai persediaan stok otomatis, serta kewajiban/utang supplier untuk menghitung **Net Worth (Kekayaan Bersih)** toko secara *real-time*.
- **Buku Kas, Anggaran Donut, Aturan Otomatis, Bulk Edit & Impor CSV (`ReportsView`)**:
  - **Buku Kas & Transaksi**: Ringkasan *hairline* 3 kolom, filter pencarian teks/akun/kategori/tag, serta seleksi multi-baris dengan **Floating Dark Bulk Action Bar** untuk ubah kategori, tag, akun kas, atau hapus massal.
  - **Anggaran Bulanan (`MonthlyBudgetPanel` & `BudgetDonutChart`)**: Batas anggaran per kategori biaya disertai diagram **Donut SVG** interaktif, persentase serapan, dan peringatan otomatis saat hampir penuh/terlampaui.
  - **Aturan Otomatis Keuangan (`FinanceRulesPanel`)**: Mesin aturan *condition-action* (`contains`, `equals`, `startsWith`, `gt`, `lt`) untuk menetapkan kategori, tag, atau akun kas secara otomatis saat biaya dicatat atau diimpor.
  - **Impor Mutasi CSV (`ExpenseCsvImportModal`)**: Pemetaan kolom fleksibel untuk impor mutasi bank/dompet digital secara batch lengkap dengan tombol **Unduh Template CSV** siap pakai.

### 2. Antarmuka Full Skeuomorphism, Katalog Produk 3D Nyata & Dock Kustom
- **Full Skeuomorphism Bawaan + 5 Pilihan Gaya**: Tampilan utama menggunakan material taktil (bevel `.skeuo-bezel`, tombol timbul `.skeuo-btn-primary`/`.skeuo-btn-secondary`, sumur cekung `.skeuo-well`, papan harga timbul `.skeuo-price-plate`, dan meteran stok mekanis `.skeuo-gauge-track`) di mode Terang & Gelap, lengkap dengan tema **Glassmorphism**, **Neomorphism**, **Mono**, **Minimal**, dan **Rock**, warna aksen, serta unggah wallpaper sendiri.
- **Bilah Atas & Dock Bawah Mengikuti Arah Gulir (`Topbar` & `BottomDock`)**: Bilah atas (`sticky top-0`) dan dock navigasi bawah (`fixed z-50` dengan *safe-area inset*) merespons arah gulir secara dinamis agar tidak tenggelam, disertai tombol cepat **↑ Atas**, kustomisasi urutan tab, dan **Tombol Pintasan Kustom**.
- **Notifikasi Latar Belakang Live**: Pemantauan stok menipis & ritme toko secara *real-time* di latar belakang tanpa notifikasi dummy dan tanpa komponen notch.
- **Efek Suara (< 1 Detik) & Getar Haptic**: Umpan balik audio ringan di bawah 1 detik dan getaran *haptic* pada pembukaan aplikasi, checkout kasir, simpan barang, ekspor Excel, dan notifikasi.
- **Foto & Kemasan Produk 3D Nyata (`<ProductThumbnail />`)**: Produk tampil di atas panggung etalase 3D (`size="stage"`) dan thumbnail `1:1` lengkap dengan generator kemasan isometrik 3D (karton, botol, karung), identifikasi otomatis (`/api/products/identify-image`), serta unggah foto terkompresi.

### 3. AI Agent Otonom, Model Lokal Offline, Intelligent Cache & Fallback Dua Arah
- **Pilihan Mode AI di Pengaturan (`SettingsView`)**: Pilih antara **Cloud AI (Gemini)**, **Local AI (WebGPU / Transformers.js)**, **Built-in Small LLM**, atau **Otomatis (Cloud <-> Local)** lengkap dengan indikator status unduhan model offline.
- **Model AI Kecil Bawaan & WebGPU/Transformers.js Offline (`builtinSmallLlm`, `localTransformersLlm`)**:
  - Menyertakan **Built-in Small LLM** deterministik nol-biaya (`Cactus-Needle-Nano-1.2B`) yang kini memahami *Net Worth*, *Cashflow Sankey*, *Anggaran Bulanan*, serta *Aturan Keuangan* secara lokal, ditambah runtime **Transformers.js / WebGPU** (`SmolLM2-135M-Instruct`) yang otomatis diunduh saat aplikasi pertama kali dibuka maupun di-install sebagai PWA.
  - **Bidirectional Cloud <-> Local Auto-Fallback (`agentHarness`)**: Saat offline, server tidak terjangkau, atau melewati deadline (15–18 detik), aplikasi otomatis beralih ke **Local AI / Built-in Small LLM** tanpa error timeout 30 detik, lalu kembali ke **Cloud Gemini** saat koneksi pulih.
  - **Intelligent AI Cache (`intelligentAiCache`)**: Cache lokal berinvalidation pintar untuk pertanyaan produk/stok/keuangan berulang agar tetap responsif saat koneksi tidak stabil.
- **Aksi Keuangan & Operasional Agen (`agentHarness`)**:
  - Mendukung *multi-turn Function Calling* (`@google/genai`), **Google Search Grounding**, delegasi sub-agen, eksekusi sandbox (`node:vm`), WebFetch anti-SSRF, MCP, Skill, Cron, memori persisten `AgentFact`, serta aksi mutasi produk/kasir/stok plus aksi keuangan **`ADD_FINANCE_ACCOUNT`** dan **`RUN_FINANCE_RULES`**.
  - Mendukung **Voice ON/OFF** (STT/TTS Indonesia), **Screen Share** multimodal, **Kontak**, serta **GPS Cuaca (Open-Meteo)**.

### 4. Pusat Notifikasi Cerdas (`NotificationDrawer`)
- Mengelompokkan notifikasi berdasarkan tingkat urgensi (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`) lengkap dengan ringkasan AI, *pre-computed prompts* per kategori, serta eksekusi aksi satu-klik (tugas restock, sinkronisasi Sheets, audit stok, pembaruan harga).

### 5. Kasir POS Atomik, Barcode/QR, QRIS Dinamis & Ekspor Excel 21-Sheet
- Pemindai kamera barcode/QR & scanner fisik dengan penjagaan stok anti-negatif, diskon, PPN opsional, struk WhatsApp, dan generator **QRIS Dinamis Standar EMVCo (CRC-16/CCITT-FALSE)**.
- Pembelian faktur pemasok dengan kalkulasi **Moving Weighted Average HPP** dan buku besar stok *audit-immutable*.
- **Ekspor Excel 21-Sheet (`.xlsx`)**: Selain *00_Ringkasan_Toko* (kini memuat *Net Worth*, Aset, & Kewajiban) dan 17 sheet inti inventaris/POS/AI, workbook mencakup sheet **`Neraca_Akun`**, **`Anggaran_Bulanan`**, dan **`Aturan_Otomatis`**, plus backup/restore penuh `.json`.

### 6. Antrean Sinkronisasi Offline (IndexedDB), Penyimpanan Lokal & Google Workspace
- **Antrean IndexedDB & Auto-Batch Sync (`offlineSyncQueue`, `POST /api/sync/batch`)**: Perubahan kasir, mutasi stok, stock opname, faktur pembelian, produk, dan pengeluaran saat offline disimpan ke **IndexedDB** (`mitastock_offline_queue_db`), lalu diverifikasi (`/api/health`) dan disinkronkan secara *batch* idempoten (maks. 25 item/chunk) otomatis saat koneksi kembali stabil.
- **Folder Lokal & Google Drive/Sheets Sync**: Penyimpanan folder kerja lokal terstruktur maupun sinkronisasi OAuth Google Drive/Sheets lengkap dengan pencatatan ke **Log Sinkronisasi**.
- **Shortcut Peluncur Mobile & Android (`shortcuts.xml`)**: Akses langsung ke **AI Agent**, **Kasir POS**, dan **Cek Stok**.

---

## Arsitektur Server API (`server.ts`, Port 3000)

| Endpoint | Metode | Fungsi |
|---|---|---|
| `/api/health` | `GET` | Pemeriksaan status server, versi aktif, & kesiapan konfigurasi Gemini API |
| `/api/context/weather` | `GET` | Prakiraan cuaca lokal berdasarkan koordinat GPS (`lat`, `lon`) / kota & saran stok (Open-Meteo) |
| `/api/products/identify-image` | `POST` | Identifikasi otomatis ukuran/berat/kategori dan penyediaan foto/ikon produk |
| `/api/ai/chat` | `POST` | Konsultasi AI Agent berbasis RAG, kebiasaan, cuaca, visi layar, & memori |
| `/api/ai/agent-harness` | `POST` | Orkestrasi AI Agent multi-turn Function Calling + Google Search Hybrid Tools |
| `/api/agent/research` | `POST` | Riset web & pencarian tren harga/produk dengan Google Search grounding |
| `/api/ai/parse-action` | `POST` | Ekstraksi terstruktur aksi mutasi/produk/keuangan dari perintah |
| `/api/ai/triage-notifications` | `POST` | Triage & ringkasan prioritas notifikasi berbasis AI |
| `/api/ai/test-connection` | `POST` | Uji koneksi aktif ke Gemini, Ollama, atau endpoint LLM kustom |
| `/api/ai/transcribe` | `POST` | Layanan transkripsi audio (`gemini-3.5-transcribe`) |
| `/api/agent/execute-code` | `POST` | Sandbox eksekusi kode JavaScript agen (`node:vm`) dengan timeout & isolasi |
| `/api/agent/webfetch` | `POST` | Pengambilan konten halaman web publik dengan validasi & anti-SSRF |
| `/api/mcp/discover` & `/api/mcp/call` | `POST` | Penemuan & pemanggilan 7 tool MCP bawaan (`mitastock-core-mcp`) serta server MCP eksternal |
| `/api/workspace/local-sync` & `local-status` | `POST`/`GET` | Sinkronisasi & inspeksi folder kerja lokal terstruktur |
| `/api/sync/batch` & `/api/sync/batch-status` | `POST`/`GET` | Sinkronisasi batch idempoten untuk antrean offline IndexedDB & riwayat batch |
| `/api/sync/validate-sheet` & `google-sheets` | `POST` | Validasi & pengiriman data cadangan ke Google Sheets Apps Script |
| `/api/telegram/test-bot` | `POST` | Uji pengiriman notifikasi Bot Telegram pemilik toko |

---

## Panduan Instalasi & Build Multi-Platform

### Menjalankan Secara Lokal (Web & Server)
```bash
npm install
npm run dev
```
Aplikasi dan proxy API berjalan pada `http://localhost:3000`.

### Membangun & Menyiapkan Rilis Aplikasi Android (APK & AAB — Prioritas)
Lihat panduan lengkap di [`ANDROID_BUILD.md`](./ANDROID_BUILD.md). Ringkasnya:
```bash
# 1. Validasi QA, build bundle produksi & cek kesiapan rilis Android
npm run android:prepare

# 2. (Opsional) Konfigurasi signing keystore produksi
cp android/keystore.properties.example android/keystore.properties

# 3. Kompilasi APK Rilis (split ABI + universal APK) — memerlukan JDK 17 & Android SDK
npm run android:apk

# 4. Kompilasi Android App Bundle (AAB untuk Google Play Store)
npm run android:aab
```
Tersedia juga workflow otomasi CI di [`.github/workflows/android-release.yml`](./.github/workflows/android-release.yml) untuk menghasilkan artefak `.apk` dan `.aab` secara otomatis melalui GitHub Actions.

### Target Platform Lainnya
- **Web PWA Offline**: `npm run build:pwa`
- **Windows Desktop (NSIS & Portable x64/ARM64)**: `npm run desktop:win`
- **macOS Desktop (DMG & ZIP Universal)**: `npm run desktop:mac`
- **iOS (iPhone / iPad)**: `npm run ios:sync`

### Pemeriksaan Kualitas Otomatis (Pre-Shipping Quality Gate)
```bash
npm run release:check
```
Perintah di atas menjalankan `npm run lint` (`tsc --noEmit`), `npm run build`, sinkronisasi aset Android, serta `node scripts/qa-preflight.mjs` (13/13 checks) untuk memverifikasi PWA, Android, Desktop, iOS, dokumentasi, dan keamanan kode.

---

## Keamanan & Privasi
- **Proteksi API Key & Keystore**: `GEMINI_API_KEY` tetap berada di sisi server (`server.ts`), sedangkan file `android/keystore.properties` dan `*.jks`/`*.keystore` dikecualikan dari Git via `.gitignore`.
- **Anti-SSRF**: Endpoint `/api/agent/webfetch` dan webhook eksternal memblokir alamat loopback (`localhost`, `127.0.0.1`, `::1`) serta seluruh rentang IP privat (`10.*`, `172.16-31.*`, `192.168.*`, `169.254.*`).
- **Hardening Native**:
  - Android menegakkan `usesCleartextTraffic="false"`, `WebViewAssetLoader`, `MIXED_CONTENT_NEVER_ALLOW`, R8 full-mode shrinking, serta `signingConfigs.release` fleksibel.
  - Desktop Electron menegakkan `contextIsolation: true`, `nodeIntegration: false`, dan `sandbox: true`.

---

## Kredit & Kontak Pengembang

- **Pencipta & Pengembang Utama:** **Mulky Malikul Dhaher**
- **Email:** [mulkymalikuldhaher@email.com](mailto:mulkymalikuldhaher@email.com)
- **Usaha Awal:** UD. MITA KEUNA
