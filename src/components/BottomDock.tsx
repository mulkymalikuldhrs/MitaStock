/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard,
  Package,
  Layers,
  ShoppingCart,
  Truck,
  BarChart3,
  LineChart,
  Bot,
  Settings,
  Sun,
  Moon,
  Sparkles,
  FileSpreadsheet,
  Scan,
  ExternalLink,
  Plus,
  X,
  ArrowUp,
  ArrowDown,
  Trash2,
  SlidersHorizontal,
  MoreHorizontal,
} from 'lucide-react';
import { useTheme } from '../core/useTheme';
import { storage } from '../core/storage';
import { CustomDockItem, DockBuiltInOrderItem } from '../types';
import { feedbackAudio } from '../core/feedbackAudio';
import { isSafeHttpUrl } from '../core/dateUtils';

export type ActiveTab =
  | 'dashboard'
  | 'products'
  | 'stock'
  | 'pos'
  | 'purchasing'
  | 'analytics'
  | 'reports'
  | 'agent'
  | 'settings';

interface BottomDockProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  lowStockCount: number;
  toggleTheme: () => void;
  currentTheme: 'light' | 'dark';
  onOpenScanner?: () => void;
  onExportExcel?: () => void;
  onAskAgentPrompt?: (prompt: string) => void;
  onRefreshSettings?: () => void;
}

const BUILTIN_META: Record<
  ActiveTab,
  { label: string; fullTitle: string; icon: React.ComponentType<{ className?: string }>; isAgent?: boolean }
> = {
  dashboard: { label: 'Beranda', fullTitle: 'Beranda Toko', icon: LayoutDashboard },
  products: { label: 'Produk', fullTitle: 'Daftar Barang', icon: Package },
  stock: { label: 'Stok', fullTitle: 'Catatan Stok', icon: Layers },
  pos: { label: 'Kasir', fullTitle: 'Kasir Penjualan', icon: ShoppingCart },
  purchasing: { label: 'Belanja', fullTitle: 'Belanja & Pemasok', icon: Truck },
  analytics: { label: 'Grafik', fullTitle: 'Grafik & Komparasi', icon: LineChart },
  reports: { label: 'Laporan', fullTitle: 'Laporan Keuangan', icon: BarChart3 },
  agent: { label: 'AI Agent', fullTitle: 'Asisten AI Toko', icon: Bot, isAgent: true },
  settings: { label: 'Atur', fullTitle: 'Pengaturan Toko', icon: Settings },
};

function renderCustomIcon(iconName: string) {
  switch (iconName) {
    case 'excel':
      return FileSpreadsheet;
    case 'scan':
      return Scan;
    case 'chart':
      return LineChart;
    case 'link':
      return ExternalLink;
    case 'pos':
      return ShoppingCart;
    case 'sparkles':
    default:
      return Sparkles;
  }
}

export const BottomDock: React.FC<BottomDockProps> = ({
  activeTab,
  setActiveTab,
  lowStockCount,
  toggleTheme,
  currentTheme,
  onOpenScanner,
  onExportExcel,
  onAskAgentPrompt,
  onRefreshSettings,
}) => {
  useTheme();
  const settings = storage.getSettings();
  const dockConfig = settings.dockConfig || { builtInItems: [], customItems: [] };

  const [isCustomizeOpen, setIsCustomizeOpen] = useState(false);
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newActionType, setNewActionType] = useState<CustomDockItem['actionType']>('agent-prompt');
  const [newTarget, setNewTarget] = useState('');
  const [newIconName, setNewIconName] = useState('sparkles');
  const [scrollY, setScrollY] = useState(0);
  const [scrollDir, setScrollDir] = useState<'up' | 'down'>('up');
  const [isHovered, setIsHovered] = useState(false);
  const lastScrollYRef = useRef(0);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY || document.documentElement.scrollTop || 0;
      const prev = lastScrollYRef.current;
      if (Math.abs(y - prev) > 6) {
        setScrollDir(y > prev && y > 40 ? 'down' : 'up');
        lastScrollYRef.current = y;
      }
      setScrollY(y);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!isMoreOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setIsMoreOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isMoreOpen]);

  const orderedBuiltIns = [...(dockConfig.builtInItems || [])]
    .filter((item) => item.id in BUILTIN_META)
    .sort((a, b) => a.order - b.order);

  const visibleBuiltIns = orderedBuiltIns.filter((item) => item.enabled || item.id === 'settings');
  const CORE_DAILY_IDS = new Set<string>(['dashboard', 'pos', 'products', 'stock', 'agent']);
  const primaryDockItems = visibleBuiltIns.filter((item) => CORE_DAILY_IDS.has(item.id)).slice(0, 5);
  const secondaryDockItems = visibleBuiltIns.filter(
    (item) => !primaryDockItems.some((p) => p.id === item.id)
  );
  const isSecondaryActive = secondaryDockItems.some((item) => item.id === activeTab);
  const visibleCustomItems = [...(dockConfig.customItems || [])]
    .filter((c) => c.enabled)
    .sort((a, b) => a.order - b.order);

  const updateDockConfig = (
    builtInItems: DockBuiltInOrderItem[],
    customItems: CustomDockItem[]
  ) => {
    storage.saveSettings({
      dockConfig: { builtInItems, customItems },
    });
    if (onRefreshSettings) onRefreshSettings();
  };

  const handleToggleBuiltIn = (id: string) => {
    if (id === 'settings') return; // always keep settings accessible
    const next = orderedBuiltIns.map((it) =>
      it.id === id ? { ...it, enabled: !it.enabled } : it
    );
    updateDockConfig(next, dockConfig.customItems || []);
  };

  const handleMoveBuiltIn = (index: number, dir: -1 | 1) => {
    const swapIdx = index + dir;
    if (swapIdx < 0 || swapIdx >= orderedBuiltIns.length) return;
    const copy = [...orderedBuiltIns];
    const tmp = copy[index];
    copy[index] = copy[swapIdx];
    copy[swapIdx] = tmp;
    const reindexed = copy.map((it, idx) => ({ ...it, order: idx }));
    updateDockConfig(reindexed, dockConfig.customItems || []);
  };

  const handleAddCustomButton = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLabel.trim()) return;
    const targetVal =
      newTarget.trim() ||
      (newActionType === 'tab'
        ? 'analytics'
        : newActionType === 'agent-prompt'
          ? 'Rangkum stok menipis dan omzet hari ini.'
          : '');
    const created: CustomDockItem = {
      id: `dock-custom-${Date.now()}`,
      label: newLabel.trim().slice(0, 14),
      iconName: newIconName,
      actionType: newActionType,
      target: targetVal,
      enabled: true,
      order: (dockConfig.customItems || []).length,
    };
    updateDockConfig(orderedBuiltIns, [...(dockConfig.customItems || []), created]);
    setNewLabel('');
    setNewTarget('');
  };

  const handleDeleteCustom = (id: string) => {
    const next = (dockConfig.customItems || []).filter((c) => c.id !== id);
    updateDockConfig(orderedBuiltIns, next);
  };

  const handleRunCustomItem = (item: CustomDockItem) => {
    feedbackAudio.playTap();
    if (item.actionType === 'scanner' && onOpenScanner) {
      onOpenScanner();
      return;
    }
    if (item.actionType === 'export-excel' && onExportExcel) {
      onExportExcel();
      return;
    }
    if (item.actionType === 'agent-prompt' && onAskAgentPrompt) {
      onAskAgentPrompt(item.target || item.label);
      return;
    }
    if (item.actionType === 'tab' && item.target in BUILTIN_META) {
      setActiveTab(item.target as ActiveTab);
      return;
    }
    if (item.actionType === 'external-url' && isSafeHttpUrl(item.target)) {
      const link = document.createElement('a');
      link.href = item.target;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  const isCompactDock =
    scrollDir === 'down' && scrollY > 120 && !isHovered && !isCustomizeOpen && !isMoreOpen;

  return (
    <>
      <nav
        ref={moreMenuRef}
        aria-label="Navigasi Utama Dock Bawah"
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        style={{ bottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
        className={`fixed left-1/2 -translate-x-1/2 z-40 max-w-[96vw] transition-transform duration-200 no-print ${
          isCompactDock ? 'scale-[0.97] opacity-95' : 'scale-100 opacity-100'
        }`}
      >
        {/* Popover Menu for Secondary Pages & Quick Tools */}
        {isMoreOpen && (
          <div className="mb-2.5 ml-auto w-64 glass-card rounded-2xl p-2 shadow-2xl space-y-1 animate-in fade-in duration-150">
            <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Menu Lainnya
            </div>
            {secondaryDockItems.map((item) => {
              const meta = BUILTIN_META[item.id as ActiveTab];
              if (!meta) return null;
              const Icon = meta.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    feedbackAudio.playTap();
                    setActiveTab(item.id as ActiveTab);
                    setIsMoreOpen(false);
                  }}
                  className={`w-full min-h-[42px] px-3 py-2 rounded-xl flex items-center gap-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                    isActive
                      ? 'skeuo-btn-primary'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{meta.fullTitle}</span>
                </button>
              );
            })}

            {visibleCustomItems.length > 0 && (
              <>
                <div className="h-px bg-slate-200/70 dark:bg-slate-800 my-1" />
                {visibleCustomItems.map((cItem) => {
                  const CIcon = renderCustomIcon(cItem.iconName);
                  return (
                    <button
                      key={cItem.id}
                      type="button"
                      onClick={() => {
                        handleRunCustomItem(cItem);
                        setIsMoreOpen(false);
                      }}
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl flex items-center gap-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 cursor-pointer"
                    >
                      <CIcon className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>{cItem.label}</span>
                    </button>
                  );
                })}
              </>
            )}

            <div className="h-px bg-slate-200/70 dark:bg-slate-800 my-1" />

            <button
              type="button"
              onClick={() => {
                feedbackAudio.playTap();
                toggleTheme();
              }}
              className="w-full min-h-[40px] px-3 py-2 rounded-xl flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                {currentTheme === 'dark' ? (
                  <Moon className="w-4 h-4 text-amber-400" />
                ) : (
                  <Sun className="w-4 h-4 text-amber-500" />
                )}
                <span>{currentTheme === 'dark' ? 'Mode Gelap Aktif' : 'Mode Terang Aktif'}</span>
              </span>
              <span className="text-[10px] text-slate-400">Ganti</span>
            </button>

            <button
              type="button"
              onClick={() => {
                feedbackAudio.playTap();
                setIsMoreOpen(false);
                setIsCustomizeOpen(true);
              }}
              className="w-full min-h-[40px] px-3 py-2 rounded-xl flex items-center gap-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 cursor-pointer"
            >
              <SlidersHorizontal className="w-4 h-4 text-slate-500 dark:text-slate-400" />
              <span>Atur Tombol Dock</span>
            </button>
          </div>
        )}

        <div
          className={`glass-card rounded-2xl flex items-center gap-1 transition-all duration-200 ${
            isCompactDock ? 'px-1.5 py-1 shadow-lg' : 'px-1.5 sm:px-2 py-1.5 shadow-xl'
          }`}
        >
          {primaryDockItems.map((item) => {
            const meta = BUILTIN_META[item.id as ActiveTab];
            if (!meta) return null;
            const Icon = meta.icon;
            const isActive = activeTab === item.id;
            const badge = item.id === 'stock' && lowStockCount > 0 ? lowStockCount : undefined;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  feedbackAudio.playTap();
                  setIsMoreOpen(false);
                  setActiveTab(item.id as ActiveTab);
                }}
                title={meta.fullTitle}
                aria-current={isActive ? 'page' : undefined}
                className={`relative min-h-[44px] px-2.5 sm:px-3.5 py-1.5 rounded-xl flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 text-xs font-semibold transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'skeuo-btn-primary'
                    : meta.isAgent
                      ? 'text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive
                      ? 'text-white'
                      : meta.isAgent
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-600 dark:text-slate-300'
                  }`}
                />
                <span className="text-[10px] sm:text-xs leading-none">{meta.label}</span>

                {badge !== undefined && (
                  <span
                    className={`px-1 py-0.2 rounded text-[9px] font-mono tabular-nums font-bold ${
                      isActive ? 'bg-white text-emerald-800' : 'bg-rose-600 text-white'
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}

          <div className="w-px h-6 bg-slate-300/70 dark:bg-slate-700/80 mx-0.5 shrink-0" />

          <button
            type="button"
            onClick={() => {
              feedbackAudio.playTap();
              setIsMoreOpen((v) => !v);
            }}
            title="Menu Lainnya: Belanja, Grafik, Laporan, Tema & Pengaturan"
            aria-expanded={isMoreOpen}
            className={`min-h-[44px] px-2.5 sm:px-3 py-1.5 rounded-xl flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-all ${
              isSecondaryActive || isMoreOpen
                ? 'skeuo-btn-primary'
                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
            }`}
          >
            <MoreHorizontal className="w-4 h-4 shrink-0" />
            <span className="text-[10px] sm:text-xs leading-none">
              {isSecondaryActive ? BUILTIN_META[activeTab]?.label || 'Lainnya' : 'Lainnya'}
            </span>
          </button>

          {scrollY > 240 && (
            <button
              type="button"
              onClick={() => {
                feedbackAudio.playTap();
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              title="Gulir Kembali ke Atas"
              aria-label="Kembali ke Atas"
              className="min-h-[44px] min-w-[44px] px-2 py-1.5 rounded-xl skeuo-btn-secondary flex items-center justify-center shrink-0 cursor-pointer"
            >
              <ArrowUp className="w-4 h-4" />
            </button>
          )}
        </div>
      </nav>

      {/* Inline Quick Customizer Modal for Bottom Dock */}
      {isCustomizeOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65">
          <div className="glass-card w-full max-w-lg rounded-3xl overflow-hidden flex flex-col max-h-[88vh]">
            <div className="px-5 py-4 border-b border-slate-200/70 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                  Atur Tombol Bottom Dock
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Urutkan, tampilkan/sembunyikan, atau tambah tombol cepat buatan sendiri
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCustomizeOpen(false)}
                className="p-1.5 rounded-xl skeuo-btn-secondary cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5 overflow-y-auto text-xs">
              {/* Built-in dock buttons */}
              <div className="space-y-2">
                <div className="font-bold text-slate-800 dark:text-slate-200">
                  Urutan &amp; Tampilan Tombol Bawaan
                </div>
                <div className="space-y-1.5">
                  {orderedBuiltIns.map((item, idx) => {
                    const meta = BUILTIN_META[item.id as ActiveTab];
                    if (!meta) return null;
                    const Icon = meta.icon;
                    return (
                      <div
                        key={item.id}
                        className="p-2.5 rounded-xl skeuo-well flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2">
                          <Icon className="w-4 h-4 text-emerald-600" />
                          <span className="font-semibold text-slate-800 dark:text-slate-100">
                            {meta.fullTitle}
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleMoveBuiltIn(idx, -1)}
                            disabled={idx === 0}
                            className="p-1 rounded-lg skeuo-btn-secondary disabled:opacity-40 cursor-pointer"
                            title="Geser kiri"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveBuiltIn(idx, 1)}
                            disabled={idx === orderedBuiltIns.length - 1}
                            className="p-1 rounded-lg skeuo-btn-secondary disabled:opacity-40 cursor-pointer"
                            title="Geser kanan"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={item.id === 'settings'}
                            onClick={() => handleToggleBuiltIn(item.id)}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                              item.enabled
                                ? 'skeuo-btn-primary'
                                : 'skeuo-btn-secondary opacity-60'
                            }`}
                          >
                            {item.enabled ? 'Tampil' : 'Sembunyi'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Add custom dock button */}
              <form onSubmit={handleAddCustomButton} className="space-y-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <Plus className="w-4 h-4 text-emerald-600" />
                  <span>Tambah Tombol Kustom di Dock</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    placeholder="Label pendek (cth: Cek Margin)"
                    className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    required
                  />
                  <select
                    value={newActionType}
                    onChange={(e) => setNewActionType(e.target.value as CustomDockItem['actionType'])}
                    className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    <option value="agent-prompt">Jalankan Prompt AI Agent</option>
                    <option value="export-excel">Unduh Excel Langsung</option>
                    <option value="scanner">Buka Pemindai Barcode</option>
                    <option value="tab">Buka Halaman Tertentu</option>
                    <option value="external-url">Buka Tautan HTTPS Luar</option>
                  </select>
                </div>

                {(newActionType === 'agent-prompt' ||
                  newActionType === 'external-url' ||
                  newActionType === 'tab') && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={newTarget}
                      onChange={(e) => setNewTarget(e.target.value)}
                      placeholder={
                        newActionType === 'agent-prompt'
                          ? 'Instruksi AI (cth: Cek barang hampir habis)'
                          : newActionType === 'tab'
                            ? 'Nama tab: analytics / pos / reports'
                            : 'https://...'
                      }
                      className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                    <select
                      value={newIconName}
                      onChange={(e) => setNewIconName(e.target.value)}
                      className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    >
                      <option value="sparkles">Ikon AI Kilau</option>
                      <option value="excel">Ikon Excel</option>
                      <option value="scan">Ikon Scan</option>
                      <option value="chart">Ikon Grafik</option>
                      <option value="pos">Ikon Kasir</option>
                      <option value="link">Ikon Tautan</option>
                    </select>
                  </div>
                )}

                <button type="submit" className="w-full py-2 rounded-xl skeuo-btn-primary font-semibold cursor-pointer">
                  + Pasang ke Bottom Dock
                </button>
              </form>

              {(dockConfig.customItems || []).length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-bold text-slate-700 dark:text-slate-300">Tombol Kustom Terpasang:</div>
                  {(dockConfig.customItems || []).map((c) => (
                    <div key={c.id} className="p-2.5 rounded-xl skeuo-well flex items-center justify-between gap-2">
                      <div>
                        <span className="font-bold">{c.label}</span>
                        <span className="ml-2 text-[10px] font-mono text-slate-500">({c.actionType})</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteCustom(c.id)}
                        className="p-1 text-rose-500 hover:text-rose-700 cursor-pointer"
                        title="Hapus tombol"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
