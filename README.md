# MitaStock v2.3.0 — Sistem Inventaris Toko, Kasir POS, QRIS Dinamis & AI Agent Otonom (`UD. MITA KEUNA`)

> **Kredit Pengembang:** **Mulky Malikul Dhaher** (`mulkymalikuldhaher@email.com`)  
> **Lisensi:** Apache-2.0 · **Target Platform:** Android (APK/AAB Prioritas), Web PWA Offline, Windows, macOS, dan iOS

MitaStock adalah aplikasi full-stack offline-first untuk operasional toko ritel dan grosir yang menggabungkan kasir POS cepat, penerimaan faktur pemasok dengan kalkulasi HPP rata-rata bergerak (*Moving Weighted Average*), buku besar stok audit-immutable, generator QRIS EMVCo dinamis, studio grafik & komparasi, sinkronisasi Google Drive & Google Sheets lengkap dengan **Log Sinkronisasi**, penyimpanan folder kerja lokal terstruktur, serta **AI Agent Otonom** yang sadar kebiasaan pengguna, waktu lokal, kota, dan cuaca.

---

## Fitur Utama

### 1. Antarmuka Full Skeuomorphism, Katalog Produk 3D Nyata, Beranda Modular & Dock Kustom
- **Full Skeuomorphism Bawaan + Katalog Etalase 3D Nyata**: Tampilan utama menggunakan material fisik nyata (bevel logam `.skeuo-bezel`, tombol timbul 3D `.skeuo-btn-primary`/`.skeuo-btn-secondary`, sumur cekung `.skeuo-well`, papan harga timbul `.skeuo-price-plate`, dan meteran stok mekanis `.skeuo-gauge-track`) di mode Terang maupun Gelap, lengkap dengan pilihan alternatif (**Glassmorphism**, **Neomorphism**, **Mono**, **Minimal**, **Rock**), warna aksen, preset wallpaper, dan unggah foto wallpaper sendiri.
- **Beranda Widget Modular (`DashboardView`) & Studio Grafik (`AnalyticsView`)**: Atur posisi (*drag-and-drop* / `↑↓`), ukuran (`compact`/`wide`/`full`), bentuk sudut, serta tambahkan widget grafik komparasi (**Tren Omzet**, **Komparasi Produk**, **Komparasi Periode Hari/Minggu/Bulan/Tahun**) maupun **External / Custom Widget** yang tersinkronisasi real-time.
- **Bilah Atas & Dock Bawah Mengikuti Arah Gulir (`Topbar` & `BottomDock`)**: Bilah atas (`sticky top-0`) dan dock navigasi bawah (`fixed` z-50 dengan safe-area inset) merespons arah gulir ke bawah/atas secara dinamis agar tidak pernah tenggelam, lengkap dengan tombol cepat **↑ Atas**, kustomisasi urutan tab, dan **Tombol Pintasan Kustom**.
- **Notifikasi Latar Belakang Live (Tanpa Notch)**: Fitur notch/kapsul telah dihapus sepenuhnya agar area kerja bersih; notifikasi OS/Service Worker tetap memantau stok menipis & ritme toko secara *real-time* di latar belakang (tanpa data dummy).
- **Efek Suara (< 1 Detik) & Getar Haptic**: Umpan balik audio ringan di bawah 1 detik dan getaran *haptic* saat membuka aplikasi, checkout kasir, menyimpan produk, ekspor Excel, dan notifikasi.
- **Foto & Kemasan Produk 3D Nyata (`<ProductThumbnail />`)**: Setiap produk tampil di atas panggung etalase 3D berbayangan (*studio pedestal* `size="stage"` dan thumbnail `1:1` berbingkai bevel) lengkap dengan generator kemasan isometrik 3D (kotak karton, botol minuman, karung beras), identifikasi otomatis (`/api/products/identify-image`), serta unggah foto kustom terkompresi.

### 2. Ruang Kerja AI Agent Bersih, Model Lokal Offline, Intelligent Cache & Fallback Dua Arah
- **Tanpa Tombol Konfigurasi yang Menumpuk**: Halaman **AI Agent** berfokus penuh pada percakapan dan eksekusi tugas toko, sedangkan seluruh konfigurasi Skill, MCP, Cron, QRIS/Bot, dan Mode AI (**Cloud AI Gemini**, **Local AI WebGPU/Transformers.js**, **Built-in Small LLM**, atau **Hybrid Otomatis**) disatukan rapi di halaman **Pengaturan**.
- **Model AI Kecil Bawaan & WebGPU/Transformers.js Offline (`builtinSmallLlm`, `localTransformersLlm`)**:
  - Aplikasi menyertakan **Built-in Small LLM** deterministik nol-biaya (`Cactus-Needle-Nano-1.2B`, `Qwen2.5-0.5B-Store`, `SmolLM-135M-Store`) serta runtime browser **Transformers.js / WebGPU** dengan model terkecil yang memadai (**`SmolLM2-135M-Instruct`**) yang otomatis diunduh saat aplikasi pertama kali dibuka maupun saat di-install sebagai PWA.
  - **Bidirectional Cloud <-> Local Auto-Fallback (`agentHarness`)**: Saat offline, server tidak terjangkau, atau melewati batas respons (15–18 detik), aplikasi otomatis beralih ke **Local AI / Built-in Small LLM** agar tetap menjawab tanpa error timeout 30 detik, lalu otomatis kembali ke **Cloud Gemini** saat perangkat online kembali.
  - **Intelligent AI Cache (`intelligentAiCache`)**: Menyimpan jawaban & data produk yang sering ditanyakan secara lokal dengan pembatalan cache otomatis (*smart invalidation*) saat stok/produk berubah, mempercepat respons AI meski internet tidak stabil.
- **Voice Mode (STT/TTS), Berbagi Layar & Kontak**:
  - **Voice ON/OFF**: Perintah suara bahasa Indonesia (`SpeechRecognition`) dan respon suara otomatis (`speechSynthesis`).
  - **Screen Share Multimodal**: Bagikan layar (`getDisplayMedia`) agar AI Agent dapat melihat langsung konteks layar saat membantu memecahkan masalah.
  - **Akses Kontak & Google Workspace**: Pemilih kontak telepon/toko serta izin Google Drive & Google Sheets untuk sinkronisasi cadangan.
- **Delegasi Sub-Agent, Riset Web & Ekspor Laporan**:
  - **Delegasi Sub-Agent**: Menugaskan sub-agen spesialis (Analis Stok, Riset Harga, Penulis Laporan, Audit Kasir) secara paralel dengan jejak kolaborasi transparan.
  - **Multi-Turn Function Calling & Hybrid Google Search (`/api/ai/agent-harness`)**: Orkestrasi agen otonom berbasis **@google/genai** *multi-turn tool calling* nyata (menjaga *thought signatures*), penggabungan **Google Search Grounding** + 10+ tool lokal/eksternal (`manage_memory`, `manage_skill`, `manage_mcp_server`, `invoke_mcp_tool`, `execute_sandbox_code`, `webfetch_url`, `manage_cron`, `propose_or_execute_store_action`, `generate_report_document`, `evolve_internal_meta_prompt`).
  - **Memori Persisten Jangka Panjang (`AgentFact`) & Riwayat Tool Tersimpan**: Fakta/preferensi toko tersimpan terstruktur (`storage.saveAgentFact`) dengan panel kelola di `AgentView`, disertakan ke folder lokal (`agents/agent_facts.json`), Google Drive, Sheets (`AgentFacts`), dan Excel, serta menjaga seluruh hasil tool/proposal pesan setelah berpindah halaman.
  - Sinkronisasi **GPS perangkat (`navigator.geolocation`)** ke prakiraan cuaca **Open-Meteo** (`/api/context/weather`) dengan fallback otomatis ke kota & zona waktu toko.
  - Menyapa secara ramah (*Selamat Pagi / Siang / Sore / Malam*), memantau ritme aktivitas harian (*habit drop*), dan menyimpan *Ecosystem Context Checkpoint* agar konteks interaksi tetap utuh.

### 3. Pusat Notifikasi Cerdas (`NotificationDrawer`)
- Mengelompokkan notifikasi secara otomatis berdasarkan tingkat urgensi (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`) lengkap dengan ringkasan AI, *pre-computed prompts* per kategori spesialis, serta eksekusi aksi satu-klik (buat tugas restock, sinkronisasi Sheets, audit stok, hingga pembaruan harga).

### 4. Kasir POS Atomik, Barcode/QR & QRIS Dinamis
- Pemindai kamera barcode/QR dan dukungan scanner fisik dengan penjagaan stok anti-negatif serta thumbnail produk `1:1` di daftar pilih maupun keranjang.
- Perhitungan diskon, PPN opsional, uang kembalian otomatis, dan ekspor/berbagi struk ke WhatsApp.
- Generator **QRIS Dinamis Standar EMVCo (CRC-16/CCITT-FALSE)** dengan nominal transaksi otomatis.

### 5. Pembelian Faktur, Buku Besar Stok & Laporan 14-Sheet
- Input faktur pemasok dengan pembaruan stok atomik dan kalkulasi **Moving Weighted Average HPP**.
- Catatan mutasi stok audit-immutable (`INITIAL`, `PURCHASE_RECEIPT`, `SALE`, `IN`, `OUT`, `ADJUSTMENT`, `OPNAME`).
- Grafik omzet/laba kotor, pencatatan biaya operasional (Laba Bersih Aktual), ekspor Excel 14+ sheet (`.xlsx`), dan backup/restore penuh `.json`.

### 6. Antrean Sinkronisasi Offline (IndexedDB), Penyimpanan Lokal & Google Workspace
- **Antrean IndexedDB & Auto-Batch Sync (`offlineSyncQueue`, `POST /api/sync/batch`)**: Seluruh transaksi kasir POS, mutasi stok, stock opname, faktur belanja, perubahan produk, dan biaya yang dicatat saat offline disimpan aman di **IndexedDB** (`mitastock_offline_queue_db`), lalu diverifikasi kestabilan server (`/api/health`) dan dikirim secara *batch* (maks. 25 item/chunk, idempoten dengan `idempotencyKey`) otomatis saat koneksi kembali stabil.
- **Folder Lokal Otomatis & Google Drive/Sheets Sync**: Penyimpanan data toko, memori AI, skill, skrip, MCP, cron, log batch, dan snapshot CSV terstruktur secara lokal maupun sinkronisasi Google Drive/Sheets.
- **Shortcut Peluncur Mobile & Android (`shortcuts.xml`)**: Dukungan ikon pintasan langsung ke **AI Agent**, **Kasir POS**, dan **Cek Stok** baik di PWA maupun aplikasi Android.

---

## Arsitektur Server API (`server.ts`, Port 3000)

| Endpoint | Metode | Fungsi |
|---|---|---|
| `/api/health` | `GET` | Pemeriksaan status server & kesiapan konfigurasi Gemini API |
| `/api/context/weather` | `GET` | Prakiraan cuaca lokal berdasarkan koordinat GPS (`lat`, `lon`) / kota & saran permintaan stok (Open-Meteo) |
| `/api/products/identify-image` | `POST` | Identifikasi otomatis ukuran/berat/kategori dan penyediaan foto/ikon produk |
| `/api/ai/chat` | `POST` | Konsultasi AI Agent berbasis RAG, kebiasaan, cuaca, visi layar, & memori |
| `/api/ai/agent-harness` | `POST` | Orkestrasi AI Agent multi-turn Function Calling + Google Search Hybrid Tools (delegasi, kode, WebFetch, MCP, Skill, Memori `AgentFact`, Cron, ekspor laporan, aksi toko) |
| `/api/agent/research` | `POST` | Riset web & pencarian tren harga/produk dengan Google Search grounding |
| `/api/ai/parse-action` | `POST` | Ekstraksi terstruktur aksi mutasi/produk dari perintah |
| `/api/ai/triage-notifications` | `POST` | Triage & ringkasan prioritas notifikasi berbasis AI |
| `/api/ai/test-connection` | `POST` | Uji koneksi aktif ke Gemini, Ollama, atau endpoint LLM kustom |
| `/api/ai/transcribe` | `POST` | Layanan transkripsi audio (`gemini-3.5-transcribe`) |
| `/api/agent/execute-code` | `POST` | Sandbox eksekusi kode JavaScript agen (`node:vm`) dengan timeout & isolasi |
| `/api/agent/webfetch` | `POST` | Pengambilan konten halaman web publik dengan validasi & anti-SSRF |
| `/api/mcp/discover` & `/api/mcp/call` | `POST` | Penemuan & pemanggilan 7 tool MCP bawaan (`habit_diagnostics`, `weather_demand_forecast`, `store_kpi_snapshot`, `sales_analytics`, `search_catalog`, `low_stock_alert`, `thin_margin_audit`) serta server MCP eksternal |
| `/api/workspace/local-sync` & `local-status` | `POST`/`GET` | Sinkronisasi & inspeksi folder kerja lokal terstruktur |
| `/api/sync/batch` & `/api/sync/batch-status` | `POST`/`GET` | Sinkronisasi batch idempoten untuk antrean offline IndexedDB (kasir, mutasi stok, opname, pembelian, produk, biaya) & status riwayat batch |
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

### Membangun Aplikasi Android (APK & AAB — Prioritas)
Lihat panduan lengkap di [`ANDROID_BUILD.md`](./ANDROID_BUILD.md). Ringkasnya:
```bash
# 1. Sinkronkan bundle produksi ke aset Android
npm run android:sync

# 2. Bangun APK Rilis (split ABI + universal APK)
npm run android:apk

# 3. Bangun Android App Bundle (AAB untuk Google Play Store)
npm run android:aab
```

### Target Platform Lainnya
- **Web PWA Offline**: `npm run build:pwa`
- **Windows Desktop (NSIS & Portable x64/ARM64)**: `npm run desktop:win`
- **macOS Desktop (DMG & ZIP Universal)**: `npm run desktop:mac`
- **iOS (iPhone / iPad)**: `npm run ios:sync`

### Pemeriksaan Kualitas Otomatis (Pre-Shipping Quality Gate)
```bash
npm run release:check
```
Perintah di atas menjalankan `npm run lint` (`tsc --noEmit`), `npm run build`, sinkronisasi aset Android, serta `node scripts/qa-preflight.mjs` untuk memverifikasi seluruh target PWA, Android, Desktop, iOS, dokumentasi, dan keamanan kode.

---

## Keamanan & Privasi
- **Proteksi API Key**: `GEMINI_API_KEY` tetap berada di sisi server (`server.ts`) dan tidak pernah dikirim ke bundel klien.
- **Anti-SSRF**: Endpoint `/api/agent/webfetch` dan webhook eksternal memblokir alamat loopback (`localhost`, `127.0.0.1`, `::1`) serta seluruh rentang IP privat (`10.*`, `172.16-31.*`, `192.168.*`, `169.254.*`).
- **Hardening Native**:
  - Android menegakkan `usesCleartextTraffic="false"`, `WebViewAssetLoader`, `MIXED_CONTENT_NEVER_ALLOW`, serta R8 full-mode shrinking.
  - Desktop Electron menegakkan `contextIsolation: true`, `nodeIntegration: false`, dan `sandbox: true`.

---

## Kredit & Kontak Pengembang

- **Pencipta & Pengembang Utama:** **Mulky Malikul Dhaher**
- **Email:** [mulkymalikuldhaher@email.com](mailto:mulkymalikuldhaher@email.com)
- **Usaha Awal:** UD. MITA KEUNA
