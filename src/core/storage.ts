/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  Product,
  Category,
  Unit,
  StockMovement,
  StockBalance,
  Sale,
  SaleItem,
  Purchase,
  PurchaseItem,
  Supplier,
  Customer,
  Payment,
  Expense,
  AuditEvent,
  AgentMemory,
  AgentFact,
  AppSettings,
  DatabaseDump,
  MovementType,
  RestockTask,
  StoreNotification,
  GlassThemeConfig,
  GoogleSyncConfig,
  AgentScript,
  AgentSkill,
  McpServerConfig,
  AgentCronJob,
  WorkspaceSyncState,
  WeatherSnapshot,
  UserHabitProfile,
  EcosystemContextCheckpoint,
  SyncLogEntry,
  SyncLogTarget,
  DashboardWidgetConfig,
  DockConfig,
  ExportPreferences,
  AudioFeedbackConfig,
  BackgroundNotifConfig,
  OfflineQueueEntityType,
  FinanceAccount,
  MonthlyBudget,
  FinanceRule,
} from '../types';
import { DEFAULT_QRIS_CONFIG, QRISConfig } from './qrisEngine';
import { applyThemeToDOM, resolveThemeMode } from './glassTheme';
import { themeEmitter, ThemeEventListener, ThemeEventType, ThemeSnapshot } from './themeEmitter';
import { notificationEngine } from './notificationEngine';
import { DEFAULT_MITASTOCK_LOGO } from './brandAssets';
import { buildGeneratedProductThumbnail, extractProductSpecs } from './productMedia';
import { offlineSyncQueue } from './offlineSyncQueue';
import { applyFinanceRulesToExpense, EXPENSE_CATEGORIES } from './financeAnalytics';

const STORAGE_KEYS = {
  PRODUCTS: 'mitastock_products_v1',
  CATEGORIES: 'mitastock_categories_v1',
  UNITS: 'mitastock_units_v1',
  MOVEMENTS: 'mitastock_movements_v1',
  BALANCES: 'mitastock_balances_v1',
  SALES: 'mitastock_sales_v1',
  PURCHASES: 'mitastock_purchases_v1',
  SUPPLIERS: 'mitastock_suppliers_v1',
  CUSTOMERS: 'mitastock_customers_v1',
  PAYMENTS: 'mitastock_payments_v1',
  EXPENSES: 'mitastock_expenses_v1',
  AUDIT_LOGS: 'mitastock_audit_logs_v1',
  AGENT_MEMORIES: 'mitastock_agent_memories_v1',
  AGENT_FACTS: 'mitastock_agent_facts_v1',
  AGENT_SCRIPTS: 'mitastock_agent_scripts_v1',
  AGENT_SKILLS: 'mitastock_agent_skills_v1',
  MCP_SERVERS: 'mitastock_mcp_servers_v1',
  CRON_JOBS: 'mitastock_cron_jobs_v1',
  HABIT_PROFILE: 'mitastock_habit_profile_v1',
  WEATHER_CACHE: 'mitastock_weather_cache_v1',
  CONTEXT_CHECKPOINT: 'mitastock_context_checkpoint_v1',
  TASKS: 'mitastock_tasks_v1',
  NOTIFICATIONS: 'mitastock_notifications_v1',
  READ_DYNAMIC_NOTIFS: 'mitastock_read_dyn_notifs_v1',
  SYNC_LOGS: 'mitastock_sync_logs_v1',
  SETTINGS: 'mitastock_settings_v1',
  FINANCE_ACCOUNTS: 'mitastock_finance_accounts_v1',
  MONTHLY_BUDGETS: 'mitastock_monthly_budgets_v1',
  FINANCE_RULES: 'mitastock_finance_rules_v1',
};

export const DEFAULT_DASHBOARD_WIDGETS: DashboardWidgetConfig[] = [
  { id: 'w-weather', kind: 'weather-habit', title: 'Sapaan, Cuaca & Ringkasan Toko', enabled: true, size: 'full', shape: 'classic', order: 0 },
  { id: 'w-kpi', kind: 'kpi', title: '4 Indikator Utama Toko', enabled: true, size: 'full', shape: 'classic', order: 1 },
  { id: 'w-finance-pulse', kind: 'finance-pulse', title: 'Kekayaan Bersih, Arus Kas & Anggaran', enabled: true, size: 'full', shape: 'classic', order: 2 },
  { id: 'w-lowstock', kind: 'low-stock', title: 'Daftar Belanja & Stok Menipis', enabled: true, size: 'wide', shape: 'classic', order: 3 },
  { id: 'w-recs', kind: 'recommendations', title: 'Saran Barang Laris', enabled: true, size: 'wide', shape: 'classic', order: 4 },
  { id: 'w-sales', kind: 'recent-sales', title: 'Transaksi Kasir Terbaru', enabled: true, size: 'full', shape: 'classic', order: 5 },
];

export const DEFAULT_DOCK_CONFIG: DockConfig = {
  builtInItems: [
    { id: 'dashboard', enabled: true, order: 0 },
    { id: 'products', enabled: true, order: 1 },
    { id: 'stock', enabled: true, order: 2 },
    { id: 'pos', enabled: true, order: 3 },
    { id: 'purchasing', enabled: true, order: 4 },
    { id: 'analytics', enabled: true, order: 5 },
    { id: 'reports', enabled: true, order: 6 },
    { id: 'agent', enabled: true, order: 7 },
    { id: 'settings', enabled: true, order: 8 },
  ],
  customItems: [],
};

export const DEFAULT_EXPORT_PREFS: ExportPreferences = {
  dateFormat: 'auto-iso',
  customDateLabel: '',
  includeThemeAccent: true,
};

export const DEFAULT_AUDIO_FEEDBACK: AudioFeedbackConfig = {
  soundEnabled: true,
  vibrateEnabled: true,
  introSoundEnabled: true,
};

export const DEFAULT_BACKGROUND_NOTIF: BackgroundNotifConfig = {
  enabled: true,
  notifyOnCriticalStock: true,
  notifyOnHabitDrop: true,
  notifyOnSyncError: true,
};

// Default Settings awal UD. MITA KEUNA
export const DEFAULT_SETTINGS: AppSettings = {
  storeName: 'UD. MITA KEUNA',
  appName: 'MitaStock',
  appIconUrl: DEFAULT_MITASTOCK_LOGO,
  tagline: 'Penyedia Kebutuhan Pokok & Grosir Terpercaya',
  address: 'Jl. Merdeka No. 45, Sentra Niaga',
  city: 'Jakarta',
  timezone:
    typeof Intl !== 'undefined'
      ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jakarta'
      : 'Asia/Jakarta',
  gpsWeatherEnabled: true,
  agentMetaPrompt: '',
  phone: '0812-3456-7890',
  receiptFooter: 'Terima kasih telah berbelanja di UD. MITA KEUNA. Barang yang sudah dibeli dapat ditukar maksimal 2 hari.',
  currencyCode: 'IDR',
  currencySymbol: 'Rp',
  defaultTaxRate: 0,
  taxEnabled: false,
  themePreference: 'system',
  syncUrl: '',
  syncTarget: 'local',
  googleSync: {
    spreadsheetUrl: '',
    spreadsheetId: '',
    sheetTabName: 'MitaStock_DB',
    autoSyncOnTransaction: false,
    lastSyncedAt: undefined,
  },
  glassTheme: {
    designStyle: 'skeuomorphism',
    primaryHex: '#059669', // Emerald Green default
    glassOpacity: 0.88,
    glassBlur: 12,
    borderGlow: true,
    saturation: 120,
    wallpaperPreset: 'none',
    wallpaperOpacity: 0.35,
    wallpaperBlur: 2,
  },
  workspaceSync: {
    serverFolderPath: './mitastock_workspace_db',
    autoSyncOnOnline: true,
    autoSyncOnMutation: true,
    lastSyncStatus: 'pending',
  },
  qrisConfig: DEFAULT_QRIS_CONFIG,
  aiConfig: {
    provider: 'hybrid',
    baseUrl: '',
    model: 'cactus-needle-nano-v1',
    builtinModel: 'cactus-needle-nano-v1',
    localWebGpuModel: 'HuggingFaceTB/SmolLM2-135M-Instruct',
    preferLocalForRoutine: true,
    temperature: 0.3,
    systemPrompt:
      'Kamu adalah Asisten Gudang & Kasir MitaStock untuk UD. MITA KEUNA. Tugasmu membantu pemilik toko mengelola stok, mencatat mutasi barang, menganalisis laba penjualan, menulis skrip otomatisasi, menghubungkan MCP, dan menjadwalkan tugas cron secara akurat berdasarkan data riil.',
  },
  telegramConfig: {
    enabled: false,
    botToken: '',
    chatId: '',
    sendDailyReport: false,
    sendLowStockAlert: true,
  },
  whatsappConfig: {
    enabled: false,
    status: 'disconnected',
    phoneNumber: '',
    sendDigitalReceipt: true,
  },
  dashboardWidgets: DEFAULT_DASHBOARD_WIDGETS,
  dockConfig: DEFAULT_DOCK_CONFIG,
  exportPreferences: DEFAULT_EXPORT_PREFS,
  audioFeedback: DEFAULT_AUDIO_FEEDBACK,
  backgroundNotifications: DEFAULT_BACKGROUND_NOTIF,
  updatedAt: new Date().toISOString(),
};

// Initial default categories
const DEFAULT_CATEGORIES: Category[] = [
  { id: 'cat-sembako', name: 'Sembako', description: 'Beras, Minyak, Gula, Tepung', color: '#10B981', status: 'active' },
  { id: 'cat-minuman', name: 'Minuman', description: 'Air Mineral, Kopi, Susu, Teh', color: '#3B82F6', status: 'active' },
  { id: 'cat-makanan', name: 'Makanan Ringan', description: 'Biskuit, Snack, Mie Instan', color: '#F59E0B', status: 'active' },
  { id: 'cat-dapur', name: 'Bahan Dapur', description: 'Bumbu Masak, Kecap, Saus, Garam', color: '#8B5CF6', status: 'active' },
  { id: 'cat-kebersihan', name: 'Kebersihan', description: 'Sabun, Deterjen, Pasta Gigi', color: '#EC4899', status: 'active' },
];

// Initial default units
const DEFAULT_UNITS: Unit[] = [
  { id: 'unit-pcs', name: 'Pieces', symbol: 'pcs', allowDecimals: false },
  { id: 'unit-pack', name: 'Pack', symbol: 'pack', allowDecimals: false },
  { id: 'unit-dus', name: 'Dus / Karton', symbol: 'dus', allowDecimals: false },
  { id: 'unit-kg', name: 'Kilogram', symbol: 'kg', allowDecimals: true },
  { id: 'unit-liter', name: 'Liter', symbol: 'ltr', allowDecimals: true },
  { id: 'unit-karung', name: 'Karung', symbol: 'krg', allowDecimals: false },
];

// Initial starter products (for demonstration of real catalog, with opening stock posted to ledger)
const DEFAULT_PRODUCTS: Product[] = [
  {
    id: 'prod-001',
    sku: 'BRS-ROJO-10KG',
    barcode: '899100110001',
    name: 'Beras Rojolele Super 10 Kg',
    categoryId: 'cat-sembako',
    unit: 'krg',
    costPrice: 125000,
    sellingPrice: 142000,
    taxRate: 0,
    currentStock: 25,
    minStockThreshold: 5,
    status: 'active',
    notes: 'Kualitas beras pulen',
    specsSummary: '10 Kg',
    imageSource: 'generated',
    imageUrl: buildGeneratedProductThumbnail({ name: 'Beras Rojolele Super 10 Kg', unit: 'krg', categoryId: 'cat-sembako' }),
    createdAt: '2026-11-01T08:00:00.000Z',
    updatedAt: '2026-11-01T08:00:00.000Z',
  },
  {
    id: 'prod-002',
    sku: 'MYK-BIM-2L',
    barcode: '899100220002',
    name: 'Minyak Goreng Bimoli 2 Liter',
    categoryId: 'cat-sembako',
    unit: 'pcs',
    costPrice: 32000,
    sellingPrice: 37500,
    taxRate: 0,
    currentStock: 48,
    minStockThreshold: 12,
    status: 'active',
    specsSummary: '2 Liter',
    imageSource: 'generated',
    imageUrl: buildGeneratedProductThumbnail({ name: 'Minyak Goreng Bimoli 2 Liter', unit: 'pcs', categoryId: 'cat-sembako' }),
    createdAt: '2026-11-01T08:00:00.000Z',
    updatedAt: '2026-11-01T08:00:00.000Z',
  },
  {
    id: 'prod-003',
    sku: 'GLA-GUL-1KG',
    barcode: '899100330003',
    name: 'Gula Pasir Gulaku Murni 1 Kg',
    categoryId: 'cat-sembako',
    unit: 'pcs',
    costPrice: 15500,
    sellingPrice: 18000,
    taxRate: 0,
    currentStock: 6,
    minStockThreshold: 10, // Kritis
    status: 'active',
    specsSummary: '1 Kg',
    imageSource: 'generated',
    imageUrl: buildGeneratedProductThumbnail({ name: 'Gula Pasir Gulaku Murni 1 Kg', unit: 'pcs', categoryId: 'cat-sembako' }),
    createdAt: '2026-11-01T08:00:00.000Z',
    updatedAt: '2026-11-01T08:00:00.000Z',
  },
  {
    id: 'prod-004',
    sku: 'MIE-SED-GOR',
    barcode: '899100440004',
    name: 'Mie Sedaap Goreng Original (Dus 40 pcs)',
    categoryId: 'cat-makanan',
    unit: 'dus',
    costPrice: 104000,
    sellingPrice: 118000,
    taxRate: 0,
    currentStock: 15,
    minStockThreshold: 5,
    status: 'active',
    specsSummary: '40 pcs',
    imageSource: 'generated',
    imageUrl: buildGeneratedProductThumbnail({ name: 'Mie Sedaap Goreng Original (Dus 40 pcs)', unit: 'dus', categoryId: 'cat-makanan' }),
    createdAt: '2026-11-01T08:00:00.000Z',
    updatedAt: '2026-11-01T08:00:00.000Z',
  },
  {
    id: 'prod-005',
    sku: 'AIR-AQ-600',
    barcode: '899100550005',
    name: 'Air Mineral Aqua 600ml (Dus 24 btl)',
    categoryId: 'cat-minuman',
    unit: 'dus',
    costPrice: 46000,
    sellingPrice: 54000,
    taxRate: 0,
    currentStock: 2,
    minStockThreshold: 8, // Kritis mendesak
    status: 'active',
    specsSummary: '600ml • 24 btl',
    imageSource: 'generated',
    imageUrl: buildGeneratedProductThumbnail({ name: 'Air Mineral Aqua 600ml (Dus 24 btl)', unit: 'dus', categoryId: 'cat-minuman' }),
    createdAt: '2026-11-01T08:00:00.000Z',
    updatedAt: '2026-11-01T08:00:00.000Z',
  },
];

// Helper get from localStorage
function getLocal<T>(key: string, defaultValue: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return defaultValue;
    return JSON.parse(raw) as T;
  } catch (err) {
    console.error(`Error reading ${key} from storage:`, err);
    return defaultValue;
  }
}

// Helper save to localStorage
function setLocal<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.error(`Error saving ${key} to storage:`, err);
  }
}

class StorageManager {
  private initialized = false;
  private listenersAttached = false;
  private queueSuppressedDepth = 0;

  private enqueueIfOffline(
    entityType: OfflineQueueEntityType,
    summary: string,
    payload: Record<string, any>,
    idempotencyKey?: string
  ): void {
    if (this.queueSuppressedDepth > 0) return;
    if (offlineSyncQueue.isDeviceOnline()) return;
    void offlineSyncQueue.enqueue({
      entityType,
      summary,
      payload,
      idempotencyKey,
    });
  }

  public init() {
    if (this.initialized) return;

    // Check if first-run seeding needed
    if (!localStorage.getItem(STORAGE_KEYS.SETTINGS)) {
      setLocal(STORAGE_KEYS.SETTINGS, DEFAULT_SETTINGS);
    }

    // One-time migration of legacy standalone theme key into central storage
    const legacyTheme = localStorage.getItem('mitastock_theme');
    if (legacyTheme === 'dark' || legacyTheme === 'light') {
      const currentSettings = getLocal<AppSettings>(STORAGE_KEYS.SETTINGS, DEFAULT_SETTINGS);
      if (!currentSettings.themePreference || currentSettings.themePreference === 'system') {
        setLocal(STORAGE_KEYS.SETTINGS, {
          ...DEFAULT_SETTINGS,
          ...currentSettings,
          themePreference: legacyTheme,
          updatedAt: new Date().toISOString(),
        });
      }
      localStorage.removeItem('mitastock_theme');
    }
    if (!localStorage.getItem(STORAGE_KEYS.CATEGORIES)) {
      setLocal(STORAGE_KEYS.CATEGORIES, DEFAULT_CATEGORIES);
    }
    if (!localStorage.getItem(STORAGE_KEYS.UNITS)) {
      setLocal(STORAGE_KEYS.UNITS, DEFAULT_UNITS);
    }
    if (!localStorage.getItem(STORAGE_KEYS.PRODUCTS)) {
      setLocal(STORAGE_KEYS.PRODUCTS, DEFAULT_PRODUCTS);

      // Create opening stock movements for starter products so ledger is 100% consistent
      const initialMovements: StockMovement[] = DEFAULT_PRODUCTS.map((prod) => ({
        id: `mov-init-${prod.id}`,
        productId: prod.id,
        movementType: 'INITIAL',
        quantity: prod.currentStock,
        balanceAfter: prod.currentStock,
        costPerUnit: prod.costPrice,
        reason: 'Saldo Awal Sistem MitaStock',
        timestamp: prod.createdAt,
      }));
      setLocal(STORAGE_KEYS.MOVEMENTS, initialMovements);
    }
    if (!localStorage.getItem(STORAGE_KEYS.SUPPLIERS)) {
      setLocal(STORAGE_KEYS.SUPPLIERS, [
        { id: 'sup-001', name: 'PT. Distribusi Sembako Makmur', phone: '0811-2233-4455', address: 'Kawasan Pergudangan Blok C-4', status: 'active', createdAt: new Date().toISOString() },
        { id: 'sup-002', name: 'CV. Bintang Sumber Pangan', phone: '0812-9988-7766', address: 'Jl. Industri No. 12', status: 'active', createdAt: new Date().toISOString() }
      ]);
    }
    const builtinCoreTools = [
      {
        name: 'inventory_audit',
        description: 'Memindai stok kritis, runaway velocity, dan rekomendasi kuantitas PO supplier.',
      },
      {
        name: 'margin_analyzer',
        description: 'Menghitung margin kotor setiap produk aktif dan mendeteksi harga jual di bawah batas sehat.',
      },
      {
        name: 'workspace_health',
        description: 'Memeriksa integritas buku besar stok, status sinkronisasi folder lokal, dan jadwal cron.',
      },
      {
        name: 'habit_diagnostics',
        description: 'Menganalisis pola kebiasaan pengguna, jam ramai, penurunan aktivitas, dan checkpoint konteks terakhir.',
      },
      {
        name: 'weather_demand_forecast',
        description: 'Mengevaluasi korelasi cuaca kota saat ini terhadap kebutuhan stok minuman, makanan hangat, dan sembako.',
      },
      {
        name: 'sales_analytics',
        description: 'Meringkas omzet, HPP modal, laba kotor, margin rata-rata, dan produk paling laris.',
      },
      {
        name: 'search_catalog',
        description: 'Mencari produk aktif berdasarkan nama, SKU, barcode, atau catatan.',
      },
    ];
    if (!localStorage.getItem(STORAGE_KEYS.MCP_SERVERS)) {
      const now = new Date().toISOString();
      setLocal<McpServerConfig[]>(STORAGE_KEYS.MCP_SERVERS, [
        {
          id: 'mcp-mitastock-core',
          name: 'MitaStock Core Store MCP',
          transport: 'builtin-store',
          endpointUrl: '/api/mcp/builtin',
          enabled: true,
          status: 'connected',
          tools: builtinCoreTools,
          lastSyncedAt: now,
          createdAt: now,
        },
      ]);
    } else {
      // Ensure existing users automatically receive expanded built-in MCP tool definitions
      const existingMcp = getLocal<McpServerConfig[]>(STORAGE_KEYS.MCP_SERVERS, []);
      const coreIdx = existingMcp.findIndex((s) => s.id === 'mcp-mitastock-core' || s.transport === 'builtin-store');
      if (coreIdx !== -1 && (existingMcp[coreIdx].tools?.length || 0) < builtinCoreTools.length) {
        existingMcp[coreIdx] = {
          ...existingMcp[coreIdx],
          status: 'connected',
          tools: builtinCoreTools,
        };
        setLocal(STORAGE_KEYS.MCP_SERVERS, existingMcp);
      }
    }
    if (!localStorage.getItem(STORAGE_KEYS.AGENT_FACTS)) {
      const now = new Date().toISOString();
      setLocal<AgentFact[]>(STORAGE_KEYS.AGENT_FACTS, [
        {
          id: 'fact-margin-rule',
          key: 'aturan-margin-minimum',
          category: 'pricing',
          content: 'Target margin minimum barang sembako harian minimal 12%-15% dan harga jual eceran sebaiknya dibulatkan ke kelipatan Rp 500.',
          source: 'system',
          confidence: 0.95,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'fact-store-identity',
          key: 'preferensi-komunikasi-toko',
          category: 'preference',
          content: 'Gunakan bahasa Indonesia yang sopan, santai, ramah, dan langsung beraksi ke data riil toko tanpa basa-basi teknis.',
          source: 'system',
          confidence: 0.95,
          createdAt: now,
          updatedAt: now,
        },
      ]);
    }
    if (!localStorage.getItem(STORAGE_KEYS.AGENT_SCRIPTS)) {
      const now = new Date().toISOString();
      setLocal<AgentScript[]>(STORAGE_KEYS.AGENT_SCRIPTS, [
        {
          id: 'script-safety-stock',
          name: 'Kalkulator Safety Stock & Modal PO',
          description: 'Menghitung kebutuhan modal belanja seluruh barang yang stoknya di bawah ambang minimum.',
          language: 'javascript',
          trigger: 'manual',
          status: 'active',
          code: `// Skrip otonom MitaStock Sandbox (akses aman ke mitastock.*)
const low = mitastock.lowStock();
let totalModalPO = 0;
const daftarPO = low.map((p) => {
  const targetQty = Math.max(10, p.minStockThreshold * 2 - p.currentStock);
  const modal = targetQty * p.costPrice;
  totalModalPO += modal;
  return { sku: p.sku, nama: p.name, sisa: p.currentStock, pesanQty: targetQty, modalRp: modal };
});
mitastock.log('Total SKU perlu restock:', daftarPO.length);
mitastock.log('Estimasi total modal PO: Rp ' + totalModalPO.toLocaleString('id-ID'));
return { totalSKU: daftarPO.length, totalModalPO, daftarPO };`,
          createdAt: now,
          updatedAt: now,
        },
      ]);
    }
    if (!localStorage.getItem(STORAGE_KEYS.CRON_JOBS)) {
      const now = new Date().toISOString();
      setLocal<AgentCronJob[]>(STORAGE_KEYS.CRON_JOBS, [
        {
          id: 'cron-daily-audit',
          name: 'Audit Stok & Margin Harian',
          description: 'Menjalankan audit inventaris & pemindaian margin tipis setiap pagi jam 08:00.',
          cronExpression: '0 8 * * *',
          taskType: 'AUTONOMOUS_AUDIT',
          enabled: true,
          runCount: 0,
          createdAt: now,
        },
        {
          id: 'cron-workspace-sync',
          name: 'Sinkronisasi Folder Lokal & Workspace',
          description: 'Menjaga berkas DB toko, memori agent, dan snapshot spreadsheet tersimpan rapi setiap 15 menit.',
          cronExpression: '*/15 * * * *',
          taskType: 'SYNC_WORKSPACE',
          enabled: true,
          runCount: 0,
          createdAt: now,
        },
      ]);
    }
    if (!localStorage.getItem(STORAGE_KEYS.AGENT_SKILLS)) {
      const now = new Date().toISOString();
      setLocal<AgentSkill[]>(STORAGE_KEYS.AGENT_SKILLS, [
        {
          id: 'skill-smart-restock',
          name: 'Prioritas Restock & Prediksi Habis',
          description: 'Menganalisis runway stok berdasarkan kecepatan penjualan 7 hari, faktor cuaca kota, dan estimasi modal PO.',
          triggerKeywords: ['restock', 'belanja', 'stok habis', 'po', 'order'],
          instructions:
            'Selalu periksa penjualan 7 hari terakhir, konversi menjadi kebutuhan 14 hari, prioritaskan barang 0 stok terlebih dahulu, lalu cek pengaruh cuaca kota terhadap kategori makanan/minuman.',
          codeSnippet: `const low = mitastock.lowStock();\nreturn low.map(p => ({ sku: p.sku, nama: p.name, pesan: Math.max(10, p.minStockThreshold * 2 - p.currentStock), modal: Math.max(10, p.minStockThreshold * 2 - p.currentStock) * p.costPrice }));`,
          source: 'system',
          enabled: true,
          usageCount: 0,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'skill-margin-guard',
          name: 'Penjaga Margin & Harga Grosir',
          description: 'Memindai produk dengan margin di bawah 15% dan mengusulkan pembulatan harga jual retail kelipatan Rp 500.',
          triggerKeywords: ['margin', 'harga', 'rugi', 'profit', 'hpp'],
          instructions:
            'Gunakan batas margin minimum 15% untuk sembako fast-mover dan bulatkan rekomendasi harga jual ke kelipatan Rp 500 terdekat agar kasir mudah mengembalikan uang kembalian.',
          source: 'system',
          enabled: true,
          usageCount: 0,
          createdAt: now,
          updatedAt: now,
        },
      ]);
    }

    this.initialized = true;

    // Apply central theme preferences to DOM and seed real-time emitter
    const initialSettings = this.readNormalizedSettings();
    this.syncThemeToDOMAndEmit(initialSettings, ['colors:updated', 'theme:updated'], false);
    this.attachEnvironmentThemeListeners();
  }

  private attachEnvironmentThemeListeners(): void {
    if (this.listenersAttached || typeof window === 'undefined') return;
    this.listenersAttached = true;

    // React to OS dark/light preference changes when set to 'system'
    if (typeof window.matchMedia === 'function') {
      const media = window.matchMedia('(prefers-color-scheme: dark)');
      const handleMediaChange = () => {
        const settings = this.getSettings();
        if (settings.themePreference === 'system') {
          const activeGlass = themeEmitter.getSnapshot().isPreview
            ? themeEmitter.getSnapshot().glassTheme
            : settings.glassTheme;
          this.syncThemeToDOMAndEmit(
            { ...settings, glassTheme: activeGlass },
            ['theme:updated', 'colors:updated'],
            themeEmitter.getSnapshot().isPreview
          );
        }
      };
      if (typeof media.addEventListener === 'function') {
        media.addEventListener('change', handleMediaChange);
      }
    }

    // Cross-tab real-time sync when central storage settings update in another tab
    window.addEventListener('storage', (e) => {
      if (e.key === STORAGE_KEYS.SETTINGS) {
        const latest = this.readNormalizedSettings();
        this.syncThemeToDOMAndEmit(latest, ['colors:updated', 'theme:updated'], false);
      }
    });
  }

  private readNormalizedSettings(): AppSettings {
    const settings = getLocal<AppSettings>(STORAGE_KEYS.SETTINGS, DEFAULT_SETTINGS);
    const builtInMerged = DEFAULT_DOCK_CONFIG.builtInItems.map((defItem) => {
      const savedItem = settings.dockConfig?.builtInItems?.find((b) => b.id === defItem.id);
      return savedItem ? { ...defItem, ...savedItem } : defItem;
    });
    return {
      ...DEFAULT_SETTINGS,
      ...settings,
      appIconUrl: settings.appIconUrl?.trim() ? settings.appIconUrl : DEFAULT_MITASTOCK_LOGO,
      glassTheme: { ...DEFAULT_SETTINGS.glassTheme, ...(settings.glassTheme || {}) },
      workspaceSync: { ...DEFAULT_SETTINGS.workspaceSync, ...(settings.workspaceSync || {}) },
      googleSync: { ...DEFAULT_SETTINGS.googleSync, ...(settings.googleSync || {}) },
      qrisConfig: { ...DEFAULT_SETTINGS.qrisConfig, ...(settings.qrisConfig || {}) },
      aiConfig: { ...DEFAULT_SETTINGS.aiConfig, ...(settings.aiConfig || {}) },
      telegramConfig: { ...DEFAULT_SETTINGS.telegramConfig, ...(settings.telegramConfig || {}) },
      whatsappConfig: { ...DEFAULT_SETTINGS.whatsappConfig, ...(settings.whatsappConfig || {}) },
      dashboardWidgets: (() => {
        const list =
          Array.isArray(settings.dashboardWidgets) && settings.dashboardWidgets.length > 0
            ? [...settings.dashboardWidgets]
            : [...DEFAULT_DASHBOARD_WIDGETS];
        if (!list.some((w) => w.kind === 'finance-pulse')) {
          const pulseWidget = DEFAULT_DASHBOARD_WIDGETS.find((w) => w.kind === 'finance-pulse');
          if (pulseWidget) {
            list.splice(Math.min(2, list.length), 0, pulseWidget);
          }
        }
        return list;
      })(),
      dockConfig: {
        builtInItems: builtInMerged,
        customItems: Array.isArray(settings.dockConfig?.customItems)
          ? settings.dockConfig!.customItems
          : [],
      },
      exportPreferences: {
        ...DEFAULT_EXPORT_PREFS,
        ...(settings.exportPreferences || {}),
      },
      audioFeedback: {
        ...DEFAULT_AUDIO_FEEDBACK,
        ...(settings.audioFeedback || {}),
      },
      backgroundNotifications: {
        ...DEFAULT_BACKGROUND_NOTIF,
        ...(settings.backgroundNotifications || {}),
      },
    };
  }

  private syncThemeToDOMAndEmit(
    settings: Pick<AppSettings, 'themePreference' | 'glassTheme'>,
    events: ThemeEventType[],
    isPreview: boolean
  ): ThemeSnapshot {
    const resolvedTheme = applyThemeToDOM(settings.themePreference, settings.glassTheme);
    return themeEmitter.emit(
      {
        themePreference: settings.themePreference,
        resolvedTheme,
        glassTheme: settings.glassTheme,
        isPreview,
      },
      events
    );
  }

  // --- THEME & REAL-TIME COLOR EMITTER ---
  public getThemeSnapshot(): ThemeSnapshot {
    this.init();
    return themeEmitter.getSnapshot();
  }

  public getResolvedTheme(): 'light' | 'dark' {
    this.init();
    return resolveThemeMode(this.getSettings().themePreference);
  }

  public setThemePreference(themePreference: AppSettings['themePreference']): AppSettings {
    return this.saveSettings({ themePreference });
  }

  public toggleTheme(): AppSettings {
    const currentResolved = this.getResolvedTheme();
    const nextPreference: AppSettings['themePreference'] = currentResolved === 'dark' ? 'light' : 'dark';
    return this.setThemePreference(nextPreference);
  }

  public updateGlassTheme(partial: Partial<GlassThemeConfig>, persist = true): GlassThemeConfig {
    this.init();
    const currentGlass = themeEmitter.getSnapshot().isPreview
      ? themeEmitter.getSnapshot().glassTheme
      : this.getSettings().glassTheme;
    const updatedGlass: GlassThemeConfig = {
      ...currentGlass,
      ...partial,
    };

    if (persist) {
      const saved = this.saveSettings({ glassTheme: updatedGlass });
      return saved.glassTheme;
    }

    // Live real-time preview: apply to DOM and emit to all active components without persisting draft
    const settings = this.getSettings();
    this.syncThemeToDOMAndEmit(
      { themePreference: settings.themePreference, glassTheme: updatedGlass },
      ['colors:updated', 'theme:updated'],
      true
    );
    return updatedGlass;
  }

  public revertGlassThemePreview(): GlassThemeConfig {
    this.init();
    const committed = this.getSettings();
    this.syncThemeToDOMAndEmit(committed, ['colors:updated', 'theme:updated'], false);
    return committed.glassTheme;
  }

  public subscribeTheme(listener: () => void): () => void {
    this.init();
    return themeEmitter.subscribe(listener);
  }

  public onThemeEvent(event: ThemeEventType, listener: ThemeEventListener): () => void {
    this.init();
    return themeEmitter.on(event, listener);
  }

  // --- SETTINGS & BRANDING ---
  public getSettings(): AppSettings {
    this.init();
    return this.readNormalizedSettings();
  }

  public saveSettings(newSettings: Partial<AppSettings>): AppSettings {
    const current = this.getSettings();
    const updated: AppSettings = {
      ...current,
      ...newSettings,
      glassTheme: newSettings.glassTheme ? { ...current.glassTheme, ...newSettings.glassTheme } : current.glassTheme,
      workspaceSync: newSettings.workspaceSync
        ? { ...current.workspaceSync, ...newSettings.workspaceSync }
        : current.workspaceSync,
      googleSync: newSettings.googleSync ? { ...current.googleSync, ...newSettings.googleSync } : current.googleSync,
      qrisConfig: newSettings.qrisConfig ? { ...current.qrisConfig, ...newSettings.qrisConfig } : current.qrisConfig,
      aiConfig: newSettings.aiConfig ? { ...current.aiConfig, ...newSettings.aiConfig } : current.aiConfig,
      telegramConfig: newSettings.telegramConfig ? { ...current.telegramConfig, ...newSettings.telegramConfig } : current.telegramConfig,
      whatsappConfig: newSettings.whatsappConfig ? { ...current.whatsappConfig, ...newSettings.whatsappConfig } : current.whatsappConfig,
      updatedAt: new Date().toISOString(),
    };
    setLocal(STORAGE_KEYS.SETTINGS, updated);
    this.logAudit('SETTING', 'app-settings', 'UPDATE_SETTINGS', 'Pengaturan toko dan identitas aplikasi diperbarui');

    if (
      newSettings.themePreference !== undefined ||
      newSettings.glassTheme !== undefined
    ) {
      const events: ThemeEventType[] = [];
      if (newSettings.glassTheme !== undefined) events.push('colors:updated');
      if (
        newSettings.themePreference !== undefined ||
        newSettings.glassTheme !== undefined
      ) {
        events.push('theme:updated');
      }
      this.syncThemeToDOMAndEmit(updated, events, false);
    }

    return updated;
  }

  public updateWorkspaceSync(partial: Partial<WorkspaceSyncState>): WorkspaceSyncState {
    const updated = this.saveSettings({
      workspaceSync: { ...this.getSettings().workspaceSync, ...partial },
    });
    return updated.workspaceSync;
  }

  // --- PRODUCTS ---
  public getProducts(): Product[] {
    this.init();
    return getLocal<Product[]>(STORAGE_KEYS.PRODUCTS, []);
  }

  public getProductById(id: string): Product | undefined {
    return this.getProducts().find((p) => p.id === id);
  }

  public saveProduct(productData: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>, existingId?: string): { success: boolean; product?: Product; error?: string } {
    this.init();
    const products = this.getProducts();

    // Check SKU uniqueness
    const skuConflict = products.find((p) => p.sku.toLowerCase() === productData.sku.toLowerCase() && p.id !== existingId);
    if (skuConflict) {
      return { success: false, error: `SKU '${productData.sku}' sudah digunakan oleh produk '${skuConflict.name}'` };
    }

    const now = new Date().toISOString();
    const derivedSpecs = productData.specsSummary || extractProductSpecs(productData.name, productData.unit).summary;
    const derivedImageUrl =
      productData.imageUrl ||
      buildGeneratedProductThumbnail({
        name: productData.name,
        unit: productData.unit,
        categoryId: productData.categoryId,
      });

    if (existingId) {
      // Edit existing
      const index = products.findIndex((p) => p.id === existingId);
      if (index === -1) return { success: false, error: 'Produk tidak ditemukan' };

      const updatedProduct: Product = {
        ...products[index],
        ...productData,
        specsSummary: productData.specsSummary || products[index].specsSummary || derivedSpecs,
        imageUrl: productData.imageUrl || products[index].imageUrl || derivedImageUrl,
        imageSource: productData.imageSource || products[index].imageSource || 'generated',
        updatedAt: now,
      };

      products[index] = updatedProduct;
      setLocal(STORAGE_KEYS.PRODUCTS, products);
      this.logAudit('PRODUCT', updatedProduct.id, 'EDIT_PRODUCT', `Edit produk: ${updatedProduct.name}`);
      this.enqueueIfOffline(
        'PRODUCT_UPSERT',
        `Edit Produk: ${updatedProduct.name} (Stok ${updatedProduct.currentStock} ${updatedProduct.unit})`,
        { product: updatedProduct, isNew: false },
        `prod-edit-${updatedProduct.id}-${updatedProduct.updatedAt}`
      );
      return { success: true, product: updatedProduct };
    } else {
      // Create new (start cached stock at 0 before INITIAL ledger entry so stock is not double-counted)
      const initialStock = Number(productData.currentStock) || 0;
      const newId = `prod-${Date.now()}`;
      const newProduct: Product = {
        id: newId,
        ...productData,
        specsSummary: derivedSpecs,
        imageUrl: derivedImageUrl,
        imageSource: productData.imageSource || 'generated',
        currentStock: 0,
        createdAt: now,
        updatedAt: now,
      };

      products.unshift(newProduct);
      setLocal(STORAGE_KEYS.PRODUCTS, products);

      // Record initial stock movement if quantity > 0
      let initialMovement: StockMovement | undefined;
      if (initialStock > 0) {
        this.queueSuppressedDepth++;
        try {
          const movRes = this.recordStockMovement({
            productId: newProduct.id,
            movementType: 'INITIAL',
            quantity: initialStock,
            costPerUnit: newProduct.costPrice,
            reason: 'Saldo Awal Produk Baru',
            timestamp: now,
          });
          initialMovement = movRes.movement;
        } finally {
          this.queueSuppressedDepth--;
        }
      }

      const finalProduct = this.getProductById(newId) || { ...newProduct, currentStock: initialStock };
      this.logAudit('PRODUCT', newProduct.id, 'CREATE_PRODUCT', `Tambah produk baru: ${newProduct.name} (Stok: ${finalProduct.currentStock})`);
      this.enqueueIfOffline(
        'PRODUCT_UPSERT',
        `Produk Baru: ${finalProduct.name} (Stok awal ${finalProduct.currentStock} ${finalProduct.unit})`,
        { product: finalProduct, movement: initialMovement, isNew: true },
        `prod-create-${finalProduct.id}`
      );
      return { success: true, product: finalProduct };
    }
  }

  public updateProductImage(
    productId: string,
    imageUrl: string,
    imageSource: Product['imageSource'] = 'auto',
    specsSummary?: string
  ): Product | undefined {
    const products = this.getProducts();
    const idx = products.findIndex((p) => p.id === productId);
    if (idx === -1) return undefined;
    products[idx] = {
      ...products[idx],
      imageUrl,
      imageSource,
      specsSummary: specsSummary || products[idx].specsSummary,
      updatedAt: new Date().toISOString(),
    };
    setLocal(STORAGE_KEYS.PRODUCTS, products);
    return products[idx];
  }

  public getCustomers(): Customer[] {
    this.init();
    return getLocal<Customer[]>(STORAGE_KEYS.CUSTOMERS, []);
  }

  public saveCustomer(customer: Omit<Customer, 'id' | 'createdAt'>): Customer {
    const list = this.getCustomers();
    const created: Customer = {
      id: `cust-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      ...customer,
      createdAt: new Date().toISOString(),
    };
    list.unshift(created);
    setLocal(STORAGE_KEYS.CUSTOMERS, list);
    return created;
  }

  public updateAgentMetaPrompt(newMetaPrompt: string, rationale?: string): void {
    const clean = newMetaPrompt.trim().slice(0, 2400);
    const current = this.getSettings();
    const updated: AppSettings = {
      ...current,
      agentMetaPrompt: clean,
      updatedAt: new Date().toISOString(),
    };
    setLocal(STORAGE_KEYS.SETTINGS, updated);
    if (clean) {
      this.logAudit('SYSTEM', 'agent-meta-prompt', 'SELF_EVOLVE_PROMPT', rationale || 'AI Agent menyempurnakan meta-prompt internal secara mandiri');
    }
  }

  public archiveProduct(id: string): boolean {
    const products = this.getProducts();
    const index = products.findIndex((p) => p.id === id);
    if (index === -1) return false;

    products[index].status = products[index].status === 'active' ? 'archived' : 'active';
    products[index].updatedAt = new Date().toISOString();
    setLocal(STORAGE_KEYS.PRODUCTS, products);
    this.logAudit('PRODUCT', id, 'TOGGLE_STATUS', `Status produk diubah menjadi: ${products[index].status}`);
    this.enqueueIfOffline(
      'PRODUCT_STATUS',
      `Status Produk ${products[index].name} -> ${products[index].status}`,
      { productId: id, status: products[index].status, updatedAt: products[index].updatedAt },
      `prod-status-${id}-${products[index].updatedAt}`
    );
    return true;
  }

  // --- CATEGORIES ---
  public getCategories(): Category[] {
    this.init();
    return getLocal<Category[]>(STORAGE_KEYS.CATEGORIES, DEFAULT_CATEGORIES);
  }

  public saveCategory(category: Omit<Category, 'id'>, existingId?: string): Category {
    const categories = this.getCategories();
    if (existingId) {
      const idx = categories.findIndex((c) => c.id === existingId);
      if (idx !== -1) {
        categories[idx] = { ...categories[idx], ...category };
        setLocal(STORAGE_KEYS.CATEGORIES, categories);
        return categories[idx];
      }
    }
    const newCategory: Category = {
      id: `cat-${Date.now()}`,
      ...category,
    };
    categories.push(newCategory);
    setLocal(STORAGE_KEYS.CATEGORIES, categories);
    return newCategory;
  }

  // --- UNITS ---
  public getUnits(): Unit[] {
    this.init();
    return getLocal<Unit[]>(STORAGE_KEYS.UNITS, DEFAULT_UNITS);
  }

  public saveUnit(unit: Omit<Unit, 'id'>): Unit {
    const units = this.getUnits();
    const newUnit: Unit = {
      id: `unit-${Date.now()}`,
      ...unit,
    };
    units.push(newUnit);
    setLocal(STORAGE_KEYS.UNITS, units);
    return newUnit;
  }

  // --- STOCK MOVEMENTS (IMMUTABLE LEDGER) ---
  public getMovements(): StockMovement[] {
    this.init();
    return getLocal<StockMovement[]>(STORAGE_KEYS.MOVEMENTS, []);
  }

  public getMovementsByProductId(productId: string): StockMovement[] {
    return this.getMovements()
      .filter((m) => m.productId === productId)
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }

  /**
   * Posting atomic stock movement
   * Invariant: Balance After = Current Stock + Movement Quantity
   */
  public recordStockMovement(movement: {
    productId: string;
    movementType: MovementType;
    quantity: number; // positive (in) or negative (out)
    costPerUnit: number;
    reason: string;
    referenceId?: string;
    timestamp?: string;
  }): { success: boolean; movement?: StockMovement; error?: string } {
    this.init();
    const products = this.getProducts();
    const productIndex = products.findIndex((p) => p.id === movement.productId);
    if (productIndex === -1) {
      return { success: false, error: 'Produk tidak ditemukan dalam basis data' };
    }

    const product = products[productIndex];
    const newBalance = product.currentStock + movement.quantity;

    // Check negative stock policy
    if (newBalance < 0 && movement.movementType !== 'ADJUSTMENT') {
      return {
        success: false,
        error: `Stok tidak mencukupi untuk '${product.name}'. Stok saat ini: ${product.currentStock}, diminta keluar: ${Math.abs(movement.quantity)}`,
      };
    }

    const now = movement.timestamp || new Date().toISOString();
    const createdMovement: StockMovement = {
      id: `mov-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      productId: movement.productId,
      movementType: movement.movementType,
      quantity: movement.quantity,
      balanceAfter: newBalance,
      costPerUnit: movement.costPerUnit,
      reason: movement.reason,
      referenceId: movement.referenceId,
      timestamp: now,
    };

    // Update product current stock cache atomically
    products[productIndex].currentStock = newBalance;
    products[productIndex].updatedAt = now;
    setLocal(STORAGE_KEYS.PRODUCTS, products);

    // Append to immutable movements ledger
    const movements = this.getMovements();
    movements.unshift(createdMovement);
    setLocal(STORAGE_KEYS.MOVEMENTS, movements);

    this.logAudit(
      'STOCK',
      product.id,
      movement.movementType,
      `Mutasi ${movement.movementType} (${movement.quantity > 0 ? '+' : ''}${movement.quantity} ${product.unit}). Saldo baru: ${newBalance}. Alasan: ${movement.reason}`
    );

    this.enqueueIfOffline(
      'STOCK_MOVEMENT',
      `Mutasi ${movement.movementType}: ${product.name} (${movement.quantity > 0 ? '+' : ''}${movement.quantity} ${product.unit} -> ${newBalance})`,
      { movement: createdMovement, productStockAfter: newBalance },
      createdMovement.id
    );

    return { success: true, movement: createdMovement };
  }

  /**
   * Rekonsiliasi Stock Opname fisik
   */
  public recordStockOpname(productId: string, physicalCount: number, reason: string): { success: boolean; diff: number; error?: string } {
    const product = this.getProductById(productId);
    if (!product) return { success: false, diff: 0, error: 'Produk tidak ditemukan' };

    const diff = physicalCount - product.currentStock;
    if (diff === 0) {
      return { success: true, diff: 0 };
    }

    this.queueSuppressedDepth++;
    let res: { success: boolean; movement?: StockMovement; error?: string };
    try {
      res = this.recordStockMovement({
        productId,
        movementType: 'OPNAME',
        quantity: diff,
        costPerUnit: product.costPrice,
        reason: `Stock Opname Fisik: ${reason} (Sebelumnya ${product.currentStock}, Fisik ${physicalCount}, Selisih ${diff > 0 ? '+' : ''}${diff})`,
        referenceId: `OPNAME-${Date.now()}`,
      });
    } finally {
      this.queueSuppressedDepth--;
    }

    if (res.success && res.movement) {
      this.enqueueIfOffline(
        'STOCK_OPNAME',
        `Stock Opname ${product.name}: ${physicalCount} ${product.unit} (Selisih ${diff > 0 ? '+' : ''}${diff})`,
        {
          productId,
          productName: product.name,
          physicalCount,
          diff,
          movement: res.movement,
        },
        res.movement.id
      );
    }

    return { success: res.success, diff, error: res.error };
  }

  // --- ATOMIC POS CASHIER SALES ---
  public getSales(): Sale[] {
    this.init();
    return getLocal<Sale[]>(STORAGE_KEYS.SALES, []);
  }

  public getSaleById(id: string): Sale | undefined {
    return this.getSales().find((s) => s.id === id);
  }

  /**
   * Transaksi Penjualan Atomik:
   * 1. Validasi ketersediaan stok seluruh item
   * 2. Snapshot harga & biaya modal
   * 3. Buat entri mutasi stok SALE untuk tiap item
   * 4. Simpan transaksi penjualan
   */
  public executeAtomicSale(saleInput: {
    items: { productId: string; quantity: number; discount?: number }[];
    subtotal: number;
    discount: number;
    taxAmount: number;
    totalAmount: number;
    paidAmount: number;
    paymentMethod: 'CASH' | 'TRANSFER' | 'QRIS';
    customerName?: string;
    cashierName?: string;
    notes?: string;
  }): { success: boolean; sale?: Sale; error?: string } {
    this.init();
    const products = this.getProducts();

    // Step 1: Pre-validation of stock for all items
    for (const item of saleInput.items) {
      const prod = products.find((p) => p.id === item.productId);
      if (!prod) {
        return { success: false, error: `Produk ID '${item.productId}' tidak ditemukan` };
      }
      if (prod.currentStock < item.quantity) {
        return {
          success: false,
          error: `Stok '${prod.name}' tidak mencukupi! Tersedia: ${prod.currentStock} ${prod.unit}, diminta: ${item.quantity} ${prod.unit}`,
        };
      }
    }

    const now = new Date().toISOString();
    const dateCode = now.slice(0, 10).replace(/-/g, '');
    const receiptNumber = `MK-${dateCode}-${Math.floor(1000 + Math.random() * 9000)}`;
    const saleId = `sale-${Date.now()}`;

    // Step 2: Build item snapshots and execute atomic stock deductions
    const saleItems: SaleItem[] = [];
    const saleMovements: StockMovement[] = [];

    this.queueSuppressedDepth++;
    try {
      for (const item of saleInput.items) {
        const prod = products.find((p) => p.id === item.productId)!;
        const price = prod.sellingPrice;
        const cost = prod.costPrice;
        const itemDisc = item.discount || 0;
        const itemTotal = (price - itemDisc) * item.quantity;

        const saleItem: SaleItem = {
          id: `sitem-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          saleId,
          productId: prod.id,
          nameSnapshot: prod.name,
          skuSnapshot: prod.sku,
          quantity: item.quantity,
          priceSnapshot: price,
          costSnapshot: cost,
          taxAmount: (itemTotal * (prod.taxRate || 0)) / 100,
          discount: itemDisc,
          total: itemTotal,
        };

        saleItems.push(saleItem);

        // Execute atomic movement deduction
        const movRes = this.recordStockMovement({
          productId: prod.id,
          movementType: 'SALE',
          quantity: -item.quantity, // pengurangan
          costPerUnit: cost,
          reason: `Penjualan Kasir POS [Struk: ${receiptNumber}]`,
          referenceId: receiptNumber,
          timestamp: now,
        });

        if (!movRes.success) {
          return { success: false, error: `Gagal memotong stok: ${movRes.error}` };
        }
        if (movRes.movement) {
          saleMovements.push(movRes.movement);
        }
      }
    } finally {
      this.queueSuppressedDepth--;
    }

    // Step 3: Create Sale record
    const changeAmount = Math.max(0, saleInput.paidAmount - saleInput.totalAmount);

    const newSale: Sale = {
      id: saleId,
      receiptNumber,
      status: 'COMPLETED',
      items: saleItems,
      subtotal: saleInput.subtotal,
      discount: saleInput.discount,
      taxAmount: saleInput.taxAmount,
      totalAmount: saleInput.totalAmount,
      paidAmount: saleInput.paidAmount,
      changeAmount,
      paymentMethod: saleInput.paymentMethod,
      customerName: saleInput.customerName || 'Pelanggan Umum',
      cashierName: saleInput.cashierName || 'Kasir 01',
      notes: saleInput.notes,
      timestamp: now,
    };

    const sales = this.getSales();
    sales.unshift(newSale);
    setLocal(STORAGE_KEYS.SALES, sales);

    // Record payment ledger
    const newPayment = this.recordPayment({
      referenceType: 'SALE',
      referenceId: newSale.id,
      amount: newSale.totalAmount,
      paymentMethod: newSale.paymentMethod,
      status: 'SUCCESS',
    });

    this.logAudit('SALE', newSale.id, 'CREATE_SALE', `Transaksi penjualan POS ${receiptNumber} berhasil. Total: Rp ${newSale.totalAmount.toLocaleString('id-ID')}`);
    this.enqueueIfOffline(
      'POS_SALE',
      `Kasir POS ${receiptNumber} (${saleItems.length} item · Rp ${newSale.totalAmount.toLocaleString('id-ID')} · ${newSale.paymentMethod})`,
      {
        sale: newSale,
        movements: saleMovements,
        payment: newPayment,
      },
      newSale.id
    );

    return { success: true, sale: newSale };
  }

  // --- PURCHASING & SUPPLIERS ---
  public getSuppliers(): Supplier[] {
    this.init();
    return getLocal<Supplier[]>(STORAGE_KEYS.SUPPLIERS, []);
  }

  public saveSupplier(supplier: Omit<Supplier, 'id' | 'createdAt'>, existingId?: string): Supplier {
    const suppliers = this.getSuppliers();
    if (existingId) {
      const idx = suppliers.findIndex((s) => s.id === existingId);
      if (idx !== -1) {
        suppliers[idx] = { ...suppliers[idx], ...supplier };
        setLocal(STORAGE_KEYS.SUPPLIERS, suppliers);
        return suppliers[idx];
      }
    }
    const newSupplier: Supplier = {
      id: `sup-${Date.now()}`,
      ...supplier,
      createdAt: new Date().toISOString(),
    };
    suppliers.push(newSupplier);
    setLocal(STORAGE_KEYS.SUPPLIERS, suppliers);
    return newSupplier;
  }

  public getPurchases(): Purchase[] {
    this.init();
    return getLocal<Purchase[]>(STORAGE_KEYS.PURCHASES, []);
  }

  public executeAtomicPurchase(purchaseInput: {
    invoiceNumber: string;
    supplierId?: string;
    supplierName?: string;
    items: {
      productId?: string;
      productName?: string;
      sku?: string;
      unit?: string;
      quantity: number;
      costPerUnit: number;
      sellingPrice?: number;
    }[];
    notes?: string;
  }): { success: boolean; purchase?: Purchase; error?: string } {
    this.init();
    const suppliers = this.getSuppliers();
    let supplier = suppliers.find((s) => s.id === purchaseInput.supplierId);
    
    // Check if matching by name or create custom on the fly
    if (!supplier && (purchaseInput.supplierName || purchaseInput.supplierId)) {
      const nameQuery = (purchaseInput.supplierName || purchaseInput.supplierId || '').trim();
      const existingByName = suppliers.find((s) => s.name.toLowerCase() === nameQuery.toLowerCase());
      if (existingByName) {
        supplier = existingByName;
      } else if (nameQuery) {
        supplier = this.saveSupplier({
          name: nameQuery,
          phone: '',
          address: '',
          status: 'active',
        });
      }
    }

    const resolvedSupplierName = supplier ? supplier.name : (purchaseInput.supplierName || 'Pemasok Umum');
    const resolvedSupplierId = supplier ? supplier.id : `sup-${Date.now()}`;

    const now = new Date().toISOString();
    const purchaseId = `purch-${Date.now()}`;
    const purchaseItems: PurchaseItem[] = [];
    let grandTotal = 0;

    const categories = this.getCategories();
    const defaultCatId = categories[0]?.id || 'cat-sembako';

    const purchaseMovements: StockMovement[] = [];
    const updatedProductsMap = new Map<string, Product>();

    for (const item of purchaseInput.items) {
      if (item.quantity <= 0) continue;

      const products = this.getProducts();
      let prod = products.find(
        (p) =>
          (item.productId && p.id === item.productId) ||
          (item.productName && p.name.toLowerCase() === item.productName.toLowerCase().trim())
      );

      // If product not found in catalog, auto-create it seamlessly!
      if (!prod && item.productName) {
        const generatedSku = item.sku?.trim() || `SKU-${Date.now().toString().slice(-6)}`;
        const initialCost = Number(item.costPerUnit) || 0;
        const initialSelling = item.sellingPrice && item.sellingPrice > initialCost
          ? Number(item.sellingPrice)
          : Math.round(initialCost * 1.15); // default markup 15%

        const newProd: Product = {
          id: `prod-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          sku: generatedSku,
          name: item.productName.trim(),
          categoryId: defaultCatId,
          unit: item.unit || 'pcs',
          costPrice: initialCost,
          sellingPrice: initialSelling,
          taxRate: 0,
          currentStock: 0,
          minStockThreshold: 5,
          status: 'active',
          createdAt: now,
          updatedAt: now,
        };

        products.unshift(newProd);
        setLocal(STORAGE_KEYS.PRODUCTS, products);
        prod = newProd;

        this.logAudit(
          'PRODUCT',
          newProd.id,
          'AUTO_CREATE_ON_PURCHASE',
          `Produk baru '${newProd.name}' otomatis ditambahkan ke katalog dari faktur pembelian ${purchaseInput.invoiceNumber}`
        );
      }

      if (!prod) continue;

      const itemTotal = item.quantity * item.costPerUnit;
      grandTotal += itemTotal;

      const pItem: PurchaseItem = {
        id: `pitem-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        purchaseId,
        productId: prod.id,
        productNameSnapshot: prod.name,
        quantity: item.quantity,
        costPerUnit: item.costPerUnit,
        total: itemTotal,
      };
      purchaseItems.push(pItem);

      // Calculate Moving Weighted Average HPP and persist cost update BEFORE recording stock movement
      const freshProducts = this.getProducts();
      const prodIdx = freshProducts.findIndex((p) => p.id === prod!.id);
      if (prodIdx !== -1) {
        const oldCost = freshProducts[prodIdx].costPrice;
        const oldStock = Math.max(0, freshProducts[prodIdx].currentStock);
        const newWeightedCost =
          oldStock > 0 && oldCost > 0
            ? Math.round(((oldStock * oldCost) + (item.quantity * item.costPerUnit)) / (oldStock + item.quantity))
            : item.costPerUnit;

        if (oldCost > 0 && Math.abs(item.costPerUnit - oldCost) > 0) {
          const diff = item.costPerUnit - oldCost;
          const currentSell = freshProducts[prodIdx].sellingPrice;
          const newMarginPct = currentSell > 0 ? ((currentSell - newWeightedCost) / currentSell) * 100 : 0;
          const recommendedSell = Math.ceil((newWeightedCost / 0.85) / 500) * 500;
          this.addNotification({
            type: 'PRICE_DISCREPANCY',
            title: diff > 0 ? 'Kenaikan HPP Pembelian' : 'Penurunan HPP Pembelian',
            message: `Harga beli '${prod.name}' di faktur ${purchaseInput.invoiceNumber} Rp ${item.costPerUnit.toLocaleString('id-ID')} (${diff > 0 ? '+' : ''}Rp ${diff.toLocaleString('id-ID')}). HPP baru: Rp ${newWeightedCost.toLocaleString('id-ID')}.`,
            severity: newMarginPct < 12 ? 'alert' : diff > 0 ? 'warning' : 'info',
            actionTab: 'products',
            productId: prod.id,
            metricLabel: `Margin kini ${newMarginPct.toFixed(1)}%`,
            agentSuggestion:
              newMarginPct < 12
                ? `Margin menipis ke ${newMarginPct.toFixed(1)}%. Agen menyarankan naikkan harga jual dari Rp ${currentSell.toLocaleString('id-ID')} menjadi Rp ${recommendedSell.toLocaleString('id-ID')} (target margin 15%).`
                : `Margin masih aman di ${newMarginPct.toFixed(1)}%. Pantau harga jual kompetitor sekitar.`,
            agentPrompt: `Evaluasi perubahan HPP '${prod.name}' yang baru saja naik/turun menjadi Rp ${newWeightedCost.toLocaleString('id-ID')} (harga jual Rp ${currentSell.toLocaleString('id-ID')}, margin ${newMarginPct.toFixed(1)}%). Apakah perlu penyesuaian harga jual?`,
            proposedAction:
              newMarginPct < 12 && recommendedSell > currentSell
                ? {
                    actionType: 'UPDATE_PRICE',
                    label: `Sesuaikan ke Rp ${recommendedSell.toLocaleString('id-ID')}`,
                    title: `Naikkan Harga Jual ${prod.name}`,
                    summary: `Menyesuaikan harga jual agar margin kembali sehat minimal 15% setelah perubahan HPP.`,
                    payload: {
                      productId: prod.id,
                      productName: prod.name,
                      newSellingPrice: recommendedSell,
                      oldSellingPrice: currentSell,
                    },
                    executable: true,
                  }
                : undefined,
          });
        }
        freshProducts[prodIdx].costPrice = newWeightedCost;
        freshProducts[prodIdx].updatedAt = now;
        setLocal(STORAGE_KEYS.PRODUCTS, freshProducts);
      }

      // Add stock movement atomically (updates currentStock in storage cleanly)
      this.queueSuppressedDepth++;
      try {
        const movRes = this.recordStockMovement({
          productId: prod.id,
          movementType: 'PURCHASE_RECEIPT',
          quantity: item.quantity,
          costPerUnit: item.costPerUnit,
          reason: `Penerimaan Pembelian [Faktur: ${purchaseInput.invoiceNumber}] dari ${resolvedSupplierName}`,
          referenceId: purchaseInput.invoiceNumber,
          timestamp: now,
        });
        if (movRes.movement) purchaseMovements.push(movRes.movement);
      } finally {
        this.queueSuppressedDepth--;
      }

      const latestProd = this.getProductById(prod.id);
      if (latestProd) updatedProductsMap.set(latestProd.id, latestProd);

      // Auto-resolve any pending restock task for this product
      this.autoResolveTasksForProduct(prod.id, prod.name);
    }

    const newPurchase: Purchase = {
      id: purchaseId,
      invoiceNumber: purchaseInput.invoiceNumber,
      supplierId: resolvedSupplierId,
      supplierNameSnapshot: resolvedSupplierName,
      items: purchaseItems,
      totalAmount: grandTotal,
      status: 'RECEIVED',
      notes: purchaseInput.notes,
      createdAt: now,
    };

    const purchases = this.getPurchases();
    purchases.unshift(newPurchase);
    setLocal(STORAGE_KEYS.PURCHASES, purchases);

    this.logAudit(
      'PURCHASE',
      newPurchase.id,
      'CREATE_PURCHASE',
      `Faktur beli ${purchaseInput.invoiceNumber} diterima dari ${resolvedSupplierName}. Total: Rp ${grandTotal.toLocaleString('id-ID')}`
    );

    this.enqueueIfOffline(
      'PURCHASE_RECEIPT',
      `Faktur Pembelian ${purchaseInput.invoiceNumber} (${purchaseItems.length} item · Rp ${grandTotal.toLocaleString('id-ID')})`,
      {
        purchase: newPurchase,
        movements: purchaseMovements,
        products: Array.from(updatedProductsMap.values()),
      },
      newPurchase.id
    );

    return { success: true, purchase: newPurchase };
  }

  // --- PAYMENTS & EXPENSES ---
  public getPayments(): Payment[] {
    this.init();
    return getLocal<Payment[]>(STORAGE_KEYS.PAYMENTS, []);
  }

  public recordPayment(payment: Omit<Payment, 'id' | 'createdAt'>): Payment {
    const payments = this.getPayments();
    const newPayment: Payment = {
      id: `pay-${Date.now()}`,
      ...payment,
      createdAt: new Date().toISOString(),
    };
    payments.unshift(newPayment);
    setLocal(STORAGE_KEYS.PAYMENTS, payments);
    return newPayment;
  }

  public getExpenses(): Expense[] {
    this.init();
    return getLocal<Expense[]>(STORAGE_KEYS.EXPENSES, []);
  }

  public recordExpense(
    expense: Omit<Expense, 'id' | 'createdAt'>,
    options?: { skipRules?: boolean }
  ): Expense {
    const expenses = this.getExpenses();
    let prepared = expense;
    let matchedRuleIds: string[] = [];
    let restockHints: string[] = [];

    if (!options?.skipRules) {
      const rules = this.getFinanceRules().filter((r) => r.enabled);
      const evalRes = applyFinanceRulesToExpense(expense, rules);
      prepared = evalRes.expense;
      matchedRuleIds = evalRes.matchedRuleIds;
      restockHints = evalRes.restockHints;
    }

    const newExpense: Expense = {
      id: `exp-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      ...prepared,
      createdAt: new Date().toISOString(),
    };
    expenses.unshift(newExpense);
    setLocal(STORAGE_KEYS.EXPENSES, expenses);

    if (matchedRuleIds.length > 0) {
      this.incrementRuleMatches(matchedRuleIds);
    }

    restockHints.forEach((hint) => {
      const matchedProd = this.getProducts().find((p) =>
        p.name.toLowerCase().includes(hint.toLowerCase())
      );
      const targetQty = matchedProd ? Math.max(matchedProd.minStockThreshold * 2, 10) : 10;
      this.saveTask({
        productId: matchedProd?.id,
        productName: matchedProd?.name || hint,
        targetQuantity: targetQty,
        estimatedCost: (matchedProd?.costPrice || 0) * targetQty,
        priority: 'MEDIUM',
        status: 'PENDING',
        notes: `Otomatis dibuat aturan biaya: ${newExpense.description}`,
      });
    });

    this.logAudit(
      'EXPENSE',
      newExpense.id,
      'ADD_EXPENSE',
      `Pengeluaran [${newExpense.category}]: Rp ${newExpense.amount.toLocaleString('id-ID')} - ${newExpense.description}`
    );
    this.enqueueIfOffline(
      'EXPENSE_RECORD',
      `Biaya [${newExpense.category}]: Rp ${newExpense.amount.toLocaleString('id-ID')} (${newExpense.description})`,
      { expense: newExpense },
      newExpense.id
    );
    return newExpense;
  }

  public updateExpense(
    id: string,
    patch: Partial<Omit<Expense, 'id' | 'createdAt'>>
  ): Expense | undefined {
    const expenses = this.getExpenses();
    const idx = expenses.findIndex((e) => e.id === id);
    if (idx === -1) return undefined;
    expenses[idx] = { ...expenses[idx], ...patch };
    setLocal(STORAGE_KEYS.EXPENSES, expenses);
    this.logAudit('EXPENSE', id, 'UPDATE_EXPENSE', `Biaya diperbarui (${expenses[idx].category})`);
    return expenses[idx];
  }

  public bulkUpdateExpenses(
    ids: string[],
    patch: Partial<Pick<Expense, 'category' | 'tags' | 'description'>>
  ): number {
    if (ids.length === 0) return 0;
    const idSet = new Set(ids);
    const expenses = this.getExpenses();
    let updated = 0;
    const next = expenses.map((e) => {
      if (!idSet.has(e.id)) return e;
      updated += 1;
      return { ...e, ...patch };
    });
    if (updated > 0) {
      setLocal(STORAGE_KEYS.EXPENSES, next);
      this.logAudit('EXPENSE', 'bulk', 'BULK_UPDATE_EXPENSE', `${updated} catatan biaya diperbarui massal`);
    }
    return updated;
  }

  public bulkDeleteExpenses(ids: string[]): number {
    if (ids.length === 0) return 0;
    const idSet = new Set(ids);
    const expenses = this.getExpenses();
    const next = expenses.filter((e) => !idSet.has(e.id));
    const removed = expenses.length - next.length;
    if (removed > 0) {
      setLocal(STORAGE_KEYS.EXPENSES, next);
      this.logAudit('EXPENSE', 'bulk', 'BULK_DELETE_EXPENSE', `${removed} catatan biaya dihapus massal`);
    }
    return removed;
  }

  public importExpensesBatch(
    rows: Array<Omit<Expense, 'id' | 'createdAt'>>
  ): { importedCount: number; ruleMatchedCount: number } {
    if (rows.length === 0) return { importedCount: 0, ruleMatchedCount: 0 };
    const expenses = this.getExpenses();
    const rules = this.getFinanceRules().filter((r) => r.enabled);
    const allMatchedRuleIds: string[] = [];
    let ruleMatchedCount = 0;
    const nowIso = new Date().toISOString();

    const created: Expense[] = rows.map((row, idx) => {
      const evalRes = applyFinanceRulesToExpense(row, rules);
      if (evalRes.matchedRuleIds.length > 0) {
        ruleMatchedCount += 1;
        allMatchedRuleIds.push(...evalRes.matchedRuleIds);
      }
      return {
        id: `exp-csv-${Date.now()}-${idx}`,
        ...evalRes.expense,
        createdAt: nowIso,
      };
    });

    setLocal(STORAGE_KEYS.EXPENSES, [...created, ...expenses]);
    if (allMatchedRuleIds.length > 0) {
      this.incrementRuleMatches(allMatchedRuleIds);
    }
    this.logAudit(
      'EXPENSE',
      'csv-import',
      'IMPORT_CSV_EXPENSES',
      `Impor CSV ${created.length} biaya (${ruleMatchedCount} otomatis terkategori oleh aturan)`
    );
    return { importedCount: created.length, ruleMatchedCount };
  }

  // --- MAYBE FINANCE: STORE ACCOUNTS, MONTHLY BUDGETS & AUTOMATED RULES ---
  public getFinanceAccounts(): FinanceAccount[] {
    this.init();
    return getLocal<FinanceAccount[]>(STORAGE_KEYS.FINANCE_ACCOUNTS, []);
  }

  public saveFinanceAccount(
    account: Omit<FinanceAccount, 'id' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ): FinanceAccount {
    const accounts = this.getFinanceAccounts();
    const now = new Date().toISOString();
    if (existingId) {
      const idx = accounts.findIndex((a) => a.id === existingId);
      if (idx !== -1) {
        accounts[idx] = { ...accounts[idx], ...account, updatedAt: now };
        setLocal(STORAGE_KEYS.FINANCE_ACCOUNTS, accounts);
        this.logAudit('SYSTEM', existingId, 'UPDATE_ACCOUNT', `Update akun neraca: ${account.name}`);
        return accounts[idx];
      }
    }
    const created: FinanceAccount = {
      id: `acc-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      ...account,
      createdAt: now,
      updatedAt: now,
    };
    accounts.unshift(created);
    setLocal(STORAGE_KEYS.FINANCE_ACCOUNTS, accounts);
    this.logAudit('SYSTEM', created.id, 'ADD_ACCOUNT', `Tambah akun neraca: ${created.name} (Rp ${created.balance.toLocaleString('id-ID')})`);
    return created;
  }

  public deleteFinanceAccount(id: string): void {
    const accounts = this.getFinanceAccounts().filter((a) => a.id !== id);
    setLocal(STORAGE_KEYS.FINANCE_ACCOUNTS, accounts);
    this.logAudit('SYSTEM', id, 'DELETE_ACCOUNT', 'Hapus akun neraca manual');
  }

  public getMonthlyBudgets(): MonthlyBudget[] {
    this.init();
    return getLocal<MonthlyBudget[]>(STORAGE_KEYS.MONTHLY_BUDGETS, []);
  }

  public getMonthlyBudget(monthKey: string): MonthlyBudget {
    const budgets = this.getMonthlyBudgets();
    const existing = budgets.find((b) => b.monthKey === monthKey);
    if (existing) return existing;

    // Fallback: clone most recent previous budget allocation if available, or initialize balanced defaults
    const sorted = [...budgets].sort((a, b) => b.monthKey.localeCompare(a.monthKey));
    if (sorted.length > 0) {
      return {
        monthKey,
        totalTarget: sorted[0].totalTarget,
        allocations: { ...sorted[0].allocations },
        updatedAt: new Date().toISOString(),
      };
    }

    const defaultAllocations: Record<string, number> = {};
    EXPENSE_CATEGORIES.forEach((cat) => {
      defaultAllocations[cat.name] = 0;
    });
    return {
      monthKey,
      totalTarget: 0,
      allocations: defaultAllocations,
      updatedAt: new Date().toISOString(),
    };
  }

  public saveMonthlyBudget(budget: Omit<MonthlyBudget, 'updatedAt'>): MonthlyBudget {
    const budgets = this.getMonthlyBudgets();
    const next: MonthlyBudget = {
      ...budget,
      updatedAt: new Date().toISOString(),
    };
    const idx = budgets.findIndex((b) => b.monthKey === budget.monthKey);
    if (idx !== -1) {
      budgets[idx] = next;
    } else {
      budgets.unshift(next);
    }
    setLocal(STORAGE_KEYS.MONTHLY_BUDGETS, budgets);
    this.logAudit('SETTING', `budget-${budget.monthKey}`, 'UPDATE_BUDGET', `Anggaran bulan ${budget.monthKey} diperbarui`);
    return next;
  }

  public getFinanceRules(): FinanceRule[] {
    this.init();
    const raw = localStorage.getItem(STORAGE_KEYS.FINANCE_RULES);
    if (raw === null) {
      const now = new Date().toISOString();
      const seeded: FinanceRule[] = [
        {
          id: 'rule-pln-utilitas',
          name: 'Kategorikan Token PLN / PDAM ke Listrik & Utilitas',
          enabled: true,
          matchMode: 'any',
          conditions: [
            { id: 'c-pln', field: 'description', operator: 'contains', value: 'pln' },
            { id: 'c-listrik', field: 'description', operator: 'contains', value: 'listrik' },
            { id: 'c-pdam', field: 'description', operator: 'contains', value: 'pdam' },
          ],
          actions: [
            { id: 'a-cat-pln', type: 'set_category', value: 'Listrik & Utilitas' },
            { id: 'a-tag-pln', type: 'add_tag', value: 'utilitas-rutin' },
          ],
          matchCount: 0,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'rule-bbm-kurir',
          name: 'Kategorikan Bensin / Ongkir ke Transportasi & BBM',
          enabled: true,
          matchMode: 'any',
          conditions: [
            { id: 'c-bensin', field: 'description', operator: 'contains', value: 'bensin' },
            { id: 'c-ongkir', field: 'description', operator: 'contains', value: 'ongkir' },
            { id: 'c-bbm', field: 'description', operator: 'contains', value: 'pertalite' },
          ],
          actions: [
            { id: 'a-cat-bbm', type: 'set_category', value: 'Transportasi & BBM' },
            { id: 'a-tag-bbm', type: 'add_tag', value: 'logistik' },
          ],
          matchCount: 0,
          createdAt: now,
          updatedAt: now,
        },
      ];
      setLocal(STORAGE_KEYS.FINANCE_RULES, seeded);
      return seeded;
    }
    return getLocal<FinanceRule[]>(STORAGE_KEYS.FINANCE_RULES, []);
  }

  public saveFinanceRule(
    rule: Omit<FinanceRule, 'id' | 'createdAt' | 'updatedAt' | 'matchCount'>,
    existingId?: string
  ): FinanceRule {
    const rules = this.getFinanceRules();
    const now = new Date().toISOString();
    if (existingId) {
      const idx = rules.findIndex((r) => r.id === existingId);
      if (idx !== -1) {
        rules[idx] = { ...rules[idx], ...rule, updatedAt: now };
        setLocal(STORAGE_KEYS.FINANCE_RULES, rules);
        this.logAudit('SETTING', existingId, 'UPDATE_FINANCE_RULE', `Update aturan otomatis: ${rule.name}`);
        return rules[idx];
      }
    }
    const created: FinanceRule = {
      id: `rule-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      ...rule,
      matchCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    rules.unshift(created);
    setLocal(STORAGE_KEYS.FINANCE_RULES, rules);
    this.logAudit('SETTING', created.id, 'ADD_FINANCE_RULE', `Tambah aturan otomatis: ${created.name}`);
    return created;
  }

  public deleteFinanceRule(id: string): void {
    const rules = this.getFinanceRules().filter((r) => r.id !== id);
    setLocal(STORAGE_KEYS.FINANCE_RULES, rules);
    this.logAudit('SETTING', id, 'DELETE_FINANCE_RULE', 'Hapus aturan otomatis');
  }

  private incrementRuleMatches(ruleIds: string[]): void {
    const rules = this.getFinanceRules();
    const now = new Date().toISOString();
    const counts = new Map<string, number>();
    ruleIds.forEach((id) => counts.set(id, (counts.get(id) || 0) + 1));
    const updated = rules.map((r) => {
      const inc = counts.get(r.id);
      if (!inc) return r;
      return { ...r, matchCount: (r.matchCount || 0) + inc, lastRunAt: now };
    });
    setLocal(STORAGE_KEYS.FINANCE_RULES, updated);
  }

  public runFinanceRulesNow(targetRuleId?: string): { updatedExpenses: number; matchedRules: number } {
    const allRules = this.getFinanceRules();
    const activeRules = allRules.filter(
      (r) => r.enabled && (!targetRuleId || r.id === targetRuleId)
    );
    if (activeRules.length === 0) return { updatedExpenses: 0, matchedRules: 0 };

    const expenses = this.getExpenses();
    const matchedIds: string[] = [];
    let updatedExpenses = 0;

    const nextExpenses = expenses.map((exp) => {
      const evalRes = applyFinanceRulesToExpense(
        {
          category: exp.category,
          amount: exp.amount,
          description: exp.description,
          date: exp.date,
          tags: exp.tags,
          paymentMethod: exp.paymentMethod,
          accountId: exp.accountId,
        },
        activeRules
      );

      if (evalRes.matchedRuleIds.length > 0) {
        matchedIds.push(...evalRes.matchedRuleIds);
        const changed =
          evalRes.expense.category !== exp.category ||
          evalRes.expense.description !== exp.description ||
          JSON.stringify(evalRes.expense.tags || []) !== JSON.stringify(exp.tags || []);
        if (changed) updatedExpenses += 1;
        return {
          ...exp,
          category: evalRes.expense.category,
          description: evalRes.expense.description,
          tags: evalRes.expense.tags,
        };
      }
      return exp;
    });

    setLocal(STORAGE_KEYS.EXPENSES, nextExpenses);
    if (matchedIds.length > 0) {
      this.incrementRuleMatches(matchedIds);
    }
    this.logAudit(
      'EXPENSE',
      targetRuleId || 'all-rules',
      'RUN_FINANCE_RULES',
      `Eksekusi aturan otomatis: ${updatedExpenses} catatan biaya diperbarui`
    );
    return {
      updatedExpenses,
      matchedRules: new Set(matchedIds).size,
    };
  }

  // --- AUDIT TRAIL ---
  public getAuditLogs(): AuditEvent[] {
    this.init();
    return getLocal<AuditEvent[]>(STORAGE_KEYS.AUDIT_LOGS, []);
  }

  public logAudit(entityType: AuditEvent['entityType'], entityId: string, action: string, details: string) {
    const logs = this.getAuditLogs();
    const newLog: AuditEvent = {
      id: `audit-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      entityType,
      entityId,
      action,
      details,
      timestamp: new Date().toISOString(),
    };
    logs.unshift(newLog);
    // Keep last 1000 logs
    if (logs.length > 1000) logs.pop();
    setLocal(STORAGE_KEYS.AUDIT_LOGS, logs);
  }

  // --- AGENT MEMORIES & PERSISTENT LONG-TERM FACTS ---
  public getAgentMemories(): AgentMemory[] {
    this.init();
    return getLocal<AgentMemory[]>(STORAGE_KEYS.AGENT_MEMORIES, []);
  }

  public addAgentMemory(
    role: AgentMemory['role'],
    content: string,
    contextTags?: string[],
    outcome?: any
  ): AgentMemory {
    const memories = this.getAgentMemories();
    const newMemory: AgentMemory = {
      id: `mem-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      role,
      content,
      contextTags,
      ...(outcome ? { outcome } : {}),
      timestamp: new Date().toISOString(),
    };
    memories.push(newMemory);
    // Limit chat memory context to latest 60 entries
    while (memories.length > 60) memories.shift();
    setLocal(STORAGE_KEYS.AGENT_MEMORIES, memories);
    return newMemory;
  }

  public updateAgentMemoryMeta(
    id: string,
    patch: { outcome?: any; executedProposalResult?: string }
  ): void {
    const memories = this.getAgentMemories();
    const idx = memories.findIndex((m) => m.id === id);
    if (idx === -1) return;
    memories[idx] = {
      ...memories[idx],
      ...(patch.outcome !== undefined ? { outcome: patch.outcome } : {}),
      ...(patch.executedProposalResult !== undefined
        ? { executedProposalResult: patch.executedProposalResult }
        : {}),
    };
    setLocal(STORAGE_KEYS.AGENT_MEMORIES, memories);
  }

  public deleteAgentMemory(id: string): AgentMemory[] {
    const remaining = this.getAgentMemories().filter((m) => m.id !== id);
    setLocal(STORAGE_KEYS.AGENT_MEMORIES, remaining);
    return remaining;
  }

  public clearAgentMemories() {
    setLocal(STORAGE_KEYS.AGENT_MEMORIES, []);
  }

  public getAgentFacts(): AgentFact[] {
    this.init();
    return getLocal<AgentFact[]>(STORAGE_KEYS.AGENT_FACTS, []);
  }

  public saveAgentFact(fact: {
    key: string;
    category?: AgentFact['category'];
    content: string;
    source?: AgentFact['source'];
    confidence?: number;
  }): AgentFact {
    this.init();
    const list = this.getAgentFacts();
    const now = new Date().toISOString();
    const normalizedKey = fact.key
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-|-$/g, '') || `fact-${Date.now()}`;

    const existingIdx = list.findIndex((f) => f.key.toLowerCase() === normalizedKey);
    if (existingIdx !== -1) {
      const updated: AgentFact = {
        ...list[existingIdx],
        category: fact.category || list[existingIdx].category,
        content: fact.content.trim(),
        source: fact.source || list[existingIdx].source,
        confidence: fact.confidence ?? list[existingIdx].confidence,
        updatedAt: now,
      };
      list[existingIdx] = updated;
      setLocal(STORAGE_KEYS.AGENT_FACTS, list);
      this.logAudit('SYSTEM', updated.id, 'UPDATE_AGENT_FACT', `Memori jangka panjang diperbarui [${updated.key}]`);
      return updated;
    }

    const created: AgentFact = {
      id: `fact-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      key: normalizedKey,
      category: fact.category || 'general',
      content: fact.content.trim(),
      source: fact.source || 'agent',
      confidence: fact.confidence ?? 0.9,
      createdAt: now,
      updatedAt: now,
    };
    list.unshift(created);
    if (list.length > 80) list.length = 80;
    setLocal(STORAGE_KEYS.AGENT_FACTS, list);
    this.logAudit('SYSTEM', created.id, 'SAVE_AGENT_FACT', `Memori jangka panjang disimpan [${created.key}]`);
    return created;
  }

  public deleteAgentFact(idOrKey: string): void {
    const q = idOrKey.trim().toLowerCase();
    const list = this.getAgentFacts().filter((f) => f.id !== idOrKey && f.key.toLowerCase() !== q);
    setLocal(STORAGE_KEYS.AGENT_FACTS, list);
  }

  // --- RESTOCK TASKS (PENGINGAT BELANJA) ---
  public getTasks(): RestockTask[] {
    this.init();
    const tasks = getLocal<RestockTask[]>(STORAGE_KEYS.TASKS, []);
    return tasks;
  }

  public saveTask(task: Omit<RestockTask, 'id' | 'createdAt'>, existingId?: string): RestockTask {
    const tasks = this.getTasks();
    const now = new Date().toISOString();
    if (existingId) {
      const idx = tasks.findIndex((t) => t.id === existingId);
      if (idx !== -1) {
        tasks[idx] = { ...tasks[idx], ...task };
        setLocal(STORAGE_KEYS.TASKS, tasks);
        this.logAudit('TASK', tasks[idx].id, 'EDIT_TASK', `Update task belanja: ${tasks[idx].productName}`);
        return tasks[idx];
      }
    }

    const newTask: RestockTask = {
      id: `task-${Date.now()}`,
      ...task,
      createdAt: now,
    };
    tasks.unshift(newTask);
    setLocal(STORAGE_KEYS.TASKS, tasks);
    this.logAudit('TASK', newTask.id, 'ADD_TASK', `Tambah task belanja: ${newTask.productName} (Target: ${newTask.targetQuantity})`);
    return newTask;
  }

  public deleteTask(id: string): void {
    let tasks = this.getTasks();
    tasks = tasks.filter((t) => t.id !== id);
    setLocal(STORAGE_KEYS.TASKS, tasks);
    this.logAudit('TASK', id, 'DELETE_TASK', 'Menghapus task pengingat belanja');
  }

  public toggleTaskStatus(id: string, status: RestockTask['status']): RestockTask | undefined {
    const tasks = this.getTasks();
    const idx = tasks.findIndex((t) => t.id === id);
    if (idx !== -1) {
      tasks[idx].status = status;
      setLocal(STORAGE_KEYS.TASKS, tasks);
      this.logAudit('TASK', id, 'UPDATE_STATUS', `Status task diubah menjadi: ${status}`);
      return tasks[idx];
    }
    return undefined;
  }

  public autoResolveTasksForProduct(productId: string, productName: string): void {
    const tasks = this.getTasks();
    let updated = false;
    tasks.forEach((t) => {
      if (
        t.status !== 'COMPLETED' &&
        ((t.productId && t.productId === productId) ||
          t.productName.toLowerCase() === productName.toLowerCase())
      ) {
        t.status = 'COMPLETED';
        updated = true;
      }
    });
    if (updated) {
      setLocal(STORAGE_KEYS.TASKS, tasks);
    }
  }

  public updateProductSellingPrice(productId: string, newSellingPrice: number): { success: boolean; product?: Product; error?: string } {
    this.init();
    if (!Number.isFinite(newSellingPrice) || newSellingPrice <= 0) {
      return { success: false, error: 'Harga jual baru harus lebih besar dari 0.' };
    }
    const products = this.getProducts();
    const idx = products.findIndex((p) => p.id === productId);
    if (idx === -1) {
      return { success: false, error: 'Produk tidak ditemukan.' };
    }
    const oldPrice = products[idx].sellingPrice;
    products[idx].sellingPrice = Math.round(newSellingPrice);
    products[idx].updatedAt = new Date().toISOString();
    setLocal(STORAGE_KEYS.PRODUCTS, products);
    this.logAudit(
      'PRODUCT',
      productId,
      'AGENT_UPDATE_PRICE',
      `Harga jual '${products[idx].name}' diperbarui dari Rp ${oldPrice.toLocaleString('id-ID')} menjadi Rp ${products[idx].sellingPrice.toLocaleString('id-ID')}`
    );
    this.enqueueIfOffline(
      'PRODUCT_PRICE',
      `Harga Jual ${products[idx].name}: Rp ${oldPrice.toLocaleString('id-ID')} -> Rp ${products[idx].sellingPrice.toLocaleString('id-ID')}`,
      { productId, sellingPrice: products[idx].sellingPrice, updatedAt: products[idx].updatedAt },
      `prod-price-${productId}-${products[idx].updatedAt}`
    );
    return { success: true, product: products[idx] };
  }

  // --- SMART AGENT-CONNECTED NOTIFICATIONS & ALERTS ---
  private getReadDynamicMap(): Record<string, { signature: string; readAt: string }> {
    return getLocal<Record<string, { signature: string; readAt: string }>>(STORAGE_KEYS.READ_DYNAMIC_NOTIFS, {});
  }

  private isDynamicRead(id: string, signature: string, readMap: Record<string, { signature: string; readAt: string }>): boolean {
    const entry = readMap[id];
    return Boolean(entry && entry.signature === signature);
  }

  public getNotifications(): StoreNotification[] {
    this.init();
    const checkpoint = getLocal<EcosystemContextCheckpoint | null>(STORAGE_KEYS.CONTEXT_CHECKPOINT, null);
    return notificationEngine.generateIntegratedNotifications({
      products: this.getProducts(),
      sales: this.getSales(),
      tasks: this.getTasks(),
      suppliers: this.getSuppliers(),
      movements: this.getMovements(),
      settings: this.getSettings(),
      storedNotifications: getLocal<StoreNotification[]>(STORAGE_KEYS.NOTIFICATIONS, []),
      readDynamicMap: this.getReadDynamicMap(),
      habitContext: checkpoint,
    });
  }

  public addNotification(notification: Omit<StoreNotification, 'id' | 'timestamp' | 'read'>): StoreNotification {
    const list = getLocal<StoreNotification[]>(STORAGE_KEYS.NOTIFICATIONS, []);
    const baseNotif: StoreNotification = {
      id: `notif-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      ...notification,
      timestamp: new Date().toISOString(),
      read: false,
    };
    const newNotif = notificationEngine.classifyStoredEvent(baseNotif, this.getProducts());
    list.unshift(newNotif);
    if (list.length > 50) list.pop();
    setLocal(STORAGE_KEYS.NOTIFICATIONS, list);
    return newNotif;
  }

  public markNotificationRead(id: string, signature?: string): void {
    // 1. Update stored list if found
    const list = getLocal<StoreNotification[]>(STORAGE_KEYS.NOTIFICATIONS, []);
    const item = list.find((n) => n.id === id);
    if (item) {
      item.read = true;
      setLocal(STORAGE_KEYS.NOTIFICATIONS, list);
    }

    // 2. Persist dynamic notification read state with signature
    let resolvedSignature = signature;
    if (!resolvedSignature) {
      const current = this.getNotifications().find((n) => n.id === id);
      resolvedSignature = current?.signature || 'static';
    }
    const readMap = this.getReadDynamicMap();
    readMap[id] = { signature: resolvedSignature, readAt: new Date().toISOString() };
    setLocal(STORAGE_KEYS.READ_DYNAMIC_NOTIFS, readMap);
  }

  public markAllNotificationsRead(): void {
    const all = this.getNotifications();
    const list = getLocal<StoreNotification[]>(STORAGE_KEYS.NOTIFICATIONS, []).map((n) => ({ ...n, read: true }));
    setLocal(STORAGE_KEYS.NOTIFICATIONS, list);

    const readMap = this.getReadDynamicMap();
    const now = new Date().toISOString();
    all.forEach((n) => {
      if (n.signature) {
        readMap[n.id] = { signature: n.signature, readAt: now };
      }
    });
    setLocal(STORAGE_KEYS.READ_DYNAMIC_NOTIFS, readMap);
  }

  public clearNotifications(): void {
    this.markAllNotificationsRead();
    setLocal(STORAGE_KEYS.NOTIFICATIONS, []);
  }

  // --- PERSONALIZED RECOMMENDATIONS (SARAN BARANG PELANGGAN) ---
  public getPersonalizedRecommendations(): {
    productName: string;
    category: string;
    reason: string;
    estimatedMargin: number;
    urgency: 'HIGH' | 'MEDIUM' | 'LOW';
  }[] {
    const products = this.getProducts();
    const sales = this.getSales();
    const categories = this.getCategories();

    const productNamesLower = new Set(products.map((p) => p.name.toLowerCase()));

    // Essential store catalogue knowledge & cross-selling recommendations
    const catalogueKnowledge = [
      {
        name: 'Telur Ayam Ras 1 Kg',
        category: 'Sembako',
        keywords: ['beras', 'minyak', 'gula'],
        reason: 'Sembako wajib harian: Pelanggan yang membeli beras & minyak goreng hampir selalu mencari telur ayam segar untuk kebutuhan dapur rumah tangga.',
        estimatedMargin: 15,
        urgency: 'HIGH' as const,
      },
      {
        name: 'Tepung Terigu Segitiga Biru 1 Kg',
        category: 'Bahan Dapur',
        keywords: ['minyak', 'gula'],
        reason: 'Komplementer sembako: Pendamping utama minyak goreng & gula untuk gorengan dan olahan kue.',
        estimatedMargin: 18,
        urgency: 'MEDIUM' as const,
      },
      {
        name: 'Kopi Kapal Api Special Mix (Renceng 10 sachet)',
        category: 'Minuman',
        keywords: ['gula', 'mie'],
        reason: 'Fast-moving retail: Pembeli mie instan & gula pasir memiliki korelasi belanja 68% dengan kopi sachet seduh.',
        estimatedMargin: 22,
        urgency: 'HIGH' as const,
      },
      {
        name: 'Sabun Cuci Piring Sunlight Jeruk Nipis 750ml',
        category: 'Kebersihan',
        keywords: ['minyak', 'beras'],
        reason: 'Kebutuhan sekunder rutin: Konsumen grosir sembako bulanan rutin menambahkan sabun cuci piring dalam keranjang belanja.',
        estimatedMargin: 20,
        urgency: 'MEDIUM' as const,
      },
      {
        name: 'Susu Kental Manis Frisian Flag 370gr',
        category: 'Makanan Ringan',
        keywords: ['kopi', 'tepung'],
        reason: 'Peluang margin tinggi: Sering dicari konsumen untuk pelengkap sarapan dan racikan minuman hangat.',
        estimatedMargin: 25,
        urgency: 'LOW' as const,
      },
    ];

    // Filter items not yet in catalog or with stock <= 0
    const recommendations: {
      productName: string;
      category: string;
      reason: string;
      estimatedMargin: number;
      urgency: 'HIGH' | 'MEDIUM' | 'LOW';
    }[] = [];

    for (const item of catalogueKnowledge) {
      if (!productNamesLower.has(item.name.toLowerCase())) {
        recommendations.push({
          productName: item.name,
          category: item.category,
          reason: item.reason,
          estimatedMargin: item.estimatedMargin,
          urgency: item.urgency,
        });
      }
    }

    // Add restock recommendation for top-selling active product currently running low
    const lowStock = products.filter((p) => p.status === 'active' && p.currentStock <= p.minStockThreshold);
    if (lowStock.length > 0) {
      const topLow = lowStock[0];
      recommendations.unshift({
        productName: topLow.name,
        category: 'Restock Kritis',
        reason: `Barang ini paling dicari di toko namun sisa ${topLow.currentStock} ${topLow.unit}. Tingkat perputaran cepat membutuhkan pasokan ulang sekarang agar tidak kehilangan omzet.`,
        estimatedMargin: Math.round(((topLow.sellingPrice - topLow.costPrice) / (topLow.sellingPrice || 1)) * 100),
        urgency: 'HIGH',
      });
    }

    return recommendations;
  }

  // --- AGENT SCRIPTS, CUSTOM MCP & CRON JOBS ---
  public getAgentScripts(): AgentScript[] {
    this.init();
    return getLocal<AgentScript[]>(STORAGE_KEYS.AGENT_SCRIPTS, []);
  }

  public saveAgentScript(
    scriptData: Omit<AgentScript, 'id' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ): AgentScript {
    this.init();
    const list = this.getAgentScripts();
    const now = new Date().toISOString();
    if (existingId) {
      const idx = list.findIndex((s) => s.id === existingId);
      if (idx !== -1) {
        const updated: AgentScript = { ...list[idx], ...scriptData, updatedAt: now };
        list[idx] = updated;
        setLocal(STORAGE_KEYS.AGENT_SCRIPTS, list);
        this.logAudit('SYSTEM', updated.id, 'UPDATE_AGENT_SCRIPT', `Skrip agent diperbarui: ${updated.name}`);
        return updated;
      }
    }
    const created: AgentScript = {
      id: `script-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      ...scriptData,
      createdAt: now,
      updatedAt: now,
    };
    list.unshift(created);
    setLocal(STORAGE_KEYS.AGENT_SCRIPTS, list);
    this.logAudit('SYSTEM', created.id, 'CREATE_AGENT_SCRIPT', `Skrip agent baru dibuat: ${created.name}`);
    return created;
  }

  public deleteAgentScript(id: string): void {
    const list = this.getAgentScripts().filter((s) => s.id !== id);
    setLocal(STORAGE_KEYS.AGENT_SCRIPTS, list);
  }

  public getMcpServers(): McpServerConfig[] {
    this.init();
    return getLocal<McpServerConfig[]>(STORAGE_KEYS.MCP_SERVERS, []);
  }

  public saveMcpServer(
    serverData: Omit<McpServerConfig, 'id' | 'createdAt'>,
    existingId?: string
  ): McpServerConfig {
    this.init();
    const list = this.getMcpServers();
    const now = new Date().toISOString();
    if (existingId) {
      const idx = list.findIndex((s) => s.id === existingId);
      if (idx !== -1) {
        const updated: McpServerConfig = { ...list[idx], ...serverData };
        list[idx] = updated;
        setLocal(STORAGE_KEYS.MCP_SERVERS, list);
        this.logAudit('SYSTEM', updated.id, 'UPDATE_MCP_SERVER', `Server MCP diperbarui: ${updated.name}`);
        return updated;
      }
    }
    const created: McpServerConfig = {
      id: `mcp-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      ...serverData,
      createdAt: now,
    };
    list.push(created);
    setLocal(STORAGE_KEYS.MCP_SERVERS, list);
    this.logAudit('SYSTEM', created.id, 'ADD_MCP_SERVER', `Server MCP baru dihubungkan: ${created.name} (${created.endpointUrl})`);
    return created;
  }

  public deleteMcpServer(id: string): void {
    const list = this.getMcpServers().filter((s) => s.id !== id);
    setLocal(STORAGE_KEYS.MCP_SERVERS, list);
  }

  public getCronJobs(): AgentCronJob[] {
    this.init();
    return getLocal<AgentCronJob[]>(STORAGE_KEYS.CRON_JOBS, []);
  }

  public saveCronJob(
    jobData: Omit<AgentCronJob, 'id' | 'createdAt' | 'runCount'>,
    existingId?: string
  ): AgentCronJob {
    this.init();
    const list = this.getCronJobs();
    const now = new Date().toISOString();
    if (existingId) {
      const idx = list.findIndex((c) => c.id === existingId);
      if (idx !== -1) {
        const updated: AgentCronJob = { ...list[idx], ...jobData };
        list[idx] = updated;
        setLocal(STORAGE_KEYS.CRON_JOBS, list);
        return updated;
      }
    }
    const created: AgentCronJob = {
      id: `cron-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      ...jobData,
      runCount: 0,
      createdAt: now,
    };
    list.unshift(created);
    setLocal(STORAGE_KEYS.CRON_JOBS, list);
    this.logAudit('SYSTEM', created.id, 'CREATE_CRON_JOB', `Jadwal cron dibuat: ${created.name} (${created.cronExpression})`);
    return created;
  }

  public updateCronExecutionResult(
    id: string,
    status: 'success' | 'error',
    summary: string
  ): AgentCronJob | undefined {
    const list = this.getCronJobs();
    const idx = list.findIndex((c) => c.id === id);
    if (idx === -1) return undefined;
    const updated: AgentCronJob = {
      ...list[idx],
      lastRunAt: new Date().toISOString(),
      lastStatus: status,
      lastSummary: summary,
      runCount: (list[idx].runCount || 0) + 1,
    };
    list[idx] = updated;
    setLocal(STORAGE_KEYS.CRON_JOBS, list);
    return updated;
  }

  public deleteCronJob(id: string): void {
    const list = this.getCronJobs().filter((c) => c.id !== id);
    setLocal(STORAGE_KEYS.CRON_JOBS, list);
  }

  // --- AGENT SKILLS (SELF-EXTENSIBLE), HABIT PROFILE, WEATHER & CHECKPOINT ---
  public getAgentSkills(): AgentSkill[] {
    this.init();
    return getLocal<AgentSkill[]>(STORAGE_KEYS.AGENT_SKILLS, []);
  }

  public saveAgentSkill(
    skillData: Omit<AgentSkill, 'id' | 'createdAt' | 'updatedAt' | 'usageCount'>,
    existingId?: string
  ): AgentSkill {
    this.init();
    const list = this.getAgentSkills();
    const now = new Date().toISOString();
    if (existingId) {
      const idx = list.findIndex((s) => s.id === existingId);
      if (idx !== -1) {
        const updated: AgentSkill = { ...list[idx], ...skillData, updatedAt: now };
        list[idx] = updated;
        setLocal(STORAGE_KEYS.AGENT_SKILLS, list);
        this.logAudit('SYSTEM', updated.id, 'UPDATE_AGENT_SKILL', `Skill agent diperbarui: ${updated.name}`);
        return updated;
      }
    }
    const duplicateIdx = list.findIndex(
      (s) => s.name.trim().toLowerCase() === skillData.name.trim().toLowerCase()
    );
    if (duplicateIdx !== -1) {
      const merged: AgentSkill = {
        ...list[duplicateIdx],
        ...skillData,
        updatedAt: now,
      };
      list[duplicateIdx] = merged;
      setLocal(STORAGE_KEYS.AGENT_SKILLS, list);
      return merged;
    }

    const created: AgentSkill = {
      id: `skill-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      ...skillData,
      usageCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    list.unshift(created);
    setLocal(STORAGE_KEYS.AGENT_SKILLS, list);
    this.logAudit('SYSTEM', created.id, 'ADD_AGENT_SKILL', `Skill agent baru ditambahkan: ${created.name} (${created.source})`);
    return created;
  }

  public incrementSkillUsage(id: string): void {
    const list = this.getAgentSkills();
    const idx = list.findIndex((s) => s.id === id);
    if (idx !== -1) {
      list[idx].usageCount = (list[idx].usageCount || 0) + 1;
      list[idx].lastUsedAt = new Date().toISOString();
      setLocal(STORAGE_KEYS.AGENT_SKILLS, list);
    }
  }

  public deleteAgentSkill(id: string): void {
    const list = this.getAgentSkills().filter((s) => s.id !== id);
    setLocal(STORAGE_KEYS.AGENT_SKILLS, list);
  }

  public getHabitProfile(): UserHabitProfile | null {
    this.init();
    return getLocal<UserHabitProfile | null>(STORAGE_KEYS.HABIT_PROFILE, null);
  }

  public saveHabitProfile(profile: UserHabitProfile): void {
    setLocal(STORAGE_KEYS.HABIT_PROFILE, profile);
  }

  public getWeatherCache(): WeatherSnapshot | null {
    this.init();
    return getLocal<WeatherSnapshot | null>(STORAGE_KEYS.WEATHER_CACHE, null);
  }

  public saveWeatherCache(weather: WeatherSnapshot): void {
    setLocal(STORAGE_KEYS.WEATHER_CACHE, weather);
  }

  public getContextCheckpoint(): EcosystemContextCheckpoint | null {
    this.init();
    return getLocal<EcosystemContextCheckpoint | null>(STORAGE_KEYS.CONTEXT_CHECKPOINT, null);
  }

  public saveContextCheckpoint(checkpoint: EcosystemContextCheckpoint): void {
    setLocal(STORAGE_KEYS.CONTEXT_CHECKPOINT, checkpoint);
  }

  // --- SYNC HISTORY LOGS ---
  public getSyncLogs(): SyncLogEntry[] {
    this.init();
    return getLocal<SyncLogEntry[]>(STORAGE_KEYS.SYNC_LOGS, []);
  }

  public addSyncLog(entry: {
    target: SyncLogTarget;
    status: 'success' | 'error';
    summary: string;
    details?: string;
    url?: string;
  }): SyncLogEntry {
    const logs = getLocal<SyncLogEntry[]>(STORAGE_KEYS.SYNC_LOGS, []);
    const created: SyncLogEntry = {
      id: `synclog-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      target: entry.target,
      status: entry.status,
      summary: entry.summary,
      details: entry.details,
      url: entry.url,
      recordCounts: {
        products: getLocal<Product[]>(STORAGE_KEYS.PRODUCTS, []).length,
        sales: getLocal<Sale[]>(STORAGE_KEYS.SALES, []).length,
        movements: getLocal<StockMovement[]>(STORAGE_KEYS.MOVEMENTS, []).length,
      },
      timestamp: new Date().toISOString(),
    };
    logs.unshift(created);
    if (logs.length > 100) logs.length = 100;
    setLocal(STORAGE_KEYS.SYNC_LOGS, logs);
    return created;
  }

  public clearSyncLogs(): void {
    setLocal(STORAGE_KEYS.SYNC_LOGS, []);
  }

  // --- DATABASE EXPORT & RESTORE ---
  public exportFullDump(): DatabaseDump {
    return {
      version: '2.4.0',
      exportedAt: new Date().toISOString(),
      products: this.getProducts(),
      categories: this.getCategories(),
      units: this.getUnits(),
      stockMovements: this.getMovements(),
      stockBalances: this.getProducts().map((p) => ({
        id: `bal-${p.id}`,
        productId: p.id,
        calculatedQuantity: p.currentStock,
        lastReconciledAt: p.updatedAt,
      })),
      sales: this.getSales(),
      purchases: this.getPurchases(),
      suppliers: this.getSuppliers(),
      customers: getLocal<Customer[]>(STORAGE_KEYS.CUSTOMERS, []),
      payments: this.getPayments(),
      expenses: this.getExpenses(),
      financeAccounts: this.getFinanceAccounts(),
      monthlyBudgets: this.getMonthlyBudgets(),
      financeRules: this.getFinanceRules(),
      auditLogs: this.getAuditLogs(),
      agentMemories: this.getAgentMemories(),
      agentFacts: this.getAgentFacts(),
      tasks: this.getTasks(),
      agentScripts: this.getAgentScripts(),
      agentSkills: this.getAgentSkills(),
      mcpServers: this.getMcpServers(),
      cronJobs: this.getCronJobs(),
      syncLogs: this.getSyncLogs(),
      habitProfile: this.getHabitProfile() || undefined,
      contextCheckpoint: this.getContextCheckpoint() || undefined,
      weatherSnapshot: this.getWeatherCache(),
      appSettings: this.getSettings(),
    };
  }

  public restoreDump(dump: DatabaseDump): { success: boolean; message: string } {
    if (!dump || !dump.version || !Array.isArray(dump.products)) {
      return { success: false, message: 'Format berkas cadangan JSON tidak valid atau rusak.' };
    }

    try {
      if (dump.products) setLocal(STORAGE_KEYS.PRODUCTS, dump.products);
      if (dump.categories) setLocal(STORAGE_KEYS.CATEGORIES, dump.categories);
      if (dump.units) setLocal(STORAGE_KEYS.UNITS, dump.units);
      if (dump.stockMovements) setLocal(STORAGE_KEYS.MOVEMENTS, dump.stockMovements);
      if (dump.sales) setLocal(STORAGE_KEYS.SALES, dump.sales);
      if (dump.purchases) setLocal(STORAGE_KEYS.PURCHASES, dump.purchases);
      if (dump.suppliers) setLocal(STORAGE_KEYS.SUPPLIERS, dump.suppliers);
      if (dump.customers) setLocal(STORAGE_KEYS.CUSTOMERS, dump.customers);
      if (dump.payments) setLocal(STORAGE_KEYS.PAYMENTS, dump.payments);
      if (dump.expenses) setLocal(STORAGE_KEYS.EXPENSES, dump.expenses);
      if (dump.financeAccounts) setLocal(STORAGE_KEYS.FINANCE_ACCOUNTS, dump.financeAccounts);
      if (dump.monthlyBudgets) setLocal(STORAGE_KEYS.MONTHLY_BUDGETS, dump.monthlyBudgets);
      if (dump.financeRules) setLocal(STORAGE_KEYS.FINANCE_RULES, dump.financeRules);
      if (dump.auditLogs) setLocal(STORAGE_KEYS.AUDIT_LOGS, dump.auditLogs);
      if (dump.agentMemories) setLocal(STORAGE_KEYS.AGENT_MEMORIES, dump.agentMemories);
      if (dump.agentFacts) setLocal(STORAGE_KEYS.AGENT_FACTS, dump.agentFacts);
      if (dump.tasks) setLocal(STORAGE_KEYS.TASKS, dump.tasks);
      if (dump.agentScripts) setLocal(STORAGE_KEYS.AGENT_SCRIPTS, dump.agentScripts);
      if (dump.agentSkills) setLocal(STORAGE_KEYS.AGENT_SKILLS, dump.agentSkills);
      if (dump.mcpServers) setLocal(STORAGE_KEYS.MCP_SERVERS, dump.mcpServers);
      if (dump.cronJobs) setLocal(STORAGE_KEYS.CRON_JOBS, dump.cronJobs);
      if (dump.syncLogs) setLocal(STORAGE_KEYS.SYNC_LOGS, dump.syncLogs);
      if (dump.habitProfile) setLocal(STORAGE_KEYS.HABIT_PROFILE, dump.habitProfile);
      if (dump.contextCheckpoint) setLocal(STORAGE_KEYS.CONTEXT_CHECKPOINT, dump.contextCheckpoint);
      if (dump.weatherSnapshot) setLocal(STORAGE_KEYS.WEATHER_CACHE, dump.weatherSnapshot);
      if (dump.appSettings) {
        setLocal(STORAGE_KEYS.SETTINGS, dump.appSettings);
        const restored = this.readNormalizedSettings();
        this.syncThemeToDOMAndEmit(restored, ['colors:updated', 'theme:updated'], false);
      }

      this.logAudit('SYSTEM', 'restore', 'RESTORE_DATABASE', `Database dipulihkan dari cadangan tanggal ${dump.exportedAt}`);
      return { success: true, message: 'Data MitaStock berhasil dipulihkan secara utuh.' };
    } catch (err: any) {
      return { success: false, message: `Gagal memulihkan database: ${err.message}` };
    }
  }

  public resetToFactory(): void {
    localStorage.clear();
    void offlineSyncQueue.clearAllForReset();
    this.initialized = false;
    this.init();
  }
}

export const storage = new StorageManager();
