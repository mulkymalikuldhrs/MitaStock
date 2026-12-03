# Changelog MitaStock (`UD. MITA KEUNA`)

Seluruh perubahan penting pada aplikasi **MitaStock** didokumentasikan pada berkas ini.

**Kredit Pengembang:** **Mulky Malikul Dhaher** (`mulkymalikuldhaher@email.com`)

---

## [v2.4.0] — 2026-12-03

### Suite Keuangan Terpadu (Maybe Finance Upgrade) & Kesiapan Rilis APK Android
- **Mesin Analitik Arus Kas, Neraca & Aturan Otomatis (`financeAnalytics.ts`, `types/index.ts`, `storage.ts`)**:
  - Menambahkan model `FinanceAccount`, `MonthlyBudget`, `FinanceRule`, serta atribut `accountId`, `tags`, dan `paymentMethod` pada catatan `Expense`.
  - Mengimplementasikan kalkulator **Cashflow Sankey** (`buildCashflowSankeyData`), **Neraca Aset & Kewajiban / Net Worth** (`buildStoreBalanceSheet`), mesin pencocokan aturan otomatis (`applyFinanceRulesToExpense`, `doesRuleMatchExpense`), serta parser CSV toleran format rupiah & tanggal lokal (`parseCsvTransactions`, `parseFlexibleAmount`, `parseFlexibleDate`).
  - Menambahkan mutasi batch catatan pengeluaran (`bulkUpdateExpenses`, `bulkDeleteExpenses`), impor CSV (`importExpensesBatch`), pencatatan aturan otomatis saat entri/impor baru, serta penyertaan akun/anggaran/aturan ke ekspor & restore JSON penuh.
- **Visualisasi Keuangan Baru (`CashflowSankeyChart.tsx`, `BalanceSheetPanel.tsx`, `BudgetDonutChart.tsx`, `MonthlyBudgetPanel.tsx`, `FinanceRulesPanel.tsx`, `ExpenseCsvImportModal.tsx`)**:
  - **AnalyticsView (`Arus Kas & Neraca`)**: Tab khusus diagram aliran dana SVG interaktif (Cashflow Sankey) beserta tombol **Pasang ke Beranda**, serta panel **Neraca Aset & Kewajiban**.
  - **ReportsView (`Buku Kas & Transaksi`, `Anggaran Bulanan`, `Aturan Otomatis`)**: Ringkasan *hairline* 3 kolom, filter pencarian/tipe/kategori/akun, seleksi multi-baris dengan **Floating Dark Bulk Action Bar**, diagram **Donut Anggaran Bulanan**, editor **Aturan Otomatis**, dan modal **Impor Mutasi CSV** dilengkapi tombol unduh template CSV.
  - **DashboardView (`Finance Pulse` & `cashflow-sankey`)**: Widget 3-kolom **Finance Pulse** (*Kekayaan Bersih*, *Arus Kas Bulan Ini*, *Serapan Anggaran*) dan rendering widget `cashflow-sankey` langsung di Beranda.
- **Integrasi AI Agent, Built-in SLM & Ekspor Excel 21-Sheet (`agentHarness.ts`, `builtinSmallLlm.ts`, `ragEngine.ts`, `export.ts`)**:
  - Menambahkan `financeSummary` ke `getStoreSnapshot()`, dukungan aksi agen **`ADD_FINANCE_ACCOUNT`** dan **`RUN_FINANCE_RULES`**, serta jawaban offline Net Worth/Cashflow/Budget pada `builtinSmallLlm.ts` dan `ragEngine.ts`.
  - Memperluas ekspor Excel `.xlsx` menjadi **21 sheet** dengan menyematkan ringkasan *Net Worth* di `00_Ringkasan_Toko` serta menambahkan sheet `Neraca_Akun`, `Anggaran_Bulanan`, dan `Aturan_Otomatis`.
- **Kesiapan Build & Signing Rilis APK Android (`android/app/build.gradle`, `android/keystore.properties.example`, `scripts/prepare-android-release.mjs`, `.github/workflows/android-release.yml`)**:
  - Memperbarui versi aplikasi & server ke **`2.4.0`** (`versionCode: 240`), menambahkan konfigurasi `signingConfigs.release` berbasis `android/keystore.properties` atau variabel lingkungan `MITASTOCK_KEYSTORE_*` (dengan fallback debug-signed APK siap instalasi bila keystore belum diisi), pengecualian file keystore di `.gitignore`, skrip pengecekan `npm run android:prepare`, serta workflow GitHub Actions build APK/AAB otomatis.

---

## [v2.3.0] — 2026-11-26

### AI Lokal Offline, Intelligent Cache, Fallback Dua Arah & Antrean Batch Sync IndexedDB
- **Antrean Sinkronisasi Offline IndexedDB & Auto-Batch Server Sync (`offlineSyncQueue.ts`, `storage.ts`, `server.ts`, `App.tsx`, `Topbar.tsx`, `SettingsView.tsx`, `PosCashierView.tsx`, `StockLedgerView.tsx`)**:
  - Seluruh transaksi kasir (`POS_SALE`), mutasi stok (`STOCK_MOVEMENT`), audit fisik (`STOCK_OPNAME`), pembelian faktur (`PURCHASE_RECEIPT`), perubahan produk/harga/status (`PRODUCT_UPSERT`, `PRODUCT_PRICE`, `PRODUCT_STATUS`), dan biaya usaha (`EXPENSE_RECORD`) saat offline kini disimpan persisten ke **IndexedDB** (`mitastock_offline_queue_db`).
  - Saat koneksi kembali online, aplikasi memverifikasi kestabilan server (`/api/health`) lalu mengirim perubahan dalam batch terukur (maks. 25 item/chunk) secara idempoten ke `POST /api/sync/batch` dengan deduplikasi `idempotencyKey`, dilengkapi indikator antrean di `Topbar`, banner status di `App.tsx` & `PosCashierView.tsx`, serta panel kelola & audit di `SettingsView.tsx` (`GET /api/sync/batch-status`).
- **Model AI Kecil Bawaan, WebGPU/Transformers.js & Auto-Download Pertama Buka (`builtinSmallLlm.ts`, `localTransformersLlm.ts`, `SettingsView.tsx`)**:
  - Menambahkan mode pilihan AI di Pengaturan antara **Cloud AI (Gemini)**, **Local AI (WebGPU / Transformers.js)**, **Built-in Small LLM**, dan **Otomatis (Cloud <-> Local)** lengkap dengan indikator unduhan model offline.
  - Menetapkan `SmolLM2-135M-Instruct` sebagai model lokal terkecil yang memadai dan otomatis diunduh saat aplikasi pertama kali dibuka maupun saat instalasi PWA (dengan fallback instan ke `Cactus-Needle-Nano-1.2B` / `builtinSmallLlm` agar biaya billing nol saat offline).
- **Bidirectional Cloud <-> Local Auto-Fallback & Penghapusan Timeout 30 Detik (`server.ts`, `agentHarness.ts`, `AgentView.tsx`)**:
  - Menerapkan batas waktu eksekusi 15 detik di `server.ts` dan 18 detik di klien sehingga perangkat otomatis beralih antara **Cloud Gemini** (saat online & terjangkau) dan **Local AI / Built-in Small LLM** (saat offline, server sibuk, atau melewati deadline), menghilangkan error timeout 30 detik serta menampilkan pemberitahuan fallback yang jernih.
- **Intelligent Caching Layer untuk Kueri AI Umum (`intelligentAiCache.ts`)**:
  - Menyimpan cache jawaban & ringkasan produk/stok/penjualan yang sering diminta secara lokal dengan pembatalan selektif otomatis (*smart invalidation*) ketika produk, kasir, atau mutasi stok berubah.
- **AI Agent Harness Multi-Turn Function Calling & Memori Persisten `AgentFact` (`server.ts`, `agentHarness.ts`, `AgentView.tsx`)**:
  - Orkestrasi *multi-turn Function Calling* nyata berbasis `@google/genai` (menjaga *thought signatures*, **Google Search Grounding**, dan 7 tool MCP bawaan `mcp-mitastock-core`), eksekusi aksi toko penuh (`DELETE_PRODUCT`, `STOCK_OPNAME`, `CREATE_PURCHASE`, `ADD_EXPENSE`, `UPDATE_THEME`, `ADD_DASHBOARD_WIDGET`, `TOGGLE_DASHBOARD_WIDGET`), serta penyimpanan permanen `AgentFact` & hasil proposal chat.
- **Bilah Atas & Dock Bawah Mengikuti Arah Gulir + Poles Skeuomorphism (`Topbar`, `BottomDock`, `DashboardView`, `AnalyticsView`, `ReportsView`, `dateUtils.ts`)**:
  - `Topbar` (`sticky top-0`) dan `BottomDock` (`fixed z-50` dengan *safe-area inset* & tombol **↑ Atas**) merespons arah gulir atas/bawah, disertai sinkronisasi `refreshTrigger` widget Beranda, rendering lengkap `addon-chart`, zona waktu lokal konsisten (`dateUtils.ts`), dan konsistensi komponen skeuomorphism.

---

## [v2.2.1] — 2026-11-18

### Dihapus & Disempurnakan
- **Penghapusan Total Notch / Dynamic Island (`DynamicIslandAgent`)**:
  - Menghapus seluruh komponen, tipe konfigurasi (`DynamicIslandConfig`), state penyimpanan, serta panel pengaturan notch/Dynamic Island agar layar bersih di semua perangkat.
- **Desain Ulang Bilah Atas Bergaya Plakat Toko Nyata (`Topbar`)**:
  - Menghapus kompensasi ruang notch dan merancang ulang `Topbar` menjadi plakat nama toko fisik berbingkai `.skeuo-bezel`, lengkap dengan lampu indikator LED status daring/luring cekung (`.skeuo-well`), pengukur lokasi/cuaca GPS, dan tombol tekan **Kabar** untuk notifikasi.
- **Katalog Produk 3D Nyata & Skeuomorphism Fisik Total**:
  - Menambahkan tampilan **Katalog 3D** bawaan (`ProductsView`, `ProductDetailModal`, `PosCashierView`) dengan panggung etalase 3D (`.skeuo-product-stage`), bayangan jatuh realistis (`.skeuo-contact-shadow`), plakat harga timbul (`.skeuo-price-plate`), meteran tingkat stok mekanis (`.skeuo-gauge-track`), serta ilustrasi kemasan isometrik 3D nyata (kotak karton, botol, dan karung grosir) pada `productMedia.ts`.
  - Memperbarui tombol kontrol, filter segmen (`.skeuo-segmented`), dan tabel cekung (`.skeuo-well`) di Buku Besar Stok dan Pembelian agar konsisten penuh bergaya skeuomorphism fisik.

---

## [v2.2.0] — 2026-11-18

### Ditambahkan & Didesain Ulang
- **Redesign Total Full Skeuomorphism (`glassTheme` & `index.css`)**:
  - Menjadikan gaya permukaan **Skeuomorphism** (bevel taktil, tombol timbul 3D `.skeuo-btn-primary`/`.skeuo-btn-secondary`, sumur cekung `.skeuo-well`, dan alur terukir `.skeuo-groove` untuk mode Terang maupun Gelap) sebagai tampilan bawaan di seluruh aplikasi, sementara gaya Glassmorphism, Neomorphism, Mono, Minimal, dan Rock tetap dapat dipilih di Pengaturan.
- **Riwayat Log Sinkronisasi Data di Pengaturan (`SettingsView`)**:
  - Menambahkan penampil log terpusat (`SyncLogEntry[]`) yang merekam status berhasil/gagal sinkronisasi ke **Folder Server Lokal**, **Folder Komputer**, **Google Drive & Sheets**, serta **Google Sheets Webhook**, lengkap dengan filter (`Semua`, `Berhasil`, `Gagal`), jumlah data, pesan detail kendala, tombol **Sync Semua Sekarang**, dan tautan langsung ke Drive/Sheet.
- **Halaman Khusus Grafik & Komparasi (`AnalyticsView`)**:
  - Memisahkan grafik dari Beranda menjadi studio analitik khusus dengan **Tren Omzet & Laba** (Hari Ini, 7 Hari, 30 Hari, 12 Bulan), **Komparasi Barang ke Barang** (pilih 1–4 produk), **Komparasi Periode** (Hari vs Kemarin, Minggu vs Lalu, Bulan vs Lalu, Tahun vs Lalu), serta tombol **Pasang Widget ke Beranda**.
- **Beranda Widget Modular & Dock Bawah Kustom (`DashboardView` & `BottomDock`)**:
  - Beranda kini mendukung ubah posisi widget (`↑`/`↓` & *drag-and-drop*), atur ukuran (`compact`, `wide`, `full`) dan bentuk sudut (`classic`, `soft`, `sharp`), sembunyikan/tampilkan widget, pasang widget grafik add-on, serta tambah **External / Custom Widget**.
  - Dock melayang di bagian bawah mengikuti pengguna di semua halaman dan dapat dikustomisasi (atur urutan, sembunyikan tab, tambah/hapus **Tombol Pintasan Kustom**).
- **Notifikasi Latar Belakang Live & Efek Suara < 1 Detik**:
  - Menambahkan `backgroundNotifier.ts` (tanpa notifikasi dummy) yang memantau stok kritis & perubahan kebiasaan untuk mengirim notifikasi OS / Service Worker saat aplikasi berjalan di latar belakang.
  - Menambahkan `feedbackAudio.ts` berbasis Web Audio API & getar *haptic* (`< 1 detik` untuk setiap efek suara: intro, kasir selesai, simpan barang, ekspor Excel, notifikasi, dan ketuk tombol).
- **Ekspor Excel Beridentitas Toko (`ExportEngine`)**:
  - Penambahan sheet pembuka `00_Ringkasan_Toko` dengan nama toko aktif, aksen warna, penyesuaian lebar kolom otomatis, dan pilihan format tanggal/waktu kustom pada nama berkas.
- **Bilah Atas Ringkas Non-Sticky (`Topbar`)**:
  - Bilah atas tidak lagi mengikuti saat menggulir ke bawah dan bebas dari tumpukan tombol berlebih.

---

## [v2.1.0] — 2026-11-17

### Ditambahkan
- **5 Gaya Desain Permukaan & Kustomisasi Wallpaper (`SettingsView` & `GlassCustomizerModal`)**:
  - Dukungan pilihan tema permukaan **Glassmorphism**, **Neomorphism**, **Mono**, **Minimal**, dan **Rock**, disertai preset wallpaper, unggah wallpaper kustom terkompresi (`compressImageToBase64`), dan logo default `MitaStock`.
- **Foto Produk Otomatis & Konsistensi Rasio `1:1`**:
  - Komponen `<ProductThumbnail />` seragam di Katalog Produk, Detail Produk, dan Kasir POS (kartu pilihan & keranjang), lengkap dengan ekstraksi ukuran/berat/kemasan (`specsSummary`), endpoint `/api/products/identify-image`, dan aksi batch **Auto-Foto Katalog**.
- **Ruang Kerja AI Agent Bersih & Kemampuan Multimodal**:
  - Menyederhanakan `AgentView` agar fokus pada tugas operasional toko (tanpa duplikasi tombol pengaturan), dengan fitur bawaan **Voice ON/OFF** (STT/TTS Indonesia), **Screen Share** (`getDisplayMedia`) multimodal, **Kontak Telepon/Toko**, **Delegasi Sub-Agent**, **Riset Google Search** (`/api/agent/research`), **Self-Improving Meta-Prompt** otomatis, dan **Ekspor Laporan** (`MD`, `CSV`, `JSON`, `HTML`).
- **Pengaturan Terpadu, Dynamic Island & Sinkronisasi Cuaca GPS**:
  - Memusatkan seluruh konfigurasi **Skills, Custom MCP Server, Cron 5-field, Model AI / Custom Base URL, QRIS, Telegram, & WhatsApp QR** ke dalam `SettingsView`.
  - Menambahkan mode visibilitas **Dynamic Island** (`always`, `launcher-only`, `hidden`) dan sinkronisasi lokasi **GPS Perangkat** ke cuaca Open-Meteo.
- **Android Native Shell, Launcher Shortcuts & Build Release Siap Produksi**:
  - Menambahkan `MainActivity.java` berbasis `androidx.webkit.WebViewAssetLoader` dengan dukungan izin runtime multi-permission (`CAMERA`, `RECORD_AUDIO`, `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`), `onGeolocationPermissionsShowPrompt`, routing deep-link shortcut (`mitastock://open?tab=...` & `/?tab=...`), dan pemblokiran mixed-content.
  - Menambahkan pintasan peluncur mobile PWA (`vite.config.ts`) & Android (`res/xml/shortcuts.xml`) untuk akses instan ke **AI Agent**, **Kasir POS**, dan **Cek Stok**.
  - Mengoptimalkan `build.gradle` & `proguard-rules.pro` dengan R8 full-mode, `minifyEnabled true`, `shrinkResources true`, `crunchPngs true`, ABI splits + universal APK, serta bundle splits untuk AAB.
- **Multi-Platform Release Config & Automated QA Preflight**:
  - Konfigurasi PWA (`vite-plugin-pwa`, Workbox `NetworkOnly` untuk API live, ikon `any` & `maskable`, tombol instalasi di Pengaturan).
  - Konfigurasi Electron Desktop hardened untuk Windows (`NSIS` / `Portable`) dan macOS (`DMG` / `ZIP` universal) serta iOS `Info.plist`.
  - Skrip Quality Gate otomatis (`npm run qa` & `npm run release:check`) yang memeriksa build, PWA, Android, Desktop, iOS, kelengkapan dokumentasi, dan keamanan kode.
- **Dokumentasi Lengkap & Kredit Pengembang**:
  - Pembaruan menyeluruh `README.md`, pembuatan `CHANGELOG.md`, panduan rilis `ANDROID_BUILD.md`, pembaruan status pada blueprint proyek, serta penyematan kredit **Mulky Malikul Dhaher** (`mulkymalikuldhaher@email.com`).

### Diubah & Disempurnakan
- **Copywriting Ramah & Sederhana**: Seluruh teks di antarmuka, notifikasi, dan respons agen AI dirapikan ke bahasa Indonesia yang sopan, hangat, santai, dan mudah dipahami.
- **Optimasi Latensi AI Agent Harness**: Penerapan `ThinkingLevel.LOW` pada pemrosesan JSON terstruktur untuk `gemini-4-hydrogen` dengan fallback bertingkat ke `gemini-3.1-flash-lite` dan fallback deterministik lokal.
- **Pembersihan Kode Usang**: Menghapus komponen mikrofon lama yang sudah tidak terpakai (`VoiceAssistantModal`) dan menyatukan pemicu ke **AI Agent**.

---

## [v2.0.0] — 2026-11-16

### Ditambahkan
- **Navigasi Bottom Dock & Dynamic Island AI Agent**: Mengganti sidebar kiri menjadi `BottomDock` melayang di bawah layar dan menambahkan `DynamicIslandAgent` bergaya notch yang dapat dikustomisasi ukurannya (`auto`, `compact`, `expanded`) dan gayanya.
- **Habit-Learning, Sapaan Waktu Lokal & Cuaca (`habitEngine`)**:
  - Pelacakan histori aktivitas 24 jam, baseline 7 hari, deteksi penurunan ritme interaksi, sapaan waktu sesuai kota/zona waktu, dan prakiraan cuaca Open-Meteo (`/api/context/weather`).
  - *Ecosystem Context Checkpoint* agar konteks interaksi terakhir agen tetap utuh setelah pemadatan memori atau muat ulang aplikasi.
- **Autonomous Agent Harness Lengkap**:
  - Eksekusi kode JavaScript sandbox (`node:vm`), pembaca web publik `/api/agent/webfetch` dengan SSRF guard, *Self-Adding Skills*, koneksi Custom MCP Server + tool bawaan (`habit_diagnostics`, `weather_demand_forecast`), dan Cron Scheduler 5-field.
- **Notifikasi Cerdas AI (`NotificationDrawer`)**: Triage urgensi otomatis, pengelompokan kategori spesialis, pre-computed prompts, dan eksekusi aksi toko langsung.
- **Sinkronisasi Folder Lokal & Google Drive / Google Sheets**: Penyimpanan terstruktur ke direktori kerja lokal otomatis serta sinkronisasi OAuth Google Drive & Google Sheets dengan modal konfirmasi eksplisit.

---

## [v1.0.0] — 2026-10-30

### Rilis Awal
- Kasir POS atomik dengan validasi stok anti-negatif, scan barcode/QR, dan generator **QRIS Dinamis EMVCo (CRC-16/CCITT-FALSE)**.
- Manajemen katalog produk, faktur pembelian pemasok dengan **Moving Weighted Average HPP**, dan buku besar mutasi stok.
- Laporan keuangan harian/mingguan/bulanan, biaya operasional, serta ekspor Excel 14-sheet dan cadangan JSON.
- Mesin tema Frosted Glassmorphism real-time dan integrasi awal asisten toko AI.
