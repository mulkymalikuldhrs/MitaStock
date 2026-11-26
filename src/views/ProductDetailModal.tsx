/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { X, Edit, Archive, History } from 'lucide-react';
import { storage } from '../core/storage';
import { Product } from '../types';
import { ProductThumbnail } from '../components/ProductThumbnail';
import { feedbackAudio } from '../core/feedbackAudio';

interface ProductDetailModalProps {
  productId: string | null;
  isOpen: boolean;
  onClose: () => void;
  onEdit: (product: Product) => void;
  onUpdate: () => void;
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  productId,
  isOpen,
  onClose,
  onEdit,
  onUpdate,
}) => {
  if (!isOpen || !productId) return null;

  const product = storage.getProductById(productId);
  if (!product) return null;

  const categories = storage.getCategories();
  const category = categories.find((c) => c.id === product.categoryId);
  const movements = storage.getMovementsByProductId(product.id);

  const margin = product.sellingPrice - product.costPrice;
  const markupPercent = product.costPrice > 0 ? ((margin / product.costPrice) * 100).toFixed(1) : '0';

  const handleToggleArchive = () => {
    feedbackAudio.playTap();
    storage.archiveProduct(product.id);
    onUpdate();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 animate-in fade-in duration-200">
      <div className="glass-card w-full max-w-2xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200/60 dark:border-slate-800/60 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
                {product.sku}
              </span>
              {category && (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-200">
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: category.color || '#059669' }}
                    />
                    {category.name}
                  </span>
                </>
              )}
              {product.status === 'archived' && (
                <>
                  <span>·</span>
                  <span className="font-semibold text-amber-600">Diarsipkan</span>
                </>
              )}
            </div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white truncate mt-0.5">
              {product.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="skeuo-btn-secondary p-1.5 rounded-xl cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body content */}
        <div className="p-6 overflow-y-auto space-y-5">
          {/* 3D Product Showcase Stage + Embossed Metric Counters */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
            <div className="md:col-span-5">
              <ProductThumbnail product={product} size="stage" className="h-full" />
            </div>

            <div className="md:col-span-7 grid grid-cols-1 sm:grid-cols-3 md:grid-cols-1 gap-2.5">
              <div className="skeuo-well p-3.5 rounded-xl flex items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                    Stok Fisik Saat Ini
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    Batas min: {product.minStockThreshold} {product.unit}
                  </div>
                </div>
                <div
                  className={`text-lg font-extrabold font-mono tabular-nums ${
                    product.currentStock <= product.minStockThreshold
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {product.currentStock} {product.unit}
                </div>
              </div>

              <div className="skeuo-price-plate p-3.5 rounded-xl flex items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300 font-semibold">
                    Harga Jual Etalase
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                    Modal HPP: Rp {product.costPrice.toLocaleString('id-ID')}
                  </div>
                </div>
                <div className="text-lg font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
                  Rp {product.sellingPrice.toLocaleString('id-ID')}
                </div>
              </div>

              <div className="skeuo-well p-3.5 rounded-xl flex items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                    Estimasi Margin Laba
                  </div>
                  <div className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold mt-0.5">
                    Mark-up: +{markupPercent}%
                  </div>
                </div>
                <div className="text-lg font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                  +Rp {margin.toLocaleString('id-ID')}
                </div>
              </div>
            </div>
          </div>

          {/* Product Info Specification Sheet */}
          <div className="skeuo-well rounded-xl overflow-hidden text-xs">
            <div className="px-4 py-2.5 border-b border-slate-300/60 dark:border-slate-700/70 font-bold text-slate-700 dark:text-slate-200">
              Spesifikasi Kemasan &amp; Barang
            </div>
            <div className="divide-y divide-slate-200/60 dark:divide-slate-800/60 px-4">
              <div className="py-2.5 flex justify-between">
                <span className="text-slate-500">Barcode:</span>
                <span className="font-mono text-slate-800 dark:text-slate-200">
                  {product.barcode || 'Tidak ada barcode'}
                </span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-slate-500">Satuan Unit:</span>
                <span className="font-medium text-slate-800 dark:text-slate-200">{product.unit}</span>
              </div>
              {product.specsSummary && (
                <div className="py-2.5 flex justify-between">
                  <span className="text-slate-500">Ukuran / Kemasan:</span>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">{product.specsSummary}</span>
                </div>
              )}
              <div className="py-2.5 flex justify-between">
                <span className="text-slate-500">Pajak Produk (PPN):</span>
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {product.taxRate ? `${product.taxRate}%` : 'Bebas Pajak (0%)'}
                </span>
              </div>
              {product.notes && (
                <div className="py-2.5 flex justify-between">
                  <span className="text-slate-500">Catatan:</span>
                  <span className="text-slate-800 dark:text-slate-200 max-w-xs text-right">
                    {product.notes}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Ledger Stock History */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-slate-900 dark:text-white font-bold text-sm">
              <History className="w-4 h-4 text-emerald-600" />
              <span>Kartu Stok Produk Ini ({movements.length} mutasi)</span>
            </div>

            {movements.length === 0 ? (
              <div className="skeuo-well text-center py-6 text-xs text-slate-500 rounded-xl">
                Belum ada catatan mutasi untuk produk ini.
              </div>
            ) : (
              <div className="overflow-x-auto skeuo-well rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-300/70 dark:border-slate-700/80 text-slate-600 dark:text-slate-400 font-semibold">
                    <tr>
                      <th className="py-2.5 px-3">Waktu</th>
                      <th className="py-2.5 px-3">Tipe</th>
                      <th className="py-2.5 px-3 text-right">Mutasi</th>
                      <th className="py-2.5 px-3 text-right">Saldo Akhir</th>
                      <th className="py-2.5 px-3">Alasan / Referensi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/60 font-mono">
                    {movements.map((m) => (
                      <tr key={m.id} className="hover:bg-white/50 dark:hover:bg-slate-800/40">
                        <td className="py-2 px-3 text-slate-500 text-[11px] whitespace-nowrap">
                          {new Date(m.timestamp).toLocaleDateString('id-ID', {
                            day: 'numeric',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                        <td className="py-2 px-3 font-sans font-semibold">
                          <span
                            className={
                              m.quantity > 0
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }
                          >
                            {m.movementType}
                          </span>
                        </td>
                        <td
                          className={`py-2 px-3 text-right font-bold tabular-nums ${
                            m.quantity > 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                        </td>
                        <td className="py-2 px-3 text-right font-bold text-slate-900 dark:text-white tabular-nums">
                          {m.balanceAfter}
                        </td>
                        <td className="py-2 px-3 text-slate-600 dark:text-slate-400 font-sans text-xs max-w-xs truncate">
                          {m.reason} {m.referenceId ? `[${m.referenceId}]` : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Footer actions */}
        <div className="px-6 py-3.5 border-t border-slate-200/60 dark:border-slate-800/60 flex items-center justify-between">
          <button
            type="button"
            onClick={handleToggleArchive}
            className="skeuo-btn-secondary px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Archive className="w-3.5 h-3.5" />
            <span>{product.status === 'active' ? 'Arsipkan Produk' : 'Aktifkan Kembali'}</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="skeuo-btn-secondary px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
            >
              Tutup
            </button>
            <button
              type="button"
              onClick={() => {
                feedbackAudio.playTap();
                onEdit(product);
                onClose();
              }}
              className="skeuo-btn-primary px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Edit className="w-3.5 h-3.5" />
              <span>Edit Produk</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
