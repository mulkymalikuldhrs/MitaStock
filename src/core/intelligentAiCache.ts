/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Product } from '../types';
import { storage } from './storage';
import { getLocalDateKey } from './dateUtils';

export type CacheableIntent =
  | 'product_info'
  | 'low_stock_summary'
  | 'thin_margin_summary'
  | 'sales_today_summary'
  | 'store_overview'
  | 'general_faq';

export interface CachedQueryEntry {
  cacheKey: string;
  intent: CacheableIntent;
  normalizedQuery: string;
  samplePrompt: string;
  reply: string;
  originalSource: string;
  productIds: string[];
  storeSignature: string;
  createdAt: string;
  lastHitAt: string;
  hitCount: number;
  ttlMs: number;
}

export interface HotProductRecord {
  productId: string;
  sku: string;
  name: string;
  unit: string;
  costPrice: number;
  sellingPrice: number;
  currentStock: number;
  minStockThreshold: number;
  marginPct: number;
  queryCount: number;
  lastRequestedAt: string;
}

export interface IntelligentCacheSnapshot {
  entriesCount: number;
  totalHits: number;
  totalMisses: number;
  hotProducts: HotProductRecord[];
  lastUpdatedAt: string;
}

export interface CacheLookupResult {
  hit: boolean;
  entry?: CachedQueryEntry;
  intent: CacheableIntent | 'non_cacheable';
  matchedProducts: Product[];
  hydratedReply?: string;
}

interface PersistedCacheStore {
  entries: Record<string, CachedQueryEntry>;
  hotProducts: Record<string, HotProductRecord>;
  totalHits: number;
  totalMisses: number;
  lastUpdatedAt: string;
}

const STORAGE_KEY_INTELLIGENT_CACHE = 'mitastock_ai_intelligent_cache_v1';
const MAX_CACHE_ENTRIES = 60;
const MAX_HOT_PRODUCTS = 25;
const DEFAULT_TTL_MS = 6 * 60 * 60 * 1000; // 6 jam (selama signature toko masih sama)

const STOP_WORDS = new Set([
  'tolong',
  'coba',
  'cek',
  'dong',
  'ya',
  'nih',
  'kah',
  'apakah',
  'berapa',
  'apa',
  'siapa',
  'mana',
  'bagaimana',
  'gimana',
  'kasih',
  'tahu',
  'tau',
  'lihat',
  'liat',
  'tampilkan',
  'sebutkan',
  'info',
  'informasi',
  'detail',
  'data',
  'tentang',
  'mengenai',
  'untuk',
  'dari',
  'yang',
  'di',
  'ke',
  'pada',
  'sekarang',
  'saat',
  'ini',
  'itu',
  'aja',
  'saja',
  'sih',
  'aku',
  'saya',
  'kita',
  'kami',
  'toko',
]);

function formatRp(val: number): string {
  return `Rp ${Math.round(val || 0).toLocaleString('id-ID')}`;
}

function readPersistedCache(): PersistedCacheStore {
  try {
    if (typeof localStorage === 'undefined') {
      return { entries: {}, hotProducts: {}, totalHits: 0, totalMisses: 0, lastUpdatedAt: '' };
    }
    const raw = localStorage.getItem(STORAGE_KEY_INTELLIGENT_CACHE);
    if (!raw) {
      return { entries: {}, hotProducts: {}, totalHits: 0, totalMisses: 0, lastUpdatedAt: '' };
    }
    const parsed = JSON.parse(raw);
    return {
      entries: parsed?.entries && typeof parsed.entries === 'object' ? parsed.entries : {},
      hotProducts:
        parsed?.hotProducts && typeof parsed.hotProducts === 'object' ? parsed.hotProducts : {},
      totalHits: Number(parsed?.totalHits) || 0,
      totalMisses: Number(parsed?.totalMisses) || 0,
      lastUpdatedAt: typeof parsed?.lastUpdatedAt === 'string' ? parsed.lastUpdatedAt : '',
    };
  } catch {
    return { entries: {}, hotProducts: {}, totalHits: 0, totalMisses: 0, lastUpdatedAt: '' };
  }
}

function writePersistedCache(data: PersistedCacheStore): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORAGE_KEY_INTELLIGENT_CACHE, JSON.stringify(data));
  } catch {
    // Abaikan jika kuota localStorage penuh
  }
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = temp;
    }
  }
  return dp[n];
}

class IntelligentAiCacheEngine {
  private listeners = new Set<() => void>();
  private store: PersistedCacheStore;

  constructor() {
    this.store = readPersistedCache();
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    this.listeners.forEach((cb) => {
      try {
        cb();
      } catch {
        // ignore
      }
    });
  }

  private syncFromStorage(): void {
    this.store = readPersistedCache();
  }

  public normalizeQueryText(raw: string): string {
    const tokens = String(raw || '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s.-]/gu, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 0 && !STOP_WORDS.has(w));
    return tokens.join(' ').trim();
  }

  /**
   * Menghitung tanda tangan (signature) data toko yang ringan namun sensitif
   * terhadap perubahan stok, harga, produk baru, maupun transaksi penjualan hari ini.
   */
  public computeStoreSignature(): string {
    const settings = storage.getSettings();
    const products = storage.getProducts().filter((p) => p.status !== 'archived');
    const sales = storage.getSales();
    const todayKey = getLocalDateKey(new Date(), settings.timezone);
    const todaySales = sales.filter(
      (s) => s.status === 'COMPLETED' && getLocalDateKey(s.timestamp, settings.timezone) === todayKey
    );
    const todayRevenue = todaySales.reduce((acc, s) => acc + (Number(s.totalAmount) || 0), 0);

    let prodDigest = 0;
    for (const p of products) {
      prodDigest =
        (prodDigest * 31 +
          Math.round(p.currentStock * 100) +
          Math.round(p.sellingPrice) +
          Math.round(p.costPrice) +
          p.minStockThreshold) %
        1000000007;
    }

    return `${products.length}:${prodDigest}:${todayKey}:${todaySales.length}:${Math.round(todayRevenue)}`;
  }

  /**
   * Menemukan produk yang disebut dalam pertanyaan (mendukung nama, SKU, barcode, & typo ringan).
   */
  public matchProductsInQuery(prompt: string): Product[] {
    const active = storage.getProducts().filter((p) => p.status === 'active');
    const lower = prompt.toLowerCase();
    const tokens = lower
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));

    const scored: { product: Product; score: number }[] = [];

    for (const p of active) {
      const pName = p.name.toLowerCase();
      const pSku = (p.sku || '').toLowerCase();
      const pBarcode = (p.barcode || '').toLowerCase();
      let score = 0;

      if (pBarcode && lower.includes(pBarcode)) score += 100;
      if (pSku && lower.includes(pSku)) score += 90;
      if (lower.includes(pName)) score += 85;

      const nameWords = pName.split(/\s+/).filter((w) => w.length >= 3);
      for (const tok of tokens) {
        for (const nw of nameWords) {
          if (nw === tok) {
            score += 22;
          } else if (nw.includes(tok) || tok.includes(nw)) {
            score += 12;
          } else if (tok.length >= 4 && nw.length >= 4 && levenshtein(tok, nw) <= 1) {
            score += 10;
          }
        }
      }

      if (score >= 20) {
        scored.push({ product: p, score });
      }
    }

    return scored
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map((s) => s.product);
  }

  /**
   * Memisahkan pertanyaan baca/analisis (aman di-cache) vs perintah mutasi/aksi/riset live.
   */
  public classifyIntent(
    prompt: string,
    options?: { hasScreenFrame?: boolean }
  ): { intent: CacheableIntent | 'non_cacheable'; matchedProducts: Product[] } {
    if (options?.hasScreenFrame) {
      return { intent: 'non_cacheable', matchedProducts: [] };
    }

    const trimmed = prompt.trim();
    const lower = trimmed.toLowerCase();

    // Jangan pernah layani cache untuk mutasi stok/transaksi, skrip, skill, MCP, ekspor, atau permintaan refresh eksplisit
    if (
      /https?:\/\//i.test(trimmed) ||
      /\b(tambah|buat|buatkan|ubah|ganti|update|hapus|catat|jual|beli|opname|eksekusi|jalankan|tulis|kirim|sync|sinkron|export|ekspor|unduh|download|ingat|pelajari|riset|search|terbaru|refresh|perbarui)\b/i.test(
        lower
      )
    ) {
      return { intent: 'non_cacheable', matchedProducts: [] };
    }

    const matchedProducts = this.matchProductsInQuery(trimmed);

    if (/\b(stok\s*(kritis|habis|menipis|kurang|rendah)|perlu\s*(beli|restock|belanja))\b/i.test(lower)) {
      return { intent: 'low_stock_summary', matchedProducts };
    }
    if (/\b(margin\s*(tipis|kecil|rendah)|untung\s*(tipis|kecil|sedikit))\b/i.test(lower)) {
      return { intent: 'thin_margin_summary', matchedProducts };
    }
    if (/\b(omzet|penjualan|pemasukan|transaksi|laku)\b/i.test(lower) && matchedProducts.length === 0) {
      return { intent: 'sales_today_summary', matchedProducts };
    }
    if (matchedProducts.length > 0 && /\b(harga|modal|hpp|jual|stok|sisa|margin|untung|unit|satuan|sku|barcode)\b/i.test(lower)) {
      return { intent: 'product_info', matchedProducts };
    }
    if (matchedProducts.length > 0) {
      return { intent: 'product_info', matchedProducts };
    }
    if (/\b(ringkas|ringkasan|kondisi\s+toko|audit\s+toko|valuasi|laporan\s+singkat|apa\s+kabar\s+toko)\b/i.test(lower)) {
      return { intent: 'store_overview', matchedProducts: [] };
    }

    // Pertanyaan teks umum singkat yang berulang
    const normalized = this.normalizeQueryText(trimmed);
    if (normalized.length >= 4 && trimmed.length <= 220) {
      return { intent: 'general_faq', matchedProducts: [] };
    }

    return { intent: 'non_cacheable', matchedProducts: [] };
  }

  private buildCacheKey(intent: CacheableIntent, normalizedQuery: string, matchedProducts: Product[]): string {
    if (intent === 'product_info' && matchedProducts.length > 0) {
      const ids = matchedProducts
        .slice(0, 3)
        .map((p) => p.id)
        .sort()
        .join(',');
      // Kelompokkan sub-aspek agar tanya harga dan tanya stok tetap tepat atau terpadu
      return `product_info:${ids}`;
    }
    if (
      intent === 'low_stock_summary' ||
      intent === 'thin_margin_summary' ||
      intent === 'sales_today_summary' ||
      intent === 'store_overview'
    ) {
      return `intent:${intent}`;
    }
    return `faq:${normalizedQuery.slice(0, 120)}`;
  }

  /**
   * Membangun ringkasan fakta produk langsung dari snapshot lokal terbaru untuk produk yang sering ditanyakan.
   */
  private buildFreshProductFactBlock(products: Product[]): string {
    if (products.length === 0) return '';
    return products
      .map((p) => {
        const marginRp = p.sellingPrice - p.costPrice;
        const marginPct = p.sellingPrice > 0 ? ((marginRp / p.sellingPrice) * 100).toFixed(1) : '0.0';
        const stockStatus =
          p.currentStock <= 0
            ? 'HABIS'
            : p.currentStock <= p.minStockThreshold
            ? `KRITIS (batas min ${p.minStockThreshold})`
            : 'Aman';
        return (
          `- **${p.name}** (\`${p.sku}\`): Sisa stok **${p.currentStock} ${p.unit}** (${stockStatus}) · ` +
          `Modal/HPP ${formatRp(p.costPrice)} · Harga Jual **${formatRp(p.sellingPrice)}** · ` +
          `Margin ${formatRp(marginRp)} (**${marginPct}%**)`
        );
      })
      .join('\n');
  }

  /**
   * Mencatat produk yang sering diminta ke indeks lokal agar cepat diakses oleh Local LLM maupun Cache Cerdas.
   */
  public recordHotProducts(products: Product[]): void {
    if (!products || products.length === 0) return;
    this.syncFromStorage();
    const now = new Date().toISOString();

    for (const p of products) {
      const marginPct =
        p.sellingPrice > 0
          ? Number((((p.sellingPrice - p.costPrice) / p.sellingPrice) * 100).toFixed(1))
          : 0;
      const existing = this.store.hotProducts[p.id];
      this.store.hotProducts[p.id] = {
        productId: p.id,
        sku: p.sku,
        name: p.name,
        unit: p.unit,
        costPrice: p.costPrice,
        sellingPrice: p.sellingPrice,
        currentStock: p.currentStock,
        minStockThreshold: p.minStockThreshold,
        marginPct,
        queryCount: (existing?.queryCount || 0) + 1,
        lastRequestedAt: now,
      };
    }

    // Batasi ukuran indeks hot products (LRU + frekuensi)
    const sorted = Object.values(this.store.hotProducts).sort(
      (a, b) => b.queryCount - a.queryCount || b.lastRequestedAt.localeCompare(a.lastRequestedAt)
    );
    if (sorted.length > MAX_HOT_PRODUCTS) {
      const trimmedMap: Record<string, HotProductRecord> = {};
      sorted.slice(0, MAX_HOT_PRODUCTS).forEach((item) => {
        trimmedMap[item.productId] = item;
      });
      this.store.hotProducts = trimmedMap;
    }

    this.store.lastUpdatedAt = now;
    writePersistedCache(this.store);
  }

  /**
   * Mencari jawaban dari cache cerdas lokal.
   * Mengembalikan hit seketika (<5ms) bila data toko masih konsisten, atau menyegarkan snapshot produk panas
   * saat koneksi offline/terputus-putus.
   */
  public lookupFastAnswer(
    prompt: string,
    options?: { hasScreenFrame?: boolean; isOnline?: boolean }
  ): CacheLookupResult {
    this.syncFromStorage();
    const { intent, matchedProducts } = this.classifyIntent(prompt, options);

    if (matchedProducts.length > 0) {
      this.recordHotProducts(matchedProducts);
    }

    if (intent === 'non_cacheable') {
      return { hit: false, intent, matchedProducts };
    }

    const normalizedQuery = this.normalizeQueryText(prompt);
    const cacheKey = this.buildCacheKey(intent, normalizedQuery, matchedProducts);
    const entry = this.store.entries[cacheKey];
    const currentSignature = this.computeStoreSignature();

    if (!entry) {
      this.store.totalMisses += 1;
      writePersistedCache(this.store);
      return { hit: false, intent, matchedProducts };
    }

    const ageMs = Date.now() - new Date(entry.createdAt).getTime();
    const isFreshByTtl = Number.isFinite(ageMs) && ageMs <= (entry.ttlMs || DEFAULT_TTL_MS);
    const isSignatureExact = entry.storeSignature === currentSignature;

    // 1. Exact Store Signature + Fresh TTL -> Direct Instant Cache Hit!
    if (isFreshByTtl && isSignatureExact) {
      entry.hitCount += 1;
      entry.lastHitAt = new Date().toISOString();
      this.store.totalHits += 1;
      this.store.lastUpdatedAt = entry.lastHitAt;
      writePersistedCache(this.store);
      this.notify();
      return {
        hit: true,
        entry,
        intent,
        matchedProducts,
        hydratedReply: entry.reply,
      };
    }

    // 2. Jika signature berubah (misal stok habis terjual) pada query produk spesifik,
    // segarkan langsung dengan data produk live lokal ketika offline / produk sering diminta!
    if (intent === 'product_info' && matchedProducts.length > 0 && isFreshByTtl) {
      const freshFacts = this.buildFreshProductFactBlock(matchedProducts);
      const refreshedReply =
        `**Info Produk Terkini (Cache Lokal Diperbarui):**\n\n${freshFacts}`;
      entry.reply = refreshedReply;
      entry.storeSignature = currentSignature;
      entry.hitCount += 1;
      entry.lastHitAt = new Date().toISOString();
      this.store.totalHits += 1;
      this.store.lastUpdatedAt = entry.lastHitAt;
      writePersistedCache(this.store);
      this.notify();
      return {
        hit: true,
        entry,
        intent,
        matchedProducts,
        hydratedReply: refreshedReply,
      };
    }

    this.store.totalMisses += 1;
    writePersistedCache(this.store);
    return { hit: false, intent, matchedProducts };
  }

  /**
   * Menyimpan hasil jawaban AI (Cloud Gemini maupun Model Lokal) untuk pertanyaan yang sering ditanyakan.
   */
  public storeQueryResponse(
    prompt: string,
    reply: string,
    source: string,
    options?: { hasScreenFrame?: boolean }
  ): void {
    const cleanReply = String(reply || '').trim();
    if (!cleanReply || source === 'error' || source.startsWith('intelligent-cache:')) {
      return;
    }

    this.syncFromStorage();
    const { intent, matchedProducts } = this.classifyIntent(prompt, options);
    if (intent === 'non_cacheable') {
      return;
    }

    if (matchedProducts.length > 0) {
      this.recordHotProducts(matchedProducts);
    }

    const normalizedQuery = this.normalizeQueryText(prompt);
    const cacheKey = this.buildCacheKey(intent, normalizedQuery, matchedProducts);
    const now = new Date().toISOString();
    const existing = this.store.entries[cacheKey];

    this.store.entries[cacheKey] = {
      cacheKey,
      intent,
      normalizedQuery,
      samplePrompt: prompt.trim().slice(0, 160),
      reply: cleanReply,
      originalSource: source,
      productIds: matchedProducts.map((p) => p.id),
      storeSignature: this.computeStoreSignature(),
      createdAt: now,
      lastHitAt: now,
      hitCount: existing ? existing.hitCount : 1,
      ttlMs: DEFAULT_TTL_MS,
    };

    // Evict older / lowest-frequency entries if exceeding MAX_CACHE_ENTRIES
    const entriesList = Object.values(this.store.entries);
    if (entriesList.length > MAX_CACHE_ENTRIES) {
      const kept = entriesList
        .sort((a, b) => b.hitCount - a.hitCount || b.lastHitAt.localeCompare(a.lastHitAt))
        .slice(0, MAX_CACHE_ENTRIES);
      const nextEntries: Record<string, CachedQueryEntry> = {};
      kept.forEach((e) => {
        nextEntries[e.cacheKey] = e;
      });
      this.store.entries = nextEntries;
    }

    this.store.lastUpdatedAt = now;
    writePersistedCache(this.store);
    this.notify();
  }

  /**
   * Mengembalikan ringkasan produk-produk yang paling sering ditanyakan (diperkaya saldo stok terbaru)
   * untuk mempercepat grounding context pada Local WebGPU LLM.
   */
  public getHotProductsGroundingSummary(prompt = '', limit = 8): string {
    this.syncFromStorage();
    const liveProducts = storage.getProducts().filter((p) => p.status === 'active');
    const liveMap = new Map(liveProducts.map((p) => [p.id, p]));
    const matched = prompt ? this.matchProductsInQuery(prompt) : [];

    const orderedIds = new Set<string>();
    matched.forEach((p) => orderedIds.add(p.id));

    Object.values(this.store.hotProducts)
      .sort((a, b) => b.queryCount - a.queryCount)
      .forEach((hp) => orderedIds.add(hp.productId));

    const lines: string[] = [];
    for (const pid of orderedIds) {
      if (lines.length >= limit) break;
      const p = liveMap.get(pid);
      if (!p) continue;
      const marginPct =
        p.sellingPrice > 0 ? (((p.sellingPrice - p.costPrice) / p.sellingPrice) * 100).toFixed(1) : '0.0';
      const hotCount = this.store.hotProducts[pid]?.queryCount || 0;
      lines.push(
        `${p.name} [${p.sku}]: stok=${p.currentStock} ${p.unit} (min=${p.minStockThreshold}), HPP=${formatRp(p.costPrice)}, Jual=${formatRp(p.sellingPrice)}, Margin=${marginPct}%${hotCount > 0 ? `, populer=${hotCount}x` : ''}`
      );
    }

    return lines.join('\n');
  }

  public getSnapshot(): IntelligentCacheSnapshot {
    this.syncFromStorage();
    const liveProducts = new Map(
      storage
        .getProducts()
        .filter((p) => p.status === 'active')
        .map((p) => [p.id, p])
    );

    const hotProducts = Object.values(this.store.hotProducts)
      .map((hp) => {
        const live = liveProducts.get(hp.productId);
        if (!live) return hp;
        const marginPct =
          live.sellingPrice > 0
            ? Number((((live.sellingPrice - live.costPrice) / live.sellingPrice) * 100).toFixed(1))
            : 0;
        return {
          ...hp,
          name: live.name,
          currentStock: live.currentStock,
          sellingPrice: live.sellingPrice,
          costPrice: live.costPrice,
          marginPct,
        };
      })
      .sort((a, b) => b.queryCount - a.queryCount)
      .slice(0, 10);

    return {
      entriesCount: Object.keys(this.store.entries).length,
      totalHits: this.store.totalHits,
      totalMisses: this.store.totalMisses,
      hotProducts,
      lastUpdatedAt: this.store.lastUpdatedAt,
    };
  }

  public clearAll(): void {
    this.store = {
      entries: {},
      hotProducts: {},
      totalHits: 0,
      totalMisses: 0,
      lastUpdatedAt: new Date().toISOString(),
    };
    writePersistedCache(this.store);
    this.notify();
  }
}

export const intelligentAiCache = new IntelligentAiCacheEngine();
