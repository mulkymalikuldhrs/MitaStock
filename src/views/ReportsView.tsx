/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import {
  BarChart3,
  FileSpreadsheet,
  Printer,
  Share2,
  Plus,
  X,
  Wallet,
  Search,
  Upload,
  PieChart,
  Workflow,
  BookOpen,
  Trash2,
  Tag,
  CheckCircle2,
} from 'lucide-react';
import { storage } from '../core/storage';
import { useTheme } from '../core/useTheme';
import { ExportEngine } from '../core/export';
import { feedbackAudio } from '../core/feedbackAudio';
import { getLocalDateKey, getLocalYearMonthKey } from '../core/dateUtils';
import { EXPENSE_CATEGORIES, getExpenseCategoryColor } from '../core/financeAnalytics';
import { MonthlyBudgetPanel } from '../components/MonthlyBudgetPanel';
import { FinanceRulesPanel } from '../components/FinanceRulesPanel';
import { ExpenseCsvImportModal } from '../components/ExpenseCsvImportModal';

type ReportsSubTab = 'ledger' | 'budget' | 'rules';

export const ReportsView: React.FC = () => {
  useTheme();
  const [subTab, setSubTab] = useState<ReportsSubTab>('ledger');
  const [period, setPeriod] = useState<'today' | '7days' | 'month' | 'all'>('month');
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [isCsvModalOpen, setIsCsvModalOpen] = useState(false);

  // Add Expense form state
  const [expenseCat, setExpenseCat] = useState('Listrik & Utilitas');
  const [expenseAmount, setExpenseAmount] = useState<number>(0);
  const [expenseDesc, setExpenseDesc] = useState('');
  const [expenseTagsRaw, setExpenseTagsRaw] = useState('');

  // Maybe Finance Transaction Filter & Bulk Select state
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [amountOp, setAmountOp] = useState<'all' | 'gt' | 'lt'>('all');
  const [amountVal, setAmountVal] = useState<string>('');
  const [selectedExpenseIds, setSelectedExpenseIds] = useState<string[]>([]);
  const [bulkCategory, setBulkCategory] = useState<string>('Listrik & Utilitas');
  const [ledgerNotice, setLedgerNotice] = useState<string>('');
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
  const periodExpenses = useMemo(() => {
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

  // Additional Maybe Finance filters (Search, Category, Amount threshold)
  const visibleExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const amtFilterNum = Number(amountVal);
    return periodExpenses.filter((e) => {
      if (categoryFilter !== 'ALL' && e.category !== categoryFilter) return false;
      if (q) {
        const hay = `${e.description} ${e.category} ${(e.tags || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (amountOp !== 'all' && Number.isFinite(amtFilterNum) && amountVal.trim() !== '') {
        if (amountOp === 'gt' && e.amount <= amtFilterNum) return false;
        if (amountOp === 'lt' && e.amount >= amtFilterNum) return false;
      }
      return true;
    });
  }, [periodExpenses, searchQuery, categoryFilter, amountOp, amountVal]);

  const totalExpenses = useMemo(() => {
    return periodExpenses.reduce((acc, e) => acc + e.amount, 0);
  }, [periodExpenses]);

  const netProfit = grossProfit - totalExpenses;

  const availableCategories = useMemo(() => {
    const set = new Set<string>(EXPENSE_CATEGORIES.map((c) => c.name));
    expenses.forEach((e) => {
      if (e.category) set.add(e.category);
    });
    return Array.from(set);
  }, [expenses]);

  const handleAddExpense = (e: React.FormEvent) => {
    e.preventDefault();
    if (expenseAmount <= 0) return;

    const tags = expenseTagsRaw
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    storage.recordExpense({
      category: expenseCat,
      amount: expenseAmount,
      description: expenseDesc.trim() || expenseCat,
      date: getLocalDateKey(new Date(), tz),
      tags: tags.length > 0 ? tags : undefined,
    });

    feedbackAudio.playProductSaved();
    setExpenseAmount(0);
    setExpenseDesc('');
    setExpenseTagsRaw('');
    setIsExpenseModalOpen(false);
    setRefreshTick((t) => t + 1);
  };

  const toggleSelectAllVisible = () => {
    const visibleIds = visibleExpenses.map((e) => e.id);
    const allSelected =
      visibleIds.length > 0 && visibleIds.every((id) => selectedExpenseIds.includes(id));
    if (allSelected) {
      setSelectedExpenseIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedExpenseIds(Array.from(new Set([...selectedExpenseIds, ...visibleIds])));
    }
  };

  const toggleExpenseRow = (id: string) => {
    setSelectedExpenseIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleBulkCategoryApply = () => {
    if (selectedExpenseIds.length === 0) return;
    const count = storage.bulkUpdateExpenses(selectedExpenseIds, { category: bulkCategory });
    feedbackAudio.playProductSaved();
    setLedgerNotice(`${count} catatan biaya diubah ke kategori "${bulkCategory}".`);
    setSelectedExpenseIds([]);
    setRefreshTick((t) => t + 1);
  };

  const handleBulkDeleteApply = () => {
    if (selectedExpenseIds.length === 0) return;
    const count = storage.bulkDeleteExpenses(selectedExpenseIds);
    feedbackAudio.playTap();
    setLedgerNotice(`${count} catatan biaya berhasil dihapus.`);
    setSelectedExpenseIds([]);
    setRefreshTick((t) => t + 1);
  };

  return (
    <div className="space-y-6 pb-20">
      {/* Header & Top Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            Laporan &amp; Keuangan Toko
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Buku kas, omzet, HPP, anggaran bulanan, impor mutasi CSV, dan aturan otomatis.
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
            onClick={() => setIsCsvModalOpen(true)}
            className="skeuo-btn-secondary min-h-[38px] px-3 py-2 rounded-xl text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-sky-600" />
            <span>Impor CSV</span>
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

      {/* Maybe Finance Module Switcher: Ledger | Monthly Budget | Automated Rules */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="skeuo-well inline-flex items-center gap-1 p-1 rounded-xl text-xs">
          {(
            [
              { id: 'ledger', label: 'Buku Kas & Transaksi', icon: BookOpen },
              { id: 'budget', label: 'Anggaran Bulanan', icon: PieChart },
              { id: 'rules', label: 'Aturan Otomatis', icon: Workflow },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  feedbackAudio.playTap();
                  setSubTab(tab.id);
                }}
                className={`px-3.5 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'skeuo-btn-primary'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {subTab === 'ledger' && (
          <div className="skeuo-well flex items-center gap-1.5 text-xs p-1 rounded-xl w-fit">
            {[
              { id: 'today', label: 'Hari Ini' },
              { id: '7days', label: '7 Hari' },
              { id: 'month', label: 'Bulan Ini' },
              { id: 'all', label: 'Semua' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  feedbackAudio.playTap();
                  setPeriod(tab.id as any);
                }}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  period === tab.id
                    ? 'skeuo-btn-primary'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {ledgerNotice && (
        <div className="glass-card p-3.5 rounded-xl border-emerald-500/40 flex items-center justify-between gap-2 text-xs text-emerald-700 dark:text-emerald-300 font-semibold">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{ledgerNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setLedgerNotice('')}
            className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* SUB-TAB 2: MONTHLY BUDGET */}
      {subTab === 'budget' && (
        <MonthlyBudgetPanel
          expenses={expenses}
          timezone={tz}
          onChanged={() => setRefreshTick((t) => t + 1)}
        />
      )}

      {/* SUB-TAB 3: AUTOMATED FINANCE RULES */}
      {subTab === 'rules' && (
        <FinanceRulesPanel
          expenses={expenses}
          onApplied={() => setRefreshTick((t) => t + 1)}
        />
      )}

      {/* SUB-TAB 1: LEDGER & FINANCIAL STATEMENTS */}
      {subTab === 'ledger' && (
        <div className="space-y-6">
          {/* Maybe-style 3-Column Hairline Ledger Summary Bar */}
          <div className="glass-card rounded-2xl p-4 sm:p-5">
            <div className="grid grid-cols-1 md:grid-cols-3 md:divide-x divide-y md:divide-y-0 divide-slate-200/70 dark:divide-slate-800/70">
              <div className="pb-3 md:pb-0 md:pr-5">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Aktivitas Buku Kas
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                  {filteredSales.length + periodExpenses.length} catatan
                </div>
                <div className="text-[11px] text-slate-400">
                  {filteredSales.length} struk masuk · {periodExpenses.length} biaya keluar
                </div>
              </div>

              <div className="py-3 md:py-0 md:px-5">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Pemasukan Kotor (Kasir)
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
                  +Rp {totalRevenue.toLocaleString('id-ID')}
                </div>
                <div className="text-[11px] text-slate-400">
                  Margin kotor {grossMarginPercent}% setelah HPP
                </div>
              </div>

              <div className="pt-3 md:pt-0 md:pl-5">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Laba Bersih Aktual
                </div>
                <div
                  className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${
                    netProfit >= 0
                      ? 'text-slate-900 dark:text-white'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {netProfit >= 0 ? '+' : '-'}Rp {Math.abs(netProfit).toLocaleString('id-ID')}
                </div>
                <div className="text-[11px] text-slate-400">
                  Setelah dikurangi HPP &amp; Rp {totalExpenses.toLocaleString('id-ID')} biaya
                </div>
              </div>
            </div>
          </div>

          {/* 4 Financial KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="glass-card p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 space-y-1.5">
              <div className="text-xs text-slate-500 font-medium">Omzet Penjualan Bersih</div>
              <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                Rp {totalRevenue.toLocaleString('id-ID')}
              </div>
              <div className="text-[11px] text-slate-400 font-mono">
                {filteredSales.length} struk transaksi selesai
              </div>
            </div>

            <div className="glass-card p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 space-y-1.5">
              <div className="text-xs text-slate-500 font-medium">Total HPP (Harga Modal)</div>
              <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-700 dark:text-slate-300">
                Rp {totalCOGS.toLocaleString('id-ID')}
              </div>
              <div className="text-[11px] text-slate-400">Snapshot modal saat barang terjual</div>
            </div>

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

            <div className="glass-card p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 space-y-1.5">
              <div className="text-xs text-slate-500 font-medium">Valuasi Stok Fisik Gudang</div>
              <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
                Rp {currentValuation.toLocaleString('id-ID')}
              </div>
              <div className="text-[11px] text-slate-400">Σ (Kuantitas fisik x Harga beli)</div>
            </div>
          </div>

          {/* Operational Expenses with Maybe-style Filters & Multi-Select Bulk Action Bar */}
          <div className="glass-card rounded-2xl border border-slate-200/80 dark:border-slate-800/80 overflow-hidden space-y-4 p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Wallet className="w-4 h-4 text-rose-500" />
                <div>
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                    Catatan Biaya Operasional Toko
                  </h3>
                  <p className="text-xs text-slate-500">
                    Centang beberapa baris untuk edit kategori massal atau hapus sekaligus
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsCsvModalOpen(true)}
                  className="skeuo-btn-secondary px-3 py-1.5 rounded-lg text-xs cursor-pointer"
                >
                  Impor CSV
                </button>
                <button
                  type="button"
                  onClick={() => setIsExpenseModalOpen(true)}
                  className="skeuo-btn-primary px-3 py-1.5 rounded-lg text-xs cursor-pointer"
                >
                  + Catat Biaya
                </button>
              </div>
            </div>

            {/* Maybe-style Search & Filter Bar */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs">
              <div className="sm:col-span-5 relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari deskripsi, kategori, atau tag..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                />
              </div>

              <div className="sm:col-span-4">
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                >
                  <option value="ALL">Semua Kategori Biaya</option>
                  {availableCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-3 flex items-center gap-1.5">
                <select
                  value={amountOp}
                  onChange={(e) => setAmountOp(e.target.value as 'all' | 'gt' | 'lt')}
                  className="px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                >
                  <option value="all">Nominal</option>
                  <option value="gt">&gt; Lebih</option>
                  <option value="lt">&lt; Kurang</option>
                </select>
                {amountOp !== 'all' && (
                  <input
                    type="number"
                    min="0"
                    value={amountVal}
                    onChange={(e) => setAmountVal(e.target.value)}
                    placeholder="Rp..."
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono"
                  />
                )}
              </div>
            </div>

            {visibleExpenses.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Tidak ada biaya operasional yang cocok pada filter ini.
              </div>
            ) : (
              <div className="space-y-1">
                {/* Select All Row */}
                <div className="px-2 py-1.5 flex items-center justify-between text-[11px] text-slate-500 border-b border-slate-200/60 dark:border-slate-800/60">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={
                        visibleExpenses.length > 0 &&
                        visibleExpenses.every((e) => selectedExpenseIds.includes(e.id))
                      }
                      onChange={toggleSelectAllVisible}
                      className="rounded border-slate-300 dark:border-slate-600 accent-emerald-600"
                    />
                    <span>Pilih semua ({visibleExpenses.length} baris)</span>
                  </label>
                  <span className="font-mono tabular-nums">
                    Total terfilter: Rp{' '}
                    {visibleExpenses.reduce((s, e) => s + e.amount, 0).toLocaleString('id-ID')}
                  </span>
                </div>

                <div className="divide-y divide-slate-200/60 dark:divide-slate-800/60 text-xs">
                  {visibleExpenses.map((exp) => {
                    const checked = selectedExpenseIds.includes(exp.id);
                    const dotColor = getExpenseCategoryColor(exp.category);
                    return (
                      <div
                        key={exp.id}
                        className={`py-2.5 px-2 flex items-center justify-between gap-3 rounded-lg transition-colors ${
                          checked ? 'bg-emerald-500/8' : ''
                        }`}
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleExpenseRow(exp.id)}
                            className="mt-1 rounded border-slate-300 dark:border-slate-600 accent-emerald-600 cursor-pointer"
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 dark:text-white truncate">
                              {exp.description}
                            </div>
                            <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: dotColor }}
                              />
                              <span>{exp.category}</span>
                              <span>·</span>
                              <span className="font-mono">{exp.date}</span>
                              {exp.tags && exp.tags.length > 0 && (
                                <>
                                  <span>·</span>
                                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-mono">
                                    <Tag className="w-3 h-3" />
                                    {exp.tags.join(', ')}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="font-mono font-bold text-rose-600 dark:text-rose-400 tabular-nums whitespace-nowrap shrink-0">
                          -Rp {exp.amount.toLocaleString('id-ID')}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Transaction List with Gross Profit Breakdown */}
          <div className="glass-card rounded-2xl border border-slate-200/80 dark:border-slate-800/80 overflow-hidden space-y-4 p-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                  Rincian Transaksi &amp; Margin Laba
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
        </div>
      )}

      {/* Maybe-style Floating Bulk Selection Bar */}
      {selectedExpenseIds.length > 0 && subTab === 'ledger' && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-40 w-[94%] max-w-xl rounded-2xl bg-slate-900 text-white shadow-2xl border border-white/15 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="font-semibold flex items-center gap-2">
            <span className="font-mono font-bold text-emerald-400">
              {selectedExpenseIds.length} dipilih
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={bulkCategory}
              onChange={(e) => setBulkCategory(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-white text-xs"
            >
              {availableCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleBulkCategoryApply}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
            >
              Terapkan Kategori
            </button>
            <button
              type="button"
              onClick={handleBulkDeleteApply}
              className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Hapus</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedExpenseIds([])}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
            >
              Batal
            </button>
          </div>
        </div>
      )}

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
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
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
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name}
                    </option>
                  ))}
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
                  placeholder="Contoh: Token listrik PLN toko bulan ini"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Tag Label (Opsional, pisahkan koma):
                </label>
                <input
                  type="text"
                  value={expenseTagsRaw}
                  onChange={(e) => setExpenseTagsRaw(e.target.value)}
                  placeholder="Contoh: rutin, bulanan"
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

      {/* Modal CSV Import */}
      <ExpenseCsvImportModal
        isOpen={isCsvModalOpen}
        onClose={() => setIsCsvModalOpen(false)}
        onImported={(res) => {
          setLedgerNotice(
            `Berhasil mengimpor ${res.importedCount} catatan biaya (${res.ruleMatchedCount} dikategorikan otomatis oleh aturan).`
          );
          setRefreshTick((t) => t + 1);
        }}
      />
    </div>
  );
};
