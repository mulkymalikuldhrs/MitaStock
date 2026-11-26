/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect } from 'react';
import {
  Plus,
  Search,
  Package,
  AlertCircle,
  Edit,
  Eye,
  X,
  Scan,
  Sparkles,
  Upload,
  Loader2,
  LayoutGrid,
  List,
} from 'lucide-react';
import { storage } from '../core/storage';
import { useTheme } from '../core/useTheme';
import { Product } from '../types';
import { ProductDetailModal } from './ProductDetailModal';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import { ProductThumbnail } from '../components/ProductThumbnail';
import { autoIdentifyProductPhoto, extractProductSpecs } from '../core/productMedia';
import { compressImageToBase64 } from '../core/imageProcessor';
import { feedbackAudio } from '../core/feedbackAudio';

interface ProductsViewProps {
  onRefresh: () => void;
  selectedProductIdFromDash?: string | null;
  onClearSelectedProductId?: () => void;
}

export const ProductsView: React.FC<ProductsViewProps> = ({
  onRefresh,
  selectedProductIdFromDash,
  onClearSelectedProductId,
}) => {
  useTheme();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [stockStatusFilter, setStockStatusFilter] = useState<'all' | 'safe' | 'low' | 'empty' | 'archived'>('all');
  const [viewMode, setViewMode] = useState<'catalog3d' | 'table'>('catalog3d');

  // Modal states
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isFormScannerOpen, setIsFormScannerOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [detailProductId, setDetailProductId] = useState<string | null>(selectedProductIdFromDash || null);

  useEffect(() => {
    if (selectedProductIdFromDash) {
      setDetailProductId(selectedProductIdFromDash);
    }
  }, [selectedProductIdFromDash]);

  // Form states
  const [formName, setFormName] = useState('');
  const [formSku, setFormSku] = useState('');
  const [formBarcode, setFormBarcode] = useState('');
  const [formCategoryId, setFormCategoryId] = useState('');
  const [formUnit, setFormUnit] = useState('pcs');
  const [formCostPrice, setFormCostPrice] = useState<number>(0);
  const [formSellingPrice, setFormSellingPrice] = useState<number>(0);
  const [formTaxRate, setFormTaxRate] = useState<number>(0);
  const [formInitialStock, setFormInitialStock] = useState<number>(0);
  const [formMinStock, setFormMinStock] = useState<number>(5);
  const [formNotes, setFormNotes] = useState('');
  const [formImageUrl, setFormImageUrl] = useState('');
  const [formImageSource, setFormImageSource] = useState<Product['imageSource']>('generated');
  const [formSpecsSummary, setFormSpecsSummary] = useState('');
  const [isSearchingPhoto, setIsSearchingPhoto] = useState(false);
  const [isBatchPhotoRunning, setIsBatchPhotoRunning] = useState(false);
  const [batchPhotoNotice, setBatchPhotoNotice] = useState('');
  const [formError, setFormError] = useState('');

  const products = storage.getProducts();
  const categories = storage.getCategories();
  const units = storage.getUnits();

  // Filter products
  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      // Search
      const search = searchTerm.toLowerCase();
      const matchSearch =
        p.name.toLowerCase().includes(search) ||
        p.sku.toLowerCase().includes(search) ||
        (p.barcode && p.barcode.toLowerCase().includes(search));

      // Category
      const matchCategory = selectedCategory === 'all' || p.categoryId === selectedCategory;

      // Status
      let matchStatus = true;
      if (stockStatusFilter === 'safe') {
        matchStatus = p.status === 'active' && p.currentStock > p.minStockThreshold;
      } else if (stockStatusFilter === 'low') {
        matchStatus = p.status === 'active' && p.currentStock > 0 && p.currentStock <= p.minStockThreshold;
      } else if (stockStatusFilter === 'empty') {
        matchStatus = p.status === 'active' && p.currentStock === 0;
      } else if (stockStatusFilter === 'archived') {
        matchStatus = p.status === 'archived';
      } else {
        matchStatus = p.status === 'active';
      }

      return matchSearch && matchCategory && matchStatus;
    });
  }, [products, searchTerm, selectedCategory, stockStatusFilter]);

  const openCreateModal = () => {
    setEditingProduct(null);
    setFormName('');
    setFormSku(`PRD-${Math.floor(100000 + Math.random() * 900000)}`);
    setFormBarcode('');
    setFormCategoryId(categories[0]?.id || 'cat-sembako');
    setFormUnit(units[0]?.symbol || 'pcs');
    setFormCostPrice(0);
    setFormSellingPrice(0);
    setFormTaxRate(0);
    setFormInitialStock(0);
    setFormMinStock(5);
    setFormNotes('');
    setFormImageUrl('');
    setFormImageSource('generated');
    setFormSpecsSummary('');
    setFormError('');
    setIsFormOpen(true);
  };

  const openEditModal = (p: Product) => {
    setEditingProduct(p);
    setFormName(p.name);
    setFormSku(p.sku);
    setFormBarcode(p.barcode || '');
    setFormCategoryId(p.categoryId);
    setFormUnit(p.unit);
    setFormCostPrice(p.costPrice);
    setFormSellingPrice(p.sellingPrice);
    setFormTaxRate(p.taxRate || 0);
    setFormInitialStock(p.currentStock);
    setFormMinStock(p.minStockThreshold);
    setFormNotes(p.notes || '');
    setFormImageUrl(p.imageUrl || '');
    setFormImageSource(p.imageSource || 'generated');
    setFormSpecsSummary(p.specsSummary || '');
    setFormError('');
    setIsFormOpen(true);
  };

  const handleFindProductPhoto = async () => {
    if (!formName.trim() || isSearchingPhoto) return;
    setIsSearchingPhoto(true);
    try {
      const catObj = categories.find((c) => c.id === formCategoryId);
      const res = await autoIdentifyProductPhoto({
        name: formName.trim(),
        barcode: formBarcode.trim() || undefined,
        categoryName: catObj?.name,
        unit: formUnit,
      });
      setFormImageUrl(res.imageUrl);
      setFormImageSource(res.imageSource);
      setFormSpecsSummary(res.specsSummary);
    } finally {
      setIsSearchingPhoto(false);
    }
  };

  const handleUploadCustomPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const b64 = await compressImageToBase64(file, 360, 0.85);
      setFormImageUrl(b64);
      setFormImageSource('custom');
    } catch {
      setFormError('Format foto tidak valid. Gunakan JPG, PNG, atau WEBP.');
    }
  };

  const handleBatchAutoPhoto = async () => {
    if (isBatchPhotoRunning) return;
    const targets = products.filter((p) => p.status === 'active' && p.imageSource !== 'custom');
    if (targets.length === 0) return;
    setIsBatchPhotoRunning(true);
    setBatchPhotoNotice('');
    let matchedCount = 0;
    try {
      for (const prod of targets.slice(0, 20)) {
        const catObj = categories.find((c) => c.id === prod.categoryId);
        const res = await autoIdentifyProductPhoto({
          name: prod.name,
          barcode: prod.barcode,
          categoryName: catObj?.name,
          unit: prod.unit,
        });
        storage.updateProductImage(prod.id, res.imageUrl, res.imageSource, res.specsSummary);
        if (res.imageSource === 'auto') matchedCount += 1;
      }
      setBatchPhotoNotice(
        `Selesai! ${targets.slice(0, 20).length} produk diperbarui (${matchedCount} foto produk ditemukan otomatis).`
      );
      onRefresh();
    } finally {
      setIsBatchPhotoRunning(false);
    }
  };

  const handleSaveProduct = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!formName.trim()) {
      setFormError('Nama produk wajib diisi.');
      return;
    }
    if (!formSku.trim()) {
      setFormError('Kode SKU wajib diisi.');
      return;
    }
    if (formCostPrice < 0 || formSellingPrice < 0) {
      setFormError('Harga modal atau harga jual tidak boleh negatif.');
      return;
    }

    const catObj = categories.find((c) => c.id === formCategoryId);
    const derivedSpecs =
      formSpecsSummary.trim() || extractProductSpecs(formName.trim(), formUnit, catObj?.name).summary;

    const res = storage.saveProduct(
      {
        name: formName.trim(),
        sku: formSku.trim(),
        barcode: formBarcode.trim() || undefined,
        categoryId: formCategoryId,
        unit: formUnit,
        costPrice: Number(formCostPrice),
        sellingPrice: Number(formSellingPrice),
        taxRate: Number(formTaxRate),
        currentStock: editingProduct ? editingProduct.currentStock : Number(formInitialStock),
        minStockThreshold: Number(formMinStock),
        status: editingProduct ? editingProduct.status : 'active',
        notes: formNotes.trim() || undefined,
        imageUrl: formImageUrl || undefined,
        imageSource: formImageUrl ? formImageSource : 'generated',
        specsSummary: derivedSpecs || undefined,
      },
      editingProduct?.id
    );

    if (!res.success) {
      setFormError(res.error || 'Gagal menyimpan produk.');
      return;
    }

    feedbackAudio.playProductSaved();
    setIsFormOpen(false);
    onRefresh();
  };

  const liveMargin = formSellingPrice - formCostPrice;
  const liveMarkup = formCostPrice > 0 ? ((liveMargin / formCostPrice) * 100).toFixed(1) : '0';

  return (
    <div className="space-y-5">
      {/* Top Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            Katalog Produk &amp; Rak Etalase Toko
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Etalase produk 3D nyata lengkap dengan label harga, modal HPP, dan meteran stok fisik
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Segmented View Mode Switcher */}
          <div className="skeuo-segmented rounded-xl flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                feedbackAudio.playTap();
                setViewMode('catalog3d');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                viewMode === 'catalog3d' ? 'skeuo-btn-primary' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Katalog 3D</span>
            </button>
            <button
              type="button"
              onClick={() => {
                feedbackAudio.playTap();
                setViewMode('table');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                viewMode === 'table' ? 'skeuo-btn-primary' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>Tabel</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleBatchAutoPhoto}
            disabled={isBatchPhotoRunning}
            className="skeuo-btn-secondary px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            {isBatchPhotoRunning ? (
              <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
            ) : (
              <Sparkles className="w-4 h-4 text-emerald-600" />
            )}
            <span>{isBatchPhotoRunning ? 'Mengidentifikasi...' : 'Auto-Foto'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              feedbackAudio.playTap();
              openCreateModal();
            }}
            className="skeuo-btn-primary px-4 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Produk</span>
          </button>
        </div>
      </div>

      {batchPhotoNotice && (
        <div className="skeuo-well px-4 py-2.5 rounded-xl text-xs text-emerald-800 dark:text-emerald-200 flex items-center justify-between">
          <span>{batchPhotoNotice}</span>
          <button
            type="button"
            onClick={() => setBatchPhotoNotice('')}
            className="text-emerald-700 dark:text-emerald-300 hover:opacity-75 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Filter and Search Console */}
      <div className="glass-card p-4 rounded-2xl space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari produk di rak toko berdasarkan nama, SKU, atau barcode..."
              className="w-full pl-9 pr-4 py-2 text-xs rounded-xl border border-slate-300/80 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          {/* Category Dropdown */}
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl border border-slate-300/80 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 shrink-0 font-semibold"
          >
            <option value="all">Semua Kategori</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {/* Status Segmented Switches */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1 shrink-0">
              Status Rak:
            </span>
            {[
              { id: 'all', label: 'Semua Aktif' },
              { id: 'safe', label: 'Stok Aman' },
              { id: 'low', label: 'Menipis' },
              { id: 'empty', label: 'Habis (0)' },
              { id: 'archived', label: 'Diarsipkan' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  feedbackAudio.playTap();
                  setStockStatusFilter(tab.id as any);
                }}
                className={`px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap cursor-pointer ${
                  stockStatusFilter === tab.id ? 'skeuo-btn-primary' : 'skeuo-btn-secondary'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
            {filteredProducts.length} barang di etalase
          </span>
        </div>
      </div>

      {/* Empty State or Catalog 3D / Table */}
      {filteredProducts.length === 0 ? (
        <div className="glass-card p-12 rounded-2xl text-center text-slate-500 dark:text-slate-400 space-y-3">
          <Package className="w-12 h-12 mx-auto text-slate-400 opacity-60" />
          <h3 className="font-bold text-slate-800 dark:text-slate-200 text-base">
            Tidak ada produk yang cocok
          </h3>
          <p className="text-xs max-w-sm mx-auto">
            {searchTerm || selectedCategory !== 'all' || stockStatusFilter !== 'all'
              ? 'Coba sesuaikan kata kunci pencarian atau ganti filter kategori/status.'
              : 'Etalase katalog toko masih kosong. Tambahkan produk pertama Anda sekarang.'}
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="skeuo-btn-primary mt-2 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
          >
            Tambah Produk Pertama
          </button>
        </div>
      ) : viewMode === 'catalog3d' ? (
        /* 3D REAL-WORLD RETAIL CATALOG SHELF GRID */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredProducts.map((p) => {
            const cat = categories.find((c) => c.id === p.categoryId);
            const margin = p.sellingPrice - p.costPrice;
            const isLow = p.currentStock <= p.minStockThreshold;
            const isEmpty = p.currentStock === 0;
            const gaugeMax = Math.max(p.minStockThreshold * 4, p.currentStock, 10);
            const gaugePct = Math.min(100, Math.max(isEmpty ? 0 : 8, Math.round((p.currentStock / gaugeMax) * 100)));

            return (
              <div
                key={p.id}
                onClick={() => {
                  feedbackAudio.playTap();
                  setDetailProductId(p.id);
                }}
                className="skeuo-catalog-card group rounded-2xl p-4 flex flex-col justify-between gap-3.5 cursor-pointer"
              >
                {/* Top: 3D Physical Merchandise Showcase Stage */}
                <div className="relative">
                  <ProductThumbnail product={p} size="stage" />

                  {/* Category Nameplate Plaque (Top Left) */}
                  <div className="absolute top-2.5 left-2.5 z-20 skeuo-bezel px-2.5 py-1 rounded-lg flex items-center gap-1.5 text-[11px] font-bold text-slate-800 dark:text-slate-100">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: cat?.color || '#059669' }}
                    />
                    <span className="truncate max-w-[110px]">{cat?.name || 'Umum'}</span>
                  </div>

                  {/* Stock Readiness Lamp Plaque (Top Right) */}
                  <div className="absolute top-2.5 right-2.5 z-20 skeuo-bezel px-2.5 py-1 rounded-lg flex items-center gap-1.5 text-[10px] font-bold">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        p.status === 'archived'
                          ? 'bg-slate-400'
                          : isEmpty
                            ? 'bg-rose-600'
                            : isLow
                              ? 'bg-amber-500'
                              : 'bg-emerald-600'
                      }`}
                    />
                    <span
                      className={
                        p.status === 'archived'
                          ? 'text-slate-600 dark:text-slate-300'
                          : isEmpty
                            ? 'text-rose-700 dark:text-rose-300'
                            : isLow
                              ? 'text-amber-700 dark:text-amber-300'
                              : 'text-emerald-800 dark:text-emerald-300'
                      }
                    >
                      {p.status === 'archived'
                        ? 'Arsip'
                        : isEmpty
                          ? 'Habis'
                          : isLow
                            ? 'Menipis'
                            : 'Siap Jual'}
                    </span>
                  </div>
                </div>

                {/* Middle: Merchandise Nameplate & Engraved Specs */}
                <div className="space-y-2.5">
                  <div>
                    <h3 className="font-bold text-base text-slate-900 dark:text-white leading-snug line-clamp-2">
                      {p.name}
                    </h3>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>{p.sku}</span>
                      {p.specsSummary && (
                        <>
                          <span>·</span>
                          <span className="font-sans font-semibold text-emerald-700 dark:text-emerald-400">
                            {p.specsSummary}
                          </span>
                        </>
                      )}
                      {p.barcode && (
                        <>
                          <span>·</span>
                          <span>{p.barcode}</span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Physical Embossed Price Tag Plate */}
                  <div className="skeuo-price-plate rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Harga Etalase
                      </div>
                      <div className="text-lg font-extrabold font-mono tabular-nums text-emerald-800 dark:text-emerald-300 leading-tight">
                        Rp {p.sellingPrice.toLocaleString('id-ID')}
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        Modal: Rp {p.costPrice.toLocaleString('id-ID')}
                      </div>
                      <div className="text-xs font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                        +Rp {margin.toLocaleString('id-ID')}
                      </div>
                    </div>
                  </div>

                  {/* Recessed Mechanical Stock Gauge */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                      <span className="font-semibold text-slate-600 dark:text-slate-300">
                        Stok Fisik: <strong className="text-slate-900 dark:text-white">{p.currentStock} {p.unit}</strong>
                      </span>
                      <span className="text-slate-400">Min: {p.minStockThreshold}</span>
                    </div>
                    <div className="skeuo-gauge-track h-2.5 rounded-full overflow-hidden p-0.5">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${gaugePct}%`,
                          background: isEmpty
                            ? '#e11d48'
                            : isLow
                              ? 'linear-gradient(90deg, #d97706 0%, #f59e0b 100%)'
                              : 'linear-gradient(90deg, var(--color-emerald-700) 0%, var(--color-emerald-500) 100%)',
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* Bottom: Tactile Hardware Action Push Buttons */}
                <div
                  className="pt-2 flex items-center gap-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => {
                      feedbackAudio.playTap();
                      setDetailProductId(p.id);
                    }}
                    className="flex-1 skeuo-btn-secondary py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Kartu Stok</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      feedbackAudio.playTap();
                      openEditModal(p);
                    }}
                    className="flex-1 skeuo-btn-primary py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Edit className="w-3.5 h-3.5" />
                    <span>Edit Barang</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Ledger Table Mode (inside recessed skeuo-well) */
        <div className="glass-card rounded-2xl p-2 overflow-hidden">
          <div className="overflow-x-auto skeuo-well rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-300/70 dark:border-slate-700/80 text-slate-600 dark:text-slate-300 font-bold">
                <tr>
                  <th className="py-3 px-4">Nama Produk &amp; SKU</th>
                  <th className="py-3 px-4">Kategori</th>
                  <th className="py-3 px-4 text-right">Modal (HPP)</th>
                  <th className="py-3 px-4 text-right">Harga Jual</th>
                  <th className="py-3 px-4 text-right">Margin</th>
                  <th className="py-3 px-4 text-right">Stok Fisik</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/60">
                {filteredProducts.map((p) => {
                  const cat = categories.find((c) => c.id === p.categoryId);
                  const margin = p.sellingPrice - p.costPrice;
                  const isLow = p.currentStock <= p.minStockThreshold;
                  const isEmpty = p.currentStock === 0;

                  return (
                    <tr
                      key={p.id}
                      className="hover:bg-white/60 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                      onClick={() => setDetailProductId(p.id)}
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3 min-w-0">
                          <ProductThumbnail product={p} size="sm" />
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 dark:text-white text-sm truncate">
                              {p.name}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                              <span>{p.sku}</span>
                              {p.specsSummary && (
                                <span className="text-emerald-700 dark:text-emerald-400 font-sans font-medium">
                                  · {p.specsSummary}
                                </span>
                              )}
                              {p.barcode && <span>· {p.barcode}</span>}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap font-semibold text-slate-700 dark:text-slate-200">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: cat?.color || '#10B981' }}
                          />
                          <span>{cat?.name || 'Umum'}</span>
                        </span>
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        Rp {p.costPrice.toLocaleString('id-ID')}
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white whitespace-nowrap">
                        Rp {p.sellingPrice.toLocaleString('id-ID')}
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold whitespace-nowrap">
                        +Rp {margin.toLocaleString('id-ID')}
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div
                          className={`font-mono tabular-nums font-bold text-sm ${
                            isEmpty
                              ? 'text-rose-600 dark:text-rose-400'
                              : isLow
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {p.currentStock} {p.unit}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Min: {p.minStockThreshold}
                        </div>
                      </td>

                      <td className="py-3 px-4 text-center whitespace-nowrap font-semibold">
                        {p.status === 'archived' ? (
                          <span className="text-slate-500">Arsip</span>
                        ) : isEmpty ? (
                          <span className="text-rose-600 dark:text-rose-400">Habis</span>
                        ) : isLow ? (
                          <span className="text-amber-600 dark:text-amber-400">Menipis</span>
                        ) : (
                          <span className="text-emerald-700 dark:text-emerald-400">Aman</span>
                        )}
                      </td>

                      <td
                        className="py-3 px-4 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailProductId(p.id)}
                            className="skeuo-btn-secondary p-1.5 rounded-lg cursor-pointer"
                            title="Lihat Detail & Kartu Stok"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            className="skeuo-btn-primary p-1.5 rounded-lg cursor-pointer"
                            title="Edit Produk"
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Form Add / Edit Modal */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 animate-in fade-in duration-200">
          <div className="glass-card w-full max-w-xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="px-6 py-4 border-b border-slate-200/60 dark:border-slate-800/60 flex items-center justify-between">
              <h3 className="font-bold text-slate-900 dark:text-white text-base">
                {editingProduct ? 'Edit Data Produk' : 'Tambah Produk Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="skeuo-btn-secondary p-1.5 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="p-6 overflow-y-auto space-y-4 text-xs">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Product Photo & Auto-Identify */}
              <div className="p-3.5 rounded-xl skeuo-well flex items-center gap-3.5">
                <ProductThumbnail
                  product={{
                    name: formName || 'Produk Baru',
                    unit: formUnit,
                    categoryId: formCategoryId,
                    imageUrl: formImageUrl || undefined,
                  }}
                  size="lg"
                />
                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleFindProductPhoto}
                      disabled={!formName.trim() || isSearchingPhoto}
                      className="skeuo-btn-primary px-3 py-1.5 rounded-lg disabled:opacity-50 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {isSearchingPhoto ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>{isSearchingPhoto ? 'Mencari Foto...' : 'Cari Foto Otomatis'}</span>
                    </button>

                    <label className="skeuo-btn-secondary px-3 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Unggah Foto</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleUploadCustomPhoto}
                        className="hidden"
                      />
                    </label>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Ukuran 1:1 otomatis konsisten ·{' '}
                    {formSpecsSummary ? `Ukuran/Spek terdeteksi: ${formSpecsSummary}` : 'Otomatis mendeteksi ukuran & jenis produk.'}
                  </p>
                </div>
              </div>

              {/* Name */}
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nama Produk <span className="text-rose-500">*</span>:
                </label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFormName(val);
                    const catObj = categories.find((c) => c.id === formCategoryId);
                    setFormSpecsSummary(extractProductSpecs(val, formUnit, catObj?.name).summary);
                  }}
                  placeholder="Contoh: Beras Rojolele Super 10 Kg"
                  required
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                />
              </div>

              {/* SKU & Barcode */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Kode SKU <span className="text-rose-500">*</span>:
                  </label>
                  <input
                    type="text"
                    value={formSku}
                    onChange={(e) => setFormSku(e.target.value)}
                    placeholder="Contoh: BRS-ROJO-10KG"
                    required
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono uppercase focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Barcode (Opsional):
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={formBarcode}
                      onChange={(e) => setFormBarcode(e.target.value)}
                      placeholder="Contoh: 899100110001"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() => setIsFormScannerOpen(true)}
                      title="Pindai Barcode Kemasan"
                      className="skeuo-btn-secondary px-2.5 py-2 rounded-xl cursor-pointer shrink-0"
                    >
                      <Scan className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Category & Unit */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Kategori:
                  </label>
                  <select
                    value={formCategoryId}
                    onChange={(e) => setFormCategoryId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-medium"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Satuan Unit:
                  </label>
                  <select
                    value={formUnit}
                    onChange={(e) => setFormUnit(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-medium"
                  >
                    {units.map((u) => (
                      <option key={u.id} value={u.symbol}>
                        {u.name} ({u.symbol})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Pricing (Cost & Selling) */}
              <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl skeuo-well">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Harga Modal / Beli (HPP):
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-mono">
                      Rp
                    </span>
                    <input
                      type="number"
                      min="0"
                      value={formCostPrice}
                      onChange={(e) => setFormCostPrice(Number(e.target.value))}
                      className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono font-bold tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Harga Jual Toko:
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-emerald-500 font-mono font-bold">
                      Rp
                    </span>
                    <input
                      type="number"
                      min="0"
                      value={formSellingPrice}
                      onChange={(e) => setFormSellingPrice(Number(e.target.value))}
                      className="w-full pl-9 pr-3 py-2 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 font-mono font-bold tabular-nums"
                    />
                  </div>
                </div>

                <div className="col-span-2 pt-1 flex items-center justify-between text-slate-500 dark:text-slate-400">
                  <span>Estimasi Margin Laba:</span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400 font-mono">
                    Rp {liveMargin.toLocaleString('id-ID')} (+{liveMarkup}%)
                  </span>
                </div>
              </div>

              {/* Stock and Threshold */}
              <div className="grid grid-cols-2 gap-3">
                {!editingProduct && (
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Saldo Stok Awal:
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={formInitialStock}
                      onChange={(e) => setFormInitialStock(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono font-bold tabular-nums"
                    />
                  </div>
                )}
                <div className={editingProduct ? 'col-span-2' : ''}>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Batas Peringatan Minimum:
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={formMinStock}
                    onChange={(e) => setFormMinStock(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono tabular-nums"
                  />
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Catatan / Keterangan:
                </label>
                <textarea
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Keterangan tambahan produk..."
                  rows={2}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                />
              </div>

              {/* Submit Buttons */}
              <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-200/60 dark:border-slate-800/60">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="skeuo-btn-secondary px-4 py-2 rounded-xl cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="skeuo-btn-primary px-5 py-2 rounded-xl cursor-pointer"
                >
                  Simpan Produk
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Product Detail Modal */}
      <ProductDetailModal
        productId={detailProductId}
        isOpen={!!detailProductId}
        onClose={() => {
          setDetailProductId(null);
          if (onClearSelectedProductId) onClearSelectedProductId();
        }}
        onEdit={(prod) => openEditModal(prod)}
        onUpdate={onRefresh}
      />

      {/* Barcode Scanner Modal for Product Form */}
      <BarcodeScannerModal
        isOpen={isFormScannerOpen}
        onClose={() => setIsFormScannerOpen(false)}
        mode="FILL_PRODUCT"
        title="Pindai Barcode Kemasan Produk"
        onScanSuccess={(code) => {
          setFormBarcode(code);
        }}
      />
    </div>
  );
};
