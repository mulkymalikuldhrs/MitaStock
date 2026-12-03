/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface Product {
  id: string;
  sku: string;
  barcode?: string;
  name: string;
  categoryId: string;
  unit: string; // 'pcs', 'pack', 'dus', 'kg', 'liter', etc.
  costPrice: number; // HPP (Harga Pokok Penjualan)
  sellingPrice: number; // Harga Jual
  taxRate: number; // Persentase pajak produk (misal 0% atau 11%)
  currentStock: number; // Saldo fisik saat ini (cache rekonsiliasi ledger)
  minStockThreshold: number; // Batas peringatan stok menipis
  status: 'active' | 'archived';
  notes?: string;
  imageUrl?: string; // Foto produk (auto-identified, custom upload, atau SVG fallback)
  imageSource?: 'auto' | 'custom' | 'generated';
  specsSummary?: string; // Ringkasan ukuran/berat/kemasan hasil ekstraksi otomatis
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  name: string;
  description?: string;
  color?: string; // hex color for tag/badge
  status: 'active' | 'archived';
}

export interface Unit {
  id: string;
  name: string;
  symbol: string;
  allowDecimals: boolean; // false untuk pcs/dus, true untuk kg/liter
}

export type MovementType =
  | 'INITIAL'           // Saldo awal saat produk dibuat
  | 'IN'                // Masuk umum / restock manual
  | 'OUT'               // Keluar umum / rusak / kedaluwarsa / pemakaian toko
  | 'ADJUSTMENT'        // Penyesuaian selisih
  | 'OPNAME'            // Hasil rekonsiliasi audit fisik
  | 'SALE'              // Pengurangan atomik dari transaksi kasir POS
  | 'PURCHASE_RECEIPT'; // Penambahan dari faktur pembelian supplier

export interface StockMovement {
  id: string;
  productId: string;
  movementType: MovementType;
  quantity: number; // positif (masuk) atau negatif (keluar)
  balanceAfter: number; // saldo setelah mutasi ini diposting
  costPerUnit: number; // biaya modal saat mutasi
  reason: string;
  referenceId?: string; // No Struk Sale, No Faktur Beli, atau ID Opname
  timestamp: string;
}

export interface StockBalance {
  id: string;
  productId: string;
  calculatedQuantity: number;
  lastReconciledAt: string;
}

export interface SaleItem {
  id: string;
  saleId: string;
  productId: string;
  nameSnapshot: string;
  skuSnapshot: string;
  quantity: number;
  priceSnapshot: number; // harga jual saat transaksi
  costSnapshot: number;  // HPP saat transaksi untuk kalkulasi laba kotor
  taxAmount: number;
  discount: number;
  total: number;
}

export interface Sale {
  id: string;
  receiptNumber: string; // misal: "MK-20261108-001"
  status: 'COMPLETED' | 'VOIDED';
  items: SaleItem[];
  subtotal: number;
  discount: number;
  taxAmount: number;
  totalAmount: number;
  paidAmount: number;
  changeAmount: number;
  paymentMethod: 'CASH' | 'TRANSFER' | 'QRIS';
  customerName?: string;
  cashierName?: string;
  notes?: string;
  timestamp: string;
}

export interface PurchaseItem {
  id: string;
  purchaseId: string;
  productId: string;
  productNameSnapshot: string;
  quantity: number;
  costPerUnit: number;
  total: number;
}

export interface Purchase {
  id: string;
  invoiceNumber: string;
  supplierId: string;
  supplierNameSnapshot: string;
  items: PurchaseItem[];
  totalAmount: number;
  status: 'RECEIVED' | 'DRAFT';
  notes?: string;
  createdAt: string;
}

export interface Supplier {
  id: string;
  name: string;
  phone?: string;
  address?: string;
  notes?: string;
  status: 'active' | 'archived';
  createdAt: string;
}

export interface Customer {
  id: string;
  name: string;
  phone?: string;
  address?: string;
  notes?: string;
  createdAt: string;
}

export interface Payment {
  id: string;
  referenceType: 'SALE' | 'PURCHASE';
  referenceId: string;
  amount: number;
  paymentMethod: string;
  status: 'SUCCESS' | 'REFUNDED';
  createdAt: string;
}

export interface Expense {
  id: string;
  category: string; // Listrik & Utilitas, Sewa Tempat, Gaji Karyawan, Transportasi & BBM, Perlengkapan Toko, Lain-lain
  amount: number;
  description: string;
  date: string;
  tags?: string[];
  paymentMethod?: string;
  accountId?: string;
  createdAt: string;
}

export type FinanceAccountClassification = 'asset' | 'liability';
export type FinanceAccountGroup = 'cash' | 'bank' | 'qris' | 'receivable' | 'debt' | 'other';

export interface FinanceAccount {
  id: string;
  name: string;
  institution?: string;
  classification: FinanceAccountClassification;
  group: FinanceAccountGroup;
  balance: number;
  notes?: string;
  updatedAt: string;
  createdAt: string;
}

export interface MonthlyBudget {
  monthKey: string; // YYYY-MM
  totalTarget: number;
  allocations: Record<string, number>;
  updatedAt: string;
}

export type FinanceRuleConditionField = 'description' | 'category' | 'amount' | 'paymentMethod';
export type FinanceRuleConditionOperator = 'contains' | 'equals' | 'gt' | 'lt';

export interface FinanceRuleCondition {
  id: string;
  field: FinanceRuleConditionField;
  operator: FinanceRuleConditionOperator;
  value: string;
}

export type FinanceRuleActionType = 'set_category' | 'add_tag' | 'append_note' | 'create_restock_task';

export interface FinanceRuleAction {
  id: string;
  type: FinanceRuleActionType;
  value: string;
}

export interface FinanceRule {
  id: string;
  name: string;
  enabled: boolean;
  matchMode: 'all' | 'any';
  conditions: FinanceRuleCondition[];
  actions: FinanceRuleAction[];
  matchCount: number;
  lastRunAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditEvent {
  id: string;
  entityType: 'PRODUCT' | 'STOCK' | 'SALE' | 'PURCHASE' | 'SETTING' | 'SYSTEM' | 'EXPENSE' | 'TASK';
  entityId: string;
  action: string;
  details: string;
  timestamp: string;
}

export interface AgentMemory {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  contextTags?: string[];
  outcome?: any;
  executedProposalResult?: string;
  timestamp: string;
}

export interface AgentFact {
  id: string;
  key: string;
  category: 'preference' | 'rule' | 'supplier' | 'pricing' | 'insight' | 'general';
  content: string;
  source: 'user' | 'agent' | 'system';
  confidence?: number;
  createdAt: string;
  updatedAt: string;
}

export interface RestockTask {
  id: string;
  productId?: string;
  productName: string;
  targetQuantity: number;
  supplierName?: string;
  estimatedCost: number;
  priority: 'HIGH' | 'MEDIUM' | 'LOW';
  status: 'PENDING' | 'ORDERED' | 'COMPLETED';
  dueDate?: string;
  notes?: string;
  createdAt: string;
}

export type NotificationUrgency = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export type NotificationCategory =
  | 'INVENTORY_REPLENISHMENT'
  | 'PRICING_MARGIN'
  | 'SALES_INTELLIGENCE'
  | 'SYNC_OPERATIONS'
  | 'HABIT_CONTEXT';

export type AgentSpecialty =
  | 'INVENTORY_AGENT'
  | 'PRICING_AGENT'
  | 'SALES_AGENT'
  | 'OPERATIONS_AGENT'
  | 'HABIT_CONTEXT_AGENT';

export interface PrecomputedAgentPrompt {
  id: string;
  agentRole: AgentSpecialty;
  agentTitle: string;
  actionLabel: string;
  prompt: string;
  expectedOutcome: string;
}

export interface NotificationAgentAction {
  actionType:
    | 'CREATE_PURCHASE'
    | 'ADD_PRODUCT'
    | 'RESTOCK_TASK'
    | 'STOCK_MUTATION'
    | 'SYNC_SHEETS'
    | 'UPDATE_PRICE'
    | 'RUN_AUDIT'
    | 'NONE';
  label: string;
  title: string;
  summary: string;
  payload: Record<string, any>;
  executable: boolean;
}

export interface StoreNotification {
  id: string;
  type:
    | 'LOW_STOCK'
    | 'PRICE_DISCREPANCY'
    | 'SALES_TREND'
    | 'RESTOCK_SUGGESTION'
    | 'SYNC_DETECTED'
    | 'HABIT_ALERT'
    | 'WEATHER_GREETING';
  title: string;
  message: string;
  severity: 'warning' | 'info' | 'success' | 'alert';
  urgency?: NotificationUrgency;
  urgencyScore?: number; // 0-100 ranking score
  category?: NotificationCategory;
  targetAgent?: AgentSpecialty;
  timestamp: string;
  read: boolean;
  actionTab?: string;
  productId?: string;
  agentSuggestion?: string;
  agentPrompt?: string;
  precomputedPrompts?: PrecomputedAgentPrompt[];
  aiEnrichedSummary?: string;
  metricLabel?: string;
  signature?: string;
  proposedAction?: NotificationAgentAction;
}

export type DesignSurfaceStyle =
  | 'skeuomorphism'
  | 'glassmorphism'
  | 'neomorphism'
  | 'mono'
  | 'minimal'
  | 'rock';

export interface GlassThemeConfig {
  designStyle?: DesignSurfaceStyle;
  primaryHex: string; // e.g. '#059669' (emerald), '#4f46e5' (indigo), etc.
  glassOpacity: number; // 0.1 to 0.95
  glassBlur: number; // 4 to 32
  borderGlow: boolean;
  saturation: number; // 80 to 150
  wallpaperPreset?: 'none' | 'glass-mesh' | 'rock-slate' | 'emerald-aurora' | 'custom';
  wallpaperCustomUrl?: string;
  wallpaperOpacity?: number; // 0.08 to 0.85
  wallpaperBlur?: number; // 0 to 24
}

export interface GoogleSyncConfig {
  spreadsheetUrl: string; // Direct Google Sheets URL or ID
  spreadsheetId: string;
  sheetTabName: string;
  autoSyncOnTransaction: boolean;
  notifyOnRemoteChange?: boolean;
  lastSyncedAt?: string;
  lastRemoteChecksum?: string;
}

export interface TerminalLog {
  id: string;
  command: string;
  output: string;
  isError: boolean;
  timestamp: string;
}

export type BuiltinSmallModelId =
  | 'cactus-needle-nano-v1'
  | 'cactus-store-qwen-micro'
  | 'smol-kasir-offline';

export type LocalWebGpuModelId =
  | 'HuggingFaceTB/SmolLM2-135M-Instruct'
  | 'HuggingFaceTB/SmolLM2-360M-Instruct'
  | 'onnx-community/Qwen2.5-0.5B-Instruct';

export interface AIConfig {
  provider: 'gemini' | 'local-ai' | 'hybrid' | 'builtin-slm' | 'ollama' | 'custom' | 'off';
  baseUrl: string; // default Built-in/Gemini: '', Ollama: 'http://localhost:11434/v1', Custom: 'https://api.openai.com/v1'
  apiKey?: string; // Optional untuk 3rd party provider
  model: string;   // default Built-in: 'cactus-needle-nano-v1', Gemini: 'gemini-4-hydrogen', Local AI: 'HuggingFaceTB/SmolLM2-135M-Instruct'
  builtinModel?: BuiltinSmallModelId;
  localWebGpuModel?: LocalWebGpuModelId | string;
  preferLocalForRoutine?: boolean; // Hemat billing: tugas rutin diproses lokal tanpa kuota cloud
  temperature: number;
  systemPrompt: string;
}

export interface TelegramConfig {
  enabled: boolean;
  botToken: string;
  chatId: string;
  sendDailyReport: boolean;
  sendLowStockAlert: boolean;
  lastTestedAt?: string;
}

export interface WhatsAppConfig {
  enabled: boolean;
  status: 'disconnected' | 'connecting' | 'connected';
  phoneNumber: string;
  qrCodeValue?: string;
  sendDigitalReceipt: boolean;
}

export interface AgentScript {
  id: string;
  name: string;
  description: string;
  code: string;
  language: 'javascript';
  trigger: 'manual' | 'cron' | 'event';
  status: 'active' | 'draft';
  lastRunAt?: string;
  lastOutput?: string;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AgentSkill {
  id: string;
  name: string;
  description: string;
  triggerKeywords: string[];
  instructions: string;
  codeSnippet?: string;
  source: 'system' | 'agent' | 'user';
  enabled: boolean;
  usageCount: number;
  lastUsedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface WeatherSnapshot {
  city: string;
  resolvedLocation: string;
  temperatureC: number;
  humidityPct: number;
  windKmh: number;
  precipitationMm: number;
  weatherCode: number;
  conditionLabel: string;
  demandHint: string;
  fetchedAt: string;
  isFallback?: boolean;
}

export interface UserHabitProfile {
  tabVisits: Record<string, number>;
  hourlyActivity: number[]; // length 24 histogram
  dailyCounts: Record<string, number>; // YYYY-MM-DD -> actions count
  recentActions: {
    tab: string;
    action: string;
    topic?: string;
    timestamp: string;
  }[];
  lastInteractionAt: string;
  lastTab: string;
  lastTopic: string;
  totalInteractions: number;
  updatedAt: string;
}

export interface EcosystemContextCheckpoint {
  greeting: string;
  city: string;
  timezone: string;
  localTimeStr: string;
  localHour: number;
  lastInteractionAt: string;
  hoursSinceLastInteraction: number;
  lastTab: string;
  lastTopic: string;
  todayActions: number;
  rollingBaselineAvg: number;
  habitDropPct: number;
  peakHours: number[];
  topTabs: { tab: string; count: number }[];
  weather?: WeatherSnapshot | null;
  activeSkillsCount: number;
  compactNarrative: string;
  savedAt: string;
}

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema?: Record<string, any>;
}

export interface McpServerConfig {
  id: string;
  name: string;
  transport: 'http-jsonrpc' | 'builtin-store';
  endpointUrl: string;
  authToken?: string;
  enabled: boolean;
  status: 'connected' | 'disconnected' | 'error';
  tools: McpToolDefinition[];
  lastSyncedAt?: string;
  lastError?: string;
  createdAt: string;
}

export interface AgentCronJob {
  id: string;
  name: string;
  description: string;
  cronExpression: string;
  taskType:
    | 'AUTONOMOUS_AUDIT'
    | 'RUN_SCRIPT'
    | 'CALL_MCP_TOOL'
    | 'SYNC_WORKSPACE'
    | 'AI_PROMPT_ROUTINE';
  targetId?: string; // scriptId or mcpServerId
  toolName?: string;
  payloadJson?: string;
  prompt?: string;
  enabled: boolean;
  lastRunAt?: string;
  lastStatus?: 'success' | 'error';
  lastSummary?: string;
  runCount: number;
  createdAt: string;
}

export interface AgentInitiativeSignal {
  id: string;
  urgency: NotificationUrgency;
  title: string;
  rationale: string;
  recommendedActionType:
    | 'RUN_CODE'
    | 'SCHEDULE_CRON'
    | 'CONNECT_MCP'
    | 'SYNC_WORKSPACE'
    | 'RESTOCK_ORDER'
    | 'OPEN_AGENT';
  actionLabel: string;
  suggestedPrompt: string;
  detectedAt: string;
}

export interface DelegatedSubAgentTrace {
  role: string;
  specialty: string;
  task: string;
  status: 'completed' | 'skipped' | 'running';
  finding: string;
}

export interface AgentReportExport {
  shouldGenerate: boolean;
  title: string;
  format: 'markdown' | 'csv' | 'json' | 'html';
  filename: string;
  content: string;
}

export interface WorkspaceSyncState {
  localFolderName?: string;
  serverFolderPath: string;
  googleEmail?: string;
  googleFolderId?: string;
  googleFolderUrl?: string;
  googleSpreadsheetId?: string;
  googleSpreadsheetUrl?: string;
  autoSyncOnOnline: boolean;
  autoSyncOnMutation: boolean;
  lastLocalSyncAt?: string;
  lastCloudSyncAt?: string;
  lastSyncStatus?: 'synced' | 'pending' | 'offline' | 'error';
  lastError?: string;
}

export type SyncLogTarget =
  | 'server-local'
  | 'browser-folder'
  | 'google-drive'
  | 'google-sheets-webhook'
  | 'offline-batch-queue';

export interface SyncLogEntry {
  id: string;
  target: SyncLogTarget;
  status: 'success' | 'error';
  summary: string;
  details?: string;
  recordCounts?: {
    products: number;
    sales: number;
    movements: number;
  };
  url?: string;
  timestamp: string;
}

export type OfflineQueueEntityType =
  | 'POS_SALE'
  | 'STOCK_MOVEMENT'
  | 'STOCK_OPNAME'
  | 'PURCHASE_RECEIPT'
  | 'PRODUCT_UPSERT'
  | 'PRODUCT_PRICE'
  | 'PRODUCT_STATUS'
  | 'EXPENSE_RECORD';

export type OfflineQueueItemStatus = 'pending' | 'syncing' | 'synced' | 'failed';

export interface OfflineQueueItem {
  id: string;
  idempotencyKey: string;
  entityType: OfflineQueueEntityType;
  summary: string;
  payload: Record<string, any>;
  status: OfflineQueueItemStatus;
  attempts: number;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
  syncedAt?: string;
}

export interface OfflineQueueSnapshot {
  supportedIndexedDb: boolean;
  ready: boolean;
  isFlushing: boolean;
  pendingCount: number;
  failedCount: number;
  syncedCount: number;
  totalCount: number;
  lastFlushAt?: string;
  lastBatchMessage?: string;
  lastBatchError?: string;
  items: OfflineQueueItem[];
}

export type WidgetSize = 'compact' | 'wide' | 'full';
export type WidgetShape = 'classic' | 'soft' | 'sharp';
export type DashboardWidgetKind =
  | 'kpi'
  | 'finance-pulse'
  | 'weather-habit'
  | 'low-stock'
  | 'recommendations'
  | 'recent-sales'
  | 'addon-chart'
  | 'external';

export interface DashboardWidgetConfig {
  id: string;
  kind: DashboardWidgetKind;
  title: string;
  enabled: boolean;
  size: WidgetSize;
  shape: WidgetShape;
  order: number;
  chartConfig?: {
    mode: 'product-compare' | 'period-compare' | 'revenue-trend' | 'cashflow-sankey';
    productIds?: string[];
    periodUnit?: 'day' | 'week' | 'month' | 'year';
  };
  externalUrl?: string;
  externalNote?: string;
}

export interface CustomDockItem {
  id: string;
  label: string;
  iconName: string;
  actionType: 'tab' | 'agent-prompt' | 'export-excel' | 'scanner' | 'external-url';
  target: string;
  enabled: boolean;
  order: number;
}

export interface DockBuiltInOrderItem {
  id: string;
  enabled: boolean;
  order: number;
}

export interface DockConfig {
  builtInItems: DockBuiltInOrderItem[];
  customItems: CustomDockItem[];
}

export interface ExportPreferences {
  dateFormat: 'auto-iso' | 'id-full' | 'date-time-local' | 'custom';
  customDateLabel?: string;
  includeThemeAccent: boolean;
}

export interface AudioFeedbackConfig {
  soundEnabled: boolean;
  vibrateEnabled: boolean;
  introSoundEnabled: boolean;
}

export interface BackgroundNotifConfig {
  enabled: boolean;
  notifyOnCriticalStock: boolean;
  notifyOnHabitDrop: boolean;
  notifyOnSyncError: boolean;
}

export interface AppSettings {
  storeName: string;
  appName: string;
  appIconUrl: string; // base64 data url atau asset path
  tagline: string;
  address: string;
  city?: string; // Kota untuk cuaca & sapaan lokal
  timezone?: string; // IANA timezone mis. 'Asia/Jakarta'
  gpsWeatherEnabled?: boolean;
  lastGpsCoords?: { lat: number; lon: number; updatedAt: string };
  agentMetaPrompt?: string; // Built-in hidden self-improving prompt updated autonomously by AI Agent
  phone: string;
  receiptFooter: string;
  currencyCode: string; // default "IDR"
  currencySymbol: string; // default "Rp"
  defaultTaxRate: number; // default 0%
  taxEnabled: boolean;
  themePreference: 'system' | 'light' | 'dark';
  syncUrl?: string; // Google Apps Script Webhook URL
  syncTarget: 'local' | 'google-sheets' | 'both';
  googleSync: GoogleSyncConfig;
  glassTheme: GlassThemeConfig;
  workspaceSync: WorkspaceSyncState;
  qrisConfig: import('../core/qrisEngine').QRISConfig;
  aiConfig: AIConfig;
  telegramConfig: TelegramConfig;
  whatsappConfig: WhatsAppConfig;
  dashboardWidgets?: DashboardWidgetConfig[];
  dockConfig?: DockConfig;
  exportPreferences?: ExportPreferences;
  audioFeedback?: AudioFeedbackConfig;
  backgroundNotifications?: BackgroundNotifConfig;
  updatedAt: string;
}

export interface DatabaseDump {
  version: string;
  exportedAt: string;
  products: Product[];
  categories: Category[];
  units: Unit[];
  stockMovements: StockMovement[];
  stockBalances: StockBalance[];
  sales: Sale[];
  purchases: Purchase[];
  suppliers: Supplier[];
  customers: Customer[];
  payments: Payment[];
  expenses: Expense[];
  financeAccounts?: FinanceAccount[];
  monthlyBudgets?: MonthlyBudget[];
  financeRules?: FinanceRule[];
  auditLogs: AuditEvent[];
  agentMemories: AgentMemory[];
  agentFacts?: AgentFact[];
  tasks: RestockTask[];
  agentScripts?: AgentScript[];
  agentSkills?: AgentSkill[];
  mcpServers?: McpServerConfig[];
  cronJobs?: AgentCronJob[];
  syncLogs?: SyncLogEntry[];
  habitProfile?: UserHabitProfile;
  contextCheckpoint?: EcosystemContextCheckpoint;
  weatherSnapshot?: WeatherSnapshot | null;
  appSettings: AppSettings;
}
