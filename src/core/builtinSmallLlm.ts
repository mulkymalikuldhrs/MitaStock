/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AgentMemory,
  BuiltinSmallModelId,
  NotificationUrgency,
  Product,
  StoreNotification,
} from '../types';
import { storage } from './storage';
import { getLocalDateKey, getLocalYearMonthKey } from './dateUtils';
import { AutonomousActionProposal, storeRAGEngine } from './ragEngine';
import { buildCashflowSankeyData, buildStoreBalanceSheet } from './financeAnalytics';

export interface BuiltinModelProfile {
  id: BuiltinSmallModelId;
  name: string;
  badge: string;
  footprint: string;
  latencyLabel: string;
  description: string;
  maxFocusSkus: number;
  includeForecastHints: boolean;
}

export const BUILTIN_SLM_MODELS: BuiltinModelProfile[] = [
  {
    id: 'cactus-needle-nano-v1',
    name: 'Cactus-Needle Nano (Built-in)',
    badge: 'Default · Ultra Ringan',
    footprint: '0 MB Download · RAM < 8 MB',
    latencyLabel: '< 10 ms offline',
    description:
      'Model kecil bawaan (Cactus-Needle style) untuk kasir, cek stok, margin, mutasi, aksi toko & memori tanpa kuota cloud.',
    maxFocusSkus: 6,
    includeForecastHints: true,
  },
  {
    id: 'cactus-store-qwen-micro',
    name: 'Cactus-Store Micro Analyst',
    badge: 'Analis Bisnis · Offline',
    footprint: '0 MB Download · RAM < 12 MB',
    latencyLabel: '< 18 ms offline',
    description:
      'Profil model kecil fokus audit laba-rugi, prioritas modal restock, penyesuaian harga otomatis & ringkasan eksekutif.',
    maxFocusSkus: 10,
    includeForecastHints: true,
  },
  {
    id: 'smol-kasir-offline',
    name: 'SmolKasir Offline Fast',
    badge: 'Fokus POS & Gudang',
    footprint: '0 MB Download · RAM < 6 MB',
    latencyLabel: '< 8 ms offline',
    description:
      'Dirancang khusus perangkat mobile/Android hemat baterai untuk input transaksi cepat, opname, dan stok keluar-masuk.',
    maxFocusSkus: 5,
    includeForecastHints: false,
  },
];

export interface LocalServerPreset {
  id: string;
  label: string;
  provider: 'ollama' | 'custom';
  baseUrl: string;
  model: string;
  note: string;
}

export const LOCAL_SMALL_LLM_PRESETS: LocalServerPreset[] = [
  {
    id: 'cactus-qwen-05b',
    label: 'Cactus / llama.cpp (Qwen2.5 0.5B)',
    provider: 'custom',
    baseUrl: 'http://127.0.0.1:8080/v1',
    model: 'qwen2.5-0.5b-instruct',
    note: 'Server edge lokal Cactus / llama.cpp OpenAI-compatible',
  },
  {
    id: 'ollama-qwen-05b',
    label: 'Ollama Qwen2.5 0.5B',
    provider: 'ollama',
    baseUrl: 'http://localhost:11434/v1',
    model: 'qwen2.5:0.5b',
    note: 'Super ringan (~400 MB) jalan lancar di laptop standar',
  },
  {
    id: 'ollama-smollm2',
    label: 'Ollama SmolLM2 360M',
    provider: 'ollama',
    baseUrl: 'http://localhost:11434/v1',
    model: 'smollm2:360m',
    note: 'Model kecil super cepat (~270 MB) untuk tugas toko rutin',
  },
  {
    id: 'ollama-llama32-1b',
    label: 'Ollama Llama 3.2 1B',
    provider: 'ollama',
    baseUrl: 'http://localhost:11434/v1',
    model: 'llama3.2:1b',
    note: 'Ringan & responsif (~1.3 GB) untuk ringkasan natural',
  },
];

export interface SmallLlmTurnResult {
  reply: string;
  modelId: BuiltinSmallModelId;
  confidence: number; // 0..1
  toolsUsed: string[];
  proposedAction?: AutonomousActionProposal;
  subAgents: {
    role: string;
    specialty: string;
    task: string;
    status: 'completed';
    finding: string;
  }[];
}

function formatRp(n: number): string {
  return `Rp ${Math.round(Number(n) || 0).toLocaleString('id-ID')}`;
}

/**
 * Normalisasi kata gaul/bahasa sehari-hari pemilik warung & toko ke bentuk standar NLU
 */
function normalizeStoreColloquial(text: string): string {
  return text
    .replace(/\b(omset|omzetnya|duwit|duit\s+masuk)\b/gi, 'omzet')
    .replace(/\b(cuan|bati|keuntungan|labanya)\b/gi, 'margin')
    .replace(/\b(abis|kosong|sekarat|tinggal\s+dikit|hampir\s+habis)\b/gi, 'kritis')
    .replace(/\b(bon|nota|kuitansi|kwitansi)\b/gi, 'struk')
    .replace(/\b(laku|paling\s+laku|best\s+seller)\b/gi, 'terlaris')
    .replace(/\b(belanja\s+lagi|kulakan|kulak)\b/gi, 'restock')
    .trim();
}

/**
 * Mengurai nominal Rupiah Indonesia termasuk akhiran 'rb', 'ribu', 'k', 'jt', 'juta'
 */
export function parseIndonesianMoney(raw: string): number | null {
  const cleaned = raw.trim().toLowerCase();
  const match = cleaned.match(/(\d+(?:[.,]\d+)?)\s*(jt|juta|rb|ribu|k)?\b/i);
  if (!match) return null;
  const numStr = match[1];
  const unit = (match[2] || '').toLowerCase();

  if (unit === 'jt' || unit === 'juta') {
    const val = parseFloat(numStr.replace(',', '.'));
    return Number.isFinite(val) ? Math.round(val * 1_000_000) : null;
  }
  if (unit === 'rb' || unit === 'ribu' || unit === 'k') {
    const val = parseFloat(numStr.replace(',', '.'));
    return Number.isFinite(val) ? Math.round(val * 1_000) : null;
  }

  // Plain integer with thousand separators (e.g. 35.000 or 142,000)
  const digitsOnly = numStr.replace(/[.,](?=\d{3}(?:\D|$))/g, '');
  const val = parseInt(digitsOnly, 10);
  return Number.isFinite(val) ? val : null;
}

function charTrigrams(str: string): Set<string> {
  const s = `  ${str.toLowerCase().replace(/[^a-z0-9]/g, ' ')}  `;
  const out = new Set<string>();
  for (let i = 0; i <= s.length - 3; i++) {
    out.add(s.slice(i, i + 3));
  }
  return out;
}

function trigramSimilarity(a: string, b: string): number {
  const ta = charTrigrams(a);
  const tb = charTrigrams(b);
  if (ta.size === 0 || tb.size === 0) return 0;
  let inter = 0;
  ta.forEach((g) => {
    if (tb.has(g)) inter++;
  });
  return (2 * inter) / (ta.size + tb.size);
}

/**
 * Pencocokan produk toleran typo (misal "bimoly", "rojolole", "indomi")
 */
export function fuzzyMatchProducts(query: string, products: Product[]): Product[] {
  const qLower = query.toLowerCase().trim();
  const stopWords = new Set([
    'stok', 'harga', 'beli', 'jual', 'modal', 'barang', 'produk', 'berapa', 'tolong',
    'cek', 'lihat', 'yang', 'untuk', 'dari', 'dengan', 'hari', 'ini', 'saya', 'toko',
    'semua', 'kasir', 'rusak', 'keluar', 'masuk', 'ubah', 'ganti', 'jadi', 'update',
    'opname', 'fisik', 'tambah', 'kurangi', 'catat', 'baru', 'nya',
  ]);
  const qWords = qLower
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !stopWords.has(w));

  const scored = products
    .map((p) => {
      const nameLower = p.name.toLowerCase();
      const skuLower = p.sku.toLowerCase();
      let score = 0;

      if (qLower.includes(nameLower)) score += 30;
      if (skuLower.length >= 2 && qLower.includes(skuLower)) score += 25;
      if (p.barcode && qLower.includes(p.barcode.toLowerCase())) score += 28;

      const pWords = nameLower
        .replace(/[^\w\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !stopWords.has(w));

      for (const pw of pWords) {
        if (qLower.includes(pw)) {
          score += 7;
        } else {
          for (const qw of qWords) {
            const sim = trigramSimilarity(qw, pw);
            if (sim >= 0.55) {
              score += Math.round(sim * 6);
            }
          }
        }
      }

      return { product: p, score };
    })
    .filter((item) => item.score >= 5)
    .sort((a, b) => b.score - a.score);

  return scored.map((s) => s.product);
}

/**
 * Resolusi koreferensi multi-turn: jika pertanyaan memakai kata ganti ("harganya", "stoknya", "itu")
 * cari produk yang dibahas di riwayat percakapan terakhir.
 */
function resolveProductFromHistory(
  query: string,
  history: AgentMemory[],
  activeProducts: Product[]
): Product | undefined {
  const direct = fuzzyMatchProducts(query, activeProducts);
  if (direct.length > 0) return direct[0];

  const hasPronounOrImplicitRef =
    /\b(nya|itu|tersebut|barusan|tadi|barangnya|produknya|harganya|stoknya)\b/i.test(query) ||
    /^(naikkan|turunkan|ubah|ganti|tambah|kurangi|opname|restock|jual)\b/i.test(query.trim());

  if (!hasPronounOrImplicitRef || history.length === 0) return undefined;

  const recentTurns = [...history].slice(-6).reverse();
  for (const turn of recentTurns) {
    const matched = fuzzyMatchProducts(turn.content, activeProducts);
    if (matched.length > 0) return matched[0];
  }
  return undefined;
}

/**
 * Safe recursive-descent arithmetic evaluator (no eval/Function)
 */
function safeEvalMathExpression(expr: string): number | null {
  const clean = expr.replace(/[^0-9+\-*/().\s]/g, '').trim();
  if (!clean || !/\d/.test(clean)) return null;

  let pos = 0;
  const skipWs = () => {
    while (pos < clean.length && /\s/.test(clean[pos])) pos++;
  };

  const parseExpr = (): number => {
    let val = parseTerm();
    while (true) {
      skipWs();
      if (clean[pos] === '+') {
        pos++;
        val += parseTerm();
      } else if (clean[pos] === '-') {
        pos++;
        val -= parseTerm();
      } else {
        break;
      }
    }
    return val;
  };

  const parseTerm = (): number => {
    let val = parseFactor();
    while (true) {
      skipWs();
      if (clean[pos] === '*') {
        pos++;
        val *= parseFactor();
      } else if (clean[pos] === '/') {
        pos++;
        const d = parseFactor();
        if (d === 0) throw new Error('div0');
        val /= d;
      } else {
        break;
      }
    }
    return val;
  };

  const parseFactor = (): number => {
    skipWs();
    if (clean[pos] === '(') {
      pos++;
      const v = parseExpr();
      skipWs();
      if (clean[pos] === ')') pos++;
      return v;
    }
    if (clean[pos] === '-') {
      pos++;
      return -parseFactor();
    }
    const start = pos;
    while (pos < clean.length && /[0-9.]/.test(clean[pos])) pos++;
    if (start === pos) throw new Error('nan');
    const num = parseFloat(clean.slice(start, pos));
    if (!Number.isFinite(num)) throw new Error('nan');
    return num;
  };

  try {
    const result = parseExpr();
    skipWs();
    if (pos !== clean.length || !Number.isFinite(result)) return null;
    return result;
  } catch {
    return null;
  }
}

class BuiltinSmallLlmEngine {
  public getActiveProfile(modelId?: string): BuiltinModelProfile {
    return (
      BUILTIN_SLM_MODELS.find((m) => m.id === modelId) || BUILTIN_SLM_MODELS[0]
    );
  }

  /**
   * Evaluasi rute mode Hybrid (Hemat Billing):
   * Menentukan apakah prompt cukup ditangani 100% oleh Built-in Small LLM (Rp 0)
   * atau perlu eskalasi ke Cloud Gemini.
   */
  public evaluateHybridRoute(
    userPrompt: string,
    options?: { screenFrameBase64?: string; isOnline?: boolean }
  ): { useLocal: boolean; reason: string } {
    if (options?.screenFrameBase64) {
      return { useLocal: false, reason: 'Memerlukan analisis visual tangkapan layar' };
    }
    if (options?.isOnline === false) {
      return { useLocal: true, reason: 'Perangkat offline — memakai Built-in Small LLM' };
    }
    const q = userPrompt.trim();
    if (
      /https?:\/\/[^\s]+/i.test(q) ||
      /\b(riset(\s+web|\s+pasar)?|cari\s+di\s+(internet|web|google)|berita\s+terbaru|tren\s+pasar\s+online)\b/i.test(
        q
      )
    ) {
      return { useLocal: false, reason: 'Permintaan membutuhkan penelusuran web langsung' };
    }

    // Check if query belongs to store/POS/inventory/finance/math/memory/skills/theme/report domain
    const normalized = normalizeStoreColloquial(q);
    const activeProducts = storage.getProducts().filter((p) => p.status === 'active');
    const matchedProds = fuzzyMatchProducts(q, activeProducts);
    const isStoreDomain =
      matchedProds.length > 0 ||
      /\b(stok|gudang|kasir|penjualan|omzet|margin|laba|rugi|hpp|harga|modal|faktur|pembelian|supplier|pemasok|restock|belanja|opname|biaya|pengeluaran|laporan|dokumen|ekspor|export|audit|cuaca|toko|produk|barang|sku|barcode|tema|tampilan|wallpaper|ingat|aturan|skill|mcp|cron|skrip|kode|halo|hai|pagi|siang|sore|malam|hitung|diskon|persen)\b/i.test(
        normalized
      ) ||
      /\d+\s*[+\-*/]\s*\d+/.test(q);

    if (isStoreDomain) {
      return {
        useLocal: true,
        reason: 'Ditangani Built-in Small LLM (Hemat Billing Rp 0)',
      };
    }

    if (q.length <= 45) {
      return {
        useLocal: true,
        reason: 'Pertanyaan singkat ditangani Built-in Small LLM',
      };
    }

    return {
      useLocal: false,
      reason: 'Pertanyaan umum terbuka diteruskan ke Cloud Gemini',
    };
  }

  /**
   * Menjawab kalkulasi bisnis / aritmatika / penetapan harga secara offline
   */
  private trySolveBusinessMath(query: string): string | null {
    // 1. Target margin pricing: "modal 28000 mau untung 20% jual berapa"
    const targetMarginMatch = query.match(
      /modal\s*(?:rp\.?\s*)?([\d.,]+\s*(?:jt|juta|rb|ribu|k)?)\b.*\b(?:untung|margin|laba)\s*(\d+(?:[.,]\d+)?)\s*%/i
    );
    if (targetMarginMatch) {
      const cost = parseIndonesianMoney(targetMarginMatch[1]);
      const pct = parseFloat(targetMarginMatch[2].replace(',', '.'));
      if (cost && cost > 0 && pct > 0 && pct < 95) {
        const sellGrossMargin = Math.ceil((cost / (1 - pct / 100)) / 100) * 100;
        const sellMarkup = Math.ceil((cost * (1 + pct / 100)) / 100) * 100;
        return (
          `### Perhitungan Harga Jual (Target ${pct}%)\n` +
          `- **Modal (HPP)**: **${formatRp(cost)}**\n` +
          `- **Jika Margin dari Harga Jual (${pct}%)**: Jual **${formatRp(sellGrossMargin)}** (Laba bersih **${formatRp(sellGrossMargin - cost)}**/unit)\n` +
          `- **Jika Markup dari Modal (${pct}%)**: Jual **${formatRp(sellMarkup)}** (Laba bersih **${formatRp(sellMarkup - cost)}**/unit)`
        );
      }
    }

    // 2. Margin comparison: "modal 32rb jual 38.5rb marginnya berapa"
    const compareMatch = query.match(
      /modal\s*(?:rp\.?\s*)?([\d.,]+\s*(?:jt|juta|rb|ribu|k)?)\b.*\bjual\s*(?:rp\.?\s*)?([\d.,]+\s*(?:jt|juta|rb|ribu|k)?)/i
    );
    if (compareMatch) {
      const cost = parseIndonesianMoney(compareMatch[1]);
      const sell = parseIndonesianMoney(compareMatch[2]);
      if (cost !== null && sell !== null && sell > 0) {
        const profit = sell - cost;
        const marginPct = ((profit / sell) * 100).toFixed(1);
        const markupPct = cost > 0 ? ((profit / cost) * 100).toFixed(1) : '0.0';
        return (
          `### Analisis Margin & Profit Unit\n` +
          `- **Modal (HPP)**: ${formatRp(cost)}\n` +
          `- **Harga Jual**: ${formatRp(sell)}\n` +
          `- **Laba Kotor / Unit**: **${formatRp(profit)}** (Margin **${marginPct}%** · Markup **${markupPct}%**)`
        );
      }
    }

    // 3. Discount calculation: "diskon 15% dari 142000"
    const discMatch = query.match(
      /diskon\s*(\d+(?:[.,]\d+)?)\s*%\s*(?:dari)?\s*(?:rp\.?\s*)?([\d.,]+\s*(?:jt|juta|rb|ribu|k)?)/i
    );
    if (discMatch) {
      const pct = parseFloat(discMatch[1].replace(',', '.'));
      const base = parseIndonesianMoney(discMatch[2]);
      if (base && base > 0) {
        const cut = Math.round((base * pct) / 100);
        const net = base - cut;
        return (
          `### Hitung Diskon ${pct}%\n` +
          `- **Harga Awal**: ${formatRp(base)}\n` +
          `- **Potongan (${pct}%)**: **-${formatRp(cut)}**\n` +
          `- **Harga Akhir**: **${formatRp(net)}**`
        );
      }
    }

    // 4. Direct arithmetic expression: "hitung 125000 * 4 + 32000"
    const mathCandidate = query.match(/([\d().+\-*/\s]{3,})$/)?.[1] || query;
    if (/\d+\s*[+\-*/]\s*\d+/.test(mathCandidate) && !/https?:|INV-/i.test(query)) {
      const val = safeEvalMathExpression(mathCandidate);
      if (val !== null) {
        return `Hasil perhitungan \`${mathCandidate.trim()}\` = **${Number.isInteger(val) ? val.toLocaleString('id-ID') : val.toFixed(2)}** (${formatRp(val)}).`;
      }
    }

    return null;
  }

  /**
   * Menangkap perintah CRUD tambahan (Tambah Produk Baru, Stock Opname, Biaya Operasional, Tema)
   * secara 100% offline tanpa memerlukan Cloud Gemini.
   */
  private tryBuildExtraStoreAction(
    query: string,
    history: AgentMemory[],
    activeProducts: Product[]
  ): SmallLlmTurnResult | null {
    const profile = this.getActiveProfile(storage.getSettings().aiConfig?.builtinModel);
    const trimmed = query.trim();

    // A. Tambah Produk Baru: "tambah produk baru Teh Pucuk 350ml modal 2500 jual 4000 stok 24 pcs"
    const addProdMatch = trimmed.match(
      /^(?:tolong\s+)?(?:tambah|buat|daftarkan|input)\s+produk\s+(?:baru\s+)?(.+)$/i
    );
    if (addProdMatch && !/\b(stok\s+masuk|stok\s+keluar)\b/i.test(trimmed)) {
      const body = addProdMatch[1].trim();
      const costMatch = body.match(/(?:modal|hpp|beli)\s*(?:rp\.?\s*)?([\d.,]+\s*(?:jt|juta|rb|ribu|k)?)/i);
      const sellMatch = body.match(/(?:jual|harga\s+jual)\s*(?:rp\.?\s*)?([\d.,]+\s*(?:jt|juta|rb|ribu|k)?)/i);
      const stockMatch = body.match(/stok\s*(?:awal\s*)?(\d+)\s*(pcs|kg|dus|krg|pack|ltr|liter|botol)?/i);

      const costPrice = costMatch ? parseIndonesianMoney(costMatch[1]) || 0 : 0;
      const sellingPrice = sellMatch
        ? parseIndonesianMoney(sellMatch[1]) || 0
        : costPrice > 0
        ? Math.ceil((costPrice * 1.2) / 500) * 500
        : 0;
      const currentStock = stockMatch ? parseInt(stockMatch[1], 10) : 0;
      const unit = stockMatch?.[2]?.toLowerCase() === 'liter'
        ? 'ltr'
        : stockMatch?.[2]?.toLowerCase() || 'pcs';

      let cleanName = body
        .replace(/(?:harga\s*)?(?:modal|hpp|beli)\s*(?:rp\.?\s*)?[\d.,]+\s*(?:jt|juta|rb|ribu|k)?/gi, '')
        .replace(/(?:harga\s*)?jual\s*(?:rp\.?\s*)?[\d.,]+\s*(?:jt|juta|rb|ribu|k)?/gi, '')
        .replace(/stok\s*(?:awal\s*)?\d+\s*(?:pcs|kg|dus|krg|pack|ltr|liter|botol)?/gi, '')
        .replace(/\s+/g, ' ')
        .replace(/[,;:-]+$/g, '')
        .trim();

      if (cleanName.length >= 2) {
        const proposal: AutonomousActionProposal = {
          actionType: 'ADD_PRODUCT',
          title: `Tambah Produk Baru: ${cleanName}`,
          summary: `Daftarkan '${cleanName}' (${currentStock} ${unit}, HPP ${formatRp(costPrice)}, Jual ${formatRp(sellingPrice)}) dengan foto otomatis.`,
          payload: {
            name: cleanName,
            unit,
            costPrice,
            sellingPrice,
            currentStock,
            minStockThreshold: Math.max(3, Math.round(currentStock * 0.2)),
          },
          executable: true,
        };
        return {
          reply:
            `Draf produk baru siap dimasukkan ke katalog:\n\n` +
            `- **Nama Produk**: **${cleanName}**\n` +
            `- **Modal (HPP)**: ${formatRp(costPrice)} · **Harga Jual**: **${formatRp(sellingPrice)}**\n` +
            `- **Stok Awal**: **${currentStock} ${unit}**\n\n` +
            `Klik **Jalankan Sekarang** di bawah untuk menyimpan produk beserta deteksi fotonya otomatis.`,
          modelId: profile.id,
          confidence: 0.92,
          toolsUsed: [`slm:${profile.id}`, 'catalog_builder'],
          proposedAction: proposal,
          subAgents: [
            {
              role: 'Catalog Manager',
              specialty: 'Master Produk & Foto',
              task: `Menyiapkan entri SKU baru untuk ${cleanName}`,
              status: 'completed',
              finding: `Modal ${formatRp(costPrice)}, jual ${formatRp(sellingPrice)}, stok ${currentStock} ${unit}.`,
            },
          ],
        };
      }
    }

    // B. Stock Opname: "stok opname Beras Rojolele fisik ada 18"
    if (/\b(opname|rekonsiliasi\s+fisik|cek\s+fisik\s+stok)\b/i.test(trimmed)) {
      const target = resolveProductFromHistory(trimmed, history, activeProducts);
      if (target) {
        const stripped = trimmed.toLowerCase().split(target.name.toLowerCase()).join(' ');
        const qtyMatch = stripped.match(/(?:fisik(?:\s+ada)?|jadi|jumlah|ada)\s*(\d+)/i) || stripped.match(/\b(\d+)\b/);
        if (qtyMatch) {
          const physicalCount = Math.max(0, parseInt(qtyMatch[1], 10));
          const diff = physicalCount - target.currentStock;
          const proposal: AutonomousActionProposal = {
            actionType: 'STOCK_OPNAME',
            title: `Stok Opname: ${target.name}`,
            summary: `Sesuaikan saldo '${target.name}' dari ${target.currentStock} menjadi ${physicalCount} ${target.unit} (selisih ${diff > 0 ? '+' : ''}${diff}).`,
            payload: {
              productId: target.id,
              productName: target.name,
              physicalCount,
              reason: `Stock opname via ${profile.name}`,
            },
            executable: true,
          };
          return {
            reply:
              `Draf **Stock Opname** untuk **${target.name}** siap dicatat:\n\n` +
              `- **Saldo Sistem**: ${target.currentStock} ${target.unit}\n` +
              `- **Hitungan Fisik**: **${physicalCount} ${target.unit}** (Selisih **${diff > 0 ? '+' : ''}${diff} ${target.unit}**)\n\n` +
              `Klik **Jalankan Sekarang** di bawah untuk memperbarui saldo buku besar.`,
            modelId: profile.id,
            confidence: 0.94,
            toolsUsed: [`slm:${profile.id}`, 'ledger_opname'],
            proposedAction: proposal,
            subAgents: [
              {
                role: 'Inventory Auditor',
                specialty: 'Stock Opname',
                task: `Rekonsiliasi saldo fisik ${target.name}`,
                status: 'completed',
                finding: `Selisih ${diff > 0 ? '+' : ''}${diff} ${target.unit} siap diposting.`,
              },
            ],
          };
        }
      }
    }

    // C. Catat Pengeluaran / Biaya Operasional: "catat biaya listrik toko 350rb"
    if (/\b(catat|input|tambah)\s+(biaya|pengeluaran|ongkos|tagihan)\b/i.test(trimmed)) {
      const moneyMatch = trimmed.match(/([\d.,]+\s*(?:jt|juta|rb|ribu|k)|rp\.?\s*[\d.,]+)/i);
      const amount = moneyMatch ? parseIndonesianMoney(moneyMatch[1]) : null;
      if (amount && amount > 0) {
        const category = /listrik|air|internet|wifi|pulsa/i.test(trimmed)
          ? 'Utilitas'
          : /gaji|upah|kasir|karyawan/i.test(trimmed)
          ? 'Gaji'
          : /sewa|kontrak/i.test(trimmed)
          ? 'Sewa'
          : /bensin|kirim|ekspedisi|logistik|plastik/i.test(trimmed)
          ? 'Logistik'
          : 'Operasional';
        const desc = trimmed
          .replace(/^(?:tolong\s+)?(?:catat|input|tambah)\s+/i, '')
          .slice(0, 80);

        const proposal: AutonomousActionProposal = {
          actionType: 'ADD_EXPENSE',
          title: `Catat Biaya ${category}: ${formatRp(amount)}`,
          summary: `Catat pengeluaran '${desc}' sebesar ${formatRp(amount)} ke laporan keuangan.`,
          payload: {
            category,
            amount,
            description: desc,
          },
          executable: true,
        };
        return {
          reply:
            `Draf biaya operasional siap dicatat:\n\n` +
            `- **Kategori**: **${category}**\n` +
            `- **Nominal**: **${formatRp(amount)}**\n` +
            `- **Keterangan**: ${desc}\n\n` +
            `Klik **Jalankan Sekarang** di bawah untuk memasukkannya ke laporan laba bersih.`,
          modelId: profile.id,
          confidence: 0.91,
          toolsUsed: [`slm:${profile.id}`, 'expense_ledger'],
          proposedAction: proposal,
          subAgents: [
            {
              role: 'Finance Tracker',
              specialty: 'Pembukuan Biaya',
              task: `Mencatat biaya ${category}`,
              status: 'completed',
              finding: `Nominal ${formatRp(amount)} valid.`,
            },
          ],
        };
      }
    }

    // D. Update Theme / Appearance: "ubah tampilan jadi glassmorphism" / "aktifkan mode gelap"
    if (
      /\b(ubah|ganti|pakai|aktifkan)\s+(tema|tampilan|desain|mode\s+(gelap|terang))\b/i.test(trimmed) ||
      /^(mode\s+(gelap|terang)|dark\s+mode|light\s+mode)$/i.test(trimmed)
    ) {
      const styleMap: Record<string, string> = {
        skeuomorphism: 'skeuomorphism',
        skeuomorphic: 'skeuomorphism',
        '3d': 'skeuomorphism',
        glassmorphism: 'glassmorphism',
        kaca: 'glassmorphism',
        neomorphism: 'neomorphism',
        mono: 'mono',
        minimal: 'minimal',
        rock: 'rock',
      };
      let detectedStyle: string | undefined;
      for (const [kw, val] of Object.entries(styleMap)) {
        if (trimmed.toLowerCase().includes(kw)) {
          detectedStyle = val;
          break;
        }
      }
      const detectedPref = /\b(gelap|dark)\b/i.test(trimmed)
        ? 'dark'
        : /\b(terang|light)\b/i.test(trimmed)
        ? 'light'
        : undefined;

      if (detectedStyle || detectedPref) {
        const proposal: AutonomousActionProposal = {
          actionType: 'UPDATE_THEME',
          title: 'Ubah Tampilan Aplikasi',
          summary: `Terapkan ${detectedStyle ? `gaya ${detectedStyle}` : ''}${detectedStyle && detectedPref ? ' & ' : ''}${detectedPref ? `mode ${detectedPref}` : ''}.`,
          payload: {
            ...(detectedStyle ? { designStyle: detectedStyle } : {}),
            ...(detectedPref ? { themePreference: detectedPref } : {}),
          },
          executable: true,
        };
        return {
          reply: `Siap ubah tampilan aplikasi${detectedStyle ? ` ke gaya **${detectedStyle}**` : ''}${detectedPref ? ` (${detectedPref === 'dark' ? 'Mode Gelap' : 'Mode Terang'})` : ''}. Klik **Jalankan Sekarang** di bawah.`,
          modelId: profile.id,
          confidence: 0.9,
          toolsUsed: [`slm:${profile.id}`, 'theme_controller'],
          proposedAction: proposal,
          subAgents: [],
        };
      }
    }

    // E. Multi-turn price update with Indonesian money suffix ("40rb", "150k")
    if (/\b(ubah|ganti|update|naikkan|turunkan|set)\s+harga/i.test(trimmed)) {
      const target = resolveProductFromHistory(trimmed, history, activeProducts);
      if (target) {
        const stripped = trimmed.toLowerCase().split(target.name.toLowerCase()).join(' ');
        const moneyMatch = stripped.match(/(?:jadi|ke|menjadi|rp\.?)\s*([\d.,]+\s*(?:jt|juta|rb|ribu|k)?)/i);
        const newPrice = moneyMatch ? parseIndonesianMoney(moneyMatch[1]) : null;
        if (newPrice && newPrice > 0) {
          const newMarginPct = (((newPrice - target.costPrice) / newPrice) * 100).toFixed(1);
          const proposal: AutonomousActionProposal = {
            actionType: 'UPDATE_PRICE',
            title: `Perbarui Harga Jual: ${target.name}`,
            summary: `Ubah harga '${target.name}' dari ${formatRp(target.sellingPrice)} menjadi ${formatRp(newPrice)} (margin baru ${newMarginPct}%).`,
            payload: {
              productId: target.id,
              productName: target.name,
              newSellingPrice: newPrice,
            },
            executable: true,
          };
          return {
            reply:
              `Siap perbarui harga jual **${target.name}** (${target.sku}):\n\n` +
              `- Harga saat ini: ${formatRp(target.sellingPrice)}\n` +
              `- Harga baru: **${formatRp(newPrice)}** (HPP ${formatRp(target.costPrice)}, margin **${newMarginPct}%**)\n\n` +
              `Klik **Jalankan Sekarang** di bawah untuk menyimpan.`,
            modelId: profile.id,
            confidence: 0.93,
            toolsUsed: [`slm:${profile.id}`, 'price_updater'],
            proposedAction: proposal,
            subAgents: [],
          };
        }
      }
    }

    // F. Run Automated Financial Rules: "jalankan aturan keuangan" / "rapikan kategori biaya"
    if (
      /\b(jalankan|eksekusi|terapkan|rapikan)\s+(semua\s+)?(aturan\s+(keuangan|biaya|otomatis)|kategori\s+biaya)\b/i.test(
        trimmed
      )
    ) {
      const rules = storage.getFinanceRules().filter((r) => r.enabled);
      const proposal: AutonomousActionProposal = {
        actionType: 'RUN_FINANCE_RULES',
        title: 'Jalankan Aturan Otomatisasi Keuangan',
        summary: `Evaluasi & kategorikan ulang catatan biaya menggunakan ${rules.length} aturan aktif.`,
        payload: {},
        executable: true,
      };
      return {
        reply: `Terdapat **${rules.length} aturan otomatis aktif** untuk merapikan kategori & tag biaya operasional. Klik **Jalankan Sekarang** untuk mengevaluasi seluruh catatan biaya.`,
        modelId: profile.id,
        confidence: 0.92,
        toolsUsed: [`slm:${profile.id}`, 'finance_rules_engine'],
        proposedAction: proposal,
        subAgents: [
          {
            role: 'Finance Rules Engine',
            specialty: 'Auto-Kategorisasi',
            task: 'Menyiapkan evaluasi aturan biaya toko',
            status: 'completed',
            finding: `${rules.length} aturan aktif siap dijalankan.`,
          },
        ],
      };
    }

    // G. Balance Sheet / Net Worth / Cashflow / Budget Offline Intelligence
    if (
      /\b(neraca|kekayaan\s*bersih|net\s*worth|aset\s+toko|utang\s+toko|arus\s*kas|cashflow|sankey|anggaran(\s+bulanan)?|budget|plafon)\b/i.test(
        trimmed
      )
    ) {
      const settings = storage.getSettings();
      const tz = settings.timezone;
      const sales = storage.getSales();
      const purchases = storage.getPurchases();
      const expenses = storage.getExpenses();
      const accounts = storage.getFinanceAccounts();
      const currentYm = getLocalYearMonthKey(new Date(), tz);
      const budget = storage.getMonthlyBudget(currentYm);

      const bs = buildStoreBalanceSheet({
        products: storage.getProducts(),
        sales,
        purchases,
        expenses,
        accounts,
      });
      const sankey = buildCashflowSankeyData({
        sales,
        expenses,
        period: 'month',
        timezone: tz,
      });
      const monthSpent = expenses
        .filter((e) => getLocalYearMonthKey(e.date || e.createdAt, tz) === currentYm)
        .reduce((sum, e) => sum + e.amount, 0);
      const allocSum = Object.values(budget.allocations || {}).reduce((a, b) => a + b, 0);
      const monthTarget = budget.totalTarget > 0 ? budget.totalTarget : allocSum;

      return {
        reply:
          `Berikut ringkasan keuangan terpadu **${settings.storeName}** (dihitung lokal real-time):\n\n` +
          `1. **Neraca & Kekayaan Bersih (Net Worth):** ${bs.netWorth < 0 ? '-' : ''}${formatRp(Math.abs(bs.netWorth))}\n` +
          `   - Total Aset (Stok + Kas/Bank/QRIS): ${formatRp(bs.totalAssets)}\n` +
          `   - Total Kewajiban & Draft Faktur: ${formatRp(bs.totalLiabilities)}\n` +
          `2. **Arus Kas Bulan Ini:** ${sankey.isSurplus ? '+' : '-'}${formatRp(Math.abs(sankey.netCashflow))} (${sankey.isSurplus ? 'Surplus' : 'Defisit'})\n` +
          `   - Pemasukan Kasir: ${formatRp(sankey.totalIncome)} · HPP Modal: ${formatRp(sankey.totalCOGS)} · Biaya: ${formatRp(sankey.totalExpenses)}\n` +
          `3. **Anggaran Biaya (${currentYm}):** Terpakai ${formatRp(monthSpent)} ${monthTarget > 0 ? `dari plafon ${formatRp(monthTarget)}` : '(Plafon bulanan belum diatur)'}\n\n` +
          `Detail interaktif tersedia di **Grafik → Arus Kas & Neraca** dan **Laporan → Anggaran Bulanan**.`,
        modelId: profile.id,
        confidence: 0.94,
        toolsUsed: [`slm:${profile.id}`, 'balance_sheet', 'cashflow_sankey', 'budget_tracker'],
        subAgents: [
          {
            role: 'Financial Controller',
            specialty: 'Neraca, Cashflow & Anggaran',
            task: 'Mengagregasi posisi aset, kewajiban, dan anggaran bulan ini',
            status: 'completed',
            finding: `Net Worth ${formatRp(bs.netWorth)} · Arus Kas ${sankey.isSurplus ? 'Surplus' : 'Defisit'}.`,
          },
        ],
      };
    }

    return null;
  }

  /**
   * Memproses prompt percakapan secara penuh di perangkat (0 Billing Cloud, 100% Offline)
   */
  public generateChatReply(
    userPrompt: string,
    history: AgentMemory[] = []
  ): SmallLlmTurnResult {
    const settings = storage.getSettings();
    const profile = this.getActiveProfile(settings.aiConfig?.builtinModel);
    const activeProducts = storage.getProducts().filter((p) => p.status === 'active');
    const normalized = normalizeStoreColloquial(userPrompt);

    // 1. Check extended offline store CRUD actions first (Add product, opname, expense, theme, coreference price)
    const extraAction = this.tryBuildExtraStoreAction(normalized, history, activeProducts);
    if (extraAction) {
      return extraAction;
    }

    // 2. Check direct arithmetic or margin calculator
    const mathAnswer = this.trySolveBusinessMath(normalized);
    if (mathAnswer) {
      return {
        reply: mathAnswer,
        modelId: profile.id,
        confidence: 0.95,
        toolsUsed: [`slm:${profile.id}`, 'business_calculator'],
        subAgents: [
          {
            role: 'Pricing Calculator',
            specialty: 'Kalkulasi Offline',
            task: 'Menghitung margin, diskon & harga jual',
            status: 'completed',
            finding: 'Perhitungan selesai lokal tanpa kuota cloud.',
          },
        ],
      };
    }

    // 3. Multi-turn product context enrichment if user omitted product name in follow-up
    let effectiveQuery = normalized;
    const directMatched = fuzzyMatchProducts(normalized, activeProducts);
    if (directMatched.length === 0) {
      const historyProd = resolveProductFromHistory(normalized, history, activeProducts);
      if (historyProd) {
        effectiveQuery = `${normalized} ${historyProd.name}`;
      }
    } else if (
      directMatched.length > 0 &&
      !normalized.toLowerCase().includes(directMatched[0].name.toLowerCase())
    ) {
      // Help RAG engine when user typed a misspelled name (e.g. "bimoly")
      effectiveQuery = `${normalized} ${directMatched[0].name}`;
    }

    // 4. Delegate analytical & store lookup to multi-facet RAG engine
    const ragRes = storeRAGEngine.processAutonomousQuery(effectiveQuery);

    // 5. Micro-Analyst profile bonus: append tactical prioritization on audit/overview queries
    let finalReply = ragRes.answer;
    const isAnalyticQuery = /\b(stok|kritis|margin|omzet|toko|audit|ringkas|laporan|rugi)\b/i.test(effectiveQuery);
    if (profile.includeForecastHints && isAnalyticQuery) {
      const criticalCount = activeProducts.filter((p) => p.currentStock <= p.minStockThreshold).length;
      const thinCount = activeProducts.filter(
        (p) => p.sellingPrice > 0 && ((p.sellingPrice - p.costPrice) / p.sellingPrice) * 100 < 12
      ).length;
      const facts = storage.getAgentFacts();
      if (facts.length > 0 && !finalReply.includes('Catatan Memori')) {
        const topFact = facts[0];
        finalReply += `\n\n> **Ingatan Aktif (\`${topFact.key}\`)**: ${topFact.content}`;
      }
      if (profile.id === 'cactus-store-qwen-micro' && (criticalCount > 0 || thinCount > 0)) {
        finalReply += `\n\n**Fokus Prioritas (${profile.name}):** Dahulukan restock **${criticalCount} item kritis** lalu tinjau **${thinCount} item margin tipis (<12%)** agar perputaran kasir tetap sehat.`;
      }
    }

    const subAgents: SmallLlmTurnResult['subAgents'] = [
      {
        role: 'Cactus-Needle SLM',
        specialty: `${profile.name} (Offline)`,
        task: 'Analisis NLU lokal & sinkronisasi buku besar toko',
        status: 'completed',
        finding: `${activeProducts.length} SKU aktif diperiksa lokal (${ragRes.retrievedDocs.length} konteks relevan).`,
      },
    ];

    if (ragRes.proposedAction && ragRes.proposedAction.actionType !== 'NONE') {
      subAgents.push({
        role: 'Action Planner',
        specialty: 'Eksekusi Transaksi',
        task: ragRes.proposedAction.title,
        status: 'completed',
        finding: 'Kartu aksi siap dijalankan dengan 1 klik.',
      });
    }

    return {
      reply: finalReply,
      modelId: profile.id,
      confidence: directMatched.length > 0 || ragRes.retrievedDocs.length > 0 ? 0.9 : 0.72,
      toolsUsed: [`slm:${profile.id}`, 'local_rag_index'],
      proposedAction:
        ragRes.proposedAction && ragRes.proposedAction.actionType !== 'NONE'
          ? ragRes.proposedAction
          : undefined,
      subAgents,
    };
  }

  /**
   * Menjalankan analisis skrip toko secara lokal di browser ketika mode offline / built-in SLM aktif
   */
  public runLocalScriptFallback(storeSnapshot: {
    products: Product[];
    sales: any[];
    expenses?: any[];
  }): {
    success: boolean;
    result: any;
    logs: string[];
    proposedActions: any[];
    durationMs: number;
  } {
    const start = Date.now();
    const active = (storeSnapshot.products || []).filter((p) => p.status !== 'archived');
    const low = active.filter((p) => p.currentStock <= p.minStockThreshold);
    const thin = active
      .filter((p) => p.sellingPrice > 0)
      .map((p) => ({
        name: p.name,
        sellingPrice: p.sellingPrice,
        costPrice: p.costPrice,
        marginPct: Number((((p.sellingPrice - p.costPrice) / p.sellingPrice) * 100).toFixed(1)),
      }))
      .filter((p) => p.marginPct < 15);
    const completedSales = (storeSnapshot.sales || []).filter((s: any) => s.status !== 'VOIDED');
    const totalRevenue = completedSales.reduce((acc: number, s: any) => acc + (Number(s.totalAmount) || 0), 0);
    const restockModal = low.reduce(
      (sum, p) => sum + Math.max(5, p.minStockThreshold * 2 - p.currentStock) * (p.costPrice || 0),
      0
    );

    const logs = [
      `Omzet tercatat: ${formatRp(totalRevenue)} (${completedSales.length} transaksi)`,
      `SKU Kritis: ${low.length} item (Estimasi modal restock: ${formatRp(restockModal)})`,
      `Margin < 15%: ${thin.length} item`,
    ];

    return {
      success: true,
      result: {
        totalOmzet: totalRevenue,
        totalTransaksi: completedSales.length,
        modalRestockKritis: restockModal,
        stokKritis: low.slice(0, 10).map((p) => ({ nama: p.name, sisa: p.currentStock, min: p.minStockThreshold })),
        marginTipis: thin.slice(0, 10).map((p) => ({ nama: p.name, jual: p.sellingPrice, marginPct: p.marginPct })),
      },
      logs,
      proposedActions: [],
      durationMs: Math.max(1, Date.now() - start),
    };
  }

  /**
   * Triase notifikasi 100% lokal (tanpa membebani billing API cloud)
   */
  public triageNotificationsOffline(
    notifications: StoreNotification[]
  ): Record<string, { urgency?: NotificationUrgency; aiBrief?: string; refinedPrompt?: string }> {
    const out: Record<string, { urgency?: NotificationUrgency; aiBrief?: string; refinedPrompt?: string }> = {};
    const settings = storage.getSettings();
    const todayKey = getLocalDateKey(new Date(), settings.timezone);

    notifications.slice(0, 12).forEach((n) => {
      let urgency: NotificationUrgency = n.urgency || 'MEDIUM';
      let aiBrief = n.agentSuggestion || n.message;

      if (n.type === 'LOW_STOCK') {
        const isEmpty = /habis|0\s/i.test(`${n.title} ${n.message}`);
        urgency = isEmpty ? 'CRITICAL' : 'HIGH';
        aiBrief = isEmpty
          ? `Segera susun PO supplier hari ini (${todayKey}) agar penjualan kasir tidak terhenti.`
          : `Stok mendekati batas aman; siapkan restock 2x batas minimum di menu Pembelian.`;
      } else if (n.type === 'PRICE_DISCREPANCY') {
        urgency = 'HIGH';
        aiBrief = `Periksa selisih modal & harga jual agar margin minimal toko tetap di atas 12–15%.`;
      } else if (n.type === 'SALES_TREND') {
        urgency = 'LOW';
        aiBrief = `Pantau produk terlaris dan pastikan stok rak selalu penuh menjelang jam ramai.`;
      } else if (n.type === 'WEATHER_GREETING') {
        urgency = 'LOW';
        aiBrief = `Sesuaikan pajangan depan dengan kondisi cuaca hari ini di ${settings.city || 'lokal'}.`;
      }

      out[n.id] = {
        urgency,
        aiBrief,
        refinedPrompt:
          n.agentPrompt ||
          `Tolong bantu tindak lanjuti "${n.title}" (${n.message}) dengan langkah paling praktis.`,
      };
    });

    return out;
  }
}

export const builtinSmallLlm = new BuiltinSmallLlmEngine();
