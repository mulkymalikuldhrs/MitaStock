/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect } from 'react';
import {
  ShoppingCart,
  Search,
  Plus,
  Minus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  CreditCard,
  Banknote,
  QrCode,
  Printer,
  X,
  Tag,
  Scan,
  Database,
} from 'lucide-react';
import { storage } from '../core/storage';
import { useTheme } from '../core/useTheme';
import { Product, Sale } from '../types';
import { ReceiptModal } from '../components/ReceiptModal';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import { DynamicQRISModal } from '../components/DynamicQRISModal';
import { ProductThumbnail } from '../components/ProductThumbnail';
import { feedbackAudio } from '../core/feedbackAudio';
import { offlineSyncQueue } from '../core/offlineSyncQueue';

interface PosCashierViewProps {
  onSaleCompleted: () => void;
}

interface CartItem {
  product: Product;
  quantity: number;
}

export const PosCashierView: React.FC<PosCashierViewProps> = ({ onSaleCompleted }) => {
  useTheme();
  const settings = storage.getSettings();
  const products = storage.getProducts().filter((p) => p.status === 'active');
  const categories = storage.getCategories();

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [discountAmount, setDiscountAmount] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'TRANSFER' | 'QRIS'>('CASH');
  const [cashPaidInput, setCashPaidInput] = useState<number>(0);
  const [customerName, setCustomerName] = useState('');
  const [checkoutError, setCheckoutError] = useState('');
  const [lastCompletedSale, setLastCompletedSale] = useState<Sale | null>(null);
  const [isReceiptOpen, setIsReceiptOpen] = useState(false);
  const [isBarcodeScannerOpen, setIsBarcodeScannerOpen] = useState(false);
  const [isQRISModalOpen, setIsQRISModalOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(offlineSyncQueue.isDeviceOnline());
  const [offlineSavedNotice, setOfflineSavedNotice] = useState('');

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      setOfflineSavedNotice('');
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Filter products for POS
  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const matchSearch =
        p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        p.sku.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (p.barcode && p.barcode.toLowerCase().includes(searchTerm.toLowerCase()));
      const matchCat = selectedCategory === 'all' || p.categoryId === selectedCategory;
      return matchSearch && matchCat;
    });
  }, [products, searchTerm, selectedCategory]);

  // Cart operations
  const addToCart = (product: Product) => {
    setCheckoutError('');
    if (product.currentStock <= 0) {
      setCheckoutError(`Stok '${product.name}' habis.`);
      return;
    }

    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === product.id);
      if (existing) {
        if (existing.quantity >= product.currentStock) {
          setCheckoutError(`Jumlah maksimum '${product.name}' tercapai (${product.currentStock} ${product.unit}).`);
          return prev;
        }
        return prev.map((item) =>
          item.product.id === product.id ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const updateQuantity = (productId: string, delta: number) => {
    setCheckoutError('');
    setCart((prev) => {
      return prev
        .map((item) => {
          if (item.product.id === productId) {
            const newQty = item.quantity + delta;
            if (newQty <= 0) return null;
            if (newQty > item.product.currentStock) {
              setCheckoutError(`Jumlah stok tersedia hanya ${item.product.currentStock} ${item.product.unit}.`);
              return item;
            }
            return { ...item, quantity: newQty };
          }
          return item;
        })
        .filter(Boolean) as CartItem[];
    });
  };

  const removeFromCart = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.product.id !== productId));
  };

  const clearCart = () => {
    setCart([]);
    setDiscountAmount(0);
    setCashPaidInput(0);
    setCheckoutError('');
  };

  // Subtotal & Totals calculation
  const subtotal = useMemo(() => {
    return cart.reduce((acc, item) => acc + item.product.sellingPrice * item.quantity, 0);
  }, [cart]);

  const effectiveDiscount = Math.min(subtotal, Math.max(0, discountAmount));

  const taxAmount = useMemo(() => {
    if (!settings.taxEnabled || settings.defaultTaxRate <= 0) return 0;
    return Math.round((Math.max(0, subtotal - effectiveDiscount) * settings.defaultTaxRate) / 100);
  }, [subtotal, effectiveDiscount, settings]);

  const grandTotal = Math.max(0, subtotal - effectiveDiscount + taxAmount);

  // Change amount
  const changeAmount = Math.max(0, cashPaidInput - grandTotal);

  // Stabilize QRIS transaction reference while checkout modal is open
  const qrisTransactionRef = useMemo(() => {
    return `POS-${Date.now().toString().slice(-6)}`;
  }, [isQRISModalOpen]);

  // Quick Cash Buttons
  const handleQuickCash = (amount: number) => {
    setCashPaidInput(amount);
  };

  const handleCheckout = () => {
    setCheckoutError('');

    if (cart.length === 0) {
      setCheckoutError('Keranjang belanja masih kosong.');
      return;
    }

    if (paymentMethod === 'CASH' && cashPaidInput < grandTotal) {
      setCheckoutError(`Uang tunai kurang Rp ${(grandTotal - cashPaidInput).toLocaleString('id-ID')}.`);
      return;
    }

    const paid = paymentMethod === 'CASH' ? cashPaidInput : grandTotal;

    const res = storage.executeAtomicSale({
      items: cart.map((c) => ({
        productId: c.product.id,
        quantity: c.quantity,
      })),
      subtotal,
      discount: effectiveDiscount,
      taxAmount,
      totalAmount: grandTotal,
      paidAmount: paid,
      paymentMethod,
      customerName: customerName.trim() || 'Pelanggan Umum',
      cashierName: 'Kasir 01',
    });

    if (!res.success || !res.sale) {
      setCheckoutError(res.error || 'Gagal menyelesaikan transaksi.');
      return;
    }

    // Success
    feedbackAudio.playSaleSuccess();
    setLastCompletedSale(res.sale);
    setIsReceiptOpen(true);
    if (!offlineSyncQueue.isDeviceOnline()) {
      setOfflineSavedNotice(
        `Struk ${res.sale.receiptNumber} & potongan stok disimpan ke antrean IndexedDB dan otomatis dikirim batch saat online.`
      );
    } else {
      setOfflineSavedNotice('');
    }
    clearCart();
    setCustomerName('');
    onSaleCompleted();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left 7 Columns: Product Selection Grid */}
      <div className="lg:col-span-7 space-y-4">
        {/* Search & Categories Bar */}
        <div className="glass-card p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 space-y-3">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && searchTerm.trim()) {
                    e.preventDefault();
                    const q = searchTerm.trim().toLowerCase();
                    const exactMatch = products.find(
                      (p) =>
                        (p.barcode && p.barcode.toLowerCase() === q) ||
                        p.sku.toLowerCase() === q
                    );
                    const target = exactMatch || (filteredProducts.length === 1 ? filteredProducts[0] : undefined);
                    if (target && target.currentStock > 0) {
                      addToCart(target);
                      setSearchTerm('');
                    }
                  }
                }}
                placeholder="Cari barang, SKU, atau scan barcode..."
                className="w-full min-h-[42px] pl-9 pr-4 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/80 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <button
              type="button"
              onClick={() => setIsBarcodeScannerOpen(true)}
              className="skeuo-btn-primary px-3 py-2 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Scan className="w-4 h-4" />
              <span className="hidden sm:inline">Pindai Barcode</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
            <button
              type="button"
              onClick={() => {
                feedbackAudio.playTap();
                setSelectedCategory('all');
              }}
              className={`px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap cursor-pointer ${
                selectedCategory === 'all' ? 'skeuo-btn-primary' : 'skeuo-btn-secondary'
              }`}
            >
              Semua Kategori
            </button>
            {categories.map((c) => (
              <button
                type="button"
                key={c.id}
                onClick={() => {
                  feedbackAudio.playTap();
                  setSelectedCategory(c.id);
                }}
                className={`px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap cursor-pointer ${
                  selectedCategory === c.id ? 'skeuo-btn-primary' : 'skeuo-btn-secondary'
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>

        {/* Mobile Quick-Jump Bar to Cart */}
        {cart.length > 0 && (
          <button
            type="button"
            onClick={() => {
              feedbackAudio.playTap();
              document.getElementById('pos-checkout-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            className="lg:hidden w-full skeuo-btn-primary px-4 py-2.5 rounded-2xl text-xs font-bold flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <ShoppingCart className="w-4 h-4" />
              <span>
                {cart.reduce((a, c) => a + c.quantity, 0)} barang di keranjang
              </span>
            </span>
            <span className="font-mono tabular-nums">
              Rp {grandTotal.toLocaleString('id-ID')} · Bayar ↓
            </span>
          </button>
        )}

        {/* 3D Product Catalog Cards Grid */}
        {filteredProducts.length === 0 ? (
          <div className="glass-card p-10 rounded-2xl text-center text-xs text-slate-500 dark:text-slate-400 space-y-3">
            <Tag className="w-8 h-8 mx-auto opacity-40" />
            <p className="font-semibold text-slate-700 dark:text-slate-200">
              Barang tidak ditemukan di etalase kasir
            </p>
            <p>Coba kata kunci lain atau tampilkan semua kategori barang.</p>
            {(searchTerm || selectedCategory !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setSelectedCategory('all');
                }}
                className="skeuo-btn-secondary px-3.5 py-1.5 rounded-xl font-semibold cursor-pointer"
              >
                Reset Pencarian
              </button>
            )}
          </div>
        ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
          {filteredProducts.map((prod) => {
            const isEmpty = prod.currentStock <= 0;
            const inCart = cart.find((it) => it.product.id === prod.id);

            return (
              <div
                key={prod.id}
                onClick={() => {
                  if (!isEmpty) {
                    feedbackAudio.playTap();
                    addToCart(prod);
                  }
                }}
                className={`skeuo-catalog-card group p-3 rounded-2xl text-left flex flex-col justify-between gap-2.5 relative ${
                  isEmpty ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer active:translate-y-0.5'
                }`}
              >
                {inCart && (
                  <span className="absolute -top-2 -right-2 z-20 w-7 h-7 rounded-xl skeuo-btn-primary text-xs font-extrabold font-mono tabular-nums flex items-center justify-center">
                    {inCart.quantity}
                  </span>
                )}

                <div className="space-y-2">
                  <ProductThumbnail product={prod} size="stage" />
                  <div>
                    <div className="text-[10px] text-slate-400 font-mono truncate">
                      {prod.sku}
                      {prod.specsSummary ? ` · ${prod.specsSummary}` : ''}
                    </div>
                    <div className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white line-clamp-2 mt-0.5 leading-snug">
                      {prod.name}
                    </div>
                  </div>
                </div>

                <div className="skeuo-price-plate rounded-xl px-2.5 py-2 flex items-center justify-between gap-1.5">
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-extrabold font-mono text-emerald-700 dark:text-emerald-300 tabular-nums truncate">
                      Rp {prod.sellingPrice.toLocaleString('id-ID')}
                    </div>
                    <div
                      className={`text-[10px] font-mono tabular-nums ${
                        isEmpty ? 'text-rose-600 font-bold' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {isEmpty ? 'Habis' : `Stok: ${prod.currentStock} ${prod.unit}`}
                    </div>
                  </div>

                  {!isEmpty && (
                    <div className="skeuo-btn-primary p-1.5 rounded-lg shrink-0">
                      <Plus className="w-3.5 h-3.5" />
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        )}
      </div>

      {/* Right 5 Columns: Cart & Checkout Register */}
      <div
        id="pos-checkout-panel"
        className="lg:col-span-5 glass-card rounded-2xl border border-slate-200/80 dark:border-slate-800/80 overflow-hidden flex flex-col lg:sticky lg:top-20 shadow-lg"
      >
        {/* Cart Header */}
        <div className="p-4 border-b border-slate-200/60 dark:border-slate-800/60 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShoppingCart className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <h3 className="font-bold text-slate-900 dark:text-white text-sm">
              Keranjang Transaksi ({cart.length} item)
            </h3>
          </div>
          {cart.length > 0 && (
            <button
              type="button"
              onClick={clearCart}
              className="text-xs text-rose-600 hover:text-rose-700 font-medium flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>Kosongkan</span>
            </button>
          )}
        </div>

        {/* Offline IndexedDB Queue Reassurance */}
        {(!isOnline || offlineSavedNotice) && (
          <div className="mx-4 mt-3 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 text-[11px] text-amber-800 dark:text-amber-200 flex items-center gap-2">
            <Database className="w-3.5 h-3.5 shrink-0 text-amber-600" />
            <span>
              {offlineSavedNotice ||
                'Mode Offline: setiap transaksi kasir & pengurangan stok tersimpan aman di IndexedDB lalu di-batch sync saat koneksi kembali stabil.'}
            </span>
          </div>
        )}

        {/* Error notification */}
        {checkoutError && (
          <div className="mx-4 mt-3 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{checkoutError}</span>
          </div>
        )}

        {/* Cart Items List inside Recessed Tray */}
        <div className="p-3 mx-3 my-2 rounded-xl skeuo-well overflow-y-auto max-h-[290px] divide-y divide-slate-300/60 dark:divide-slate-700/70 space-y-2 text-xs">
          {cart.length === 0 ? (
            <div className="py-10 text-center text-slate-500 dark:text-slate-400 space-y-2">
              <ShoppingCart className="w-8 h-8 mx-auto opacity-35" />
              <p>Ketuk barang untuk mulai transaksi.</p>
            </div>
          ) : (
            cart.map((item) => (
              <div key={item.product.id} className="pt-2 first:pt-0 flex items-center justify-between gap-2">
                <ProductThumbnail product={item.product} size="xs" />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-slate-900 dark:text-white truncate">
                    {item.product.name}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                    @Rp {item.product.sellingPrice.toLocaleString('id-ID')}
                  </div>
                </div>

                {/* Quantity Controls */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => updateQuantity(item.product.id, -1)}
                    aria-label="Kurangi jumlah"
                    className="skeuo-btn-secondary w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-6 text-center font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {item.quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => updateQuantity(item.product.id, 1)}
                    aria-label="Tambah jumlah"
                    className="skeuo-btn-secondary w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="text-right font-bold font-mono tabular-nums text-slate-900 dark:text-white shrink-0 w-24">
                  Rp {(item.product.sellingPrice * item.quantity).toLocaleString('id-ID')}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Customer & Discounts */}
        <div className="p-4 border-t border-slate-200/60 dark:border-slate-800/60 space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-slate-500 mb-1">Nama Pelanggan:</label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Pelanggan Umum"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Potongan Diskon (Rp):</label>
              <input
                type="number"
                min="0"
                max={subtotal}
                value={discountAmount}
                onChange={(e) => {
                  const val = Math.max(0, Math.min(subtotal, Number(e.target.value) || 0));
                  setDiscountAmount(val);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono tabular-nums"
              />
            </div>
          </div>

          {/* Payment Method Selector */}
          <div>
            <label className="block text-slate-500 mb-1">Metode Pembayaran:</label>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: 'CASH', label: 'Tunai', icon: Banknote },
                { id: 'TRANSFER', label: 'Transfer', icon: CreditCard },
                { id: 'QRIS', label: 'QRIS', icon: QrCode },
              ].map((m) => {
                const Icon = m.icon;
                const isSelected = paymentMethod === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setPaymentMethod(m.id as any);
                      if (m.id !== 'CASH') setCashPaidInput(grandTotal);
                    }}
                    className={`py-2 px-2 rounded-lg font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                      isSelected ? 'skeuo-btn-primary' : 'skeuo-btn-secondary'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Cash Input & Quick Cash Buttons */}
          {paymentMethod === 'CASH' && (
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                <span>Uang Diterima:</span>
                <div className="relative w-36">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 font-mono">
                    Rp
                  </span>
                  <input
                    type="number"
                    min="0"
                    value={cashPaidInput}
                    onChange={(e) => setCashPaidInput(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full pl-8 pr-2 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono font-bold text-right tabular-nums"
                  />
                </div>
              </div>

              {/* Quick Cash Buttons */}
              <div className="flex items-center gap-1 justify-end">
                <button
                  type="button"
                  onClick={() => handleQuickCash(grandTotal)}
                  className="skeuo-btn-secondary px-2 py-0.5 rounded text-[10px] cursor-pointer"
                >
                  Uang Pas
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickCash(50000)}
                  className="skeuo-btn-secondary px-2 py-0.5 rounded text-[10px] cursor-pointer"
                >
                  50k
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickCash(100000)}
                  className="skeuo-btn-secondary px-2 py-0.5 rounded text-[10px] cursor-pointer"
                >
                  100k
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickCash(200000)}
                  className="skeuo-btn-secondary px-2 py-0.5 rounded text-[10px] cursor-pointer"
                >
                  200k
                </button>
              </div>

              <div className="flex items-center justify-between text-slate-700 dark:text-slate-300 pt-1">
                <span>Kembalian:</span>
                <span className="font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                  Rp {changeAmount.toLocaleString('id-ID')}
                </span>
              </div>
            </div>
          )}

          {/* Totals Summary */}
          <div className="pt-2 border-t border-slate-200 dark:border-slate-700 space-y-1">
            <div className="flex justify-between text-slate-500">
              <span>Subtotal:</span>
              <span className="font-mono tabular-nums">Rp {subtotal.toLocaleString('id-ID')}</span>
            </div>
            {effectiveDiscount > 0 && (
              <div className="flex justify-between text-rose-500">
                <span>Diskon:</span>
                <span className="font-mono tabular-nums">-Rp {effectiveDiscount.toLocaleString('id-ID')}</span>
              </div>
            )}
            {taxAmount > 0 && (
              <div className="flex justify-between text-slate-500">
                <span>PPN ({settings.defaultTaxRate}%):</span>
                <span className="font-mono tabular-nums">+Rp {taxAmount.toLocaleString('id-ID')}</span>
              </div>
            )}
            <div className="flex justify-between text-sm sm:text-base font-bold text-slate-900 dark:text-white pt-1">
              <span>TOTAL BAYAR:</span>
              <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                Rp {grandTotal.toLocaleString('id-ID')}
              </span>
            </div>
          </div>

          {/* QRIS / Transfer Direct Generator Button */}
          {(paymentMethod === 'QRIS' || paymentMethod === 'TRANSFER') && (
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setIsQRISModalOpen(true)}
                disabled={cart.length === 0}
                className="w-full py-2.5 px-3 rounded-xl skeuo-btn-secondary font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <QrCode className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>
                  Buka QRIS Dinamis &amp; Rekening Bank (Rp {grandTotal.toLocaleString('id-ID')})
                </span>
              </button>
            </div>
          )}

          {/* Checkout Button */}
          <button
            type="button"
            onClick={handleCheckout}
            disabled={cart.length === 0}
            className={`w-full min-h-[46px] py-3 rounded-xl text-sm font-bold flex items-center justify-center gap-2 ${
              cart.length === 0
                ? 'skeuo-well text-slate-400 cursor-not-allowed'
                : 'skeuo-btn-primary cursor-pointer'
            }`}
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Selesaikan &amp; Cetak Struk</span>
          </button>
        </div>
      </div>

      {/* Digital Receipt Modal */}
      <ReceiptModal
        sale={lastCompletedSale}
        settings={settings}
        isOpen={isReceiptOpen}
        onClose={() => setIsReceiptOpen(false)}
      />

      {/* Barcode Scanner Camera Modal */}
      <BarcodeScannerModal
        isOpen={isBarcodeScannerOpen}
        onClose={() => setIsBarcodeScannerOpen(false)}
        mode="POS_CHECKOUT"
        title="Pemindai Barcode POS Kasir"
        onScanSuccess={(code, matched) => {
          if (matched) {
            addToCart(matched);
          } else {
            setSearchTerm(code);
          }
        }}
      />

      {/* Dynamic QRIS & Bank Transfer Modal */}
      <DynamicQRISModal
        isOpen={isQRISModalOpen}
        onClose={() => setIsQRISModalOpen(false)}
        amount={grandTotal}
        transactionRef={qrisTransactionRef}
        onPaymentConfirmed={handleCheckout}
      />
    </div>
  );
};
