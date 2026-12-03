/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { Upload, X, FileSpreadsheet, CheckCircle2, Sparkles, Download } from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  ParsedCsvTable,
  parseCsvTransactions,
  parseFlexibleAmount,
  parseFlexibleDate,
} from '../core/financeAnalytics';
import { storage } from '../core/storage';
import { getLocalDateKey } from '../core/dateUtils';
import { feedbackAudio } from '../core/feedbackAudio';

interface ExpenseCsvImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImported: (result: { importedCount: number; ruleMatchedCount: number }) => void;
}

const SAMPLE_CSV = `Tanggal,Keterangan,Kategori,Nominal
2026-12-01,Token PLN Toko Bulan Desember,Listrik & Utilitas,350000
2026-12-02,Beli Pertalite Motor Pengantaran,Transportasi & BBM,75000
2026-12-03,Kertas Thermal Kasir 80mm (10 Roll),Perlengkapan Toko,120000`;

function guessColumnIndex(headers: string[], candidates: string[]): number {
  const lower = headers.map((h) => h.toLowerCase().trim());
  for (const cand of candidates) {
    const idx = lower.findIndex((h) => h.includes(cand));
    if (idx !== -1) return idx;
  }
  return -1;
}

export const ExpenseCsvImportModal: React.FC<ExpenseCsvImportModalProps> = ({
  isOpen,
  onClose,
  onImported,
}) => {
  const [rawCsv, setRawCsv] = useState('');
  const [dateCol, setDateCol] = useState<number>(0);
  const [descCol, setDescCol] = useState<number>(1);
  const [amountCol, setAmountCol] = useState<number>(3);
  const [catCol, setCatCol] = useState<number>(2);
  const [fallbackCategory, setFallbackCategory] = useState<string>('Lain-lain');

  const parsed: ParsedCsvTable = useMemo(() => parseCsvTransactions(rawCsv), [rawCsv]);
  const tz = storage.getSettings().timezone;
  const todayStr = getLocalDateKey(new Date(), tz);

  const loadCsvContent = (text: string) => {
    setRawCsv(text);
    const tbl = parseCsvTransactions(text);
    if (tbl.headers.length > 0) {
      const d = guessColumnIndex(tbl.headers, ['tanggal', 'tgl', 'date', 'waktu']);
      const desc = guessColumnIndex(tbl.headers, ['keterangan', 'deskripsi', 'description', 'uraian', 'nama', 'merchant']);
      const amt = guessColumnIndex(tbl.headers, ['nominal', 'jumlah', 'amount', 'total', 'harga', 'nilai']);
      const cat = guessColumnIndex(tbl.headers, ['kategori', 'category', 'jenis']);
      setDateCol(d !== -1 ? d : 0);
      setDescCol(desc !== -1 ? desc : Math.min(1, tbl.headers.length - 1));
      setAmountCol(amt !== -1 ? amt : tbl.headers.length - 1);
      setCatCol(cat);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        loadCsvContent(reader.result);
      }
    };
    reader.readAsText(file);
  };

  const mappedRows = useMemo(() => {
    return parsed.rows
      .map((cols) => {
        const amount = parseFlexibleAmount(cols[amountCol] || '');
        const description = (cols[descCol] || '').trim() || 'Pengeluaran Impor CSV';
        const date = parseFlexibleDate(cols[dateCol] || '', todayStr);
        const category =
          catCol >= 0 && cols[catCol]?.trim() ? cols[catCol].trim() : fallbackCategory;
        return { date, description, category, amount };
      })
      .filter((r) => r.amount > 0);
  }, [parsed.rows, amountCol, descCol, dateCol, catCol, fallbackCategory, todayStr]);

  const handleConfirmImport = () => {
    if (mappedRows.length === 0) return;
    const res = storage.importExpensesBatch(
      mappedRows.map((r) => ({
        date: r.date,
        description: r.description,
        category: r.category,
        amount: r.amount,
      }))
    );
    feedbackAudio.playProductSaved();
    setRawCsv('');
    onImported(res);
    onClose();
  };

  const handleDownloadTemplate = () => {
    const blob = new Blob([SAMPLE_CSV], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Template_Mutasi_Biaya_MitaStock.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    feedbackAudio.playTap();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
      <div className="glass-card w-full max-w-2xl rounded-2xl shadow-2xl border border-slate-200/80 dark:border-slate-800/80 overflow-hidden max-h-[90vh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200/60 dark:border-slate-800/60 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                Impor Mutasi &amp; Biaya Operasional (CSV)
              </h3>
              <p className="text-[11px] text-slate-500">
                Pemetaan kolom otomatis + penerapan Aturan Kategori saat impor
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto text-xs">
          {/* Upload or Paste CSV */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="skeuo-btn-secondary px-3.5 py-2 rounded-xl flex items-center gap-2 cursor-pointer font-semibold">
              <Upload className="w-3.5 h-3.5 text-emerald-600" />
              <span>Pilih Berkas .CSV</span>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="text-slate-600 dark:text-slate-300 font-semibold hover:text-emerald-600 flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh Template</span>
              </button>
              <button
                type="button"
                onClick={() => loadCsvContent(SAMPLE_CSV)}
                className="text-emerald-600 dark:text-emerald-400 font-semibold hover:underline cursor-pointer"
              >
                Isi Contoh CSV Mutasi
              </button>
            </div>
          </div>

          <textarea
            rows={4}
            value={rawCsv}
            onChange={(e) => loadCsvContent(e.target.value)}
            placeholder="Tempel teks CSV di sini (pemisah koma atau titik koma) atau pilih berkas .csv di atas..."
            className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono text-[11px]"
          />

          {/* Column Mapping */}
          {parsed.headers.length > 0 && (
            <div className="skeuo-well p-3.5 rounded-xl space-y-3">
              <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center justify-between">
                <span>Pemetaan Kolom CSV ({parsed.rows.length} baris terbaca)</span>
                <span className="font-mono text-[11px] text-slate-500">
                  Pemisah: &quot;{parsed.delimiter}&quot;
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Kolom Tanggal</label>
                  <select
                    value={dateCol}
                    onChange={(e) => setDateCol(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  >
                    {parsed.headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h || `Kolom ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Kolom Keterangan</label>
                  <select
                    value={descCol}
                    onChange={(e) => setDescCol(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  >
                    {parsed.headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h || `Kolom ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Kolom Nominal</label>
                  <select
                    value={amountCol}
                    onChange={(e) => setAmountCol(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  >
                    {parsed.headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h || `Kolom ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Kolom Kategori</label>
                  <select
                    value={catCol}
                    onChange={(e) => setCatCol(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  >
                    <option value={-1}>Gunakan Default ({fallbackCategory})</option>
                    {parsed.headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h || `Kolom ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {catCol < 0 && (
                <div className="flex items-center gap-2 pt-1">
                  <span className="text-[11px] text-slate-500">Kategori Awal:</span>
                  <select
                    value={fallbackCategory}
                    onChange={(e) => setFallbackCategory(e.target.value)}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {/* Preview Table */}
          {mappedRows.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Pratinjau {mappedRows.length} Baris Siap Impor</span>
                </span>
                <span className="text-[11px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                  <Sparkles className="w-3 h-3" />
                  <span>Aturan Otomatis Aktif</span>
                </span>
              </div>
              <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-800/80">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-slate-100/80 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="py-2 px-3">Tanggal</th>
                      <th className="py-2 px-3">Keterangan</th>
                      <th className="py-2 px-3">Kategori</th>
                      <th className="py-2 px-3 text-right">Nominal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/60">
                    {mappedRows.slice(0, 5).map((r, i) => (
                      <tr key={i}>
                        <td className="py-1.5 px-3 font-mono whitespace-nowrap">{r.date}</td>
                        <td className="py-1.5 px-3">{r.description}</td>
                        <td className="py-1.5 px-3 text-slate-500">{r.category}</td>
                        <td className="py-1.5 px-3 text-right font-mono font-bold text-rose-600 dark:text-rose-400 tabular-nums whitespace-nowrap">
                          Rp {r.amount.toLocaleString('id-ID')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200/60 dark:border-slate-800/60 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="skeuo-btn-secondary px-4 py-2 rounded-xl text-xs cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={mappedRows.length === 0}
            onClick={handleConfirmImport}
            className="skeuo-btn-primary px-4 py-2 rounded-xl text-xs disabled:opacity-40 cursor-pointer"
          >
            Impor {mappedRows.length} Catatan Biaya
          </button>
        </div>
      </div>
    </div>
  );
};
