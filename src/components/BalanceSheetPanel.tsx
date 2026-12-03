/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { ChevronRight, Plus, Trash2, X, Scale, Landmark, Wallet } from 'lucide-react';
import { BalanceSheetGroup, StoreBalanceSheetData } from '../core/financeAnalytics';
import { FinanceAccountClassification, FinanceAccountGroup } from '../types';
import { storage } from '../core/storage';
import { feedbackAudio } from '../core/feedbackAudio';

interface BalanceSheetPanelProps {
  data: StoreBalanceSheetData;
  onChanged?: () => void;
}

const BalanceColumn: React.FC<{
  title: string;
  total: number;
  groups: BalanceSheetGroup[];
  emptyMessage: string;
  onDeleteManualAccount: (accountId: string) => void;
}> = ({ title, total, groups, emptyMessage, onDeleteManualAccount }) => {
  return (
    <div className="glass-card rounded-2xl p-5 flex flex-col justify-between space-y-4">
      <div className="space-y-4">
        {/* Column Header */}
        <div className="flex items-baseline justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{title}</p>
            <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              Rp {total.toLocaleString('id-ID')}
            </p>
          </div>
        </div>

        {/* Maybe-style Proportional Weight Bar + Unboxed Legend */}
        {groups.length > 0 && total > 0 && (
          <div className="space-y-2">
            <div className="flex w-full gap-1 h-2.5 rounded-full overflow-hidden">
              {groups.map((grp) => (
                <div
                  key={grp.id}
                  style={{
                    width: `${Math.max(grp.weightPct, grp.total > 0 ? 3 : 0)}%`,
                    backgroundColor: grp.color,
                  }}
                  className="h-full rounded-sm transition-all duration-300"
                  title={`${grp.name}: ${grp.weightPct.toFixed(1)}%`}
                />
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
              {groups.map((grp) => (
                <div key={grp.id} className="flex items-center gap-1.5">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: grp.color }}
                  />
                  <span>{grp.name}</span>
                  <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                    {grp.weightPct.toFixed(1)}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Collapsible Account Groups (Ported from _balance_sheet.html.erb) */}
        <div className="space-y-2.5 pt-1">
          {groups.length === 0 ? (
            <div className="skeuo-well rounded-xl py-6 px-4 text-center text-xs text-slate-400">
              {emptyMessage}
            </div>
          ) : (
            groups.map((grp, idx) => (
              <details
                key={grp.id}
                open={idx === 0}
                className="group rounded-xl border border-slate-200/70 dark:border-slate-800/70 bg-white/40 dark:bg-slate-900/30 overflow-hidden"
              >
                <summary className="list-none cursor-pointer px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs hover:bg-slate-100/60 dark:hover:bg-slate-800/40 transition-colors">
                  <div className="flex items-center gap-2 min-w-0">
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform group-open:rotate-90" />
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: grp.color }}
                    />
                    <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {grp.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0 font-mono tabular-nums">
                    <span className="text-[11px] text-slate-400">
                      {grp.weightPct.toFixed(0)}%
                    </span>
                    <span className="font-bold text-slate-900 dark:text-white">
                      Rp {grp.total.toLocaleString('id-ID')}
                    </span>
                  </div>
                </summary>

                <div className="divide-y divide-slate-200/60 dark:divide-slate-800/60 border-t border-slate-200/60 dark:border-slate-800/60">
                  {grp.items.map((item) => (
                    <div
                      key={item.id}
                      className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-slate-800 dark:text-slate-200 truncate">
                          {item.name}
                        </div>
                        {item.subtitle && (
                          <div className="text-[11px] text-slate-400 truncate">
                            {item.subtitle}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                          Rp {item.balance.toLocaleString('id-ID')}
                        </span>
                        {item.isManual && item.accountId && (
                          <button
                            type="button"
                            onClick={() => onDeleteManualAccount(item.accountId!)}
                            title="Hapus akun manual"
                            className="p-1 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </details>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export const BalanceSheetPanel: React.FC<BalanceSheetPanelProps> = ({ data, onChanged }) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [institution, setInstitution] = useState('');
  const [classification, setClassification] = useState<FinanceAccountClassification>('asset');
  const [group, setGroup] = useState<FinanceAccountGroup>('bank');
  const [balance, setBalance] = useState<number>(0);

  const handleSaveAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    storage.saveFinanceAccount({
      name: name.trim(),
      institution: institution.trim() || undefined,
      classification,
      group: classification === 'liability' ? 'debt' : group,
      balance: Math.max(0, balance),
    });
    feedbackAudio.playProductSaved();
    setName('');
    setInstitution('');
    setBalance(0);
    setModalOpen(false);
    onChanged?.();
  };

  const handleDeleteAccount = (accountId: string) => {
    storage.deleteFinanceAccount(accountId);
    feedbackAudio.playTap();
    onChanged?.();
  };

  return (
    <div className="space-y-4">
      {/* Net Worth Headline Card */}
      <div className="glass-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Scale className="w-4 h-4 text-emerald-600" />
            <span>Neraca Kekayaan Bersih Toko (Net Worth)</span>
          </div>
          <div
            className={`text-2xl sm:text-3xl font-bold font-mono tabular-nums ${
              data.netWorth >= 0
                ? 'text-slate-900 dark:text-white'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {data.netWorth < 0 ? '-' : ''}Rp {Math.abs(data.netWorth).toLocaleString('id-ID')}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Gabungan otomatis nilai stok gudang, kas POS/QRIS, faktur draft, dan rekening bank manual.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            feedbackAudio.playTap();
            setModalOpen(true);
          }}
          className="skeuo-btn-primary min-h-[40px] px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Rekening / Utang</span>
        </button>
      </div>

      {/* 2-Column Balance Sheet */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <BalanceColumn
          title="Total Aset Toko"
          total={data.totalAssets}
          groups={data.assetGroups}
          emptyMessage="Belum ada aset tercatat."
          onDeleteManualAccount={handleDeleteAccount}
        />
        <BalanceColumn
          title="Total Kewajiban & Utang"
          total={data.totalLiabilities}
          groups={data.liabilityGroups}
          emptyMessage="Tidak ada faktur draft atau utang usaha aktif."
          onDeleteManualAccount={handleDeleteAccount}
        />
      </div>

      {/* Modal Add Bank / Cash / Liability Account */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
          <div className="glass-card w-full max-w-md rounded-2xl shadow-2xl border border-slate-200/80 dark:border-slate-800/80 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200/60 dark:border-slate-800/60 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Landmark className="w-4 h-4 text-emerald-600" />
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                  Tambah Akun Neraca Toko
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveAccount} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setClassification('asset');
                    setGroup('bank');
                  }}
                  className={`py-2 px-3 rounded-xl font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                    classification === 'asset' ? 'skeuo-btn-primary' : 'skeuo-btn-secondary'
                  }`}
                >
                  <Wallet className="w-3.5 h-3.5" />
                  <span>Aset / Saldo</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setClassification('liability');
                    setGroup('debt');
                  }}
                  className={`py-2 px-3 rounded-xl font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                    classification === 'liability' ? 'skeuo-btn-primary' : 'skeuo-btn-secondary'
                  }`}
                >
                  <Scale className="w-3.5 h-3.5" />
                  <span>Utang / Kewajiban</span>
                </button>
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nama Akun
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={
                    classification === 'asset'
                      ? 'Contoh: Rekening BCA Toko / Brankas'
                      : 'Contoh: Kredit Modal Kerja BRI / Tempo Pemasok'
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                />
              </div>

              {classification === 'asset' && (
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Kelompok Aset
                  </label>
                  <select
                    value={group}
                    onChange={(e) => setGroup(e.target.value as FinanceAccountGroup)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  >
                    <option value="bank">Rekening Bank</option>
                    <option value="cash">Kas Tunai / Brankas</option>
                    <option value="qris">Dompet E-Wallet / QRIS</option>
                    <option value="receivable">Piutang Pelanggan / Aset Lain</option>
                  </select>
                </div>
              )}

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Bank / Pihak Terkait (Opsional)
                </label>
                <input
                  type="text"
                  value={institution}
                  onChange={(e) => setInstitution(e.target.value)}
                  placeholder="Contoh: Bank BCA / PT Sumber Makmur"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Saldo Saat Ini (Rp)
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  value={balance || ''}
                  onChange={(e) => setBalance(Math.max(0, Number(e.target.value) || 0))}
                  placeholder="Contoh: 15000000"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono font-bold"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="skeuo-btn-secondary px-4 py-2 rounded-xl cursor-pointer"
                >
                  Batal
                </button>
                <button type="submit" className="skeuo-btn-primary px-4 py-2 rounded-xl cursor-pointer">
                  Simpan Akun
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
