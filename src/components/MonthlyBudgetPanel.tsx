/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  Pencil,
  Check,
  PieChart,
} from 'lucide-react';
import { Expense } from '../types';
import { storage } from '../core/storage';
import { EXPENSE_CATEGORIES, getExpenseCategoryColor } from '../core/financeAnalytics';
import { getLocalYearMonthKey } from '../core/dateUtils';
import { BudgetDonutChart, DonutSegmentInput } from './BudgetDonutChart';
import { feedbackAudio } from '../core/feedbackAudio';

interface MonthlyBudgetPanelProps {
  expenses: Expense[];
  timezone?: string;
  onChanged?: () => void;
}

function shiftYearMonth(ym: string, deltaMonths: number): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, (m || 1) - 1 + deltaMonths, 1);
  const nextY = d.getFullYear();
  const nextM = String(d.getMonth() + 1).padStart(2, '0');
  return `${nextY}-${nextM}`;
}

function formatYearMonthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, (m || 1) - 1, 1);
  return d.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
}

export const MonthlyBudgetPanel: React.FC<MonthlyBudgetPanelProps> = ({
  expenses,
  timezone,
  onChanged,
}) => {
  const currentYm = getLocalYearMonthKey(new Date(), timezone);
  const [monthKey, setMonthKey] = useState<string>(currentYm);
  const [donutTab, setDonutTab] = useState<'actuals' | 'budgeted'>('actuals');
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [editingTotal, setEditingTotal] = useState(false);
  const [totalDraft, setTotalDraft] = useState<number>(0);
  const [editingCat, setEditingCat] = useState<string | null>(null);
  const [catDraft, setCatDraft] = useState<number>(0);
  const [version, setVersion] = useState(0);

  const budget = useMemo(() => {
    void version;
    return storage.getMonthlyBudget(monthKey);
  }, [monthKey, version]);

  // All categories known in presets + used in expenses + allocated
  const categoryNames = useMemo(() => {
    const names = new Set<string>(EXPENSE_CATEGORIES.map((c) => c.name));
    Object.keys(budget.allocations || {}).forEach((k) => names.add(k));
    expenses.forEach((e) => {
      if (e.category) names.add(e.category);
    });
    return Array.from(names);
  }, [budget.allocations, expenses]);

  // Monthly spent per category
  const spentByCategory = useMemo(() => {
    const map = new Map<string, number>();
    expenses.forEach((e) => {
      const ym = getLocalYearMonthKey(e.date || e.createdAt, timezone);
      if (ym === monthKey) {
        const cat = e.category || 'Lain-lain';
        map.set(cat, (map.get(cat) || 0) + e.amount);
      }
    });
    return map;
  }, [expenses, monthKey, timezone]);

  const totalSpent = useMemo(() => {
    let sum = 0;
    spentByCategory.forEach((v) => {
      sum += v;
    });
    return sum;
  }, [spentByCategory]);

  const totalAllocated = useMemo(() => {
    return categoryNames.reduce((sum, name) => sum + (budget.allocations[name] || 0), 0);
  }, [categoryNames, budget.allocations]);

  // Effective overall monthly budget: either explicit totalTarget or sum of category allocations
  const effectiveBudgetTotal =
    budget.totalTarget > 0 ? budget.totalTarget : totalAllocated;
  const isOverAllocated =
    budget.totalTarget > 0 && totalAllocated > budget.totalTarget;

  const donutSegments: DonutSegmentInput[] = useMemo(() => {
    if (donutTab === 'budgeted') {
      return categoryNames
        .map((cat) => ({
          id: cat,
          label: cat,
          value: budget.allocations[cat] || 0,
          color: getExpenseCategoryColor(cat),
        }))
        .filter((s) => s.value > 0);
    }

    return categoryNames
      .map((cat) => ({
        id: cat,
        label: cat,
        value: spentByCategory.get(cat) || 0,
        color: getExpenseCategoryColor(cat),
      }))
      .filter((s) => s.value > 0);
  }, [donutTab, categoryNames, budget.allocations, spentByCategory]);

  const unusedValue =
    donutTab === 'budgeted'
      ? Math.max(0, effectiveBudgetTotal - totalAllocated)
      : Math.max(0, effectiveBudgetTotal - totalSpent);

  const handleSaveTotalTarget = () => {
    storage.saveMonthlyBudget({
      monthKey,
      totalTarget: Math.max(0, totalDraft),
      allocations: budget.allocations,
    });
    feedbackAudio.playProductSaved();
    setEditingTotal(false);
    setVersion((v) => v + 1);
    onChanged?.();
  };

  const handleSaveCategoryAllocation = (catName: string) => {
    const nextAlloc = {
      ...budget.allocations,
      [catName]: Math.max(0, catDraft),
    };
    const sumAlloc = Object.values(nextAlloc).reduce((a, b) => a + b, 0);
    storage.saveMonthlyBudget({
      monthKey,
      totalTarget: budget.totalTarget > 0 ? budget.totalTarget : sumAlloc,
      allocations: nextAlloc,
    });
    feedbackAudio.playProductSaved();
    setEditingCat(null);
    setVersion((v) => v + 1);
    onChanged?.();
  };

  const isCurrentMonth = monthKey === currentYm;

  return (
    <div className="space-y-4">
      {/* Month Navigator Strip (Modeled on maybe-finance budgets/show.html.erb) */}
      <div className="glass-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="skeuo-well inline-flex items-center rounded-xl p-1 gap-1">
            <button
              type="button"
              onClick={() => {
                feedbackAudio.playTap();
                setMonthKey((m) => shiftYearMonth(m, -1));
              }}
              aria-label="Bulan sebelumnya"
              className="p-1.5 rounded-lg hover:bg-white/60 dark:hover:bg-slate-800/60 text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-3 text-xs font-bold text-slate-900 dark:text-white min-w-[130px] text-center">
              {formatYearMonthLabel(monthKey)}
            </span>
            <button
              type="button"
              onClick={() => {
                feedbackAudio.playTap();
                setMonthKey((m) => shiftYearMonth(m, 1));
              }}
              aria-label="Bulan berikutnya"
              className="p-1.5 rounded-lg hover:bg-white/60 dark:hover:bg-slate-800/60 text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {!isCurrentMonth && (
            <button
              type="button"
              onClick={() => {
                feedbackAudio.playTap();
                setMonthKey(currentYm);
              }}
              className="skeuo-btn-secondary px-3 py-1.5 rounded-xl text-xs cursor-pointer"
            >
              Bulan Ini
            </button>
          )}
        </div>

        {/* Monthly Total Target Editor */}
        <div className="flex items-center gap-2 text-xs">
          <span className="text-slate-500 dark:text-slate-400">Target Plafon Bulan:</span>
          {editingTotal ? (
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min="0"
                value={totalDraft || ''}
                onChange={(e) => setTotalDraft(Math.max(0, Number(e.target.value) || 0))}
                placeholder="Mis. 5000000"
                className="w-36 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono font-bold"
              />
              <button
                type="button"
                onClick={handleSaveTotalTarget}
                className="skeuo-btn-primary p-1.5 rounded-lg cursor-pointer"
                title="Simpan plafon bulanan"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setTotalDraft(effectiveBudgetTotal);
                setEditingTotal(true);
              }}
              className="skeuo-btn-secondary px-3 py-1.5 rounded-xl font-mono font-bold text-slate-900 dark:text-white flex items-center gap-1.5 cursor-pointer"
            >
              <span>Rp {effectiveBudgetTotal.toLocaleString('id-ID')}</span>
              <Pencil className="w-3 h-3 text-slate-400" />
            </button>
          )}
        </div>
      </div>

      {/* Main Budget Grid: Left Donut | Right Category Allocations */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Donut Card */}
        <div className="lg:col-span-5 glass-card rounded-2xl p-5 flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <PieChart className="w-4 h-4 text-emerald-600" />
              <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                Visualisasi Anggaran
              </h3>
            </div>
            <div className="skeuo-well inline-flex p-0.5 rounded-lg text-[11px]">
              <button
                type="button"
                onClick={() => setDonutTab('actuals')}
                className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                  donutTab === 'actuals'
                    ? 'skeuo-btn-primary'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Aktual
              </button>
              <button
                type="button"
                onClick={() => setDonutTab('budgeted')}
                className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                  donutTab === 'budgeted'
                    ? 'skeuo-btn-primary'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Alokasi
              </button>
            </div>
          </div>

          <BudgetDonutChart
            segments={donutSegments}
            totalPrimary={donutTab === 'budgeted' ? totalAllocated : totalSpent}
            totalSecondary={effectiveBudgetTotal}
            primaryCaption={donutTab === 'budgeted' ? 'Dialokasikan' : 'Terpakai Bulan Ini'}
            secondaryCaption="dari plafon"
            unusedValue={unusedValue}
            activeSegmentId={activeCategory}
            onSelectSegment={setActiveCategory}
          />

          {/* Summary Footnotes */}
          <div className="space-y-2 pt-2 border-t border-slate-200/60 dark:border-slate-800/60 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Total Terpakai</span>
              <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                Rp {totalSpent.toLocaleString('id-ID')}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Sisa Anggaran</span>
              <span
                className={`font-mono font-bold tabular-nums ${
                  effectiveBudgetTotal - totalSpent >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {effectiveBudgetTotal - totalSpent >= 0 ? '' : '-'}Rp{' '}
                {Math.abs(effectiveBudgetTotal - totalSpent).toLocaleString('id-ID')}
              </span>
            </div>

            {isOverAllocated && (
              <div className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-[11px]">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Total alokasi kategori (Rp {totalAllocated.toLocaleString('id-ID')}) melebihi plafon bulan sebesar Rp{' '}
                  {(totalAllocated - budget.totalTarget).toLocaleString('id-ID')}.
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Category Budget Rows */}
        <div className="lg:col-span-7 glass-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-200/60 dark:border-slate-800/60 pb-3">
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                Batas Anggaran per Kategori Biaya
              </h3>
              <p className="text-[11px] text-slate-500">
                Ketuk angka target untuk menyesuaikan alokasi anggaran kategori di bulan ini
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-200/60 dark:divide-slate-800/60">
            {categoryNames.map((catName) => {
              const color = getExpenseCategoryColor(catName);
              const spent = spentByCategory.get(catName) || 0;
              const allocated = budget.allocations[catName] || 0;
              const remaining = allocated - spent;
              const pct =
                allocated > 0
                  ? Math.min(100, (spent / allocated) * 100)
                  : spent > 0
                  ? 100
                  : 0;
              const overBudget = allocated > 0 && spent > allocated;
              const isFocused = activeCategory === catName;

              return (
                <div
                  key={catName}
                  onMouseEnter={() => setActiveCategory(catName)}
                  onMouseLeave={() => setActiveCategory(null)}
                  className={`py-3 px-2 rounded-xl transition-colors ${
                    isFocused ? 'bg-slate-100/70 dark:bg-slate-800/50' : ''
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: color }}
                      />
                      <span className="font-semibold text-slate-900 dark:text-white truncate">
                        {catName}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono font-bold text-slate-800 dark:text-slate-200 tabular-nums">
                        Rp {spent.toLocaleString('id-ID')}
                      </span>
                      <span className="text-slate-400">/</span>

                      {editingCat === catName ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min="0"
                            autoFocus
                            value={catDraft || ''}
                            onChange={(e) => setCatDraft(Math.max(0, Number(e.target.value) || 0))}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleSaveCategoryAllocation(catName);
                            }}
                            className="w-28 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs font-bold text-slate-900 dark:text-white"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveCategoryAllocation(catName)}
                            className="skeuo-btn-primary p-1 rounded-lg cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setCatDraft(allocated);
                            setEditingCat(catName);
                          }}
                          className="font-mono text-slate-500 hover:text-emerald-600 dark:hover:text-emerald-400 flex items-center gap-1 cursor-pointer tabular-nums"
                        >
                          <span>
                            {allocated > 0
                              ? `Rp ${allocated.toLocaleString('id-ID')}`
                              : 'Atur Target'}
                          </span>
                          <Pencil className="w-3 h-3 opacity-60" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Progress Bar & Remaining Readout */}
                  <div className="mt-2 flex items-center gap-3">
                    <div className="flex-1 h-2 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: overBudget ? '#e11d48' : color,
                        }}
                      />
                    </div>
                    <span
                      className={`text-[11px] font-mono tabular-nums whitespace-nowrap ${
                        overBudget
                          ? 'text-rose-600 dark:text-rose-400 font-bold'
                          : 'text-slate-500'
                      }`}
                    >
                      {allocated > 0
                        ? overBudget
                          ? `Melebihi Rp ${Math.abs(remaining).toLocaleString('id-ID')}`
                          : `Sisa Rp ${remaining.toLocaleString('id-ID')}`
                        : 'Tanpa target'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
