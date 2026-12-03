/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as XLSX from 'xlsx';
import { storage } from './storage';
import { feedbackAudio } from './feedbackAudio';
import { getLocalDateKey, getLocalYearMonthKey } from './dateUtils';
import { AppSettings } from '../types';
import { buildStoreBalanceSheet } from './financeAnalytics';

function formatExportDateInfo(settings: AppSettings): {
  fileStamp: string;
  humanLabel: string;
} {
  const now = new Date();
  const prefs = settings.exportPreferences;
  const isoDate = getLocalDateKey(now, settings.timezone);
  const hhmm = `${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;

  if (prefs?.dateFormat === 'custom' && prefs.customDateLabel?.trim()) {
    const cleanCustom = prefs.customDateLabel.trim().replace(/[\\/:*?"<>|]/g, '-');
    return {
      fileStamp: cleanCustom,
      humanLabel: prefs.customDateLabel.trim(),
    };
  }

  if (prefs?.dateFormat === 'id-full') {
    const idDate = now.toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
    return {
      fileStamp: `${isoDate}_${hhmm}`,
      humanLabel: `${idDate} ${now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`,
    };
  }

  if (prefs?.dateFormat === 'date-time-local') {
    return {
      fileStamp: `${isoDate}_${hhmm}`,
      humanLabel: now.toLocaleString('id-ID'),
    };
  }

  return {
    fileStamp: isoDate,
    humanLabel: `${isoDate} ${now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`,
  };
}

function autoFitSheetColumns(ws: XLSX.WorkSheet, rows: Record<string, any>[]): void {
  if (!rows || rows.length === 0) return;
  const keys = Object.keys(rows[0]);
  ws['!cols'] = keys.map((k) => {
    let maxLen = k.length;
    rows.slice(0, 200).forEach((r) => {
      const valStr = r[k] !== undefined && r[k] !== null ? String(r[k]) : '';
      if (valStr.length > maxLen) maxLen = valStr.length;
    });
    return { wch: Math.min(46, Math.max(12, maxLen + 3)) };
  });
}

function makeSafeStoreSlug(name: string): string {
  const clean = (name || 'MitaStock')
    .trim()
    .replace(/[^a-zA-Z0-9\s_-]/g, '')
    .replace(/\s+/g, '_');
  return clean || 'MitaStock';
}

export class ExportEngine {
  /**
   * Menghasilkan file Excel (.xlsx) rapi dengan Cover Ringkasan Toko + 14 sheet database lengkap
   * Otomatis mengikuti nama toko, estetika tema, dan format tanggal/waktu ekspor.
   */
  public static exportToExcel14Sheets(): void {
    const dump = storage.exportFullDump();
    const settings = dump.appSettings;
    const wb = XLSX.utils.book_new();
    const { fileStamp, humanLabel } = formatExportDateInfo(settings);

    const activeProducts = dump.products.filter((p) => p.status === 'active');
    const lowStockCount = activeProducts.filter((p) => p.currentStock <= p.minStockThreshold).length;
    const totalValuation = activeProducts.reduce((acc, p) => acc + p.currentStock * p.costPrice, 0);
    const completedSales = dump.sales.filter((s) => s.status === 'COMPLETED');
    const totalRevenue = completedSales.reduce((acc, s) => acc + s.totalAmount, 0);
    let totalCOGS = 0;
    completedSales.forEach((s) => s.items.forEach((it) => { totalCOGS += it.costSnapshot * it.quantity; }));

    wb.Props = {
      Title: `${settings.storeName} - Master Database`,
      Subject: `${settings.appName} Store & Inventory Export`,
      Author: `${settings.storeName} (${settings.appName})`,
      CreatedDate: new Date(),
    };

    const balanceSheet = buildStoreBalanceSheet({
      products: dump.products,
      sales: dump.sales,
      purchases: dump.purchases,
      expenses: dump.expenses,
      accounts: dump.financeAccounts || [],
    });

    // 0. Branded Store Cover & Theme Summary Sheet
    const coverRows = [
      { Bagian: 'IDENTITAS TOKO', Keterangan: settings.storeName, Catatan: settings.tagline || '-' },
      { Bagian: 'APLIKASI', Keterangan: settings.appName || 'MitaStock', Catatan: `Versi ${dump.version}` },
      { Bagian: 'ALAMAT & KONTAK', Keterangan: settings.address || '-', Catatan: settings.phone || '-' },
      { Bagian: 'TANGGAL & WAKTU EKSPOR', Keterangan: humanLabel, Catatan: settings.timezone || 'Asia/Jakarta' },
      {
        Bagian: 'ESTETIKA & WARNA TEMA',
        Keterangan: `${settings.glassTheme?.designStyle || 'skeuomorphism'} (${settings.glassTheme?.primaryHex || '#059669'})`,
        Catatan: `Mode: ${settings.themePreference}`,
      },
      { Bagian: 'TOTAL PRODUK AKTIF', Keterangan: `${activeProducts.length} SKU`, Catatan: `${lowStockCount} stok perlu restock` },
      { Bagian: 'VALUASI MODAL STOK', Keterangan: `Rp ${totalValuation.toLocaleString('id-ID')}`, Catatan: 'Saldo fisik x HPP' },
      { Bagian: 'OMZET TERKUMPUL', Keterangan: `Rp ${totalRevenue.toLocaleString('id-ID')}`, Catatan: `${completedSales.length} transaksi selesai` },
      { Bagian: 'ESTIMASI LABA KOTOR', Keterangan: `Rp ${(totalRevenue - totalCOGS).toLocaleString('id-ID')}`, Catatan: 'Omzet dikurangi HPP' },
      {
        Bagian: 'KEKAYAAN BERSIH TOKO (NET WORTH)',
        Keterangan: `Rp ${balanceSheet.netWorth.toLocaleString('id-ID')}`,
        Catatan: `Aset Rp ${balanceSheet.totalAssets.toLocaleString('id-ID')} - Utang Rp ${balanceSheet.totalLiabilities.toLocaleString('id-ID')}`,
      },
    ];
    const wsCover = XLSX.utils.json_to_sheet(coverRows);
    autoFitSheetColumns(wsCover, coverRows);
    XLSX.utils.book_append_sheet(wb, wsCover, '00_Ringkasan_Toko');

    // 1. Products Sheet
    const productsData = dump.products.map((p) => ({
      ID: p.id,
      SKU: p.sku,
      Barcode: p.barcode || '-',
      Nama_Produk: p.name,
      Kategori_ID: p.categoryId,
      Satuan: p.unit,
      Harga_Modal_HPP: p.costPrice,
      Harga_Jual: p.sellingPrice,
      Margin_Rp: p.sellingPrice - p.costPrice,
      Stok_Fisik: p.currentStock,
      Ambang_Minimum: p.minStockThreshold,
      Status: p.status,
      Dibuat_Pada: p.createdAt,
    }));
    const wsProducts = XLSX.utils.json_to_sheet(productsData);
    autoFitSheetColumns(wsProducts, productsData);
    XLSX.utils.book_append_sheet(wb, wsProducts, 'Products');

    // 2. Categories Sheet
    const categoriesData = dump.categories.map((c) => ({
      ID: c.id,
      Nama_Kategori: c.name,
      Deskripsi: c.description || '-',
      Warna: c.color || '-',
      Status: c.status,
    }));
    const wsCategories = XLSX.utils.json_to_sheet(categoriesData);
    autoFitSheetColumns(wsCategories, categoriesData);
    XLSX.utils.book_append_sheet(wb, wsCategories, 'Categories');

    // 2b. Units Sheet
    const unitsData = dump.units.map((u) => ({
      ID: u.id,
      Nama_Satuan: u.name,
      Simbol: u.symbol,
      Izinkan_Desimal: u.allowDecimals ? 'Ya' : 'Tidak',
    }));
    const wsUnits = XLSX.utils.json_to_sheet(unitsData);
    autoFitSheetColumns(wsUnits, unitsData);
    XLSX.utils.book_append_sheet(wb, wsUnits, 'Units');

    // 3. StockBalances Sheet
    const balancesData = dump.stockBalances.map((b) => ({
      ID: b.id,
      Produk_ID: b.productId,
      Saldo_Terhitung: b.calculatedQuantity,
      Terakhir_Rekonsiliasi: b.lastReconciledAt,
    }));
    const wsBalances = XLSX.utils.json_to_sheet(balancesData);
    autoFitSheetColumns(wsBalances, balancesData);
    XLSX.utils.book_append_sheet(wb, wsBalances, 'StockBalances');

    // 4. StockMovements Sheet
    const movementsData = dump.stockMovements.map((m) => ({
      ID: m.id,
      Produk_ID: m.productId,
      Tipe_Mutasi: m.movementType,
      Jumlah: m.quantity,
      Saldo_Setelahnya: m.balanceAfter,
      Biaya_Satuan: m.costPerUnit,
      Alasan: m.reason,
      Referensi: m.referenceId || '-',
      Waktu: m.timestamp,
    }));
    const wsMovements = XLSX.utils.json_to_sheet(movementsData);
    autoFitSheetColumns(wsMovements, movementsData);
    XLSX.utils.book_append_sheet(wb, wsMovements, 'StockMovements');

    // 5. Sales Sheet
    const salesData = dump.sales.map((s) => ({
      ID: s.id,
      No_Struk: s.receiptNumber,
      Status: s.status,
      Subtotal: s.subtotal,
      Diskon: s.discount,
      Pajak: s.taxAmount,
      Total_Belanja: s.totalAmount,
      Jumlah_Bayar: s.paidAmount,
      Kembalian: s.changeAmount,
      Metode_Bayar: s.paymentMethod,
      Pelanggan: s.customerName || 'Umum',
      Kasir: s.cashierName || '-',
      Waktu: s.timestamp,
    }));
    const wsSales = XLSX.utils.json_to_sheet(salesData);
    autoFitSheetColumns(wsSales, salesData);
    XLSX.utils.book_append_sheet(wb, wsSales, 'Sales');

    // 6. SaleItems Sheet
    const saleItemsList: Record<string, any>[] = [];
    dump.sales.forEach((s) => {
      s.items.forEach((item) => {
        saleItemsList.push({
          Item_ID: item.id,
          Penjualan_ID: s.id,
          No_Struk: s.receiptNumber,
          Produk_ID: item.productId,
          Nama_Produk_Snapshot: item.nameSnapshot,
          SKU_Snapshot: item.skuSnapshot,
          Kuantitas: item.quantity,
          Harga_Jual_Snapshot: item.priceSnapshot,
          Harga_Modal_Snapshot: item.costSnapshot,
          Laba_Kotor_Item: (item.priceSnapshot - item.costSnapshot) * item.quantity,
          Total: item.total,
        });
      });
    });
    const wsSaleItems = XLSX.utils.json_to_sheet(saleItemsList);
    autoFitSheetColumns(wsSaleItems, saleItemsList);
    XLSX.utils.book_append_sheet(wb, wsSaleItems, 'SaleItems');

    // 7. Purchases Sheet
    const purchasesData = dump.purchases.map((p) => ({
      ID: p.id,
      No_Faktur: p.invoiceNumber,
      Pemasok_ID: p.supplierId,
      Nama_Pemasok: p.supplierNameSnapshot,
      Total_Faktur: p.totalAmount,
      Status: p.status,
      Catatan: p.notes || '-',
      Waktu: p.createdAt,
    }));
    const wsPurchases = XLSX.utils.json_to_sheet(purchasesData);
    autoFitSheetColumns(wsPurchases, purchasesData);
    XLSX.utils.book_append_sheet(wb, wsPurchases, 'Purchases');

    // 8. PurchaseItems Sheet
    const purchaseItemsList: Record<string, any>[] = [];
    dump.purchases.forEach((p) => {
      p.items.forEach((item) => {
        purchaseItemsList.push({
          Item_ID: item.id,
          Pembelian_ID: p.id,
          No_Faktur: p.invoiceNumber,
          Produk_ID: item.productId,
          Nama_Produk: item.productNameSnapshot,
          Kuantitas: item.quantity,
          Harga_Beli_Satuan: item.costPerUnit,
          Total_Beli: item.total,
        });
      });
    });
    const wsPurchaseItems = XLSX.utils.json_to_sheet(purchaseItemsList);
    autoFitSheetColumns(wsPurchaseItems, purchaseItemsList);
    XLSX.utils.book_append_sheet(wb, wsPurchaseItems, 'PurchaseItems');

    // 9. Suppliers Sheet
    const suppliersData = dump.suppliers.map((sup) => ({
      ID: sup.id,
      Nama_Pemasok: sup.name,
      Telepon: sup.phone || '-',
      Alamat: sup.address || '-',
      Status: sup.status,
    }));
    const wsSuppliers = XLSX.utils.json_to_sheet(suppliersData);
    autoFitSheetColumns(wsSuppliers, suppliersData);
    XLSX.utils.book_append_sheet(wb, wsSuppliers, 'Suppliers');

    // 10. Customers Sheet
    const customersData = dump.customers.map((c) => ({
      ID: c.id,
      Nama: c.name,
      Telepon: c.phone || '-',
      Alamat: c.address || '-',
    }));
    const wsCustomers = XLSX.utils.json_to_sheet(customersData);
    autoFitSheetColumns(wsCustomers, customersData);
    XLSX.utils.book_append_sheet(wb, wsCustomers, 'Customers');

    // 11. Payments Sheet
    const paymentsData = dump.payments.map((pay) => ({
      ID: pay.id,
      Tipe_Referensi: pay.referenceType,
      ID_Referensi: pay.referenceId,
      Jumlah: pay.amount,
      Metode_Bayar: pay.paymentMethod,
      Status: pay.status,
      Waktu: pay.createdAt,
    }));
    const wsPayments = XLSX.utils.json_to_sheet(paymentsData);
    autoFitSheetColumns(wsPayments, paymentsData);
    XLSX.utils.book_append_sheet(wb, wsPayments, 'Payments');

    // 12. Expenses Sheet
    const expensesData = dump.expenses.map((e) => ({
      ID: e.id,
      Kategori: e.category,
      Jumlah: e.amount,
      Keterangan: e.description,
      Tanggal: e.date,
    }));
    const wsExpenses = XLSX.utils.json_to_sheet(expensesData);
    autoFitSheetColumns(wsExpenses, expensesData);
    XLSX.utils.book_append_sheet(wb, wsExpenses, 'Expenses');

    // 13. AuditLog Sheet
    const auditData = dump.auditLogs.map((a) => ({
      ID: a.id,
      Waktu: a.timestamp,
      Tipe_Entitas: a.entityType,
      ID_Entitas: a.entityId,
      Aksi: a.action,
      Rincian: a.details,
    }));
    const wsAudit = XLSX.utils.json_to_sheet(auditData);
    autoFitSheetColumns(wsAudit, auditData);
    XLSX.utils.book_append_sheet(wb, wsAudit, 'AuditLog');

    // 14. AppSettings Sheet
    const settingsData = [
      { Parameter: 'Nama Toko', Nilai: settings.storeName },
      { Parameter: 'Nama Aplikasi', Nilai: settings.appName },
      { Parameter: 'Slogan', Nilai: settings.tagline },
      { Parameter: 'Alamat', Nilai: settings.address },
      { Parameter: 'Telepon', Nilai: settings.phone },
      { Parameter: 'Kota & Zona Waktu', Nilai: `${settings.city || '-'} (${settings.timezone || 'Asia/Jakarta'})` },
      { Parameter: 'Gaya Desain & Warna Aksen', Nilai: `${settings.glassTheme?.designStyle || 'skeuomorphism'} · ${settings.glassTheme?.primaryHex}` },
      { Parameter: 'Mata Uang', Nilai: `${settings.currencyCode} (${settings.currencySymbol})` },
      { Parameter: 'Tarif Pajak PPN', Nilai: `${settings.defaultTaxRate}% (Aktif: ${settings.taxEnabled ? 'Ya' : 'Tidak'})` },
      { Parameter: 'Catatan Struk', Nilai: settings.receiptFooter },
      { Parameter: 'AI Provider', Nilai: settings.aiConfig.provider },
      { Parameter: 'AI Model', Nilai: settings.aiConfig.model },
      { Parameter: 'Google Sheets Sync URL', Nilai: settings.syncUrl || 'Belum diatur' },
      { Parameter: 'Diekspor Pada', Nilai: humanLabel },
    ];
    const wsSettings = XLSX.utils.json_to_sheet(settingsData);
    autoFitSheetColumns(wsSettings, settingsData);
    XLSX.utils.book_append_sheet(wb, wsSettings, 'AppSettings');

    // 15. AgentMemories & AgentFacts Sheets
    const memoriesData = dump.agentMemories.map((m) => ({
      ID: m.id,
      Peran: m.role,
      Konten: m.content,
      Tag_Konteks: m.contextTags ? m.contextTags.join(', ') : '-',
      Waktu: m.timestamp,
    }));
    const wsMemories = XLSX.utils.json_to_sheet(memoriesData);
    autoFitSheetColumns(wsMemories, memoriesData);
    XLSX.utils.book_append_sheet(wb, wsMemories, 'AgentMemories');

    const factsData = (dump.agentFacts || []).map((f) => ({
      ID: f.id,
      Key: f.key,
      Kategori: f.category,
      Isi_Fakta: f.content,
      Sumber: f.source,
      Diperbarui: f.updatedAt,
    }));
    const wsFacts = XLSX.utils.json_to_sheet(factsData);
    autoFitSheetColumns(wsFacts, factsData);
    XLSX.utils.book_append_sheet(wb, wsFacts, 'AgentFacts');

    // 16. Neraca Kekayaan & Akun Manual Sheet
    const balanceRows: Record<string, any>[] = [
      ...balanceSheet.assetGroups.flatMap((grp) =>
        grp.items.map((it) => ({
          Klasifikasi: 'ASET',
          Kelompok: grp.name,
          Nama_Akun: it.name,
          Keterangan: it.subtitle || '-',
          Saldo_Rp: it.balance,
          Bobot_Persen: `${it.weightPct.toFixed(1)}%`,
          Sumber: it.isManual ? 'Manual' : 'Otomatis POS/Stok',
        }))
      ),
      ...balanceSheet.liabilityGroups.flatMap((grp) =>
        grp.items.map((it) => ({
          Klasifikasi: 'KEWAJIBAN',
          Kelompok: grp.name,
          Nama_Akun: it.name,
          Keterangan: it.subtitle || '-',
          Saldo_Rp: it.balance,
          Bobot_Persen: `${it.weightPct.toFixed(1)}%`,
          Sumber: it.isManual ? 'Manual' : 'Faktur Draft',
        }))
      ),
    ];
    const wsBalance = XLSX.utils.json_to_sheet(
      balanceRows.length > 0
        ? balanceRows
        : [{ Klasifikasi: 'INFO', Kelompok: '-', Nama_Akun: 'Belum ada data neraca', Keterangan: '-', Saldo_Rp: 0, Bobot_Persen: '0%', Sumber: '-' }]
    );
    autoFitSheetColumns(wsBalance, balanceRows);
    XLSX.utils.book_append_sheet(wb, wsBalance, 'Neraca_Akun');

    // 17. Anggaran Bulanan Sheet
    const currentYm = getLocalYearMonthKey(new Date(), settings.timezone);
    const activeBudgets =
      dump.monthlyBudgets && dump.monthlyBudgets.length > 0
        ? dump.monthlyBudgets
        : [storage.getMonthlyBudget(currentYm)];
    const budgetRows = activeBudgets.flatMap((b) =>
      Object.entries(b.allocations || {}).map(([cat, target]) => {
        const spent = dump.expenses
          .filter(
            (e) =>
              getLocalYearMonthKey(e.date || e.createdAt, settings.timezone) === b.monthKey &&
              e.category === cat
          )
          .reduce((s, e) => s + e.amount, 0);
        return {
          Bulan: b.monthKey,
          Plafon_Total_Bulan: b.totalTarget,
          Kategori: cat,
          Alokasi_Kategori: target,
          Realisasi_Terpakai: spent,
          Sisa_Anggaran: target - spent,
        };
      })
    );
    const wsBudgets = XLSX.utils.json_to_sheet(budgetRows);
    autoFitSheetColumns(wsBudgets, budgetRows);
    XLSX.utils.book_append_sheet(wb, wsBudgets, 'Anggaran_Bulanan');

    // 18. Aturan Otomatisasi Keuangan Sheet
    const ruleRows = (dump.financeRules || []).map((r) => ({
      ID: r.id,
      Nama_Aturan: r.name,
      Aktif: r.enabled ? 'Ya' : 'Tidak',
      Mode_Pencocokan: r.matchMode,
      Jumlah_Kondisi: r.conditions.length,
      Jumlah_Aksi: r.actions.length,
      Total_Diterapkan: r.matchCount || 0,
      Terakhir_Dijalankan: r.lastRunAt || '-',
    }));
    const wsRules = XLSX.utils.json_to_sheet(
      ruleRows.length > 0
        ? ruleRows
        : [{ ID: '-', Nama_Aturan: 'Belum ada aturan', Aktif: '-', Mode_Pencocokan: '-', Jumlah_Kondisi: 0, Jumlah_Aksi: 0, Total_Diterapkan: 0, Terakhir_Dijalankan: '-' }]
    );
    autoFitSheetColumns(wsRules, ruleRows);
    XLSX.utils.book_append_sheet(wb, wsRules, 'Aturan_Otomatis');

    // Dynamic filename tied to active store name & configured date/time stamp
    const storeSlug = makeSafeStoreSlug(settings.storeName || settings.appName);
    const fileName = `${storeSlug}_Database_${fileStamp}.xlsx`;
    XLSX.writeFile(wb, fileName);
    feedbackAudio.playExportDone();
  }

  /**
   * Ekspor 1 tabel ke CSV
   */
  public static exportTableToCSV(tableName: 'Products' | 'StockMovements' | 'Sales' | 'Purchases' | 'AuditLog'): void {
    const dump = storage.exportFullDump();
    const { fileStamp } = formatExportDateInfo(dump.appSettings);
    const storeSlug = makeSafeStoreSlug(dump.appSettings.storeName || dump.appSettings.appName);
    let data: any[] = [];

    switch (tableName) {
      case 'Products':
        data = dump.products;
        break;
      case 'StockMovements':
        data = dump.stockMovements;
        break;
      case 'Sales':
        data = dump.sales;
        break;
      case 'Purchases':
        data = dump.purchases;
        break;
      case 'AuditLog':
        data = dump.auditLogs;
        break;
    }

    const ws = XLSX.utils.json_to_sheet(data);
    const csvContent = XLSX.utils.sheet_to_csv(ws);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `${storeSlug}_${tableName}_${fileStamp}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    feedbackAudio.playExportDone();
  }

  /**
   * Menghasilkan teks laporan rekap harian rapi untuk WhatsApp
   */
  public static generateWhatsAppReport(periodName: string = 'Hari Ini'): string {
    const settings = storage.getSettings();
    const sales = storage.getSales();
    const products = storage.getProducts();

    const todayStr = getLocalDateKey(new Date(), settings.timezone);
    const todaySales = sales.filter(
      (s) => s.status === 'COMPLETED' && getLocalDateKey(s.timestamp, settings.timezone) === todayStr
    );

    const totalRevenue = todaySales.reduce((acc, s) => acc + s.totalAmount, 0);
    let totalCOGS = 0;
    todaySales.forEach((s) => {
      s.items.forEach((item) => {
        totalCOGS += item.costSnapshot * item.quantity;
      });
    });
    const grossProfit = totalRevenue - totalCOGS;
    const lowStockItems = products.filter(
      (p) => p.status === 'active' && p.currentStock <= p.minStockThreshold
    );

    const lines = [
      `📊 *LAPORAN OPERASIONAL ${settings.storeName.toUpperCase()}*`,
      `📅 *Periode:* ${periodName} (${todayStr})`,
      `---------------------------------------`,
      `💰 *Total Transaksi:* ${todaySales.length} struk`,
      `💵 *Total Omzet Penjualan:* Rp ${totalRevenue.toLocaleString('id-ID')}`,
      `📦 *Total HPP (Modal):* Rp ${totalCOGS.toLocaleString('id-ID')}`,
      `📈 *Laba Kotor Bersih:* Rp ${grossProfit.toLocaleString('id-ID')}`,
      `---------------------------------------`,
      `⚠️ *Peringatan Stok Menipis/Habis:* ${lowStockItems.length} produk`,
    ];

    if (lowStockItems.length > 0) {
      lines.push(`_Daftar Perlu Restock:_`);
      lowStockItems.slice(0, 5).forEach((p, idx) => {
        lines.push(`${idx + 1}. ${p.name}: sisa ${p.currentStock} ${p.unit} (min: ${p.minStockThreshold})`);
      });
      if (lowStockItems.length > 5) {
        lines.push(`...dan ${lowStockItems.length - 5} produk lainnya.`);
      }
    } else {
      lines.push(`✅ Semua stok dalam batas aman.`);
    }

    lines.push(`---------------------------------------`);
    lines.push(`_Dicatat otomatis oleh ${settings.appName}_`);

    return lines.join('\n');
  }

  public static getWhatsAppReportUrl(phone?: string): string {
    const text = this.generateWhatsAppReport();
    const encoded = encodeURIComponent(text);
    const targetPhone = phone ? phone.replace(/[^0-9]/g, '') : '';
    return targetPhone ? `https://wa.me/${targetPhone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
  }

  /**
   * Buka WhatsApp Web / Apps dengan teks laporan (aman untuk iframe tanpa window.open)
   */
  public static shareToWhatsApp(phone?: string): void {
    const url = this.getWhatsAppReportUrl(phone);
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  /**
   * Sinkronisasi ke Google Sheets Apps Script Webhook + pencatatan riwayat log
   */
  public static async syncToGoogleSheetsWebhook(): Promise<{ success: boolean; message: string }> {
    const settings = storage.getSettings();
    if (!settings.syncUrl) {
      return { success: false, message: 'URL Webhook Google Sheets belum diatur di menu Pengaturan.' };
    }

    try {
      const dump = storage.exportFullDump();
      const response = await fetch('/api/sync/google-sheets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          webhookUrl: settings.syncUrl,
          payload: dump,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Gagal menyinkronkan data ke Google Sheets');
      }

      storage.saveSettings({
        googleSync: {
          ...settings.googleSync,
          lastSyncedAt: new Date().toISOString(),
        },
      });
      storage.logAudit('SYSTEM', 'sync', 'SYNC_GOOGLE_SHEETS', `Sinkronisasi 14 sheet ke Google Sheets sukses`);
      storage.addSyncLog({
        target: 'google-sheets-webhook',
        status: 'success',
        summary: data.message || 'Push database ke Google Sheets Webhook berhasil.',
        url: settings.googleSync?.spreadsheetUrl || undefined,
      });
      return { success: true, message: data.message || 'Sinkronisasi 14 sheet data ke Google Sheets berhasil.' };
    } catch (err: any) {
      storage.addSyncLog({
        target: 'google-sheets-webhook',
        status: 'error',
        summary: 'Gagal push data ke Google Sheets Webhook.',
        details: err?.message || 'Koneksi atau URL webhook bermasalah.',
      });
      return { success: false, message: err.message };
    }
  }
}
