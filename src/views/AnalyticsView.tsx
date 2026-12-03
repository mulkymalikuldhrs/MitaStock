/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  LineChart,
  BarChart3,
  ArrowLeftRight,
  CalendarRange,
  Plus,
  CheckCircle2,
  TrendingUp,
  TrendingDown,
  Package,
  ArrowRight,
  GitFork,
} from 'lucide-react';
import { storage } from '../core/storage';
import { useTheme } from '../core/useTheme';
import { DashboardWidgetConfig } from '../types';
import { feedbackAudio } from '../core/feedbackAudio';
import { getLocalDateKey, getLocalYearMonthKey } from '../core/dateUtils';
import {
  buildCashflowSankeyData,
  buildStoreBalanceSheet,
  CashflowPeriod,
} from '../core/financeAnalytics';
import { CashflowSankeyChart } from '../components/CashflowSankeyChart';
import { BalanceSheetPanel } from '../components/BalanceSheetPanel';

interface AnalyticsViewProps {
  onNavigate?: (tab: any) => void;
  onRefresh?: () => void;
  refreshTrigger?: number;
}

type AnalyticsMode = 'trend' | 'product-compare' | 'period-compare' | 'cashflow-balance';
type TrendRange = 'today' | '7days' | '30days' | '12months';
type PeriodCompareUnit = 'day' | 'week' | 'month' | 'year';

interface ProductMetrics {
  id: string;
  name: string;
  sku: string;
  unit: string;
  qtySold: number;
  revenue: number;
  cogs: number;
  profit: number;
  marginPct: number;
  currentStock: number;
}

interface PeriodBucketStats {
  label: string;
  revenue: number;
  cogs: number;
  profit: number;
  orders: number;
  itemsSold: number;
}

const COMPARE_COLORS = ['var(--primary-color)', '#0284c7', '#d97706', '#7c3aed'];

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ onNavigate, onRefresh, refreshTrigger }) => {
  useTheme();
  const [mode, setMode] = useState<AnalyticsMode>('trend');
  const [trendRange, setTrendRange] = useState<TrendRange>('7days');
  const [periodUnit, setPeriodUnit] = useState<PeriodCompareUnit>('month');
  const [cashflowPeriod, setCashflowPeriod] = useState<CashflowPeriod>('month');
  const [localTick, setLocalTick] = useState(0);
  const [pinNotice, setPinNotice] = useState<string>('');

  const products = storage.getProducts();
  const sales = storage.getSales();
  const purchases = storage.getPurchases();
  const expenses = storage.getExpenses();
  const financeAccounts = storage.getFinanceAccounts();
  const settings = storage.getSettings();
  const tz = settings.timezone;

  const sankeyData = useMemo(() => {
    void localTick;
    return buildCashflowSankeyData({
      sales,
      expenses,
      period: cashflowPeriod,
      timezone: tz,
    });
  }, [sales, expenses, cashflowPeriod, tz, localTick, refreshTrigger]);

  const balanceSheetData = useMemo(() => {
    void localTick;
    return buildStoreBalanceSheet({
      products,
      sales,
      purchases,
      expenses,
      accounts: financeAccounts,
    });
  }, [products, sales, purchases, expenses, financeAccounts, localTick, refreshTrigger]);

  const activeProducts = useMemo(
    () => products.filter((p) => p.status === 'active'),
    [products, refreshTrigger]
  );

  // Default pick up to 3 top products & stay synchronized if catalog mutates
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>(() =>
    activeProducts.slice(0, 3).map((p) => p.id)
  );

  useEffect(() => {
    const activeSet = new Set(activeProducts.map((p) => p.id));
    setSelectedProductIds((prev) => {
      const stillValid = prev.filter((id) => activeSet.has(id));
      if (stillValid.length > 0) return stillValid;
      return activeProducts.slice(0, 3).map((p) => p.id);
    });
  }, [activeProducts]);

  const toggleProductSelection = (productId: string) => {
    feedbackAudio.playTap();
    setSelectedProductIds((prev) => {
      if (prev.includes(productId)) {
        return prev.length > 1 ? prev.filter((id) => id !== productId) : prev;
      }
      if (prev.length >= 4) {
        return [...prev.slice(1), productId];
      }
      return [...prev, productId];
    });
  };

  // --- 1. TREND DATA ---
  const trendData = useMemo(() => {
    const now = new Date();
    const completed = sales.filter((s) => s.status === 'COMPLETED');

    if (trendRange === '12months') {
      const rows: { label: string; revenue: number; profit: number; orders: number }[] = [];
      for (let i = 11; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const ym = getLocalYearMonthKey(d, tz);
        const label = d.toLocaleDateString('id-ID', { month: 'short' });
        let rev = 0;
        let cost = 0;
        let orders = 0;
        completed.forEach((s) => {
          if (getLocalYearMonthKey(s.timestamp, tz) === ym) {
            rev += s.totalAmount;
            orders += 1;
            s.items.forEach((it) => {
              cost += it.costSnapshot * it.quantity;
            });
          }
        });
        rows.push({ label, revenue: rev, profit: rev - cost, orders });
      }
      return rows;
    }

    const days = trendRange === 'today' ? 1 : trendRange === '7days' ? 7 : 30;
    const rows: { label: string; revenue: number; profit: number; orders: number }[] = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const dayKey = getLocalDateKey(d, tz);
      const label = days === 1 ? 'Hari Ini' : `${d.getDate()}/${d.getMonth() + 1}`;
      let rev = 0;
      let cost = 0;
      let orders = 0;
      completed.forEach((s) => {
        if (getLocalDateKey(s.timestamp, tz) === dayKey) {
          rev += s.totalAmount;
          orders += 1;
          s.items.forEach((it) => {
            cost += it.costSnapshot * it.quantity;
          });
        }
      });
      rows.push({ label, revenue: rev, profit: rev - cost, orders });
    }
    return rows;
  }, [sales, trendRange, tz]);

  const trendSummary = useMemo(() => {
    const totalRev = trendData.reduce((a, b) => a + b.revenue, 0);
    const totalProfit = trendData.reduce((a, b) => a + b.profit, 0);
    const totalOrders = trendData.reduce((a, b) => a + b.orders, 0);
    const marginPct = totalRev > 0 ? ((totalProfit / totalRev) * 100).toFixed(1) : '0.0';
    return { totalRev, totalProfit, totalOrders, marginPct };
  }, [trendData]);

  // --- 2. PRODUCT-TO-PRODUCT COMPARISON ---
  const allProductMetrics = useMemo<ProductMetrics[]>(() => {
    const completed = sales.filter((s) => s.status === 'COMPLETED');
    const byId = new Map<string, { qty: number; rev: number; cogs: number }>();

    completed.forEach((s) => {
      s.items.forEach((it) => {
        const cur = byId.get(it.productId) || { qty: 0, rev: 0, cogs: 0 };
        cur.qty += it.quantity;
        cur.rev += it.total;
        cur.cogs += it.costSnapshot * it.quantity;
        byId.set(it.productId, cur);
      });
    });

    return activeProducts.map((p) => {
      const m = byId.get(p.id) || { qty: 0, rev: 0, cogs: 0 };
      const profit = m.rev - m.cogs;
      const estimatedUnitMargin =
        p.sellingPrice > 0 ? ((p.sellingPrice - p.costPrice) / p.sellingPrice) * 100 : 0;
      const marginPct = m.rev > 0 ? (profit / m.rev) * 100 : estimatedUnitMargin;
      return {
        id: p.id,
        name: p.name,
        sku: p.sku,
        unit: p.unit,
        qtySold: m.qty,
        revenue: m.rev,
        cogs: m.cogs,
        profit,
        marginPct,
        currentStock: p.currentStock,
      };
    });
  }, [activeProducts, sales]);

  const comparedProducts = useMemo(() => {
    const valid = allProductMetrics.filter((p) => selectedProductIds.includes(p.id));
    return valid.length > 0 ? valid : allProductMetrics.slice(0, 3);
  }, [allProductMetrics, selectedProductIds]);

  // --- 3. PERIOD-TO-PERIOD COMPARISON (DAY / WEEK / MONTH / YEAR) ---
  const periodComparison = useMemo<{
    current: PeriodBucketStats;
    previous: PeriodBucketStats;
    revenueDeltaPct: number;
    profitDeltaPct: number;
  }>(() => {
    const now = new Date();
    const completed = sales.filter((s) => s.status === 'COMPLETED');

    const computeRange = (startMs: number, endMs: number, label: string): PeriodBucketStats => {
      let revenue = 0;
      let cogs = 0;
      let orders = 0;
      let itemsSold = 0;
      completed.forEach((s) => {
        const t = new Date(s.timestamp).getTime();
        if (t >= startMs && t < endMs) {
          revenue += s.totalAmount;
          orders += 1;
          s.items.forEach((it) => {
            cogs += it.costSnapshot * it.quantity;
            itemsSold += it.quantity;
          });
        }
      });
      return {
        label,
        revenue,
        cogs,
        profit: revenue - cogs,
        orders,
        itemsSold,
      };
    };

    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const dayMs = 24 * 3600 * 1000;

    let current: PeriodBucketStats;
    let previous: PeriodBucketStats;

    if (periodUnit === 'day') {
      current = computeRange(startOfToday, startOfToday + dayMs, 'Hari Ini');
      previous = computeRange(startOfToday - dayMs, startOfToday, 'Kemarin');
    } else if (periodUnit === 'week') {
      const endCur = startOfToday + dayMs;
      const startCur = endCur - 7 * dayMs;
      current = computeRange(startCur, endCur, '7 Hari Ini');
      previous = computeRange(startCur - 7 * dayMs, startCur, '7 Hari Lalu');
    } else if (periodUnit === 'month') {
      const startCur = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
      const startNext = new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime();
      const startPrev = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
      current = computeRange(startCur, startNext, 'Bulan Ini');
      previous = computeRange(startPrev, startCur, 'Bulan Lalu');
    } else {
      const startCur = new Date(now.getFullYear(), 0, 1).getTime();
      const startNext = new Date(now.getFullYear() + 1, 0, 1).getTime();
      const startPrev = new Date(now.getFullYear() - 1, 0, 1).getTime();
      current = computeRange(startCur, startNext, `Tahun ${now.getFullYear()}`);
      previous = computeRange(startPrev, startCur, `Tahun ${now.getFullYear() - 1}`);
    }

    const calcDelta = (curVal: number, prevVal: number) => {
      if (prevVal === 0) return curVal > 0 ? 100 : 0;
      return ((curVal - prevVal) / prevVal) * 100;
    };

    return {
      current,
      previous,
      revenueDeltaPct: calcDelta(current.revenue, previous.revenue),
      profitDeltaPct: calcDelta(current.profit, previous.profit),
    };
  }, [sales, periodUnit]);

  // --- PIN ADD-ON WIDGET TO DASHBOARD ---
  const handlePinWidget = (
    widgetMode: 'revenue-trend' | 'product-compare' | 'period-compare' | 'cashflow-sankey'
  ) => {
    const existing = settings.dashboardWidgets || [];
    const maxOrder = existing.reduce((m, w) => Math.max(m, w.order), 0);

    const newWidget: DashboardWidgetConfig = {
      id: `widget-addon-${widgetMode}-${Date.now()}`,
      kind: 'addon-chart',
      title:
        widgetMode === 'revenue-trend'
          ? 'Widget Tren Penjualan'
          : widgetMode === 'product-compare'
          ? 'Widget Komparasi Produk'
          : widgetMode === 'cashflow-sankey'
          ? 'Diagram Aliran Kas Toko'
          : `Widget Komparasi (${periodComparison.current.label} vs ${periodComparison.previous.label})`,
      enabled: true,
      size: widgetMode === 'cashflow-sankey' ? 'full' : 'wide',
      shape: 'classic',
      order: maxOrder + 1,
      chartConfig: {
        mode: widgetMode,
        productIds: widgetMode === 'product-compare' ? comparedProducts.map((p) => p.id) : undefined,
        periodUnit: widgetMode === 'period-compare' ? periodUnit : undefined,
      },
    };

    storage.saveSettings({
      dashboardWidgets: [...existing, newWidget],
    });
    feedbackAudio.playProductSaved();
    setPinNotice(`Widget "${newWidget.title}" berhasil dipasang di Beranda Toko!`);
    onRefresh?.();
  };

  const maxTrendRev = Math.max(...trendData.map((d) => d.revenue), 50000);
  const maxCompareRev = Math.max(...comparedProducts.map((p) => p.revenue), 50000);
  const maxPeriodRev = Math.max(
    periodComparison.current.revenue,
    periodComparison.previous.revenue,
    50000
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            Grafik &amp; Analitik
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pantau tren omzet, bandingkan performa barang, atau ukur pertumbuhan periode.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {(
            [
              { id: 'trend', label: 'Tren Omzet', icon: BarChart3 },
              { id: 'cashflow-balance', label: 'Arus Kas & Neraca', icon: GitFork },
              { id: 'product-compare', label: 'Barang vs Barang', icon: ArrowLeftRight },
              { id: 'period-compare', label: 'Komparasi Periode', icon: CalendarRange },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  feedbackAudio.playTap();
                  setMode(tab.id);
                }}
                className={`min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  active ? 'skeuo-btn-primary' : 'skeuo-btn-secondary'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {pinNotice && (
        <div className="glass-card p-3.5 rounded-xl border-emerald-500/40 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-semibold">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{pinNotice}</span>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="skeuo-btn-primary px-3 py-1 rounded-lg text-[11px] flex items-center gap-1 cursor-pointer"
            >
              <span>Lihat di Beranda</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>
      )}

      {/* MODE 1: REVENUE & PROFIT TREND */}
      {mode === 'trend' && (
        <div className="glass-card p-5 rounded-2xl space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200/60 dark:border-slate-800/60">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Grafik Tren Omzet &amp; Laba Kotor
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Dihitung real-time dari transaksi kasir yang selesai
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 rounded-xl skeuo-well text-xs">
                {(
                  [
                    { id: 'today', label: 'Hari Ini' },
                    { id: '7days', label: '7 Hari' },
                    { id: '30days', label: '30 Hari' },
                    { id: '12months', label: '12 Bulan' },
                  ] as const
                ).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      feedbackAudio.playTap();
                      setTrendRange(r.id);
                    }}
                    className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                      trendRange === r.id
                        ? 'skeuo-btn-primary'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => handlePinWidget('revenue-trend')}
                className="skeuo-btn-secondary px-3 py-1.5 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-emerald-600" />
                <span>Pasang Widget ke Beranda</span>
              </button>
            </div>
          </div>

          {/* Summary Gauges */}
          <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/70 dark:divide-slate-800/70 border border-slate-200/70 dark:border-slate-800/70 rounded-xl">
            <div className="p-3.5">
              <div className="text-[11px] text-slate-500">Total Omzet Periode</div>
              <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                Rp {trendSummary.totalRev.toLocaleString('id-ID')}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] text-slate-500">Total Laba Kotor</div>
              <div className="text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                +Rp {trendSummary.totalProfit.toLocaleString('id-ID')}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] text-slate-500">Margin Rata-rata &amp; Struk</div>
              <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                {trendSummary.marginPct}% · {trendSummary.totalOrders} struk
              </div>
            </div>
          </div>

          {/* SVG Interactive Bar Chart */}
          <div className="skeuo-well p-4 rounded-2xl overflow-x-auto">
            <svg
              viewBox={`0 0 ${Math.max(trendData.length * 46, 360)} 210`}
              className="w-full min-w-[360px] h-56"
              role="img"
              aria-label="Grafik Tren Omzet dan Laba"
            >
              {[0.25, 0.5, 0.75, 1].map((step) => {
                const y = 175 - step * 145;
                return (
                  <line
                    key={step}
                    x1={10}
                    x2={Math.max(trendData.length * 46, 360) - 10}
                    y1={y}
                    y2={y}
                    stroke="currentColor"
                    strokeOpacity={0.12}
                    strokeDasharray="3 3"
                  />
                );
              })}

              {trendData.map((d, idx) => {
                const slotWidth = Math.max(trendData.length * 46, 360) / trendData.length;
                const barW = Math.min(24, Math.max(10, slotWidth * 0.56));
                const x = idx * slotWidth + (slotWidth - barW) / 2;
                const revH = Math.max((d.revenue / maxTrendRev) * 145, d.revenue > 0 ? 8 : 3);
                const profH = Math.max((Math.max(0, d.profit) / maxTrendRev) * 145, 0);

                return (
                  <g key={d.label + idx}>
                    <title>
                      {`${d.label}: Omzet Rp ${d.revenue.toLocaleString('id-ID')} | Laba Rp ${d.profit.toLocaleString('id-ID')}`}
                    </title>
                    <rect
                      x={x}
                      y={175 - revH}
                      width={barW}
                      height={revH}
                      rx={4}
                      fill="#94a3b8"
                      fillOpacity={0.55}
                    />
                    <rect
                      x={x}
                      y={175 - profH}
                      width={barW}
                      height={profH}
                      rx={4}
                      fill="var(--primary-color)"
                    />
                    {(trendData.length <= 14 || idx % 3 === 0) && (
                      <text
                        x={x + barW / 2}
                        y={195}
                        textAnchor="middle"
                        fontSize="10"
                        fill="currentColor"
                        opacity={0.7}
                      >
                        {d.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
            <div className="flex items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-slate-200/60 dark:border-slate-700/60">
              <div className="flex items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-xs bg-slate-400" />
                  <span>Total Omzet</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-xs bg-emerald-600" />
                  <span>Laba Kotor</span>
                </span>
              </div>
              <span className="font-mono">Arahkan kursor / ketuk batang untuk detail</span>
            </div>
          </div>
        </div>
      )}

      {/* MODE 2: PRODUCT-TO-PRODUCT COMPARISON */}
      {mode === 'product-compare' && (
        <div className="glass-card p-5 rounded-2xl space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200/60 dark:border-slate-800/60">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Komparasi Barang ke Barang (Pilih 1–4 Produk)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Bandingkan qty terjual, omzet, modal HPP, laba kotor, dan sisa stok secara berdampingan
              </p>
            </div>
            <button
              type="button"
              onClick={() => handlePinWidget('product-compare')}
              className="skeuo-btn-secondary px-3 py-1.5 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5 text-emerald-600" />
              <span>Pasang Widget ke Beranda</span>
            </button>
          </div>

          {/* Product Picker Chips */}
          <div className="skeuo-well p-3.5 rounded-xl space-y-2">
            <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <Package className="w-3.5 h-3.5 text-emerald-600" />
              <span>Pilih Produk untuk Dibandingkan (maks. 4 produk):</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {activeProducts.map((p) => {
                const idx = selectedProductIds.indexOf(p.id);
                const selected = idx !== -1;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => toggleProductSelection(p.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                      selected ? 'skeuo-btn-primary' : 'skeuo-btn-secondary'
                    }`}
                  >
                    {selected && (
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-white/70 shrink-0"
                        style={{ backgroundColor: COMPARE_COLORS[idx % COMPARE_COLORS.length] }}
                      />
                    )}
                    <span className="truncate max-w-[180px]">{p.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Side-by-side Normalized Bars */}
          <div className="skeuo-well p-4 rounded-2xl space-y-4">
            {comparedProducts.map((item, idx) => {
              const revPct = maxCompareRev > 0 ? Math.max((item.revenue / maxCompareRev) * 100, item.revenue > 0 ? 5 : 2) : 2;
              const color = COMPARE_COLORS[idx % COMPARE_COLORS.length];
              return (
                <div key={item.id} className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: color }}
                      />
                      <span>{item.name}</span>
                      <span className="text-[10px] font-mono text-slate-400">({item.sku})</span>
                    </div>
                    <div className="font-mono tabular-nums text-xs font-semibold text-slate-700 dark:text-slate-200">
                      {item.qtySold} {item.unit} terjual · Omzet Rp {item.revenue.toLocaleString('id-ID')}
                    </div>
                  </div>
                  <div className="w-full h-3.5 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden shadow-inner">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${revPct}%`, backgroundColor: color }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono">
                    <span>Laba Kotor: +Rp {item.profit.toLocaleString('id-ID')} ({item.marginPct.toFixed(1)}%)</span>
                    <span>Sisa Stok: {item.currentStock} {item.unit}</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Comparison Table */}
          <div className="overflow-x-auto skeuo-well rounded-xl p-2">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200/70 dark:border-slate-700/70 text-slate-500">
                  <th className="py-2 px-3">Produk</th>
                  <th className="py-2 px-3 text-right">Terjual</th>
                  <th className="py-2 px-3 text-right">Omzet</th>
                  <th className="py-2 px-3 text-right">Modal HPP</th>
                  <th className="py-2 px-3 text-right">Laba Kotor</th>
                  <th className="py-2 px-3 text-right">Margin</th>
                  <th className="py-2 px-3 text-right">Stok</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/50 dark:divide-slate-800/50 font-mono tabular-nums">
                {comparedProducts.map((item) => (
                  <tr key={item.id}>
                    <td className="py-2.5 px-3 font-sans font-bold text-slate-900 dark:text-white">
                      {item.name}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {item.qtySold} {item.unit}
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold">
                      Rp {item.revenue.toLocaleString('id-ID')}
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-500">
                      Rp {item.cogs.toLocaleString('id-ID')}
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold text-emerald-700 dark:text-emerald-400">
                      +Rp {item.profit.toLocaleString('id-ID')}
                    </td>
                    <td className="py-2.5 px-3 text-right">{item.marginPct.toFixed(1)}%</td>
                    <td className="py-2.5 px-3 text-right">
                      {item.currentStock} {item.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODE 3: PERIOD-TO-PERIOD COMPARISON */}
      {mode === 'period-compare' && (
        <div className="glass-card p-5 rounded-2xl space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200/60 dark:border-slate-800/60">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Komparasi Periode (Hari / Minggu / Bulan / Tahun)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Ukur pertumbuhan omzet, laba kotor, struk, dan barang terjual terhadap periode sebelumnya
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 rounded-xl skeuo-well text-xs">
                {(
                  [
                    { id: 'day', label: 'Hari vs Kemarin' },
                    { id: 'week', label: 'Minggu vs Lalu' },
                    { id: 'month', label: 'Bulan vs Lalu' },
                    { id: 'year', label: 'Tahun vs Lalu' },
                  ] as const
                ).map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => {
                      feedbackAudio.playTap();
                      setPeriodUnit(u.id);
                    }}
                    className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                      periodUnit === u.id
                        ? 'skeuo-btn-primary'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {u.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => handlePinWidget('period-compare')}
                className="skeuo-btn-secondary px-3 py-1.5 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-emerald-600" />
                <span>Pasang Widget ke Beranda</span>
              </button>
            </div>
          </div>

          {/* Delta KPI Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200/70 dark:divide-slate-800/70 border border-slate-200/70 dark:border-slate-800/70 rounded-xl">
            <div className="p-4 space-y-1">
              <div className="text-xs text-slate-500 font-medium">{periodComparison.current.label}</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                Rp {periodComparison.current.revenue.toLocaleString('id-ID')}
              </div>
              <div className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
                Laba: +Rp {periodComparison.current.profit.toLocaleString('id-ID')} · {periodComparison.current.orders} struk
              </div>
            </div>

            <div className="p-4 space-y-1">
              <div className="text-xs text-slate-500 font-medium">{periodComparison.previous.label}</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-700 dark:text-slate-200">
                Rp {periodComparison.previous.revenue.toLocaleString('id-ID')}
              </div>
              <div className="text-[11px] font-mono text-slate-500">
                Laba: +Rp {periodComparison.previous.profit.toLocaleString('id-ID')} · {periodComparison.previous.orders} struk
              </div>
            </div>

            <div className="p-4 space-y-1">
              <div className="text-xs text-slate-500 font-medium">Perubahan Pertumbuhan</div>
              <div
                className={`text-xl font-bold font-mono tabular-nums flex items-center gap-1.5 ${
                  periodComparison.revenueDeltaPct >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {periodComparison.revenueDeltaPct >= 0 ? (
                  <TrendingUp className="w-5 h-5" />
                ) : (
                  <TrendingDown className="w-5 h-5" />
                )}
                <span>
                  {periodComparison.revenueDeltaPct >= 0 ? '+' : ''}
                  {periodComparison.revenueDeltaPct.toFixed(1)}% Omzet
                </span>
              </div>
              <div className="text-[11px] font-mono text-slate-500">
                Selisih Laba: {periodComparison.profitDeltaPct >= 0 ? '+' : ''}
                {periodComparison.profitDeltaPct.toFixed(1)}% · {periodComparison.current.itemsSold} item terjual
              </div>
            </div>
          </div>

          {/* Dual-bar Visual SVG Comparison */}
          <div className="skeuo-well p-4 rounded-2xl">
            <svg viewBox="0 0 420 175" className="w-full h-48" role="img" aria-label="Komparasi Periode">
              {[0.25, 0.5, 0.75, 1].map((step) => (
                <line
                  key={step}
                  x1={20}
                  x2={400}
                  y1={145 - step * 115}
                  y2={145 - step * 115}
                  stroke="currentColor"
                  strokeOpacity={0.12}
                  strokeDasharray="3 3"
                />
              ))}

              {/* Previous Period Group */}
              <rect
                x={85}
                y={145 - Math.max((periodComparison.previous.revenue / maxPeriodRev) * 115, 6)}
                width={42}
                height={Math.max((periodComparison.previous.revenue / maxPeriodRev) * 115, 6)}
                rx={6}
                fill="#94a3b8"
              />
              <rect
                x={133}
                y={145 - Math.max((Math.max(0, periodComparison.previous.profit) / maxPeriodRev) * 115, 4)}
                width={42}
                height={Math.max((Math.max(0, periodComparison.previous.profit) / maxPeriodRev) * 115, 4)}
                rx={6}
                fill="#475569"
              />
              <text x={130} y={165} textAnchor="middle" fontSize="11" fill="currentColor" fontWeight="600">
                {periodComparison.previous.label}
              </text>

              {/* Current Period Group */}
              <rect
                x={245}
                y={145 - Math.max((periodComparison.current.revenue / maxPeriodRev) * 115, 6)}
                width={42}
                height={Math.max((periodComparison.current.revenue / maxPeriodRev) * 115, 6)}
                rx={6}
                fill="#38bdf8"
              />
              <rect
                x={293}
                y={145 - Math.max((Math.max(0, periodComparison.current.profit) / maxPeriodRev) * 115, 4)}
                width={42}
                height={Math.max((Math.max(0, periodComparison.current.profit) / maxPeriodRev) * 115, 4)}
                rx={6}
                fill="var(--primary-color)"
              />
              <text x={290} y={165} textAnchor="middle" fontSize="11" fill="currentColor" fontWeight="700">
                {periodComparison.current.label}
              </text>
            </svg>
            <div className="flex flex-wrap items-center justify-center gap-5 text-[11px] text-slate-600 dark:text-slate-300 pt-2">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-slate-400" /> Omzet Periode Lalu
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-slate-600" /> Laba Periode Lalu
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-sky-400" /> Omzet Periode Ini
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-emerald-600" /> Laba Periode Ini
              </span>
            </div>
          </div>
        </div>
      )}

      {/* MODE 4: MAYBE FINANCE CASHFLOW SANKEY & STORE BALANCE SHEET */}
      {mode === 'cashflow-balance' && (
        <div className="space-y-5">
          <div className="glass-card p-5 rounded-2xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200/60 dark:border-slate-800/60">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Diagram Aliran Kas Masuk &amp; Keluar (Sankey)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Visualisasi aliran omzet Kasir POS menuju HPP Modal, Biaya Operasional, dan Laba Bersih
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 p-1 rounded-xl skeuo-well text-xs">
                  {(
                    [
                      { id: 'today', label: 'Hari Ini' },
                      { id: '7days', label: '7 Hari' },
                      { id: 'month', label: 'Bulan Ini' },
                      { id: 'all', label: 'Semua' },
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        feedbackAudio.playTap();
                        setCashflowPeriod(p.id);
                      }}
                      className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                        cashflowPeriod === p.id
                          ? 'skeuo-btn-primary'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => handlePinWidget('cashflow-sankey')}
                  className="skeuo-btn-secondary min-h-[34px] px-3 py-1.5 rounded-xl text-xs flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Pasang di Beranda</span>
                </button>
              </div>
            </div>

            <CashflowSankeyChart data={sankeyData} />
          </div>

          <BalanceSheetPanel
            data={balanceSheetData}
            onChanged={() => {
              setLocalTick((t) => t + 1);
              onRefresh?.();
            }}
          />
        </div>
      )}
    </div>
  );
};
