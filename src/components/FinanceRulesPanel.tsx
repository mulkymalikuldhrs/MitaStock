/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  Workflow,
  Plus,
  Play,
  Trash2,
  X,
  CheckCircle2,
  Pencil,
} from 'lucide-react';
import {
  Expense,
  FinanceRule,
  FinanceRuleAction,
  FinanceRuleActionType,
  FinanceRuleCondition,
  FinanceRuleConditionField,
  FinanceRuleConditionOperator,
} from '../types';
import { storage } from '../core/storage';
import { EXPENSE_CATEGORIES, doesRuleMatchExpense } from '../core/financeAnalytics';
import { feedbackAudio } from '../core/feedbackAudio';

interface FinanceRulesPanelProps {
  expenses: Expense[];
  onApplied?: () => void;
}

const FIELD_LABELS: Record<FinanceRuleConditionField, string> = {
  description: 'Keterangan Biaya',
  category: 'Kategori Saat Ini',
  amount: 'Nominal (Rp)',
  paymentMethod: 'Metode Pembayaran',
};

const OP_LABELS: Record<FinanceRuleConditionOperator, string> = {
  contains: 'mengandung teks',
  equals: 'sama persis dengan',
  gt: 'lebih besar dari',
  lt: 'lebih kecil dari',
};

const ACTION_LABELS: Record<FinanceRuleActionType, string> = {
  set_category: 'Ubah Kategori Menjadi',
  add_tag: 'Tambahkan Tag Label',
  append_note: 'Tambahkan Catatan Ujung',
  create_restock_task: 'Buat Pengingat Belanja Barang',
};

export const FinanceRulesPanel: React.FC<FinanceRulesPanelProps> = ({
  expenses,
  onApplied,
}) => {
  const [version, setVersion] = useState(0);
  const [notice, setNotice] = useState<string>('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);

  // Form states
  const [name, setName] = useState('');
  const [matchMode, setMatchMode] = useState<'all' | 'any'>('any');
  const [conditions, setConditions] = useState<FinanceRuleCondition[]>([
    { id: 'c-1', field: 'description', operator: 'contains', value: '' },
  ]);
  const [actions, setActions] = useState<FinanceRuleAction[]>([
    { id: 'a-1', type: 'set_category', value: EXPENSE_CATEGORIES[0].name },
  ]);

  const rules = useMemo(() => {
    void version;
    return storage.getFinanceRules();
  }, [version]);

  const openNewModal = () => {
    setEditingRuleId(null);
    setName('');
    setMatchMode('any');
    setConditions([{ id: `c-${Date.now()}`, field: 'description', operator: 'contains', value: '' }]);
    setActions([{ id: `a-${Date.now()}`, type: 'set_category', value: EXPENSE_CATEGORIES[0].name }]);
    setIsModalOpen(true);
  };

  const openEditModal = (rule: FinanceRule) => {
    setEditingRuleId(rule.id);
    setName(rule.name);
    setMatchMode(rule.matchMode);
    setConditions(rule.conditions.map((c) => ({ ...c })));
    setActions(rule.actions.map((a) => ({ ...a })));
    setIsModalOpen(true);
  };

  const handleToggleEnabled = (rule: FinanceRule) => {
    storage.saveFinanceRule(
      {
        name: rule.name,
        enabled: !rule.enabled,
        matchMode: rule.matchMode,
        conditions: rule.conditions,
        actions: rule.actions,
        lastRunAt: rule.lastRunAt,
      },
      rule.id
    );
    feedbackAudio.playTap();
    setVersion((v) => v + 1);
  };

  const handleRunRule = (ruleId?: string) => {
    const res = storage.runFinanceRulesNow(ruleId);
    feedbackAudio.playProductSaved();
    setNotice(
      res.updatedExpenses > 0
        ? `${res.updatedExpenses} catatan biaya berhasil diperbarui otomatis oleh aturan.`
        : `Evaluasi selesai (${res.matchedRules} aturan cocok). Semua kategori sudah sesuai.`
    );
    setVersion((v) => v + 1);
    onApplied?.();
  };

  const handleDeleteRule = (ruleId: string) => {
    storage.deleteFinanceRule(ruleId);
    feedbackAudio.playTap();
    setVersion((v) => v + 1);
  };

  // Live preview count inside Rule Builder modal
  const liveModalMatchCount = useMemo(() => {
    const draftRule: FinanceRule = {
      id: 'draft',
      name: name || 'Draft',
      enabled: true,
      matchMode,
      conditions: conditions.filter((c) => c.value.trim().length > 0),
      actions,
      matchCount: 0,
      createdAt: '',
      updatedAt: '',
    };
    if (draftRule.conditions.length === 0) return 0;
    return expenses.filter((e) => doesRuleMatchExpense(e, draftRule)).length;
  }, [expenses, name, matchMode, conditions, actions]);

  const handleSaveRule = (e: React.FormEvent) => {
    e.preventDefault();
    const validConds = conditions.filter((c) => c.value.trim().length > 0);
    const validActs = actions.filter((a) => a.value.trim().length > 0);
    if (!name.trim() || validConds.length === 0 || validActs.length === 0) return;

    storage.saveFinanceRule(
      {
        name: name.trim(),
        enabled: true,
        matchMode,
        conditions: validConds,
        actions: validActs,
      },
      editingRuleId || undefined
    );
    feedbackAudio.playProductSaved();
    setIsModalOpen(false);
    setVersion((v) => v + 1);
  };

  return (
    <div className="space-y-4">
      {/* Header Strip */}
      <div className="glass-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Workflow className="w-5 h-5 text-emerald-600 mt-0.5 shrink-0" />
          <div>
            <h3 className="font-bold text-sm text-slate-900 dark:text-white">
              Aturan Otomatisasi Keuangan &amp; Kategori
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Setiap pengeluaran baru atau hasil impor CSV otomatis dikategorikan, diberi tag, atau membuat pengingat restok sesuai aturan Anda.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleRunRule()}
            className="skeuo-btn-secondary min-h-[38px] px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 text-emerald-600" />
            <span>Jalankan Semua Aturan</span>
          </button>

          <button
            type="button"
            onClick={openNewModal}
            className="skeuo-btn-primary min-h-[38px] px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Buat Aturan Baru</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="glass-card p-3.5 rounded-xl border-emerald-500/40 flex items-center justify-between gap-2 text-xs text-emerald-700 dark:text-emerald-300 font-semibold">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice('')}
            className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Rules List */}
      {rules.length === 0 ? (
        <div className="glass-card rounded-2xl py-12 px-5 text-center space-y-2 text-xs text-slate-500">
          <Workflow className="w-8 h-8 mx-auto opacity-30" />
          <p className="font-semibold text-slate-700 dark:text-slate-300">Belum ada aturan otomatis</p>
          <p>Buat aturan agar sistem langsung merapikan kategori biaya secara otomatis.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {rules.map((rule) => {
            const currentMatches = expenses.filter((e) => doesRuleMatchExpense(e, rule)).length;
            return (
              <div
                key={rule.id}
                className="glass-card rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={rule.enabled}
                      onClick={() => handleToggleEnabled(rule)}
                      className={`w-10 h-5.5 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                        rule.enabled ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`block w-4.5 h-4.5 rounded-full bg-white shadow transition-transform ${
                          rule.enabled ? 'translate-x-4.5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                    <h4 className="font-bold text-sm text-slate-900 dark:text-white truncate">
                      {rule.name}
                    </h4>
                  </div>

                  {/* Rule Logic Sentence */}
                  <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                    <div>
                      <span className="font-semibold text-slate-500 uppercase text-[10px] mr-1.5">
                        JIKA ({rule.matchMode === 'all' ? 'SEMUA' : 'SALAH SATU'}):
                      </span>
                      <span className="font-mono text-[11px]">
                        {rule.conditions
                          .map((c) => `${FIELD_LABELS[c.field]} ${OP_LABELS[c.operator]} "${c.value}"`)
                          .join(rule.matchMode === 'all' ? ' DAN ' : ' ATAU ')}
                      </span>
                    </div>
                    <div>
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400 uppercase text-[10px] mr-1.5">
                        MAKA:
                      </span>
                      <span className="font-mono text-[11px] font-semibold">
                        {rule.actions
                          .map((a) => `${ACTION_LABELS[a.type]}: "${a.value}"`)
                          .join(' · ')}
                      </span>
                    </div>
                  </div>

                  {/* Zero-pill plain inline metadata */}
                  <div className="text-[11px] text-slate-400 font-mono">
                    Cocok {currentMatches} catatan saat ini · Diterapkan {rule.matchCount || 0} kali
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={!rule.enabled}
                    onClick={() => handleRunRule(rule.id)}
                    className="skeuo-btn-secondary px-3 py-1.5 rounded-xl text-xs flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                  >
                    <Play className="w-3 h-3 text-emerald-600" />
                    <span>Jalankan</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(rule)}
                    className="skeuo-btn-secondary p-2 rounded-xl text-slate-600 dark:text-slate-300 cursor-pointer"
                    title="Edit aturan"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteRule(rule.id)}
                    className="skeuo-btn-secondary p-2 rounded-xl text-rose-500 cursor-pointer"
                    title="Hapus aturan"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Rule Builder Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
          <div className="glass-card w-full max-w-xl rounded-2xl shadow-2xl border border-slate-200/80 dark:border-slate-800/80 overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200/60 dark:border-slate-800/60 flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                {editingRuleId ? 'Edit Aturan Otomatis' : 'Buat Aturan Otomatis Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveRule} className="p-5 space-y-4 overflow-y-auto text-xs">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nama Aturan
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Tagih Listrik > Rp 200rb ke Utilitas Rutin"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                />
              </div>

              {/* Conditions */}
              <div className="skeuo-well p-3.5 rounded-xl space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    Jika Pengeluaran Memenuhi:
                  </span>
                  <select
                    value={matchMode}
                    onChange={(e) => setMatchMode(e.target.value as 'all' | 'any')}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  >
                    <option value="any">Salah Satu Kondisi (ATAU)</option>
                    <option value="all">Semua Kondisi (DAN)</option>
                  </select>
                </div>

                {conditions.map((cond, idx) => (
                  <div key={cond.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <select
                      value={cond.field}
                      onChange={(e) => {
                        const field = e.target.value as FinanceRuleConditionField;
                        setConditions((prev) =>
                          prev.map((c, i) =>
                            i === idx
                              ? {
                                  ...c,
                                  field,
                                  operator: field === 'amount' ? 'gt' : 'contains',
                                }
                              : c
                          )
                        );
                      }}
                      className="sm:col-span-4 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    >
                      <option value="description">Keterangan</option>
                      <option value="amount">Nominal (Rp)</option>
                      <option value="category">Kategori</option>
                    </select>

                    <select
                      value={cond.operator}
                      onChange={(e) => {
                        const operator = e.target.value as FinanceRuleConditionOperator;
                        setConditions((prev) =>
                          prev.map((c, i) => (i === idx ? { ...c, operator } : c))
                        );
                      }}
                      className="sm:col-span-3 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    >
                      {cond.field === 'amount' ? (
                        <>
                          <option value="gt">&gt; Lebih dari</option>
                          <option value="lt">&lt; Kurang dari</option>
                          <option value="equals">= Sama dengan</option>
                        </>
                      ) : (
                        <>
                          <option value="contains">Mengandung</option>
                          <option value="equals">Sama persis</option>
                        </>
                      )}
                    </select>

                    <input
                      type="text"
                      required
                      value={cond.value}
                      onChange={(e) => {
                        const value = e.target.value;
                        setConditions((prev) =>
                          prev.map((c, i) => (i === idx ? { ...c, value } : c))
                        );
                      }}
                      placeholder={cond.field === 'amount' ? '200000' : 'Kata kunci...'}
                      className="sm:col-span-4 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />

                    {conditions.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setConditions((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="sm:col-span-1 p-1.5 text-rose-500 hover:bg-rose-500/10 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}

                <button
                  type="button"
                  onClick={() =>
                    setConditions((prev) => [
                      ...prev,
                      { id: `c-${Date.now()}`, field: 'description', operator: 'contains', value: '' },
                    ])
                  }
                  className="text-emerald-600 dark:text-emerald-400 font-semibold hover:underline cursor-pointer"
                >
                  + Tambah Kondisi
                </button>
              </div>

              {/* Actions */}
              <div className="skeuo-well p-3.5 rounded-xl space-y-2.5">
                <span className="font-bold text-slate-800 dark:text-slate-200 block">
                  Maka Lakukan Aksi Otomatis:
                </span>

                {actions.map((act, idx) => (
                  <div key={act.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <select
                      value={act.type}
                      onChange={(e) => {
                        const type = e.target.value as FinanceRuleActionType;
                        setActions((prev) =>
                          prev.map((a, i) =>
                            i === idx
                              ? {
                                  ...a,
                                  type,
                                  value:
                                    type === 'set_category' ? EXPENSE_CATEGORIES[0].name : '',
                                }
                              : a
                          )
                        );
                      }}
                      className="sm:col-span-5 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    >
                      <option value="set_category">Ubah Kategori</option>
                      <option value="add_tag">Tambahkan Tag Label</option>
                      <option value="append_note">Tambahkan Catatan</option>
                      <option value="create_restock_task">Buat Task Pengingat Belanja</option>
                    </select>

                    {act.type === 'set_category' ? (
                      <select
                        value={act.value}
                        onChange={(e) => {
                          const value = e.target.value;
                          setActions((prev) =>
                            prev.map((a, i) => (i === idx ? { ...a, value } : a))
                          );
                        }}
                        className="sm:col-span-6 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      >
                        {EXPENSE_CATEGORIES.map((c) => (
                          <option key={c.name} value={c.name}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        required
                        value={act.value}
                        onChange={(e) => {
                          const value = e.target.value;
                          setActions((prev) =>
                            prev.map((a, i) => (i === idx ? { ...a, value } : a))
                          );
                        }}
                        placeholder={
                          act.type === 'add_tag'
                            ? 'Nama tag (mis. wajib-bulanan)'
                            : act.type === 'create_restock_task'
                            ? 'Nama produk yang diingatkan'
                            : 'Teks catatan tambahan'
                        }
                        className="sm:col-span-6 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      />
                    )}

                    {actions.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setActions((prev) => prev.filter((_, i) => i !== idx))}
                        className="sm:col-span-1 p-1.5 text-rose-500 hover:bg-rose-500/10 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}

                <button
                  type="button"
                  onClick={() =>
                    setActions((prev) => [
                      ...prev,
                      { id: `a-${Date.now()}`, type: 'add_tag', value: '' },
                    ])
                  }
                  className="text-emerald-600 dark:text-emerald-400 font-semibold hover:underline cursor-pointer"
                >
                  + Tambah Aksi
                </button>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-200/60 dark:border-slate-800/60">
                <span className="font-mono text-[11px] text-slate-500">
                  Pratinjau: cocok dengan {liveModalMatchCount} catatan biaya saat ini
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="skeuo-btn-secondary px-4 py-2 rounded-xl cursor-pointer"
                  >
                    Batal
                  </button>
                  <button type="submit" className="skeuo-btn-primary px-4 py-2 rounded-xl cursor-pointer">
                    Simpan Aturan
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
