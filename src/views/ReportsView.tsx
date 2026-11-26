/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import {
  BarChart3,
  TrendingUp,
  Boxes,
  FileSpreadsheet,
  Printer,
  Share2,
  Calendar,
  DollarSign,
  ArrowDownRight,
  ArrowUpRight,
  Download,
  Plus,
  X,
  Wallet,
} from 'lucide-react';
import { storage } from '../core/storage';
import { useTheme } from '../core/useTheme';
import { ExportEngine } from '../core/export';
import { feedbackAudio } from '../core/feedbackAudio';
import { getLocalDateKey, getLocalYearMonthKey } from '../core/dateUtils';

export const ReportsView: React.FC = () => {
  useTheme();
  const [period, setPeriod] = useState<'today' | '7days' | 'month' | 'all'>('month');
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [expenseCat, setExpenseCat] = useState('Listrik & Utilitas');
  const [expenseAmount, setExpenseAmount] = useState<number>(0);
  const [expenseDesc, setExpenseDesc] = useState('');
  const [, setRefreshTick] = useState(0);

  const sales = storage.getSales();
  const products = storage.getProducts();
  const expenses = storage.getExpenses();
  const tz = storage.getSettings().timezone;

  // Filter sales based on period (local timezone)
  const filteredSales = useMemo(() => {
    const now = new Date();
    const todayStr = getLocalDateKey(now, tz);
    const todayYm = getLocalYearMonthKey(now, tz);

    return sales.filter((s) => {
      if (s.status !== 'COMPLETED') return false;
      const saleDate = getLocalDateKey(s.timestamp, tz);

      if (period === 'today') {
        return saleDate === todayStr;
      } else if (period === '7days') {
        const diffDays = (now.getTime() - new Date(s.timestamp).getTime()) / (1000 * 3600 * 24);
        return diffDays <= 7;
      } else if (period === 'month') {
        return saleDate.slice(0, 7) === todayYm;
      }
      return true;
    });
  }, [sales, period, tz]);

  // Aggregate numbers
  const totalRevenue = useMemo(() => {
    return filteredSales.reduce((acc, s) => acc + s.totalAmount, 0);
  }, [filteredSales]);

  const totalCOGS = useMemo(() => {
    let cogs = 0;
    filteredSales.forEach((s) => {
      s.items.forEach((it) => {
        cogs += it.costSnapshot * it.quantity;
      });
    });
    return cogs;
  }, [filteredSales]);

  const grossProfit = totalRevenue - totalCOGS;
  const grossMarginPercent = totalRevenue > 0 ? ((grossProfit / totalRevenue) * 100).toFixed(1) : '0';

  // Total Stock Valuation (active products only to stay consistent with Dashboard KPI)
  const currentValuation = useMemo(() => {
    return products
      .filter((p) => p.status === 'active')
      .reduce((acc, p) => acc + p.currentStock * p.costPrice, 0);
  }, [products]);

  // Filter expenses based on period (local timezone)
  const filteredExpenses = useMemo(() => {
    const now = new Date();
    const todayStr = getLocalDateKey(now, tz);
    const todayYm = getLocalYearMonthKey(now, tz);

    return expenses.filter((e) => {
      const expDate = getLocalDateKey(e.date || e.createdAt, tz);
      if (period === 'today') return expDate === todayStr;
      if (period === '7days') {
        const diffDays = (now.getTime() - new Date(expDate).getTime()) / (1000 * 3600 * 24);
        return diffDays <= 7;
      }
      if (period === 'month') return expDate.slice(0, 7) === todayYm;
      return true;
    });
  }, [expenses, period, tz]);

  const totalExpenses = useMemo(() => {
    return filteredExpenses.reduce((acc, e) => acc + e.amount, 0);
  }, [filteredExpenses]);

  const netProfit = grossProfit - totalExpenses;

  const handleAddExpense = (e: React.FormEvent) => {
    e.preventDefault();
    if (expenseAmount <= 0) return;

    storage.recordExpense({
      category: expenseCat,
      amount: expenseAmount,
      description: expenseDesc.trim() || expenseCat,
      date: getLocalDateKey(new Date(), tz),
    });

    feedbackAudio.playProductSaved();
    setExpenseAmount(0);
    setExpenseDesc('');
    setIsExpenseModalOpen(false);
    setRefreshTick((t) => t + 1);
  };

  return (
    <div className="space-y-6">
      {/* Header and Period Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            Laporan Keuangan
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Ringkasan omzet, HPP, biaya operasional, dan laba bersih toko.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIsExpenseModalOpen(true)}
            className="skeuo-btn-secondary min-h-[38px] px-3 py-2 rounded-xl text-xs text-rose-700 dark:text-rose-300 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Catat Biaya</span>
          </button>

          <button
            type="button"
            onClick={() => ExportEngine.exportToExcel14Sheets()}
            className="skeuo-btn-secondary min-h-[38px] px-3 py-2 rounded-xl text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            <span>Excel</span>
          </button>

          <button
            type="button"
            onClick={() => ExportEngine.shareToWhatsApp()}
            className="skeuo-btn-secondary min-h-[38px] px-3 py-2 rounded-xl text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>WhatsApp</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="skeuo-btn-primary min-h-[38px] px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Cetak PDF</span>
          </button>
        </div>
      </div>

      {/* Period Tabs */}
      <div className="skeuo-well flex items-center gap-1.5 text-xs p-1 rounded-xl w-fit">
        {[
          { id: 'today', label: 'Hari Ini' },
          { id: '7days', label: '7 Hari Terakhir' },
          { id: 'month', label: 'Bulan Ini' },
          { id: 'all', label: 'Semua Waktu' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              feedbackAudio.playTap();
              setPeriod(tab.id as any);
            }}
            className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
              period === tab.id
                ? 'skeuo-btn-primary'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 4 Financial KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Omzet Penjualan */}
        <div className="glass-card p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 space-y-1.5">
          <div className="text-xs text-slate-500 font-medium">Omzet Penjualan Bersih</div>
          <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            Rp {totalRevenue.toLocaleString('id-ID')}
          </div>
          <div className="text-[11px] text-slate-400 font-mono">
            {filteredSales.length} struk transaksi selesai
          </div>
        </div>

        {/* Total HPP (Cost of Goods Sold) */}
        <div className="glass-card p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 space-y-1.5">
          <div className="text-xs text-slate-500 font-medium">Total HPP (Harga Modal)</div>
          <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-700 dark:text-slate-300">
            Rp {totalCOGS.toLocaleString('id-ID')}
          </div>
          <div className="text-[11px] text-slate-400">
            Snapshot modal saat barang terjual
          </div>
        </div>

        {/* Laba Kotor */}
        <div className="glass-card p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 space-y-1.5 bg-emerald-50/20 dark:bg-emerald-950/10">
          <div className="text-xs text-emerald-800 dark:text-emerald-300 font-medium">
            Laba Kotor (Gross Profit)
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            +Rp {grossProfit.toLocaleString('id-ID')}
          </div>
          <div className="text-[11px] text-emerald-600 font-semibold font-mono">
            Margin: {grossMarginPercent}% dari omzet
          </div>
        </div>

        {/* Valuasi Aset Stok */}
        <div className="glass-card p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 space-y-1.5">
          <div className="text-xs text-slate-500 font-medium">Valuasi Stok Fisik Gudang</div>
          <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
            Rp {currentValuation.toLocaleString('id-ID')}
          </div>
          <div className="text-[11px] text-slate-400">
            Σ (Kuantitas fisik x Harga beli)
          </div>
        </div>
      </div>

      {/* Operational Expenses & Net Profit Summary Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="glass-card p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs text-slate-500 font-medium">Biaya Operasional Periode Ini</div>
            <div className="text-xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400">
              -Rp {totalExpenses.toLocaleString('id-ID')}
            </div>
            <div className="text-[11px] text-slate-400">
              {filteredExpenses.length} catatan pengeluaran (listrik, sewa, gaji, dll)
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsExpenseModalOpen(true)}
            className="skeuo-btn-secondary px-3 py-2 rounded-xl text-xs shrink-0 cursor-pointer"
          >
            + Tambah Biaya
          </button>
        </div>

        <div className="glass-card p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 space-y-1">
          <div className="text-xs text-slate-500 font-medium">Laba Bersih Aktual (Net Profit)</div>
          <div
            className={`text-xl font-bold font-mono tabular-nums ${
              netProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {netProfit >= 0 ? '+' : '-'}Rp {Math.abs(netProfit).toLocaleString('id-ID')}
          </div>
          <div className="text-[11px] text-slate-400">
            Laba Kotor (Rp {grossProfit.toLocaleString('id-ID')}) - Biaya Operasional (Rp {totalExpenses.toLocaleString('id-ID')})
          </div>
        </div>
      </div>

      {/* Transaction List with Gross Profit Breakdown */}
      <div className="glass-card rounded-2xl border border-slate-200/80 dark:border-slate-800/80 overflow-hidden space-y-4 p-5">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-bold text-sm text-slate-900 dark:text-white">
              Rincian Transaksi & Margin Laba
            </h3>
            <p className="text-xs text-slate-500">
              Setiap baris mencatat nomor struk, total omzet, HPP modal, dan laba kotor riil
            </p>
          </div>
          <span className="text-xs text-slate-400 font-mono">
            {filteredSales.length} transaksi
          </span>
        </div>

        {filteredSales.length === 0 ? (
          <div className="py-12 text-center text-slate-400 text-xs space-y-2">
            <BarChart3 className="w-10 h-10 mx-auto opacity-30" />
            <p className="font-semibold text-slate-700 dark:text-slate-300">
              Belum ada transaksi pada periode ini
            </p>
            <p>Transaksi kasir POS akan otomatis tercatat dan dianalisis di sini.</p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200/70 dark:border-slate-800/70">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100/70 dark:bg-slate-800/70 text-slate-600 dark:text-slate-400 font-semibold border-b border-slate-200/80 dark:border-slate-800/80">
                <tr>
                  <th className="py-3 px-3.5">No. Struk</th>
                  <th className="py-3 px-3.5">Tanggal</th>
                  <th className="py-3 px-3.5">Rincian Barang</th>
                  <th className="py-3 px-3.5 text-right">Omzet</th>
                  <th className="py-3 px-3.5 text-right">HPP Modal</th>
                  <th className="py-3 px-3.5 text-right">Laba Kotor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/60 font-mono">
                {filteredSales.map((sale) => {
                  let saleCOGS = 0;
                  sale.items.forEach((it) => {
                    saleCOGS += it.costSnapshot * it.quantity;
                  });
                  const saleProfit = sale.totalAmount - saleCOGS;

                  return (
                    <tr key={sale.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-3.5 font-bold text-slate-900 dark:text-white whitespace-nowrap">
                        {sale.receiptNumber}
                      </td>
                      <td className="py-2.5 px-3.5 text-slate-500 text-[11px] whitespace-nowrap">
                        {new Date(sale.timestamp).toLocaleString('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="py-2.5 px-3.5 font-sans text-slate-700 dark:text-slate-300">
                        <div className="space-y-0.5">
                          {sale.items.map((it) => (
                            <div key={it.id} className="text-[11px]">
                              {it.nameSnapshot} x{it.quantity}
                            </div>
                          ))}
                        </div>
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-bold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                        Rp {sale.totalAmount.toLocaleString('id-ID')}
                      </td>
                      <td className="py-2.5 px-3.5 text-right text-slate-500 tabular-nums whitespace-nowrap">
                        Rp {saleCOGS.toLocaleString('id-ID')}
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-bold text-emerald-600 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                        +Rp {saleProfit.toLocaleString('id-ID')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Operational Expenses Breakdown */}
      <div className="glass-card rounded-2xl border border-slate-200/80 dark:border-slate-800/80 overflow-hidden space-y-4 p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Wallet className="w-4 h-4 text-rose-500" />
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                Catatan Biaya Operasional Toko
              </h3>
              <p className="text-xs text-slate-500">
                Pengeluaran operasional di luar pembelian stok barang dagang
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsExpenseModalOpen(true)}
            className="skeuo-btn-primary px-3 py-1.5 rounded-lg text-xs cursor-pointer"
          >
            + Catat Biaya
          </button>
        </div>

        {filteredExpenses.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400">
            Belum ada biaya operasional tercatat pada periode ini.
          </div>
        ) : (
          <div className="divide-y divide-slate-200/60 dark:divide-slate-800/60 text-xs">
            {filteredExpenses.map((exp) => (
              <div key={exp.id} className="py-2.5 flex items-center justify-between gap-4">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">{exp.description}</div>
                  <div className="text-[11px] text-slate-500">
                    {exp.category} • {exp.date}
                  </div>
                </div>
                <div className="font-mono font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                  -Rp {exp.amount.toLocaleString('id-ID')}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal Add Operational Expense */}
      {isExpenseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
          <div className="glass-card w-full max-w-md rounded-2xl shadow-2xl border border-slate-200/80 dark:border-slate-800/80 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200/60 dark:border-slate-800/60 flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                Catat Pengeluaran Operasional
              </h3>
              <button
                type="button"
                onClick={() => setIsExpenseModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddExpense} className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Kategori Pengeluaran:
                </label>
                <select
                  value={expenseCat}
                  onChange={(e) => setExpenseCat(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                >
                  <option value="Listrik & Utilitas">Listrik & Utilitas</option>
                  <option value="Sewa Tempat">Sewa Tempat</option>
                  <option value="Gaji Karyawan">Gaji Karyawan</option>
                  <option value="Transportasi & BBM">Transportasi & BBM</option>
                  <option value="Perlengkapan Toko">Perlengkapan Toko (Plastik, Kertas Struk)</option>
                  <option value="Lain-lain">Lain-lain</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nominal (Rp):
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  value={expenseAmount || ''}
                  onChange={(e) => setExpenseAmount(Math.max(0, Number(e.target.value) || 0))}
                  placeholder="Contoh: 150000"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono font-bold"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Keterangan:
                </label>
                <input
                  type="text"
                  value={expenseDesc}
                  onChange={(e) => setExpenseDesc(e.target.value)}
                  placeholder="Contoh: Token listrik toko bulan ini"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsExpenseModalOpen(false)}
                  className="skeuo-btn-secondary px-4 py-2 rounded-xl cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="skeuo-btn-primary px-4 py-2 rounded-xl cursor-pointer"
                >
                  Simpan Pengeluaran
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
