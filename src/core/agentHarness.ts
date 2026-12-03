/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AgentCronJob,
  AgentFact,
  AgentInitiativeSignal,
  AgentMemory,
  AgentReportExport,
  AgentScript,
  AgentSkill,
  DashboardWidgetConfig,
  DelegatedSubAgentTrace,
  GlassThemeConfig,
  McpServerConfig,
  McpToolDefinition,
} from '../types';
import { DEFAULT_DASHBOARD_WIDGETS, storage } from './storage';
import { AutonomousActionProposal, storeRAGEngine } from './ragEngine';
import { syncExistingBrowserFolderIfActive, syncToServerLocalFolder } from './googleWorkspaceSync';
import { habitEngine } from './habitEngine';
import { autoIdentifyProductPhoto } from './productMedia';
import { getLocalDateKey, getLocalYearMonthKey } from './dateUtils';
import { builtinSmallLlm } from './builtinSmallLlm';
import { localTransformersLlm } from './localTransformersLlm';
import { intelligentAiCache } from './intelligentAiCache';
import { buildCashflowSankeyData, buildStoreBalanceSheet } from './financeAnalytics';

export interface ScriptExecutionResult {
  success: boolean;
  result?: any;
  logs: string[];
  proposedActions: { actionType: string; title: string; summary: string; payload: any }[];
  durationMs: number;
  error?: string;
}

export interface WebFetchResult {
  success: boolean;
  url: string;
  finalUrl?: string;
  title?: string;
  contentType?: string;
  textLength?: number;
  excerpt?: string;
  fetchedAt?: string;
  error?: string;
}

export interface WebResearchResult {
  success: boolean;
  query: string;
  summary: string;
  sources: { title: string; url: string }[];
}

export interface AutonomousTurnOutcome {
  reply: string;
  source: string;
  delegatedSubAgents?: DelegatedSubAgentTrace[];
  toolsUsed?: string[];
  savedFacts?: AgentFact[];
  deletedFactKeys?: string[];
  createdScript?: AgentScript;
  scriptExecution?: ScriptExecutionResult;
  webFetchResult?: WebFetchResult;
  webResearchResult?: WebResearchResult;
  addedSkill?: AgentSkill;
  connectedMcp?: McpServerConfig;
  mcpCallResult?: { serverName: string; toolName: string; outputText: string };
  createdCron?: AgentCronJob;
  reportExport?: AgentReportExport;
  metaPromptUpdated?: boolean;
  proposedStoreAction?: AutonomousActionProposal;
  executedStoreActionMessage?: string;
  offlineFallbackUsed?: boolean;
  fallbackNotice?: string;
  activeModeLabel?: string;
  cacheHit?: boolean;
  cacheHitCount?: number;
  hotProductNames?: string[];
  errorMessage?: string;
}

export interface ContactDirectoryEntry {
  name: string;
  phone: string;
  source: 'phone' | 'supplier' | 'customer';
}

function matchCronField(field: string, value: number): boolean {
  const clean = field.trim();
  if (clean === '*') return true;

  const parts = clean.split(',');
  for (const part of parts) {
    if (part.startsWith('*/')) {
      const step = parseInt(part.slice(2), 10);
      if (!Number.isNaN(step) && step > 0 && value % step === 0) return true;
    } else if (part.includes('-')) {
      const [startStr, endStr] = part.split('-');
      const start = parseInt(startStr, 10);
      const end = parseInt(endStr, 10);
      if (!Number.isNaN(start) && !Number.isNaN(end) && value >= start && value <= end) {
        return true;
      }
    } else {
      const num = parseInt(part, 10);
      if (!Number.isNaN(num) && num === value) return true;
    }
  }
  return false;
}

export function matchCronExpression(expr: string, date: Date = new Date()): boolean {
  const fields = expr.trim().split(/\s+/);
  if (fields.length !== 5) return false;
  const [minF, hourF, domF, monF, dowF] = fields;
  return (
    matchCronField(minF, date.getMinutes()) &&
    matchCronField(hourF, date.getHours()) &&
    matchCronField(domF, date.getDate()) &&
    matchCronField(monF, date.getMonth() + 1) &&
    matchCronField(dowF, date.getDay())
  );
}

function formatClientSideApiError(rawError: unknown, statusCode?: number): string {
  const raw = String(rawError || '').trim();
  const lower = raw.toLowerCase();
  if (
    statusCode === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('exceeded your current quota') ||
    lower.includes('"code":429')
  ) {
    return 'Kuota API Gemini sedang habis (429). Jawaban dihitung dari database toko lokal; periksa Settings > Secrets untuk cloud.';
  }
  if (
    statusCode === 401 ||
    statusCode === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied')
  ) {
    return 'API Key Gemini belum valid (401/403). Periksa kunci di Settings > Secrets.';
  }
  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw);
      const msg = parsed?.error?.message || parsed?.message;
      if (typeof msg === 'string' && msg.trim()) {
        return msg.trim().slice(0, 180);
      }
    } catch {
      // fall through
    }
  }
  return raw || `Server AI Agent merespons HTTP ${statusCode || 500}.`;
}

class AgentHarnessEngine {
  private schedulerTimer: ReturnType<typeof setInterval> | null = null;
  private lastFiredMinuteKey = '';
  private listeners = new Set<() => void>();
  private connectivityAttached = false;

  constructor() {
    this.attachConnectivityListeners();
  }

  private attachConnectivityListeners() {
    if (this.connectivityAttached || typeof window === 'undefined') return;
    this.connectivityAttached = true;
    window.addEventListener('online', () => {
      this.notify();
    });
    window.addEventListener('offline', () => {
      this.notify();
    });
  }

  public isDeviceOnline(): boolean {
    if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
      return navigator.onLine;
    }
    return true;
  }

  public getActiveRouteStatus() {
    const online = this.isDeviceOnline();
    const aiConfig = storage.getSettings().aiConfig;
    const configuredProvider = aiConfig?.provider || 'hybrid';
    const preferredModel = aiConfig?.localWebGpuModel || 'HuggingFaceTB/SmolLM2-135M-Instruct';
    const downloadedLocalModelId = localTransformersLlm.getAnyDownloadedModelId(preferredModel);

    if (configuredProvider === 'off') {
      return {
        online,
        configuredProvider,
        effectiveMode: 'off' as const,
        label: 'Mode Dasar (Non-AI)',
        downloadedLocalModelId,
      };
    }

    if (configuredProvider === 'local-ai') {
      if (downloadedLocalModelId) {
        return {
          online,
          configuredProvider,
          effectiveMode: 'local-ai' as const,
          label: `Local AI (${localTransformersLlm.getShortName(downloadedLocalModelId)})`,
          downloadedLocalModelId,
        };
      }
      if (online) {
        return {
          online,
          configuredProvider,
          effectiveMode: 'local-fallback-cloud' as const,
          label: 'Local AI → Cloud Gemini',
          downloadedLocalModelId: null,
        };
      }
      return {
        online,
        configuredProvider,
        effectiveMode: 'offline-builtin-slm' as const,
        label: 'Local AI → Built-in SLM',
        downloadedLocalModelId: null,
      };
    }

    if (configuredProvider === 'builtin-slm') {
      return {
        online,
        configuredProvider,
        effectiveMode: 'offline-builtin-slm' as const,
        label: 'Built-in SLM (Rp 0)',
        downloadedLocalModelId,
      };
    }

    if (
      !online &&
      (configuredProvider === 'gemini' ||
        configuredProvider === 'hybrid' ||
        configuredProvider === 'ollama' ||
        configuredProvider === 'custom')
    ) {
      if (downloadedLocalModelId) {
        return {
          online,
          configuredProvider,
          effectiveMode: 'offline-local-model' as const,
          label: `Offline · ${localTransformersLlm.getShortName(downloadedLocalModelId)}`,
          downloadedLocalModelId,
        };
      }
      return {
        online,
        configuredProvider,
        effectiveMode: 'offline-builtin-slm' as const,
        label: 'Offline · Built-in SLM',
        downloadedLocalModelId: null,
      };
    }

    if (configuredProvider === 'gemini') {
      return {
        online,
        configuredProvider,
        effectiveMode: 'cloud-gemini' as const,
        label: 'Cloud AI (Gemini)',
        downloadedLocalModelId,
      };
    }

    if (configuredProvider === 'hybrid') {
      return {
        online,
        configuredProvider,
        effectiveMode: 'hybrid-cloud' as const,
        label: 'Auto Hemat (Hybrid)',
        downloadedLocalModelId,
      };
    }

    return {
      online,
      configuredProvider,
      effectiveMode: 'custom' as const,
      label: aiConfig?.model || configuredProvider,
      downloadedLocalModelId,
    };
  }

  public subscribe(fn: () => void): () => void {
    this.attachConnectivityListeners();
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private notify() {
    this.listeners.forEach((fn) => {
      try {
        fn();
      } catch {
        // ignore listener errors
      }
    });
  }

  public getStoreSnapshot() {
    const settings = storage.getSettings();
    const habits = habitEngine.getCompactedEcosystemContext(false);
    const products = storage.getProducts();
    const sales = storage.getSales();
    const purchases = storage.getPurchases();
    const expenses = storage.getExpenses();
    const financeAccounts = storage.getFinanceAccounts();
    const financeRules = storage.getFinanceRules();
    const currentYm = getLocalYearMonthKey(new Date(), settings.timezone);
    const currentBudget = storage.getMonthlyBudget(currentYm);
    const balanceSheet = buildStoreBalanceSheet({
      products,
      sales,
      purchases,
      expenses,
      accounts: financeAccounts,
    });
    const cashflowMonth = buildCashflowSankeyData({
      sales,
      expenses,
      period: 'month',
      timezone: settings.timezone,
    });
    const monthBudgetSpent = expenses
      .filter((e) => getLocalYearMonthKey(e.date || e.createdAt, settings.timezone) === currentYm)
      .reduce((sum, e) => sum + e.amount, 0);
    const allocSum = Object.values(currentBudget.allocations || {}).reduce((a, b) => a + b, 0);
    const monthBudgetTarget =
      currentBudget.totalTarget > 0 ? currentBudget.totalTarget : allocSum;

    return {
      storeName: settings.storeName,
      products,
      sales,
      purchases,
      tasks: storage.getTasks(),
      movements: storage.getMovements().slice(0, 120),
      suppliers: storage.getSuppliers(),
      customers: storage.getCustomers(),
      expenses,
      financeAccounts,
      financeRules,
      financeSummary: {
        netWorth: balanceSheet.netWorth,
        totalAssets: balanceSheet.totalAssets,
        totalLiabilities: balanceSheet.totalLiabilities,
        monthIncome: cashflowMonth.totalIncome,
        monthCOGS: cashflowMonth.totalCOGS,
        monthExpenses: cashflowMonth.totalExpenses,
        monthNetCashflow: cashflowMonth.netCashflow,
        monthBudgetSpent,
        monthBudgetTarget,
        activeRulesCount: financeRules.filter((r) => r.enabled).length,
      },
      habits,
      weather: habits.weather || storage.getWeatherCache(),
    };
  }

  /**
   * Ambil kontak telepon (via Contact Picker API jika didukung perangkat) + direktori supplier & pelanggan toko
   */
  public async pickContactsDirectory(requestDevicePicker = false): Promise<{
    entries: ContactDirectoryEntry[];
    usedDevicePicker: boolean;
    note: string;
  }> {
    const suppliers = storage.getSuppliers().map((s) => ({
      name: s.name,
      phone: s.phone || '-',
      source: 'supplier' as const,
    }));
    const customers = storage.getCustomers().map((c) => ({
      name: c.name,
      phone: c.phone || '-',
      source: 'customer' as const,
    }));

    const phoneEntries: ContactDirectoryEntry[] = [];
    let usedDevicePicker = false;
    let note = 'Menampilkan kontak supplier & pelanggan tersimpan di toko.';

    if (requestDevicePicker && typeof navigator !== 'undefined' && 'contacts' in navigator) {
      try {
        const contactsApi = (navigator as any).contacts;
        if (contactsApi && typeof contactsApi.select === 'function') {
          const picked = await contactsApi.select(['name', 'tel'], { multiple: true });
          if (Array.isArray(picked)) {
            usedDevicePicker = true;
            picked.forEach((c: any) => {
              const nm = Array.isArray(c.name) ? c.name[0] : c.name || 'Kontak';
              const tel = Array.isArray(c.tel) ? c.tel[0] : c.tel || '-';
              if (nm || tel) {
                phoneEntries.push({ name: String(nm), phone: String(tel), source: 'phone' });
              }
            });
            note = `${phoneEntries.length} kontak telepon dipilih & digabungkan ke asisten.`;
          }
        }
      } catch {
        note = 'Akses pemilih kontak perangkat dibatalkan; menampilkan daftar kontak internal toko.';
      }
    } else if (requestDevicePicker) {
      note = 'Browser desktop belum mendukung Contact Picker native; memakai direktori supplier & pelanggan toko.';
    }

    return {
      entries: [...phoneEntries, ...suppliers, ...customers],
      usedDevicePicker,
      note,
    };
  }

  /**
   * Unduh dokumen laporan multi-format (Markdown, CSV, JSON, HTML)
   */
  public downloadReportFile(report: AgentReportExport): void {
    const extMap: Record<AgentReportExport['format'], string> = {
      markdown: 'md',
      csv: 'csv',
      json: 'json',
      html: 'html',
    };
    const mimeMap: Record<AgentReportExport['format'], string> = {
      markdown: 'text/markdown;charset=utf-8',
      csv: 'text/csv;charset=utf-8',
      json: 'application/json;charset=utf-8',
      html: 'text/html;charset=utf-8',
    };
    const fmt = report.format in extMap ? report.format : 'markdown';
    const baseName = (report.filename || `laporan-mitastock-${Date.now()}`).replace(/\.(md|csv|json|html)$/i, '');
    const fullFilename = `${baseName}.${extMap[fmt]}`;
    const blob = new Blob([report.content || ''], { type: mimeMap[fmt] });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fullFilename;
    a.click();
    URL.revokeObjectURL(url);
    storage.logAudit('SYSTEM', 'report-export', 'EXPORT_AGENT_REPORT', `Mengunduh laporan ${fullFilename}`);
  }

  /**
   * Ambil konten URL publik secara aman melalui SSRF-guarded server webfetch
   */
  public async webFetchUrl(url: string): Promise<WebFetchResult> {
    try {
      const res = await fetch('/api/agent/webfetch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: url.trim() }),
        signal: AbortSignal.timeout(10000),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        return {
          success: false,
          url,
          error: data.error || `Gagal mengambil halaman (${res.status}).`,
        };
      }
      return data as WebFetchResult;
    } catch (err: any) {
      return {
        success: false,
        url,
        error: err?.message || 'Gagal menghubungi layanan WebFetch.',
      };
    }
  }

  /**
   * Riset web real-time menggunakan Google Search grounding server-side
   */
  public async runWebResearch(query: string): Promise<WebResearchResult> {
    try {
      const res = await fetch('/api/agent/research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query }),
        signal: AbortSignal.timeout(15000),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        return {
          success: false,
          query,
          summary: data.error || 'Riset web belum tersedia saat ini.',
          sources: [],
        };
      }
      return {
        success: true,
        query,
        summary: data.summary || '',
        sources: Array.isArray(data.sources) ? data.sources : [],
      };
    } catch (err: any) {
      return {
        success: false,
        query,
        summary: err?.message || 'Gagal melakukan riset web.',
        sources: [],
      };
    }
  }

  /**
   * Eksekusi kode JavaScript secara aman di Sandbox VM server-side atau fallback browser lokal saat offline
   */
  public async executeScriptCode(code: string): Promise<ScriptExecutionResult> {
    const snapshot = this.getStoreSnapshot();
    const aiProvider = storage.getSettings().aiConfig?.provider;
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

    if (aiProvider === 'builtin-slm' || isOffline) {
      return builtinSmallLlm.runLocalScriptFallback(snapshot);
    }

    try {
      const res = await fetch('/api/agent/execute-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code,
          storeSnapshot: snapshot,
        }),
        signal: AbortSignal.timeout(10000),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        return {
          success: false,
          logs: Array.isArray(data.logs) ? data.logs : [],
          proposedActions: [],
          durationMs: data.durationMs || 0,
          error: data.error || 'Eksekusi skrip gagal.',
        };
      }
      return {
        success: true,
        result: data.result,
        logs: Array.isArray(data.logs) ? data.logs : [],
        proposedActions: Array.isArray(data.proposedActions) ? data.proposedActions : [],
        durationMs: data.durationMs || 0,
      };
    } catch {
      return builtinSmallLlm.runLocalScriptFallback(snapshot);
    }
  }

  /**
   * Eksekusi langsung StoreAction ke database MitaStock & pengaturan aplikasi
   */
  public async executeStoreAction(proposal: AutonomousActionProposal): Promise<{ success: boolean; message: string }> {
    const p = proposal.payload || {};
    const products = storage.getProducts();
    const categories = storage.getCategories();

    const findProduct = (idOrName?: string) => {
      if (!idOrName) return undefined;
      const q = String(idOrName).toLowerCase().trim();
      return (
        products.find((prod) => prod.id === idOrName || prod.sku.toLowerCase() === q) ||
        products.find((prod) => prod.name.toLowerCase().includes(q))
      );
    };

    try {
      switch (proposal.actionType) {
        case 'ADD_PRODUCT': {
          const name = String(p.name || p.productName || '').trim();
          if (!name) return { success: false, message: 'Nama produk belum terisi.' };
          const catMatch = categories.find((c) =>
            p.categoryName ? c.name.toLowerCase().includes(String(p.categoryName).toLowerCase()) : false
          );
          const photo = await autoIdentifyProductPhoto({
            name,
            barcode: p.barcode,
            categoryName: catMatch?.name,
            unit: p.unit || 'pcs',
          });
          const res = storage.saveProduct({
            name,
            sku: String(p.sku || `SKU-${Date.now().toString().slice(-6)}`).toUpperCase(),
            barcode: p.barcode ? String(p.barcode) : undefined,
            categoryId: catMatch?.id || categories[0]?.id || 'cat-sembako',
            unit: String(p.unit || 'pcs'),
            costPrice: Number(p.costPrice) || 0,
            sellingPrice: Number(p.sellingPrice) || Math.round((Number(p.costPrice) || 10000) * 1.15),
            taxRate: 0,
            currentStock: Number(p.currentStock) || 0,
            minStockThreshold: Number(p.minStockThreshold) || 5,
            status: 'active',
            notes: p.notes || 'Ditambahkan otomatis oleh AI Agent',
            imageUrl: photo.imageUrl,
            imageSource: photo.imageSource,
            specsSummary: photo.specsSummary,
          });
          this.notify();
          return res.success
            ? { success: true, message: `Produk "${res.product?.name}" berhasil ditambahkan ke katalog beserta foto & stok awal.` }
            : { success: false, message: res.error || 'Gagal menambah produk.' };
        }

        case 'EDIT_PRODUCT': {
          const target = findProduct(p.productId || p.productName || p.name);
          if (!target) return { success: false, message: 'Produk yang ingin diubah tidak ditemukan di katalog.' };
          const res = storage.saveProduct(
            {
              ...target,
              name: p.newName || target.name,
              costPrice: p.costPrice !== undefined ? Number(p.costPrice) : target.costPrice,
              sellingPrice: p.sellingPrice !== undefined ? Number(p.sellingPrice) : target.sellingPrice,
              minStockThreshold: p.minStockThreshold !== undefined ? Number(p.minStockThreshold) : target.minStockThreshold,
              notes: p.notes !== undefined ? String(p.notes) : target.notes,
            },
            target.id
          );
          this.notify();
          return res.success
            ? { success: true, message: `Data produk "${target.name}" berhasil diperbarui.` }
            : { success: false, message: res.error || 'Gagal mengedit produk.' };
        }

        case 'UPDATE_PRICE': {
          const target = findProduct(p.productId || p.productName);
          if (!target) return { success: false, message: 'Produk tidak ditemukan.' };
          const res = storage.updateProductSellingPrice(target.id, Number(p.newSellingPrice || p.sellingPrice));
          this.notify();
          return res.success
            ? { success: true, message: `Harga jual "${target.name}" diperbarui ke Rp ${res.product?.sellingPrice.toLocaleString('id-ID')}.` }
            : { success: false, message: res.error || 'Gagal memperbarui harga.' };
        }

        case 'STOCK_MUTATION': {
          const target = findProduct(p.productId || p.productName);
          if (!target) return { success: false, message: `Produk "${p.productName || ''}" tidak ditemukan.` };
          const rawQty = Math.abs(Number(p.quantity) || 0);
          const type = String(p.movementType || 'IN').toUpperCase();
          const signedQty = type === 'OUT' || type === 'SALE' ? -rawQty : rawQty;
          const res = storage.recordStockMovement({
            productId: target.id,
            movementType: (type === 'OUT' || type === 'IN' || type === 'ADJUSTMENT' ? type : 'IN') as any,
            quantity: signedQty,
            costPerUnit: target.costPrice,
            reason: String(p.reason || 'Penyesuaian stok via AI Agent'),
          });
          this.notify();
          return res.success
            ? { success: true, message: `Stok "${target.name}" berubah (${signedQty > 0 ? '+' : ''}${signedQty} ${target.unit}) -> Saldo ${res.movement?.balanceAfter}.` }
            : { success: false, message: res.error || 'Gagal mencatat mutasi stok.' };
        }

        case 'RECORD_SALE': {
          const rawItems = Array.isArray(p.items) ? p.items : [];
          const mappedItems: { productId: string; quantity: number; price: number; taxRate: number }[] = [];
          for (const it of rawItems) {
            const prod = findProduct(it.productId || it.productName);
            const qty = Number(it.quantity) || 0;
            if (prod && qty > 0) {
              mappedItems.push({ productId: prod.id, quantity: qty, price: prod.sellingPrice, taxRate: prod.taxRate || 0 });
            }
          }
          if (mappedItems.length === 0) {
            return { success: false, message: 'Tidak ada item valid yang cocok di katalog untuk transaksi kasir.' };
          }
          const subtotal = mappedItems.reduce((sum, i) => sum + i.price * i.quantity, 0);
          const settings = storage.getSettings();
          const taxAmount = settings.taxEnabled ? Math.round((subtotal * settings.defaultTaxRate) / 100) : 0;
          const totalAmount = subtotal + taxAmount;
          const method = p.paymentMethod === 'QRIS' || p.paymentMethod === 'TRANSFER' ? p.paymentMethod : 'CASH';
          const saleRes = storage.executeAtomicSale({
            items: mappedItems.map((i) => ({ productId: i.productId, quantity: i.quantity })),
            subtotal,
            discount: 0,
            taxAmount,
            totalAmount,
            paidAmount: totalAmount,
            paymentMethod: method,
            customerName: p.customerName || 'Pelanggan Umum',
            cashierName: 'AI Agent POS',
            notes: 'Dicatat oleh AI Agent',
          });
          this.notify();
          return saleRes.success
            ? { success: true, message: `Transaksi kasir ${saleRes.sale?.receiptNumber} berhasil dicatat senilai Rp ${totalAmount.toLocaleString('id-ID')}.` }
            : { success: false, message: saleRes.error || 'Gagal mencatat penjualan.' };
        }

        case 'RESTOCK_TASK': {
          const target = findProduct(p.productId || p.productName);
          const qty = Math.max(1, Number(p.targetQuantity) || 10);
          const task = storage.saveTask({
            productId: target?.id,
            productName: target?.name || String(p.productName || 'Barang Restock'),
            targetQuantity: qty,
            supplierName: String(p.supplierName || 'Pemasok Utama'),
            estimatedCost: Number(p.estimatedCost) || qty * (target?.costPrice || 0),
            priority: p.priority === 'HIGH' || p.priority === 'LOW' ? p.priority : 'MEDIUM',
            status: 'PENDING',
            notes: 'Dijadwalkan oleh AI Agent',
          });
          this.notify();
          return { success: true, message: `Tugas belanja "${task.productName}" (${task.targetQuantity}) masuk antrean restock.` };
        }

        case 'RUN_AUDIT': {
          const audit = storeRAGEngine.runAutonomousStoreAudit();
          this.notify();
          return {
            success: true,
            message: `Audit selesai: ${audit.criticalCount} stok kritis, ${audit.thinMarginCount} margin tipis, ${audit.tasksCreated} tugas baru.`,
          };
        }

        case 'SYNC_WORKSPACE': {
          const dump = storage.exportFullDump();
          const localRes = await syncToServerLocalFolder(dump);
          await syncExistingBrowserFolderIfActive(dump);
          storage.updateWorkspaceSync({
            lastLocalSyncAt: new Date().toISOString(),
            lastSyncStatus: localRes.success ? 'synced' : 'error',
          });
          this.notify();
          return { success: localRes.success, message: localRes.message };
        }

        case 'UPDATE_SETTINGS': {
          const safePatch: Record<string, any> = {};
          const allowed = ['storeName', 'city', 'phone', 'tagline', 'address', 'taxEnabled', 'defaultTaxRate'];
          allowed.forEach((k) => {
            if (p[k] !== undefined) safePatch[k] = p[k];
          });
          storage.saveSettings(safePatch);
          this.notify();
          return { success: true, message: 'Pengaturan toko berhasil diperbarui oleh AI Agent.' };
        }

        case 'UPDATE_AI_CONFIG': {
          const currentAi = storage.getSettings().aiConfig;
          storage.saveSettings({
            aiConfig: {
              ...currentAi,
              ...(p.provider ? { provider: p.provider } : {}),
              ...(p.model ? { model: p.model } : {}),
              ...(p.baseUrl !== undefined ? { baseUrl: p.baseUrl } : {}),
              ...(p.temperature !== undefined ? { temperature: Number(p.temperature) } : {}),
              ...(p.systemPrompt ? { systemPrompt: String(p.systemPrompt) } : {}),
            },
          });
          this.notify();
          return { success: true, message: 'Konfigurasi AI Agent berhasil diperbarui di pengaturan.' };
        }

        case 'DELETE_PRODUCT': {
          const target = findProduct(p.productId || p.productName || p.name);
          if (!target) return { success: false, message: 'Produk yang ingin diarsipkan tidak ditemukan.' };
          const ok = storage.archiveProduct(target.id);
          this.notify();
          return ok
            ? { success: true, message: `Produk "${target.name}" berhasil diarsipkan dari etalase aktif.` }
            : { success: false, message: 'Gagal mengarsipkan produk.' };
        }

        case 'STOCK_OPNAME': {
          const target = findProduct(p.productId || p.productName || p.name);
          if (!target) return { success: false, message: 'Produk untuk stok opname tidak ditemukan.' };
          const physicalCount = Number(p.physicalCount ?? p.count ?? target.currentStock);
          if (Number.isNaN(physicalCount) || physicalCount < 0) {
            return { success: false, message: 'Jumlah hitungan fisik stok opname tidak valid.' };
          }
          const res = storage.recordStockOpname(
            target.id,
            physicalCount,
            String(p.reason || 'Stock opname via AI Agent')
          );
          this.notify();
          return res.success
            ? { success: true, message: `Stok opname "${target.name}" selesai: fisik ${physicalCount} ${target.unit} (selisih ${res.diff > 0 ? '+' : ''}${res.diff}).` }
            : { success: false, message: res.error || 'Gagal mencatat stock opname.' };
        }

        case 'CREATE_PURCHASE': {
          const rawItems = Array.isArray(p.items) ? p.items : [];
          if (rawItems.length === 0) {
            return { success: false, message: 'Daftar barang faktur pembelian masih kosong.' };
          }
          const mappedItems = rawItems.map((it: any) => {
            const existing = findProduct(it.productId || it.productName);
            return {
              productId: existing?.id,
              productName: existing?.name || String(it.productName || 'Barang Baru'),
              sku: existing?.sku || it.sku,
              unit: existing?.unit || it.unit || 'pcs',
              quantity: Math.max(1, Number(it.quantity) || 1),
              costPerUnit: Number(it.costPerUnit ?? it.costPrice ?? existing?.costPrice ?? 0),
              sellingPrice: it.sellingPrice !== undefined ? Number(it.sellingPrice) : existing?.sellingPrice,
            };
          });
          const purchaseRes = storage.executeAtomicPurchase({
            invoiceNumber: String(p.invoiceNumber || `INV-AI-${Date.now().toString().slice(-6)}`),
            supplierId: p.supplierId,
            supplierName: String(p.supplierName || 'Pemasok Umum'),
            items: mappedItems,
            notes: String(p.notes || 'Dicatat oleh AI Agent'),
          });
          this.notify();
          return purchaseRes.success
            ? { success: true, message: `Faktur pembelian ${purchaseRes.purchase?.invoiceNumber} diposting & stok/HPP otomatis diperbarui.` }
            : { success: false, message: purchaseRes.error || 'Gagal memposting faktur pembelian.' };
        }

        case 'ADD_EXPENSE': {
          const amount = Number(p.amount) || 0;
          if (amount <= 0) return { success: false, message: 'Nominal biaya operasional harus lebih dari 0.' };
          const tz = storage.getSettings().timezone;
          const exp = storage.recordExpense({
            category: String(p.category || 'Operasional'),
            description: String(p.description || proposal.summary || 'Biaya operasional via AI Agent'),
            amount,
            date: String(p.date || getLocalDateKey(new Date(), tz)),
          });
          this.notify();
          return {
            success: true,
            message: `Biaya "${exp.description}" sebesar Rp ${exp.amount.toLocaleString('id-ID')} dicatat ke laporan keuangan.`,
          };
        }

        case 'UPDATE_THEME': {
          const themePatch: Partial<GlassThemeConfig> = {};
          if (p.designStyle) themePatch.designStyle = p.designStyle;
          if (p.primaryHex) themePatch.primaryHex = p.primaryHex;
          if (p.wallpaperPreset) themePatch.wallpaperPreset = p.wallpaperPreset;
          if (p.glassOpacity !== undefined) themePatch.glassOpacity = Number(p.glassOpacity);
          if (p.glassBlur !== undefined) themePatch.glassBlur = Number(p.glassBlur);
          if (Object.keys(themePatch).length > 0) {
            storage.updateGlassTheme(themePatch, true);
          }
          if (p.themePreference === 'light' || p.themePreference === 'dark' || p.themePreference === 'system') {
            storage.setThemePreference(p.themePreference);
          }
          this.notify();
          return { success: true, message: 'Tampilan & tema aplikasi berhasil diperbarui oleh AI Agent.' };
        }

        case 'ADD_DASHBOARD_WIDGET': {
          const current = [...(storage.getSettings().dashboardWidgets || DEFAULT_DASHBOARD_WIDGETS)];
          const newWidget: DashboardWidgetConfig = {
            id: String(p.id || `widget-ai-${Date.now()}`),
            kind: p.kind === 'external' ? 'external' : 'addon-chart',
            title: String(p.title || proposal.title || 'Widget AI Agent'),
            enabled: true,
            size: p.size === 'compact' || p.size === 'wide' || p.size === 'full' ? p.size : 'wide',
            shape: p.shape === 'classic' || p.shape === 'soft' || p.shape === 'sharp' ? p.shape : 'classic',
            order: current.length,
            externalUrl: p.externalUrl ? String(p.externalUrl) : undefined,
            externalNote: p.externalNote ? String(p.externalNote) : undefined,
            chartConfig: p.chartConfig || (p.kind !== 'external' ? { mode: 'trend', range: '7d' } : undefined),
          };
          storage.saveSettings({ dashboardWidgets: [...current, newWidget] });
          this.notify();
          return { success: true, message: `Widget "${newWidget.title}" berhasil dipasang ke Beranda.` };
        }

        case 'TOGGLE_DASHBOARD_WIDGET': {
          const current = [...(storage.getSettings().dashboardWidgets || DEFAULT_DASHBOARD_WIDGETS)];
          const query = String(p.widgetId || p.id || p.title || '').toLowerCase().trim();
          let matched = false;
          const updated = current.map((w) => {
            if (w.id.toLowerCase() === query || (query && w.title.toLowerCase().includes(query))) {
              matched = true;
              return { ...w, enabled: p.enabled !== undefined ? Boolean(p.enabled) : !w.enabled };
            }
            return w;
          });
          if (!matched) {
            return { success: false, message: `Widget "${p.widgetId || p.title || ''}" tidak ditemukan di Beranda.` };
          }
          storage.saveSettings({ dashboardWidgets: updated });
          this.notify();
          return { success: true, message: 'Status tampilan widget Beranda berhasil diperbarui.' };
        }

        case 'ADD_FINANCE_ACCOUNT': {
          const accName = String(p.name || proposal.title || '').trim();
          const balance = Math.max(0, Number(p.balance) || 0);
          if (!accName) {
            return { success: false, message: 'Nama akun neraca harus diisi.' };
          }
          const created = storage.saveFinanceAccount({
            name: accName,
            institution: p.institution ? String(p.institution) : undefined,
            classification: p.classification === 'liability' ? 'liability' : 'asset',
            group: p.classification === 'liability' ? 'debt' : p.group || 'bank',
            balance,
            notes: p.notes ? String(p.notes) : 'Ditambahkan via AI Agent',
          });
          this.notify();
          return {
            success: true,
            message: `Akun neraca "${created.name}" (${created.classification === 'liability' ? 'Kewajiban' : 'Aset'}) sebesar Rp ${created.balance.toLocaleString('id-ID')} berhasil disimpan.`,
          };
        }

        case 'RUN_FINANCE_RULES': {
          const res = storage.runFinanceRulesNow(p.ruleId ? String(p.ruleId) : undefined);
          this.notify();
          return {
            success: true,
            message:
              res.updatedExpenses > 0
                ? `Aturan otomatis dijalankan: ${res.updatedExpenses} catatan biaya diperbarui (${res.matchedRules} aturan cocok).`
                : `Aturan otomatis dievaluasi (${res.matchedRules} cocok). Semua kategori biaya sudah rapi.`,
          };
        }

        default:
          return { success: false, message: `Aksi ${proposal.actionType} perlu dijalankan dari panel terkait.` };
      }
    } catch (err: any) {
      return { success: false, message: err?.message || 'Gagal mengeksekusi aksi toko.' };
    }
  }

  /**
   * Sambungkan dan temukan daftar tool dari Server MCP (JSON-RPC 2.0)
   */
  public async discoverAndSaveMcpServer(input: {
    id?: string;
    name: string;
    endpointUrl: string;
    authToken?: string;
  }): Promise<{ ok: boolean; server: McpServerConfig; error?: string }> {
    const cleanEndpoint = input.endpointUrl.trim();
    const transport: McpServerConfig['transport'] =
      cleanEndpoint === '/api/mcp/builtin' ? 'builtin-store' : 'http-jsonrpc';

    try {
      const res = await fetch('/api/mcp/discover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpointUrl: cleanEndpoint,
          authToken: input.authToken?.trim() || undefined,
          storeSnapshot: this.getStoreSnapshot(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.connected) {
        const failed = storage.saveMcpServer(
          {
            name: input.name.trim(),
            transport,
            endpointUrl: cleanEndpoint,
            authToken: input.authToken?.trim() || undefined,
            enabled: true,
            status: 'error',
            tools: [],
            lastError: data.error || 'Gagal tersambung ke server MCP.',
          },
          input.id
        );
        this.notify();
        return { ok: false, server: failed, error: failed.lastError };
      }

      const tools: McpToolDefinition[] = Array.isArray(data.tools) ? data.tools : [];
      const saved = storage.saveMcpServer(
        {
          name: input.name.trim() || data.serverInfo?.name || 'Custom MCP Server',
          transport,
          endpointUrl: cleanEndpoint,
          authToken: input.authToken?.trim() || undefined,
          enabled: true,
          status: 'connected',
          tools,
          lastSyncedAt: new Date().toISOString(),
          lastError: undefined,
        },
        input.id
      );
      this.notify();
      return { ok: true, server: saved };
    } catch (err: any) {
      const saved = storage.saveMcpServer(
        {
          name: input.name.trim(),
          transport,
          endpointUrl: cleanEndpoint,
          authToken: input.authToken?.trim() || undefined,
          enabled: true,
          status: 'error',
          tools: [],
          lastError: err?.message || 'Koneksi MCP terputus.',
        },
        input.id
      );
      this.notify();
      return { ok: false, server: saved, error: saved.lastError };
    }
  }

  public async invokeMcpTool(
    server: McpServerConfig,
    toolName: string,
    args: Record<string, any> = {}
  ): Promise<{ success: boolean; outputText: string; raw?: any }> {
    try {
      const res = await fetch('/api/mcp/call', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpointUrl: server.endpointUrl,
          authToken: server.authToken,
          toolName,
          args,
          storeSnapshot: this.getStoreSnapshot(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        return {
          success: false,
          outputText: data.error || 'Tool MCP gagal dijalankan.',
        };
      }
      const contentArr = data.result?.content;
      const text = Array.isArray(contentArr)
        ? contentArr.map((c: any) => c.text || JSON.stringify(c)).join('\n')
        : JSON.stringify(data.result, null, 2);
      return { success: true, outputText: text, raw: data.result };
    } catch (err: any) {
      return { success: false, outputText: err?.message || 'Gagal menghubungi tool MCP.' };
    }
  }

  /**
   * Initiative Awareness Engine: mendeteksi inisiatif proaktif toko secara real-time
   */
  public evaluateInitiatives(): AgentInitiativeSignal[] {
    const signals: AgentInitiativeSignal[] = [];
    const products = storage.getProducts().filter((p) => p.status === 'active');
    const tasks = storage.getTasks();
    const settings = storage.getSettings();
    const now = new Date().toISOString();

    const lowStock = products.filter((p) => p.currentStock <= p.minStockThreshold);
    const outOfStock = lowStock.filter((p) => p.currentStock === 0);
    if (lowStock.length > 0) {
      const names = lowStock.slice(0, 3).map((p) => `${p.name} (${p.currentStock} ${p.unit})`).join(', ');
      signals.push({
        id: 'init-low-stock',
        urgency: outOfStock.length > 0 ? 'CRITICAL' : 'HIGH',
        title:
          outOfStock.length > 0
            ? `${outOfStock.length} Produk Habis & ${lowStock.length} Kritis`
            : `${lowStock.length} SKU Menipis di Bawah Batas Aman`,
        rationale: `Terdeteksi ${names}. Agen siap menyusun draf PO pemasok & menghitung modal optimal.`,
        recommendedActionType: 'RESTOCK_ORDER',
        actionLabel: 'Susun PO & Audit Stok',
        suggestedPrompt: `Jalankan audit stok kritis dan susun jadwal order belanja untuk: ${names}`,
        detectedAt: now,
      });
    }

    const thinMargin = products.filter(
      (p) => p.sellingPrice > 0 && ((p.sellingPrice - p.costPrice) / p.sellingPrice) * 100 < 12
    );
    if (thinMargin.length > 0) {
      signals.push({
        id: 'init-thin-margin',
        urgency: 'MEDIUM',
        title: `${thinMargin.length} Produk Margin di Bawah 12%`,
        rationale: `${thinMargin.slice(0, 2).map((p) => p.name).join(', ')} berpotensi menggerus profit kasir.`,
        recommendedActionType: 'RUN_CODE',
        actionLabel: 'Hitung Harga Baru',
        suggestedPrompt:
          'Tuliskan dan jalankan skrip JavaScript untuk menghitung harga jual baru minimal margin 15% untuk produk bermargin tipis.',
        detectedAt: now,
      });
    }

    const pendingTasks = tasks.filter((t) => t.status === 'PENDING');
    if (pendingTasks.length > 0) {
      const est = pendingTasks.reduce((a, b) => a + (b.estimatedCost || 0), 0);
      signals.push({
        id: 'init-pending-po',
        urgency: 'MEDIUM',
        title: `${pendingTasks.length} Order Belanja Menunggu Proses`,
        rationale: `Estimasi modal belanja tertunda Rp ${est.toLocaleString('id-ID')}.`,
        recommendedActionType: 'OPEN_AGENT',
        actionLabel: 'Prioritaskan Order',
        suggestedPrompt: `Urutkan prioritas ${pendingTasks.length} tugas belanja tertunda agar arus kas optimal.`,
        detectedAt: now,
      });
    }

    const lastLocalMs = settings.workspaceSync?.lastLocalSyncAt
      ? new Date(settings.workspaceSync.lastLocalSyncAt).getTime()
      : 0;
    if (Date.now() - lastLocalMs > 15 * 60 * 1000) {
      signals.push({
        id: 'init-workspace-sync',
        urgency: 'LOW',
        title: 'Sinkronisasi Folder Lokal & Workspace Siap',
        rationale:
          'Simpan snapshot terbaru toko, memori agent, skill, skrip, dan konfigurasi MCP ke folder database lokal.',
        recommendedActionType: 'SYNC_WORKSPACE',
        actionLabel: 'Sync Workspace Sekarang',
        suggestedPrompt: 'Sinkronkan seluruh database toko dan agen ke folder lokal workspace sekarang.',
        detectedAt: now,
      });
    }

    const eco = habitEngine.getCompactedEcosystemContext(false);
    if (eco.rollingBaselineAvg >= 3 && (eco.habitDropPct >= 35 || eco.hoursSinceLastInteraction >= 4)) {
      signals.push({
        id: 'init-habit-drop',
        urgency: eco.habitDropPct >= 60 ? 'HIGH' : 'MEDIUM',
        title: `${eco.greeting} — Aktivitas Turun ${eco.habitDropPct}% vs Kebiasaan`,
        rationale: `Terakhir aktif ${eco.hoursSinceLastInteraction.toFixed(1)} jam lalu di tab "${eco.lastTab}" (${eco.lastTopic}). Agen siap rekap cepat kondisi toko.`,
        recommendedActionType: 'OPEN_AGENT',
        actionLabel: 'Rekap Otomatis',
        suggestedPrompt: `${eco.greeting}! Ringkas stok kritis, margin, dan transaksi sejak interaksi terakhir saya di "${eco.lastTopic}".`,
        detectedAt: now,
      });
    }

    if (eco.weather && (eco.weather.precipitationMm >= 0.5 || eco.weather.temperatureC >= 33 || eco.weather.weatherCode >= 51)) {
      signals.push({
        id: 'init-weather-demand',
        urgency: 'MEDIUM',
        title: `Sinyal Cuaca ${eco.city}: ${eco.weather.conditionLabel} (${eco.weather.temperatureC}°C)`,
        rationale: eco.weather.demandHint,
        recommendedActionType: 'OPEN_AGENT',
        actionLabel: 'Analisis Stok Cuaca',
        suggestedPrompt: `Jalankan tool weather_demand_forecast untuk cuaca ${eco.weather.conditionLabel} (${eco.weather.temperatureC}°C) di ${eco.city} dan siapkan restock relevan.`,
        detectedAt: now,
      });
    }

    return signals;
  }

  /**
   * Menjalankan 1 tugas Cron Agent secara riil & mencatat hasilnya
   */
  public async runCronJobNow(job: AgentCronJob): Promise<{ ok: boolean; summary: string }> {
    try {
      let summary = '';
      let ok = true;

      if (job.taskType === 'AUTONOMOUS_AUDIT') {
        const audit = storeRAGEngine.runAutonomousStoreAudit();
        summary = `Audit selesai: ${audit.criticalCount} stok kritis, ${audit.thinMarginCount} margin tipis, ${audit.tasksCreated} tugas baru.`;
      } else if (job.taskType === 'SYNC_WORKSPACE') {
        const dump = storage.exportFullDump();
        const localRes = await syncToServerLocalFolder(dump);
        await syncExistingBrowserFolderIfActive(dump);
        if (localRes.success) {
          storage.updateWorkspaceSync({
            lastLocalSyncAt: new Date().toISOString(),
            lastSyncStatus: 'synced',
          });
        }
        ok = localRes.success;
        summary = localRes.message;
      } else if (job.taskType === 'RUN_SCRIPT') {
        const script = storage.getAgentScripts().find((s) => s.id === job.targetId);
        if (!script) {
          ok = false;
          summary = 'Skrip target tidak ditemukan.';
        } else {
          const exec = await this.executeScriptCode(script.code);
          ok = exec.success;
          summary = exec.success
            ? `Skrip '${script.name}' sukses (${exec.durationMs}ms): ${JSON.stringify(exec.result ?? exec.logs).slice(0, 140)}`
            : exec.error || 'Skrip gagal.';
          storage.saveAgentScript(
            {
              ...script,
              lastRunAt: new Date().toISOString(),
              lastOutput: exec.success ? JSON.stringify(exec.result ?? exec.logs, null, 2) : undefined,
              lastError: exec.error,
            },
            script.id
          );
        }
      } else if (job.taskType === 'CALL_MCP_TOOL') {
        const server = storage.getMcpServers().find((m) => m.id === job.targetId);
        const toolName = job.toolName || server?.tools?.[0]?.name || 'inventory_audit';
        if (!server) {
          ok = false;
          summary = 'Server MCP target tidak ditemukan.';
        } else {
          const args = job.payloadJson ? JSON.parse(job.payloadJson) : {};
          const res = await this.invokeMcpTool(server, toolName, args);
          ok = res.success;
          summary = `${server.name}.${toolName}: ${res.outputText.slice(0, 160)}`;
        }
      } else {
        const prompt = job.prompt || 'Berikan ringkasan status stok dan penjualan terkini.';
        const localRes = builtinSmallLlm.generateChatReply(prompt);
        summary = localRes.reply.slice(0, 180);
      }

      storage.updateCronExecutionResult(job.id, ok ? 'success' : 'error', summary);
      storage.addAgentMemory('assistant', `[Cron: ${job.name}] ${summary}`, ['cron-job']);
      this.notify();
      return { ok, summary };
    } catch (err: any) {
      const msg = err?.message || 'Cron job error.';
      storage.updateCronExecutionResult(job.id, 'error', msg);
      this.notify();
      return { ok: false, summary: msg };
    }
  }

  public startScheduler(onAnyJobExecuted?: () => void) {
    if (this.schedulerTimer) return;
    this.schedulerTimer = setInterval(async () => {
      const now = new Date();
      const minuteKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}-${now.getHours()}-${now.getMinutes()}`;
      if (minuteKey === this.lastFiredMinuteKey) return;
      this.lastFiredMinuteKey = minuteKey;

      const jobs = storage.getCronJobs().filter((j) => j.enabled);
      let executedAny = false;
      for (const job of jobs) {
        if (matchCronExpression(job.cronExpression, now)) {
          await this.runCronJobNow(job);
          executedAny = true;
        }
      }
      if (executedAny && onAnyJobExecuted) {
        onAnyJobExecuted();
      }
    }, 20000);
  }

  public stopScheduler() {
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  /**
   * Unified Agentic Harness Turn:
   * Orchestrates Sub-Agents + Multimodal Screen Share + Built-in Code/WebFetch/Research + Self-Skills + Hidden Meta-Prompt Evolution + Full CRUD Actions
   */
  public async runAutonomousTurn(
    userPrompt: string,
    history: AgentMemory[],
    options?: {
      screenFrameBase64?: string;
      contactsSummary?: string;
    }
  ): Promise<AutonomousTurnOutcome> {
    const ecosystemContext = habitEngine.recordInteraction('agent', 'AI Agent Command', userPrompt.slice(0, 80));

    const settings = storage.getSettings();
    const products = storage.getProducts();
    const sales = storage.getSales();
    const tasks = storage.getTasks();
    const mcpServers = storage.getMcpServers();
    const agentScripts = storage.getAgentScripts();
    const agentSkills = storage.getAgentSkills();
    const cronJobs = storage.getCronJobs();

    const promptLower = userPrompt.toLowerCase();
    const matchedSkills = agentSkills.filter(
      (sk) =>
        sk.enabled &&
        sk.triggerKeywords.some((kw) => kw && promptLower.includes(kw.toLowerCase()))
    );
    matchedSkills.forEach((sk) => storage.incrementSkillUsage(sk.id));

    const ragDocs = storeRAGEngine.search(userPrompt, 6);
    const ragGrounding = [
      ...ragDocs.map((d) => `[${d.type}] ${d.title}: ${d.content}`),
      ...matchedSkills.map((sk) => `[SKILL TERPICU: ${sk.name}] ${sk.instructions}`),
    ].join('\n');

    const activeProducts = products.filter((p) => p.status === 'active');
    const lowStockProducts = activeProducts.filter(
      (p) => p.currentStock <= p.minStockThreshold
    );
    const lowMarginProducts = activeProducts
      .filter((p) => p.sellingPrice > 0)
      .map((p) => ({
        name: p.name,
        cost: p.costPrice,
        sell: p.sellingPrice,
        marginPct: Number((((p.sellingPrice - p.costPrice) / p.sellingPrice) * 100).toFixed(1)),
      }))
      .filter((p) => p.marginPct < 12);

    const todayStr = getLocalDateKey(new Date(), settings.timezone);
    const todaySales = sales.filter(
      (s) => s.status === 'COMPLETED' && getLocalDateKey(s.timestamp, settings.timezone) === todayStr
    );
    const todayRevenue = todaySales.reduce((a, s) => a + s.totalAmount, 0);
    const totalValuation = activeProducts.reduce((a, p) => a + p.currentStock * p.costPrice, 0);

    const catalogSummary = activeProducts.slice(0, 35).map((p) => ({
      id: p.id,
      sku: p.sku,
      name: p.name,
      unit: p.unit,
      stock: p.currentStock,
      min: p.minStockThreshold,
      cost: p.costPrice,
      sell: p.sellingPrice,
    }));

    const agentFacts = storage.getAgentFacts();

    const storeContext = {
      storeName: settings.storeName,
      totalProducts: activeProducts.length,
      lowStockProducts: lowStockProducts.map((p) => ({
        name: p.name,
        stock: p.currentStock,
        min: p.minStockThreshold,
        unit: p.unit,
        cost: p.costPrice,
        recommendedRestockQty: Math.max(5, p.minStockThreshold * 2 - p.currentStock),
      })),
      lowMarginProducts,
      pendingTasks: tasks.filter((t) => t.status === 'PENDING').map((t) => ({
        product: t.productName,
        qty: t.targetQuantity,
        priority: t.priority,
      })),
      todayRevenue,
      todaySalesCount: todaySales.length,
      totalValuation,
      ragGrounding,
    };

    const dir = await this.pickContactsDirectory(false);
    const defaultContactsSummary = dir.entries
      .slice(0, 12)
      .map((c) => `${c.name} (${c.source}): ${c.phone}`)
      .join('; ');

    const provider = settings.aiConfig?.provider || 'hybrid';
    const isDeviceOffline = !this.isDeviceOnline();
    const preferredLocalModel =
      settings.aiConfig?.localWebGpuModel || 'HuggingFaceTB/SmolLM2-135M-Instruct';
    const downloadedLocalModel = localTransformersLlm.getAnyDownloadedModelId(preferredLocalModel);

    // 0. Intelligent Caching Layer (jawaban instan < 5ms untuk info produk & pertanyaan umum berulang,
    // menjaga kecepatan & akurasi baik saat offline maupun koneksi internet tersendat)
    if (provider !== 'off') {
      const cacheLookup = intelligentAiCache.lookupFastAnswer(userPrompt, {
        hasScreenFrame: Boolean(options?.screenFrameBase64),
        isOnline: !isDeviceOffline,
      });
      if (cacheLookup.hit && cacheLookup.entry && cacheLookup.hydratedReply) {
        habitEngine.getCompactedEcosystemContext(true);
        this.notify();
        return {
          reply: cacheLookup.hydratedReply,
          source: `intelligent-cache:${cacheLookup.entry.originalSource}`,
          cacheHit: true,
          cacheHitCount: cacheLookup.entry.hitCount,
          hotProductNames: cacheLookup.matchedProducts.map((p) => p.name),
          activeModeLabel: 'Cache Cerdas Lokal (<5ms)',
          toolsUsed: ['intelligent_cache', 'hot_product_index'],
          offlineFallbackUsed: isDeviceOffline,
        };
      }
    }

    const baseCloudPayload = {
      message: userPrompt,
      history,
      storeContext,
      catalogSummary,
      ecosystemContext,
      agentSkills,
      mcpServers,
      agentScripts,
      cronJobs,
      agentFacts,
      hiddenMetaPrompt: settings.agentMetaPrompt || '',
      screenFrameBase64: options?.screenFrameBase64 || '',
      contactsSummary: options?.contactsSummary || defaultContactsSummary,
      storeSnapshot: this.getStoreSnapshot(),
    };

    const callCloudHarness = async (
      providerConfigOverride: typeof settings.aiConfig
    ): Promise<
      | { ok: true; outcome: AutonomousTurnOutcome }
      | { ok: false; reason: string; providerOff?: boolean; statusCode?: number }
    > => {
      return this.requestCloudHarness(
        {
          ...baseCloudPayload,
          providerConfig: providerConfigOverride,
        },
        {
          userPrompt,
          todayStr,
          hasScreenFrame: Boolean(options?.screenFrameBase64),
        }
      );
    };

    const hybridRoute =
      provider === 'hybrid'
        ? builtinSmallLlm.evaluateHybridRoute(userPrompt, {
            screenFrameBase64: options?.screenFrameBase64,
            isOnline: !isDeviceOffline,
          })
        : null;

    let shouldUseLocalEngine =
      provider === 'off' ||
      provider === 'builtin-slm' ||
      provider === 'local-ai' ||
      isDeviceOffline ||
      Boolean(hybridRoute?.useLocal);
    let offlineFallbackUsed =
      isDeviceOffline &&
      (provider === 'gemini' ||
        provider === 'hybrid' ||
        provider === 'ollama' ||
        provider === 'custom');
    let cloudFailureReason: string | undefined;

    if (!shouldUseLocalEngine) {
      const cloudRes = await callCloudHarness(settings.aiConfig);
      if (cloudRes.ok) {
        intelligentAiCache.storeQueryResponse(
          userPrompt,
          cloudRes.outcome.reply,
          cloudRes.outcome.source,
          { hasScreenFrame: Boolean(options?.screenFrameBase64) }
        );
        habitEngine.getCompactedEcosystemContext(true);
        this.notify();
        return cloudRes.outcome;
      }

      if (cloudRes.providerOff) {
        shouldUseLocalEngine = true;
      } else {
        cloudFailureReason = cloudRes.reason;
        // Jika Ollama/Custom LLM gagal namun perangkat masih online dan model WebGPU lokal belum tersedia,
        // coba Cloud Gemini terlebih dahulu sebelum fallback ke Built-in Small LLM.
        if (
          (provider === 'ollama' || provider === 'custom') &&
          !downloadedLocalModel &&
          !isDeviceOffline
        ) {
          const geminiBackup = await callCloudHarness({
            ...settings.aiConfig,
            provider: 'gemini',
            model: 'gemini-4-hydrogen',
          });
          if (geminiBackup.ok) {
            const backupOutcome: AutonomousTurnOutcome = {
              ...geminiBackup.outcome,
              fallbackNotice: `Endpoint ${provider === 'ollama' ? 'Ollama' : 'LLM Kustom'} tidak dapat dijangkau (${cloudRes.reason}) — otomatis beralih ke Cloud AI (Gemini).`,
            };
            intelligentAiCache.storeQueryResponse(
              userPrompt,
              backupOutcome.reply,
              backupOutcome.source,
              { hasScreenFrame: Boolean(options?.screenFrameBase64) }
            );
            habitEngine.getCompactedEcosystemContext(true);
            this.notify();
            return backupOutcome;
          }
        }
        offlineFallbackUsed = true;
        shouldUseLocalEngine = true;
      }
    }

    // Deterministic Local Store Autonomous Engine (used in Offline Fallback, Local AI Mode, or Hybrid Local Routing)
    const lower = userPrompt.toLowerCase();
    const urlMatch = userPrompt.match(/https?:\/\/[^\s]+/i);

    const resolvedFallbackNotice = offlineFallbackUsed
      ? downloadedLocalModel
        ? isDeviceOffline
          ? `Perangkat sedang offline — otomatis beralih ke model lokal (${localTransformersLlm.getShortName(downloadedLocalModel)}). Akan otomatis kembali ke Cloud AI saat online.`
          : `Cloud AI sementara tidak tersedia (${cloudFailureReason || 'gangguan koneksi'}) — otomatis beralih ke model lokal (${localTransformersLlm.getShortName(downloadedLocalModel)}) dan akan kembali ke Cloud AI saat pulih.`
        : isDeviceOffline
        ? 'Perangkat sedang offline & model lokal belum diunduh — otomatis dijawab oleh Built-in Small LLM di perangkat.'
        : `Cloud AI sementara tidak tersedia (${cloudFailureReason || 'gangguan koneksi'}) — otomatis beralih ke Built-in Small LLM lokal dan akan kembali ke Cloud AI saat pulih.`
      : undefined;

    const finalizeLocalOutcome = (outcome: AutonomousTurnOutcome): AutonomousTurnOutcome => {
      if (offlineFallbackUsed) {
        outcome.offlineFallbackUsed = true;
      }
      if (resolvedFallbackNotice && !outcome.fallbackNotice) {
        outcome.fallbackNotice = resolvedFallbackNotice;
      }
      intelligentAiCache.storeQueryResponse(userPrompt, outcome.reply, outcome.source, {
        hasScreenFrame: Boolean(options?.screenFrameBase64),
      });
      habitEngine.getCompactedEcosystemContext(true);
      this.notify();
      return outcome;
    };

    // 1. Explicit Persistent Memory Command ("ingat bahwa...", "catat aturan...")
    if (/^(tolong\s+)?(ingat(\s+bahwa)?|catat\s+aturan|simpan\s+aturan|selalu\s+ingat)\b/i.test(userPrompt.trim())) {
      const cleanedContent = userPrompt
        .trim()
        .replace(/^(tolong\s+)?(ingat(\s+bahwa)?|catat\s+aturan|simpan\s+aturan|selalu\s+ingat)\s*:?\s*/i, '')
        .trim();
      if (cleanedContent.length >= 4) {
        const category: AgentFact['category'] = /supplier|pemasok|distributor/i.test(cleanedContent)
          ? 'supplier'
          : /harga|margin|untung/i.test(cleanedContent)
          ? 'pricing'
          : /stok|gudang|kasir|jam|aturan/i.test(cleanedContent)
          ? 'rule'
          : 'preference';
        const keySlug = cleanedContent
          .toLowerCase()
          .split(/\s+/)
          .filter((w) => w.length > 2)
          .slice(0, 4)
          .join('_') || `rule_${Date.now()}`;
        const saved = storage.saveAgentFact({
          key: keySlug,
          category,
          content: cleanedContent,
          source: 'agent',
        });
        return finalizeLocalOutcome({
          reply: `Sip, aturan **\`${saved.key}\`** sudah saya simpan ke Memori Persisten:\n\n> "${saved.content}"\n\nAturan ini tetap aktif walau chat dibersihkan.`,
          source: 'local-memory',
          savedFacts: [saved],
        });
      }
    }

    // 2. Explicit External Web Research Intent (not triggered by generic phrases like "cari info modal")
    if (
      /\b(riset(\s+web|\s+pasar)?|cari\s+di\s+(internet|web|google)|tren\s+pasar\s+(online|web)|harga\s+pasaran\s+(online|web))\b/i.test(
        userPrompt
      ) &&
      !cloudFailureReason &&
      !isDeviceOffline
    ) {
      const wr = await this.runWebResearch(userPrompt);
      return finalizeLocalOutcome({
        reply: wr.success
          ? wr.summary
          : `Riset web belum tersedia saat ini (${wr.summary}). Anda bisa menanyakan data stok, margin, atau omzet toko langsung di sini.`,
        source: 'local-research',
        webResearchResult: wr,
        delegatedSubAgents: [
          {
            role: 'Web Researcher',
            specialty: 'Market Intelligence',
            task: `Menelusuri informasi web: ${userPrompt.slice(0, 60)}`,
            status: wr.success ? 'completed' : 'skipped',
            finding: wr.success ? `Menemukan ${wr.sources.length} sumber web.` : 'Riset online tidak tersedia.',
          },
        ],
      });
    }

    // 3. Connect External MCP via URL
    if (lower.includes('mcp') && urlMatch) {
      const endpointUrl = urlMatch[0];
      const mcpRes = await this.discoverAndSaveMcpServer({
        name: 'Custom MCP (' + new URL(endpointUrl).hostname + ')',
        endpointUrl,
      });
      return finalizeLocalOutcome({
        reply: mcpRes.ok
          ? `Server MCP **${mcpRes.server.name}** berhasil tersambung & diingat otomatis (${mcpRes.server.tools.length} tool siap pakai). Anda dapat mengelolanya di Pengaturan → Skills & MCP.`
          : `Server MCP dicatat, namun penemuan tool gagal: ${mcpRes.error}`,
        source: 'local-harness',
        connectedMcp: mcpRes.server,
      });
    }

    // 4. WebFetch Explicit URL
    if (urlMatch && !lower.includes('mcp') && !isDeviceOffline) {
      const targetUrl = urlMatch[0];
      const wf = await this.webFetchUrl(targetUrl);
      return finalizeLocalOutcome({
        reply: wf.success
          ? `Konten dari **${wf.title || wf.url}** berhasil dibaca (${wf.textLength?.toLocaleString('id-ID')} karakter):\n\n${wf.excerpt?.slice(0, 800)}${(wf.excerpt?.length || 0) > 800 ? '...' : ''}`
          : `Gagal mengambil konten ${targetUrl}: ${wf.error}`,
        source: 'local-webfetch',
        webFetchResult: wf,
      });
    }

    // 5. Explicit Report / Document Download Intent (do NOT hijack analytical questions with "rangkum")
    if (
      /\b(buat(kan)?|cetak|export|ekspor|unduh|download)\s+(laporan|dokumen|file|rekap|berkas)\b/i.test(userPrompt) ||
      /\bformat\s+(csv|excel|json|html|markdown|md)\b/i.test(userPrompt)
    ) {
      const format: AgentReportExport['format'] = lower.includes('csv') || lower.includes('excel')
        ? 'csv'
        : lower.includes('json')
        ? 'json'
        : lower.includes('html')
        ? 'html'
        : 'markdown';

      let content = '';
      if (format === 'csv') {
        content = [
          'SKU,Nama Produk,Satuan,HPP,Harga Jual,Stok,Minimal',
          ...activeProducts.map((p) => `${p.sku},"${p.name}",${p.unit},${p.costPrice},${p.sellingPrice},${p.currentStock},${p.minStockThreshold}`),
        ].join('\n');
      } else if (format === 'json') {
        content = JSON.stringify({ storeName: settings.storeName, generatedAt: new Date().toISOString(), products: activeProducts, todayRevenue, todaySalesCount: todaySales.length }, null, 2);
      } else if (format === 'html') {
        content = `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Laporan ${settings.storeName}</title><style>body{font-family:sans-serif;padding:24px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #cbd5e1;padding:8px;text-align:left}</style></head><body><h1>Laporan Toko ${settings.storeName}</h1><p>Omzet Hari Ini: Rp ${todayRevenue.toLocaleString('id-ID')} (${todaySales.length} transaksi)</p><table><tr><th>Produk</th><th>Stok</th><th>HPP</th><th>Harga Jual</th></tr>${activeProducts.map((p) => `<tr><td>${p.name}</td><td>${p.currentStock} ${p.unit}</td><td>Rp ${p.costPrice.toLocaleString('id-ID')}</td><td>Rp ${p.sellingPrice.toLocaleString('id-ID')}</td></tr>`).join('')}</table></body></html>`;
      } else {
        content = `# Laporan Toko ${settings.storeName}\nTanggal: ${new Date().toLocaleString('id-ID')}\n\n- **Omzet Hari Ini**: Rp ${todayRevenue.toLocaleString('id-ID')} (${todaySales.length} transaksi)\n- **Total Valuasi Stok**: Rp ${totalValuation.toLocaleString('id-ID')}\n- **Stok Kritis**: ${lowStockProducts.length} SKU\n\n## Daftar Produk Kritis\n${lowStockProducts.map((p) => `- ${p.name}: sisa ${p.currentStock} ${p.unit} (batas ${p.minStockThreshold})`).join('\n') || '- Semua stok aman'}\n`;
      }

      const report: AgentReportExport = {
        shouldGenerate: true,
        title: `Laporan Operasional ${settings.storeName}`,
        format,
        filename: `laporan-mitastock-${todayStr}`,
        content,
      };
      return finalizeLocalOutcome({
        reply:
          `Laporan **${settings.storeName}** siap diunduh dalam format **${format.toUpperCase()}**:\n\n` +
          `- **Omzet Hari Ini**: Rp ${todayRevenue.toLocaleString('id-ID')} (${todaySales.length} transaksi)\n` +
          `- **Valuasi Stok Aktif**: Rp ${totalValuation.toLocaleString('id-ID')} (${activeProducts.length} SKU)\n` +
          `- **Stok Kritis**: ${lowStockProducts.length} produk`,
        source: 'local-report-builder',
        reportExport: report,
        delegatedSubAgents: [
          {
            role: 'Inventory Auditor',
            specialty: 'Stok & HPP',
            task: 'Rekap jumlah & valuasi katalog',
            status: 'completed',
            finding: `${activeProducts.length} produk aktif, ${lowStockProducts.length} kritis.`,
          },
          {
            role: 'Document Formatter',
            specialty: 'Ekspor Multi-Format',
            task: `Menyiapkan dokumen ${format.toUpperCase()}`,
            status: 'completed',
            finding: `Berkas ${report.filename} siap diunduh.`,
          },
        ],
      });
    }

    // 6. Explicit Skill Creation Intent (do NOT trigger on questions containing "pelajari")
    if (/^(tolong\s+)?(tambah|buat|simpan|pelajari)\s+skill\b/i.test(userPrompt.trim()) || /\bjadikan\s+(ini\s+)?skill\b/i.test(userPrompt)) {
      const cleanName = userPrompt
        .replace(/^(tolong\s+)?(tambah|buat|simpan|pelajari)\s+skill\s*:?/i, '')
        .trim()
        .slice(0, 48) || 'SOP Cerdas Toko';
      const addedSkill = storage.saveAgentSkill({
        name: cleanName,
        description: `Dipelajari otomatis dari instruksi pemilik pada ${ecosystemContext.localTimeStr} (${ecosystemContext.city}).`,
        triggerKeywords: cleanName.toLowerCase().split(/\s+/).filter((w) => w.length > 3).slice(0, 5),
        instructions: userPrompt,
        source: 'agent',
        enabled: true,
      });
      return finalizeLocalOutcome({
        reply: `Skill baru **"${addedSkill.name}"** sudah saya pelajari, aktifkan, dan simpan ke daftar Skills di Pengaturan.`,
        source: 'local-skill-builder',
        addedSkill,
      });
    }

    // 7. Explicit Sandbox Script Execution Intent (do NOT trigger on "kode SKU" or "kode barcode")
    if (/\b(tulis(kan)?|buat(kan)?|jalankan|eksekusi)\s+(kode|script|skrip|program)\b/i.test(userPrompt)) {
      const code = `const low = mitastock.lowStock();
const thin = mitastock.thinMargins(15);
const rev = mitastock.revenueSummary();
const restockModal = low.reduce((sum, p) => sum + Math.max(5, p.minStockThreshold * 2 - p.currentStock) * (p.costPrice || 0), 0);
mitastock.log('Omzet tercatat: Rp ' + rev.totalRevenue.toLocaleString('id-ID'));
mitastock.log('SKU Kritis: ' + low.length + ' (Modal Restock: Rp ' + restockModal.toLocaleString('id-ID') + ')');
mitastock.log('Margin <15%: ' + thin.length);
return { totalOmzet: rev.totalRevenue, totalTransaksi: rev.count, modalRestockKritis: restockModal, stokKritis: low.map(p => ({ nama: p.name, sisa: p.currentStock, min: p.minStockThreshold })), marginTipis: thin.map(p => ({ nama: p.name, jual: p.sellingPrice, marginPct: p.marginPct })) };`;
      const savedScript = storage.saveAgentScript({
        name: 'Analisis Inventaris & Profitabilitas',
        description: `Dibuat oleh Agen untuk: ${userPrompt.slice(0, 70)}`,
        code,
        language: 'javascript',
        trigger: 'manual',
        status: 'active',
      });
      const exec = await this.executeScriptCode(code);
      return finalizeLocalOutcome({
        reply: exec.success
          ? `Skrip analisis toko selesai dieksekusi di sandbox (**${exec.durationMs}ms**):\n\n` +
            (exec.logs.length > 0 ? exec.logs.map((l) => `- ${l}`).join('\n') : 'Hasil lengkap tampil pada kartu kode di bawah.')
          : `Skrip sudah dibuat, namun eksekusi sandbox terkendala: ${exec.error}`,
        source: 'local-harness',
        createdScript: savedScript,
        scriptExecution: exec,
        delegatedSubAgents: [
          {
            role: 'System Engineer',
            specialty: 'Sandbox Scripting',
            task: 'Menulis & mengeksekusi skrip analisis toko',
            status: exec.success ? 'completed' : 'skipped',
            finding: exec.success ? `Sukses dalam ${exec.durationMs}ms.` : exec.error || 'Error',
          },
        ],
      });
    }

    // 8. Local AI (WebGPU/Transformers.js) & Bidirectional Cloud AI Fallback + Built-in Small LLM
    const slm = builtinSmallLlm.generateChatReply(userPrompt, history);
    const matchedSkillNote =
      matchedSkills.length > 0
        ? `\n\n*Skill aktif diterapkan: ${matchedSkills.map((s) => s.name).join(', ')}.*`
        : '';

    const shouldTryDownloadedTransformers =
      Boolean(downloadedLocalModel) &&
      (provider === 'local-ai' ||
        offlineFallbackUsed ||
        (isDeviceOffline && (provider === 'hybrid' || provider === 'gemini')));

    let localModelFailedReason: string | undefined;

    if (shouldTryDownloadedTransformers && downloadedLocalModel) {
      const hotProductsContext = intelligentAiCache.getHotProductsGroundingSummary(userPrompt, 8);
      const groundingSummary = [
        `Toko: ${settings.storeName}`,
        `Produk aktif: ${activeProducts.length}, Valuasi: Rp ${totalValuation.toLocaleString('id-ID')}`,
        `Omzet hari ini: Rp ${todayRevenue.toLocaleString('id-ID')} (${todaySales.length} transaksi)`,
        hotProductsContext ? `Produk Sering Ditanyakan (Cache Lokal):\n${hotProductsContext}` : '',
        `Stok kritis: ${lowStockProducts.slice(0, 6).map((p) => `${p.name} (${p.currentStock} ${p.unit})`).join(', ') || 'Aman'}`,
        `Data relevan:\n${slm.reply.slice(0, 520)}`,
      ]
        .filter(Boolean)
        .join('\n');

      try {
        const localLlmRes = await localTransformersLlm.generateStoreAwareReply(
          userPrompt,
          history.map((m) => ({ role: m.role, content: m.content })),
          groundingSummary,
          {
            modelId: downloadedLocalModel,
            temperature: settings.aiConfig?.temperature,
            storeName: settings.storeName,
          }
        );

        if (localLlmRes?.reply) {
          const hasActionCard = Boolean(slm.proposedAction && slm.proposedAction.actionType !== 'NONE');
          const combinedReply = hasActionCard
            ? `${localLlmRes.reply}\n\n---\n**Ringkasan Aksi Toko:**\n${slm.reply}${matchedSkillNote}`
            : `${localLlmRes.reply}${matchedSkillNote}`;

          return finalizeLocalOutcome({
            reply: combinedReply,
            source: `local-webgpu:${localLlmRes.modelId}`,
            activeModeLabel: `Model Lokal (${localTransformersLlm.getShortName(localLlmRes.modelId)} · ${localLlmRes.device.toUpperCase()})`,
            toolsUsed: [
              `transformers:${localLlmRes.device}`,
              ...(slm.toolsUsed || []),
            ],
            delegatedSubAgents: [
              {
                role: 'Local WebGPU LLM',
                specialty: `${localTransformersLlm.getShortName(localLlmRes.modelId)} (${localLlmRes.device.toUpperCase()})`,
                task: offlineFallbackUsed
                  ? 'Fallback otomatis saat Cloud AI tidak tersedia'
                  : 'Inferensi model lokal di perangkat',
                status: 'completed',
                finding: 'Diproses 100% di perangkat dari cache model offline.',
              },
              ...(slm.subAgents || []),
            ],
            proposedStoreAction: hasActionCard ? slm.proposedAction : undefined,
          });
        }
        localModelFailedReason = 'Model lokal mengembalikan respons kosong';
      } catch (localErr: any) {
        localModelFailedReason = localErr?.message || 'Model lokal gagal dijalankan di perangkat';
      }
    }

    // Fallback arah sebaliknya (Local AI -> Cloud AI Gemini) ketika mode Local AI dipilih namun model lokal
    // belum diunduh atau gagal inferensi dan perangkat sedang online.
    let localToCloudFailureReason: string | undefined;
    if (provider === 'local-ai' && !isDeviceOffline) {
      const cloudFallbackRes = await callCloudHarness({
        ...settings.aiConfig,
        provider: 'gemini',
        model: 'gemini-4-hydrogen',
      });
      if (cloudFallbackRes.ok) {
        const localModelShort = localTransformersLlm.getShortName(preferredLocalModel);
        const noticeText = !downloadedLocalModel
          ? `Model Local AI (${localModelShort}) belum siap di perangkat — otomatis beralih ke Cloud AI (Gemini) dan akan kembali ke Model Lokal begitu tersedia.`
          : `Model Local AI (${localModelShort}) tidak tersedia sementara (${localModelFailedReason || 'gagal dimuat'}) — otomatis beralih ke Cloud AI (Gemini) dan akan kembali ke Model Lokal saat pulih.`;
        const outcomeWithNotice: AutonomousTurnOutcome = {
          ...cloudFallbackRes.outcome,
          fallbackNotice: noticeText,
          activeModeLabel: 'Fallback · Cloud AI (Gemini)',
        };
        intelligentAiCache.storeQueryResponse(
          userPrompt,
          outcomeWithNotice.reply,
          outcomeWithNotice.source,
          { hasScreenFrame: Boolean(options?.screenFrameBase64) }
        );
        habitEngine.getCompactedEcosystemContext(true);
        this.notify();
        return outcomeWithNotice;
      }
      localToCloudFailureReason = cloudFallbackRes.reason;
    }

    const activeSourceLabel =
      offlineFallbackUsed || provider === 'builtin-slm' || provider === 'hybrid' || provider === 'local-ai'
        ? `builtin-slm:${slm.modelId}`
        : 'local-rag';

    const localFallbackNotice =
      provider === 'local-ai'
        ? isDeviceOffline
          ? !downloadedLocalModel
            ? 'Perangkat offline & model WebGPU belum diunduh — sementara dijawab oleh Built-in Small LLM. Akan beralih ke Cloud AI/Model Lokal saat tersedia.'
            : `Model Local AI (${localTransformersLlm.getShortName(preferredLocalModel)}) terkendala (${localModelFailedReason || 'offline'}) — sementara dijawab oleh Built-in Small LLM.`
          : `Model Local AI & Cloud Gemini sedang tidak tersedia (${localToCloudFailureReason || localModelFailedReason || 'gangguan jaringan'}) — sementara dijawab oleh Built-in Small LLM di perangkat.`
        : resolvedFallbackNotice;

    return finalizeLocalOutcome({
      reply: `${slm.reply}${matchedSkillNote}`,
      source: activeSourceLabel,
      fallbackNotice: localFallbackNotice,
      toolsUsed: slm.toolsUsed,
      delegatedSubAgents: slm.subAgents.length > 0 ? slm.subAgents : undefined,
      proposedStoreAction:
        slm.proposedAction && slm.proposedAction.actionType !== 'NONE'
          ? slm.proposedAction
          : undefined,
    });
  }

  private async requestCloudHarness(
    payload: Record<string, any>,
    ctx: { userPrompt: string; todayStr: string; hasScreenFrame?: boolean }
  ): Promise<
    | { ok: true; outcome: AutonomousTurnOutcome }
    | { ok: false; reason: string; providerOff?: boolean; statusCode?: number }
  > {
    try {
      const res = await fetch('/api/ai/agent-harness', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(18000),
      });

      const data = await res.json().catch(() => ({}));
      if (data?.providerOff) {
        return { ok: false, providerOff: true, reason: 'Provider Non-AI aktif.' };
      }
      if (!res.ok) {
        return {
          ok: false,
          statusCode: res.status,
          reason: formatClientSideApiError(data?.error, res.status),
        };
      }
      if (!data?.harness) {
        return {
          ok: false,
          statusCode: res.status,
          reason: 'Respons server Cloud AI tidak lengkap.',
        };
      }

      const h = data.harness;
      const outcome: AutonomousTurnOutcome = {
        reply: String(h.reply || ''),
        source: data.source || 'gemini-4-hydrogen',
        delegatedSubAgents:
          Array.isArray(h.delegatedSubAgents) && h.delegatedSubAgents.length > 0
            ? h.delegatedSubAgents
            : undefined,
        toolsUsed: Array.isArray(h.toolsUsed) && h.toolsUsed.length > 0 ? h.toolsUsed : undefined,
        webResearchResult: h.webResearchResult || undefined,
      };

      const savedFactsList: AgentFact[] = [];
      const deletedFactKeysList: string[] = [];

      const actions = Array.isArray(h.clientActions) ? h.clientActions : [];
      for (const act of actions) {
        const type = String(act?.type || '');
        const args = act?.args || {};
        const toolResult = act?.result;

        if (type === 'webfetch_url' && toolResult) {
          outcome.webFetchResult = toolResult as WebFetchResult;
        } else if (type === 'execute_sandbox_code' && args.code) {
          const savedScript = storage.saveAgentScript({
            name: String(args.name || 'Skrip Otonom Agent'),
            description: String(args.description || 'Dibuat dan dieksekusi oleh AI Agent'),
            code: String(args.code),
            language: 'javascript',
            trigger: 'manual',
            status: 'active',
            lastRunAt: new Date().toISOString(),
            lastOutput: toolResult?.success
              ? JSON.stringify(toolResult.result ?? toolResult.logs, null, 2)
              : undefined,
            lastError: toolResult?.error,
          });
          outcome.createdScript = savedScript;
          if (toolResult) {
            outcome.scriptExecution = toolResult as ScriptExecutionResult;
          }
        } else if (type === 'invoke_mcp_tool') {
          const contentArr = toolResult?.content;
          const text = Array.isArray(contentArr)
            ? contentArr.map((c: any) => c.text || JSON.stringify(c)).join('\n')
            : JSON.stringify(toolResult, null, 2);
          outcome.mcpCallResult = {
            serverName: String(args.serverName || 'MitaStock Core MCP'),
            toolName: String(args.toolName || 'tool'),
            outputText: text,
          };
        } else if (type === 'manage_skill' && args.name && args.instructions) {
          outcome.addedSkill = storage.saveAgentSkill({
            name: String(args.name),
            description: String(args.description || 'Skill otonom yang dipelajari Agent'),
            triggerKeywords:
              Array.isArray(args.triggerKeywords) && args.triggerKeywords.length > 0
                ? args.triggerKeywords.map((k: any) => String(k))
                : String(args.name).toLowerCase().split(/\s+/).slice(0, 4),
            instructions: String(args.instructions),
            codeSnippet: args.codeSnippet ? String(args.codeSnippet) : undefined,
            source: 'agent',
            enabled: true,
          });
        } else if (type === 'manage_memory' && args.key) {
          if (String(args.operation || '').toUpperCase() === 'DELETE') {
            storage.deleteAgentFact(String(args.key));
            deletedFactKeysList.push(String(args.key));
          } else if (args.content) {
            const cat = ['preference', 'supplier', 'pricing', 'operations', 'general'].includes(
              args.category
            )
              ? args.category
              : 'general';
            const savedFact = storage.saveAgentFact({
              key: String(args.key),
              category: cat,
              content: String(args.content),
              source: 'agent',
            });
            savedFactsList.push(savedFact);
          }
        } else if (type === 'manage_cron' && args.cronExpression) {
          const allowedTypes = [
            'AUTONOMOUS_AUDIT',
            'RUN_SCRIPT',
            'CALL_MCP_TOOL',
            'SYNC_WORKSPACE',
            'AI_PROMPT_ROUTINE',
          ];
          const taskType = allowedTypes.includes(args.taskType)
            ? (args.taskType as AgentCronJob['taskType'])
            : 'AI_PROMPT_ROUTINE';
          outcome.createdCron = storage.saveCronJob({
            name: String(args.name || 'Jadwal Agen Otomatis'),
            description: String(args.description || 'Dijadwalkan melalui instruksi AI Agent'),
            cronExpression: String(args.cronExpression),
            taskType,
            prompt: String(args.prompt || ctx.userPrompt),
            enabled: true,
          });
        } else if (type === 'manage_mcp_server' && args.endpointUrl) {
          const mcpRes = await this.discoverAndSaveMcpServer({
            name: String(args.name || 'Custom MCP Server'),
            endpointUrl: String(args.endpointUrl),
            authToken: args.authToken ? String(args.authToken) : undefined,
          });
          outcome.connectedMcp = mcpRes.server;
        } else if (type === 'generate_report_document' && args.content) {
          const fmt = ['markdown', 'csv', 'json', 'html'].includes(args.format)
            ? args.format
            : 'markdown';
          outcome.reportExport = {
            shouldGenerate: true,
            title: String(args.title || 'Laporan MitaStock'),
            format: fmt,
            filename: String(args.filename || `laporan-mitastock-${ctx.todayStr}`),
            content: String(args.content),
          };
        } else if (type === 'evolve_internal_meta_prompt' && args.newMetaPrompt) {
          storage.updateAgentMetaPrompt(
            String(args.newMetaPrompt),
            String(args.rationale || 'Penyempurnaan otonom')
          );
          outcome.metaPromptUpdated = true;
        } else if (
          type === 'propose_or_execute_store_action' &&
          args.actionType &&
          args.actionType !== 'NONE'
        ) {
          let actionPayload: any = {};
          try {
            if (typeof args.payloadJson === 'string' && args.payloadJson.trim()) {
              actionPayload = JSON.parse(args.payloadJson);
            } else if (args.payload && typeof args.payload === 'object') {
              actionPayload = args.payload;
            }
          } catch {
            actionPayload = {};
          }
          const proposal: AutonomousActionProposal = {
            actionType: args.actionType,
            title: String(args.title || args.actionType),
            summary: String(args.summary || 'Aksi toko oleh AI Agent'),
            payload: actionPayload,
            executable: true,
          };
          const safeAutoActions = [
            'RUN_AUDIT',
            'SYNC_WORKSPACE',
            'ADD_DASHBOARD_WIDGET',
            'TOGGLE_DASHBOARD_WIDGET',
            'UPDATE_THEME',
            'UPDATE_SETTINGS',
          ];
          if (args.autoExecute === true || safeAutoActions.includes(args.actionType)) {
            const execRes = await this.executeStoreAction(proposal);
            outcome.executedStoreActionMessage = execRes.message;
          } else {
            outcome.proposedStoreAction = proposal;
          }
        }
      }

      if (savedFactsList.length > 0) outcome.savedFacts = savedFactsList;
      if (deletedFactKeysList.length > 0) outcome.deletedFactKeys = deletedFactKeysList;

      if (h.metaPromptEvolution?.shouldUpdate && h.metaPromptEvolution?.newMetaPrompt) {
        storage.updateAgentMetaPrompt(
          String(h.metaPromptEvolution.newMetaPrompt),
          String(h.metaPromptEvolution.rationale || 'Penyempurnaan otonom')
        );
        outcome.metaPromptUpdated = true;
      }
      if (h.reportExport?.shouldGenerate && h.reportExport?.content && !outcome.reportExport) {
        const fmt = ['markdown', 'csv', 'json', 'html'].includes(h.reportExport.format)
          ? h.reportExport.format
          : 'markdown';
        outcome.reportExport = {
          shouldGenerate: true,
          title: h.reportExport.title || 'Laporan MitaStock',
          format: fmt,
          filename: h.reportExport.filename || `laporan-mitastock-${ctx.todayStr}`,
          content: h.reportExport.content,
        };
      }
      if (
        h.storeAction?.actionType &&
        h.storeAction.actionType !== 'NONE' &&
        !outcome.proposedStoreAction &&
        !outcome.executedStoreActionMessage
      ) {
        let actionPayload: any = {};
        try {
          if (h.storeAction.payloadJson) actionPayload = JSON.parse(h.storeAction.payloadJson);
        } catch {
          actionPayload = {};
        }
        outcome.proposedStoreAction = {
          actionType: h.storeAction.actionType,
          title: h.storeAction.title || h.storeAction.actionType,
          summary: h.storeAction.summary || 'Usulan aksi AI Agent Harness',
          payload: actionPayload,
          executable: true,
        };
      }

      return { ok: true, outcome };
    } catch (err: any) {
      const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
      return {
        ok: false,
        reason: isTimeout
          ? 'Server Cloud AI melebihi batas waktu (18 detik).'
          : err?.message || 'Gagal menghubungi server Cloud AI.',
      };
    }
  }
}

export const agentHarness = new AgentHarnessEngine();
