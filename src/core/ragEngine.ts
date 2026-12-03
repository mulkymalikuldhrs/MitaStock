/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { storage } from './storage';
import { getLocalDateKey } from './dateUtils';
import { Product } from '../types';

export interface RAGDocument {
  id: string;
  type: 'PRODUCT' | 'SALE' | 'PURCHASE' | 'SUPPLIER' | 'MOVEMENT' | 'TASK' | 'MEMORY' | 'RULE';
  title: string;
  content: string;
  metadata: Record<string, any>;
  score?: number;
}

export interface AutonomousActionProposal {
  actionType:
    | 'CREATE_PURCHASE'
    | 'ADD_PRODUCT'
    | 'EDIT_PRODUCT'
    | 'DELETE_PRODUCT'
    | 'RESTOCK_TASK'
    | 'STOCK_MUTATION'
    | 'STOCK_OPNAME'
    | 'RECORD_SALE'
    | 'ADD_EXPENSE'
    | 'UPDATE_PRICE'
    | 'RUN_AUDIT'
    | 'SYNC_WORKSPACE'
    | 'SYNC_SHEETS'
    | 'UPDATE_SETTINGS'
    | 'UPDATE_AI_CONFIG'
    | 'UPDATE_THEME'
    | 'ADD_DASHBOARD_WIDGET'
    | 'TOGGLE_DASHBOARD_WIDGET'
    | 'ADD_FINANCE_ACCOUNT'
    | 'RUN_FINANCE_RULES'
    | 'REQUEST_GOOGLE_WORKSPACE'
    | 'REQUEST_CONTACTS'
    | 'NONE';
  title: string;
  summary: string;
  payload: any;
  executable: boolean;
}

export interface AgentRAGResult {
  answer: string;
  retrievedDocs: RAGDocument[];
  proposedAction?: AutonomousActionProposal;
  isAutonomous: boolean;
  source: 'GEMINI_WITH_RAG' | 'LOCAL_AUTONOMOUS_RAG';
}

function formatRp(n: number): string {
  return `Rp ${Math.round(Number(n) || 0).toLocaleString('id-ID')}`;
}

function stripProductTokensFromQuery(query: string, product?: Product): string {
  if (!product) return query;
  let stripped = query.toLowerCase();
  const fullName = product.name.toLowerCase().trim();
  if (fullName) {
    stripped = stripped.split(fullName).join(' ');
  }
  const sku = product.sku.toLowerCase().trim();
  if (sku) {
    stripped = stripped.split(sku).join(' ');
  }
  return stripped;
}

function extractQuantityOutsideProduct(query: string, product: Product | undefined, defaultQty: number): number {
  const cleaned = stripProductTokensFromQuery(query, product);
  const withUnit = cleaned.match(/(\d+)\s*(?:pcs|kg|dus|krg|karung|pack|sak|botol|unit|kaleng|bks|liter|btl|ltr)\b/i);
  if (withUnit) return Math.max(1, parseInt(withUnit[1], 10));
  const bare = cleaned.match(/\b(\d+)\b/);
  if (bare) return Math.max(1, parseInt(bare[1], 10));
  return defaultQty;
}

function findMatchingProducts(query: string, products: Product[]): Product[] {
  const qLower = query.toLowerCase();
  const stopWords = new Set([
    'stok', 'harga', 'beli', 'jual', 'modal', 'barang', 'produk', 'berapa', 'tolong',
    'cek', 'lihat', 'yang', 'untuk', 'dari', 'dengan', 'hari', 'ini', 'saya', 'toko',
    'semua', 'yang', 'paling', 'banyak', 'sedikit', 'kasir', 'rusak', 'keluar', 'masuk',
  ]);

  const scored = products
    .map((p) => {
      const nameLower = p.name.toLowerCase();
      const skuLower = p.sku.toLowerCase();
      let score = 0;

      if (qLower.includes(nameLower)) score += 20;
      if (skuLower.length >= 2 && qLower.includes(skuLower)) score += 18;
      if (p.barcode && qLower.includes(p.barcode.toLowerCase())) score += 20;

      const words = nameLower
        .replace(/[^\w\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !stopWords.has(w));
      for (const w of words) {
        if (qLower.includes(w)) score += 4;
      }

      return { product: p, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);

  return scored.map((s) => s.product);
}

class StoreRAGEngine {
  /**
   * Mengumpulkan dan mengindeks seluruh entitas toko menjadi dokumen RAG
   */
  public buildKnowledgeBase(): RAGDocument[] {
    const docs: RAGDocument[] = [];
    const products = storage.getProducts();
    const categories = storage.getCategories();
    const categoryNameMap = new Map(categories.map((c) => [c.id, c.name]));
    const sales = storage.getSales();
    const purchases = storage.getPurchases();
    const suppliers = storage.getSuppliers();
    const tasks = storage.getTasks();
    const memories = storage.getAgentMemories();
    const settings = storage.getSettings();

    // 1. Index Products
    products.forEach((p) => {
      const catName = categoryNameMap.get(p.categoryId) || 'Umum';
      const marginRp = p.sellingPrice - p.costPrice;
      const marginPct = p.sellingPrice > 0 ? ((marginRp / p.sellingPrice) * 100).toFixed(1) : '0.0';
      docs.push({
        id: `doc-prod-${p.id}`,
        type: 'PRODUCT',
        title: `${p.name} (${p.sku})`,
        content: `Kategori ${catName} · Stok ${p.currentStock} ${p.unit} (batas min ${p.minStockThreshold}) · Modal ${formatRp(p.costPrice)} · Jual ${formatRp(p.sellingPrice)} · Margin ${marginPct}%`,
        metadata: {
          productId: p.id,
          categoryName: catName,
          currentStock: p.currentStock,
          costPrice: p.costPrice,
          sellingPrice: p.sellingPrice,
        },
      });
    });

    // 2. Index Suppliers
    suppliers.forEach((s) => {
      docs.push({
        id: `doc-sup-${s.id}`,
        type: 'SUPPLIER',
        title: `Pemasok: ${s.name}`,
        content: `Telepon: ${s.phone || 'Belum diisi'} · Alamat: ${s.address || 'Belum diisi'} · Status: ${s.status === 'active' ? 'Aktif' : 'Arsip'}`,
        metadata: { supplierId: s.id, supplierName: s.name },
      });
    });

    // 3. Index Purchases (Faktur Pembelian)
    purchases.slice(0, 30).forEach((pur) => {
      const itemsDesc = pur.items
        .map((it) => `${it.productNameSnapshot} x${it.quantity} (@${formatRp(it.costPerUnit)})`)
        .join(', ');
      docs.push({
        id: `doc-pur-${pur.id}`,
        type: 'PURCHASE',
        title: `Faktur ${pur.invoiceNumber} (${pur.supplierNameSnapshot})`,
        content: `Total ${formatRp(pur.totalAmount)} · ${new Date(pur.createdAt).toLocaleDateString('id-ID')} · Item: ${itemsDesc}`,
        metadata: { invoiceNumber: pur.invoiceNumber, totalAmount: pur.totalAmount },
      });
    });

    // 4. Index Recent Sales
    sales.slice(0, 30).forEach((s) => {
      const itemsDesc = s.items.map((it) => `${it.nameSnapshot} x${it.quantity}`).join(', ');
      docs.push({
        id: `doc-sale-${s.id}`,
        type: 'SALE',
        title: `Struk ${s.receiptNumber}`,
        content: `Total ${formatRp(s.totalAmount)} (${s.paymentMethod}) · ${new Date(s.timestamp).toLocaleString('id-ID')} · ${itemsDesc}`,
        metadata: { receiptNumber: s.receiptNumber, total: s.totalAmount },
      });
    });

    // 5. Index Restock Tasks
    tasks.forEach((t) => {
      docs.push({
        id: `doc-task-${t.id}`,
        type: 'TASK',
        title: `Daftar Belanja: ${t.productName}`,
        content: `Target ${t.targetQuantity} unit · Pemasok ${t.supplierName || 'Umum'} · Estimasi ${formatRp(t.estimatedCost)} · Status ${t.status}`,
        metadata: { taskId: t.id, status: t.status },
      });
    });

    // 6. Index Long-Term Agent Memories (AgentFact) & Recent Chat
    memories.slice(-15).forEach((m) => {
      docs.push({
        id: `doc-mem-${m.id}`,
        type: 'MEMORY',
        title: `Catatan Percakapan (${m.role})`,
        content: m.content.slice(0, 180),
        metadata: { memoryId: m.id, role: m.role },
      });
    });

    const facts = storage.getAgentFacts();
    facts.forEach((f) => {
      docs.push({
        id: `doc-fact-${f.id}`,
        type: 'MEMORY',
        title: `Aturan Tersimpan [${f.category}]: ${f.key}`,
        content: f.content,
        metadata: { factId: f.id, key: f.key, category: f.category },
      });
    });

    // 7. Store Business Rules & Context
    docs.push({
      id: 'doc-rule-store',
      type: 'RULE',
      title: `Profil Toko ${settings.storeName}`,
      content: `${settings.storeName} (${settings.city}) · PPN ${settings.taxEnabled ? `${settings.defaultTaxRate}%` : 'Nonaktif'} · Target Sync ${settings.syncTarget}`,
      metadata: { storeName: settings.storeName },
    });

    return docs;
  }

  /**
   * Pencarian semantik & leksikal terbobot (BM25-inspired) terhadap dokumen RAG
   */
  public search(query: string, topK = 6): RAGDocument[] {
    const docs = this.buildKnowledgeBase();
    if (!query.trim()) return docs.slice(0, topK);

    const qTokens = query
      .toLowerCase()
      .replace(/[^\w\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length > 1);

    if (qTokens.length === 0) return docs.slice(0, topK);

    const qLower = query.toLowerCase();
    const scoredDocs = docs.map((doc) => {
      let score = 0;
      const titleLower = doc.title.toLowerCase();
      const contentLower = doc.content.toLowerCase();

      qTokens.forEach((token) => {
        if (titleLower.includes(token)) score += 5;
        if (contentLower.includes(token)) score += 2;
        if (contentLower.split(/\s+/).some((w) => w.startsWith(token))) score += 1;
      });

      if (qLower.includes('faktur') || qLower.includes('inv')) {
        if (doc.type === 'PURCHASE') score += 4;
      }
      if (qLower.includes('stok') || qLower.includes('produk') || qLower.includes('barang')) {
        if (doc.type === 'PRODUCT') score += 3;
      }
      if (qLower.includes('pemasok') || qLower.includes('supplier')) {
        if (doc.type === 'SUPPLIER') score += 4;
      }
      if (qLower.includes('belanja') || qLower.includes('task') || qLower.includes('ingat')) {
        if (doc.type === 'TASK') score += 4;
      }

      return { ...doc, score };
    });

    return scoredDocs
      .filter((d) => (d.score || 0) > 0)
      .sort((a, b) => (b.score || 0) - (a.score || 0))
      .slice(0, topK);
  }

  /**
   * Mesin Otonom Lokal: Analisis presisi multi-niat & kalkulasi langsung dari database toko
   */
  public processAutonomousQuery(query: string): AgentRAGResult {
    const cleanQuery = query.trim();
    const qLower = cleanQuery.toLowerCase();
    const retrievedDocs = this.search(cleanQuery, 6);

    const products = storage.getProducts();
    const activeProducts = products.filter((p) => p.status === 'active');
    const categories = storage.getCategories();
    const categoryMap = new Map(categories.map((c) => [c.id, c.name]));
    const sales = storage.getSales();
    const completedSales = sales.filter((s) => s.status === 'COMPLETED');
    const purchases = storage.getPurchases();
    const expenses = storage.getExpenses();
    const suppliers = storage.getSuppliers().filter((s) => s.status === 'active');
    const tasks = storage.getTasks();
    const pendingTasks = tasks.filter((t) => t.status === 'PENDING');
    const settings = storage.getSettings();
    const weather = storage.getWeatherCache();
    const facts = storage.getAgentFacts();

    const matchedProducts = findMatchingProducts(cleanQuery, activeProducts);

    // 1. ACTION INTENT: INPUT FAKTUR PEMBELIAN SUPPLIER
    if (
      /\b(faktur|penerimaan\s+barang|input\s+inv|catat\s+inv|buat\s+po)\b/i.test(cleanQuery) ||
      /INV-?[\w\d-]+/i.test(cleanQuery)
    ) {
      const invMatch = cleanQuery.match(/INV-?[\w\d-]+/i);
      const invoiceNumber = invMatch ? invMatch[0].toUpperCase() : `INV-${Date.now().toString().slice(-6)}`;

      const targetProduct = matchedProducts[0];
      const quantity = extractQuantityOutsideProduct(cleanQuery, targetProduct, 10);

      const cleanedForPrice = stripProductTokensFromQuery(cleanQuery, targetProduct);
      const priceMatch = cleanedForPrice.match(/(?:rp\.?|harga|satuan|@)\s*(\d{1,3}(?:[.,]\d{3})+|\d{4,})/i);
      let costPerUnit = 0;
      if (priceMatch) {
        costPerUnit = parseInt(priceMatch[1].replace(/[.,]/g, ''), 10);
      }

      const productName = targetProduct ? targetProduct.name : 'Beras Rojolele Super 10 Kg';
      if (costPerUnit === 0) {
        costPerUnit = targetProduct ? targetProduct.costPrice : 125000;
      }

      const matchedSupplier = suppliers.find(
        (s) =>
          qLower.includes(s.name.toLowerCase()) ||
          s.name
            .toLowerCase()
            .split(/\s+/)
            .filter((w) => w.length > 3)
            .some((w) => qLower.includes(w))
      );
      const supplierName = matchedSupplier?.name || suppliers[0]?.name || 'PT. Distribusi Sembako Makmur';
      const totalValue = quantity * costPerUnit;

      const proposal: AutonomousActionProposal = {
        actionType: 'CREATE_PURCHASE',
        title: `Input Faktur Pembelian: ${invoiceNumber}`,
        summary: `Catat ${quantity} ${targetProduct?.unit || 'unit'} ${productName} dari ${supplierName} @ ${formatRp(costPerUnit)} (Total ${formatRp(totalValue)}).`,
        payload: {
          invoiceNumber,
          supplierId: matchedSupplier?.id,
          supplierName,
          items: [
            {
              productId: targetProduct?.id,
              productName,
              quantity,
              costPerUnit,
            },
          ],
          notes: 'Faktur disiapkan oleh AI Agent MitaStock.',
        },
        executable: true,
      };

      return {
        answer:
          `Draf faktur pembelian sudah disiapkan:\n\n` +
          `- **No. Faktur**: \`${invoiceNumber}\`\n` +
          `- **Pemasok**: **${supplierName}**\n` +
          `- **Barang**: **${productName}** × ${quantity} ${targetProduct?.unit || 'unit'} (@ ${formatRp(costPerUnit)})\n` +
          `- **Total Nilai Faktur**: **${formatRp(totalValue)}**\n\n` +
          `Klik **Jalankan Sekarang** di kartu aksi bawah untuk langsung memasukkan stok ke gudang.`,
        retrievedDocs,
        proposedAction: proposal,
        isAutonomous: true,
        source: 'LOCAL_AUTONOMOUS_RAG',
      };
    }

    // 2. ACTION INTENT: UBAH HARGA JUAL PRODUK
    if (
      /\b(ubah|ganti|update|naikkan|turunkan|set)\s+harga(\s+jual)?\b/i.test(cleanQuery) &&
      matchedProducts.length > 0
    ) {
      const targetProd = matchedProducts[0];
      const cleanedForPrice = stripProductTokensFromQuery(cleanQuery, targetProd);
      const priceMatch = cleanedForPrice.match(/(?:jadi|ke|menjadi|rp\.?)\s*(\d{1,3}(?:[.,]\d{3})+|\d{3,})/i);
      if (priceMatch) {
        const nextPrice = parseInt(priceMatch[1].replace(/[.,]/g, ''), 10);
        if (nextPrice > 0) {
          const newMarginPct = (((nextPrice - targetProd.costPrice) / nextPrice) * 100).toFixed(1);
          const proposal: AutonomousActionProposal = {
            actionType: 'UPDATE_PRICE',
            title: `Perbarui Harga Jual: ${targetProd.name}`,
            summary: `Ubah harga ${targetProd.name} dari ${formatRp(targetProd.sellingPrice)} menjadi ${formatRp(nextPrice)} (margin baru ${newMarginPct}%).`,
            payload: {
              productId: targetProd.id,
              productName: targetProd.name,
              newSellingPrice: nextPrice,
            },
            executable: true,
          };
          return {
            answer:
              `Siap perbarui harga jual **${targetProd.name}** (${targetProd.sku}):\n\n` +
              `- Harga lama: ${formatRp(targetProd.sellingPrice)}\n` +
              `- Harga baru: **${formatRp(nextPrice)}** (HPP ${formatRp(targetProd.costPrice)}, margin **${newMarginPct}%**)\n\n` +
              `Klik **Jalankan Sekarang** di bawah untuk menyimpan perubahan harga.`,
            retrievedDocs,
            proposedAction: proposal,
            isAutonomous: true,
            source: 'LOCAL_AUTONOMOUS_RAG',
          };
        }
      }
    }

    // 3. ACTION INTENT: CATAT MUTASI STOK CEPAT (RUSAK / EXPIRED / KELUAR / MASUK)
    if (
      matchedProducts.length > 0 &&
      /\b(rusak|bocor|pecah|expired|kadaluarsa|hilang|stok\s+keluar|stok\s+masuk|kurangi\s+stok|tambah\s+stok)\b/i.test(
        cleanQuery
      ) &&
      !/\b(cara|mengapa|kenapa|hindari|tips|apa\s+itu)\b/i.test(cleanQuery)
    ) {
      const targetProd = matchedProducts[0];
      const qtyVal = extractQuantityOutsideProduct(cleanQuery, targetProd, 1);
      const isOut = /\b(keluar|rusak|bocor|pecah|expired|kadaluarsa|hilang|kurangi)\b/i.test(cleanQuery);

      const mutProposal: AutonomousActionProposal = {
        actionType: 'STOCK_MUTATION',
        title: `${isOut ? 'Catat Stok Keluar' : 'Catat Stok Masuk'}: ${targetProd.name}`,
        summary: `${isOut ? 'Kurangi' : 'Tambah'} ${qtyVal} ${targetProd.unit} untuk '${targetProd.name}' di Buku Besar Mutasi.`,
        payload: {
          productId: targetProd.id,
          movementType: isOut ? 'OUT' : 'IN',
          quantity: isOut ? -Math.abs(qtyVal) : Math.abs(qtyVal),
          costPerUnit: targetProd.costPrice,
          reason: cleanQuery.slice(0, 120),
        },
        executable: true,
      };

      const afterBalance = isOut
        ? targetProd.currentStock - qtyVal
        : targetProd.currentStock + qtyVal;

      return {
        answer:
          `Draf mutasi stok untuk **${targetProd.name}** siap dicatat:\n\n` +
          `- Jenis Mutasi: **${isOut ? 'OUT (Stok Keluar)' : 'IN (Stok Masuk)'} ${qtyVal} ${targetProd.unit}**\n` +
          `- Saldo Saat Ini: ${targetProd.currentStock} ${targetProd.unit} → Estimasi Akhir: **${afterBalance} ${targetProd.unit}**\n\n` +
          `Klik **Jalankan Sekarang** pada kartu di bawah untuk memperbarui saldo buku besar.`,
        retrievedDocs,
        proposedAction: mutProposal,
        isAutonomous: true,
        source: 'LOCAL_AUTONOMOUS_RAG',
      };
    }

    // 4. ACTION INTENT: CATAT PENJUALAN KASIR CEPAT
    if (
      matchedProducts.length > 0 &&
      /\b(catat|input|buat)\s+(penjualan|transaksi|struk|kasir)\b/i.test(cleanQuery)
    ) {
      const targetProd = matchedProducts[0];
      const qty = extractQuantityOutsideProduct(cleanQuery, targetProd, 1);
      const subtotal = targetProd.sellingPrice * qty;
      const paymentMethod = /qris/i.test(cleanQuery)
        ? 'QRIS'
        : /transfer|tf/i.test(cleanQuery)
        ? 'TRANSFER'
        : 'CASH';

      const saleProposal: AutonomousActionProposal = {
        actionType: 'RECORD_SALE',
        title: `Catat Penjualan: ${targetProd.name} × ${qty}`,
        summary: `Rekam struk ${paymentMethod} senilai ${formatRp(subtotal)} (${qty} ${targetProd.unit}).`,
        payload: {
          items: [{ productId: targetProd.id, productName: targetProd.name, quantity: qty }],
          paymentMethod,
        },
        executable: true,
      };

      return {
        answer:
          `Draf transaksi kasir disiapkan:\n\n` +
          `- **Produk**: **${targetProd.name}** × ${qty} ${targetProd.unit}\n` +
          `- **Subtotal**: **${formatRp(subtotal)}** (${paymentMethod})\n\n` +
          `Klik **Jalankan Sekarang** di bawah untuk mencetak struk & memotong stok otomatis.`,
        retrievedDocs,
        proposedAction: saleProposal,
        isAutonomous: true,
        source: 'LOCAL_AUTONOMOUS_RAG',
      };
    }

    // 5. ACTION INTENT: SINKRONISASI SHEETS / GOOGLE DRIVE
    if (/\b(sinkron|sync|backup|cadang(kan)?|google\s+(sheets|drive|workspace))\b/i.test(cleanQuery)) {
      const syncProposal: AutonomousActionProposal = {
        actionType: 'SYNC_SHEETS',
        title: 'Sinkronkan Database ke Google Drive / Sheets',
        summary: settings.syncUrl
          ? 'Kirim cadangan lengkap 14 tabel ke Webhook Google Sheets.'
          : 'Buka konfirmasi sinkronisasi Google Drive / Pengaturan Webhook.',
        payload: { hasWebhook: Boolean(settings.syncUrl) },
        executable: true,
      };
      return {
        answer: settings.syncUrl
          ? `Sistem siap mengirim snapshot **${activeProducts.length} produk** dan **${completedSales.length} transaksi** ke Google Sheets Webhook Anda. Klik **Jalankan Sekarang** di bawah.`
          : `Anda dapat langsung mencadangkan database ke Google Drive atau mengekspor workbook Excel 14-sheet. Klik **Jalankan Sekarang** di kartu di bawah untuk membuka panel sinkronisasi.`,
        retrievedDocs,
        proposedAction: syncProposal,
        isAutonomous: true,
        source: 'LOCAL_AUTONOMOUS_RAG',
      };
    }

    // 6. GREETING / CAPABILITY HELP ONLY
    const isShortGreeting =
      cleanQuery.length <= 45 &&
      /^(halo+|hai+|hei+|pagi|siang|sore|malam|assalamualaikum|tes|test|apa\s+kabar|kamu\s+siapa|bisa\s+apa|help|bantuan)[!?. ]*$/i.test(
        cleanQuery
      );

    if (isShortGreeting) {
      const lowStock = activeProducts.filter((p) => p.currentStock <= p.minStockThreshold);
      const todayKey = getLocalDateKey(new Date(), settings.timezone);
      const todaySales = completedSales.filter(
        (s) => getLocalDateKey(s.timestamp, settings.timezone) === todayKey
      );
      const todayRev = todaySales.reduce((a, s) => a + s.totalAmount, 0);

      return {
        answer:
          `Halo! Saya **Asisten AI ${settings.storeName}**, terhubung langsung ke stok, kasir, pembelian, dan laporan toko.\n\n` +
          `**Kondisi Singkat Saat Ini:**\n` +
          `- Produk aktif: **${activeProducts.length} item** (${lowStock.length} stok kritis)\n` +
          `- Penjualan hari ini: **${formatRp(todayRev)}** (${todaySales.length} transaksi)\n\n` +
          `Silakan tanyakan atau perintahkan apa saja, misalnya:\n` +
          `1. *"Cek semua stok kritis & berapa total modal restocknya"*\n` +
          `2. *"Barang apa yang marginnya paling tipis dan rekomendasi harganya?"*\n` +
          `3. *"Rekap omzet, laba kotor, biaya, dan produk paling laris"*\n` +
          `4. *"Catat stok keluar Minyak Goreng 2 liter karena bocor"*`,
        retrievedDocs: [],
        isAutonomous: true,
        source: 'LOCAL_AUTONOMOUS_RAG',
      };
    }

    // 7. MULTI-FACET INTELLIGENT ANALYSIS ENGINE
    const wantsLowStock = /\b(menipis|kritis|habis|restock|pengingat\s+belanja|stok\s+rendah|kurang\s+stok|perlu\s+beli|order\s+ke\s+distributor|modal\s+restock)\b/i.test(
      cleanQuery
    );
    const wantsMargin = /\b(margin|untung\s+tipis|keuntungan\s+tipis|rugi|harga\s+jual|profit\s+barang|laba\s+tipis|mark\s*up)\b/i.test(
      cleanQuery
    );
    const wantsFinance = /\b(omzet|omset|laba|keuntungan|penjualan|pendapatan|kasir|transaksi|terlaris|paling\s+laris|pengeluaran|biaya|rugi\s+laba|profit)\b/i.test(
      cleanQuery
    );
    const wantsOverview = /\b(ringkas(an)?|kondisi\s+toko|status\s+toko|kesehatan\s+toko|overview|valuasi|aset|nilai\s+gudang|modal\s+gudang|cek\s+toko|audit)\b/i.test(
      cleanQuery
    );
    const wantsWeather = /\b(cuaca|hujan|panas|suhu|gerimis|mendung|iklim|disiapkan)\b/i.test(cleanQuery);
    const wantsRecommendations = /\b(saran\s+barang|rekomendasi|kebutuhan\s+pelanggan|niche|jual\s+apa|barang\s+baru)\b/i.test(
      cleanQuery
    );
    const wantsSuppliersOrTasks = /\b(pemasok|supplier|distributor|daftar\s+belanja|antrean\s+belanja|tugas\s+belanja)\b/i.test(
      cleanQuery
    );
    const wantsProductLookup =
      matchedProducts.length > 0 || /\b(cari\s+barang|cari\s+produk|info\s+produk|cek\s+stok\s+|detail\s+barang)\b/i.test(cleanQuery);

    const sections: string[] = [];
    let proposedAction: AutonomousActionProposal | undefined;

    // SECTION A: STORE OVERVIEW / VALUATION
    if (wantsOverview) {
      const totalValuation = activeProducts.reduce((acc, p) => acc + p.currentStock * p.costPrice, 0);
      const totalPotentialRetail = activeProducts.reduce((acc, p) => acc + p.currentStock * p.sellingPrice, 0);
      const lowCount = activeProducts.filter((p) => p.currentStock <= p.minStockThreshold).length;
      const outCount = activeProducts.filter((p) => p.currentStock <= 0).length;
      const thinCount = activeProducts.filter(
        (p) => p.sellingPrice > 0 && ((p.sellingPrice - p.costPrice) / p.sellingPrice) * 100 < 12
      ).length;

      sections.push(
        `### Ringkasan Kesehatan ${settings.storeName}\n` +
          `- **Katalog Aktif**: ${activeProducts.length} SKU (${outCount} habis, ${lowCount} di bawah batas min)\n` +
          `- **Valuasi Aset Gudang (HPP)**: **${formatRp(totalValuation)}** (potensi nilai jual ${formatRp(totalPotentialRetail)})\n` +
          `- **Margin Tipis (<12%)**: ${thinCount} produk\n` +
          `- **Antrean Belanja Pending**: ${pendingTasks.length} tugas (${formatRp(pendingTasks.reduce((a, b) => a + (b.estimatedCost || 0), 0))})`
      );
    }

    // SECTION B: LOW STOCK & EXACT RESTOCK CAPITAL MATH
    if (wantsLowStock) {
      const critical = activeProducts
        .filter((p) => p.currentStock <= p.minStockThreshold)
        .sort((a, b) => a.currentStock - b.currentStock);

      if (matchedProducts.length > 0 && /\b(buat|pengingat|draf|task)\b/i.test(cleanQuery)) {
        const mentioned = matchedProducts[0];
        const fallbackQty = Math.max(10, mentioned.minStockThreshold * 2 - mentioned.currentStock);
        const targetQty = extractQuantityOutsideProduct(cleanQuery, mentioned, fallbackQty);
        const estCost = mentioned.costPrice * targetQty;

        proposedAction = {
          actionType: 'RESTOCK_TASK',
          title: `Buat Pengingat Belanja: ${mentioned.name}`,
          summary: `Tambahkan '${mentioned.name}' (${targetQty} ${mentioned.unit}, estimasi ${formatRp(estCost)}) ke antrean belanja.`,
          payload: {
            productId: mentioned.id,
            productName: mentioned.name,
            targetQuantity: targetQty,
            estimatedCost: estCost,
            supplierName: suppliers[0]?.name || 'Pemasok Utama',
            priority: 'HIGH',
          },
          executable: true,
        };
      }

      if (critical.length === 0) {
        sections.push(
          `### Status Stok Aman\nSeluruh **${activeProducts.length} produk aktif** berada di atas ambang batas stok minimum. Tidak ada barang yang kritis hari ini.`
        );
      } else {
        let totalModalRestock = 0;
        const lines = critical.map((p, idx) => {
          const targetRestock = Math.max(5, p.minStockThreshold * 2 - p.currentStock);
          const itemCost = targetRestock * p.costPrice;
          totalModalRestock += itemCost;
          const badge = p.currentStock <= 0 ? 'HABIS' : `Sisa ${p.currentStock} ${p.unit}`;
          return `${idx + 1}. **${p.name}** (${p.sku}) — **${badge}** (min ${p.minStockThreshold}) · Saran order **${targetRestock} ${p.unit}** = **${formatRp(itemCost)}**`;
        });

        sections.push(
          `### Stok Kritis & Estimasi Modal Restock (${critical.length} Produk)\n` +
            lines.join('\n') +
            `\n\n**Total Estimasi Modal Restock Semua Item Kritis**: **${formatRp(totalModalRestock)}**`
        );

        if (!proposedAction) {
          const topCrit = critical[0];
          const topQty = Math.max(5, topCrit.minStockThreshold * 2 - topCrit.currentStock);
          proposedAction = {
            actionType: 'RESTOCK_TASK',
            title: `Buat Pengingat Belanja: ${topCrit.name}`,
            summary: `Jadwalkan restock ${topQty} ${topCrit.unit} '${topCrit.name}' (estimasi ${formatRp(topQty * topCrit.costPrice)}).`,
            payload: {
              productId: topCrit.id,
              productName: topCrit.name,
              targetQuantity: topQty,
              estimatedCost: topQty * topCrit.costPrice,
              supplierName: suppliers[0]?.name || 'Pemasok Utama',
              priority: topCrit.currentStock <= 0 ? 'HIGH' : 'MEDIUM',
            },
            executable: true,
          };
        }
      }
    }

    // SECTION C: MARGIN AUDIT & PRICING RECOMMENDATION
    if (wantsMargin) {
      const marginList = activeProducts
        .map((p) => {
          const marginRp = p.sellingPrice - p.costPrice;
          const marginPct = p.sellingPrice > 0 ? (marginRp / p.sellingPrice) * 100 : 0;
          const targetSell = Math.ceil((p.costPrice / 0.85) / 500) * 500;
          return { product: p, marginRp, marginPct, targetSell };
        })
        .sort((a, b) => a.marginPct - b.marginPct);

      const flagged = marginList.filter((m) => m.marginPct < 15);
      const displayList = (flagged.length > 0 ? flagged : marginList).slice(0, 6);

      if (displayList.length === 0) {
        sections.push('### Analisis Margin\nBelum ada produk aktif untuk dianalisis.');
      } else {
        const lines = displayList.map((m, idx) => {
          const warn = m.marginRp <= 0 ? ' (RUGI)' : m.marginPct < 12 ? ' (Tipis)' : '';
          const rec =
            m.marginPct < 15 && m.targetSell > m.product.sellingPrice
              ? ` → Saran min **${formatRp(m.targetSell)}**`
              : '';
          return `${idx + 1}. **${m.product.name}** — Modal ${formatRp(m.product.costPrice)} | Jual ${formatRp(m.product.sellingPrice)} | Laba **${formatRp(m.marginRp)} (${m.marginPct.toFixed(1)}%)**${warn}${rec}`;
        });

        sections.push(
          `### Audit Margin Produk${flagged.length > 0 ? ` (${flagged.length} Item < 15%)` : ''}\n` +
            lines.join('\n')
        );

        if (!proposedAction && displayList[0] && displayList[0].marginPct < 12 && displayList[0].targetSell > displayList[0].product.sellingPrice) {
          const weakest = displayList[0];
          proposedAction = {
            actionType: 'UPDATE_PRICE',
            title: `Sesuaikan Harga: ${weakest.product.name}`,
            summary: `Naikkan harga dari ${formatRp(weakest.product.sellingPrice)} menjadi ${formatRp(weakest.targetSell)} agar margin minimal 15%.`,
            payload: {
              productId: weakest.product.id,
              productName: weakest.product.name,
              newSellingPrice: weakest.targetSell,
            },
            executable: true,
          };
        }
      }
    }

    // SECTION D: FINANCE, SALES, BEST SELLERS & EXPENSES
    if (wantsFinance) {
      const todayKey = getLocalDateKey(new Date(), settings.timezone);
      const todaySales = completedSales.filter(
        (s) => getLocalDateKey(s.timestamp, settings.timezone) === todayKey
      );
      let todayRev = 0;
      let todayCogs = 0;
      todaySales.forEach((s) => {
        todayRev += s.totalAmount;
        s.items.forEach((it) => {
          todayCogs += it.costSnapshot * it.quantity;
        });
      });

      const todayExpenses = expenses
        .filter((e) => e.date === todayKey)
        .reduce((sum, e) => sum + e.amount, 0);

      let allRev = 0;
      let allCogs = 0;
      const productPerf = new Map<string, { name: string; qty: number; revenue: number }>();

      completedSales.forEach((s) => {
        allRev += s.totalAmount;
        s.items.forEach((it) => {
          allCogs += it.costSnapshot * it.quantity;
          const prev = productPerf.get(it.productId) || { name: it.nameSnapshot, qty: 0, revenue: 0 };
          prev.qty += it.quantity;
          prev.revenue += it.total;
          productPerf.set(it.productId, prev);
        });
      });

      const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);
      const topSellers = Array.from(productPerf.values())
        .sort((a, b) => b.qty - a.qty)
        .slice(0, 5);

      let financeText =
        `### Laporan Penjualan & Keuangan ${settings.storeName}\n` +
        `- **Hari Ini (${todayKey})**: Omzet **${formatRp(todayRev)}** (${todaySales.length} struk) · HPP ${formatRp(todayCogs)} · Laba Kotor **${formatRp(todayRev - todayCogs)}**` +
        (todayExpenses > 0 ? ` · Biaya ${formatRp(todayExpenses)}` : '') +
        `\n- **Total Terkumpul**: Omzet **${formatRp(allRev)}** (${completedSales.length} transaksi) · Laba Kotor **${formatRp(allRev - allCogs)}** · Biaya Operasional ${formatRp(totalExpenses)} · Laba Bersih Est. **${formatRp(allRev - allCogs - totalExpenses)}**`;

      if (topSellers.length > 0) {
        financeText +=
          `\n\n**Produk Paling Laris:**\n` +
          topSellers
            .map((t, i) => `${i + 1}. **${t.name}** — ${t.qty} unit (${formatRp(t.revenue)})`)
            .join('\n');
      }

      if (expenses.length > 0 && /\b(biaya|pengeluaran|operasional)\b/i.test(cleanQuery)) {
        financeText +=
          `\n\n**Pengeluaran Terbaru:**\n` +
          expenses
            .slice(0, 4)
            .map((e) => `- ${e.date} · **${e.category}**: ${e.description} (**${formatRp(e.amount)}**)`)
            .join('\n');
      }

      sections.push(financeText);
    }

    // SECTION E: WEATHER DEMAND ADVICE
    if (wantsWeather) {
      if (weather) {
        const isRainy = weather.precipitationMm >= 0.5 || weather.weatherCode >= 51;
        const focusKw = isRainy
          ? ['mie', 'kopi', 'teh', 'gula', 'beras', 'bumbu']
          : ['air', 'minuman', 'susu', 'minyak', 'es'];
        const relevantSkus = activeProducts
          .filter((p) => focusKw.some((kw) => p.name.toLowerCase().includes(kw)))
          .slice(0, 5);

        sections.push(
          `### Kondisi Cuaca & Fokus Stok (${weather.city})\n` +
            `- **Cuaca**: **${weather.conditionLabel}** (${weather.temperatureC}°C, kelembapan ${weather.humidityPct}%)\n` +
            `- **Saran Operasional**: ${weather.demandHint}` +
            (relevantSkus.length > 0
              ? `\n- **Stok Terkait di Rak**: ${relevantSkus
                  .map((p) => `${p.name} (**${p.currentStock} ${p.unit}**)`)
                  .join(', ')}`
              : '')
        );
      } else {
        sections.push(
          `### Info Cuaca\nData cuaca lokasi belum tersinkron. Buka tab Pengaturan atau aktifkan izin lokasi GPS agar perkiraan stok berbasis cuaca diperbarui otomatis.`
        );
      }
    }

    // SECTION F: PERSONALIZED RECOMMENDATIONS
    if (wantsRecommendations) {
      const recs = storage.getPersonalizedRecommendations();
      if (recs.length > 0) {
        sections.push(
          `### Rekomendasi Barang & Peluang Margin\n` +
            recs
              .slice(0, 4)
              .map(
                (r, i) =>
                  `${i + 1}. **${r.productName}** (*${r.category}*, est. margin **${r.estimatedMargin}%**)\n   ${r.reason}`
              )
              .join('\n')
        );
      }
    }

    // SECTION G: SUPPLIERS & PENDING TASKS
    if (wantsSuppliersOrTasks) {
      const supText =
        suppliers.length > 0
          ? suppliers.map((s) => `- **${s.name}** (${s.phone || 'Tanpa telepon'})`).join('\n')
          : '- Belum ada pemasok aktif.';
      const taskText =
        pendingTasks.length > 0
          ? pendingTasks
              .slice(0, 6)
              .map((t) => `- **${t.productName}** × ${t.targetQuantity} (${t.supplierName || 'Umum'}) · Est. ${formatRp(t.estimatedCost)}`)
              .join('\n')
          : '- Tidak ada antrean belanja tertunda.';

      sections.push(`### Pemasok & Daftar Belanja\n**Pemasok Aktif:**\n${supText}\n\n**Antrean Belanja (${pendingTasks.length}):**\n${taskText}`);
    }

    // SECTION H: SPECIFIC PRODUCT LOOKUP
    if (wantsProductLookup && matchedProducts.length > 0 && !wantsLowStock && !wantsMargin) {
      const topMatches = matchedProducts.slice(0, 4);
      const cards = topMatches.map((p) => {
        const cat = categoryMap.get(p.categoryId) || 'Umum';
        const marginRp = p.sellingPrice - p.costPrice;
        const marginPct = p.sellingPrice > 0 ? ((marginRp / p.sellingPrice) * 100).toFixed(1) : '0.0';
        const statusLabel =
          p.currentStock <= 0
            ? 'HABIS'
            : p.currentStock <= p.minStockThreshold
            ? 'Menipis'
            : 'Aman';
        return (
          `- **${p.name}** (\`${p.sku}\` · ${cat})\n` +
          `  Stok: **${p.currentStock} ${p.unit}** (${statusLabel}, batas min ${p.minStockThreshold}) | Modal: ${formatRp(p.costPrice)} | Jual: **${formatRp(p.sellingPrice)}** (Margin ${marginPct}% / ${formatRp(marginRp)})`
        );
      });
      sections.push(`### Detail Produk Ditemukan\n${cards.join('\n')}`);
    }

    if (sections.length > 0) {
      if (facts.length > 0 && (wantsOverview || wantsMargin || wantsLowStock)) {
        const relevantFact = facts.find((f) =>
          cleanQuery
            .toLowerCase()
            .split(/\s+/)
            .some((w) => w.length > 3 && (f.key.toLowerCase().includes(w) || f.content.toLowerCase().includes(w)))
        );
        if (relevantFact) {
          sections.push(`> **Catatan Memori Tersimpan (\`${relevantFact.key}\`)**: ${relevantFact.content}`);
        }
      }

      return {
        answer: sections.join('\n\n'),
        retrievedDocs,
        proposedAction,
        isAutonomous: true,
        source: 'LOCAL_AUTONOMOUS_RAG',
      };
    }

    // 8. CLEAN FALLBACK FROM RETRIEVED DOCUMENTS + STORE SNAPSHOT
    if (retrievedDocs.length > 0) {
      const topDocs = retrievedDocs
        .slice(0, 4)
        .map((d) => `- **${d.title}**: ${d.content}`)
        .join('\n');
      return {
        answer:
          `Berikut data toko yang paling relevan dengan *"${cleanQuery}"*:\n\n${topDocs}\n\n` +
          `Jika ingin saya buatkan laporan, catat mutasi stok, atau cek margin, sebutkan langsung nama produk atau angkanya ya.`,
        retrievedDocs,
        isAutonomous: true,
        source: 'LOCAL_AUTONOMOUS_RAG',
      };
    }

    const totalValuation = activeProducts.reduce((acc, p) => acc + p.currentStock * p.costPrice, 0);
    const lowStockCount = activeProducts.filter((p) => p.currentStock <= p.minStockThreshold).length;
    return {
      answer:
        `Belum ditemukan catatan yang cocok persis untuk *"${cleanQuery}"* di database **${settings.storeName}**.\n\n` +
        `Saat ini toko memiliki **${activeProducts.length} produk aktif** dengan valuasi gudang **${formatRp(totalValuation)}**` +
        (lowStockCount > 0 ? ` serta **${lowStockCount} produk stok kritis**` : '') +
        `.\n\nCoba tanyakan lebih spesifik, misalnya *"cek stok kritis"*, *"laporan penjualan hari ini"*, atau sebutkan nama barang/SKU yang dicari.`,
      retrievedDocs: [],
      isAutonomous: true,
      source: 'LOCAL_AUTONOMOUS_RAG',
    };
  }

  /**
   * Audit Kesehatan Toko Otonom: Memindai stok kritis, margin tipis, & membuat tugas restock otomatis tanpa duplikasi
   */
  public runAutonomousStoreAudit(): {
    tasksCreated: number;
    criticalCount: number;
    thinMarginCount: number;
    summary: string;
  } {
    const products = storage.getProducts().filter((p) => p.status === 'active');
    const existingTasks = storage.getTasks().filter((t) => t.status !== 'COMPLETED');
    const suppliers = storage.getSuppliers();
    const defaultSupplier = suppliers[0]?.name || 'PT. Distribusi Sembako Makmur';

    const criticalProducts = products.filter((p) => p.currentStock <= p.minStockThreshold);
    const thinMarginProducts = products.filter((p) => {
      if (p.sellingPrice <= 0) return true;
      return ((p.sellingPrice - p.costPrice) / p.sellingPrice) * 100 < 12;
    });

    let tasksCreated = 0;
    criticalProducts.forEach((prod) => {
      const alreadyTracked = existingTasks.some(
        (t) =>
          (t.productId && t.productId === prod.id) ||
          t.productName.toLowerCase() === prod.name.toLowerCase()
      );
      if (!alreadyTracked) {
        const targetQty = Math.max(10, prod.minStockThreshold * 2 - prod.currentStock);
        storage.saveTask({
          productId: prod.id,
          productName: prod.name,
          targetQuantity: targetQty,
          supplierName: defaultSupplier,
          estimatedCost: prod.costPrice * targetQty,
          priority: prod.currentStock === 0 ? 'HIGH' : 'MEDIUM',
          status: 'PENDING',
          notes: `Dibuat otomatis oleh Audit Otonom AI (sisa stok ${prod.currentStock} ${prod.unit}, batas min ${prod.minStockThreshold})`,
        });
        tasksCreated += 1;
      }
    });

    const summaryLines = [
      `**Hasil Audit Otonom Toko (${new Date().toLocaleTimeString('id-ID')})**:`,
      `- Produk aktif diperiksa: **${products.length} item**`,
      `- Produk stok kritis / habis: **${criticalProducts.length} item** (${tasksCreated} pengingat belanja baru dibuat otomatis)`,
      `- Produk margin tipis (<12%): **${thinMarginProducts.length} item**${thinMarginProducts.length > 0 ? ` (${thinMarginProducts.map((p) => p.name).join(', ')})` : ''}`,
    ];

    if (tasksCreated > 0) {
      storage.addNotification({
        title: 'Audit Otonom AI Selesai',
        message: `${tasksCreated} pengingat belanja baru otomatis dibuat untuk barang stok kritis.`,
        type: 'RESTOCK_SUGGESTION',
        severity: 'warning',
        actionTab: 'purchasing',
        metricLabel: `${tasksCreated} Tugas Baru`,
        agentSuggestion: 'Buka menu Pembelian & Pemasok untuk menyetujui dan memesan stok ke distributor.',
        agentPrompt: `Audit Otonom baru saja membuat ${tasksCreated} pengingat belanja baru dari ${criticalProducts.length} barang stok kritis dan menemukan ${thinMarginProducts.length} barang bermargin tipis. Tolong rangkum langkah prioritas toko sekarang.`,
      });
    }

    return {
      tasksCreated,
      criticalCount: criticalProducts.length,
      thinMarginCount: thinMarginProducts.length,
      summary: summaryLines.join('\n'),
    };
  }
}

export const ragEngine = new StoreRAGEngine();
export const storeRAGEngine = ragEngine;
