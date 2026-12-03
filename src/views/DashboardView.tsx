/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect } from 'react';
import {
  TrendingUp,
  Package,
  AlertTriangle,
  Boxes,
  ShoppingCart,
  Truck,
  FileSpreadsheet,
  ChevronRight,
  CheckCircle2,
  Sun,
  CloudRain,
  LineChart,
  SlidersHorizontal,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  Trash2,
  Plus,
  ExternalLink,
  RotateCcw,
  GripVertical,
  Scale,
  PieChart,
} from 'lucide-react';
import { storage, DEFAULT_DASHBOARD_WIDGETS } from '../core/storage';
import { useTheme } from '../core/useTheme';
import { ExportEngine } from '../core/export';
import { habitEngine } from '../core/habitEngine';
import { feedbackAudio } from '../core/feedbackAudio';
import { getLocalDateKey, getLocalYearMonthKey, isSafeHttpUrl } from '../core/dateUtils';
import { DashboardWidgetConfig, WidgetShape, WidgetSize } from '../types';
import { buildCashflowSankeyData, buildStoreBalanceSheet } from '../core/financeAnalytics';
import { CashflowSankeyChart } from '../components/CashflowSankeyChart';

interface DashboardViewProps {
  onNavigate: (tab: any) => void;
  onSelectProduct: (productId: string) => void;
  onRefresh?: () => void;
  refreshTrigger?: number;
}

const SIZE_COL_CLASS: Record<WidgetSize, string> = {
  compact: 'col-span-12 md:col-span-6 lg:col-span-4',
  wide: 'col-span-12 lg:col-span-6',
  full: 'col-span-12',
};

const SHAPE_RADIUS_CLASS: Record<WidgetShape, string> = {
  classic: 'rounded-2xl',
  soft: 'rounded-3xl',
  sharp: 'rounded-lg',
};

const NEXT_SIZE: Record<WidgetSize, WidgetSize> = {
  compact: 'wide',
  wide: 'full',
  full: 'compact',
};

const NEXT_SHAPE: Record<WidgetShape, WidgetShape> = {
  classic: 'soft',
  soft: 'sharp',
  sharp: 'classic',
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  onNavigate,
  onSelectProduct,
  onRefresh,
  refreshTrigger,
}) => {
  useTheme();
  const [isCustomizeOpen, setIsCustomizeOpen] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [extTitle, setExtTitle] = useState('');
  const [extUrl, setExtUrl] = useState('');
  const [extNote, setExtNote] = useState('');
  const [extSize, setExtSize] = useState<WidgetSize>('wide');
  const [extShape, setExtShape] = useState<WidgetShape>('classic');

  const settings = storage.getSettings();
  const [widgets, setWidgets] = useState<DashboardWidgetConfig[]>(() =>
    [...(settings.dashboardWidgets || DEFAULT_DASHBOARD_WIDGETS)].sort((a, b) => a.order - b.order)
  );

  useEffect(() => {
    const latest = storage.getSettings().dashboardWidgets || DEFAULT_DASHBOARD_WIDGETS;
    setWidgets([...latest].sort((a, b) => a.order - b.order));
  }, [refreshTrigger]);

  const products = storage.getProducts();
  const sales = storage.getSales();
  const tasks = storage.getTasks().filter((t) => t.status === 'PENDING');
  const recommendations = storage.getPersonalizedRecommendations();
  const eco = habitEngine.getCompactedEcosystemContext(false);

  const persistWidgets = (nextList: DashboardWidgetConfig[]) => {
    const normalized = nextList.map((w, idx) => ({ ...w, order: idx }));
    setWidgets(normalized);
    storage.saveSettings({ dashboardWidgets: normalized });
    onRefresh?.();
  };

  const handleToggleWidget = (id: string) => {
    feedbackAudio.playTap();
    persistWidgets(widgets.map((w) => (w.id === id ? { ...w, enabled: !w.enabled } : w)));
  };

  const handleCycleSize = (id: string) => {
    feedbackAudio.playTap();
    persistWidgets(
      widgets.map((w) => (w.id === id ? { ...w, size: NEXT_SIZE[w.size || 'full'] } : w))
    );
  };

  const handleCycleShape = (id: string) => {
    feedbackAudio.playTap();
    persistWidgets(
      widgets.map((w) => (w.id === id ? { ...w, shape: NEXT_SHAPE[w.shape || 'classic'] } : w))
    );
  };

  const handleMoveWidget = (id: string, delta: -1 | 1) => {
    const idx = widgets.findIndex((w) => w.id === id);
    const target = idx + delta;
    if (idx === -1 || target < 0 || target >= widgets.length) return;
    feedbackAudio.playTap();
    const copy = [...widgets];
    const [removed] = copy.splice(idx, 1);
    copy.splice(target, 0, removed);
    persistWidgets(copy);
  };

  const handleDropWidget = (targetId: string) => {
    if (!draggedId || draggedId === targetId) return;
    const fromIdx = widgets.findIndex((w) => w.id === draggedId);
    const toIdx = widgets.findIndex((w) => w.id === targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    const copy = [...widgets];
    const [removed] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, removed);
    persistWidgets(copy);
    setDraggedId(null);
  };

  const handleDeleteWidget = (id: string) => {
    feedbackAudio.playTap();
    persistWidgets(widgets.filter((w) => w.id !== id));
  };

  const handleResetWidgets = () => {
    feedbackAudio.playTap();
    persistWidgets([...DEFAULT_DASHBOARD_WIDGETS]);
  };

  const handleAddExternalWidget = (e: React.FormEvent) => {
    e.preventDefault();
    if (!extTitle.trim()) return;
    const trimmedUrl = extUrl.trim();
    const safeUrl = isSafeHttpUrl(trimmedUrl) ? trimmedUrl : undefined;
    const created: DashboardWidgetConfig = {
      id: `widget-ext-${Date.now()}`,
      kind: 'external',
      title: extTitle.trim(),
      externalUrl: safeUrl,
      externalNote: extNote.trim() || 'Shortcut & catatan eksternal toko.',
      enabled: true,
      size: extSize,
      shape: extShape,
      order: widgets.length,
    };
    persistWidgets([...widgets, created]);
    feedbackAudio.playProductSaved();
    setExtTitle('');
    setExtUrl('');
    setExtNote('');
  };

  // Real metrics from store persistence
  const activeProducts = products.filter((p) => p.status === 'active');
  const lowStockProducts = activeProducts.filter((p) => p.currentStock <= p.minStockThreshold);
  const totalValuation = activeProducts.reduce(
    (acc, p) => acc + p.currentStock * p.costPrice,
    0
  );

  const tz = settings.timezone;
  const todayStr = getLocalDateKey(new Date(), tz);
  const todaySales = sales.filter(
    (s) => s.status === 'COMPLETED' && getLocalDateKey(s.timestamp, tz) === todayStr
  );
  let todayRevenue = 0;
  let todayCOGS = 0;
  todaySales.forEach((s) => {
    todayRevenue += s.totalAmount;
    s.items.forEach((it) => {
      todayCOGS += it.costSnapshot * it.quantity;
    });
  });
  const todayGrossProfit = todayRevenue - todayCOGS;
  const recentSales = sales.slice(0, 5);
  const isRainy =
    eco.weather && (eco.weather.precipitationMm >= 0.5 || eco.weather.weatherCode >= 51);

  // Mini data helper for pinned add-on chart widgets
  const miniTrend7Days = useMemo(() => {
    const now = new Date();
    const out: { label: string; revenue: number; profit: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const dayKey = getLocalDateKey(d, tz);
      let rev = 0;
      let cost = 0;
      sales.forEach((s) => {
        if (s.status === 'COMPLETED' && getLocalDateKey(s.timestamp, tz) === dayKey) {
          rev += s.totalAmount;
          s.items.forEach((it) => {
            cost += it.costSnapshot * it.quantity;
          });
        }
      });
      out.push({ label: `${d.getDate()}/${d.getMonth() + 1}`, revenue: rev, profit: rev - cost });
    }
    return out;
  }, [sales, tz]);

  // Maybe Finance Pulse metrics (Net Worth + Month Cashflow + Monthly Budget)
  const financePulse = useMemo(() => {
    const purchases = storage.getPurchases();
    const expenses = storage.getExpenses();
    const financeAccounts = storage.getFinanceAccounts();
    const currentYm = getLocalYearMonthKey(new Date(), tz);
    const monthBudget = storage.getMonthlyBudget(currentYm);

    const balanceSheet = buildStoreBalanceSheet({
      products,
      sales,
      purchases,
      expenses,
      accounts: financeAccounts,
    });
    const sankeyMonth = buildCashflowSankeyData({
      sales,
      expenses,
      period: 'month',
      timezone: tz,
    });

    const monthSpent = expenses
      .filter((e) => getLocalYearMonthKey(e.date || e.createdAt, tz) === currentYm)
      .reduce((sum, e) => sum + e.amount, 0);
    const allocatedSum = Object.values(monthBudget.allocations || {}).reduce((a, b) => a + b, 0);
    const monthTarget = monthBudget.totalTarget > 0 ? monthBudget.totalTarget : allocatedSum;

    return {
      netWorth: balanceSheet.netWorth,
      totalAssets: balanceSheet.totalAssets,
      totalLiabilities: balanceSheet.totalLiabilities,
      monthNetCashflow: sankeyMonth.netCashflow,
      monthIsSurplus: sankeyMonth.isSurplus,
      monthIncome: sankeyMonth.totalIncome,
      monthSpent,
      monthTarget,
      rulesCount: storage.getFinanceRules().filter((r) => r.enabled).length,
    };
  }, [products, sales, tz, refreshTrigger]);

  const visibleWidgets = widgets.filter((w) => w.enabled);

  return (
    <div className="space-y-4">
      {/* Discreet Workspace Controls */}
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => {
            feedbackAudio.playTap();
            onNavigate('analytics');
          }}
          className="skeuo-btn-secondary px-3 py-1.5 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer"
        >
          <LineChart className="w-3.5 h-3.5 text-emerald-600" />
          <span>Grafik</span>
        </button>
        <button
          type="button"
          onClick={() => {
            feedbackAudio.playTap();
            setIsCustomizeOpen((v) => !v);
          }}
          className={`px-3 py-1.5 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer ${
            isCustomizeOpen ? 'skeuo-btn-primary' : 'skeuo-btn-secondary'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>{isCustomizeOpen ? 'Selesai' : 'Atur Widget'}</span>
        </button>
      </div>

      {/* Inline Widget Manager & External Widget Creator */}
      {isCustomizeOpen && (
        <div className="glass-card p-5 rounded-2xl space-y-4 text-xs animate-in fade-in duration-150">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/60 dark:border-slate-700/60">
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                Atur Tata Letak, Bentuk &amp; Widget Eksternal
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Seret atau tekan ↑↓ untuk ubah posisi, ubah ukuran (Compact/Wide/Full) dan bentuk sudut, atau tambah widget baru.
              </p>
            </div>
            <button
              type="button"
              onClick={handleResetWidgets}
              className="skeuo-btn-secondary px-3 py-1.5 rounded-lg text-[11px] flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Bawaan</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {widgets.map((w, idx) => {
              const isDeletable = w.kind === 'addon-chart' || w.kind === 'external';
              return (
                <div
                  key={w.id}
                  draggable
                  onDragStart={() => setDraggedId(w.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleDropWidget(w.id)}
                  className={`skeuo-well p-2.5 rounded-xl flex items-center justify-between gap-2 transition-opacity ${
                    !w.enabled ? 'opacity-60' : ''
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <GripVertical className="w-3.5 h-3.5 text-slate-400 shrink-0 cursor-grab" />
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-white truncate">{w.title}</div>
                      <div className="text-[10px] font-mono text-slate-500 uppercase">
                        {w.size} · {w.shape}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCycleSize(w.id)}
                      className="skeuo-btn-secondary px-2 py-1 rounded-md text-[10px] cursor-pointer"
                      title="Ganti ukuran widget"
                    >
                      {w.size}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCycleShape(w.id)}
                      className="skeuo-btn-secondary px-2 py-1 rounded-md text-[10px] cursor-pointer"
                      title="Ganti bentuk sudut widget"
                    >
                      {w.shape}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveWidget(w.id, -1)}
                      disabled={idx === 0}
                      className="skeuo-btn-secondary p-1 rounded-md disabled:opacity-40 cursor-pointer"
                      title="Geser naik"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveWidget(w.id, 1)}
                      disabled={idx === widgets.length - 1}
                      className="skeuo-btn-secondary p-1 rounded-md disabled:opacity-40 cursor-pointer"
                      title="Geser turun"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleWidget(w.id)}
                      className={`p-1 rounded-md cursor-pointer ${
                        w.enabled ? 'skeuo-btn-primary' : 'skeuo-btn-secondary'
                      }`}
                      title={w.enabled ? 'Sembunyikan widget' : 'Tampilkan widget'}
                    >
                      {w.enabled ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                    </button>
                    {isDeletable && (
                      <button
                        type="button"
                        onClick={() => handleDeleteWidget(w.id)}
                        className="p-1 text-rose-500 hover:text-rose-700 cursor-pointer"
                        title="Hapus widget"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Add External / Custom Widget Form */}
          <form onSubmit={handleAddExternalWidget} className="skeuo-well p-3.5 rounded-xl space-y-2.5">
            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Plus className="w-3.5 h-3.5 text-emerald-600" />
              <span>Tambah External / Custom Widget</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="text"
                value={extTitle}
                onChange={(e) => setExtTitle(e.target.value)}
                placeholder="Judul Widget (mis. Portal Harga Grosir / Catatan Shift)"
                required
                className="sm:col-span-4 px-3 py-1.5 rounded-lg"
              />
              <input
                type="text"
                value={extUrl}
                onChange={(e) => setExtUrl(e.target.value)}
                placeholder="URL eksternal opsional (https://...)"
                className="sm:col-span-4 px-3 py-1.5 rounded-lg font-mono"
              />
              <select
                value={extSize}
                onChange={(e) => setExtSize(e.target.value as WidgetSize)}
                className="sm:col-span-2 px-2.5 py-1.5 rounded-lg"
              >
                <option value="compact">Compact</option>
                <option value="wide">Wide</option>
                <option value="full">Full</option>
              </select>
              <select
                value={extShape}
                onChange={(e) => setExtShape(e.target.value as WidgetShape)}
                className="sm:col-span-2 px-2.5 py-1.5 rounded-lg"
              >
                <option value="classic">Classic</option>
                <option value="soft">Soft Pill</option>
                <option value="sharp">Sharp</option>
              </select>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={extNote}
                onChange={(e) => setExtNote(e.target.value)}
                placeholder="Keterangan singkat atau pengingat yang tampil di kartu widget..."
                className="flex-1 px-3 py-1.5 rounded-lg"
              />
              <button
                type="submit"
                className="skeuo-btn-primary px-4 py-1.5 rounded-lg cursor-pointer shrink-0"
              >
                Pasang Widget
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modular 12-Column Responsive Widget Grid */}
      <div className="grid grid-cols-12 gap-4 items-stretch">
        {visibleWidgets.map((widget) => {
          const spanClass = SIZE_COL_CLASS[widget.size || 'full'];
          const radiusClass = SHAPE_RADIUS_CLASS[widget.shape || 'classic'];

          if (widget.kind === 'weather-habit') {
            return (
              <div
                key={widget.id}
                className={`${spanClass} glass-card p-5 ${radiusClass} flex flex-col md:flex-row md:items-center justify-between gap-4`}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <span className="font-bold text-emerald-700 dark:text-emerald-400">
                      {settings.storeName}
                    </span>
                    <span>·</span>
                    <span className="tabular-nums">
                      {eco.city} ({eco.localTimeStr})
                    </span>
                    {eco.weather && (
                      <>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-200 font-mono tabular-nums">
                          {isRainy ? (
                            <CloudRain className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                          ) : (
                            <Sun className="w-3.5 h-3.5 text-amber-500" />
                          )}
                          {eco.weather.conditionLabel} {eco.weather.temperatureC}°C
                        </span>
                      </>
                    )}
                  </div>

                  <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                    {eco.greeting}! Ringkasan toko hari ini
                  </h1>

                  {eco.weather?.demandHint && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 max-w-2xl">
                      {eco.weather.demandHint}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      feedbackAudio.playTap();
                      onNavigate('pos');
                    }}
                    className="skeuo-btn-primary min-h-[42px] px-5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <ShoppingCart className="w-4 h-4" />
                    <span>Buka Kasir</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      feedbackAudio.playTap();
                      onNavigate('purchasing');
                    }}
                    className="skeuo-btn-secondary min-h-[42px] px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Truck className="w-3.5 h-3.5 text-slate-500" />
                    <span>Belanja</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => ExportEngine.exportToExcel14Sheets()}
                    className="skeuo-btn-secondary min-h-[42px] px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Excel</span>
                  </button>
                </div>
              </div>
            );
          }

          if (widget.kind === 'kpi') {
            return (
              <div key={widget.id} className={`${spanClass} grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5`}>
                <div className={`glass-card p-4 ${radiusClass} space-y-1.5`}>
                  <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                    <span className="text-xs font-medium">Total Nilai Stok</span>
                    <Boxes className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    Rp {totalValuation.toLocaleString('id-ID')}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Modal barang yang tersedia sekarang
                  </div>
                </div>

                <div className={`glass-card p-4 ${radiusClass} space-y-1.5`}>
                  <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                    <span className="text-xs font-medium">Barang Dijual</span>
                    <Package className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {activeProducts.length}{' '}
                    <span className="text-xs font-normal text-slate-500">jenis</span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {products.filter((p) => p.status === 'archived').length} barang lagi diarsip
                  </div>
                </div>

                <div
                  onClick={() => onNavigate('stock')}
                  className={`glass-card glass-interactive p-4 ${radiusClass} cursor-pointer space-y-1.5`}
                >
                  <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                    <span className="text-xs font-medium">Stok Hampir Habis</span>
                    <AlertTriangle
                      className={`w-4 h-4 ${
                        lowStockProducts.length > 0 ? 'text-amber-600' : 'text-slate-400'
                      }`}
                    />
                  </div>
                  <div
                    className={`text-xl font-bold font-mono tabular-nums ${
                      lowStockProducts.length > 0
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {lowStockProducts.length}{' '}
                    <span className="text-xs font-normal text-slate-500">barang</span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
                    <span>
                      {lowStockProducts.length > 0 ? 'Yuk siapin order ke pemasok' : 'Aman semua, stok cukup'}
                    </span>
                    <ChevronRight className="w-3 h-3 text-slate-400" />
                  </div>
                </div>

                <div className={`glass-card p-4 ${radiusClass} space-y-1.5`}>
                  <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                    <span className="text-xs font-medium">Pemasukan Hari Ini</span>
                    <TrendingUp className="w-4 h-4 text-emerald-600" />
                  </div>
                  <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    Rp {todayRevenue.toLocaleString('id-ID')}
                  </div>
                  <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
                    Untung kotor: +Rp {todayGrossProfit.toLocaleString('id-ID')} ({todaySales.length} struk)
                  </div>
                </div>
              </div>
            );
          }

          if (widget.kind === 'finance-pulse') {
            const budgetPct =
              financePulse.monthTarget > 0
                ? Math.min(100, (financePulse.monthSpent / financePulse.monthTarget) * 100)
                : 0;
            const overBudget =
              financePulse.monthTarget > 0 && financePulse.monthSpent > financePulse.monthTarget;

            return (
              <div key={widget.id} className={`${spanClass} glass-card p-4 sm:p-5 ${radiusClass}`}>
                <div className="grid grid-cols-1 md:grid-cols-3 md:divide-x divide-y md:divide-y-0 divide-slate-200/70 dark:divide-slate-800/70">
                  {/* Column 1: Net Worth */}
                  <button
                    type="button"
                    onClick={() => {
                      feedbackAudio.playTap();
                      onNavigate('analytics');
                    }}
                    className="pb-3 md:pb-0 md:pr-5 text-left group cursor-pointer"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-medium flex items-center gap-1.5">
                        <Scale className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Kekayaan Bersih Toko</span>
                      </span>
                      <ChevronRight className="w-3.5 h-3.5 opacity-60 group-hover:translate-x-0.5 transition-transform" />
                    </div>
                    <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                      {financePulse.netWorth < 0 ? '-' : ''}Rp{' '}
                      {Math.abs(financePulse.netWorth).toLocaleString('id-ID')}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                      Aset Rp {financePulse.totalAssets.toLocaleString('id-ID')} · Utang Rp{' '}
                      {financePulse.totalLiabilities.toLocaleString('id-ID')}
                    </div>
                  </button>

                  {/* Column 2: Month Cashflow */}
                  <button
                    type="button"
                    onClick={() => {
                      feedbackAudio.playTap();
                      onNavigate('analytics');
                    }}
                    className="py-3 md:py-0 md:px-5 text-left group cursor-pointer"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-medium">Arus Kas Bersih Bulan Ini</span>
                      <ChevronRight className="w-3.5 h-3.5 opacity-60 group-hover:translate-x-0.5 transition-transform" />
                    </div>
                    <div
                      className={`text-lg font-bold font-mono tabular-nums mt-1 ${
                        financePulse.monthIsSurplus
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {financePulse.monthIsSurplus ? '+' : '-'}Rp{' '}
                      {Math.abs(financePulse.monthNetCashflow).toLocaleString('id-ID')}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                      Dari omzet Rp {financePulse.monthIncome.toLocaleString('id-ID')} (Sankey)
                    </div>
                  </button>

                  {/* Column 3: Monthly Budget Realization */}
                  <button
                    type="button"
                    onClick={() => {
                      feedbackAudio.playTap();
                      onNavigate('reports');
                    }}
                    className="pt-3 md:pt-0 md:pl-5 text-left group cursor-pointer"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-medium flex items-center gap-1.5">
                        <PieChart className="w-3.5 h-3.5 text-sky-600" />
                        <span>Anggaran Biaya Bulan Ini</span>
                      </span>
                      <ChevronRight className="w-3.5 h-3.5 opacity-60 group-hover:translate-x-0.5 transition-transform" />
                    </div>
                    <div className="flex items-baseline justify-between gap-2 mt-1">
                      <span
                        className={`text-lg font-bold font-mono tabular-nums ${
                          overBudget
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        Rp {financePulse.monthSpent.toLocaleString('id-ID')}
                      </span>
                      <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                        {financePulse.monthTarget > 0
                          ? `/ Rp ${financePulse.monthTarget.toLocaleString('id-ID')}`
                          : `${financePulse.rulesCount} aturan aktif`}
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden mt-1.5">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${financePulse.monthTarget > 0 ? budgetPct : financePulse.monthSpent > 0 ? 18 : 0}%`,
                          backgroundColor: overBudget ? '#e11d48' : 'var(--primary-color)',
                        }}
                      />
                    </div>
                  </button>
                </div>
              </div>
            );
          }

          if (widget.kind === 'low-stock') {
            return (
              <div key={widget.id} className={`${spanClass} glass-card p-5 ${radiusClass} space-y-3`}>
                <div className="flex items-center justify-between pb-2.5 border-b border-slate-200/70 dark:border-slate-800/70">
                  <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm flex items-center gap-2">
                    <Truck className="w-4 h-4 text-emerald-600" />
                    <span>{widget.title}</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => onNavigate('purchasing')}
                    className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <span>Belanja</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {tasks.length === 0 && lowStockProducts.length === 0 ? (
                  <div className="py-7 text-center text-slate-500 dark:text-slate-400 text-xs space-y-1">
                    <CheckCircle2 className="w-6 h-6 mx-auto text-emerald-600 opacity-85" />
                    <p className="font-semibold text-slate-700 dark:text-slate-200">
                      Semua stok barang aman
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                    {tasks.slice(0, 3).map((t) => (
                      <div
                        key={t.id}
                        className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-white truncate">
                            {t.productName}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                            Target {t.targetQuantity} unit · {t.supplierName || 'Umum'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onNavigate('purchasing')}
                          className="skeuo-btn-primary px-2.5 py-1 rounded-lg text-[11px] shrink-0 cursor-pointer"
                        >
                          Catat
                        </button>
                      </div>
                    ))}

                    {lowStockProducts.slice(0, 3).map((prod) => (
                      <div
                        key={prod.id}
                        onClick={() => onSelectProduct(prod.id)}
                        className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-xs cursor-pointer hover:opacity-80"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-white truncate">
                            {prod.name}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                            Sisa {prod.currentStock} {prod.unit} · Min {prod.minStockThreshold}
                          </div>
                        </div>
                        <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 shrink-0">
                          Isi Ulang
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          }

          if (widget.kind === 'recommendations') {
            return (
              <div key={widget.id} className={`${spanClass} glass-card p-5 ${radiusClass} space-y-3`}>
                <div className="flex items-center justify-between pb-2.5 border-b border-slate-200/70 dark:border-slate-800/70">
                  <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-emerald-600" />
                    <span>{widget.title}</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => onNavigate('products')}
                    className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <span>Katalog</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {recommendations.slice(0, 4).map((rec, i) => (
                    <div key={i} className="py-2.5 first:pt-0 last:pb-0 space-y-0.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-semibold text-slate-900 dark:text-white truncate">
                          {rec.productName}{' '}
                          <span className="text-[11px] text-slate-500 font-normal">
                            · {rec.category}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-400 shrink-0 tabular-nums">
                          ~{rec.estimatedMargin}%
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                        {rec.reason}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            );
          }

          if (widget.kind === 'recent-sales') {
            return (
              <div key={widget.id} className={`${spanClass} glass-card p-5 ${radiusClass} space-y-3`}>
                <div className="flex items-center justify-between pb-2.5 border-b border-slate-200/70 dark:border-slate-800/70">
                  <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                    {widget.title}
                  </h3>
                  <button
                    type="button"
                    onClick={() => onNavigate('reports')}
                    className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <span>Laporan</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {recentSales.length === 0 ? (
                  <div className="py-7 text-center text-slate-500 dark:text-slate-400 text-xs">
                    Belum ada penjualan hari ini.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead>
                        <tr className="border-b border-slate-200/80 dark:border-slate-700/80 text-slate-500 dark:text-slate-400">
                          <th className="py-2 pr-3 font-medium">No. Struk</th>
                          <th className="py-2 px-3 font-medium">Waktu</th>
                          <th className="py-2 px-3 font-medium">Metode</th>
                          <th className="py-2 pl-3 font-medium text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/50 dark:divide-slate-800/50 font-mono tabular-nums">
                        {recentSales.map((sale) => (
                          <tr key={sale.id} className="hover:bg-slate-50/40 dark:hover:bg-slate-800/40">
                            <td className="py-2.5 pr-3 font-bold text-slate-900 dark:text-white whitespace-nowrap">
                              {sale.receiptNumber}
                            </td>
                            <td className="py-2.5 px-3 text-slate-500 font-sans whitespace-nowrap">
                              {new Date(sale.timestamp).toLocaleString('id-ID', {
                                day: 'numeric',
                                month: 'short',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </td>
                            <td className="py-2.5 px-3 font-sans font-medium text-slate-700 dark:text-slate-300">
                              {sale.paymentMethod}
                            </td>
                            <td className="py-2.5 pl-3 text-right font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                              Rp {sale.totalAmount.toLocaleString('id-ID')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          }

          if (widget.kind === 'addon-chart') {
            const maxRev = Math.max(...miniTrend7Days.map((d) => d.revenue), 50000);
            const selectedProds = (widget.chartConfig?.productIds || [])
              .map((pid) => products.find((p) => p.id === pid))
              .filter(Boolean);

            const productCompareRows = selectedProds.map((p) => {
              let qtySold = 0;
              let rev = 0;
              let cogs = 0;
              sales.forEach((s) => {
                if (s.status !== 'COMPLETED') return;
                s.items.forEach((it) => {
                  if (it.productId === p!.id) {
                    qtySold += it.quantity;
                    rev += it.total;
                    cogs += it.costSnapshot * it.quantity;
                  }
                });
              });
              const unitMarginPct =
                p!.sellingPrice > 0 ? ((p!.sellingPrice - p!.costPrice) / p!.sellingPrice) * 100 : 0;
              const marginPct = rev > 0 ? ((rev - cogs) / rev) * 100 : unitMarginPct;
              return { product: p!, qtySold, rev, marginPct };
            });
            const maxProdRev = Math.max(...productCompareRows.map((r) => r.rev), 50000);

            const computePeriodBuckets = () => {
              const unit = widget.chartConfig?.periodUnit || 'month';
              const now = new Date();
              const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
              const dayMs = 24 * 3600 * 1000;
              let startCur = startOfToday;
              let endCur = startOfToday + dayMs;
              let startPrev = startOfToday - dayMs;
              let curLabel = 'Hari Ini';
              let prevLabel = 'Kemarin';
              if (unit === 'week') {
                endCur = startOfToday + dayMs;
                startCur = endCur - 7 * dayMs;
                startPrev = startCur - 7 * dayMs;
                curLabel = '7 Hari Ini';
                prevLabel = '7 Hari Lalu';
              } else if (unit === 'month') {
                startCur = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
                endCur = new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime();
                startPrev = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
                curLabel = 'Bulan Ini';
                prevLabel = 'Bulan Lalu';
              } else if (unit === 'year') {
                startCur = new Date(now.getFullYear(), 0, 1).getTime();
                endCur = new Date(now.getFullYear() + 1, 0, 1).getTime();
                startPrev = new Date(now.getFullYear() - 1, 0, 1).getTime();
                curLabel = `Tahun ${now.getFullYear()}`;
                prevLabel = `Tahun ${now.getFullYear() - 1}`;
              }

              const sumWindow = (a: number, b: number) => {
                let rev = 0;
                let cost = 0;
                let orders = 0;
                sales.forEach((s) => {
                  if (s.status !== 'COMPLETED') return;
                  const t = new Date(s.timestamp).getTime();
                  if (t >= a && t < b) {
                    rev += s.totalAmount;
                    orders += 1;
                    s.items.forEach((it) => {
                      cost += it.costSnapshot * it.quantity;
                    });
                  }
                });
                return { rev, profit: rev - cost, orders };
              };

              const cur = sumWindow(startCur, endCur);
              const prev = sumWindow(startPrev, startCur);
              const deltaPct =
                prev.rev === 0 ? (cur.rev > 0 ? 100 : 0) : ((cur.rev - prev.rev) / prev.rev) * 100;
              return { cur, prev, curLabel, prevLabel, deltaPct };
            };

            const periodStats =
              widget.chartConfig?.mode === 'period-compare' ? computePeriodBuckets() : null;
            const maxPeriodBar = periodStats
              ? Math.max(periodStats.cur.rev, periodStats.prev.rev, 50000)
              : 50000;

            return (
              <div key={widget.id} className={`${spanClass} glass-card p-5 ${radiusClass} space-y-3`}>
                <div className="flex items-center justify-between pb-2 border-b border-slate-200/60 dark:border-slate-800/60">
                  <div className="flex items-center gap-2">
                    <LineChart className="w-4 h-4 text-emerald-600" />
                    <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                      {widget.title}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('analytics')}
                    className="text-xs font-semibold text-emerald-600 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <span>Buka Grafik</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {widget.chartConfig?.mode === 'cashflow-sankey' ? (
                  <CashflowSankeyChart
                    compact
                    data={buildCashflowSankeyData({
                      sales,
                      expenses: storage.getExpenses(),
                      period: 'month',
                      timezone: settings.timezone,
                    })}
                  />
                ) : widget.chartConfig?.mode === 'product-compare' && productCompareRows.length > 0 ? (
                  <div className="skeuo-well p-3 rounded-xl space-y-2.5 text-xs">
                    {productCompareRows.map((row) => {
                      const barPct =
                        maxProdRev > 0
                          ? Math.max((row.rev / maxProdRev) * 100, row.rev > 0 ? 8 : 3)
                          : 3;
                      return (
                        <div key={row.product.id} className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                              {row.product.name}
                            </span>
                            <span className="font-mono text-emerald-700 dark:text-emerald-400 shrink-0 tabular-nums">
                              {row.qtySold} {row.product.unit} · Margin {row.marginPct.toFixed(0)}%
                            </span>
                          </div>
                          <div className="w-full h-2 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden shadow-inner">
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{ width: `${barPct}%`, backgroundColor: 'var(--primary-color)' }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : periodStats ? (
                  <div className="skeuo-well p-3 rounded-xl space-y-2 text-xs">
                    <div className="flex items-center justify-between font-mono tabular-nums">
                      <div>
                        <span className="text-slate-500">{periodStats.prevLabel}: </span>
                        <span className="font-semibold">
                          Rp {periodStats.prev.rev.toLocaleString('id-ID')}
                        </span>
                      </div>
                      <span
                        className={`font-bold ${
                          periodStats.deltaPct >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {periodStats.deltaPct >= 0 ? '+' : ''}
                        {periodStats.deltaPct.toFixed(1)}%
                      </span>
                    </div>
                    <svg viewBox="0 0 260 88" className="w-full h-20" role="img" aria-label={widget.title}>
                      <rect
                        x={44}
                        y={64 - Math.max((periodStats.prev.rev / maxPeriodBar) * 54, 4)}
                        width={26}
                        height={Math.max((periodStats.prev.rev / maxPeriodBar) * 54, 4)}
                        rx={4}
                        fill="#94a3b8"
                      />
                      <rect
                        x={74}
                        y={64 - Math.max((Math.max(0, periodStats.prev.profit) / maxPeriodBar) * 54, 3)}
                        width={26}
                        height={Math.max((Math.max(0, periodStats.prev.profit) / maxPeriodBar) * 54, 3)}
                        rx={4}
                        fill="#475569"
                      />
                      <text x={72} y={80} textAnchor="middle" fontSize="9" fill="currentColor" opacity={0.8}>
                        {periodStats.prevLabel}
                      </text>

                      <rect
                        x={152}
                        y={64 - Math.max((periodStats.cur.rev / maxPeriodBar) * 54, 4)}
                        width={26}
                        height={Math.max((periodStats.cur.rev / maxPeriodBar) * 54, 4)}
                        rx={4}
                        fill="#38bdf8"
                      />
                      <rect
                        x={182}
                        y={64 - Math.max((Math.max(0, periodStats.cur.profit) / maxPeriodBar) * 54, 3)}
                        width={26}
                        height={Math.max((Math.max(0, periodStats.cur.profit) / maxPeriodBar) * 54, 3)}
                        rx={4}
                        fill="var(--primary-color)"
                      />
                      <text x={180} y={80} textAnchor="middle" fontSize="9" fill="currentColor" fontWeight="700">
                        {periodStats.curLabel}
                      </text>
                    </svg>
                  </div>
                ) : (
                  <div className="skeuo-well p-3 rounded-xl">
                    <svg viewBox="0 0 280 96" className="w-full h-24" role="img" aria-label={widget.title}>
                      {miniTrend7Days.map((d, idx) => {
                        const bw = 22;
                        const x = idx * 38 + 12;
                        const h = Math.max((d.revenue / maxRev) * 65, d.revenue > 0 ? 6 : 2);
                        const ph = Math.max((Math.max(0, d.profit) / maxRev) * 65, 0);
                        return (
                          <g key={d.label + idx}>
                            <rect x={x} y={72 - h} width={bw} height={h} rx={4} fill="#94a3b8" fillOpacity={0.5} />
                            <rect x={x} y={72 - ph} width={bw} height={ph} rx={4} fill="var(--primary-color)" />
                            <text x={x + bw / 2} y={89} textAnchor="middle" fontSize="9" fill="currentColor" opacity={0.7}>
                              {d.label}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                )}
              </div>
            );
          }

          // External / Custom Widget
          return (
            <div key={widget.id} className={`${spanClass} glass-card p-5 ${radiusClass} flex flex-col justify-between gap-3`}>
              <div>
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/60 dark:border-slate-800/60">
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white">{widget.title}</h3>
                  <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 font-semibold uppercase">
                    Widget Kustom
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-2.5 leading-relaxed">
                  {widget.externalNote || 'Kartu pintar buatanmu untuk pintasan cepat toko.'}
                </p>
              </div>
              {isSafeHttpUrl(widget.externalUrl) && (
                <div>
                  <a
                    href={widget.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="skeuo-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Buka Tautan</span>
                  </a>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
