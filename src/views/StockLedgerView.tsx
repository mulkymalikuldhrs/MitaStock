/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  Layers,
  PlusCircle,
  MinusCircle,
  ClipboardCheck,
  Search,
  Filter,
  CheckCircle2,
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  RefreshCw,
} from 'lucide-react';
import { storage } from '../core/storage';
import { useTheme } from '../core/useTheme';
import { MovementType, StockMovement } from '../types';
import { feedbackAudio } from '../core/feedbackAudio';
import { offlineSyncQueue } from '../core/offlineSyncQueue';

interface StockLedgerViewProps {
  onRefresh: () => void;
}

export const StockLedgerView: React.FC<StockLedgerViewProps> = ({ onRefresh }) => {
  useTheme();
  const [activeForm, setActiveForm] = useState<'IN' | 'OUT' | 'ADJUSTMENT' | 'OPNAME' | null>(null);
  const [selectedProductId, setSelectedProductId] = useState('');
  const [quantityInput, setQuantityInput] = useState<number>(1);
  const [reasonInput, setReasonInput] = useState('');
  const [physicalCountInput, setPhysicalCountInput] = useState<number>(0);
  const [filterType, setFilterType] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const products = storage.getProducts();
  const activeProducts = products.filter((p) => p.status === 'active');
  const movements = storage.getMovements();

  // Selected product object
  const currentSelectedProduct = products.find((p) => p.id === selectedProductId);

  const handleExecuteMovement = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedbackMsg(null);

    if (!selectedProductId) {
      setFeedbackMsg({ type: 'error', text: 'Pilih produk terlebih dahulu.' });
      return;
    }

    const prod = products.find((p) => p.id === selectedProductId);
    if (!prod) return;

    if (activeForm === 'OPNAME') {
      if (isNaN(physicalCountInput) || physicalCountInput < 0) {
        setFeedbackMsg({ type: 'error', text: 'Hasil hitungan fisik tidak boleh bernilai negatif.' });
        return;
      }
      const res = storage.recordStockOpname(
        selectedProductId,
        Number(physicalCountInput),
        reasonInput.trim() || 'Hasil audit fisik berkala'
      );

      if (!res.success) {
        setFeedbackMsg({ type: 'error', text: res.error || 'Gagal merekonsiliasi stock opname.' });
        return;
      }

      const offlineSuffix = !offlineSyncQueue.isDeviceOnline()
        ? ' (Masuk antrean IndexedDB untuk batch sync saat online)'
        : '';
      setFeedbackMsg({
        type: 'success',
        text: `Stock Opname berhasil dicatat! Selisih: ${res.diff > 0 ? '+' : ''}${res.diff} ${prod.unit}. Saldo fisik disesuaikan menjadi ${physicalCountInput} ${prod.unit}.${offlineSuffix}`,
      });
    } else {
      if (!quantityInput || quantityInput <= 0) {
        setFeedbackMsg({ type: 'error', text: 'Jumlah kuantitas mutasi harus lebih besar dari 0.' });
        return;
      }
      const qty = activeForm === 'OUT' ? -Math.abs(quantityInput) : Math.abs(quantityInput);
      const res = storage.recordStockMovement({
        productId: selectedProductId,
        movementType: activeForm as MovementType,
        quantity: qty,
        costPerUnit: prod.costPrice,
        reason: reasonInput.trim() || `Pencatatan manual ${activeForm}`,
      });

      if (!res.success) {
        setFeedbackMsg({ type: 'error', text: res.error || 'Gagal memposting mutasi.' });
        return;
      }

      const offlineSuffix = !offlineSyncQueue.isDeviceOnline()
        ? ' (Masuk antrean IndexedDB untuk batch sync saat online)'
        : '';
      setFeedbackMsg({
        type: 'success',
        text: `Mutasi ${activeForm} berhasil diposting! Saldo baru ${prod.name}: ${res.movement?.balanceAfter} ${prod.unit}.${offlineSuffix}`,
      });
    }

    // Reset form
    feedbackAudio.playProductSaved();
    setQuantityInput(1);
    setReasonInput('');
    setActiveForm(null);
    onRefresh();
  };

  // Filtered movements
  const filteredMovements = movements.filter((m) => {
    const prod = products.find((p) => p.id === m.productId);
    const prodName = prod ? prod.name.toLowerCase() : '';
    const prodSku = prod ? prod.sku.toLowerCase() : '';
    const query = searchQuery.toLowerCase();

    const matchesSearch = prodName.includes(query) || prodSku.includes(query) || m.reason.toLowerCase().includes(query);
    const matchesType = filterType === 'ALL' || m.movementType === filterType;

    return matchesSearch && matchesType;
  });

  return (
    <div className="space-y-6">
      {/* Title & Action Buttons */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            Catatan Stok
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Barang masuk, keluar, penjualan kasir, dan cek fisik otomatis tercatat di sini.
          </p>
        </div>

        {/* Quick Action Buttons */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setActiveForm('IN');
              setSelectedProductId(activeProducts[0]?.id || '');
              setFeedbackMsg(null);
            }}
            className="skeuo-btn-primary min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Stok Masuk</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveForm('OUT');
              setSelectedProductId(activeProducts[0]?.id || '');
              setFeedbackMsg(null);
            }}
            className="skeuo-btn-secondary min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MinusCircle className="w-3.5 h-3.5" />
            <span>Stok Keluar</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveForm('OPNAME');
              setSelectedProductId(activeProducts[0]?.id || '');
              const p = activeProducts[0];
              if (p) setPhysicalCountInput(p.currentStock);
              setFeedbackMsg(null);
            }}
            className="skeuo-btn-secondary min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-bold text-sky-700 dark:text-sky-300 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span>Opname Fisik</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedbackMsg && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center gap-2 ${
            feedbackMsg.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200'
          }`}
        >
          {feedbackMsg.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
          )}
          <span>{feedbackMsg.text}</span>
        </div>
      )}

      {/* Movement Posting Form (Conditionally Rendered) */}
      {activeForm && (
        <div className="glass-card p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 space-y-4 animate-in fade-in duration-150">
          <div className="flex items-center justify-between pb-2 border-b border-slate-200/60 dark:border-slate-700/60">
            <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
              <span>Formulir Pencatatan:</span>
              <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900 text-emerald-800 dark:text-emerald-200 text-xs">
                {activeForm === 'IN'
                  ? 'Barang Masuk (Stok Masuk)'
                  : activeForm === 'OUT'
                  ? 'Barang Keluar (Stok Keluar / Rusak / Expired)'
                  : activeForm === 'OPNAME'
                  ? 'Audit Stock Opname Fisik'
                  : 'Penyesuaian Manual'}
              </span>
            </h3>
            <button
              type="button"
              onClick={() => setActiveForm(null)}
              className="text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
            >
              Tutup Form
            </button>
          </div>

          <form onSubmit={handleExecuteMovement} className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            {/* Product Picker */}
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Pilih Produk:
              </label>
              <select
                value={selectedProductId}
                onChange={(e) => {
                  setSelectedProductId(e.target.value);
                  const p = activeProducts.find((prod) => prod.id === e.target.value);
                  if (p && activeForm === 'OPNAME') {
                    setPhysicalCountInput(p.currentStock);
                  }
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-medium"
              >
                {activeProducts.length === 0 ? (
                  <option value="">Belum ada produk aktif di katalog</option>
                ) : (
                  activeProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (Stok Saat Ini: {p.currentStock} {p.unit})
                    </option>
                  ))
                )}
              </select>
            </div>

            {/* Quantity or Physical Count */}
            {activeForm === 'OPNAME' ? (
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Hasil Hitungan Fisik Riil:
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    value={physicalCountInput}
                    onChange={(e) => setPhysicalCountInput(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-blue-400 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono font-bold tabular-nums"
                  />
                  {currentSelectedProduct && (
                    <span className="text-slate-500 font-medium whitespace-nowrap">
                      {currentSelectedProduct.unit} (Sistem: {currentSelectedProduct.currentStock})
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Jumlah Kuantitas ({currentSelectedProduct?.unit || 'unit'}):
                </label>
                <input
                  type="number"
                  min="1"
                  value={quantityInput}
                  onChange={(e) => setQuantityInput(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono font-bold tabular-nums"
                />
              </div>
            )}

            {/* Reason */}
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Alasan Mutasi:
              </label>
              <input
                type="text"
                value={reasonInput}
                onChange={(e) => setReasonInput(e.target.value)}
                placeholder={
                  activeForm === 'IN'
                    ? 'Contoh: Restock toko, retur pelanggan'
                    : activeForm === 'OUT'
                    ? 'Contoh: Barang rusak, kedaluwarsa, pemakaian toko'
                    : 'Keterangan opname audit'
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>

            {/* Action commit */}
            <div className="md:col-span-3 flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setActiveForm(null)}
                className="skeuo-btn-secondary px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="skeuo-btn-primary px-5 py-2 rounded-xl text-xs font-bold cursor-pointer"
              >
                Posting ke Buku Besar
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Filter and Ledger Table */}
      <div className="glass-card rounded-2xl border border-slate-200/80 dark:border-slate-800/80 overflow-hidden space-y-4 p-5">
        <div className="flex flex-col md:flex-row items-center justify-between gap-3">
          {/* Search */}
          <div className="relative w-full md:w-80">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari mutasi produk atau alasan..."
              className="w-full pl-9 pr-4 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white/70 dark:bg-slate-900/70 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          {/* Type Filter */}
          <div className="skeuo-segmented flex items-center gap-1 overflow-x-auto w-full md:w-auto text-xs">
            {[
              { id: 'ALL', label: 'Semua Tipe' },
              { id: 'IN', label: 'Masuk (In)' },
              { id: 'OUT', label: 'Keluar (Out)' },
              { id: 'SALE', label: 'Kasir POS' },
              { id: 'PURCHASE_RECEIPT', label: 'Beli Supplier' },
              { id: 'OPNAME', label: 'Opname' },
              { id: 'INITIAL', label: 'Saldo Awal' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterType(tab.id)}
                className={`px-3 py-1.5 rounded-lg font-bold whitespace-nowrap transition-all cursor-pointer ${
                  filterType === tab.id
                    ? 'skeuo-btn-primary'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Ledger Table */}
        <div className="overflow-x-auto rounded-xl border border-slate-200/70 dark:border-slate-800/70">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-100/70 dark:bg-slate-800/70 text-slate-600 dark:text-slate-400 font-semibold border-b border-slate-200/80 dark:border-slate-800/80">
              <tr>
                <th className="py-3 px-3.5">Tanggal & Waktu</th>
                <th className="py-3 px-3.5">Nama Produk & SKU</th>
                <th className="py-3 px-3.5">Tipe Mutasi</th>
                <th className="py-3 px-3.5 text-right">Perubahan Kuantitas</th>
                <th className="py-3 px-3.5 text-right">Saldo Berjalan</th>
                <th className="py-3 px-3.5">Keterangan & Referensi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/60 font-mono">
              {filteredMovements.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400 font-sans">
                    Tidak ada catatan mutasi stok yang cocok.
                  </td>
                </tr>
              ) : (
                filteredMovements.map((mov) => {
                  const prod = products.find((p) => p.id === mov.productId);
                  const isPositive = mov.quantity > 0;

                  return (
                    <tr key={mov.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                      <td className="py-2.5 px-3.5 text-slate-500 text-[11px] whitespace-nowrap">
                        {new Date(mov.timestamp).toLocaleDateString('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>

                      <td className="py-2.5 px-3.5 font-sans">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {prod ? prod.name : 'Produk'}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {prod ? prod.sku : '-'}
                        </div>
                      </td>

                      <td className="py-2.5 px-3.5 whitespace-nowrap">
                        <span
                          className={`text-[11px] font-bold ${
                            mov.movementType === 'SALE'
                              ? 'text-blue-700 dark:text-blue-300'
                              : mov.movementType === 'PURCHASE_RECEIPT'
                              ? 'text-teal-700 dark:text-teal-300'
                              : mov.movementType === 'OPNAME'
                              ? 'text-purple-700 dark:text-purple-300'
                              : isPositive
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : 'text-rose-700 dark:text-rose-300'
                          }`}
                        >
                          {mov.movementType}
                        </span>
                      </td>

                      <td
                        className={`py-2.5 px-3.5 text-right font-bold tabular-nums whitespace-nowrap ${
                          isPositive
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {isPositive ? `+${mov.quantity}` : mov.quantity} {prod?.unit || ''}
                      </td>

                      <td className="py-2.5 px-3.5 text-right font-bold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                        {mov.balanceAfter} {prod?.unit || ''}
                      </td>

                      <td className="py-2.5 px-3.5 font-sans text-slate-600 dark:text-slate-400 text-xs">
                        <div className="truncate max-w-sm">
                          {mov.reason}
                          {mov.referenceId && (
                            <span className="font-mono text-slate-400 ml-1">
                              [{mov.referenceId}]
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
