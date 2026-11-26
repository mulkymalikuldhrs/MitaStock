/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  Truck,
  Plus,
  FileText,
  UserCheck,
  CheckCircle2,
  AlertCircle,
  Building,
  Calendar,
  X,
  Trash2,
  ShoppingBag,
  ArrowRight,
  Clock,
  Scan,
} from 'lucide-react';
import { storage } from '../core/storage';
import { useTheme } from '../core/useTheme';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import { Supplier, Purchase, Product, RestockTask } from '../types';
import { feedbackAudio } from '../core/feedbackAudio';

interface PurchasingViewProps {
  onRefresh: () => void;
}

export const PurchasingView: React.FC<PurchasingViewProps> = ({ onRefresh }) => {
  useTheme();
  const [activeTab, setActiveTab] = useState<'purchases' | 'tasks' | 'suppliers'>('purchases');
  const [isNewPurchaseOpen, setIsNewPurchaseOpen] = useState(false);
  const [isNewSupplierOpen, setIsNewSupplierOpen] = useState(false);
  const [isNewTaskOpen, setIsNewTaskOpen] = useState(false);
  const [isPurchaseScannerOpen, setIsPurchaseScannerOpen] = useState(false);

  // New purchase state
  const [invoiceNumber, setInvoiceNumber] = useState('INV-014180');
  const [isCustomSupplier, setIsCustomSupplier] = useState(true);
  const [supplierId, setSupplierId] = useState('');
  const [customSupplierName, setCustomSupplierName] = useState('PT. Distribusi Sembako Makmur');
  const [purchaseNotes, setPurchaseNotes] = useState('');
  const [purchaseItems, setPurchaseItems] = useState<{
    productId?: string;
    productName?: string;
    isCustom?: boolean;
    quantity: number;
    costPerUnit: number;
  }[]>([
    {
      productName: 'Beras Rojolele Super 10 Kg',
      isCustom: true,
      quantity: 10,
      costPerUnit: 125000,
    },
  ]);
  const [purchaseError, setPurchaseError] = useState('');
  const [feedbackSuccess, setFeedbackSuccess] = useState('');

  // New supplier state
  const [supplierName, setSupplierName] = useState('');
  const [supplierPhone, setSupplierPhone] = useState('');
  const [supplierAddress, setSupplierAddress] = useState('');

  // New restock task state
  const [taskProductName, setTaskProductName] = useState('');
  const [taskQty, setTaskQty] = useState(10);
  const [taskSupplier, setTaskSupplier] = useState('');
  const [taskCost, setTaskCost] = useState(0);
  const [taskPriority, setTaskPriority] = useState<RestockTask['priority']>('HIGH');

  const products = storage.getProducts();
  const suppliers = storage.getSuppliers();
  const purchases = storage.getPurchases();
  const tasks = storage.getTasks();

  const handleAddPurchaseItem = () => {
    if (products.length > 0) {
      const p = products[0];
      setPurchaseItems((prev) => [
        ...prev,
        { productId: p.id, productName: p.name, isCustom: false, quantity: 10, costPerUnit: p.costPrice },
      ]);
    } else {
      setPurchaseItems((prev) => [
        ...prev,
        { productName: '', isCustom: true, quantity: 1, costPerUnit: 0 },
      ]);
    }
  };

  const handleUpdateItem = (index: number, field: string, value: any) => {
    setPurchaseItems((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };
      if (field === 'productId') {
        const p = products.find((prod) => prod.id === value);
        if (p) {
          copy[index].costPerUnit = p.costPrice;
          copy[index].productName = p.name;
        }
      }
      return copy;
    });
  };

  const handleToggleCustomItem = (index: number) => {
    setPurchaseItems((prev) => {
      const copy = [...prev];
      const current = copy[index];
      const willBeCustom = !current.isCustom;
      copy[index] = {
        ...current,
        isCustom: willBeCustom,
        productId: willBeCustom ? undefined : products[0]?.id,
        productName: willBeCustom ? (current.productName || '') : products[0]?.name,
        costPerUnit: willBeCustom ? current.costPerUnit : (products[0]?.costPrice || 0),
      };
      return copy;
    });
  };

  const handleRemoveItem = (index: number) => {
    setPurchaseItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSavePurchase = (e: React.FormEvent) => {
    e.preventDefault();
    setPurchaseError('');

    const resolvedSupplier = isCustomSupplier ? customSupplierName.trim() : supplierId;
    if (!resolvedSupplier) {
      setPurchaseError('Pemasok (Supplier) wajib diisi atau dipilih.');
      return;
    }

    if (purchaseItems.length === 0) {
      setPurchaseError('Tambahkan minimal satu baris barang belanjaan.');
      return;
    }

    // Validate item names
    for (const it of purchaseItems) {
      if (it.isCustom && !it.productName?.trim()) {
        setPurchaseError('Nama produk custom tidak boleh kosong.');
        return;
      }
      if (it.quantity <= 0) {
        setPurchaseError('Jumlah masuk barang harus lebih dari 0.');
        return;
      }
    }

    const res = storage.executeAtomicPurchase({
      invoiceNumber: invoiceNumber.trim(),
      supplierId: isCustomSupplier ? undefined : supplierId,
      supplierName: isCustomSupplier ? customSupplierName.trim() : undefined,
      items: purchaseItems.map((it) => ({
        productId: it.isCustom ? undefined : it.productId,
        productName: it.isCustom ? it.productName?.trim() : undefined,
        quantity: it.quantity,
        costPerUnit: it.costPerUnit,
      })),
      notes: purchaseNotes.trim(),
    });

    if (!res.success) {
      setPurchaseError(res.error || 'Gagal menyimpan faktur pembelian.');
      return;
    }

    feedbackAudio.playProductSaved();
    setFeedbackSuccess(
      `Faktur pembelian ${invoiceNumber} berhasil diposting! Stok barang telah diperbarui di gudang.`
    );
    setIsNewPurchaseOpen(false);
    setPurchaseItems([]);
    setInvoiceNumber(`INV-${Date.now().toString().slice(-6)}`);
    onRefresh();
  };

  const handleSaveSupplier = (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierName.trim()) return;

    storage.saveSupplier({
      name: supplierName.trim(),
      phone: supplierPhone.trim(),
      address: supplierAddress.trim(),
      status: 'active',
    });

    feedbackAudio.playProductSaved();
    setSupplierName('');
    setSupplierPhone('');
    setSupplierAddress('');
    setIsNewSupplierOpen(false);
    onRefresh();
  };

  const handleSaveTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskProductName.trim()) return;

    storage.saveTask({
      productName: taskProductName.trim(),
      targetQuantity: taskQty,
      supplierName: taskSupplier.trim() || undefined,
      estimatedCost: taskCost || 0,
      priority: taskPriority,
      status: 'PENDING',
    });

    setTaskProductName('');
    setTaskQty(10);
    setTaskSupplier('');
    setTaskCost(0);
    setIsNewTaskOpen(false);
    onRefresh();
  };

  const handleConvertTaskToInvoice = (task: RestockTask) => {
    const matchedProd = products.find(
      (p) =>
        (task.productId && p.id === task.productId) ||
        p.name.toLowerCase() === task.productName.toLowerCase()
    );
    const matchedSup = task.supplierName
      ? suppliers.find((s) => s.name.toLowerCase() === task.supplierName!.toLowerCase())
      : undefined;

    setInvoiceNumber(`INV-${Date.now().toString().slice(-6)}`);
    if (matchedSup) {
      setIsCustomSupplier(false);
      setSupplierId(matchedSup.id);
    } else {
      setIsCustomSupplier(true);
      setCustomSupplierName(task.supplierName || suppliers[0]?.name || 'PT. Distribusi Sembako Makmur');
    }
    setPurchaseItems([
      {
        productId: matchedProd?.id,
        productName: matchedProd ? matchedProd.name : task.productName,
        isCustom: !matchedProd,
        quantity: task.targetQuantity,
        costPerUnit:
          task.estimatedCost > 0 && task.targetQuantity > 0
            ? Math.round(task.estimatedCost / task.targetQuantity)
            : matchedProd?.costPrice || 125000,
      },
    ]);
    setPurchaseNotes(`Dibuat dari pengingat belanja: ${task.productName}`);
    setIsNewPurchaseOpen(true);
  };

  const handlePurchaseBarcodeScanned = (code: string, matched?: Product) => {
    if (matched) {
      setPurchaseItems((prev) => [
        ...prev,
        {
          productId: matched.id,
          productName: matched.name,
          isCustom: false,
          quantity: 10,
          costPerUnit: matched.costPrice,
        },
      ]);
    } else {
      setPurchaseItems((prev) => [
        ...prev,
        {
          productName: `Produk (${code})`,
          isCustom: true,
          quantity: 1,
          costPerUnit: 0,
        },
      ]);
    }
  };

  const purchaseGrandTotal = purchaseItems.reduce(
    (acc, it) => acc + (Number(it.quantity) || 0) * (Number(it.costPerUnit) || 0),
    0
  );

  return (
    <div className="space-y-6">
      {/* Header and Tab Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
            <Truck className="w-5 h-5 text-emerald-600" />
            <span>Penerimaan Faktur Pembelian & Pemasok</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Catat pengiriman barang masuk dari supplier, update HPP modal berjalan, dan kelola pengingat belanja
          </p>
        </div>

        <div className="flex items-center gap-2">
          {activeTab === 'purchases' && (
            <button
              onClick={() => {
                setIsNewPurchaseOpen(true);
                setInvoiceNumber(
                  purchases.length === 0 ? 'INV-014180' : `INV-${Date.now().toString().slice(-6)}`
                );
                if (!supplierId && suppliers.length > 0) setSupplierId(suppliers[0].id);
                setIsCustomSupplier(true);
                setCustomSupplierName(suppliers[0]?.name || 'PT. Distribusi Sembako Makmur');
                if (purchaseItems.length === 0) {
                  const firstProd = products[0];
                  setPurchaseItems([
                    {
                      productId: firstProd?.id,
                      productName: firstProd?.name || 'Beras Rojolele Super 10 Kg',
                      isCustom: !firstProd,
                      quantity: 10,
                      costPerUnit: firstProd?.costPrice || 125000,
                    },
                  ]);
                }
                setPurchaseError('');
              }}
              className="skeuo-btn-primary px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Input Faktur Masuk</span>
            </button>
          )}

          {activeTab === 'tasks' && (
            <button
              onClick={() => setIsNewTaskOpen(true)}
              className="skeuo-btn-primary px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Pengingat Belanja</span>
            </button>
          )}

          {activeTab === 'suppliers' && (
            <button
              onClick={() => setIsNewSupplierOpen(true)}
              className="skeuo-btn-primary px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Pemasok</span>
            </button>
          )}
        </div>
      </div>

      {/* Tab Switcher */}
      <div className="skeuo-segmented inline-flex flex-wrap items-center gap-1.5 text-xs">
        <button
          onClick={() => setActiveTab('purchases')}
          className={`py-2 px-4 rounded-xl font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'purchases'
              ? 'skeuo-btn-primary'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>Faktur Pembelian ({purchases.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('tasks')}
          className={`py-2 px-4 rounded-xl font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'tasks'
              ? 'skeuo-btn-primary'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <ShoppingBag className="w-4 h-4" />
          <span>Pengingat Belanja ({tasks.filter((t) => t.status === 'PENDING').length})</span>
        </button>

        <button
          onClick={() => setActiveTab('suppliers')}
          className={`py-2 px-4 rounded-xl font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'suppliers'
              ? 'skeuo-btn-primary'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Building className="w-4 h-4" />
          <span>Daftar Pemasok ({suppliers.length})</span>
        </button>
      </div>

      {feedbackSuccess && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>{feedbackSuccess}</span>
          </div>
          <button onClick={() => setFeedbackSuccess('')} className="text-slate-400 hover:text-slate-600">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* TAB 1: PURCHASES TABLE */}
      {activeTab === 'purchases' && (
        <div className="glass-card rounded-2xl border border-slate-200/80 dark:border-slate-800/80 overflow-hidden">
          {purchases.length === 0 ? (
            <div className="p-12 text-center text-slate-400 text-xs space-y-2">
              <Truck className="w-10 h-10 mx-auto opacity-30" />
              <p className="font-semibold text-slate-700 dark:text-slate-300">
                Belum ada catatan faktur pembelian
              </p>
              <p>Klik tombol &quot;Input Faktur Masuk&quot; untuk mencatat pengiriman barang dari pemasok.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100/70 dark:bg-slate-800/70 text-slate-600 dark:text-slate-400 font-semibold border-b border-slate-200/80 dark:border-slate-800/80">
                  <tr>
                    <th className="py-3 px-4">No. Faktur / Surat Jalan</th>
                    <th className="py-3 px-4">Pemasok</th>
                    <th className="py-3 px-4">Tanggal Terima</th>
                    <th className="py-3 px-4">Rincian Barang</th>
                    <th className="py-3 px-4 text-right">Total Nilai Faktur</th>
                    <th className="py-3 px-4 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/60">
                  {purchases.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-mono font-bold text-slate-900 dark:text-white">
                        {p.invoiceNumber}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-800 dark:text-slate-200">
                        {p.supplierNameSnapshot}
                      </td>
                      <td className="py-3 px-4 text-slate-500 text-[11px]">
                        {new Date(p.createdAt).toLocaleDateString('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                        <div className="space-y-0.5">
                          {p.items.map((it) => (
                            <div key={it.id} className="text-[11px]">
                              • {it.productNameSnapshot} x{it.quantity} (@Rp {it.costPerUnit.toLocaleString('id-ID')})
                            </div>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                        Rp {p.totalAmount.toLocaleString('id-ID')}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className="text-[10px] px-2 py-0.5 rounded font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
                          {p.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: RESTOCK TASKS (PENGINGAT BELANJA) */}
      {activeTab === 'tasks' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {tasks.length === 0 ? (
              <div className="col-span-full p-12 text-center text-slate-400 text-xs space-y-2 glass-card rounded-2xl">
                <ShoppingBag className="w-10 h-10 mx-auto opacity-30" />
                <p className="font-semibold text-slate-700 dark:text-slate-300">
                  Tidak ada tugas pengingat belanja
                </p>
                <p>Tambah pengingat belanja untuk mencatat barang habis atau jadwal pasokan toko.</p>
              </div>
            ) : (
              tasks.map((t) => (
                <div
                  key={t.id}
                  className={`p-4 rounded-2xl glass-card border flex flex-col justify-between space-y-3 ${
                    t.status === 'COMPLETED' ? 'opacity-60 border-slate-200' : 'border-slate-300 dark:border-slate-700'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase ${
                          t.priority === 'HIGH'
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                            : 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                        }`}
                      >
                        Prioritas {t.priority}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {new Date(t.createdAt).toLocaleDateString('id-ID')}
                      </span>
                    </div>
                    <h3 className="font-bold text-slate-900 dark:text-white text-sm">
                      {t.productName}
                    </h3>
                    <div className="text-xs text-slate-500 dark:text-slate-400 space-y-0.5">
                      <div>Target Beli: <strong className="text-slate-800 dark:text-slate-200">{t.targetQuantity} unit</strong></div>
                      <div>Pemasok: <strong className="text-slate-800 dark:text-slate-200">{t.supplierName || 'Umum'}</strong></div>
                      {t.estimatedCost > 0 && (
                        <div>Estimasi Modal: <strong className="text-emerald-600 font-mono">Rp {t.estimatedCost.toLocaleString('id-ID')}</strong></div>
                      )}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800/60 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => {
                        storage.deleteTask(t.id);
                        onRefresh();
                      }}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 transition-colors"
                      title="Hapus Pengingat"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>

                    {t.status === 'PENDING' ? (
                      <button
                        type="button"
                        onClick={() => handleConvertTaskToInvoice(t)}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center gap-1 shadow-sm transition-colors cursor-pointer"
                      >
                        <span>Posting ke Faktur</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <span className="text-[11px] font-semibold text-emerald-600 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Selesai Dibelanjakan</span>
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 3: SUPPLIERS */}
      {activeTab === 'suppliers' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {suppliers.map((sup) => (
            <div
              key={sup.id}
              className="glass-card p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 space-y-2"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">{sup.name}</h3>
                <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 font-semibold">
                  {sup.status}
                </span>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1">
                <div>Telp: {sup.phone || '-'}</div>
                <div>Alamat: {sup.address || '-'}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* MODAL: INPUT PURCHASE INVOICE */}
      {isNewPurchaseOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 animate-in fade-in duration-200">
          <div className="glass-card w-full max-w-2xl rounded-2xl shadow-2xl border border-slate-200/80 dark:border-slate-800/80 overflow-hidden flex flex-col max-h-[92vh]">
            <div className="px-6 py-4 border-b border-slate-200/60 dark:border-slate-800/60 flex items-center justify-between bg-emerald-500/5">
              <h3 className="font-bold text-slate-900 dark:text-white text-base flex items-center gap-2">
                <Truck className="w-5 h-5 text-emerald-600" />
                <span>Penerimaan Faktur Pembelian Supplier</span>
              </h3>
              <button
                onClick={() => setIsNewPurchaseOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePurchase} className="p-6 overflow-y-auto space-y-4 text-xs">
              {purchaseError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{purchaseError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* No. Faktur / Surat Jalan */}
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    No. Faktur / Surat Jalan:
                  </label>
                  <input
                    type="text"
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    placeholder="INV-014180"
                    required
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono uppercase font-bold"
                  />
                </div>

                {/* Pemasok (Supplier) */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-medium text-slate-700 dark:text-slate-300">
                      Pemasok (Supplier):
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const nextCustom = !isCustomSupplier;
                        setIsCustomSupplier(nextCustom);
                        if (!nextCustom && !supplierId && suppliers.length > 0) {
                          setSupplierId(suppliers[0].id);
                        }
                      }}
                      className="text-[10px] text-emerald-600 hover:text-emerald-700 font-semibold cursor-pointer"
                    >
                      {isCustomSupplier ? '← Pilih dari Daftar' : '+ Ketik Nama Pemasok Baru'}
                    </button>
                  </div>

                  {isCustomSupplier ? (
                    <input
                      type="text"
                      value={customSupplierName}
                      onChange={(e) => setCustomSupplierName(e.target.value)}
                      placeholder="PT. Distribusi Sembako Makmur"
                      required
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-medium"
                    />
                  ) : (
                    <select
                      value={supplierId || suppliers[0]?.id || ''}
                      onChange={(e) => setSupplierId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-medium"
                    >
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              {/* Daftar Barang Masuk */}
              <div className="space-y-2 pt-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    Daftar Barang Masuk:
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setIsPurchaseScannerOpen(true)}
                      className="text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-emerald-600 flex items-center gap-1 cursor-pointer"
                    >
                      <Scan className="w-3.5 h-3.5" />
                      <span>Pindai Barcode</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleAddPurchaseItem}
                      className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah Baris Barang</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {purchaseItems.map((item, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 grid grid-cols-12 gap-2 items-center"
                    >
                      {/* Produk */}
                      <div className="col-span-12 sm:col-span-5">
                        <div className="flex items-center justify-between mb-0.5">
                          <label className="text-[10px] text-slate-400 font-medium">Produk:</label>
                          <button
                            type="button"
                            onClick={() => handleToggleCustomItem(idx)}
                            className="text-[9px] text-emerald-600 hover:underline cursor-pointer"
                          >
                            {item.isCustom ? '← Pilih dari Katalog' : '+ Ketik Nama Barang'}
                          </button>
                        </div>

                        {item.isCustom ? (
                          <input
                            type="text"
                            value={item.productName || ''}
                            onChange={(e) => handleUpdateItem(idx, 'productName', e.target.value)}
                            placeholder="Beras Rojolele Super 10 Kg"
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-medium text-xs"
                          />
                        ) : (
                          <select
                            value={item.productId}
                            onChange={(e) => handleUpdateItem(idx, 'productId', e.target.value)}
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-medium text-xs"
                          >
                            {products.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>

                      {/* Jumlah Masuk */}
                      <div className="col-span-5 sm:col-span-3">
                        <label className="text-[10px] text-slate-400 font-medium">Jumlah Masuk:</label>
                        <input
                          type="number"
                          min="1"
                          value={item.quantity}
                          onChange={(e) => handleUpdateItem(idx, 'quantity', Number(e.target.value))}
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono text-xs tabular-nums font-bold"
                        />
                      </div>

                      {/* Harga Beli Satuan */}
                      <div className="col-span-5 sm:col-span-3">
                        <label className="text-[10px] text-slate-400 font-medium">Harga Beli Satuan:</label>
                        <input
                          type="number"
                          min="0"
                          value={item.costPerUnit}
                          onChange={(e) => handleUpdateItem(idx, 'costPerUnit', Number(e.target.value))}
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono text-xs tabular-nums font-bold"
                        />
                      </div>

                      {/* Delete button */}
                      <div className="col-span-2 sm:col-span-1 pt-3 text-center">
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(idx)}
                          className="p-1 rounded text-rose-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950 transition-colors"
                        >
                          <Trash2 className="w-4 h-4 mx-auto" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Subtotal & Grand Total */}
                <div className="pt-3 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 flex items-center justify-between">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    Total Nilai Faktur:
                  </span>
                  <span className="font-mono text-base font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    Rp {purchaseGrandTotal.toLocaleString('id-ID')}
                  </span>
                </div>
              </div>

              {/* Catatan Faktur */}
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Catatan Faktur:
                </label>
                <input
                  type="text"
                  value={purchaseNotes}
                  onChange={(e) => setPurchaseNotes(e.target.value)}
                  placeholder="Keterangan pengiriman, tempo bayar, dsb."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                />
              </div>

              {/* Footer Buttons */}
              <div className="pt-3 flex justify-end gap-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsNewPurchaseOpen(false)}
                  className="skeuo-btn-secondary px-4 py-2 rounded-xl cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="skeuo-btn-primary px-5 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Posting & Tambah Stok</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADD RESTOCK TASK */}
      {isNewTaskOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 animate-in fade-in duration-200">
          <div className="glass-card w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-bold text-slate-900 dark:text-white text-base flex items-center gap-2">
                <ShoppingBag className="w-5 h-5 text-emerald-600" />
                <span>Tambah Pengingat Belanja</span>
              </h3>
              <button onClick={() => setIsNewTaskOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveTask} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nama Barang Belanjaan:
                </label>
                <input
                  type="text"
                  value={taskProductName}
                  onChange={(e) => setTaskProductName(e.target.value)}
                  placeholder="Contoh: Beras Rojolele 10 Kg"
                  required
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-medium"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Jumlah Target:
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={taskQty}
                    onChange={(e) => setTaskQty(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Prioritas:
                  </label>
                  <select
                    value={taskPriority}
                    onChange={(e) => setTaskPriority(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-semibold"
                  >
                    <option value="HIGH">Tinggi (Mendesak)</option>
                    <option value="MEDIUM">Sedang (Rutin)</option>
                    <option value="LOW">Rendah (Opsional)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Pemasok / Toko Grosir:
                </label>
                <input
                  type="text"
                  value={taskSupplier}
                  onChange={(e) => setTaskSupplier(e.target.value)}
                  placeholder="PT. Distribusi Sembako Makmur"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Estimasi Total Modal:
                </label>
                <input
                  type="number"
                  min="0"
                  value={taskCost}
                  onChange={(e) => setTaskCost(Number(e.target.value))}
                  placeholder="1250000"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsNewTaskOpen(false)}
                  className="skeuo-btn-secondary px-4 py-2 rounded-xl cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="skeuo-btn-primary px-5 py-2 rounded-xl cursor-pointer"
                >
                  Simpan Pengingat
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADD NEW SUPPLIER */}
      {isNewSupplierOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 animate-in fade-in duration-200">
          <div className="glass-card w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-bold text-slate-900 dark:text-white text-base">
                Tambah Pemasok Baru
              </h3>
              <button onClick={() => setIsNewSupplierOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSupplier} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nama Pemasok / Perusahaan:
                </label>
                <input
                  type="text"
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  placeholder="PT. Sumber Pangan Jaya"
                  required
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-medium"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nomor Telepon / WhatsApp:
                </label>
                <input
                  type="text"
                  value={supplierPhone}
                  onChange={(e) => setSupplierPhone(e.target.value)}
                  placeholder="0812-xxxx-xxxx"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Alamat Kantor / Gudang:
                </label>
                <textarea
                  value={supplierAddress}
                  onChange={(e) => setSupplierAddress(e.target.value)}
                  placeholder="Alamat lengkap supplier..."
                  rows={2}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsNewSupplierOpen(false)}
                  className="skeuo-btn-secondary px-4 py-2 rounded-xl cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="skeuo-btn-primary px-5 py-2 rounded-xl cursor-pointer"
                >
                  Simpan Pemasok
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Barcode Scanner Modal for Incoming Goods */}
      <BarcodeScannerModal
        isOpen={isPurchaseScannerOpen}
        onClose={() => setIsPurchaseScannerOpen(false)}
        mode="FILL_PRODUCT"
        title="Pindai Barcode Barang Masuk Supplier"
        onScanSuccess={handlePurchaseBarcodeScanned}
      />
    </div>
  );
};
