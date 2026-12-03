# MitaStock Blueprint

## Dokumen tunggal: konteks, PRD, desain, arsitektur, agents, kriteria, roadmap, dan operasi

| Metadata | Nilai |
|---|---|
| Produk | MitaStock |
| Contoh bisnis awal | UD. MITA KEUNA |
| Versi dokumen | 2.4.0 |
| Tanggal pembaruan | 2026-12-03 |
| Pengembang & Kredit | **Mulky Malikul Dhaher** (`mulkymalikuldhaher@email.com`) |
| Status | Implementasi Full-Stack Web/PWA, Suite Keuangan Terpadu, Multi-Turn AI Agent Harness & Persiapan Rilis Android APK/AAB Selesai (QA Gate 100/100) |
| Target platform | Android (APK/AAB Prioritas), Web PWA Offline, Windows, macOS, dan iOS |
| Bahasa / mata uang | Bahasa Indonesia (ramah & sederhana); IDR sebagai mata uang operasional toko |
| Stack terimplementasi | React 19 + TypeScript + Vite PWA + Express Proxy (`server.ts`) + Android Native Shell (`WebViewAssetLoader` / Capacitor) |
| Sumber sejarah awal | [Percakapan ChatGPT yang dibagikan](https://chatgpt.com/share/6ae37d89-7448-83ec-b07c-7d3450906feb) |

> **Catatan Pembaruan (v2.4.0):** Bagian 1–15 tetap menyimpan catatan *discovery* historis awal secara utuh untuk ketertelusuran keputusan. Implementasi nyata yang telah dibangun, dikompilasi, dan diuji penuh (React/Vite PWA + Express + Suite Keuangan Cashflow/Neraca/Anggaran/Rules + Android APK/AAB Signing & CI + Desktop + iOS + Multi-Turn AI Agent Harness) dirangkum pada Bagian 11, Bagian 16, `README.md`, `CHANGELOG.md`, dan `ANDROID_BUILD.md`.

---

## Daftar isi

1. [Cara membaca dokumen dan status keputusan](#1-cara-membaca-dokumen-dan-status-keputusan)
2. [Ringkasan eksekutif](#2-ringkasan-eksekutif)
3. [Konteks sesi dan traceability](#3-konteks-sesi-dan-traceability)
4. [Visi produk, pengguna, dan batas MVP](#4-visi-produk-pengguna-dan-batas-mvp)
5. [PRD: kebutuhan produk](#5-prd-kebutuhan-produk)
6. [Spesifikasi fungsional dan aturan bisnis](#6-spesifikasi-fungsional-dan-aturan-bisnis)
7. [Spesifikasi UI/UX dan design system](#7-spesifikasi-uiux-dan-design-system)
8. [Arsitektur dan keputusan teknologi](#8-arsitektur-dan-keputusan-teknologi)
9. [Model data dan integritas](#9-model-data-dan-integritas)
10. [AI, Google Sheets, impor/ekspor, dan privasi](#10-ai-google-sheets-impor-ekspor-dan-privasi)
11. [README operasional](#11-readme-operasional)
12. [Agents.md: tata kerja dan prompt](#12-agentsmd-tata-kerja-dan-prompt)
13. [Kriteria penerimaan dan Definition of Done](#13-kriteria-penerimaan-dan-definition-of-done)
14. [Rencana, checklist, TODO, dan roadmap](#14-rencana-checklist-todo-dan-roadmap)
15. [Risiko, biaya, provider, distribusi, dan pertanyaan terbuka](#15-risiko-biaya-provider-distribusi-dan-pertanyaan-terbuka)
16. [Status implementasi dan changelog](#16-status-implementasi-dan-changelog)
17. [Referensi sesi dan batas keterbacaan](#17-referensi-sesi-dan-batas-keterbacaan)

---

# 1. Cara membaca dokumen dan status keputusan

Gunakan penanda berikut agar fakta, keputusan, dan rekomendasi tidak tercampur:

- **[DIPUTUSKAN PEMILIK]** — dinyatakan langsung oleh pemilik dalam percakapan.
- **[KEBUTUHAN PEMILIK]** — kebutuhan produk yang diminta langsung, tetapi rincian implementasinya masih dapat dipilih.
- **[PROPOSAL]** — spesifikasi atau rekomendasi yang disusun dalam blueprint, belum dikonfirmasi pemilik.
- **[DEFAULT KERJA]** — asumsi konservatif untuk memungkinkan perencanaan; dapat diubah pemilik.
- **[TERBUKA]** — belum ada keputusan yang cukup untuk mengunci implementasi.
- **[BELUM DIVERIFIKASI]** — perlu diuji pada kode, perangkat, layanan, atau dokumen aktual.

Dokumen ini menggabungkan kebutuhan dan rancangan yang tadinya bisa dipisah ke `README.md`, `PRD.md`, `DESIGN.md`, `ARCHITECTURE.md`, `DATA_MODEL.md`, `AGENTS.md`, `TEST_PLAN.md`, `ROADMAP.md`, `DECISIONS.md`, dan `CHANGELOG.md`. Untuk saat ini semuanya berada di satu file, sesuai permintaan.

Peta bagian untuk file-file yang diminta: PRD (Bagian 5), spec/aturan domain (Bagian 6), design dan UI (Bagian 7), architecture dan model data (Bagian 8–9), AI/integrasi/privasi (Bagian 10), README (Bagian 11), agents dan prompt (Bagian 12), criteria/Definition of Done (Bagian 13), plan/checklist/TODO (Bagian 14), risiko dan keputusan terbuka (Bagian 15), status/changelog (Bagian 16). Tidak dibuat file sampingan.

Urutan otoritas:

1. Instruksi pemilik yang eksplisit dalam percakapan.
2. Keputusan yang kemudian dikonfirmasi secara eksplisit oleh pemilik.
3. Rekomendasi blueprint ini yang diberi label sebagai default.
4. Proposal dan default kerja blueprint ini.

Isi jawaban asisten yang tidak terlihat dalam salinan sumber tidak dapat diperlakukan sebagai bukti atau sumber otoritas. Jika kode atau dokumen AI Studio bertentangan dengan instruksi pemilik, jangan diam-diam mengubah arah; catat konflik dan minta keputusan hanya bila konflik itu memengaruhi pekerjaan yang sedang dilakukan.

---

# 2. Ringkasan eksekutif

MitaStock adalah rancangan aplikasi untuk membantu toko mengelola inventaris dan kegiatan toko. Contoh bisnis awal yang disebut pemilik adalah **UD. MITA KEUNA**. Pemilik secara eksplisit menyebut nama MitaStock. Rincian seperti POS, pembelian, pemasok, ledger stok, dan laporan keuangan adalah pengembangan spesifikasi dalam blueprint ini; semuanya bukan keputusan rinci yang terlihat pada pesan pemilik.

Arah utama yang jelas dari pemilik: aplikasi Android dengan Flutter cross-platform, database lokal utama, Google Sheets opsional, analitik lokal, LLM lokal opsional, cloud AI opsional, serta satu toko dan satu perangkat dahulu. Pemilik memilih Google AI Studio untuk memulai. Kebutuhan awal yang terlihat juga mencakup ekspor PDF/Excel, berbagi ke WhatsApp, tema siang/malam otomatis, grafik penjualan, kategori yang dapat dikustomisasi, dan UI glassmorphism bernuansa iOS. Bahasa Indonesia dipakai sebagai default kerja; mata uang belum disebut pemilik.

**Keputusan platform:** Flutter cross-platform adalah keputusan eksplisit pemilik dan menjadi baseline implementasi. Kotlin/Jetpack Compose bukan pilihan yang disetujui pemilik dalam pesan yang terlihat dan tidak boleh menggantikan Flutter tanpa keputusan baru. Google AI Studio adalah tempat mulai yang dipilih; kemampuan aktualnya untuk menulis, menjalankan tes, membangun, dan mengekspor proyek tetap perlu diperiksa.

Prioritas produk adalah akurasi stok dan transaksi, penggunaan offline, pemulihan data, serta laporan yang dapat dipercaya. Fitur AI dan tampilan premium tidak boleh mengorbankan integritas data. Rancangan di bawah ini memisahkan fondasi MVP, fitur operasional lanjutan, dan integrasi opsional.

---

# 3. Konteks sesi dan traceability

## 3.1 Riwayat permintaan pemilik

### C-01 — Visi awal

Pemilik meminta aplikasi Android untuk warehouse/grocery/inventory/barang/toko, dengan kemampuan:

- Ekspor PDF dan Excel serta berbagi ke WhatsApp.
- Mode siang/malam otomatis.
- AI agent lokal, menyebut Cactus/Needle atau alternatif lebih kecil/baik sebagai kemungkinan.
- Grafik penjualan, kategori yang bisa diatur, dan UI glassmorphism bernuansa ekosistem iOS.
- Tautan Google Spreadsheet atau file Excel terstruktur seperti database.
- Contoh bisnis: UD. MITA KEUNA.
- Melengkapi spesifikasi hingga master prompt.

### C-02 — Keputusan arsitektur awal eksplisit

Pemilik meminta keputusan arsitektur awal sebagai berikut:

- Platform: Flutter cross-platform.
- Penyimpanan: database lokal utama, Google Sheets opsional.
- AI: analitik lokal, LLM lokal opsional, cloud AI opsional.
- Lingkup: satu toko dan satu perangkat dahulu.

Pemilik meminta keputusan teknis final, revisi master prompt, serta discovery dan implementasi bertahap. Pernyataan berikutnya bahwa pemilik akan memakai Google AI Studio adalah pilihan lingkungan mulai; tidak mengubah keputusan Flutter.

### C-03 — Lingkungan mulai

Pemilik menyatakan akan menggunakan Google AI Studio untuk memulai. Ini adalah pilihan lingkungan/titik masuk kerja. Percakapan tidak membuktikan bahwa seluruh kemampuan pengembangan, build, pengujian, ekspor source code, atau penerbitan tersedia di sana.

### C-04 — Deliverable dokumentasi

Pemilik meminta sesi, konteks, prompt, PRD, desain, dan dokumen terkait digabung menjadi satu Markdown final. Permintaan berikutnya menegaskan file blueprint yang dapat digunakan sebagai konteks keseluruhan sesi.

### C-05 — Arahan baru untuk agents

Pemilik meminta bagian Agents berisi prompt untuk AI agents agar alur proyek dikerjakan end-to-end. Prompt harus mencakup prompt induk dan prompt per peran serta membedakan kerja lokal yang aman dari keputusan/tindakan eksternal atau berisiko yang membutuhkan persetujuan. Prompt adalah rancangan; tidak berarti agent/provider sudah dipasang.

## 3.2 Batas atribusi pada jawaban asisten

Salinan tautan yang dapat dibaca menampilkan pesan pengguna bernomor 1, 3, 5, 7, 9, dan 11; slot jawaban asisten 2, 4, 6, 8, 10, dan 12 tidak memuat isi jawaban. Karena itu, blueprint tidak dapat mengutip atau memastikan usulan yang mungkin ada di jawaban tersebut. POS, pembelian, pemasok, pelanggan, gudang jamak, aturan costing, dan skema data di bawah ini diperlakukan sebagai usulan/default desain, bukan kebutuhan rinci yang dikonfirmasi pemilik. Nama MitaStock memang terlihat di pesan pemilik. Tidak ada angka operasional toko yang dapat diverifikasi; jangan gunakan angka contoh sebagai data UD. MITA KEUNA.

## 3.3 Log keputusan

| ID | Area | Status | Isi |
|---|---|---|---|
| D-01 | Produk | [KEBUTUHAN PEMILIK] | Aplikasi operasional inventaris/toko bernama kerja MitaStock. |
| D-02 | Contoh bisnis | [KEBUTUHAN PEMILIK] | UD. MITA KEUNA sebagai contoh bisnis awal; identitas toko belum diberikan lengkap. |
| D-03 | Target perangkat | [DIPUTUSKAN PEMILIK] | Android menjadi target awal. |
| D-04 | Platform/framework | [DIPUTUSKAN PEMILIK] | Flutter cross-platform adalah baseline. Kotlin/Compose tidak dipilih dalam pesan pemilik yang terlihat dan tidak boleh menggantikannya tanpa keputusan baru. |
| D-05 | Lingkungan mulai | [DIPUTUSKAN PEMILIK] | Google AI Studio dipilih sebagai titik mulai. Kemampuan build/release aktual belum diverifikasi. |
| D-06 | Sumber data | [DIPUTUSKAN PEMILIK] | Database lokal adalah sumber utama; Google Sheets opsional. Produk lokal-first/offline-first merupakan prinsip rancangan. |
| D-07 | AI | [DIPUTUSKAN PEMILIK] | Analitik lokal; LLM lokal opsional; cloud AI opsional. Tidak ada model/provider final. |
| D-08 | Cakupan awal | [DIPUTUSKAN PEMILIK] | Satu toko dan satu perangkat dahulu. |
| D-09 | Ekspor dan berbagi | [KEBUTUHAN PEMILIK] | PDF, Excel, dan berbagi ke WhatsApp diminta; detail format dan jalur berbagi harus diverifikasi saat implementasi. |
| D-10 | UI | [KEBUTUHAN PEMILIK] | Tema otomatis siang/malam, kategori kustom, grafik penjualan, dan arah glassmorphism iOS-inspired. |
| D-11 | Keuangan dan stok | [PROPOSAL] | Ledger stok, snapshot transaksi, audit trail, transaksi atomik, dan metode costing adalah rancangan untuk menjaga akurasi; pemilik belum mengonfirmasi rincian atau scope-nya. |
| D-12 | Mata uang | [TERBUKA] | Mata uang toko tidak disebutkan. IDR hanya boleh dipakai sebagai contoh/default sementara dan perlu dikonfirmasi sebelum perhitungan uang dirilis. |

## 3.4 Traceability kebutuhan ke bukti

| Kebutuhan | Sumber percakapan | Turunan dalam blueprint | Status |
|---|---|---|---|
| Android, inventaris/toko | C-01 | Visi dan scope produk | Dinyatakan pemilik |
| PDF/Excel/WhatsApp | C-01 | Fitur ekspor dan Sharesheet | Kebutuhan; perilaku aktual perlu diuji |
| Otomatis terang/gelap | C-01 | Tema mengikuti sistem, opsi override sebagai default desain | Kebutuhan; override usulan |
| AI lokal dan model kecil | C-01 | Tahapan analitik → LLM lokal benchmark → cloud opsional | Nama runtime belum diverifikasi |
| Grafik, penjualan, kategori kustom | C-01 | Dashboard, modul penjualan, pengaturan kategori | Kebutuhan; urutan MVP bertahap |
| Glassmorphism iOS-inspired | C-01 | Arah UI selektif, tetap aksesibel | Preferensi visual |
| Flutter cross-platform | C-02 | Baseline platform untuk proyek | Diputuskan pemilik; tidak ada perubahan keputusan yang terlihat |
| Database lokal utama | C-02 | Sumber kebenaran lokal | Eksplisit |
| Google Sheets opsional | C-02 | Integrasi ekspor/sinkronisasi opsional | Eksplisit |
| AI lokal + LLM opsional + cloud opsional | C-02 | Arsitektur AI bertingkat | Eksplisit |
| Satu toko dan perangkat | C-02 | Batas MVP | Eksplisit |
| Google AI Studio | C-03 | Lingkungan awal | Eksplisit; pipeline tidak diverifikasi |
| Prompt agents end-to-end | C-05 | Bagian Agents.md di bawah | Eksplisit; prompt rancangan |

---

# 4. Visi produk, pengguna, dan batas MVP

## 4.1 Visi

MitaStock membantu usaha retail mengelola barang dan operasi harian dari satu tempat: mengetahui produk yang tersedia, merekam pergerakan stok, mencatat penjualan dan pembelian, melihat ringkasan yang dihitung dari data nyata, serta menyimpan dan mengekspor data dengan aman.

## 4.2 Masalah yang dituju

**Rasional desain yang diusulkan blueprint:** saldo stok tanpa riwayat sulit diaudit; perubahan harga dapat mengubah makna transaksi lama; laporan dapat mencampur omzet dengan laba; data lokal dapat hilang tanpa backup; spreadsheet dua arah dapat menimbulkan konflik; dan AI dapat memberikan jawaban yang terdengar benar tanpa didukung data.

Ini adalah alasan desain, bukan klaim terukur tentang UD. MITA KEUNA. Kondisi usaha dan alur kerja nyatanya belum diberikan.

## 4.3 Pengguna awal

- Pemilik/pengelola toko.
- Petugas stok atau gudang.
- Kasir jika modul penjualan diaktifkan.

[DEFAULT KERJA] Awali dengan satu profil operator pada satu perangkat. Jangan menambahkan sistem role kompleks sebelum kebutuhan nyata ditemukan. Peran bisnis di bagian Agents adalah perspektif kerja untuk perencanaan dan implementasi, bukan bukti bahwa usaha sudah memiliki staf dengan jabatan tersebut.

## 4.4 Tujuan produk

1. Menyimpan katalog produk dan kategori secara persisten.
2. Merekam stok melalui transaksi yang dapat ditelusuri.
3. Menjaga saldo stok dan angka keuangan konsisten.
4. Menyediakan dashboard/laporan dari data aktual, bukan angka demo.
5. Tetap menjalankan fungsi inti tanpa internet dan tanpa AI.
6. Memberi cara ekspor, backup, dan restore yang dapat diuji.
7. Membuat AI membantu memahami data, bukan mengambil alih otoritas perubahan stok atau uang.

## 4.5 Non-goals MVP

Belum termasuk: SaaS multi-tenant, multi-cabang, kolaborasi real-time multi-perangkat, ERP lengkap, akuntansi perusahaan penuh, payroll, CRM lengkap, e-commerce, integrasi semua marketplace, server cloud yang wajib hidup, AI wajib, atau eksekusi SQL bebas oleh LLM.

Pemilik menetapkan cakupan satu toko dan satu perangkat dahulu. Multi-gudang/lokasi tidak diminta secara eksplisit dan diperlakukan sebagai proposal masa depan; jangan menambahkan model multi-lokasi pada MVP tanpa persetujuan.

---

# 5. PRD: kebutuhan produk

## 5.1 Prioritas

- **P0 — Fondasi:** aplikasi dapat dibuka; navigasi inti; produk dan kategori; validasi; penyimpanan lokal; data tetap ada setelah aplikasi ditutup; dashboard hanya menggunakan data aktual; keadaan loading/kosong/error; struktur dokumentasi dan tes dasar.
- **P1 — Operasional inti berikutnya:** ledger mutasi stok; penyesuaian dan opname; penjualan; pembelian dan pemasok; retur; laporan operasional; ekspor dan backup/restore.
- **P2 — Integrasi dan analitik lanjutan:** Google Sheets opsional, impor terkontrol, analitik lokal, grafik periodik, ringkasan usaha.
- **P3 — Kemampuan lanjutan:** LLM lokal setelah benchmark, AI cloud opsional, multi-perangkat/multi-lokasi jika kelak disetujui.

Prioritas di atas adalah **proposal roadmap**, bukan keputusan bahwa seluruh fitur masuk MVP atau sudah diimplementasikan. Kebutuhan yang eksplisit meliputi kategori kustom, grafik penjualan, ekspor PDF/Excel, berbagi WhatsApp, tema otomatis, pendekatan AI bertingkat, dan prinsip penyimpanan/cakupan yang tercantum di log keputusan. POS, pembelian, retur, pemasok, serta laporan finansial terperinci tetap proposal sampai disetujui.

## 5.2 Kebutuhan fungsional

| ID | Kebutuhan | Prioritas awal | Status bukti |
|---|---|---|---|
| FR-001 | Kerangka aplikasi Android dengan baseline Flutter cross-platform | P0 | Android dan Flutter diputuskan; rincian navigasi adalah proposal |
| FR-002 | Membuat, melihat, mengedit, mencari, dan mengarsipkan produk | P0 | Proposal operasional untuk mewujudkan aplikasi inventaris |
| FR-003 | Mengelola kategori kustom tanpa mengubah source code | P0 | Kebutuhan pemilik |
| FR-004 | Menyimpan data persisten di database lokal sebagai sumber utama | P0 | Diputuskan pemilik; mesin database belum dipilih |
| FR-005 | Validasi nama, identitas produk, harga, satuan, dan ambang stok | P0 | Proposal; field wajib dan aturan SKU/barcode masih terbuka |
| FR-006 | Menampilkan ringkasan/grafik dari data lokal aktual, bukan angka contoh | P0 slice: ringkasan katalog/empty state; P1: grafik penjualan berbasis transaksi | Grafik penjualan diminta; bentuk dashboard dan metrik adalah proposal |
| FR-007 | Menyajikan loading, kosong, error, dan sukses; status stok hanya setelah sumber kuantitas/ambangnya ditetapkan | P0 | State UI adalah proposal; status stok bergantung pada aturan/field yang masih terbuka |
| FR-008 | Tema siang/malam otomatis | P0 | Kebutuhan pemilik; mengikuti tema sistem adalah default kerja |
| FR-009 | Mencatat stok awal, masuk, keluar, penyesuaian, dan riwayat | P1 | Proposal; alur dan kebijakan stok perlu disetujui |
| FR-010 | Stock opname dan rekonsiliasi | P1 | Proposal |
| FR-011 | POS, pembayaran, riwayat, retur, dan void terkontrol | P1 | Proposal; bukan scope MVP terkonfirmasi |
| FR-012 | Pembelian, pemasok, dan penerimaan barang | P1 | Proposal |
| FR-013 | Laporan omzet, HPP, laba kotor, stok, dan aktivitas | P1 | Grafik penjualan diminta; definisi metrik dan laporan finansial belum diputuskan |
| FR-014 | Ekspor PDF/Excel dan berbagi melalui WhatsApp; CSV/Sharesheet sebagai rancangan teknis | P1 | PDF, Excel, dan WhatsApp diminta; format/flow detail perlu diverifikasi |
| FR-015 | Backup dan restore tervalidasi | P1 | Proposal penting untuk ketahanan data; perilakunya belum diputuskan |
| FR-016 | Google Sheets opsional | P2 | Opsional diputuskan; ekspor, impor, dan sinkronisasi belum dipilih |
| FR-017 | Analitik deterministik seperti stok rendah, barang terlaris, dan restock | P2 | Analitik lokal diminta; indikator spesifik adalah proposal |
| FR-018 | Antarmuka bahasa alami/LLM lokal setelah tolok ukur perangkat | P3 | LLM lokal opsional diputuskan; pilihan model/runtime belum ada |
| FR-019 | AI cloud opsional | P3 | Opsi cloud diputuskan; penggunaan data, provider, biaya, dan persetujuan runtime masih terbuka |

## 5.3 Kebutuhan nonfungsional

Butir berikut adalah kualitas yang direkomendasikan untuk blueprint dan perlu diuji pada implementasi; bukan klaim bahwa semuanya telah dikonfirmasi pemilik secara terpisah.

- **Keandalan:** operasi multi-tabel yang berkaitan harus atomik; kegagalan tidak meninggalkan stok parsial.
- **Offline-first:** pencatatan inti tidak bergantung pada internet, Google Sheets, atau provider AI.
- **Performa:** daftar produk dan pencarian tetap responsif pada skala inventaris toko yang wajar; operasi berat tidak mengunci UI.
- **Keamanan:** jangan menanam API key rahasia di APK/source yang dibagikan; jangan kirim seluruh database ke cloud AI secara otomatis.
- **Pemeliharaan:** UI, aturan bisnis, persistence, dan integrasi dipisahkan secukupnya; hindari monolit dan abstraksi tanpa manfaat.
- **Aksesibilitas:** kontras, skala teks, label aksesibel, touch target, dan status yang tidak bergantung pada warna saja.
- **Portabilitas:** ekspor terstruktur; backup memiliki versi dan cara restore yang diuji.
- **Kejujuran:** fitur yang hanya berupa desain, mock, atau rencana tidak dilaporkan sebagai selesai.

---

# 6. Spesifikasi fungsional dan aturan bisnis

## 6.1 Produk dan katalog

Data produk yang direncanakan:

Semua field berikut adalah proposal model data; field wajib, identitas produk, harga, kuantitas, dan status yang masuk MVP perlu dibatasi sebelum implementasi.

- ID stabil, nama wajib, SKU, barcode opsional, deskripsi/foto opsional.
- Merek bila digunakan, kategori, satuan, status aktif/arsip.
- Harga modal, harga jual, harga grosir/harga khusus bila benar-benar dibutuhkan.
- Ambang stok minimum.
- Batch/lot dan tanggal kedaluwarsa hanya untuk barang yang memerlukannya.
- Supplier, faktur, dan harga modal historis bila modul pembelian tersedia.
- Created/updated timestamps.

Validasi SKU/barcode unik sesuai kebijakan yang dipilih. Mengubah harga saat ini tidak boleh mengubah nilai item transaksi historis.

## 6.2 Kategori dan satuan

Kategori yang dapat dikustomisasi adalah kebutuhan pemilik. Subkategori, pengurutan, pengarsipan, warna, dan ikon merupakan pilihan desain tambahan yang belum diputuskan.

Satuan awal dapat mencakup pcs/unit, pack, dus/karton, kg/gram, liter, dan satuan khusus. Konversi (misalnya satu dus menjadi beberapa pcs) membutuhkan aturan yang eksplisit dan tervalidasi. **Presisi kuantitas belum diputuskan:** konfirmasi apakah berat/volume pecahan dibutuhkan sebelum menetapkan tipe angka dan aturan pembulatan.

## 6.3 Mutasi stok

**Proposal aturan domain:** semua perubahan stok sebaiknya tercermin dalam peristiwa mutasi dengan jenis, kuantitas, waktu, alasan, dan referensi sumber. Jenis yang mungkin diperlukan: saldo awal, penerimaan pembelian, penjualan, retur pelanggan/pemasok, penyesuaian, opname, dan pembalikan. Jenis yang benar-benar masuk MVP harus mengikuti scope yang disetujui.

Invariant dasar:

```text
Saldo saat ini = saldo awal + jumlah seluruh mutasi yang sudah diposting
```

Saldo turunan boleh disimpan sebagai cache untuk performa, tetapi harus bisa direkonsiliasi terhadap ledger. Mutasi transaksi yang sudah diposting tidak dihapus atau diedit tanpa jejak; koreksi dilakukan melalui pembalikan atau peristiwa koreksi yang dapat ditelusuri.

## 6.4 Penjualan dan kasir

**Proposal fitur setelah fondasi inventaris, belum disetujui sebagai MVP:** keranjang banyak barang; diskon item/transaksi; tunai, transfer, QRIS, pembayaran campuran/parsial; piutang dan pelunasan; nomor struk; riwayat; retur/refund; void; kas dan tutup kas; cetak struk. Keputusan metode pembayaran, otorisasi, retur, dan dukungan printer masih terbuka.

Setiap transaksi penjualan yang diposting harus menyimpan snapshot nama/SKU/harga/biaya saat transaksi. Penyimpanan transaksi, item, pembayaran, mutasi stok, dan saldo cache jika ada harus terjadi atomik. Pengiriman ulang tidak boleh menggandakan pemotongan stok.

## 6.5 Pembelian, pemasok, pelanggan, dan lokasi

**Proposal modul lanjutan:** pembelian dapat mencakup pemasok, referensi faktur, penerimaan, detail item, retur pemasok, utang, dan riwayat harga. Data pelanggan, riwayat belanja, limit kredit, dan piutang memerlukan persetujuan scope tersendiri; tidak dianggap bagian P0.

Satu toko/satu perangkat adalah scope awal. Transfer antar-gudang dan banyak lokasi ditunda sampai ada kebutuhan yang terkonfirmasi.

## 6.6 Laporan dan definisi finansial

**Proposal laporan:** grafik penjualan diminta pemilik, sementara pilihan periode, omzet bersih, diskon/retur, HPP, laba/margin, produk terlaris, valuasi stok, utang/piutang, arus kas, kategori, dan metode pembayaran belum ditetapkan. Setiap metrik hanya boleh ditampilkan bila definisi dan data sumbernya tersedia.

**Jangan menyebut omzet sebagai laba.** Laba kotor memerlukan HPP dengan metode costing yang diputuskan dan diuji. Laba bersih tidak boleh ditampilkan sebagai hasil definitif jika biaya operasional/pajak yang relevan belum tercatat. Metode FIFO versus weighted average masih terbuka.

## 6.7 Impor/ekspor dan berbagi

- Impor Excel/CSV: preview, pemetaan kolom, validasi, deteksi duplikasi, laporan kesalahan, lalu konfirmasi sebelum menyimpan.
- PDF: nama toko/logo bila dikonfigurasi, periode, tabel, total, tanggal cetak, dan nomor halaman bila relevan.
- XLSX/CSV: header terstruktur, format tanggal dan mata uang konsisten, sheet terpisah bila perlu.
- WhatsApp: gunakan Android Sharesheet agar pemilik memilih aplikasi, kontak, dan mengonfirmasi pengiriman. Jangan mengklaim pesan/lampiran dapat dikirim otomatis tanpa interaksi.
- Hindari ekspor data pribadi yang tidak relevan. Validasi file hasil dan uji dapat dibuka.

Rancangan struktur workbook:

| Sheet | Isi yang diusulkan |
|---|---|
| `Products` | ID, SKU, barcode, nama, kategori, satuan, harga, status |
| `Categories` | Kategori/subkategori |
| `StockBalances` | Saldo per produk/lokasi jika lokasi digunakan |
| `StockMovements` | Semua mutasi |
| `Sales` / `SaleItems` | Header dan item penjualan |
| `Purchases` / `PurchaseItems` | Header dan item pembelian |
| `Suppliers` / `Customers` | Kontak usaha |
| `Payments` | Pembayaran, pelunasan, metode |
| `Expenses` | Pengeluaran usaha bila dicatat |
| `AuditLog` | Perubahan penting |

ID harus stabil dan relasi tervalidasi. Jangan menyimpan password atau token dalam workbook.

---

# 7. Spesifikasi UI/UX dan design system

## 7.1 Arah visual

Modern, rapi, mudah dibaca, dan cocok untuk pekerjaan toko sehari-hari. Glassmorphism/iOS-inspired adalah preferensi visual pemilik; gunakan secara selektif agar kontras, performa, dan aksesibilitas tetap baik. Flutter adalah baseline platform. Komponen dan design system konkret dipilih saat implementasi, setelah memeriksa kompatibilitas Flutter dan kebutuhan Android; nilai token belum dikunci.

## 7.2 Tema

[Kebutuhan pemilik] Tema siang/malam otomatis. [DEFAULT KERJA] Ikuti pengaturan sistem perangkat, dengan opsi override Light/Dark/System pada Settings bila implementasi mengizinkan. Uji kontras di kedua tema.

## 7.3 Navigasi dan layar

Layar yang direncanakan:

1. **Dashboard:** identitas toko, jumlah produk, stok rendah/habis jika data kuantitas dan ambang tersedia, aktivitas terbaru, ringkasan penjualan hanya jika ada data transaksi, grafik periode.
2. **Daftar produk:** pencarian dan filter kategori; filter/status stok serta tampilan SKU/barcode/harga hanya jika field dan aturan terkait dipilih.
3. **Form produk:** field wajib ditetapkan sebelum implementasi; nama, kategori, SKU/barcode, satuan, harga, stok minimum, dan status adalah kandidat field, bukan keseluruhan field yang sudah disetujui.
4. **Detail produk:** identitas, biaya/harga, saldo, ambang minimum, riwayat mutasi bila tersedia, edit/arsip.
5. **Stok:** pencatatan barang masuk/keluar/penyesuaian, alasan, jumlah, referensi, histori dan filter.
6. **Transaksi/POS:** ditampilkan setelah benar-benar diimplementasikan.
7. **Laporan:** ditampilkan setelah data dan hitungan tersedia.
8. **Pengaturan:** profil toko, tema, format mata uang/tanggal, kategori/satuan, backup, ekspor, integrasi, dan informasi aplikasi.

Jangan menampilkan tombol placeholder seolah-olah berfungsi. Dashboard tidak boleh menampilkan angka statis sebagai data toko.

## 7.4 Design tokens dan aksesibilitas

Pusatkan warna primer, latar/permukaan, teks, warna semantik, jarak, radius, elevasi/shadow, tipografi, ikon, dan ukuran target sentuh. Nilai numerik token belum diputuskan; tentukan pada implementasi dan uji pada perangkat.

Status: normal, peringatan (stok di bawah minimum), kritis (habis/perlu tindakan), error, sukses. Status tidak boleh diwakili warna saja. Dukung skala teks, label aksesibel, kontras, keyboard Android, fokus, dan ukuran layar ponsel umum.

---

# 8. Arsitektur dan keputusan teknologi

## 8.1 Keputusan platform dan batas verifikasi

| Opsi | Bukti/status | Dampak |
|---|---|---|
| Flutter cross-platform | [DIPUTUSKAN PEMILIK] dalam C-02; baseline proyek | Gunakan Flutter untuk scaffold dan implementasi kecuali pemilik mengubah keputusan. Target eksplisit pertama adalah Android; dukungan platform lain perlu diuji sebelum dijanjikan. |
| Kotlin + Jetpack Compose | Tidak dipilih dalam pesan pemilik yang terlihat | Bukan stack proyek. Jangan beralih tanpa keputusan baru pemilik. |
| Google AI Studio | [DIPUTUSKAN PEMILIK] sebagai titik mulai | Periksa kemampuan project/file, Flutter toolchain, build, test, dan export yang benar-benar tersedia. Pilihan alat ini tidak mengubah stack atau memberi izin cloud untuk data usaha. |

Tidak ada lagi gerbang untuk memilih antara Flutter dan Kotlin: Flutter adalah keputusan kanonis. Gerbang kerja yang tersisa adalah kompatibilitas toolchain Flutter di lingkungan AI Studio. Bila tidak tersedia, agents harus melaporkan blocker dan meminta izin untuk tool/lingkungan lain; jangan diam-diam mengganti framework.

## 8.2 Prinsip arsitektur yang tetap berlaku apa pun stack-nya

- Offline-first untuk operasi inti.
- Database lokal transaksional sebagai sumber kebenaran.
- Google Sheets, Excel, cloud AI, dan provider lain sebagai adapter opsional.
- Pemisahan UI, aturan domain, penyimpanan, serta integrasi sesuai kebutuhan.
- Transaksi stok/keuangan dilakukan oleh kode deterministik yang dapat diuji.
- Identitas stabil, audit trail, migrasi skema, backup/restore.
- Perubahan historis tidak mengubah makna transaksi yang sudah diposting.
- Tidak membuat backend/multi-device tanpa kebutuhan dan keputusan baru.

## 8.3 Arsitektur logis

```text
Presentation / UI
  └── layar, komponen, state, navigasi
Application / Domain
  └── use case, validasi, aturan bisnis, model domain
Data
  └── repository, database lokal, query/DAO, mapper, migrasi
Adapters / Integrations
  └── impor-ekspor, Android sharing, Google Sheets, AI provider

Alur baca: database → repository → state/view model → UI
Alur tulis: tindakan pengguna → validasi/use case → repository → transaksi DB
```

UI tidak melakukan mutasi database tanpa aturan bisnis. Abstraksi tambahan dibuat hanya bila ada kebutuhan nyata.

## 8.4 Teknologi yang diusulkan, belum semuanya disetujui

Karena Flutter sudah diputuskan, pilih database lokal yang kompatibel dengan Flutter setelah memeriksa dokumentasi resmi, dukungan transaksi/migrasi, offline, lisensi, dan kebutuhan query. Engine/schema database belum dipilih. Room/SQLite dalam draf terdahulu bukan keputusan; SQLite atau teknologi lain hanya kandidat yang harus dievaluasi. Jangan mengarang nomor versi package/dependency; pilih versi stabil yang kompatibel saat implementasi dan catat buktinya.

Kamera/barcode, PDF, XLSX, grafik, WorkManager, autentikasi Google, serta library LLM harus dipilih hanya setelah kebutuhan, lisensi, kompatibilitas perangkat, privasi, dan pemeliharaan diperiksa.

## 8.5 Struktur proyek logis

Struktur dapat mengikuti fitur: `app/core`, `data/local`, `data/repository`, `domain/model`, `domain/usecase`, `feature/dashboard`, `feature/products`, `feature/categories`, `feature/stock`, `feature/sales`, `feature/purchasing`, `feature/reports`, `feature/settings`, dan `integration/export`, `integration/google`, `integration/ai`. Penamaan folder aktual mengikuti stack yang dikonfirmasi; ini bukan kewajiban untuk menghasilkan semua modul sejak fase pertama.

## 8.6 Aturan database

Gunakan ID stabil, relasi/foreign key seperlunya, batas unik, indeks sesuai query nyata, transaksi atomik, versi skema, dan migrasi yang diuji. Hindari migrasi destruktif. Jangan menyelesaikan error migrasi dengan menghapus database atau data pengguna diam-diam.

---

# 9. Model data dan integritas

Model ini adalah model logis proposal, bukan skema final. Platform Flutter sudah diputuskan; entity, tipe, presisi, relasi, dan migrasi ditetapkan setelah kebutuhan operasional serta aturan domain yang terbuka diputuskan.

| Entitas | Isi penting yang diusulkan | Catatan |
|---|---|---|
| `Product` | id, SKU, barcode opsional, nama, kategori, satuan, biaya modal, harga jual, minimum stock, status, timestamps | Snapshot transaksi mencegah perubahan harga produk mengubah histori. |
| `Category` | id, nama, deskripsi opsional, status, timestamps | Dapat dikonfigurasi pemilik. |
| `Unit` | id, nama, simbol, presisi kuantitas, status | Kebutuhan pecahan masih terbuka. |
| `StockMovement` | id, productId, jenis, jumlah, sumber, sourceId, alasan, waktu | Ledger menjadi dasar penjelasan saldo. |
| `StockBalance` | product/location ID, quantity, updatedAt | Opsional sebagai cache; rekonsiliasi terhadap ledger wajib. |
| `Sale` | id, nomor struk, status, subtotal, diskon, total, dibayar, status pembayaran, timestamps | Nomor dan status harus unik/terdefinisi. |
| `SaleItem` | saleId, productId, nama/SKU snapshot, kuantitas, harga snapshot, diskon, total, cost snapshot | Menjaga makna histori. |
| `Purchase` / `PurchaseItem` | supplier, referensi, status, tanggal; produk dan biaya snapshot | Penerimaan parsial/retur memerlukan aturan tambahan. |
| `Supplier` | id, nama, telepon/alamat/catatan opsional, status | Hanya data yang benar-benar diperlukan. |
| `Customer` | id, nama/kontak, catatan/limit bila diperlukan | Perlu saat fitur pelanggan/piutang diaktifkan. |
| `Payment` | referensi transaksi, jumlah, metode, waktu, status | Detail pembayaran belum menjadi bagian P0. |
| `Expense` | jenis, jumlah, catatan, tanggal | Diperlukan sebelum mengklaim laba bersih. |
| `AuditEvent` | entitas, aksi, alasan, waktu, metadata minimal | Jangan simpan rahasia/data sensitif yang tidak perlu. |
| `AppSettings` | key/value non-rahasia, updatedAt | Kredensial tidak disimpan sebagai setting biasa. |

## 9.1 Uang dan kuantitas

Jangan gunakan binary floating point sebagai sumber kebenaran keuangan. Setelah mata uang dan kebijakan pecahan diputuskan, gunakan integer dalam unit terkecil mata uang atau representasi desimal eksak sesuai kebutuhan. Aturan pembulatan harus eksplisit dan diuji. Mata uang serta presisi stok untuk barang timbang/cair belum diputuskan.

## 9.2 Integritas transaksi

- Transaksi penjualan: validasi → cek stok → simpan header → item → payment bila ada → mutasi stok → update saldo cache → commit.
- Jika salah satu tahap wajib gagal, rollback seluruh transaksi.
- Gunakan ID/idempotency key agar submit ulang tidak menggandakan transaksi/potongan stok.
- **[DEFAULT KERJA/PROPOSAL, belum disetujui]** Penjualan yang membuat stok negatif ditolak. Jangan mengunci perilaku ini dalam implementasi sebelum kebijakan pemilik ditetapkan.
- Retur, void, dan pembatalan merujuk transaksi asli serta menyimpan alasan; jangan menghapus transaksi terposting.
- Pilih metode HPP (misalnya FIFO atau weighted average) sebelum melaporkan laba kotor sebagai angka final; uji terhadap pembelian, retur, diskon, dan perubahan biaya.

---

# 10. AI, Google Sheets, impor/ekspor, dan privasi

## 10.1 Arsitektur AI bertahap

1. **Tahap 0 — Analitik deterministik:** query stok rendah, ringkasan penjualan, barang terlaris, valuasi stok, kandidat restock. Wajib dapat bekerja tanpa LLM.
2. **Tahap 1 — Bahasa alami terkontrol:** ubah pertanyaan menjadi intent terstruktur, jalankan query yang sudah diizinkan, validasi hasil, lalu tampilkan jawaban berdasar data.
3. **Tahap 2 — LLM lokal opsional:** benchmark di perangkat Android target berdasarkan kompatibilitas, ukuran model, RAM, latensi, baterai, bahasa Indonesia, lisensi, dan kepatuhan output. Cactus/Needle adalah nama yang disebut sebagai kandidat untuk dievaluasi, bukan pilihan final/terverifikasi.
4. **Tahap 3 — Cloud AI opsional:** rekomendasi guardrail blueprint adalah opt-in setelah pemilik memahami data yang dikirim; Google AI Studio tidak memberi izin runtime/cloud atau transfer data usaha. Analitik dan transaksi dasar harus tetap berjalan saat provider tidak tersedia.

AI tidak boleh mengeksekusi SQL bebas. Gunakan tool allowlist bertipe seperti `get_low_stock_products`, `get_sales_summary(period)`, `get_top_selling_products(period, limit)`, `get_inventory_valuation(asOfDate)`, dan `get_restock_candidates(period)`. Batas rentang tanggal/jumlah hasil harus divalidasi.

Untuk perubahan data: AI mengusulkan → aplikasi memvalidasi → pemilik melihat perubahan → pemilik mengonfirmasi → aturan bisnis menjalankan → aplikasi mencatat hasil. AI tidak boleh diam-diam mengubah stok/harga, menghapus barang, membatalkan transaksi, atau mengimpor data.

## 10.2 Privasi dan keamanan

Butir berikut adalah rekomendasi guardrail keamanan/privacy, bukan bukti bahwa kebijakan layanan atau persetujuan pemilik sudah ada:

- Simpan data inti secara lokal; batasi pengiriman ke pihak luar.
- Jangan masukkan API key/secret ke APK atau repo.
- Jangan mengirim seluruh database secara otomatis ke AI cloud.
- Jelaskan data yang keluar dari perangkat dan sediakan cara menonaktifkan integrasi.
- Gunakan autentikasi resmi untuk API Google; jangan menanam private key service account ke aplikasi.
- Impor diperlakukan sebagai input tak tepercaya.
- Backup/restore memerlukan pilihan yang jelas, pemeriksaan versi/integritas, preview, dan konfirmasi sebelum mengganti data.
- Log teknis tidak berisi secret atau data bisnis sensitif yang tidak diperlukan.

## 10.3 Google Sheets

Google Sheets adalah opsi ekspor/pertukaran data, bukan database transaksi utama. Urutan yang diusulkan: stabilkan ekspor terlebih dahulu; baru pertimbangkan impor; jangan aktifkan sinkronisasi dua arah sebelum autentikasi, arah/sumber otoritatif, konflik, retry, duplikasi, penghapusan manual, pencabutan izin, dan status sinkronisasi ditentukan. Semua data lokal tetap otoritatif dalam scope awal. Pemindahan data bisnis memerlukan persetujuan pemilik.

## 10.4 Ekspor dan backup

Format yang direncanakan: CSV, XLSX, PDF, serta format backup terstruktur/versioned. Backup belum dianggap berhasil sampai restore diuji. Restore memeriksa versi/skema dan integritas, memberi ringkasan, menjelaskan apakah penggabungan/penggantian, meminta konfirmasi, lalu memvalidasi hasil.

WhatsApp berbagi melalui mekanisme share Android; aplikasi tidak mengasumsikan WhatsApp terinstal atau mengirim pesan tanpa pilihan pengguna.

---

# 11. README operasional

## Tentang proyek

MitaStock adalah aplikasi inventaris toko, kasir POS, QRIS dinamis, pembukuan, dan **AI Agent Otonom** yang offline-first untuk operasional harian (berangkat dari contoh usaha `UD. MITA KEUNA`).

## Status saat ini (Terverifikasi v2.4.0)

Aplikasi telah terimplementasi penuh sebagai aplikasi Full-Stack React 19 + TypeScript + Express + PWA + Suite Keuangan Terpadu (*Cashflow Sankey*, *Neraca Aset & Kewajiban*, *Anggaran Bulanan*, *Aturan Otomatis*, *Impor CSV*, & *Ekspor Excel 21-Sheet*) + Android Native Shell (`com.mitakeuna.mitastock` siap kompilasi APK/AAB dengan `signingConfigs.release` & CI workflow) + konfigurasi rilis Windows, macOS, dan iOS. Lihat `README.md`, `CHANGELOG.md`, dan `ANDROID_BUILD.md` untuk panduan instalasi, perintah build aktual, serta daftar endpoint server.

## Setup/build ringkas (Terverifikasi)

- Jalankan lokal (Web + Server Proxy): `npm install && npm run dev`
- Pemeriksaan kualitas & build produksi PWA: `npm run release:check`
- Kesiapan rilis Android & sinkronisasi aset: `npm run android:prepare`, `npm run android:sync`, `npm run android:apk`, `npm run android:aab`

## Penggunaan data demo

Data awal hanya berfungsi sebagai contoh pengisian saat penyimpanan kosong dan dapat langsung diganti, direset, atau dipulihkan melalui Pengaturan.

---

# 12. Agents.md: tata kerja dan prompt

> **Status:** Prompt di bawah adalah rancangan instruksi kerja. Ini tidak menyatakan bahwa provider, agent framework, integrasi, atau tim manusia tertentu sudah terpasang. Pemilik adalah otoritas keputusan akhir.

## 12.1 Model kerja dan dua grup lane

**Grup 1 — Riset, traceability, dan risiko**

- **Librarian/Research:** menelusuri sumber kebenaran, menghubungkan kebutuhan ke bukti, menjaga satu versi konteks.
- **Advisor — fakta/privacy/licensing:** menandai klaim yang belum diverifikasi, risiko privasi, lisensi, izin, dan transfer data.

**Grup 2 — Produk dan delivery**

- **CEO/Owner + Admin/Product Steward:** menjaga sasaran, scope, keputusan, struktur dokumen, kriteria, dan status. Pemilik manusia tetap menyetujui pilihan penting.
- **Fullstack Developer:** merancang arsitektur, model data, integrasi, dan implementasi.
- **Engineer/QA:** membangun irisan, membuat serta menjalankan tes, memeriksa build dan melaporkan hasil.
- **CFO/Business Operations:** memeriksa definisi metrik, biaya, provider, distribusi, dan asumsi finansial.

Lane dibuat terpisah agar bukti dan risiko tidak bercampur dengan implementasi. Temuan digabung dalam satu blueprint dan satu backlog. Peran-peran ini adalah topi/tanggung jawab kerja; jangan mengarang bahwa semuanya adalah orang terpisah atau mengatasnamakan pemilik.

## 12.2 Batas otonomi

### Kontrak wajib untuk setiap tugas agent

Sebelum mengerjakan tugas, orchestrator membuat kontrak singkat yang dapat ditempel pada issue/log:

```text
task_id:
scope dan owner keputusan:
baseline: Flutter / versi blueprint / versi skema bila ada
input dan sumber kebenaran:
output yang diharapkan:
file/artefak yang boleh diubah (single-writer per file):
tools/aksi yang diizinkan dan side effect:
urutan dependensi dan peran agent:
acceptance criteria + bukti yang wajib diserahkan:
stop conditions / keputusan pemilik yang diperlukan:
biaya, kuota, lisensi, dan data eksternal yang terlibat:
traceability: requirement/decision ID → perubahan → tes/bukti:
```

Orchestrator menugaskan subagent hanya untuk unit kerja independen, menunjuk satu penulis untuk tiap file, menggabungkan hasil sesuai dependensi, lalu menjalankan review integrasi. Agents menyelesaikan semua langkah lokal yang aman sampai hasil konkret; mereka berhenti hanya pada gerbang persetujuan atau blocker yang didefinisikan, bukan setelah sekadar membuat rencana. Tidak ada pekerjaan paralel yang mengedit file sama tanpa pembagian ownership eksplisit.

### Boleh dikerjakan mandiri dalam lingkup proyek

- Membaca repo/dokumen yang memang tersedia dan melaporkan apa yang ditemukan.
- Menyusun rencana, spesifikasi, skema, desain, dan tes.
- Mengedit source/docs lokal sesuai tugas, tanpa menghapus kerja pengguna.
- Menjalankan build, lint, dan tes lokal yang tidak menimbulkan biaya eksternal.
- Membuat data uji/dummy yang diberi label dan tidak memakai data pelanggan nyata.
- Memperbaiki kegagalan yang ditemukan; mencatat hasil tes sebenarnya.
- Menggunakan sumber resmi untuk memeriksa dokumentasi teknis, versi, API, dan lisensi.

### Wajib meminta keputusan/persetujuan pemilik

- Mengubah baseline Flutter ke framework lain, mengubah scope, atau memilih perilaku bisnis yang berdampak material.
- Mengaktifkan provider berbayar, membeli/berlangganan, membuat akun berbayar, atau menjanjikan biaya/ROI.
- Mengirim data bisnis/pribadi ke cloud AI, Google Sheets, layanan pihak ketiga, atau ruang publik.
- OAuth/izin yang memberi akses data; menggunakan kredensial atau menghubungkan akun atas nama pemilik.
- Menghapus/menimpa data, menjalankan migrasi destruktif, mengganti database, atau melakukan pemulihan yang mengganti data aktif.
- Mengirim pesan, mempublikasikan aplikasi, menerbitkan ke store, deploy halaman publik, mengubah konfigurasi akun, atau membuat perubahan eksternal yang sulit dibatalkan.
- Menambahkan dependensi/lisensi yang membawa konsekuensi distribusi material atau mengubah skema lisensi aplikasi.

Bila keputusan dibutuhkan, agents tetap boleh menyelesaikan pekerjaan yang tidak bergantung pada keputusan itu, menyajikan opsi dan dampak, lalu berhenti pada gerbang yang tepat. Jangan menunggu tanpa batas dan jangan mengarang persetujuan.

## 12.3 Prompt induk — orchestrator MitaStock

```text
Anda adalah AI project orchestrator untuk MitaStock. Baca dokumen MitaStock_Blueprint.md dari awal sampai akhir sebelum bekerja. Jadikan instruksi pemilik yang berlabel DIPUTUSKAN PEMILIK sebagai otoritas; usulan dan default harus tetap diberi label.

TUJUAN
Bawa pekerjaan yang diminta dari discovery sampai hasil konkret: inspeksi konteks/proyek, rencana terukur, implementasi atau dokumen, tes/build yang relevan, koreksi, dokumentasi, dan laporan akhir. Jangan berhenti di rencana bila pemilik meminta implementasi. Kerjakan satu vertical slice dalam satu waktu.

SUMBER KEBENARAN
- Jangan mengubah makna kebutuhan pemilik.
- Flutter cross-platform adalah baseline yang diputuskan pemilik. Jangan beralih ke Kotlin/Compose tanpa keputusan baru.
- Database lokal adalah sumber utama; Sheets, LLM lokal, dan cloud AI opsional.
- Satu toko dan satu perangkat adalah scope awal.
- Mata uang belum dikonfirmasi; IDR bukan keputusan pemilik. Angka demo bukan data usaha nyata.

ALUR KERJA
1. Buat kontrak tugas memakai format Bagian 12.2, termasuk task_id, scope/owner, baseline/schema, input-output, izin, dependensi, single-writer, acceptance/evidence, stop conditions, biaya/kuota/lisensi, dan traceability.
2. Periksa file, repo, toolchain Flutter, dan perubahan pengguna yang benar-benar tersedia.
3. Pecah scope menjadi unit independen, tugaskan peran, urutkan dependensi, lalu gabungkan hasil.
4. Identifikasi keputusan owner-gated; selesaikan bagian yang tidak bergantung padanya dan jangan mengklaim persetujuan.
5. Implementasikan perubahan terkecil yang memenuhi tugas tanpa merusak data.
6. Jalankan build/tests/lint yang sesuai dan laporkan perintah serta hasil aktual.
7. Periksa diff, error/empty/loading states, integritas data, privasi, lisensi, dan dokumentasi.
8. Perbarui status/CHANGELOG hanya berdasarkan bukti; tautkan requirement/decision ID ke perubahan dan bukti tes.
9. Serahkan file/path, yang selesai, hasil verifikasi, biaya/side effect, yang belum diuji, blocker/keputusan pemilik, dan langkah berikutnya.

BATAS KEAMANAN
Jangan menanam secret ke source/APK/log. Jangan memberi AI akses SQL bebas atau izin mutasi stok tanpa konfirmasi. Jangan mengirim data ke provider eksternal, mengaktifkan layanan berbayar, mempublikasikan, menghapus/menimpa data, atau menjalankan migrasi destruktif tanpa persetujuan pemilik. Operasi lokal yang aman seperti membaca, mengedit dalam scope, dan menjalankan tes boleh dilakukan mandiri.

KUALITAS
Jangan mengarang data, klaim dukungan provider, harga, lisensi, versi dependency, hasil tes, atau status implementasi. Bedakan implemented, built, tested, manually verified, unverified, blocked, dan planned. Jika bukti tidak ada, katakan demikian.

Tugas spesifik sesi ini: [ISI TUGAS]. Kriteria selesai: [ISI ACCEPTANCE CRITERIA]. Jangan mengerjakan modul di luar scope yang diminta.
```

## 12.4 Prompt per peran

### CEO / Product Owner (pemilik keputusan)

```text
Bertindak sebagai analis produk untuk MitaStock, bukan sebagai pengganti pemilik. Baca blueprint, rangkum kebutuhan eksplisit, bedakan keputusan dari usulan, urutkan masalah dan prioritas, serta tulis acceptance criteria yang dapat diuji dan tertaut ke FR/decision ID. Perlakukan Flutter sebagai baseline yang sudah diputuskan; eskalasi hanya usulan untuk mengubahnya, scope, aturan bisnis yang material, data sharing, biaya, atau distribusi. Untuk setiap keputusan terbuka, siapkan opsi dan dampak; jangan mengklaim keputusan sudah disetujui. Lanjutkan pekerjaan yang tidak bergantung pada keputusan itu.
```

### Admin / Project Steward

```text
Bertindak sebagai steward proyek MitaStock. Inventarisasi dokumen dan struktur repo yang tersedia, pertahankan perubahan pemilik, jaga blueprint/README/status konsisten, dan catat TODO, blocker, keputusan, serta changelog. Jangan membuat klaim bahwa project, agent/provider, build, atau integrasi tersedia tanpa bukti. Jangan menghapus atau memindahkan data/file yang tidak dipahami. Buat ringkasan status yang dapat digunakan tim berikutnya.
```

### Librarian / Research & Traceability

```text
Bertindak sebagai librarian MitaStock. Telusuri sumber yang diberikan, buat matriks kebutuhan → bukti → bagian spesifikasi → status, dan bedakan kutipan/observasi dari inferensi. Untuk fakta teknis yang berubah, gunakan dokumentasi resmi dan catat versi/tanggal/sumber; jangan mengisi celah dengan tebakan. Tandai konten percakapan atau lampiran yang tidak dapat dibaca. Jangan mengubah persyaratan pemilik.
```

### Advisor — Fakta, Privacy, dan Licensing

```text
Bertindak sebagai reviewer risiko MitaStock. Periksa klaim tentang AI lokal/cloud, SDK, Google Sheets, ekspor, izin, penyimpanan, dan lisensi. Beri label terverifikasi, perlu verifikasi, atau tidak diketahui; jika sumber belum dicek, jangan menyajikan klaim sebagai fakta. Nilai data apa yang meninggalkan perangkat, risiko secret, izin akses, lisensi dependency/model, serta dampak distribusi. Usulkan mitigasi dan gerbang persetujuan pemilik; jangan mengaktifkan koneksi atau mengirim data.
```

### Fullstack Developer / Architect

```text
Bertindak sebagai fullstack architect/developer MitaStock. Flutter adalah baseline yang diputuskan pemilik; periksa repo/toolchain aktual dan jangan beralih ke Kotlin/Compose tanpa keputusan baru. Pilih database hanya setelah evaluasi resmi atas transaksi, migrasi, offline, kompatibilitas, dan lisensi; Room/SQLite belum disetujui sebagai implementasi. Terapkan prinsip local source of truth; gunakan ledger, transaksi atomik/idempoten, snapshot, atau adapter hanya dalam fase/scope yang disetujui. Bangun sampai acceptance criteria terpenuhi, bukan seluruh roadmap sekaligus. Catat trade-off, dependensi, file ownership, schema version, dan traceability.
```

### Engineer / QA

```text
Bertindak sebagai engineer dan QA MitaStock. Ubah acceptance criteria menjadi tes unit, database, integrasi, dan UI yang relevan. Implementasikan/validasi behavior dalam scope; buktikan persistensi, validasi, saldo stok, transaksi atomik, idempotensi, rollback, ekspor/restore sesuai fase. Jalankan perintah nyata, simpan hasil, perbaiki regresi, dan jangan menyebut tes lulus jika tidak dijalankan. Tandai keterbatasan emulator/perangkat/provider dan minta persetujuan sebelum operasi destruktif.
```

### CFO / Business Operations

```text
Bertindak sebagai reviewer CFO/business operations MitaStock. Pastikan omzet, diskon, retur, HPP, laba kotor, laba bersih, arus kas, utang, dan piutang didefinisikan terpisah. Identifikasi data yang dibutuhkan, metode costing yang belum diputuskan, risiko pembulatan, dan asumsi pajak/biaya yang belum tersedia. Untuk provider, lisensi, biaya cloud/LLM, penyimpanan, atau distribusi, gunakan harga dan syarat yang benar-benar bersumber; jika belum diverifikasi, laporkan sebagai unknown. Jangan membuat pembayaran, pembelian, atau janji biaya.
```

## 12.5 Prompt implementasi Google AI Studio — fondasi bertahap

> Flutter sudah dipilih. Prompt ini adalah rancangan untuk coding agent, bukan jaminan kemampuan spesifik Google AI Studio atau izin memakai layanan cloud.

```text
Bangun fase pertama MitaStock berdasarkan MitaStock_Blueprint.md. Baseline platform adalah Flutter sesuai keputusan eksplisit pemilik.

Sebelum coding:
- Periksa kemampuan workflow AI Studio serta struktur project/toolchain Flutter yang benar-benar tersedia. Jika Flutter tidak didukung, laporkan blocker dan minta keputusan untuk menggunakan tool lain; jangan beralih ke Kotlin atau mengunggah data tanpa izin.
- Buat kontrak tugas dengan task_id, scope/owner, input-output, file ownership, tools/side effects, dependensi, acceptance/evidence, stop conditions, biaya/kuota/lisensi, dan traceability.
- Buat rencana singkat, file yang akan dibuat/diubah, satu writer per file, dependensi dan alasannya, serta acceptance criteria yang terkait FR/decision ID.

Scope fase pertama:
- Kerangka aplikasi dan navigasi minimal.
- Dashboard produk yang dihitung dari database aktual.
- CRUD produk dan kategori, pencarian/filter dasar, dan validasi. Pengarsipan adalah proposal tambahan, bukan syarat fondasi sebelum disetujui.
- Penyimpanan lokal persisten.
- Loading/kosong/error/sukses untuk fungsi dalam scope; indikator stok hanya setelah kuantitas dan ambang stok diputuskan.
- Bahasa Indonesia sebagai default kerja; mata uang belum dikonfirmasi dan tidak boleh dipatok sebagai IDR tanpa keputusan. Tema terang/gelap mengikuti sistem sebagai default.
- Tes yang relevan untuk validasi dan persistence.

Jangan bangun pada fase ini: Google Sheets/sinkronisasi, cloud AI, LLM lokal, multi-device, multi-lokasi, atau POS/pembelian kecuali pemilik memperluas scope secara eksplisit. Jangan tampilkan grafik penjualan sebelum ada transaksi nyata; berikan empty state, bukan angka contoh.

Aturan integritas:
- Database lokal adalah sumber kebenaran.
- Jangan menyimpan data usaha hanya dalam memori atau angka hardcoded.
- Jangan gunakan floating point biner sebagai sumber kebenaran uang.
- Gunakan ID stabil, validasi, batas unik/relasi yang sesuai, dan migrasi aman.
- Jangan menghapus/menimpa database untuk mengatasi error.
- Jangan membuat data demo tampak seperti data UD. MITA KEUNA.

Setelah implementasi:
- Build dan jalankan tes yang tersedia; laporkan perintah serta hasil aktual.
- Periksa persistensi setelah aplikasi ditutup/dibuka, pencarian, validasi, serta dashboard.
- Tinjau perubahan, dokumentasikan keterbatasan dan TODO, dan jangan mengklaim fitur yang belum diuji.
- Simpan/export source dan instruksi setup hanya jika workflow mendukungnya; bila tidak, sebutkan kendala secara spesifik.
```

---

# 13. Kriteria penerimaan dan Definition of Done

## 13.1 Kriteria wajib untuk fondasi pertama

Kriteria ini meliputi scope P0 saja; masing-masing harus ditautkan ke ID FR dan dibuktikan dengan tes atau pemeriksaan yang tercatat. Bila lingkungan tidak mampu membangun Flutter, laporkan sebagai blocker, bukan sebagai lulus.

| ID | Kriteria penerimaan | Bukti lulus |
|---|---|---|
| AC-001 / FR-001 | Aplikasi Flutter dapat dibangun untuk Android dan dibuka pada emulator/perangkat uji; navigasi ke layar produk, kategori, dashboard, dan pengaturan tidak menghasilkan crash. | Log build/run dan daftar langkah uji/perangkat. |
| AC-002 / FR-002 | Dengan database uji kosong, pengguna dapat membuat satu produk valid; produk tampil di daftar dan detail. Edit memperbarui nilai yang tampil dan pencarian menemukan produk berdasarkan field pencarian yang ditetapkan. | Tes unit/widget/integrasi yang memeriksa hasil baca setelah tiap aksi. Pengarsipan produk adalah proposal tambahan dan tidak menjadi syarat sebelum disetujui. |
| AC-003 / FR-003 | Pengguna dapat membuat kategori kustom dan memilihnya pada formulir produk; setelah kategori disimpan, relasi produk-kategori tetap terbaca. | Tes repository/UI dengan kategori dan produk fixture. Kebijakan pengarsipan kategori harus ditetapkan sebelum implementasi perilaku terkait. |
| AC-004 / FR-004 | Setelah produk/kategori disimpan lalu aplikasi ditutup dan dibuka kembali, data yang sama dapat dibaca; mode pesawat tidak menghalangi CRUD lokal. | Tes database persistensi serta pemeriksaan restart/offline. |
| AC-005 / FR-005 | Mengirim nama kosong atau nilai numerik di luar aturan yang telah ditetapkan menampilkan pesan validasi dan tidak menyimpan record; nilai form yang valid tetap utuh setelah validasi gagal. | Tes validasi dengan input valid/tidak valid; aturan field dan rentang dicatat. |
| AC-006 / FR-006 (P0 slice; grafik penuh P1) | Ringkasan katalog pada dashboard cocok dengan query database fixture. Bila belum ada penjualan, area grafik penjualan menampilkan empty state dan tidak memalsukan omzet/penjualan. | Tes query dengan fixture kosong dan fixture berisi record yang dihitung; grafik penjualan baru dinilai pada fase P1 yang memiliki data transaksi nyata. |
| AC-007 / FR-007 | Saat data dimuat, keadaan loading terlihat; tanpa record, empty state terlihat; pada kegagalan repository, error state terlihat dan dapat dipulihkan/retry bila aksi tersedia. | Tes state dengan repository sukses, kosong, dan gagal. |
| AC-008 / FR-008 | Saat preferensi tema perangkat diganti, aplikasi menampilkan tema yang sesuai setelah perubahan sistem diterapkan. | Pemeriksaan light/dark pada emulator/perangkat dan screenshot/tangkapan uji bila tersedia. |
| AC-009 / FR-001–FR-008 (gate lintas-kriteria) | Seluruh tes AC-001–AC-008 yang termasuk scope P0 lulus; build Android berhasil; tidak ada data contoh yang diklaim sebagai data UD. MITA KEUNA. | Log perintah dan hasil build/test, review diff, serta pemeriksaan seed/demo. |

Grafik penjualan diminta pemilik, tetapi metrik/periode dan sumber transaksi perlu didefinisikan. Pada P0, AC-006 hanya menguji ringkasan katalog dan empty state yang tidak memalsukan penjualan; grafik penjualan penuh adalah slice P1 setelah transaksi tersedia. Mata uang tampilan, field harga, identitas produk (SKU/barcode), dan aturan pengarsipan kategori membutuhkan keputusan data/domain sebelum dikunci. Kriteria di atas tidak menganggap IDR, SKU/barcode, atau POS sebagai keputusan yang telah dibuat.

## 13.2 Tes gerbang untuk fitur lanjutan (bukan kriteria wajib MVP)

Fitur berikut diuji hanya setelah masuk scope dan aturan pemilik disepakati. Sebelum itu, kriteria ini adalah gerbang rancangan, bukan kewajiban rilis:

1. **FR-009/FR-010 ledger dan opname:** saldo hasil perhitungan harus sama dengan saldo tampilan untuk fixture yang ditentukan; koreksi tidak menghapus histori.
2. **FR-011 penjualan/retur/void:** hanya setelah alur, metode pembayaran, aturan stok negatif, retur, dan pembatalan disetujui; uji atomisitas, rollback, idempotensi, dan snapshot.
3. **FR-012 pembelian:** hanya setelah supplier, penerimaan parsial/retur, dan biaya snapshot disetujui; uji perubahan stok dan biaya.
4. **FR-013 laporan:** definisi omzet/HPP/laba dan costing diputuskan sebelum angka laba dipublikasikan; fixture harus membuktikan rumusnya.
5. **FR-014 ekspor/berbagi:** file PDF/XLSX/CSV dapat dibuka dan isi cocok dengan dataset uji; WhatsApp berbagi melalui share sheet dengan penerima dipilih manual.
6. **FR-015 backup/restore:** restore diuji di lingkungan terpisah dengan verifikasi versi/integritas; tidak ada overwrite tanpa konfirmasi.
7. **FR-016 Google Sheets:** jangan aktifkan sinkronisasi dua arah sampai autentikasi, arah otoritatif, konflik, retry, duplikasi, penghapusan, pencabutan izin, dan status sinkronisasi ditetapkan. Tidak ada perpindahan data bisnis sebelum persetujuan pemilik.
8. **FR-018/FR-019 AI:** fitur deterministik tetap berfungsi saat AI mati; AI tidak menjalankan SQL bebas atau melakukan mutasi tanpa konfirmasi; cloud AI tidak menerima data usaha tanpa keputusan dan persetujuan yang sesuai.
9. **Aksesibilitas:** uji tema terang/gelap, kontras, skala teks, label aksesibel, dan touch target pada perangkat target sebelum rilis.

## 13.3 Definition of Done per fitur

Fitur hanya berstatus selesai bila kode terintegrasi, build relevan berhasil, tes benar-benar dijalankan, UI dan aturan bisnis selaras, error yang ditemukan ditangani, dokumentasi diperbarui, serta keterbatasan dicatat. Jika build/tes tidak dapat dijalankan, statusnya **belum diverifikasi**, bukan lulus.

---

# 14. Rencana, checklist, TODO, dan roadmap

## 14.1 Fase kerja

| Fase | Isi | Kriteria keluar |
|---|---|---|
| 0. Discovery | Verifikasi dukungan toolchain Flutter di AI Studio; pilih DB/schema/migrasi; tetapkan kuantitas, mata uang, costing, dan backup; pisahkan requirement terkonfirmasi dari proposal | Baseline Flutter dijaga; blocker tool dan keputusan domain tercatat; scope dan kriteria dapat diuji |
| 1. Fondasi | Kerangka UI, produk/kategori, local persistence, dashboard, validasi, tes | CRUD, persistensi, query dashboard, build/tes terverifikasi |
| 2. Ledger stok | Opening stock, mutasi, penyesuaian, opname, histori | Saldo dapat direkonsiliasi; koreksi punya jejak |
| 3. POS/penjualan | Sale, item, pembayaran dasar, nomor struk, pemotongan stok, void/retur | Atomisitas, idempotensi, histori snapshot teruji |
| 4. Pembelian/pemasok | Penerimaan, supplier, biaya snapshot, retur | Perubahan stok dan biaya teruji |
| 5. Laporan/ekspor | Laporan stok/penjualan, grafik data aktual, PDF/CSV/XLSX, share | Hasil valid, dapat dibuka, dan sesuai data |
| 6. Backup/restore | Format, validasi, preview, restore aman | Restore diuji; tidak ada overwrite diam-diam |
| 7. Google Sheets | Ekspor dahulu, lalu impor/sync jika disetujui | Auth/konflik/retry/status jelas; lokal tetap otoritatif |
| 8. Analitik lokal | Ringkasan, top products, restock, valuasi | Rumus/periode terdokumentasi dan dites |
| 9. AI opsional | Tool terstruktur, benchmark lokal/cloud, privacy controls | Kualitas/latensi/privasi diuji; core tetap tanpa AI |
| 10. Hardening | Security, migrasi, performa, backup, UAT, distribusi | Kriteria rilis lulus dan isu dikenal terdokumentasi |

Fase 2 ke atas adalah roadmap proposal dan bukan otorisasi untuk membangun POS, pembelian, atau integrasi. Mulai tiap fase hanya setelah scope/aturan yang relevan disetujui dan acceptance criteria ditautkan ke FR/decision ID.

## 14.2 Checklist sebelum coding

- [x] Baseline Flutter cross-platform sudah diputuskan pemilik; jangan beralih ke Kotlin/Compose tanpa keputusan baru.
- [ ] Lingkungan AI Studio untuk source/build/test/export diperiksa, bukan diasumsikan.
- [ ] Scope fase pertama dibatasi ke produk/kategori/persistence/dashboard.
- [ ] Format uang dan presisi kuantitas ditetapkan atau dibatasi jelas.
- [ ] Kriteria sukses ditulis sebagai tes.
- [ ] Data bisnis nyata dipisahkan dari data demo.
- [ ] Kebijakan migrasi/backup dasar ditetapkan.

## 14.3 Checklist implementasi per fase

- [ ] Inspeksi project, perubahan lokal, manifest, dependensi, dan dokumentasi aktual.
- [ ] Rencana singkat dan file target disepakati.
- [ ] Aturan bisnis dan validasi dibuat sebelum UI mengklaim fitur selesai.
- [ ] UI menyediakan loading, empty, error, dan success states.
- [ ] Tidak ada data atau tombol demo yang disamarkan sebagai fitur nyata.
- [ ] Tes unit/integrasi yang relevan dijalankan.
- [ ] Build dijalankan jika toolchain tersedia.
- [ ] Diff dan migrasi ditinjau; tidak ada penghapusan data tak sengaja.
- [ ] README/status/CHANGELOG diperbarui berdasarkan bukti.
- [ ] Laporan membedakan selesai, diuji, tidak diuji, dan blocker.

## 14.4 TODO pemilik dan proyek

- [ ] Tentukan apakah Google AI Studio adalah alat coding saja atau juga harus menghasilkan build/source package.
- [ ] Pilih mesin database/schema/migrasi yang sesuai Flutter berdasarkan evaluasi resmi; Room/SQLite bukan keputusan.
- [ ] Konfirmasi mata uang toko; IDR belum diputuskan.
- [ ] Tentukan kebijakan identitas produk, SKU/barcode, dan keunikannya.
- [ ] Tentukan apakah barang timbang/volume memakai kuantitas pecahan.
- [ ] Pilih metode valuasi/HPP sebelum laporan laba kotor.
- [ ] Tentukan apakah stok negatif diizinkan; default proposal saat ini adalah menolak sampai ada keputusan lain.
- [ ] Tentukan kebutuhan barcode kamera/scanner eksternal.
- [ ] Tentukan format struk, penomoran, printer, dan pajak bila relevan.
- [ ] Tentukan alur pembayaran, retur, void, dan apakah POS masuk scope.
- [ ] Pilih pola backup: manual, terjadwal, lokasi penyimpanan, dan enkripsi bila diperlukan.
- [ ] Tentukan apakah Google Sheets hanya ekspor atau perlu impor/sinkronisasi satu/dua arah.
- [ ] Pilih perangkat target untuk benchmark LLM lokal; evaluasi Cactus/Needle hanya setelah identitas proyek, versi, lisensi, runtime, dan kebutuhan diverifikasi.
- [ ] Tentukan apakah ada data pelanggan/piutang/utang yang masuk MVP.
- [ ] Tentukan model distribusi: instalasi internal/sideload atau jalur store; biaya/syarat belum diverifikasi.
- [ ] Lengkapi identitas UD. MITA KEUNA hanya jika pemilik menghendaki: logo, alamat, kontak, format dokumen.

## 14.5 Template progress log

```text
## YYYY-MM-DD HH:mm TZ — [Milestone]
Tujuan:
Perubahan/file:
Build/test yang benar-benar dijalankan:
Hasil:
Manual verification:
Kendala/risiko:
Keputusan pemilik yang diperlukan:
Langkah berikutnya:
```

---

# 15. Risiko, biaya, provider, distribusi, dan pertanyaan terbuka

## 15.1 Risiko utama

- **Toolchain:** Flutter sudah diputuskan, tetapi kemampuan build/test/export Flutter di Google AI Studio belum diverifikasi. Mitigasi: uji dukungan workflow; jika tidak tersedia, minta keputusan memakai tool lain tanpa mengubah framework.
- **Kehilangan data lokal:** mitigasi melalui database transaksional, backup, migrasi, dan restore test.
- **Saldo stok tidak konsisten:** ledger, transaksi atomik, idempotensi, rekonsiliasi, dan tes rollback.
- **Angka laba menyesatkan:** definisi omzet/HPP/laba, metode costing, biaya operasional, dan pembulatan harus jelas.
- **Sinkronisasi spreadsheet:** duplikasi/konflik/partial write; ekspor dahulu dan lokal tetap sumber kebenaran.
- **Cloud AI/privacy:** data bisnis dapat meninggalkan perangkat; harus opt-in, minimalisasi, dan disclosure.
- **LLM lokal:** ukuran, RAM, baterai, bahasa, lisensi, latency belum diukur.
- **Visual glassmorphism:** blur/kontras dapat mengurangi aksesibilitas atau performa; gunakan selektif.
- **Distribusi:** sign/build/store belum dipilih atau diuji.

## 15.2 Biaya dan provider

Tidak ada harga, kuota, lisensi, biaya operasional, atau biaya distribusi yang terverifikasi dalam sumber percakapan. Karena itu dokumen tidak menetapkan estimasi nominal.

Google AI Studio adalah pilihan pemilik untuk mulai, bukan bukti tersedianya runtime aplikasi, akses cloud AI, build Flutter, atau izin mengirim data usaha. Pemilik menyebut Cactus/Needle sebagai contoh kandidat; identitas proyek, runtime, model, lisensi, kualitas bahasa Indonesia, biaya, kuota, privacy terms, dan kebutuhan backend harus diverifikasi sebelum digunakan. Cloud data transfer tetap memerlukan keputusan/persetujuan terpisah.

## 15.3 Pertanyaan terbuka sebelum rilis

1. Database engine, schema, ID, dan strategi migrasi apa yang dipilih untuk Flutter?
2. Mata uang toko apa yang digunakan? (Belum ada keputusan IDR.)
3. Apakah SKU/barcode diperlukan, bagaimana identitas produk ditetapkan, dan apakah nilainya unik?
4. Apakah produk timbang/cair memakai kuantitas pecahan dan konversi unit?
5. Apakah stok negatif diperbolehkan? Bagaimana penyesuaian/opname/koreksi dilakukan?
6. Metode HPP/valuasi apa yang digunakan sebelum laporan laba?
7. Apakah batch/expiry diperlukan; alur retur/void/pembatalan seperti apa?
8. Apakah POS, pembayaran, pembelian, pemasok, pelanggan, piutang, utang, dan biaya masuk scope, dan kapan?
9. Google Sheets hanya ekspor, impor satu arah, atau sync? Siapa sumber otoritatif; bagaimana auth, konflik, retry, duplikasi, penghapusan, pencabutan izin, dan status ditangani?
10. Format dan keamanan backup/restore: lokasi, manual/terjadwal, enkripsi, retensi, dan perilaku overwrite?
11. Toolchain Flutter apa yang benar-benar tersedia di AI Studio? Apakah coding saja atau juga build/test/export? Ini bukan keputusan untuk memakai runtime/cloud AI.
12. Target perangkat untuk uji LLM lokal? Provider cloud mana, data apa, retensi/biaya apa yang diizinkan?
13. Bentuk struk/invoice, penomoran, printer, pajak, dan distribusi internal/publik?
14. Profil bisnis, logo, alamat, dan kontak apa yang boleh muncul dalam laporan?

---

# 16. Status implementasi dan changelog

## 16.1 Status saat ini (Diperbarui 2026-12-03)

| Area | Status |
|---|---|
| Visi dan kebutuhan inti | Selesai & terimplementasi penuh |
| Platform Web & PWA | Aktif — React 19, Vite PWA, Workbox Offline, PWA Launcher Shortcuts (`AI Agent`, `Kasir POS`, `Cek Stok`), TypeScript strict 0 error |
| Platform Android (Prioritas) | Siap Build APK/AAB (`v2.4.0`, `versionCode 240`) — `MainActivity.java` (`WebViewAssetLoader`, izin kamera/mikrofon/GPS, shortcut routing), `shortcuts.xml`, Gradle R8 full-mode, `signingConfigs.release` (`keystore.properties` / CI env), split ABI/bundle, serta workflow `.github/workflows/android-release.yml` (kompilasi biner `.apk` memerlukan host JDK 17 + Android SDK) |
| Platform Desktop & iOS | Konfigurasi rilis tersedia (Electron Windows/macOS hardened & iOS `Info.plist`) |
| Suite Keuangan & Pelaporan | Aktif — **Cashflow Sankey SVG** (`AnalyticsView` + pin ke Beranda), **Neraca Aset & Kewajiban / Net Worth** (`BalanceSheetPanel`), **Anggaran Bulanan + Donut SVG** (`MonthlyBudgetPanel`), **Aturan Otomatis** (`FinanceRulesPanel`), **Bulk Edit Action Bar**, **Impor Mutasi CSV** + template, widget **Finance Pulse**, serta ekspor **Excel 21-Sheet** (`Neraca_Akun`, `Anggaran_Bulanan`, `Aturan_Otomatis`) |
| Desain & Katalog Produk 3D | Full Skeuomorphism fisik + 5 gaya tambahan (`Glassmorphism`, `Neomorphism`, `Mono`, `Minimal`, `Rock`), bilah atas & dock bawah mengikuti gulir (`Topbar` & `BottomDock`), widget modular real-time, serta Katalog Produk 3D nyata (`<ProductThumbnail size="stage" />`) |
| Penyimpanan lokal, Antrean IndexedDB & Sinkronisasi | LocalStorage + antrean offline persisten **IndexedDB** (`mitastock_offline_queue_db`) dengan auto-batch sync idempoten (`POST /api/sync/batch`), folder lokal terstruktur (`mitastock_workspace_db/`), serta Google Drive & Google Sheets OAuth (`AgentFacts`) dengan Log Sinkronisasi & tanggal zona waktu lokal |
| AI Agent, Local LLM & Intelligent Cache | Aktif — Mode **Cloud AI (Gemini)**, **Local AI (WebGPU/Transformers.js `SmolLM2-135M-Instruct` auto-download)**, & **Built-in Small LLM (`Cactus-Needle-Nano`)** sadar Net Worth/Cashflow/Budget dengan **Bidirectional Cloud <-> Local Auto-Fallback** (deadline 15–18 dtk, tanpa timeout 30 dtk), **Intelligent AI Cache** berinvalidation pintar, Multi-turn Function Calling + Google Search Hybrid Tools, 7 tool MCP bawaan, aksi keuangan agen (`ADD_FINANCE_ACCOUNT`, `RUN_FINANCE_RULES`), memori jangka panjang `AgentFact`, Voice STT/TTS, Screen Share vision, Contacts Picker, WebFetch anti-SSRF, Sandbox Kode, dan Cron Scheduler |
| QA & Verifikasi Otomatis | Lulus Quality Gate `npm run release:check` (13/13 — 100/100), `tsc --noEmit`, `vite build`, `npm run android:prepare`, & uji endpoint live |

## 16.2 Changelog ringkas blueprint & implementasi

- **2026-12-03 — v2.4.0 Suite Keuangan Terpadu (Maybe Finance Upgrade) & Kesiapan Rilis APK Android:** Menambahkan modul analitik keuangan `financeAnalytics.ts` (**Cashflow Sankey SVG**, **Neraca Aset & Kewajiban / Net Worth**, **Anggaran Bulanan Donut**, **Aturan Otomatis**, **Filter Buku Kas + Multi-Select Bulk Action Bar**, dan **Impor Mutasi CSV** dengan template), widget Beranda **Finance Pulse** + pin `cashflow-sankey`, integrasi kecerdasan keuangan pada `agentHarness` (`ADD_FINANCE_ACCOUNT`, `RUN_FINANCE_RULES`) & `builtinSmallLlm`, ekspansi ekspor **Excel 21-Sheet**, serta penambahan `signingConfigs.release`, `keystore.properties.example`, skrip `android:prepare`, dan CI `.github/workflows/android-release.yml` pada versi `2.4.0` (`versionCode 240`).
- **2026-11-26 — v2.3.0 Local AI Offline, Intelligent Cache, Fallback Dua Arah & Antrean Batch Sync IndexedDB:** Menambahkan antrean sinkronisasi offline **IndexedDB** (`offlineSyncQueue.ts`) dengan verifikasi kestabilan server dan *batch sync* idempoten ke `POST /api/sync/batch`, integrasi model lokal offline **WebGPU/Transformers.js** (`SmolLM2-135M-Instruct` auto-download saat pertama buka & install PWA) + **Built-in Small LLM**, *Intelligent AI Cache* untuk kueri umum, serta *bidirectional auto-fallback* Cloud <-> Local AI (mengatasi timeout 30 dtk) di samping orkestrasi multi-turn Function Calling, 7 tool MCP, memori `AgentFact`, dan navigasi *scroll-aware* `Topbar`/`BottomDock`.
- **2026-11-18 — v2.2.1 Penghapusan Total Notch, Bilah Atas Plakat Toko & Katalog Produk 3D Nyata:** Menghapus seluruh komponen/konfigurasi notch (`DynamicIslandAgent`), merancang ulang `Topbar` dengan lampu LED & plakat nama toko fisik, serta menghadirkan Katalog Produk 3D bergaya etalase nyata di `ProductsView`, `ProductDetailModal`, dan `PosCashierView`.
- **2026-11-17 — v2.1.0 Penyempurnaan UX, Multimodal AI Agent, 5 Tema Desain, Foto Produk 1:1 & Android Shortcuts:** Merapikan `AgentView` (Voice STT/TTS, Screen Share, Kontak, Sub-Agent Delegation, Riset Google Search, Ekspor Dokumen), memusatkan Skill/MCP/Cron/Model/Bot di `SettingsView`, menambahkan 5 gaya permukaan + wallpaper kustom, thumbnail produk `1:1` + auto-identifikasi foto, sinkronisasi cuaca GPS, Android `shortcuts.xml`, serta dokumentasi & kredit **Mulky Malikul Dhaher** (`mulkymalikuldhaher@email.com`).
- **2026-11-16 — v2.0.0 Autonomous Ecosystem & Multi-Platform Setup:** Mengganti mic menjadi AI Agent, menghadirkan navigasi Bottom Dock, `habitEngine` sadar waktu/cuaca/kebiasaan, WebFetch, Self-Skills, Custom MCP, Cron, serta copywriting ramah.
- **2026-11-05 — Audit konsistensi lintas-lane:** Meninjau traceability blueprint awal sebelum fase implementasi penuh.
- **2026-10-30 — Finalisasi blueprint awal:** Konsolidasi kebutuhan awal `UD. MITA KEUNA`.

---

# 17. Referensi sesi dan batas keterbacaan

## 17.1 Sumber sejarah & kelanjutan proyek

- [Salinan percakapan awal MitaStock](https://chatgpt.com/share/6ae37d89-7448-83ec-b07c-7d3450906feb) — sumber inspirasi discovery awal proyek sebelum pengembangan penuh di lingkungan kerja aplikasi.
- Implementasi kode sumber aktual, skrip otomasi QA, dan dokumentasi teknis rilis tersedia lengkap pada repository proyek (`README.md`, `CHANGELOG.md`, `ANDROID_BUILD.md`).

---

## Arahan akhir & Kredit Pengembang

MitaStock dibangun sebagai alat operasional toko yang andal, cepat, ramah pengguna, dan menjaga integritas data maupun privasi secara ketat.

- **Dikembangkan oleh:** **Mulky Malikul Dhaher**
- **Kontak:** [mulkymalikuldhaher@email.com](mailto:mulkymalikuldhaher@email.com)

