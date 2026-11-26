/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AIConfig,
  AgentSpecialty,
  AppSettings,
  EcosystemContextCheckpoint,
  NotificationCategory,
  NotificationUrgency,
  PrecomputedAgentPrompt,
  Product,
  RestockTask,
  Sale,
  StockMovement,
  StoreNotification,
  Supplier,
} from '../types';
import { builtinSmallLlm } from './builtinSmallLlm';

export interface NotificationCategoryMeta {
  category: NotificationCategory;
  label: string;
  agentRole: AgentSpecialty;
  agentName: string;
  description: string;
}

export const NOTIFICATION_CATEGORIES: Record<NotificationCategory, NotificationCategoryMeta> = {
  INVENTORY_REPLENISHMENT: {
    category: 'INVENTORY_REPLENISHMENT',
    label: 'Stok & Pengadaan',
    agentRole: 'INVENTORY_AGENT',
    agentName: 'Agen Inventaris & Pengadaan',
    description: 'Pemantauan saldo fisik, kecepatan laku, reorder point, dan jadwal PO pemasok.',
  },
  PRICING_MARGIN: {
    category: 'PRICING_MARGIN',
    label: 'Harga & Margin HPP',
    agentRole: 'PRICING_AGENT',
    agentName: 'Agen Strategi Harga & HPP',
    description: 'Deteksi margin tipis, perubahan modal HPP, dan simulasi penyesuaian harga jual.',
  },
  SALES_INTELLIGENCE: {
    category: 'SALES_INTELLIGENCE',
    label: 'Tren & Penjualan',
    agentRole: 'SALES_AGENT',
    agentName: 'Agen Analis Penjualan & Promo',
    description: 'Analisis lonjakan omzet, perlambatan transaksi, dan rekomendasi paket bundling.',
  },
  SYNC_OPERATIONS: {
    category: 'SYNC_OPERATIONS',
    label: 'Operasional & Sinkronisasi',
    agentRole: 'OPERATIONS_AGENT',
    agentName: 'Agen Sinkronisasi & Audit',
    description: 'Kesiapan cadangan Google Sheets, audit integritas buku besar, dan konsistensi data.',
  },
  HABIT_CONTEXT: {
    category: 'HABIT_CONTEXT',
    label: 'Sapaan, Cuaca & Kebiasaan',
    agentRole: 'HABIT_CONTEXT_AGENT',
    agentName: 'Asisten Pengingat & Cuaca',
    description: 'Menyapa sesuai waktu & kota toko, cek cuaca harian, dan bantu ingatkan pekerjaan terakhir.',
  },
};

export const URGENCY_META: Record<
  NotificationUrgency,
  { rank: number; label: string; shortLabel: string; description: string }
> = {
  CRITICAL: {
    rank: 4,
    label: 'Kritis',
    shortLabel: 'Kritis',
    description: 'Memerlukan tindakan langsung untuk mencegah kehabisan stok atau kerugian margin.',
  },
  HIGH: {
    rank: 3,
    label: 'Tinggi',
    shortLabel: 'Tinggi',
    description: 'Perlu diproses hari ini sebelum berdampak pada omzet atau kelancaran kasir.',
  },
  MEDIUM: {
    rank: 2,
    label: 'Sedang',
    shortLabel: 'Sedang',
    description: 'Optimasi rutin, sinkronisasi cadangan, dan penyesuaian stok terjadwal.',
  },
  LOW: {
    rank: 1,
    label: 'Info',
    shortLabel: 'Info',
    description: 'Pembaruan sistem dan ringkasan catatan operasional.',
  },
};

export interface CategoryPromptPack {
  category: NotificationCategory;
  meta: NotificationCategoryMeta;
  count: number;
  unreadCount: number;
  highestUrgency: NotificationUrgency;
  actionLabel: string;
  batchPrompt: string;
  itemsSummary: string[];
}

export interface NotificationSnapshotInput {
  products: Product[];
  sales: Sale[];
  tasks: RestockTask[];
  suppliers: Supplier[];
  movements: StockMovement[];
  settings: AppSettings;
  storedNotifications: StoreNotification[];
  readDynamicMap: Record<string, { signature: string; readAt: string }>;
  habitContext?: EcosystemContextCheckpoint | null;
}

const DEFAULT_SUPPLIER_FALLBACK = 'PT. Distribusi Sembako Makmur';

function isDynamicRead(
  id: string,
  signature: string,
  readMap: Record<string, { signature: string; readAt: string }>
): boolean {
  const entry = readMap[id];
  return Boolean(entry && entry.signature === signature);
}

function mapTypeToCategory(type: StoreNotification['type']): NotificationCategory {
  switch (type) {
    case 'LOW_STOCK':
    case 'RESTOCK_SUGGESTION':
      return 'INVENTORY_REPLENISHMENT';
    case 'PRICE_DISCREPANCY':
      return 'PRICING_MARGIN';
    case 'SALES_TREND':
      return 'SALES_INTELLIGENCE';
    case 'HABIT_ALERT':
    case 'WEATHER_GREETING':
      return 'HABIT_CONTEXT';
    case 'SYNC_DETECTED':
    default:
      return 'SYNC_OPERATIONS';
  }
}

function mapSeverityToUrgency(
  severity: StoreNotification['severity'],
  urgencyScore?: number
): NotificationUrgency {
  if (typeof urgencyScore === 'number') {
    if (urgencyScore >= 85) return 'CRITICAL';
    if (urgencyScore >= 65) return 'HIGH';
    if (urgencyScore >= 35) return 'MEDIUM';
    return 'LOW';
  }
  switch (severity) {
    case 'alert':
      return 'CRITICAL';
    case 'warning':
      return 'HIGH';
    case 'success':
      return 'MEDIUM';
    case 'info':
    default:
      return 'LOW';
  }
}

function buildCategoryPromptsForEvent(
  category: NotificationCategory,
  notif: {
    title: string;
    message: string;
    metricLabel?: string;
    productId?: string;
  },
  context?: {
    product?: Product;
    sold7d?: number;
    targetQty?: number;
    supplierName?: string;
    suggestedPrice?: number;
    marginPct?: number;
    pctDelta?: number;
    revLast24h?: number;
    avgDailyPrior?: number;
    pendingTasksCount?: number;
    pendingTasksEst?: number;
    pendingTasksSummary?: string;
    hasWebhook?: boolean;
  }
): PrecomputedAgentPrompt[] {
  const meta = NOTIFICATION_CATEGORIES[category];
  const prod = context?.product;

  if (category === 'INVENTORY_REPLENISHMENT') {
    const prodName = prod?.name || notif.title.replace(/^Stok (Habis|Menipis):\s*/i, '');
    const qty = context?.targetQty || Math.max(10, (prod?.minStockThreshold || 5) * 2);
    const unit = prod?.unit || 'unit';
    const sup = context?.supplierName || DEFAULT_SUPPLIER_FALLBACK;
    const costEst = prod ? qty * prod.costPrice : 0;

    return [
      {
        id: `prm-inv-po-${prod?.id || 'gen'}`,
        agentRole: meta.agentRole,
        agentTitle: meta.agentName,
        actionLabel: 'Susun Draf Restock',
        prompt: prod
          ? `Buatkan draf pengingat belanja untuk '${prod.name}' sebanyak ${qty} ${unit} ke ${sup} (sisa ${prod.currentStock} ${unit}, terjual ${context?.sold7d ?? 0} ${unit}/7 hari, estimasi modal Rp ${costEst.toLocaleString('id-ID')}).`
          : `Analisis kebutuhan pengadaan untuk: ${notif.title}. ${notif.message} Siapkan draf tugas restock atau entri katalog.`,
        expectedOutcome: 'Draf pengingat belanja / PO siap dieksekusi ke database.',
      },
      {
        id: `prm-inv-vel-${prod?.id || 'gen'}`,
        agentRole: meta.agentRole,
        agentTitle: meta.agentName,
        actionLabel: 'Evaluasi Buffer Stok',
        prompt: prod
          ? `Evaluasi batas minimum stok '${prod.name}' (saat ini batas min ${prod.minStockThreshold} ${unit}, penjualan 7 hari ${context?.sold7d ?? 0} ${unit}). Apakah ambang batas minimum perlu dinaikkan agar tidak sering kritis?`
          : `Periksa riwayat mutasi dan produk sejenis terkait event "${notif.title}" (${notif.message}).`,
        expectedOutcome: 'Rekomendasi Reorder Point & safety stock akurat.',
      },
    ];
  }

  if (category === 'PRICING_MARGIN') {
    const prodName = prod?.name || notif.title.replace(/^Margin Tipis:\s*/i, '');
    const currentMargin =
      typeof context?.marginPct === 'number'
        ? context.marginPct.toFixed(1)
        : notif.metricLabel || '<12%';
    const suggested = context?.suggestedPrice;

    return [
      {
        id: `prm-prc-sim-${prod?.id || 'gen'}`,
        agentRole: meta.agentRole,
        agentTitle: meta.agentName,
        actionLabel: 'Simulasi Kenaikan Harga',
        prompt: prod
          ? `Produk '${prod.name}' punya margin kotor ${currentMargin}% (HPP Rp ${prod.costPrice.toLocaleString('id-ID')}, Jual Rp ${prod.sellingPrice.toLocaleString('id-ID')}). Bandingkan dampak penyesuaian harga ke Rp ${(suggested || Math.ceil((prod.costPrice / 0.85) / 500) * 500).toLocaleString('id-ID')} terhadap daya saing retail.`
          : `Audit harga jual dan margin HPP untuk ${prodName}: ${notif.message}`,
        expectedOutcome: 'Opsi harga jual optimal untuk menjaga margin 15%+.',
      },
      {
        id: `prm-prc-sup-${prod?.id || 'gen'}`,
        agentRole: meta.agentRole,
        agentTitle: meta.agentName,
        actionLabel: 'Negosiasi HPP Supplier',
        prompt: `Periksa histori pembelian faktur untuk '${prodName}'. Jika harga modal naik, susun strategi negosiasi grosir atau cari alternatif kemasan ekonomis agar margin tetap sehat.`,
        expectedOutcome: 'Rencana penekanan HPP & evaluasi pemasok.',
      },
    ];
  }

  if (category === 'SALES_INTELLIGENCE') {
    const isSurge = (context?.pctDelta ?? 0) >= 0;
    return [
      {
        id: `prm-sls-tactic`,
        agentRole: meta.agentRole,
        agentTitle: meta.agentName,
        actionLabel: isSurge ? 'Amankan Stok Fast-Mover' : 'Susun Strategi Promo',
        prompt: isSurge
          ? `Omzet 24 jam terakhir Rp ${(context?.revLast24h || 0).toLocaleString('id-ID')} (+${Math.abs(context?.pctDelta || 0).toFixed(0)}% vs rata-rata Rp ${Math.round(context?.avgDailyPrior || 0).toLocaleString('id-ID')}). Identifikasi produk terlaris hari ini dan cek barang mana yang rawan kehabisan akibat lonjakan penjualan.`
          : `Lalu lintas penjualan melambat (${Math.round(context?.pctDelta || 0)}% vs rata-rata harian). Rekomendasikan 3 ide paket bundling sembako bermargin sehat dari stok gudang saat ini.`,
        expectedOutcome: isSurge
          ? 'Daftar SKU fast-mover yang wajib diprioritaskan restock.'
          : 'Paket bundling & taktik dorong omzet kasir POS.',
      },
      {
        id: `prm-sls-report`,
        agentRole: meta.agentRole,
        agentTitle: meta.agentName,
        actionLabel: 'Bedah Laba Bersih',
        prompt: `Hitung kontribusi HPP, biaya operasional, dan produk penyumbang laba kotor tertinggi hari ini untuk ${notif.title}.`,
        expectedOutcome: 'Ringkasan profitabilitas harian terstruktur.',
      },
    ];
  }

  if (category === 'HABIT_CONTEXT') {
    return [
      {
        id: 'prm-hab-resume',
        agentRole: 'HABIT_CONTEXT_AGENT',
        agentTitle: NOTIFICATION_CATEGORIES.HABIT_CONTEXT.agentName,
        actionLabel: 'Lanjutkan Konteks Terakhir',
        prompt: `Tinjau konteks kebiasaan, cuaca kota, waktu lokal, dan interaksi terakhir (${notif.title}: ${notif.message}). Ringkas hal terpenting untuk saya kerjakan sekarang.`,
        expectedOutcome: 'Ringkasan prioritas operasional sesuai kebiasaan & kondisi terkini.',
      },
      {
        id: 'prm-hab-weather',
        agentRole: 'HABIT_CONTEXT_AGENT',
        agentTitle: NOTIFICATION_CATEGORIES.HABIT_CONTEXT.agentName,
        actionLabel: 'Strategi Stok & Cuaca',
        prompt: `Analisis dampak cuaca serta ritme belanja pelanggan terhadap stok toko saat ini, lalu sarankan penyesuaian display atau restock.`,
        expectedOutcome: 'Rencana stok adaptif berbasis cuaca & perilaku toko.',
      },
    ];
  }

  // SYNC_OPERATIONS
  return [
    {
      id: 'prm-ops-sync',
      agentRole: meta.agentRole,
      agentTitle: meta.agentName,
      actionLabel: context?.hasWebhook ? 'Verifikasi & Push Sync' : 'Panduan Setup Webhook',
      prompt: context?.hasWebhook
        ? 'Periksa aktivitas stok & kasir terbaru yang belum tersinkron ke Google Sheets, lalu verifikasi kesiapan ekspor cadangan 14 sheet.'
        : 'Tautan Google Spreadsheet terhubung tetapi Webhook Apps Script belum aktif. Berikan langkah ringkas menautkan webhook agar auto-sync berjalan penuh.',
      expectedOutcome: 'Kesiapan sinkronisasi cloud 14-sheet tanpa selisih.',
    },
    {
      id: 'prm-ops-audit',
      agentRole: meta.agentRole,
      agentTitle: meta.agentName,
      actionLabel: 'Audit Integritas Ledger',
      prompt: 'Jalankan audit integritas buku besar stok, periksa tugas belanja tertunda, dan pastikan tidak ada selisih catatan opname.',
      expectedOutcome: 'Validasi kesehatan data sebelum backup/sinkronisasi.',
    },
  ];
}

export class NotificationEngine {
  /**
   * Klasifikasikan notifikasi ad-hoc/tersimpan agar selalu memiliki urgensi, kategori, dan pre-computed prompts
   */
  public classifyStoredEvent(
    raw: StoreNotification,
    products: Product[] = []
  ): StoreNotification {
    const category = raw.category || mapTypeToCategory(raw.type);
    const meta = NOTIFICATION_CATEGORIES[category];
    const matchedProduct = raw.productId ? products.find((p) => p.id === raw.productId) : undefined;
    const urgency = raw.urgency || mapSeverityToUrgency(raw.severity, raw.urgencyScore);
    const urgencyScore =
      typeof raw.urgencyScore === 'number'
        ? raw.urgencyScore
        : urgency === 'CRITICAL'
          ? 88
          : urgency === 'HIGH'
            ? 70
            : urgency === 'MEDIUM'
              ? 45
              : 20;

    const precomputedPrompts =
      raw.precomputedPrompts && raw.precomputedPrompts.length > 0
        ? raw.precomputedPrompts
        : buildCategoryPromptsForEvent(category, raw, { product: matchedProduct });

    return {
      ...raw,
      category,
      targetAgent: raw.targetAgent || meta.agentRole,
      urgency,
      urgencyScore,
      precomputedPrompts,
      agentPrompt: raw.agentPrompt || precomputedPrompts[0]?.prompt,
    };
  }

  /**
   * Menghasilkan aliran notifikasi terintegrasi AI: mengklasifikasikan event operasional riil berdasarkan urgensi,
   * menghilangkan alert statis usang, dan melakukan pre-compute prompt khusus per kategori & agen.
   */
  public generateIntegratedNotifications(input: NotificationSnapshotInput): StoreNotification[] {
    const {
      products,
      sales,
      tasks,
      suppliers,
      movements,
      settings,
      storedNotifications,
      readDynamicMap,
      habitContext,
    } = input;

    const activeProducts = products.filter((p) => p.status === 'active');
    const completedSales = sales.filter((s) => s.status === 'COMPLETED');
    const defaultSupplier = suppliers[0]?.name || DEFAULT_SUPPLIER_FALLBACK;
    const dynamicAlerts: StoreNotification[] = [];

    const nowMs = Date.now();
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    const oneDayMs = 24 * 60 * 60 * 1000;

    // 7-day unit sales velocity & revenue delta calculation
    const sold7dByProduct: Record<string, number> = {};
    let revLast24h = 0;
    let revPrev6DaysTotal = 0;
    let countLast24h = 0;

    completedSales.forEach((s) => {
      const ts = new Date(s.timestamp).getTime();
      const ageMs = nowMs - ts;
      if (ageMs <= sevenDaysMs) {
        s.items.forEach((it) => {
          sold7dByProduct[it.productId] = (sold7dByProduct[it.productId] || 0) + it.quantity;
        });
        if (ageMs <= oneDayMs) {
          revLast24h += s.totalAmount;
          countLast24h += 1;
        } else {
          revPrev6DaysTotal += s.totalAmount;
        }
      }
    });

    // 1. INVENTORY REPLENISHMENT (Low stock & velocity runway)
    const criticalStock = activeProducts
      .filter((p) => p.currentStock <= p.minStockThreshold)
      .sort((a, b) => a.currentStock - b.currentStock);

    criticalStock.forEach((p) => {
      const sold7d = sold7dByProduct[p.id] || 0;
      const dailyVelocity = sold7d / 7;
      const runwayDays = dailyVelocity > 0 ? p.currentStock / dailyVelocity : null;
      const targetQty = Math.max(
        10,
        Math.ceil(Math.max(dailyVelocity * 14, p.minStockThreshold * 2) - p.currentStock)
      );
      const existingTask = tasks.find(
        (t) =>
          t.status !== 'COMPLETED' &&
          ((t.productId && t.productId === p.id) || t.productName.toLowerCase() === p.name.toLowerCase())
      );

      const isZero = p.currentStock === 0;
      const isShortRunway = runwayDays !== null && runwayDays <= 2.5;
      const urgency: NotificationUrgency = isZero || isShortRunway ? 'CRITICAL' : 'HIGH';
      const urgencyScore = isZero
        ? Math.min(100, 95 + (sold7d > 0 ? 5 : 0))
        : isShortRunway
          ? 88
          : Math.max(66, 80 - p.currentStock);

      const id = `notif-stock-${p.id}`;
      const signature = `stock:${p.currentStock}:${p.minStockThreshold}:${existingTask ? existingTask.id : 'notask'}`;
      const runwayNote = isZero
        ? 'Habis sekarang (0 sisa)'
        : runwayDays !== null
          ? `Estimasi habis ${Math.max(0.5, runwayDays).toFixed(1)} hari lagi (${sold7d} terjual / 7 hari)`
          : `Di bawah batas aman (${p.minStockThreshold} ${p.unit})`;

      const baseInfo = {
        title: isZero ? `Stok Habis: ${p.name}` : `Stok Menipis: ${p.name}`,
        message: `Sisa ${p.currentStock} ${p.unit} (minimum ${p.minStockThreshold} ${p.unit}). ${runwayNote}.`,
        metricLabel: isZero ? '0 Stok' : `${p.currentStock} ${p.unit}`,
        productId: p.id,
      };

      const precomputedPrompts = buildCategoryPromptsForEvent('INVENTORY_REPLENISHMENT', baseInfo, {
        product: p,
        sold7d,
        targetQty,
        supplierName: existingTask?.supplierName || defaultSupplier,
      });

      dynamicAlerts.push({
        id,
        type: 'LOW_STOCK',
        ...baseInfo,
        severity: urgency === 'CRITICAL' ? 'alert' : 'warning',
        urgency,
        urgencyScore,
        category: 'INVENTORY_REPLENISHMENT',
        targetAgent: 'INVENTORY_AGENT',
        timestamp: p.updatedAt || new Date().toISOString(),
        read: isDynamicRead(id, signature, readDynamicMap),
        actionTab: existingTask ? 'purchasing' : 'stock',
        signature,
        agentSuggestion: existingTask
          ? `Order belanja ${existingTask.targetQuantity} ${p.unit} sudah terjadwal (${existingTask.status}). Lanjutkan pemesanan ke ${existingTask.supplierName || defaultSupplier}.`
          : `Pesan ${targetQty} ${p.unit} (~Rp ${(targetQty * p.costPrice).toLocaleString('id-ID')}) ke ${defaultSupplier} untuk stok 14 hari.`,
        agentPrompt: precomputedPrompts[0].prompt,
        precomputedPrompts,
        proposedAction: existingTask
          ? undefined
          : {
              actionType: 'RESTOCK_TASK',
              label: `Buat Order ${targetQty} ${p.unit}`,
              title: `Jadwalkan Restock ${p.name}`,
              summary: `Membuat pengingat belanja ${targetQty} ${p.unit} ke ${defaultSupplier} (estimasi modal Rp ${(targetQty * p.costPrice).toLocaleString('id-ID')}).`,
              payload: {
                productId: p.id,
                productName: p.name,
                targetQuantity: targetQty,
                supplierName: defaultSupplier,
                estimatedCost: targetQty * p.costPrice,
                priority: urgency === 'CRITICAL' ? 'HIGH' : 'MEDIUM',
              },
              executable: true,
            },
      });
    });

    // 2. PRICING & MARGIN INTELLIGENCE (< 12% gross margin or negative margin)
    const thinMargins = activeProducts
      .filter((p) => {
        if (p.sellingPrice <= 0) return true;
        const marginPct = ((p.sellingPrice - p.costPrice) / p.sellingPrice) * 100;
        return marginPct < 12;
      })
      .sort((a, b) => {
        const ma = a.sellingPrice > 0 ? (a.sellingPrice - a.costPrice) / a.sellingPrice : -1;
        const mb = b.sellingPrice > 0 ? (b.sellingPrice - b.costPrice) / b.sellingPrice : -1;
        return ma - mb;
      })
      .slice(0, 4);

    thinMargins.forEach((p) => {
      const marginPct = p.sellingPrice > 0 ? ((p.sellingPrice - p.costPrice) / p.sellingPrice) * 100 : -100;
      const suggestedPrice = Math.ceil((p.costPrice / 0.85) / 500) * 500;
      const isLoss = p.sellingPrice <= p.costPrice;
      const urgency: NotificationUrgency = isLoss ? 'CRITICAL' : marginPct < 7 ? 'HIGH' : 'MEDIUM';
      const urgencyScore = isLoss ? 93 : marginPct < 7 ? 74 : 55;

      const id = `notif-margin-${p.id}`;
      const signature = `margin:${p.costPrice}:${p.sellingPrice}`;
      const baseInfo = {
        title: isLoss ? `Rugi Jual: ${p.name}` : `Margin Tipis: ${p.name}`,
        message: `Margin kotor ${marginPct.toFixed(1)}% (HPP Rp ${p.costPrice.toLocaleString('id-ID')} vs Jual Rp ${p.sellingPrice.toLocaleString('id-ID')}).`,
        metricLabel: `Margin ${marginPct.toFixed(1)}%`,
        productId: p.id,
      };

      const precomputedPrompts = buildCategoryPromptsForEvent('PRICING_MARGIN', baseInfo, {
        product: p,
        marginPct,
        suggestedPrice,
      });

      dynamicAlerts.push({
        id,
        type: 'PRICE_DISCREPANCY',
        ...baseInfo,
        severity: urgency === 'CRITICAL' ? 'alert' : 'warning',
        urgency,
        urgencyScore,
        category: 'PRICING_MARGIN',
        targetAgent: 'PRICING_AGENT',
        timestamp: p.updatedAt || new Date().toISOString(),
        read: isDynamicRead(id, signature, readDynamicMap),
        actionTab: 'products',
        signature,
        agentSuggestion:
          suggestedPrice > p.sellingPrice
            ? `Sesuaikan harga jual ke Rp ${suggestedPrice.toLocaleString('id-ID')} untuk mengamankan margin sehat ~15% (+Rp ${(suggestedPrice - p.costPrice).toLocaleString('id-ID')}/unit).`
            : `Periksa ulang biaya modal pemasok karena harga jual sudah mendekati batas pasar.`,
        agentPrompt: precomputedPrompts[0].prompt,
        precomputedPrompts,
        proposedAction:
          suggestedPrice > p.sellingPrice
            ? {
                actionType: 'UPDATE_PRICE',
                label: `Terapkan Rp ${suggestedPrice.toLocaleString('id-ID')}`,
                title: `Perbarui Harga Jual ${p.name}`,
                summary: `Mengubah harga jual dari Rp ${p.sellingPrice.toLocaleString('id-ID')} menjadi Rp ${suggestedPrice.toLocaleString('id-ID')} (margin 15%).`,
                payload: {
                  productId: p.id,
                  productName: p.name,
                  newSellingPrice: suggestedPrice,
                  oldSellingPrice: p.sellingPrice,
                },
                executable: true,
              }
            : undefined,
      });
    });

    // 3. SALES INTELLIGENCE (Revenue trend anomalies)
    const avgDailyPrior = revPrev6DaysTotal > 0 ? revPrev6DaysTotal / 6 : 0;
    if (countLast24h > 0 && avgDailyPrior > 0) {
      const pctDelta = ((revLast24h - avgDailyPrior) / avgDailyPrior) * 100;
      if (Math.abs(pctDelta) >= 20) {
        const isSurge = pctDelta > 0;
        const urgency: NotificationUrgency = !isSurge && pctDelta <= -35 ? 'HIGH' : 'MEDIUM';
        const urgencyScore = !isSurge && pctDelta <= -35 ? 68 : 48;

        const id = 'notif-trend-revenue';
        const signature = `trend:${Math.round(revLast24h / 10000)}:${isSurge ? 'up' : 'down'}`;
        const baseInfo = {
          title: isSurge ? 'Lonjakan Omzet 24 Jam Terakhir' : 'Penurunan Ritme Penjualan',
          message: `Omzet 24 jam Rp ${revLast24h.toLocaleString('id-ID')} (${countLast24h} transaksi), ${isSurge ? 'naik' : 'turun'} ${Math.abs(pctDelta).toFixed(0)}% vs rata-rata harian Rp ${Math.round(avgDailyPrior).toLocaleString('id-ID')}.`,
          metricLabel: `${isSurge ? '+' : ''}${pctDelta.toFixed(0)}% Omzet`,
        };

        const precomputedPrompts = buildCategoryPromptsForEvent('SALES_INTELLIGENCE', baseInfo, {
          pctDelta,
          revLast24h,
          avgDailyPrior,
        });

        dynamicAlerts.push({
          id,
          type: 'SALES_TREND',
          ...baseInfo,
          severity: isSurge ? 'success' : 'warning',
          urgency,
          urgencyScore,
          category: 'SALES_INTELLIGENCE',
          targetAgent: 'SALES_AGENT',
          timestamp: completedSales[0]?.timestamp || new Date().toISOString(),
          read: isDynamicRead(id, signature, readDynamicMap),
          actionTab: 'reports',
          signature,
          agentSuggestion: isSurge
            ? 'Permintaan tinggi — prioritaskan audit fast-mover agar rak utama tetap terisi penuh.'
            : 'Lalu lintas melambat — luncurkan paket bundling sembako untuk mempercepat perputaran.',
          agentPrompt: precomputedPrompts[0].prompt,
          precomputedPrompts,
          proposedAction: {
            actionType: 'RUN_AUDIT',
            label: 'Audit Stok Fast-Mover',
            title: 'Jalankan Audit Otonom Toko',
            summary: 'Memindai kecepatan jual produk dan menyiapkan pengingat belanja otomatis.',
            payload: {},
            executable: true,
          },
        });
      }
    }

    // 4. PENDING RESTOCK TASKS QUEUE
    const pendingTasks = tasks.filter((t) => t.status === 'PENDING');
    if (pendingTasks.length > 0) {
      const totalEst = pendingTasks.reduce((acc, t) => acc + (t.estimatedCost || 0), 0);
      const hasHighPriority = pendingTasks.some((t) => t.priority === 'HIGH');
      const urgency: NotificationUrgency = hasHighPriority ? 'HIGH' : 'MEDIUM';
      const urgencyScore = hasHighPriority ? 67 : 44;

      const id = 'notif-tasks-pending';
      const signature = `tasks:${pendingTasks.length}:${Math.round(totalEst / 1000)}`;
      const summaryItems = pendingTasks.map((t) => `${t.productName} (${t.targetQuantity})`);
      const baseInfo = {
        title: `${pendingTasks.length} Order Restock Siap Diproses`,
        message: `Antrean belanja pemasok: ${summaryItems.slice(0, 3).join(', ')}${pendingTasks.length > 3 ? '...' : ''}. Estimasi modal Rp ${totalEst.toLocaleString('id-ID')}.`,
        metricLabel: `Rp ${totalEst.toLocaleString('id-ID')}`,
      };

      const precomputedPrompts: PrecomputedAgentPrompt[] = [
        {
          id: 'prm-tsk-priority',
          agentRole: 'INVENTORY_AGENT',
          agentTitle: NOTIFICATION_CATEGORIES.INVENTORY_REPLENISHMENT.agentName,
          actionLabel: 'Urutkan Prioritas Order',
          prompt: `Saya memiliki ${pendingTasks.length} tugas restock pending senilai Rp ${totalEst.toLocaleString('id-ID')}: ${summaryItems.join(', ')}. Urutkan prioritas belanja berdasarkan urgensi stok dan efisiensi modal.`,
          expectedOutcome: 'Urutan eksekusi PO pemasok dengan dampak tertinggi.',
        },
        {
          id: 'prm-tsk-cashflow',
          agentRole: 'PRICING_AGENT',
          agentTitle: NOTIFICATION_CATEGORIES.PRICING_MARGIN.agentName,
          actionLabel: 'Cek Kecukupan Modal',
          prompt: `Bandingkan estimasi belanja restock Rp ${totalEst.toLocaleString('id-ID')} terhadap omzet berjalan agar arus kas toko tetap seimbang.`,
          expectedOutcome: 'Evaluasi alokasi kas pengadaan barang.',
        },
      ];

      dynamicAlerts.push({
        id,
        type: 'RESTOCK_SUGGESTION',
        ...baseInfo,
        severity: hasHighPriority ? 'warning' : 'info',
        urgency,
        urgencyScore,
        category: 'INVENTORY_REPLENISHMENT',
        targetAgent: 'INVENTORY_AGENT',
        timestamp: pendingTasks[0]?.createdAt || new Date().toISOString(),
        read: isDynamicRead(id, signature, readDynamicMap),
        actionTab: 'purchasing',
        signature,
        agentSuggestion: 'Konsultasikan prioritas belanja dengan Agen Inventaris atau buka menu Pembelian untuk posting faktur.',
        agentPrompt: precomputedPrompts[0].prompt,
        precomputedPrompts,
      });
    }

    // 5. SYNC OPERATIONS (Cloud Sync Pending Detection)
    const hasSyncTarget = Boolean(settings.syncUrl || settings.googleSync?.spreadsheetUrl);
    if (hasSyncTarget) {
      const lastSyncMs = settings.googleSync?.lastSyncedAt
        ? new Date(settings.googleSync.lastSyncedAt).getTime()
        : 0;
      const latestActivityTs =
        [completedSales[0]?.timestamp, activeProducts[0]?.updatedAt, movements[0]?.timestamp]
          .filter(Boolean)
          .map((ts) => new Date(ts as string).getTime())
          .sort((a, b) => b - a)[0] || 0;

      if (latestActivityTs > lastSyncMs) {
        const id = 'notif-sync-pending';
        const signature = `sync:${Math.floor(latestActivityTs / 60000)}:${lastSyncMs}`;
        const baseInfo = {
          title: 'Perubahan Data Belum Tersinkron',
          message: settings.syncUrl
            ? 'Terdapat pembaruan stok atau transaksi lokal sejak sinkronisasi Google Sheets terakhir.'
            : 'Spreadsheet tertaut, namun Webhook URL belum diisi di Pengaturan untuk push otomatis.',
          metricLabel: settings.syncUrl ? 'Siap Sync' : 'Perlu Webhook',
        };

        const precomputedPrompts = buildCategoryPromptsForEvent('SYNC_OPERATIONS', baseInfo, {
          hasWebhook: Boolean(settings.syncUrl),
        });

        dynamicAlerts.push({
          id,
          type: 'SYNC_DETECTED',
          ...baseInfo,
          severity: 'info',
          urgency: settings.syncUrl ? 'MEDIUM' : 'LOW',
          urgencyScore: settings.syncUrl ? 42 : 25,
          category: 'SYNC_OPERATIONS',
          targetAgent: 'OPERATIONS_AGENT',
          timestamp: new Date(latestActivityTs).toISOString(),
          read: isDynamicRead(id, signature, readDynamicMap),
          actionTab: 'settings',
          signature,
          agentSuggestion: settings.syncUrl
            ? 'Jalankan sinkronisasi 14-sheet sekarang agar cadangan cloud sesuai dengan transaksi terbaru.'
            : 'Buka Pengaturan Sinkronisasi untuk menautkan Webhook Apps Script.',
          agentPrompt: precomputedPrompts[0].prompt,
          precomputedPrompts,
          proposedAction: settings.syncUrl
            ? {
                actionType: 'SYNC_SHEETS',
                label: 'Sinkronisasi Sekarang',
                title: 'Sinkronkan Database 14 Sheet',
                summary: 'Mengirim data terbaru toko ke Google Sheets Webhook.',
                payload: { hasWebhook: true },
                executable: true,
              }
            : undefined,
        });
      }
    }

    // 6. HABIT, TIMEZONE/CITY GREETING & WEATHER-AWARE CONTEXT SIGNALS
    if (habitContext) {
      const weatherText = habitContext.weather
        ? `Cuaca ${habitContext.city}: ${habitContext.weather.conditionLabel} (${habitContext.weather.temperatureC}°C). ${habitContext.weather.demandHint}`
        : `Zona waktu ${habitContext.timezone} (${habitContext.localTimeStr}).`;
      const lastTopicNote = habitContext.lastTopic
        ? `Interaksi terakhir pada tab "${habitContext.lastTab}" (${habitContext.hoursSinceLastInteraction < 1 ? 'baru saja' : `${habitContext.hoursSinceLastInteraction.toFixed(1)} jam lalu`}): "${habitContext.lastTopic}".`
        : `Siap membantu operasional ${settings.storeName}.`;

      const greetId = 'notif-context-greeting';
      const greetSig = `greet:${habitContext.greeting}:${habitContext.city}:${habitContext.weather?.conditionLabel || 'none'}:${habitContext.lastTopic.slice(0, 24)}`;
      const greetPrompts: PrecomputedAgentPrompt[] = [
        {
          id: 'prm-ctx-brief',
          agentRole: 'HABIT_CONTEXT_AGENT',
          agentTitle: NOTIFICATION_CATEGORIES.HABIT_CONTEXT.agentName,
          actionLabel: 'Briefing Harian & Konteks',
          prompt: `${habitContext.greeting}! Saya baru membuka kembali ${settings.storeName} di ${habitContext.city} (${habitContext.localTimeStr}). ${weatherText} ${lastTopicNote} Berikan ringkasan fokus paling prioritas sekarang.`,
          expectedOutcome: 'Briefing pembuka yang sadar waktu, cuaca, dan histori terakhir.',
        },
        {
          id: 'prm-ctx-weather-prep',
          agentRole: 'HABIT_CONTEXT_AGENT',
          agentTitle: NOTIFICATION_CATEGORIES.HABIT_CONTEXT.agentName,
          actionLabel: 'Cek Peluang Cuaca & Stok',
          prompt: `Berdasarkan cuaca di ${habitContext.city} (${habitContext.weather ? `${habitContext.weather.conditionLabel} ${habitContext.weather.temperatureC}°C` : 'kondisi harian'}), produk sembako atau minuman apa yang perlu diprioritaskan stok & tampilannya hari ini?`,
          expectedOutcome: 'Daftar SKU prioritas selaras cuaca lokal.',
        },
      ];

      dynamicAlerts.push({
        id: greetId,
        type: 'WEATHER_GREETING',
        title: `${habitContext.greeting} — ${settings.storeName} (${habitContext.city})`,
        message: `${weatherText} ${lastTopicNote}`,
        metricLabel: habitContext.weather
          ? `${habitContext.weather.temperatureC}°C · ${habitContext.weather.conditionLabel}`
          : habitContext.localTimeStr,
        severity: 'info',
        urgency: 'LOW',
        urgencyScore: 30,
        category: 'HABIT_CONTEXT',
        targetAgent: 'HABIT_CONTEXT_AGENT',
        timestamp: habitContext.savedAt || new Date().toISOString(),
        read: isDynamicRead(greetId, greetSig, readDynamicMap),
        actionTab: 'agent',
        signature: greetSig,
        agentSuggestion:
          habitContext.weather?.demandHint ||
          'Catatan terakhir tetap aman tersimpan—tinggal lanjut kerja kapan saja.',
        agentPrompt: greetPrompts[0].prompt,
        precomputedPrompts: greetPrompts,
      });

      // Proactive Habit-Drop Alert if daily cadence drops >= 35% vs baseline or user has been idle >= 4h
      if (
        habitContext.rollingBaselineAvg >= 3 &&
        (habitContext.habitDropPct >= 35 || habitContext.hoursSinceLastInteraction >= 4)
      ) {
        const dropId = 'notif-habit-drop';
        const dropSig = `drop:${Math.round(habitContext.habitDropPct / 5)}:${Math.floor(habitContext.hoursSinceLastInteraction)}`;
        const dropPrompts: PrecomputedAgentPrompt[] = [
          {
            id: 'prm-drop-catchup',
            agentRole: 'HABIT_CONTEXT_AGENT',
            agentTitle: NOTIFICATION_CATEGORIES.HABIT_CONTEXT.agentName,
            actionLabel: 'Rangkum & Bantu Cepat',
            prompt: `${habitContext.greeting}! Aktivitas hari ini (${habitContext.todayActions} aksi) kelihatan lebih santai ${habitContext.habitDropPct}% dari biasanya (${habitContext.rollingBaselineAvg.toFixed(1)}/hari), atau jeda ${habitContext.hoursSinceLastInteraction.toFixed(1)} jam sejak "${habitContext.lastTopic}". Tolong bantu cek cepat stok, kasir, dan hal penting biar tidak ada yang kelewat ya.`,
            expectedOutcome: 'Agen menjalankan pengecekan otomatis & merangkum hal penting.',
          },
          {
            id: 'prm-drop-autoaudit',
            agentRole: 'HABIT_CONTEXT_AGENT',
            agentTitle: NOTIFICATION_CATEGORIES.HABIT_CONTEXT.agentName,
            actionLabel: 'Bikin Skrip Cek Cepat',
            prompt: 'Tolong tuliskan dan jalankan skrip singkat untuk merangkum barang menipis, untung tipis, dan omzet hari ini ya.',
            expectedOutcome: 'Eksekusi skrip otomatis untuk ringkasan cepat toko.',
          },
        ];

        dynamicAlerts.push({
          id: dropId,
          type: 'HABIT_ALERT',
          title: `${habitContext.greeting} — Toko Lagi Lebih Tenang (${habitContext.habitDropPct}% Lebih Santai)`,
          message: `Biasanya sekitar jam ${habitContext.peakHours.map((h) => `${String(h).padStart(2, '0')}:00`).join(', ') || 'aktif'} ada ~${habitContext.rollingBaselineAvg.toFixed(1)} aktivitas/hari, hari ini baru ${habitContext.todayActions}. Terakhir buka "${habitContext.lastTab}". Mau dibantu rekap stok & kasir?`,
          metricLabel: `-${habitContext.habitDropPct}% Ritme`,
          severity: 'warning',
          urgency: habitContext.habitDropPct >= 60 ? 'HIGH' : 'MEDIUM',
          urgencyScore: habitContext.habitDropPct >= 60 ? 72 : 52,
          category: 'HABIT_CONTEXT',
          targetAgent: 'HABIT_CONTEXT_AGENT',
          timestamp: new Date().toISOString(),
          read: isDynamicRead(dropId, dropSig, readDynamicMap),
          actionTab: 'agent',
          signature: dropSig,
          agentSuggestion: `Klik untuk bantu cek kondisi stok kritis & lanjutkan urusan "${habitContext.lastTopic}".`,
          agentPrompt: dropPrompts[0].prompt,
          precomputedPrompts: dropPrompts,
          proposedAction: {
            actionType: 'RUN_AUDIT',
            label: 'Bantu Rekap & Cek Toko Sekarang',
            title: 'Cek Cepat Kondisi Toko',
            summary: 'Membuat ringkasan stok kritis dan daftar belanja otomatis sesuai kebiasaan toko.',
            payload: {},
            executable: true,
          },
        });
      }

      // Proactive Weather Demand Alert during Rain / Storm / High Heat
      if (
        habitContext.weather &&
        (habitContext.weather.precipitationMm >= 0.5 ||
          habitContext.weather.temperatureC >= 33 ||
          habitContext.weather.weatherCode >= 51)
      ) {
        const wId = 'notif-weather-demand';
        const wSig = `weather:${habitContext.weather.city}:${habitContext.weather.weatherCode}:${Math.round(habitContext.weather.temperatureC)}`;
        const isRain = habitContext.weather.precipitationMm >= 0.5 || habitContext.weather.weatherCode >= 51;
        const wPrompts: PrecomputedAgentPrompt[] = [
          {
            id: 'prm-weather-stock',
            agentRole: 'HABIT_CONTEXT_AGENT',
            agentTitle: NOTIFICATION_CATEGORIES.HABIT_CONTEXT.agentName,
            actionLabel: isRain ? 'Amankan Stok Cuaca Hujan' : 'Amankan Stok Cuaca Panas',
            prompt: `${habitContext.greeting}, cuaca di ${habitContext.city} saat ini ${habitContext.weather.conditionLabel} (${habitContext.weather.temperatureC}°C). Evaluasi stok barang sembako & minuman terkait dan buat skrip atau tugas restock jika ada yang menipis.`,
            expectedOutcome: 'Prioritas restock & bundling selaras cuaca kota.',
          },
        ];

        dynamicAlerts.push({
          id: wId,
          type: 'WEATHER_GREETING',
          title: `Sinyal Cuaca ${habitContext.city}: ${habitContext.weather.conditionLabel} (${habitContext.weather.temperatureC}°C)`,
          message: habitContext.weather.demandHint,
          metricLabel: `${habitContext.weather.temperatureC}°C`,
          severity: 'info',
          urgency: 'MEDIUM',
          urgencyScore: 49,
          category: 'HABIT_CONTEXT',
          targetAgent: 'HABIT_CONTEXT_AGENT',
          timestamp: habitContext.weather.fetchedAt,
          read: isDynamicRead(wId, wSig, readDynamicMap),
          actionTab: 'agent',
          signature: wSig,
          agentSuggestion: habitContext.weather.demandHint,
          agentPrompt: wPrompts[0].prompt,
          precomputedPrompts: wPrompts,
        });
      }
    }

    // Upgrade stored ad-hoc notifications (dropping legacy static welcome alerts so only live/relevant events remain)
    const seenIds = new Set(dynamicAlerts.map((d) => d.id));
    const upgradedStored = storedNotifications
      .filter((s) => !seenIds.has(s.id) && s.id !== 'notif-welcome-01')
      .map((s) => this.classifyStoredEvent(s, activeProducts));

    // Sort all events strictly by urgency rank (CRITICAL -> HIGH -> MEDIUM -> LOW), then urgencyScore desc, then unread first, then newest timestamp
    return [...dynamicAlerts, ...upgradedStored]
      .sort((a, b) => {
        const rankA = URGENCY_META[a.urgency || 'LOW'].rank;
        const rankB = URGENCY_META[b.urgency || 'LOW'].rank;
        if (rankA !== rankB) return rankB - rankA;
        const scoreA = a.urgencyScore ?? 0;
        const scoreB = b.urgencyScore ?? 0;
        if (scoreA !== scoreB) return scoreB - scoreA;
        if (a.read !== b.read) return a.read ? 1 : -1;
        return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
      })
      .slice(0, 30);
  }

  /**
   * Pre-compute actionable batch prompt pack per category from current classified notifications
   */
  public getCategoryPromptPacks(notifications: StoreNotification[]): CategoryPromptPack[] {
    const grouped = new Map<NotificationCategory, StoreNotification[]>();

    notifications.forEach((n) => {
      const cat = n.category || mapTypeToCategory(n.type);
      const list = grouped.get(cat) || [];
      list.push(n);
      grouped.set(cat, list);
    });

    const packs: CategoryPromptPack[] = [];

    grouped.forEach((items, category) => {
      const meta = NOTIFICATION_CATEGORIES[category];
      let highestUrgency: NotificationUrgency = 'LOW';
      items.forEach((it) => {
        const u = it.urgency || 'LOW';
        if (URGENCY_META[u].rank > URGENCY_META[highestUrgency].rank) {
          highestUrgency = u;
        }
      });

      const unreadCount = items.filter((it) => !it.read).length;
      const topTitles = items.slice(0, 4).map((it) => `${it.title}${it.metricLabel ? ` (${it.metricLabel})` : ''}`);

      let actionLabel = 'Tanya Agen';
      let batchPrompt = '';

      if (category === 'INVENTORY_REPLENISHMENT') {
        actionLabel = `Rencanakan Pengadaan (${items.length})`;
        batchPrompt = `Sebagai ${meta.agentName}, tinjau ${items.length} sinyal pengadaan toko berikut: ${topTitles.join('; ')}. Susun urutan prioritas PO supplier hari ini lengkap dengan estimasi kuantitas dan modal.`;
      } else if (category === 'PRICING_MARGIN') {
        actionLabel = `Optimasi Harga (${items.length})`;
        batchPrompt = `Sebagai ${meta.agentName}, analisis ${items.length} produk bermargin rendah berikut: ${topTitles.join('; ')}. Berikan rekomendasi harga jual baru untuk memulihkan margin sehat tanpa menurunkan daya tarik pelanggan.`;
      } else if (category === 'SALES_INTELLIGENCE') {
        actionLabel = `Analisis Penjualan (${items.length})`;
        batchPrompt = `Sebagai ${meta.agentName}, bedah ${items.length} tren penjualan aktif: ${topTitles.join('; ')}. Tentukan langkah taktis promosi kasir dan perlindungan stok produk terlaris.`;
      } else if (category === 'HABIT_CONTEXT') {
        actionLabel = `Sinkron Konteks & Cuaca (${items.length})`;
        batchPrompt = `Sebagai ${meta.agentName}, rangkum seluruh sinyal sapaan waktu/lokasi, cuaca, kebiasaan operasional, dan interaksi terakhir berikut: ${topTitles.join('; ')}. Bantu saya lanjutkan langkah paling produktif hari ini.`;
      } else {
        actionLabel = `Audit Operasional (${items.length})`;
        batchPrompt = `Sebagai ${meta.agentName}, periksa ${items.length} agenda sinkronisasi & integritas data: ${topTitles.join('; ')}. Pastikan seluruh catatan stok dan cadangan Google Sheets sinkron.`;
      }

      packs.push({
        category,
        meta,
        count: items.length,
        unreadCount,
        highestUrgency,
        actionLabel,
        batchPrompt,
        itemsSummary: topTitles,
      });
    });

    return packs.sort((a, b) => {
      const rDiff = URGENCY_META[b.highestUrgency].rank - URGENCY_META[a.highestUrgency].rank;
      if (rDiff !== 0) return rDiff;
      return b.count - a.count;
    });
  }

  /**
   * Memperkaya ringkasan & prompt spesifik kategori (Memakai Built-in Small LLM agar hemat kuota/offline, atau Cloud/Custom jika dipilih)
   */
  public async enrichWithServerAI(
    notifications: StoreNotification[],
    storeName: string,
    aiConfig: AIConfig
  ): Promise<
    Record<
      string,
      {
        urgency?: NotificationUrgency;
        aiBrief?: string;
        refinedPrompt?: string;
      }
    >
  > {
    if (notifications.length === 0 || aiConfig.provider === 'off') {
      return {};
    }

    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (
      aiConfig.provider === 'builtin-slm' ||
      aiConfig.provider === 'local-ai' ||
      aiConfig.provider === 'hybrid' ||
      aiConfig.preferLocalForRoutine !== false ||
      isOffline
    ) {
      return builtinSmallLlm.triageNotificationsOffline(notifications);
    }

    const compactEvents = notifications.slice(0, 10).map((n) => ({
      id: n.id,
      category: n.category || mapTypeToCategory(n.type),
      urgency: n.urgency || 'MEDIUM',
      title: n.title,
      message: n.message,
      metric: n.metricLabel || '',
    }));

    try {
      const res = await fetch('/api/ai/triage-notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeName,
          events: compactEvents,
          providerConfig: aiConfig,
        }),
      });

      if (!res.ok) {
        return builtinSmallLlm.triageNotificationsOffline(notifications);
      }

      const data = await res.json();
      const map: Record<string, { urgency?: NotificationUrgency; aiBrief?: string; refinedPrompt?: string }> = {};
    if (Array.isArray(data.triaged)) {
      data.triaged.forEach((item: any) => {
        if (item && typeof item.id === 'string') {
          map[item.id] = {
            urgency:
              item.urgency === 'CRITICAL' ||
              item.urgency === 'HIGH' ||
              item.urgency === 'MEDIUM' ||
              item.urgency === 'LOW'
                ? item.urgency
                : undefined,
            aiBrief: typeof item.aiBrief === 'string' ? item.aiBrief : undefined,
            refinedPrompt: typeof item.refinedPrompt === 'string' ? item.refinedPrompt : undefined,
          };
        }
      });
    }
    return map;
    } catch {
      return builtinSmallLlm.triageNotificationsOffline(notifications);
    }
  }
}

export const notificationEngine = new NotificationEngine();
