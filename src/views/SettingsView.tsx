/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import {
  Upload,
  Image as ImageIcon,
  RotateCcw,
  Store,
  DollarSign,
  Layers,
  Database,
  Download,
  UploadCloud,
  CheckCircle2,
  AlertCircle,
  FileSpreadsheet,
  Trash2,
  Plus,
  QrCode,
  CreditCard,
  Palette,
  ExternalLink,
  RefreshCw,
  Sun,
  Moon,
  Monitor,
  Bot,
  FolderOpen,
  CloudUpload,
  PlugZap,
  LogOut,
  HardDrive,
  Smartphone,
  MapPin,
  BookOpen,
  Cpu,
  SendHorizontal,
  Clock,
  Play,
  Sparkles,
  Info,
  Volume2,
  BellRing,
  Calendar,
  XCircle,
  Cloud,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { storage } from '../core/storage';
import { getLocalDateKey } from '../core/dateUtils';
import {
  compressImageToBase64,
  processAndCropImage,
  updateBrowserFavicon,
} from '../core/imageProcessor';
import { ExportEngine } from '../core/export';
import { QRISEngine, BankAccountConfig, EWalletConfig } from '../core/qrisEngine';
import {
  AgentCronJob,
  AgentSkill,
  AudioFeedbackConfig,
  BackgroundNotifConfig,
  BuiltinSmallModelId,
  DatabaseDump,
  ExportPreferences,
  GlassThemeConfig,
  McpServerConfig,
  OfflineQueueEntityType,
  OfflineQueueSnapshot,
  SyncLogEntry,
} from '../types';
import {
  BUILTIN_SLM_MODELS,
  LOCAL_SMALL_LLM_PRESETS,
} from '../core/builtinSmallLlm';
import {
  formatMegabytes,
  LOCAL_WEBGPU_MODELS,
  localTransformersLlm,
  LocalTransformersState,
} from '../core/localTransformersLlm';
import { intelligentAiCache, IntelligentCacheSnapshot } from '../core/intelligentAiCache';
import { offlineSyncQueue } from '../core/offlineSyncQueue';
import { isValidHexColor, normalizeHexColor } from '../core/glassTheme';
import { useTheme } from '../core/useTheme';
import { COLOR_PRESETS, DESIGN_STYLE_OPTIONS } from '../components/GlassCustomizerModal';
import { DEFAULT_MITASTOCK_LOGO, WALLPAPER_PRESETS } from '../core/brandAssets';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { WorkspaceConfirmModal } from '../components/WorkspaceConfirmModal';
import { PWAInstallButton } from '../components/PWAInstallButton';
import {
  getGoogleAccessToken,
  getCurrentGoogleUser,
  googleSignIn,
  googleSignOut,
  initGoogleAuth,
} from '../core/googleAuth';
import {
  fetchServerLocalFolderStatus,
  getGoogleSyncPreview,
  GoogleSyncPreview,
  LocalFolderStatus,
  pickAndSyncBrowserLocalFolder,
  restoreFromServerLocalFolder,
  syncExistingBrowserFolderIfActive,
  syncToGoogleDriveAndSheets,
  syncToServerLocalFolder,
} from '../core/googleWorkspaceSync';
import { agentHarness } from '../core/agentHarness';
import { habitEngine } from '../core/habitEngine';
import { feedbackAudio } from '../core/feedbackAudio';
import { backgroundNotifier } from '../core/backgroundNotifier';

const OFFLINE_ENTITY_LABELS: Record<OfflineQueueEntityType, string> = {
  POS_SALE: 'Kasir POS',
  STOCK_MOVEMENT: 'Mutasi Stok',
  STOCK_OPNAME: 'Stock Opname',
  PURCHASE_RECEIPT: 'Faktur Belanja',
  PRODUCT_UPSERT: 'Simpan Produk',
  PRODUCT_PRICE: 'Ubah Harga',
  PRODUCT_STATUS: 'Status Produk',
  EXPENSE_RECORD: 'Biaya Usaha',
};

interface SettingsViewProps {
  onRefresh: () => void;
  onOpenGlassCustomizer?: () => void;
}

const normalizeWhatsAppPhone = (raw: string): string => {
  const digits = raw.replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('62')) return digits;
  return `62${digits}`;
};

type SettingsCategoryTab = 'store' | 'appearance' | 'ai' | 'payments' | 'sync';

export const SettingsView: React.FC<SettingsViewProps> = ({ onRefresh, onOpenGlassCustomizer }) => {
  const [settingsTab, setSettingsTab] = useState<SettingsCategoryTab>('store');
  const currentSettings = storage.getSettings();
  const categories = storage.getCategories();
  const units = storage.getUnits();

  // Central Theme & Real-Time Event Emitter state
  const { glassTheme, themePreference, setThemePreference, updateGlassTheme } = useTheme();
  const [hexInput, setHexInput] = useState(glassTheme.primaryHex || '#059669');

  useEffect(() => {
    setHexInput(glassTheme.primaryHex || '#059669');
  }, [glassTheme.primaryHex]);

  // 1. App Branding & Icon state
  const [appName, setAppName] = useState(currentSettings.appName || 'MitaStock');
  const [appIconPreview, setAppIconPreview] = useState(currentSettings.appIconUrl || '');
  const [isProcessingIcon, setIsProcessingIcon] = useState(false);

  // 2. Store Profile, Location & Tax state
  const [storeName, setStoreName] = useState(currentSettings.storeName || 'UD. MITA KEUNA');
  const [tagline, setTagline] = useState(currentSettings.tagline || '');
  const [address, setAddress] = useState(currentSettings.address || '');
  const [phone, setPhone] = useState(currentSettings.phone || '');
  const [city, setCity] = useState(
    currentSettings.city || currentSettings.qrisConfig?.city || 'Jakarta'
  );
  const [timezone, setTimezone] = useState(
    currentSettings.timezone ||
      (typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'Asia/Jakarta') ||
      'Asia/Jakarta'
  );
  const [gpsWeatherEnabled, setGpsWeatherEnabled] = useState(
    currentSettings.gpsWeatherEnabled !== false
  );
  const [isSyncingGps, setIsSyncingGps] = useState(false);
  const [gpsNotice, setGpsNotice] = useState('');
  const [receiptFooter, setReceiptFooter] = useState(currentSettings.receiptFooter || '');
  const [currencySymbol, setCurrencySymbol] = useState(currentSettings.currencySymbol || 'Rp');
  const [currencyCode, setCurrencyCode] = useState(currentSettings.currencyCode || 'IDR');
  const [taxRate, setTaxRate] = useState<number>(currentSettings.defaultTaxRate || 0);
  const [taxEnabled, setTaxEnabled] = useState(currentSettings.taxEnabled || false);

  // 3. Unified Skills, Custom MCP & Cron state
  const [agentSkills, setAgentSkills] = useState<AgentSkill[]>(() => storage.getAgentSkills());
  const [mcpServers, setMcpServers] = useState<McpServerConfig[]>(() => storage.getMcpServers());
  const [cronJobs, setCronJobs] = useState<AgentCronJob[]>(() => storage.getCronJobs());

  const [newSkillName, setNewSkillName] = useState('');
  const [newSkillKeywords, setNewSkillKeywords] = useState('');
  const [newSkillInstructions, setNewSkillInstructions] = useState('');
  const [skillNotice, setSkillNotice] = useState('');

  const [mcpName, setMcpName] = useState('');
  const [mcpUrl, setMcpUrl] = useState('');
  const [mcpToken, setMcpToken] = useState('');
  const [isConnectingMcp, setIsConnectingMcp] = useState(false);
  const [mcpNotice, setMcpNotice] = useState('');
  const [mcpTestOutput, setMcpTestOutput] = useState<{ label: string; text: string } | null>(null);

  const [cronName, setCronName] = useState('');
  const [cronExpr, setCronExpr] = useState('0 8 * * *');
  const [cronTaskType, setCronTaskType] = useState<AgentCronJob['taskType']>('AUTONOMOUS_AUDIT');
  const [cronPrompt, setCronPrompt] = useState('');
  const [cronNotice, setCronNotice] = useState('');

  // 4. AI Model, Cloud AI / Local AI (WebGPU/Transformers.js), Built-in Small LLM & System Prompt state
  const [aiProvider, setAiProvider] = useState(currentSettings.aiConfig.provider);
  const [aiBaseUrl, setAiBaseUrl] = useState(currentSettings.aiConfig.baseUrl || '');
  const [aiModel, setAiModel] = useState(currentSettings.aiConfig.model || 'cactus-needle-nano-v1');
  const [aiBuiltinModel, setAiBuiltinModel] = useState<BuiltinSmallModelId>(
    currentSettings.aiConfig.builtinModel || 'cactus-needle-nano-v1'
  );
  const [localWebGpuModel, setLocalWebGpuModel] = useState<string>(
    currentSettings.aiConfig.localWebGpuModel || LOCAL_WEBGPU_MODELS[0].id
  );
  const [localLlmState, setLocalLlmState] = useState<LocalTransformersState>(() =>
    localTransformersLlm.getState()
  );
  const [aiCacheSnapshot, setAiCacheSnapshot] = useState<IntelligentCacheSnapshot>(() =>
    intelligentAiCache.getSnapshot()
  );
  const [isDeviceOnline, setIsDeviceOnline] = useState<boolean>(() =>
    agentHarness.isDeviceOnline()
  );
  const [preferLocalForRoutine, setPreferLocalForRoutine] = useState<boolean>(
    currentSettings.aiConfig.preferLocalForRoutine !== false
  );
  const [aiApiKey, setAiApiKey] = useState(currentSettings.aiConfig.apiKey || '');
  const [aiTemperature, setAiTemperature] = useState(currentSettings.aiConfig.temperature ?? 0.3);
  const [aiSystemPrompt, setAiSystemPrompt] = useState(currentSettings.aiConfig.systemPrompt || '');
  const [aiConfigStatus, setAiConfigStatus] = useState('');
  const [isTestingLlm, setIsTestingLlm] = useState(false);
  const [llmTestResult, setLlmTestResult] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    localTransformersLlm.setSelectedModelId(localWebGpuModel);
    const unsubLocal = localTransformersLlm.subscribe(() => {
      setLocalLlmState(localTransformersLlm.getState());
    });
    const unsubCache = intelligentAiCache.subscribe(() => {
      setAiCacheSnapshot(intelligentAiCache.getSnapshot());
    });
    const unsubAgent = agentHarness.subscribe(() => {
      setIsDeviceOnline(agentHarness.isDeviceOnline());
    });
    return () => {
      unsubLocal();
      unsubCache();
      unsubAgent();
    };
  }, [localWebGpuModel]);

  // 5. QRIS, Bank, Telegram & WhatsApp state
  const [qrisNmid, setQrisNmid] = useState(currentSettings.qrisConfig?.nmid || 'ID1020000000000');
  const [qrisMerchantName, setQrisMerchantName] = useState(
    currentSettings.qrisConfig?.merchantName || currentSettings.storeName || 'UD. MITA KEUNA'
  );
  const [qrisMerchantCity, setQrisMerchantCity] = useState(
    currentSettings.qrisConfig?.city || 'JAKARTA'
  );
  const [qrisPostalCode, setQrisPostalCode] = useState(
    currentSettings.qrisConfig?.postalCode || '12345'
  );
  const [bankAccounts, setBankAccounts] = useState<BankAccountConfig[]>(
    currentSettings.qrisConfig?.bankAccounts || []
  );
  const [ewallets, setEwallets] = useState<EWalletConfig[]>(
    currentSettings.qrisConfig?.eWallets || []
  );
  const [previewQRUrl, setPreviewQRUrl] = useState<string>('');
  const [newBankName, setNewBankName] = useState('BRI');
  const [newBankNumber, setNewBankNumber] = useState('');
  const [newBankHolder, setNewBankHolder] = useState('');
  const [newWalletType, setNewWalletType] = useState<EWalletConfig['walletType']>('DANA');
  const [newWalletNumber, setNewWalletNumber] = useState('');
  const [newWalletHolder, setNewWalletHolder] = useState('');

  const [botToken, setBotToken] = useState(currentSettings.telegramConfig.botToken || '');
  const [chatId, setChatId] = useState(currentSettings.telegramConfig.chatId || '');
  const [tgAlertLowStock, setTgAlertLowStock] = useState(
    currentSettings.telegramConfig.sendLowStockAlert
  );
  const [tgAlertDaily, setTgAlertDaily] = useState(currentSettings.telegramConfig.sendDailyReport);
  const [tgStatus, setTgStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isTestingTg, setIsTestingTg] = useState(false);

  const [waPhone, setWaPhone] = useState(
    currentSettings.whatsappConfig.phoneNumber || currentSettings.phone || ''
  );
  const [waSendDigitalReceipt, setWaSendDigitalReceipt] = useState(
    currentSettings.whatsappConfig.sendDigitalReceipt ?? true
  );
  const [waConnected, setWaConnected] = useState(
    currentSettings.whatsappConfig.status === 'connected'
  );
  const [waQrDataUrl, setWaQrDataUrl] = useState('');
  const [waStatusMsg, setWaStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // 7. Google Drive, Sheets & Local Workspace Sync state
  const [spreadsheetUrl, setSpreadsheetUrl] = useState(
    currentSettings.googleSync?.spreadsheetUrl || ''
  );
  const [syncUrl, setSyncUrl] = useState(currentSettings.syncUrl || '');
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(
    currentSettings.googleSync?.autoSyncOnTransaction ?? true
  );
  const [notifyOnRemoteChange, setNotifyOnRemoteChange] = useState(
    currentSettings.googleSync?.notifyOnRemoteChange ?? true
  );
  const [sheetValidationStatus, setSheetValidationStatus] = useState<string>('');
  const [isSyncingWebhook, setIsSyncingWebhook] = useState(false);

  const [googleEmail, setGoogleEmail] = useState<string>(
    getCurrentGoogleUser()?.email || currentSettings.workspaceSync?.googleEmail || ''
  );
  const [hasGoogleToken, setHasGoogleToken] = useState<boolean>(Boolean(getGoogleAccessToken()));
  const [isGoogleSigningIn, setIsGoogleSigningIn] = useState(false);
  const [cloudPreview, setCloudPreview] = useState<GoogleSyncPreview | null>(null);
  const [isSyncingGoogle, setIsSyncingGoogle] = useState(false);
  const [googleSyncMessage, setGoogleSyncMessage] = useState('');
  const [localStatus, setLocalStatus] = useState<LocalFolderStatus | null>(null);
  const [localSyncMsg, setLocalSyncMsg] = useState('');
  const [workspaceSyncPrefs, setWorkspaceSyncPrefs] = useState(currentSettings.workspaceSync);
  const [syncLogs, setSyncLogs] = useState<SyncLogEntry[]>(() => storage.getSyncLogs());
  const [syncLogFilter, setSyncLogFilter] = useState<'ALL' | 'success' | 'error'>('ALL');
  const [isSyncingAll, setIsSyncingAll] = useState(false);
  const [queueSnapshot, setQueueSnapshot] = useState<OfflineQueueSnapshot>(() =>
    offlineSyncQueue.getSnapshot()
  );
  const [batchSyncMsg, setBatchSyncMsg] = useState('');
  const [serverBatchStatus, setServerBatchStatus] = useState<{
    totalBatches: number;
    totalProcessedKeys: number;
    lastBatchAt: string | null;
  } | null>(null);

  // Audio (<1s), Haptic, Background Notifications & Export Format state
  const [audioCfg, setAudioCfg] = useState<AudioFeedbackConfig>(
    currentSettings.audioFeedback || {
      soundEnabled: true,
      vibrateEnabled: true,
      introSoundEnabled: true,
    }
  );
  const [bgNotifCfg, setBgNotifCfg] = useState<BackgroundNotifConfig>(
    currentSettings.backgroundNotifications || {
      enabled: true,
      notifyOnCriticalStock: true,
      notifyOnHabitDrop: true,
      notifyOnSyncError: true,
    }
  );
  const [osNotifPerm, setOsNotifPerm] = useState<string>(() =>
    backgroundNotifier.getPermissionStatus()
  );
  const [bgTestMsg, setBgTestMsg] = useState('');
  const [exportPrefs, setExportPrefs] = useState<ExportPreferences>(
    currentSettings.exportPreferences || {
      dateFormat: 'auto-iso',
      customDateLabel: '',
      includeThemeAccent: true,
    }
  );

  // 8. Category & Unit states
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState('#10B981');
  const [newUnitName, setNewUnitName] = useState('');
  const [newUnitSymbol, setNewUnitSymbol] = useState('');
  const [newUnitDecimal, setNewUnitDecimal] = useState(false);

  // General Feedback
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const wallpaperInputRef = useRef<HTMLInputElement | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const reloadAutomationLists = () => {
    setAgentSkills(storage.getAgentSkills());
    setMcpServers(storage.getMcpServers());
    setCronJobs(storage.getCronJobs());
    setSyncLogs(storage.getSyncLogs());
  };

  const refreshServerBatchStatus = async () => {
    try {
      const res = await fetch('/api/sync/batch-status', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setServerBatchStatus({
          totalBatches: Number(data.totalBatches || 0),
          totalProcessedKeys: Number(data.totalProcessedKeys || 0),
          lastBatchAt: data.lastBatchAt || null,
        });
      }
    } catch {
      // Ignore when offline
    }
  };

  useEffect(() => {
    const unsubAuth = initGoogleAuth(
      (user) => {
        setGoogleEmail(user.email || 'Akun Google');
        setHasGoogleToken(true);
      },
      () => {
        setHasGoogleToken(Boolean(getGoogleAccessToken()));
      }
    );
    const unsubHarness = agentHarness.subscribe(reloadAutomationLists);
    const unsubQueue = offlineSyncQueue.subscribe(() => {
      setQueueSnapshot(offlineSyncQueue.getSnapshot());
    });
    void offlineSyncQueue.init().then(() => {
      setQueueSnapshot(offlineSyncQueue.getSnapshot());
    });
    fetchServerLocalFolderStatus().then((st) => {
      if (st) setLocalStatus(st);
    });
    void refreshServerBatchStatus();
    return () => {
      unsubAuth();
      unsubHarness();
      unsubQueue();
    };
  }, []);

  // QRIS Preview
  useEffect(() => {
    const payload = QRISEngine.generateQRISPayload(
      {
        enabled: true,
        nmid: qrisNmid,
        merchantName: qrisMerchantName,
        city: qrisMerchantCity,
        postalCode: qrisPostalCode,
        merchantCategoryCode: '5411',
        bankAccounts,
        eWallets: ewallets,
      },
      50000
    );
    QRISEngine.generateQRCodeDataURL(payload).then((url) => setPreviewQRUrl(url));
  }, [qrisNmid, qrisMerchantName, qrisMerchantCity, qrisPostalCode, bankAccounts, ewallets]);

  // WhatsApp QR Preview
  const normalizedWaPhone = normalizeWhatsAppPhone(waPhone);
  const waDirectUrl = normalizedWaPhone
    ? `https://wa.me/${normalizedWaPhone}?text=${encodeURIComponent(
        `Halo ${storeName}, saya ingin memesan / menanyakan stok barang.`
      )}`
    : '';

  useEffect(() => {
    if (!waDirectUrl) {
      setWaQrDataUrl('');
      return;
    }
    QRISEngine.generateQRCodeDataURL(waDirectUrl, { width: 200, margin: 2 }).then((url) => {
      setWaQrDataUrl(url);
    });
  }, [waDirectUrl]);

  // Helpers
  const extractSheetId = (url: string) => {
    const match = url.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    return match ? match[1] : '';
  };

  const handleUpdateGlassTheme = (partial: Partial<GlassThemeConfig>) => {
    if (partial.primaryHex !== undefined) {
      setHexInput(partial.primaryHex);
      if (!isValidHexColor(partial.primaryHex)) return;
      partial = { ...partial, primaryHex: normalizeHexColor(partial.primaryHex) };
    }
    updateGlassTheme(partial, true);
    onRefresh();
  };

  const handleWallpaperUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const b64 = await compressImageToBase64(file, 1280, 0.78);
      handleUpdateGlassTheme({
        wallpaperPreset: 'custom',
        wallpaperCustomUrl: b64,
        wallpaperOpacity: glassTheme.wallpaperOpacity ?? 0.35,
      });
    } catch {
      setFeedback({ type: 'error', text: 'Gagal membaca foto wallpaper.' });
    }
  };

  const handleIconUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsProcessingIcon(true);
    setFeedback(null);
    try {
      const croppedDataUrl = await processAndCropImage(file, 256);
      setAppIconPreview(croppedDataUrl);
      updateBrowserFavicon(croppedDataUrl);
      storage.saveSettings({ appIconUrl: croppedDataUrl });
      setFeedback({ type: 'success', text: 'Logo toko berhasil dipasang!' });
      onRefresh();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Gagal memproses foto logo.' });
    } finally {
      setIsProcessingIcon(false);
    }
  };

  const handleResetIcon = () => {
    setAppIconPreview('');
    updateBrowserFavicon('/icon.svg');
    storage.saveSettings({ appIconUrl: '' });
    setFeedback({ type: 'success', text: 'Logo dikembalikan ke ikon bawaan MitaStock.' });
    onRefresh();
  };

  const handleSyncGpsNow = async () => {
    setIsSyncingGps(true);
    setGpsNotice('');
    try {
      storage.saveSettings({ gpsWeatherEnabled: true });
      setGpsWeatherEnabled(true);
      const result = await habitEngine.syncWithDeviceGps(true);
      const updated = storage.getSettings();
      if (updated.city) setCity(updated.city);
      if (updated.timezone) setTimezone(updated.timezone);
      const w = result.weather;
      setGpsNotice(
        result.message ||
          (w
            ? `Tersinkron ke ${w.resolvedLocation}: ${w.conditionLabel} (${w.temperatureC}°C)`
            : 'GPS tidak tersedia di perangkat ini; memakai pengaturan kota manual.')
      );
      onRefresh();
    } finally {
      setIsSyncingGps(false);
    }
  };

  const handleSaveStoreProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedCity = city.trim() || 'Jakarta';
    const resolvedTz = timezone.trim() || 'Asia/Jakarta';
    storage.saveSettings({
      appName: appName.trim() || 'MitaStock',
      storeName: storeName.trim() || 'UD. MITA KEUNA',
      tagline: tagline.trim(),
      address: address.trim(),
      phone: phone.trim(),
      city: resolvedCity,
      timezone: resolvedTz,
      gpsWeatherEnabled,
      receiptFooter: receiptFooter.trim(),
      currencyCode: currencyCode.trim() || 'IDR',
      currencySymbol: currencySymbol.trim() || 'Rp',
      defaultTaxRate: Number(taxRate),
      taxEnabled,
      qrisConfig: {
        enabled: true,
        nmid: qrisNmid.trim(),
        merchantName: qrisMerchantName.trim(),
        city: qrisMerchantCity.trim(),
        postalCode: qrisPostalCode.trim(),
        merchantCategoryCode: '5411',
        bankAccounts,
        eWallets: ewallets,
      },
      syncUrl: syncUrl.trim(),
      googleSync: {
        spreadsheetUrl: spreadsheetUrl.trim(),
        spreadsheetId: extractSheetId(spreadsheetUrl),
        sheetTabName: 'MitaStock_Backup',
        autoSyncOnTransaction: autoSyncEnabled,
        notifyOnRemoteChange,
        lastSyncedAt: currentSettings.googleSync?.lastSyncedAt,
      },
    });
    if (!gpsWeatherEnabled) {
      habitEngine.refreshWeather(resolvedCity, true).then(() => onRefresh());
    }
    setFeedback({
      type: 'success',
      text: `Sip! Pengaturan toko (${resolvedCity}), QRIS & branding berhasil disimpan.`,
    });
    onRefresh();
  };

  // Unified Skills & MCP Handlers
  const handleAddSkill = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSkillName.trim() || !newSkillInstructions.trim()) {
      setSkillNotice('Nama skill dan instruksinya wajib diisi ya.');
      return;
    }
    const keywords = newSkillKeywords
      .split(',')
      .map((k) => k.trim().toLowerCase())
      .filter(Boolean);
    const saved = storage.saveAgentSkill({
      name: newSkillName.trim(),
      description: `Aturan khusus toko (${city || 'Indonesia'})`,
      triggerKeywords:
        keywords.length > 0 ? keywords : newSkillName.toLowerCase().split(/\s+/).slice(0, 4),
      instructions: newSkillInstructions.trim(),
      source: 'user',
      enabled: true,
    });
    setNewSkillName('');
    setNewSkillKeywords('');
    setNewSkillInstructions('');
    setSkillNotice(`Skill "${saved.name}" tersimpan dan langsung aktif di AI Agent.`);
    reloadAutomationLists();
    onRefresh();
  };

  const handleToggleSkill = (skill: AgentSkill) => {
    storage.saveAgentSkill({ ...skill, enabled: !skill.enabled }, skill.id);
    reloadAutomationLists();
    onRefresh();
  };

  const handleDeleteSkill = (id: string) => {
    storage.deleteAgentSkill(id);
    reloadAutomationLists();
    onRefresh();
  };

  const handleConnectMcp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mcpName.trim() || !mcpUrl.trim()) {
      setMcpNotice('Nama dan Endpoint URL server MCP wajib diisi.');
      return;
    }
    setIsConnectingMcp(true);
    setMcpNotice('');
    try {
      const res = await agentHarness.discoverAndSaveMcpServer({
        name: mcpName.trim(),
        endpointUrl: mcpUrl.trim(),
        authToken: mcpToken.trim() || undefined,
      });
      if (res.ok) {
        setMcpNotice(
          `Berhasil! "${res.server.name}" terhubung (${res.server.tools.length} tool siap dipakai).`
        );
        setMcpName('');
        setMcpUrl('');
        setMcpToken('');
      } else {
        setMcpNotice(res.error || 'Server MCP gagal dihubungi.');
      }
      reloadAutomationLists();
      onRefresh();
    } finally {
      setIsConnectingMcp(false);
    }
  };

  const handleDeleteMcp = (srv: McpServerConfig) => {
    if (srv.transport === 'builtin-store') return;
    storage.deleteMcpServer(srv.id);
    reloadAutomationLists();
    onRefresh();
  };

  const handleTestMcpTool = async (srv: McpServerConfig, toolName: string) => {
    setMcpTestOutput({ label: `${srv.name}.${toolName}`, text: 'Menjalankan tool...' });
    const res = await agentHarness.invokeMcpTool(srv, toolName, {});
    setMcpTestOutput({ label: `${srv.name}.${toolName}`, text: res.outputText });
  };

  const handleCreateCron = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cronName.trim() || !cronExpr.trim()) return;
    storage.saveCronJob({
      name: cronName.trim(),
      description: `Tugas terjadwal (${cronTaskType})`,
      cronExpression: cronExpr.trim(),
      taskType: cronTaskType,
      prompt: cronPrompt.trim() || undefined,
      enabled: true,
    });
    setCronName('');
    setCronPrompt('');
    setCronNotice('Jadwal cron baru berhasil diaktifkan.');
    reloadAutomationLists();
    onRefresh();
  };

  // AI Model Config Handlers
  const applyAiModeSelection = (
    nextProv: 'gemini' | 'local-ai' | 'hybrid' | 'builtin-slm' | 'ollama' | 'custom' | 'off',
    persistImmediately = false
  ) => {
    setAiProvider(nextProv);
    setLlmTestResult(null);

    let nextModel = aiModel;
    if (nextProv === 'builtin-slm' || nextProv === 'hybrid') {
      nextModel = aiBuiltinModel;
      setAiModel(nextModel);
    } else if (nextProv === 'local-ai') {
      nextModel = localWebGpuModel;
      setAiModel(nextModel);
    } else if (nextProv === 'gemini') {
      if (
        !aiModel ||
        aiModel.startsWith('cactus-') ||
        aiModel.startsWith('smol-') ||
        aiModel.includes('/')
      ) {
        nextModel = 'gemini-4-hydrogen';
        setAiModel(nextModel);
      }
    } else if (nextProv === 'ollama' && !aiBaseUrl) {
      setAiBaseUrl('http://localhost:11434/v1');
      nextModel = 'qwen2.5:0.5b';
      setAiModel(nextModel);
    }

    if (persistImmediately) {
      const isManagedProvider =
        nextProv === 'gemini' ||
        nextProv === 'local-ai' ||
        nextProv === 'builtin-slm' ||
        nextProv === 'hybrid';
      storage.saveSettings({
        aiConfig: {
          provider: nextProv,
          baseUrl: aiBaseUrl.trim(),
          model: nextModel,
          builtinModel: aiBuiltinModel,
          localWebGpuModel,
          preferLocalForRoutine,
          apiKey: isManagedProvider ? undefined : aiApiKey.trim() || undefined,
          temperature: Number(aiTemperature),
          systemPrompt: aiSystemPrompt.trim(),
        },
      });
      setAiConfigStatus(
        nextProv === 'gemini'
          ? 'Mode Cloud AI (Gemini) aktif! Otomatis beralih ke model lokal saat offline & kembali ke Gemini saat online.'
          : nextProv === 'local-ai'
          ? 'Mode Local AI (WebGPU / Transformers.js) aktif! Berjalan 100% di perangkat.'
          : 'Mode AI diperbarui dan disimpan.'
      );
      onRefresh();
    }
  };

  const handleSaveAIConfig = (e: React.FormEvent) => {
    e.preventDefault();
    const isManagedProvider =
      aiProvider === 'gemini' ||
      aiProvider === 'local-ai' ||
      aiProvider === 'builtin-slm' ||
      aiProvider === 'hybrid';
    const resolvedModel =
      aiProvider === 'builtin-slm'
        ? aiBuiltinModel
        : aiProvider === 'local-ai'
        ? localWebGpuModel
        : aiModel.trim() || (aiProvider === 'hybrid' ? aiBuiltinModel : 'gemini-4-hydrogen');
    storage.saveSettings({
      aiConfig: {
        provider: aiProvider,
        baseUrl: aiBaseUrl.trim(),
        model: resolvedModel,
        builtinModel: aiBuiltinModel,
        localWebGpuModel,
        preferLocalForRoutine,
        apiKey: isManagedProvider ? undefined : aiApiKey.trim() || undefined,
        temperature: Number(aiTemperature),
        systemPrompt: aiSystemPrompt.trim(),
      },
    });
    setAiConfigStatus('Sip! Pengaturan model AI & model offline berhasil disimpan.');
    onRefresh();
    setTimeout(() => setAiConfigStatus(''), 3500);
  };

  const handleTestLlmConnection = async () => {
    if (aiProvider === 'builtin-slm') {
      const profile = BUILTIN_SLM_MODELS.find((m) => m.id === aiBuiltinModel) || BUILTIN_SLM_MODELS[0];
      setLlmTestResult({
        ok: true,
        msg: `${profile.name} siap aktif di perangkat (${profile.latencyLabel}, ${profile.footprint}) — Rp 0 billing & berjalan offline!`,
      });
      return;
    }

    if (aiProvider === 'local-ai') {
      const isDownloaded = localTransformersLlm.hasDownloadedModel(localWebGpuModel);
      const shortName = localTransformersLlm.getShortName(localWebGpuModel);
      if (!isDownloaded) {
        setLlmTestResult({
          ok: false,
          msg: `Model lokal ${shortName} belum diunduh. Klik tombol "Unduh Model Offline" terlebih dahulu (saat ini fallback memakai Built-in Small LLM).`,
        });
        return;
      }
      setIsTestingLlm(true);
      try {
        const ok = await localTransformersLlm.verifyOrLoadCachedModel(localWebGpuModel);
        setLlmTestResult({
          ok,
          msg: ok
            ? `Model Local AI (${shortName}) terverifikasi di cache perangkat (${localLlmState.activeDevice.toUpperCase()}) dan siap bekerja offline!`
            : localLlmState.errorMessage || 'Cache model lokal tidak ditemukan; silakan unduh ulang.',
        });
      } finally {
        setIsTestingLlm(false);
      }
      return;
    }

    setIsTestingLlm(true);
    setLlmTestResult(null);
    try {
      const isOffline = !agentHarness.isDeviceOnline();
      if (isOffline && (aiProvider === 'hybrid' || aiProvider === 'gemini')) {
        const downloadedId = localTransformersLlm.getAnyDownloadedModelId(localWebGpuModel);
        setLlmTestResult({
          ok: true,
          msg: downloadedId
            ? `Perangkat sedang offline — otomatis beralih ke model lokal terunduh (${localTransformersLlm.getShortName(downloadedId)}), dan akan kembali ke Gemini saat online.`
            : 'Perangkat sedang offline — otomatis fallback ke Built-in Small LLM. Unduh model WebGPU untuk inferensi Transformers.js offline.',
        });
        return;
      }

      const res = await fetch('/api/ai/test-connection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: aiProvider,
          baseUrl: aiBaseUrl.trim(),
          apiKey: aiProvider === 'gemini' || aiProvider === 'hybrid' ? undefined : aiApiKey.trim() || undefined,
          model: aiModel.trim(),
        }),
      });
      const data = await res.json();
      setLlmTestResult({
        ok: Boolean(res.ok && data.success),
        msg: data.message || 'Status koneksi diterima.',
      });
    } catch (err: any) {
      if (aiProvider === 'hybrid' || aiProvider === 'gemini') {
        const downloadedId = localTransformersLlm.getAnyDownloadedModelId(localWebGpuModel);
        setLlmTestResult({
          ok: true,
          msg: downloadedId
            ? `Cloud tidak terjangkau — otomatis memakai model lokal (${localTransformersLlm.getShortName(downloadedId)}).`
            : 'Cloud server tidak terjangkau saat ini — otomatis fallback ke Built-in Small LLM secara offline.',
        });
      } else {
        setLlmTestResult({ ok: false, msg: err.message || 'Gagal menguji koneksi model.' });
      }
    } finally {
      setIsTestingLlm(false);
    }
  };

  // Telegram & WhatsApp Handlers
  const handleTestTelegram = async () => {
    if (!botToken.trim() || !chatId.trim()) {
      setTgStatus({ type: 'error', text: 'Bot Token dan Chat ID wajib diisi.' });
      return;
    }
    setIsTestingTg(true);
    setTgStatus(null);
    try {
      const res = await fetch('/api/telegram/test-bot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          botToken: botToken.trim(),
          chatId: chatId.trim(),
          storeName,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal mengirim pesan uji Telegram.');
      setTgStatus({ type: 'success', text: 'Berhasil! Pesan tes terkirim ke Telegram Anda.' });
      storage.saveSettings({
        telegramConfig: {
          enabled: true,
          botToken: botToken.trim(),
          chatId: chatId.trim(),
          sendLowStockAlert: tgAlertLowStock,
          sendDailyReport: tgAlertDaily,
          lastTestedAt: new Date().toISOString(),
        },
      });
      onRefresh();
    } catch (err: any) {
      setTgStatus({ type: 'error', text: err.message });
    } finally {
      setIsTestingTg(false);
    }
  };

  const handleSaveWhatsAppConfig = (e: React.FormEvent) => {
    e.preventDefault();
    if (!normalizedWaPhone || normalizedWaPhone.length < 9) {
      setWaStatusMsg({
        type: 'error',
        text: 'Masukkan nomor WhatsApp toko yang valid (minimal 9 digit).',
      });
      return;
    }
    storage.saveSettings({
      whatsappConfig: {
        enabled: true,
        status: 'connected',
        phoneNumber: waPhone.trim(),
        qrCodeValue: waDirectUrl,
        sendDigitalReceipt: waSendDigitalReceipt,
      },
    });
    setWaConnected(true);
    setWaStatusMsg({
      type: 'success',
      text: `Tautan WhatsApp Toko (+${normalizedWaPhone}) aktif & QR pelanggan siap dipindai.`,
    });
    onRefresh();
  };

  const handleDisconnectWhatsApp = () => {
    storage.saveSettings({
      whatsappConfig: {
        enabled: false,
        status: 'disconnected',
        phoneNumber: waPhone.trim(),
        sendDigitalReceipt: waSendDigitalReceipt,
      },
    });
    setWaConnected(false);
    setWaStatusMsg({ type: 'success', text: 'Integrasi WhatsApp Toko dinonaktifkan.' });
    onRefresh();
  };

  // Google Workspace & Local Folder Sync Handlers
  const handleGoogleSignIn = async () => {
    setIsGoogleSigningIn(true);
    setGoogleSyncMessage('');
    try {
      const { user } = await googleSignIn();
      const email = user.email || 'Akun Google Workspace';
      setGoogleEmail(email);
      setHasGoogleToken(true);
      const updated = storage.updateWorkspaceSync({ googleEmail: email });
      setWorkspaceSyncPrefs(updated);
      setGoogleSyncMessage(`Terhubung sebagai ${email}. Siap disinkronkan ke Google Drive & Sheets.`);
      onRefresh();
    } catch (err: any) {
      setGoogleSyncMessage(err?.message || 'Gagal masuk dengan Google.');
    } finally {
      setIsGoogleSigningIn(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await googleSignOut();
    setHasGoogleToken(false);
    setGoogleEmail('');
    const updated = storage.updateWorkspaceSync({ googleEmail: undefined });
    setWorkspaceSyncPrefs(updated);
    setGoogleSyncMessage('Sesi Google Workspace ditutup.');
  };

  const handleOpenCloudSyncConfirm = () => {
    setCloudPreview(getGoogleSyncPreview(storage.exportFullDump()));
  };

  const handleConfirmGoogleSync = async () => {
    setIsSyncingGoogle(true);
    try {
      const res = await syncToGoogleDriveAndSheets(storage.exportFullDump());
      setGoogleSyncMessage(res.message);
      if (res.success) {
        const updated = storage.updateWorkspaceSync({
          lastCloudSyncAt: res.syncedAt,
          googleFolderId: res.folderId,
          googleFolderUrl: res.folderUrl,
          googleSpreadsheetId: res.spreadsheetId,
          googleSpreadsheetUrl: res.spreadsheetUrl,
          lastSyncStatus: 'synced',
        });
        storage.addSyncLog({
          target: 'google-drive',
          status: 'success',
          summary: `${res.filesSynced} file Drive & ${res.sheetsUpdated} tab Sheets tersinkron.`,
          details: res.message,
          url: res.spreadsheetUrl || res.folderUrl,
        });
        feedbackAudio.playExportDone();
        setWorkspaceSyncPrefs(updated);
        setCloudPreview(null);
      } else {
        storage.addSyncLog({
          target: 'google-drive',
          status: 'error',
          summary: 'Sinkronisasi ke Google Drive & Sheets gagal.',
          details: res.message,
        });
      }
      setSyncLogs(storage.getSyncLogs());
      onRefresh();
    } finally {
      setIsSyncingGoogle(false);
    }
  };

  const handleSyncLocalServerNow = async () => {
    const res = await syncToServerLocalFolder(storage.exportFullDump());
    setLocalSyncMsg(res.message);
    if (res.status) setLocalStatus(res.status);
    if (res.success) {
      const updated = storage.updateWorkspaceSync({
        lastLocalSyncAt: new Date().toISOString(),
        lastSyncStatus: 'synced',
      });
      storage.addSyncLog({
        target: 'server-local',
        status: 'success',
        summary: 'Sinkronisasi manual ke Folder Server Lokal berhasil.',
        details: res.message,
      });
      feedbackAudio.playProductSaved();
      setWorkspaceSyncPrefs(updated);
    } else {
      storage.addSyncLog({
        target: 'server-local',
        status: 'error',
        summary: 'Sinkronisasi manual ke Folder Server Lokal gagal.',
        details: res.message,
      });
    }
    setSyncLogs(storage.getSyncLogs());
    onRefresh();
  };

  const handlePickBrowserLocalFolder = async () => {
    const res = await pickAndSyncBrowserLocalFolder(storage.exportFullDump());
    setLocalSyncMsg(res.message);
    if (res.success) {
      const updated = storage.updateWorkspaceSync({
        localFolderName: res.folderName,
        lastLocalSyncAt: new Date().toISOString(),
      });
      storage.addSyncLog({
        target: 'browser-folder',
        status: 'success',
        summary: `${res.filesWritten || 0} berkas tersimpan ke folder "${res.folderName}".`,
        details: res.message,
      });
      feedbackAudio.playProductSaved();
      setWorkspaceSyncPrefs(updated);
    } else if (!res.message.toLowerCase().includes('dibatalkan')) {
      storage.addSyncLog({
        target: 'browser-folder',
        status: 'error',
        summary: 'Sinkronisasi folder komputer tidak dapat diselesaikan.',
        details: res.message,
      });
    }
    setSyncLogs(storage.getSyncLogs());
    onRefresh();
  };

  const handleFlushOfflineBatchNow = async () => {
    setBatchSyncMsg('Memeriksa kestabilan server & mengirim antrean batch...');
    const res = await offlineSyncQueue.retryFailedNow();
    setBatchSyncMsg(res.message);
    if (res.syncedCount > 0) {
      feedbackAudio.playExportDone();
    }
    const st = await fetchServerLocalFolderStatus();
    if (st) setLocalStatus(st);
    await refreshServerBatchStatus();
    setSyncLogs(storage.getSyncLogs());
    onRefresh();
  };

  const handleClearOfflineSyncedHistory = async () => {
    const removed = await offlineSyncQueue.clearSyncedHistory();
    setBatchSyncMsg(
      removed > 0
        ? `${removed} riwayat antrean yang sudah tersinkron dibersihkan dari IndexedDB.`
        : 'Tidak ada riwayat tersinkron yang perlu dibersihkan.'
    );
  };

  const handleSyncAllDestinationsNow = async () => {
    setIsSyncingAll(true);
    try {
      const qSnap = offlineSyncQueue.getSnapshot();
      if (qSnap.pendingCount + qSnap.failedCount > 0) {
        const batchRes = await offlineSyncQueue.retryFailedNow();
        setBatchSyncMsg(batchRes.message);
        await refreshServerBatchStatus();
      }

      const dump = storage.exportFullDump();
      const srv = await syncToServerLocalFolder(dump);
      if (srv.status) setLocalStatus(srv.status);
      storage.addSyncLog({
        target: 'server-local',
        status: srv.success ? 'success' : 'error',
        summary: srv.success
          ? 'Sync Semua: Folder Server Lokal terbarui.'
          : 'Sync Semua: Folder Server Lokal gagal.',
        details: srv.message,
      });

      const browserOk = await syncExistingBrowserFolderIfActive(dump);
      if (browserOk) {
        storage.addSyncLog({
          target: 'browser-folder',
          status: 'success',
          summary: 'Sync Semua: Folder Komputer Lokal terbarui.',
        });
      }

      if (getGoogleAccessToken()) {
        const gRes = await syncToGoogleDriveAndSheets(dump);
        storage.addSyncLog({
          target: 'google-drive',
          status: gRes.success ? 'success' : 'error',
          summary: gRes.success
            ? `Sync Semua: ${gRes.filesSynced} file Google Drive & ${gRes.sheetsUpdated} tab Sheets terbarui.`
            : 'Sync Semua: Google Drive & Sheets gagal.',
          details: gRes.message,
          url: gRes.spreadsheetUrl || gRes.folderUrl,
        });
        if (gRes.success) {
          const updated = storage.updateWorkspaceSync({
            lastCloudSyncAt: gRes.syncedAt,
            googleFolderId: gRes.folderId,
            googleFolderUrl: gRes.folderUrl,
            googleSpreadsheetId: gRes.spreadsheetId,
            googleSpreadsheetUrl: gRes.spreadsheetUrl,
            lastSyncStatus: 'synced',
          });
          setWorkspaceSyncPrefs(updated);
        }
        setGoogleSyncMessage(gRes.message);
      }

      if (syncUrl.trim()) {
        await ExportEngine.syncToGoogleSheetsWebhook();
      }

      feedbackAudio.playExportDone();
      setLocalSyncMsg('Proses Sync Semua tujuan selesai—lihat riwayat log di bawah.');
      setSyncLogs(storage.getSyncLogs());
      onRefresh();
    } finally {
      setIsSyncingAll(false);
    }
  };

  const handleRestoreFromLocalServer = async () => {
    const res = await restoreFromServerLocalFolder();
    if (!res.success || !res.dump) {
      setLocalSyncMsg(res.message);
      return;
    }
    const restored = storage.restoreDump(res.dump);
    setLocalSyncMsg(
      restored.success
        ? 'Seluruh data toko & agen berhasil dipulihkan dari Folder Lokal Workspace.'
        : 'Format data folder lokal tidak valid.'
    );
    setSyncLogs(storage.getSyncLogs());
    onRefresh();
  };

  const handleValidateSheetUrl = async () => {
    if (!spreadsheetUrl.trim()) {
      setSheetValidationStatus('Tempel URL Google Spreadsheet terlebih dahulu.');
      return;
    }
    setSheetValidationStatus('Memeriksa tautan Google Spreadsheet...');
    try {
      const res = await fetch('/api/sync/validate-sheet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ spreadsheetUrl }),
      });
      const data = await res.json();
      if (data.valid) {
        setSheetValidationStatus(`Valid! Spreadsheet ID: ${data.sheetId}. Siap sinkronisasi.`);
        storage.saveSettings({
          googleSync: {
            spreadsheetUrl: spreadsheetUrl.trim(),
            spreadsheetId: data.sheetId,
            sheetTabName: 'MitaStock_Backup',
            autoSyncOnTransaction: autoSyncEnabled,
            notifyOnRemoteChange,
            lastSyncedAt: currentSettings.googleSync?.lastSyncedAt,
          },
        });
        onRefresh();
      } else {
        setSheetValidationStatus(data.message || data.error || 'Tautan tidak valid.');
      }
    } catch {
      setSheetValidationStatus('Gagal memeriksa tautan spreadsheet.');
    }
  };

  const handleSyncWebhookNow = async () => {
    storage.saveSettings({ syncUrl: syncUrl.trim() });
    if (!syncUrl.trim()) {
      setSheetValidationStatus('Tempel URL Apps Script Webhook (/exec) terlebih dahulu.');
      return;
    }
    setIsSyncingWebhook(true);
    const res = await ExportEngine.syncToGoogleSheetsWebhook();
    setIsSyncingWebhook(false);
    setSheetValidationStatus(res.message);
    setSyncLogs(storage.getSyncLogs());
    if (res.success) {
      feedbackAudio.playExportDone();
      onRefresh();
    }
  };

  const handleUpdateAudioCfg = (partial: Partial<AudioFeedbackConfig>) => {
    const next = { ...audioCfg, ...partial };
    setAudioCfg(next);
    storage.saveSettings({ audioFeedback: next });
    onRefresh();
  };

  const handleUpdateBgNotifCfg = (partial: Partial<BackgroundNotifConfig>) => {
    const next = { ...bgNotifCfg, ...partial };
    setBgNotifCfg(next);
    storage.saveSettings({ backgroundNotifications: next });
    onRefresh();
  };

  const handleUpdateExportPrefs = (partial: Partial<ExportPreferences>) => {
    const next = { ...exportPrefs, ...partial };
    setExportPrefs(next);
    storage.saveSettings({ exportPreferences: next });
    onRefresh();
  };

  // QRIS & Category/Unit/Backup Handlers
  const handleAddBank = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBankNumber.trim() || !newBankHolder.trim()) return;
    setBankAccounts((prev) => [
      ...prev,
      {
        id: `bank-${Date.now()}`,
        bankName: newBankName,
        accountNumber: newBankNumber.trim(),
        accountHolder: newBankHolder.trim(),
        isDefault: prev.length === 0,
      },
    ]);
    setNewBankNumber('');
    setNewBankHolder('');
  };

  const handleAddEWallet = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWalletNumber.trim() || !newWalletHolder.trim()) return;
    setEwallets((prev) => [
      ...prev,
      {
        id: `ew-${Date.now()}`,
        walletType: newWalletType,
        phoneNumber: newWalletNumber.trim(),
        accountHolder: newWalletHolder.trim(),
        isDefault: prev.length === 0,
      },
    ]);
    setNewWalletNumber('');
    setNewWalletHolder('');
  };

  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    storage.saveCategory({ name: newCatName.trim(), color: newCatColor, status: 'active' });
    setNewCatName('');
    onRefresh();
  };

  const handleAddUnit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUnitName.trim() || !newUnitSymbol.trim()) return;
    storage.saveUnit({
      name: newUnitName.trim(),
      symbol: newUnitSymbol.trim().toLowerCase(),
      allowDecimals: newUnitDecimal,
    });
    setNewUnitName('');
    setNewUnitSymbol('');
    setNewUnitDecimal(false);
    onRefresh();
  };

  const handleDownloadBackup = () => {
    const dump = storage.exportFullDump();
    const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `MitaStock_Backup_${getLocalDateKey(new Date(), currentSettings.timezone)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const json = JSON.parse(event.target?.result as string) as DatabaseDump;
        const res = storage.restoreDump(json);
        setFeedback({ type: res.success ? 'success' : 'error', text: res.message });
        if (res.success) {
          reloadAutomationLists();
          onRefresh();
        }
      } catch (err: any) {
        setFeedback({ type: 'error', text: `Gagal membaca berkas JSON: ${err.message}` });
      } finally {
        if (restoreInputRef.current) restoreInputRef.current.value = '';
      }
    };
    reader.readAsText(file);
  };

  const activeDesignStyle = glassTheme.designStyle || 'skeuomorphism';
  const activeWallpaper = glassTheme.wallpaperPreset || 'none';
  const displayedLogo = appIconPreview?.trim() ? appIconPreview : DEFAULT_MITASTOCK_LOGO;
  const filteredSyncLogs = syncLogs.filter((l) =>
    syncLogFilter === 'ALL' ? true : l.status === syncLogFilter
  );
  const syncSuccessCount = syncLogs.filter((l) => l.status === 'success').length;
  const syncErrorCount = syncLogs.filter((l) => l.status === 'error').length;

  return (
    <div className="space-y-6 max-w-4xl pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            Pengaturan Toko
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pilih kategori di bawah untuk mengatur profil toko, tampilan, AI, pembayaran, atau sinkronisasi.
          </p>
        </div>

        {onOpenGlassCustomizer && (
          <button
            type="button"
            onClick={onOpenGlassCustomizer}
            className="skeuo-btn-secondary px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 shrink-0 whitespace-nowrap cursor-pointer"
          >
            <Palette className="w-4 h-4 text-emerald-600" />
            <span>Atur Tema Cepat</span>
          </button>
        )}
      </div>

      {/* Category Tab Strip */}
      <div className="skeuo-segmented p-1 rounded-2xl flex items-center gap-1 overflow-x-auto text-xs">
        {(
          [
            { id: 'store', label: 'Toko & Satuan', icon: Store },
            { id: 'appearance', label: 'Tampilan & Suara', icon: Palette },
            { id: 'ai', label: 'AI & Otomasi', icon: Cpu },
            { id: 'payments', label: 'Pembayaran & Bot', icon: QrCode },
            { id: 'sync', label: 'Sync & Cadangan', icon: Database },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = settingsTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                feedbackAudio.playTap();
                setSettingsTab(tab.id);
              }}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                active
                  ? 'skeuo-btn-primary'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between ${
            feedback.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 text-rose-800 dark:text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            &times;
          </button>
        </div>
      )}

      {/* TAB: TOKO & SATUAN (Logo, Profil Toko & Kategori/Unit) */}
      {settingsTab === 'store' && (
        <div className="space-y-5">
      {/* SECTION 1: BRANDING, LOGO BAWAAN MITASTOCK & NAMA APLIKASI */}
      <div className="glass-card p-6 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 space-y-4">
        <div className="flex items-center gap-2 pb-2 border-b border-slate-200/60 dark:border-slate-800/60">
          <ImageIcon className="w-4 h-4 text-emerald-500" />
          <h2 className="font-bold text-sm text-slate-900 dark:text-white">
            1. Logo Toko &amp; Identitas Aplikasi
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          <div className="md:col-span-4 flex flex-col items-center text-center space-y-3">
            <div className="w-24 h-24 rounded-2xl overflow-hidden bg-slate-900 border-2 border-emerald-500/40 shadow-sm flex items-center justify-center">
              <img
                src={displayedLogo}
                alt="Logo MitaStock"
                className="w-full h-full object-cover"
              />
            </div>

            <div className="text-[11px] text-slate-500">
              {appIconPreview ? 'Logo Kustom Aktif' : 'Logo Bawaan MitaStock'}
            </div>

            <div className="flex gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/x-icon,image/svg+xml"
                onChange={handleIconUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isProcessingIcon}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 transition-colors flex items-center gap-1 shadow-xs cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Ganti Foto Logo</span>
              </button>

              {appIconPreview && (
                <button
                  type="button"
                  onClick={handleResetIcon}
                  className="p-1.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-100 cursor-pointer"
                  title="Kembalikan ke Logo Bawaan MitaStock"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="md:col-span-8 space-y-3 text-xs">
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Nama Aplikasi:
              </label>
              <input
                type="text"
                value={appName}
                onChange={(e) => setAppName(e.target.value)}
                placeholder="MitaStock"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-bold"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Tampil di bilah atas, ikon aplikasi, dan struk kasir. Jangan lupa klik Simpan di bagian Profil Toko.
              </p>
            </div>
          </div>
        </div>
      </div>
        </div>
      )}

      {/* TAB: TAMPILAN & SUARA (Gaya Tampilan, Warna, Wallpaper, Suara & Notifikasi) */}
      {settingsTab === 'appearance' && (
        <div className="space-y-5">
      {/* SECTION 2: GAYA TAMPILAN (5 DESIGN STYLES), WARNA & CUSTOM WALLPAPER */}
      <div className="glass-card p-6 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 space-y-5 text-xs">
        <div className="flex items-center justify-between pb-2 border-b border-slate-200/60 dark:border-slate-800/60">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-emerald-500" />
            <h2 className="font-bold text-sm text-slate-900 dark:text-white">
              2. Gaya Tampilan, Tema, Warna &amp; Wallpaper
            </h2>
          </div>
          <span className="text-[11px] font-mono font-bold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/80 px-2 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-800/60">
            {activeDesignStyle}
          </span>
        </div>

        {/* 5 Design Styles */}
        <div className="space-y-2">
          <label className="block font-semibold text-slate-700 dark:text-slate-300">
            Pilih Gaya Desain Permukaan:
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {DESIGN_STYLE_OPTIONS.map((opt) => {
              const selected = activeDesignStyle === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleUpdateGlassTheme({ designStyle: opt.id })}
                  className={`p-2.5 rounded-xl text-left transition-all cursor-pointer ${
                    selected
                      ? 'skeuo-btn-primary'
                      : 'skeuo-btn-secondary'
                  }`}
                >
                  <div className="font-bold text-[11px]">{opt.label}</div>
                  <div
                    className={`text-[10px] leading-snug mt-0.5 line-clamp-2 ${
                      selected ? 'text-emerald-50' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {opt.desc}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Light / Dark / System */}
        <div className="grid grid-cols-3 gap-2 max-w-md">
          {(
            [
              { value: 'light', label: 'Terang', icon: <Sun className="w-3.5 h-3.5" /> },
              { value: 'dark', label: 'Gelap', icon: <Moon className="w-3.5 h-3.5" /> },
              { value: 'system', label: 'Ikuti Sistem', icon: <Monitor className="w-3.5 h-3.5" /> },
            ] as const
          ).map((opt) => {
            const active = themePreference === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setThemePreference(opt.value)}
                className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-[11px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'skeuo-btn-primary font-semibold'
                    : 'skeuo-btn-secondary'
                }`}
              >
                {opt.icon}
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        {/* Wallpaper Presets & Upload */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="font-semibold text-slate-700 dark:text-slate-300">
              Wallpaper Latar Aplikasi:
            </label>
            <button
              type="button"
              onClick={() => wallpaperInputRef.current?.click()}
              className="px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Unggah Wallpaper Sendiri</span>
            </button>
            <input
              ref={wallpaperInputRef}
              type="file"
              accept="image/*"
              onChange={handleWallpaperUpload}
              className="hidden"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {WALLPAPER_PRESETS.map((wp) => {
              const selected = activeWallpaper === wp.id;
              return (
                <button
                  key={wp.id}
                  type="button"
                  onClick={() => handleUpdateGlassTheme({ wallpaperPreset: wp.id })}
                  className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
                    selected
                      ? 'border-emerald-600 ring-2 ring-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-950/40'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <div
                    className="w-full h-10 rounded-lg mb-1.5 border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 bg-cover bg-center"
                    style={{
                      backgroundImage: wp.previewUrl
                        ? `url("${wp.previewUrl}")`
                        : wp.id === 'emerald-aurora'
                          ? wp.cssValue
                          : 'none',
                    }}
                  />
                  <div className="font-bold text-[11px] truncate">{wp.label}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Color Presets */}
        <div className="space-y-2">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {COLOR_PRESETS.map((p) => {
              const isSelected = glassTheme.primaryHex?.toLowerCase() === p.hex.toLowerCase();
              return (
                <button
                  key={p.hex}
                  type="button"
                  onClick={() => handleUpdateGlassTheme({ primaryHex: p.hex })}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl text-[11px] font-medium border transition-all cursor-pointer ${
                    isSelected
                      ? 'border-slate-900 dark:border-white shadow-sm font-bold bg-slate-100 dark:bg-slate-800'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-850'
                  }`}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full shrink-0 shadow-xs"
                    style={{ backgroundColor: p.hex }}
                  />
                  <span className="truncate">{p.name}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1">
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-slate-500">Warna Bebas:</span>
              <input
                type="color"
                value={normalizeHexColor(hexInput, glassTheme.primaryHex || '#059669')}
                onChange={(e) => handleUpdateGlassTheme({ primaryHex: e.target.value })}
                className="w-7 h-7 rounded-lg cursor-pointer border border-slate-300 dark:border-slate-700"
              />
              <input
                type="text"
                value={hexInput}
                onChange={(e) => handleUpdateGlassTheme({ primaryHex: e.target.value })}
                maxLength={7}
                className="w-24 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 font-mono text-xs uppercase bg-white dark:bg-slate-900"
              />
            </div>

            <div className="flex items-center gap-2 flex-1 min-w-[200px]">
              <span className="text-[11px] text-slate-500">Opacity:</span>
              <input
                type="range"
                min="0.2"
                max="0.95"
                step="0.05"
                value={glassTheme.glassOpacity || 0.75}
                onChange={(e) => handleUpdateGlassTheme({ glassOpacity: parseFloat(e.target.value) })}
                className="flex-1 accent-emerald-600 cursor-pointer"
              />
              <span className="font-mono text-[11px] font-bold">
                {Math.round((glassTheme.glassOpacity || 0.75) * 100)}%
              </span>
            </div>
          </div>
        </div>
      </div>
        </div>
      )}

      {/* TAB: AI & OTOMASI (Skills, MCP, Jadwal + Mode AI Cloud/Local) */}
      {settingsTab === 'ai' && (
        <div className="space-y-5">
      {/* SECTION 3: SKILLS & CUSTOM MCP TERPADU (+ CRON JADWAL OTOMATIS) */}
      <div className="glass-card p-6 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 space-y-6 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/60 dark:border-slate-800/60">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-emerald-600" />
            <div>
              <h2 className="font-bold text-sm text-slate-900 dark:text-white">
                3. Skills, Custom MCP &amp; Jadwal Rutin AI Agent
              </h2>
              <p className="text-[11px] text-slate-500">
                Atur keahlian toko, server MCP eksternal, dan jadwal otomatis di satu tempat terpadu
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-300">
            {agentSkills.filter((s) => s.enabled).length} Skill Aktif · {mcpServers.length} MCP · {cronJobs.filter((c) => c.enabled).length} Cron
          </span>
        </div>

        {/* Sub-block A: Agent Skills */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 space-y-2">
            <div className="font-bold text-slate-800 dark:text-slate-200">
              Daftar Skill AI Agent ({agentSkills.length})
            </div>
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {agentSkills.map((sk) => (
                <div
                  key={sk.id}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900 dark:text-white">{sk.name}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 uppercase font-mono">
                        {sk.source}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                      {sk.instructions}
                    </p>
                    <div className="text-[10px] font-mono text-slate-400">
                      Kata kunci: {sk.triggerKeywords.join(', ')}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleSkill(sk)}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold cursor-pointer ${
                        sk.enabled
                          ? 'skeuo-btn-primary'
                          : 'skeuo-btn-secondary opacity-70'
                      }`}
                    >
                      {sk.enabled ? 'Aktif' : 'Nonaktif'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSkill(sk.id)}
                      className="p-1 text-rose-500 hover:text-rose-700 cursor-pointer"
                      title="Hapus skill"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <form
            onSubmit={handleAddSkill}
            className="lg:col-span-5 p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-2.5"
          >
            <div className="font-bold text-slate-800 dark:text-slate-200">
              Tambah Skill Baru untuk Agent
            </div>
            <input
              type="text"
              value={newSkillName}
              onChange={(e) => setNewSkillName(e.target.value)}
              placeholder="Nama skill (cth: Promo Akhir Pekan)"
              className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
            />
            <input
              type="text"
              value={newSkillKeywords}
              onChange={(e) => setNewSkillKeywords(e.target.value)}
              placeholder="Kata kunci pemicu (pisah koma)"
              className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
            />
            <textarea
              rows={3}
              value={newSkillInstructions}
              onChange={(e) => setNewSkillInstructions(e.target.value)}
              placeholder="Aturan yang harus dijalankan agen saat skill ini terpanggil..."
              className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
            />
            {skillNotice && (
              <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                {skillNotice}
              </div>
            )}
            <button
              type="submit"
              className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
            >
              Simpan Skill Baru
            </button>
          </form>
        </div>

        {/* Sub-block B: Custom MCP Servers */}
        <div className="pt-4 border-t border-slate-200/60 dark:border-slate-800/60 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <PlugZap className="w-4 h-4 text-emerald-600" />
              <span>Koneksi Custom MCP Servers ({mcpServers.length})</span>
            </div>
            {mcpNotice && (
              <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                {mcpNotice}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {mcpServers.map((srv) => (
              <div
                key={srv.id}
                className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <span>{srv.name}</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded font-mono ${
                          srv.status === 'connected'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                            : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                        }`}
                      >
                        {srv.status}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 truncate mt-0.5">
                      {srv.endpointUrl}
                    </div>
                  </div>
                  {srv.transport !== 'builtin-store' && (
                    <button
                      type="button"
                      onClick={() => handleDeleteMcp(srv)}
                      className="p-1 text-rose-500 hover:text-rose-700 cursor-pointer shrink-0"
                      title="Hapus server MCP"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {srv.tools.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {srv.tools.map((t) => (
                      <button
                        key={t.name}
                        type="button"
                        onClick={() => handleTestMcpTool(srv, t.name)}
                        className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 text-[10px] font-mono text-slate-700 dark:text-slate-200 cursor-pointer"
                        title={`Klik untuk uji tool ${t.name}`}
                      >
                        {t.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          {mcpTestOutput && (
            <div className="p-3 rounded-xl bg-slate-950 text-emerald-300 font-mono text-[11px] overflow-x-auto">
              <div className="text-slate-400 mb-1">Hasil Uji {mcpTestOutput.label}:</div>
              <pre className="whitespace-pre-wrap">{mcpTestOutput.text}</pre>
            </div>
          )}

          <form onSubmit={handleConnectMcp} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <input
              type="text"
              value={mcpName}
              onChange={(e) => setMcpName(e.target.value)}
              placeholder="Nama Server MCP..."
              className="sm:col-span-3 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
            <input
              type="text"
              value={mcpUrl}
              onChange={(e) => setMcpUrl(e.target.value)}
              placeholder="https://mcp.server/rpc"
              className="sm:col-span-4 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
            />
            <input
              type="password"
              value={mcpToken}
              onChange={(e) => setMcpToken(e.target.value)}
              placeholder="Token (opsional)"
              className="sm:col-span-3 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
            />
            <button
              type="submit"
              disabled={isConnectingMcp}
              className="sm:col-span-2 skeuo-btn-primary px-3 py-1.5 rounded-lg disabled:opacity-50 cursor-pointer"
            >
              {isConnectingMcp ? 'Proses...' : 'Sambung MCP'}
            </button>
          </form>
        </div>

        {/* Sub-block C: Cron Schedules */}
        <div className="pt-4 border-t border-slate-200/60 dark:border-slate-800/60 space-y-3">
          <div className="flex items-center justify-between">
            <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-emerald-600" />
              <span>Jadwal Otomatis (Cron Scheduler)</span>
            </div>
            {cronNotice && (
              <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                {cronNotice}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {cronJobs.map((job) => (
              <div
                key={job.id}
                className="skeuo-well p-3 rounded-xl flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 dark:text-white truncate">{job.name}</div>
                  <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                    {job.cronExpression} · {job.taskType}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await agentHarness.runCronJobNow(job);
                      setCronNotice(res.summary);
                      reloadAutomationLists();
                      onRefresh();
                    }}
                    className="skeuo-btn-primary p-1.5 rounded-lg cursor-pointer"
                    title="Jalankan jadwal sekarang"
                  >
                    <Play className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      storage.deleteCronJob(job.id);
                      reloadAutomationLists();
                      onRefresh();
                    }}
                    className="p-1.5 text-rose-500 hover:text-rose-700 cursor-pointer"
                    title="Hapus jadwal"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={handleCreateCron} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <input
              type="text"
              value={cronName}
              onChange={(e) => setCronName(e.target.value)}
              placeholder="Nama jadwal (cth: Audit Sore)"
              className="sm:col-span-4 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
            <input
              type="text"
              value={cronExpr}
              onChange={(e) => setCronExpr(e.target.value)}
              placeholder="0 8 * * *"
              className="sm:col-span-2 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
            />
            <select
              value={cronTaskType}
              onChange={(e) => setCronTaskType(e.target.value as AgentCronJob['taskType'])}
              className="sm:col-span-4 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              <option value="AUTONOMOUS_AUDIT">Audit Stok &amp; Margin Otomatis</option>
              <option value="SYNC_WORKSPACE">Sync Database &amp; Folder Lokal</option>
              <option value="AI_PROMPT_ROUTINE">Tugas AI Rutin</option>
            </select>
            <button
              type="submit"
              className="sm:col-span-2 skeuo-btn-primary px-3 py-1.5 rounded-lg cursor-pointer"
            >
              Tambah Jadwal
            </button>
          </form>
        </div>
      </div>

      {/* SECTION 4: PENGATURAN MODEL AI, CLOUD AI VS LOCAL AI (WEBGPU) & DOWNLOAD MODEL OFFLINE */}
      <form
        onSubmit={handleSaveAIConfig}
        className="glass-card p-6 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 space-y-4 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/60 dark:border-slate-800/60">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-emerald-600" />
            <h2 className="font-bold text-sm text-slate-900 dark:text-white">
              4. Mode AI: Cloud AI (Gemini) vs Local AI (WebGPU) &amp; Model Offline
            </h2>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`px-2 py-0.5 rounded-md text-[10px] font-bold inline-flex items-center gap-1 ${
                isDeviceOnline
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
              }`}
            >
              {isDeviceOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
              <span>{isDeviceOnline ? 'Online' : 'Offline · Fallback Lokal Aktif'}</span>
            </span>
            {currentSettings.agentMetaPrompt && (
              <button
                type="button"
                onClick={() => {
                  storage.updateAgentMetaPrompt('', 'Reset meta-prompt oleh pengguna');
                  setAiConfigStatus('Strategi pembelajaran mandiri agen direset ke standar.');
                  onRefresh();
                }}
                className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Reset Evolusi Prompt Agen</span>
              </button>
            )}
          </div>
        </div>

        {/* Mode Utama: Cloud AI (Gemini) vs Local AI (WebGPU / Transformers.js) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => applyAiModeSelection('gemini', true)}
            className={`p-4 rounded-xl text-left transition-all cursor-pointer flex flex-col justify-between gap-2 ${
              aiProvider === 'gemini' ? 'skeuo-btn-primary' : 'skeuo-btn-secondary'
            }`}
          >
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-xs flex items-center gap-1.5">
                  <Cloud className="w-4 h-4" />
                  <span>Cloud AI (Gemini)</span>
                </span>
                <span
                  className={`px-2 py-0.5 rounded-md font-mono text-[10px] font-bold ${
                    aiProvider === 'gemini'
                      ? 'bg-white/20 text-white'
                      : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                  }`}
                >
                  AUTO FALLBACK
                </span>
              </div>
              <p
                className={`text-[11px] leading-snug ${
                  aiProvider === 'gemini' ? 'text-emerald-50' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Pakai Gemini penuh saat online. Jika koneksi terputus atau offline, otomatis beralih ke model lokal yang sudah diunduh lalu kembali ke Gemini saat online.
              </p>
            </div>
            <div
              className={`text-[10px] font-mono pt-1.5 border-t ${
                aiProvider === 'gemini'
                  ? 'border-white/20 text-emerald-100'
                  : 'border-slate-200 dark:border-slate-700 text-slate-500'
              }`}
            >
              {isDeviceOnline ? 'Aktif via Cloud Gemini' : 'Sedang Offline -> Model Lokal'}
            </div>
          </button>

          <button
            type="button"
            onClick={() => applyAiModeSelection('local-ai', true)}
            className={`p-4 rounded-xl text-left transition-all cursor-pointer flex flex-col justify-between gap-2 ${
              aiProvider === 'local-ai' ? 'skeuo-btn-primary' : 'skeuo-btn-secondary'
            }`}
          >
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-xs flex items-center gap-1.5">
                  <HardDrive className="w-4 h-4" />
                  <span>Local AI (WebGPU / Transformers.js)</span>
                </span>
                <span
                  className={`px-2 py-0.5 rounded-md font-mono text-[10px] font-bold ${
                    aiProvider === 'local-ai'
                      ? 'bg-white/20 text-white'
                      : localLlmState.downloadStatus === 'ready'
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                      : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                  }`}
                >
                  {localLlmState.downloadStatus === 'ready'
                    ? `SIAP · ${localLlmState.activeDevice.toUpperCase()}`
                    : localLlmState.downloadStatus === 'downloading'
                    ? `${localLlmState.progressPct}%`
                    : 'PERLU UNDUH'}
                </span>
              </div>
              <p
                className={`text-[11px] leading-snug ${
                  aiProvider === 'local-ai' ? 'text-emerald-50' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Jalankan LLM di perangkat via WebGPU/WASM setelah model diunduh. Jika model belum siap atau gagal dimuat saat online, otomatis beralih ke Cloud AI (Gemini).
              </p>
            </div>
            <div
              className={`text-[10px] font-mono pt-1.5 border-t ${
                aiProvider === 'local-ai'
                  ? 'border-white/20 text-emerald-100'
                  : 'border-slate-200 dark:border-slate-700 text-slate-500'
              }`}
            >
              Model: {localTransformersLlm.getShortName(localWebGpuModel)} ·{' '}
              {localTransformersLlm.getAnyDownloadedModelId(localWebGpuModel)
                ? 'Siap Offline · Auto Cloud Fallback'
                : isDeviceOnline
                ? 'Sementara Fallback Cloud Gemini'
                : 'Built-in SLM Offline'}
            </div>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Penyedia Model AI (Lengkap):
            </label>
            <select
              value={aiProvider}
              onChange={(e) => applyAiModeSelection(e.target.value as any, false)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-semibold"
            >
              <option value="gemini">Cloud AI (Gemini + Auto Fallback Offline)</option>
              <option value="local-ai">Local AI (WebGPU / Transformers.js)</option>
              <option value="hybrid">Auto Hemat Billing (Cactus-Needle + Cloud)</option>
              <option value="builtin-slm">Built-in Small LLM: Cactus-Needle (0 MB)</option>
              <option value="ollama">Ollama / Cactus Local Server</option>
              <option value="custom">Custom OpenAI-Compatible Endpoint</option>
              <option value="off">Nonaktif (Pencarian Dasar)</option>
            </select>
          </div>

          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Nama Model:
            </label>
            <input
              type="text"
              value={
                aiProvider === 'builtin-slm'
                  ? aiBuiltinModel
                  : aiProvider === 'local-ai'
                  ? localWebGpuModel
                  : aiModel
              }
              onChange={(e) => setAiModel(e.target.value)}
              disabled={aiProvider === 'off' || aiProvider === 'builtin-slm' || aiProvider === 'local-ai'}
              placeholder="gemini-4-hydrogen / HuggingFaceTB/SmolLM2-135M-Instruct"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono disabled:opacity-60"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Kreativitas (Temperature: {aiTemperature}):
            </label>
            <input
              type="range"
              min="0"
              max="1"
              step="0.1"
              value={aiTemperature}
              disabled={aiProvider === 'off'}
              onChange={(e) => setAiTemperature(parseFloat(e.target.value))}
              className="w-full accent-emerald-600 mt-2 cursor-pointer disabled:opacity-50"
            />
          </div>
        </div>

        {/* Panel Unduhan & Indikator Status Model Offline (WebGPU / Transformers.js) */}
        <div className="p-4 rounded-xl skeuo-well space-y-3 border border-slate-200/70 dark:border-slate-700/70">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Download className="w-4 h-4 text-emerald-600" />
                <span>Status Download &amp; Cache Model Offline (WebGPU / Transformers.js)</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {aiProvider === 'gemini'
                  ? 'Disarankan unduh 1 model agar saat internet mati, Cloud AI (Gemini) otomatis beralih ke model ini.'
                  : 'Model disimpan permanen di cache browser agar Local AI siap dipakai kapan saja tanpa internet.'}
              </p>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                className={`px-2 py-0.5 rounded-md font-mono font-bold text-[10px] ${
                  localLlmState.webgpuSupported
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                    : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {localLlmState.webgpuSupported === null
                  ? 'CEK WEBGPU...'
                  : localLlmState.webgpuSupported
                  ? 'WEBGPU AKTIF'
                  : 'WASM FALLBACK'}
              </span>
              <span
                className={`px-2 py-0.5 rounded-md font-mono font-bold text-[10px] ${
                  localLlmState.downloadStatus === 'ready'
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                    : localLlmState.downloadStatus === 'downloading'
                    ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                    : localLlmState.downloadStatus === 'error'
                    ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                }`}
              >
                {localLlmState.downloadStatus === 'ready'
                  ? 'SIAP OFFLINE (100%)'
                  : localLlmState.downloadStatus === 'downloading'
                  ? `MENGUNDUH ${localLlmState.progressPct}%`
                  : localLlmState.downloadStatus === 'error'
                  ? 'GAGAL UNDUH'
                  : 'BELUM DIUNDUH'}
              </span>
            </div>
          </div>

          {/* Pilihan Model Offline WebGPU */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {LOCAL_WEBGPU_MODELS.map((m) => {
              const isSelected = localWebGpuModel === m.id;
              const isCached = Boolean(localLlmState.downloadedModels[m.id]);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setLocalWebGpuModel(m.id);
                    localTransformersLlm.setSelectedModelId(m.id);
                    if (aiProvider === 'local-ai') {
                      setAiModel(m.id);
                    }
                  }}
                  className={`p-3 rounded-xl text-left transition-all cursor-pointer flex flex-col justify-between gap-1.5 ${
                    isSelected ? 'skeuo-btn-primary' : 'skeuo-btn-secondary'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-bold text-[11px] flex items-center gap-1">
                        <span>{m.shortName}</span>
                        {m.isSmallestDefault && (
                          <span
                            className={`px-1 py-0.2 rounded text-[8.5px] font-mono uppercase ${
                              isSelected
                                ? 'bg-white/25 text-white'
                                : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                            }`}
                          >
                            Auto
                          </span>
                        )}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded font-mono text-[9.5px] font-bold ${
                          isSelected
                            ? 'bg-white/20 text-white'
                            : isCached
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                            : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {isCached ? 'TERSIMPAN' : m.sizeLabel}
                      </span>
                    </div>
                    <p
                      className={`text-[10.5px] leading-snug ${
                        isSelected ? 'text-emerald-50' : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {m.description}
                    </p>
                  </div>
                  <div
                    className={`text-[10px] font-mono pt-1 border-t ${
                      isSelected
                        ? 'border-white/25 text-emerald-100'
                        : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {m.recommendedFor}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Progress Bar & Status Detail Unduhan */}
          <div className="p-3 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                {localLlmState.downloadStatus === 'ready' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : localLlmState.downloadStatus === 'error' ? (
                  <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                ) : localLlmState.downloadStatus === 'downloading' ? (
                  <RefreshCw className="w-3.5 h-3.5 text-blue-600 animate-spin shrink-0" />
                ) : (
                  <Download className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                )}
                <span>{localLlmState.statusMessage}</span>
              </span>
              <span className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400 tabular-nums">
                {localLlmState.totalBytes > 0
                  ? `${formatMegabytes(localLlmState.loadedBytes)} / ${formatMegabytes(localLlmState.totalBytes)} (${localLlmState.progressPct}%)`
                  : `${localLlmState.progressPct}%`}
              </span>
            </div>

            <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  localLlmState.downloadStatus === 'error'
                    ? 'bg-rose-500'
                    : localLlmState.downloadStatus === 'ready'
                    ? 'bg-emerald-500'
                    : 'bg-blue-500'
                }`}
                style={{ width: `${Math.max(localLlmState.downloadStatus === 'not_downloaded' ? 0 : 4, localLlmState.progressPct)}%` }}
              />
            </div>

            {localLlmState.currentFile && (
              <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
                Berkas: {localLlmState.currentFile}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
                ID Model: <code className="font-mono">{localWebGpuModel}</code>
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {localLlmState.downloadedModels[localWebGpuModel] && (
                  <>
                    <button
                      type="button"
                      disabled={localLlmState.downloadStatus === 'downloading'}
                      onClick={() => void localTransformersLlm.verifyOrLoadCachedModel(localWebGpuModel)}
                      className="skeuo-btn-secondary px-3 py-1.5 rounded-lg text-[11px] flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Muat / Verifikasi</span>
                    </button>
                    <button
                      type="button"
                      disabled={localLlmState.downloadStatus === 'downloading'}
                      onClick={() => void localTransformersLlm.deleteModel(localWebGpuModel)}
                      className="skeuo-btn-secondary px-3 py-1.5 rounded-lg text-[11px] text-rose-600 dark:text-rose-400 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Hapus Cache</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  disabled={localLlmState.downloadStatus === 'downloading' || !isDeviceOnline}
                  onClick={() => void localTransformersLlm.downloadModel(localWebGpuModel)}
                  className="skeuo-btn-primary px-3.5 py-1.5 rounded-lg text-[11px] flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>
                    {localLlmState.downloadStatus === 'downloading'
                      ? `Mengunduh (${localLlmState.progressPct}%)...`
                      : localLlmState.downloadedModels[localWebGpuModel]
                      ? 'Perbarui Model Offline'
                      : 'Unduh Model Offline'}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* Intelligent Caching Status & Hot Product Snapshot */}
          <div className="p-3 rounded-xl bg-white/75 dark:bg-slate-900/75 border border-slate-200/80 dark:border-slate-700/80 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                <span>Intelligent Caching (Tanya-Jawab &amp; Info Produk Populer)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] text-slate-600 dark:text-slate-300 tabular-nums">
                  {aiCacheSnapshot.entriesCount} kueri tersimpan · {aiCacheSnapshot.totalHits} cache hit
                </span>
                {(aiCacheSnapshot.entriesCount > 0 || aiCacheSnapshot.hotProducts.length > 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      intelligentAiCache.clearAll();
                      setAiCacheSnapshot(intelligentAiCache.getSnapshot());
                    }}
                    className="text-[10.5px] font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                  >
                    Bersihkan Cache
                  </button>
                )}
              </div>
            </div>
            {aiCacheSnapshot.hotProducts.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {aiCacheSnapshot.hotProducts.slice(0, 6).map((hp) => (
                  <span
                    key={hp.productId}
                    className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] text-slate-700 dark:text-slate-200 font-medium"
                  >
                    {hp.name} · {hp.currentStock} {hp.unit} ({hp.queryCount}x)
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                Produk yang sering ditanyakan ke AI otomatis disimpan lokal agar jawaban instan (&lt;5ms) walau sinyal tidak stabil atau offline.
              </p>
            )}
          </div>
        </div>

        {(aiProvider === 'builtin-slm' || aiProvider === 'hybrid') && (
          <div className="p-4 rounded-xl skeuo-well space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Pilih Profil Built-in Small LLM (Offline &amp; Nol Billing Cloud)</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {aiProvider === 'builtin-slm'
                    ? 'Semua obrolan, kasir, stok, margin, opname, dan notifikasi diproses 100% di perangkat tanpa kuota API.'
                    : 'Tugas harian toko diproses di perangkat (Rp 0); Cloud Gemini hanya dipakai saat riset web atau analisa gambar layar.'}
                </p>
              </div>
              <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 font-mono font-bold text-[10px]">
                OFFLINE READY · Rp 0
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {BUILTIN_SLM_MODELS.map((m) => {
                const selected = aiBuiltinModel === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setAiBuiltinModel(m.id);
                      if (aiProvider === 'builtin-slm' || aiProvider === 'hybrid') {
                        setAiModel(m.id);
                      }
                    }}
                    className={`p-3 rounded-xl text-left transition-all cursor-pointer flex flex-col justify-between gap-1.5 ${
                      selected ? 'skeuo-btn-primary' : 'skeuo-btn-secondary'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-[11px]">{m.name}</span>
                      </div>
                      <p
                        className={`text-[10.5px] leading-snug ${
                          selected ? 'text-emerald-50' : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {m.description}
                      </p>
                    </div>
                    <div
                      className={`text-[10px] font-mono pt-1 border-t ${
                        selected
                          ? 'border-white/25 text-emerald-100'
                          : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {m.latencyLabel} · {m.footprint}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {aiProvider !== 'off' && (
          <label className="flex items-center gap-2 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300 px-1">
            <input
              type="checkbox"
              checked={preferLocalForRoutine}
              onChange={(e) => setPreferLocalForRoutine(e.target.checked)}
              className="rounded text-emerald-600"
            />
            <span>
              Hemat kuota: proses triase notifikasi &amp; saran cepat pakai Built-in Small LLM secara lokal
            </span>
          </label>
        )}

        {(aiProvider === 'ollama' || aiProvider === 'custom') && (
          <div className="space-y-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700">
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                Preset Cepat Model Kecil Lokal (Cactus / Ollama / llama.cpp):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {LOCAL_SMALL_LLM_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    title={preset.note}
                    onClick={() => {
                      setAiProvider(preset.provider);
                      setAiBaseUrl(preset.baseUrl);
                      setAiModel(preset.model);
                    }}
                    className="skeuo-btn-secondary px-2.5 py-1 rounded-lg text-[10.5px] font-medium cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Custom Base URL:
                </label>
                <input
                  type="text"
                  value={aiBaseUrl}
                  onChange={(e) => setAiBaseUrl(e.target.value)}
                  placeholder={
                    aiProvider === 'ollama' ? 'http://localhost:11434/v1' : 'http://127.0.0.1:8080/v1'
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Custom API Key / Bearer Token (Opsional):
                </label>
                <input
                  type="password"
                  value={aiApiKey}
                  onChange={(e) => setAiApiKey(e.target.value)}
                  placeholder="Kosongkan untuk Ollama / Cactus lokal"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                />
              </div>
            </div>
          </div>
        )}

        <div>
          <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
            Instruksi Gaya &amp; Kebijakan Asisten:
          </label>
          <textarea
            rows={2}
            value={aiSystemPrompt}
            onChange={(e) => setAiSystemPrompt(e.target.value)}
            placeholder="Contoh: Jawab santai, sopan, langsung ke inti masalah..."
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
          />
        </div>

        {(aiConfigStatus || llmTestResult) && (
          <div
            className={`p-3 rounded-xl border text-xs ${
              llmTestResult && !llmTestResult.ok
                ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 text-rose-700 dark:text-rose-200'
                : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 text-emerald-800 dark:text-emerald-200'
            }`}
          >
            {llmTestResult ? llmTestResult.msg : aiConfigStatus}
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={handleTestLlmConnection}
            disabled={isTestingLlm}
            className="skeuo-btn-secondary px-4 py-2 rounded-xl cursor-pointer"
          >
            {isTestingLlm ? 'Menguji...' : 'Tes Koneksi Model'}
          </button>
          <button
            type="submit"
            className="skeuo-btn-primary px-5 py-2 rounded-xl cursor-pointer"
          >
            Simpan Konfigurasi AI
          </button>
        </div>
      </form>
        </div>
      )}

      {/* SECTION 5: SUARA HAPTIK & NOTIFIKASI LATAR BELAKANG */}
      {settingsTab === 'appearance' && (
      <div className="glass-card p-6 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 space-y-5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/60 dark:border-slate-800/60">
          <div className="flex items-center gap-2">
            <Volume2 className="w-4 h-4 text-emerald-500" />
            <h2 className="font-bold text-sm text-slate-900 dark:text-white">
              5. Efek Suara, Haptic &amp; Notifikasi Latar Belakang Live
            </h2>
          </div>
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Feedback cepat &lt; 1 detik · Pemantau toko otomatis
          </span>
        </div>

        {/* Sub-panel: Feedback Suara (< 1s), Getar & Notifikasi Latar Belakang */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="skeuo-well p-4 rounded-xl space-y-3">
            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Volume2 className="w-4 h-4 text-emerald-600" />
              <span>Efek Suara &amp; Getar Haptic (&lt; 1 Detik)</span>
            </div>
            <div className="space-y-1.5">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={audioCfg.soundEnabled}
                  onChange={(e) => handleUpdateAudioCfg({ soundEnabled: e.target.checked })}
                  className="rounded text-emerald-600"
                />
                <span>Aktifkan efek suara transaksi, simpan barang &amp; tombol</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={audioCfg.introSoundEnabled}
                  onChange={(e) => handleUpdateAudioCfg({ introSoundEnabled: e.target.checked })}
                  className="rounded text-emerald-600"
                />
                <span>Bunyi sapaan singkat saat pertama buka aplikasi (&lt; 0.6 dtk)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={audioCfg.vibrateEnabled}
                  onChange={(e) => handleUpdateAudioCfg({ vibrateEnabled: e.target.checked })}
                  className="rounded text-emerald-600"
                />
                <span>Getar ringan (Haptic) di HP saat checkout &amp; ketuk dock</span>
              </label>
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => feedbackAudio.playIntro()}
                className="skeuo-btn-secondary px-2.5 py-1 rounded-lg text-[11px] cursor-pointer"
              >
                Tes Intro
              </button>
              <button
                type="button"
                onClick={() => feedbackAudio.playSaleSuccess()}
                className="skeuo-btn-secondary px-2.5 py-1 rounded-lg text-[11px] cursor-pointer"
              >
                Tes Kasir
              </button>
              <button
                type="button"
                onClick={() => feedbackAudio.playProductSaved()}
                className="skeuo-btn-secondary px-2.5 py-1 rounded-lg text-[11px] cursor-pointer"
              >
                Tes Simpan
              </button>
              <button
                type="button"
                onClick={() => feedbackAudio.playExportDone()}
                className="skeuo-btn-secondary px-2.5 py-1 rounded-lg text-[11px] cursor-pointer"
              >
                Tes Ekspor
              </button>
              <button
                type="button"
                onClick={() => feedbackAudio.playNotify()}
                className="skeuo-btn-secondary px-2.5 py-1 rounded-lg text-[11px] cursor-pointer"
              >
                Tes Notif
              </button>
            </div>
          </div>

          <div className="skeuo-well p-4 rounded-xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <BellRing className="w-4 h-4 text-emerald-600" />
                <span>Notifikasi Latar Belakang (Live)</span>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                Izin: {osNotifPerm}
              </span>
            </div>
            <div className="space-y-1.5">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={bgNotifCfg.enabled}
                  onChange={(e) => handleUpdateBgNotifCfg({ enabled: e.target.checked })}
                  className="rounded text-emerald-600"
                />
                <span>Kirim notifikasi OS saat aplikasi di latar belakang</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={bgNotifCfg.notifyOnCriticalStock}
                  onChange={(e) => handleUpdateBgNotifCfg({ notifyOnCriticalStock: e.target.checked })}
                  className="rounded text-emerald-600"
                />
                <span>Kabar langsung jika ada stok barang menipis/habis</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={bgNotifCfg.notifyOnHabitDrop}
                  onChange={(e) => handleUpdateBgNotifCfg({ notifyOnHabitDrop: e.target.checked })}
                  className="rounded text-emerald-600"
                />
                <span>Sapaan pintar saat aktivitas toko menurun</span>
              </label>
            </div>
            {bgTestMsg && (
              <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">
                {bgTestMsg}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {osNotifPerm !== 'granted' && (
                <button
                  type="button"
                  onClick={async () => {
                    const p = await backgroundNotifier.requestPermission();
                    setOsNotifPerm(p);
                    setBgTestMsg(
                      p === 'granted'
                        ? 'Izin notifikasi perangkat diaktifkan!'
                        : `Status izin: ${p}. Notifikasi dalam aplikasi tetap berjalan.`
                    );
                  }}
                  className="skeuo-btn-secondary px-3 py-1.5 rounded-lg text-[11px] cursor-pointer"
                >
                  Izinkan Notifikasi OS
                </button>
              )}
              <button
                type="button"
                onClick={async () => {
                  const res = await backgroundNotifier.sendLiveSnapshotTest();
                  setOsNotifPerm(backgroundNotifier.getPermissionStatus());
                  setBgTestMsg(res.message);
                  onRefresh();
                }}
                className="skeuo-btn-primary px-3 py-1.5 rounded-lg text-[11px] cursor-pointer"
              >
                Kirim Tes Notifikasi Live
              </button>
            </div>
          </div>
        </div>
      </div>
      )}

      {/* SECTION 6: PROFIL TOKO, LOKASI GPS CUACA & PAJAK */}
      {settingsTab === 'store' && (
      <form
        onSubmit={handleSaveStoreProfile}
        className="glass-card p-6 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 space-y-4 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/60 dark:border-slate-800/60">
          <div className="flex items-center gap-2">
            <Store className="w-4 h-4 text-emerald-500" />
            <h2 className="font-bold text-sm text-slate-900 dark:text-white">
              6. Profil Toko, Lokasi GPS Cuaca &amp; Pajak
            </h2>
          </div>

          <button
            type="button"
            onClick={handleSyncGpsNow}
            disabled={isSyncingGps}
            className="skeuo-btn-secondary px-3 py-1.5 rounded-lg text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5 cursor-pointer"
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>{isSyncingGps ? 'Membaca GPS...' : 'Sinkron Lokasi GPS Perangkat'}</span>
          </button>
        </div>

        {gpsNotice && (
          <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200">
            {gpsNotice}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Nama Toko / Usaha:
            </label>
            <input
              type="text"
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
              required
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Slogan / Tagline:
            </label>
            <input
              type="text"
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Nomor Telepon / WhatsApp:
            </label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Alamat Toko:
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Kota Toko (Fallback &amp; Sapaan):
            </label>
            <input
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Zona Waktu:
            </label>
            <select
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              <option value="Asia/Jakarta">WIB (Asia/Jakarta)</option>
              <option value="Asia/Makassar">WITA (Asia/Makassar)</option>
              <option value="Asia/Jayapura">WIT (Asia/Jayapura)</option>
              <option value="Asia/Singapore">Asia/Singapore</option>
            </select>
          </div>

          <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700">
            <label className="flex items-center gap-2 cursor-pointer font-medium">
              <input
                type="checkbox"
                checked={gpsWeatherEnabled}
                onChange={(e) => setGpsWeatherEnabled(e.target.checked)}
                className="rounded text-emerald-600"
              />
              <span>Gunakan GPS perangkat otomatis agar cuaca &amp; kota selalu pas dengan posisi saat ini</span>
            </label>
            {currentSettings.lastGpsCoords && (
              <span className="font-mono text-[10px] text-slate-500">
                GPS: {currentSettings.lastGpsCoords.lat.toFixed(3)}, {currentSettings.lastGpsCoords.lon.toFixed(3)}
              </span>
            )}
          </div>

          <div className="sm:col-span-2">
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Catatan Kaki Struk:
            </label>
            <input
              type="text"
              value={receiptFooter}
              onChange={(e) => setReceiptFooter(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>

          <div className="sm:col-span-2 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium mb-1">Simbol Mata Uang:</label>
              <input
                type="text"
                value={currencySymbol}
                onChange={(e) => setCurrencySymbol(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono font-bold"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Kode Valuta:</label>
              <input
                type="text"
                value={currencyCode}
                onChange={(e) => setCurrencyCode(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">PPN (%):</label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={taxRate}
                  onChange={(e) => setTaxRate(Number(e.target.value))}
                  className="w-20 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                />
                <label className="flex items-center gap-1.5 font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={taxEnabled}
                    onChange={(e) => setTaxEnabled(e.target.checked)}
                    className="rounded text-emerald-600"
                  />
                  <span>Aktif di POS</span>
                </label>
              </div>
            </div>
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="submit"
            className="skeuo-btn-primary px-5 py-2.5 rounded-xl cursor-pointer"
          >
            Simpan Profil, Pembayaran &amp; Lokasi
          </button>
        </div>
      </form>
      )}

      {/* SECTION 7: QRIS, BANK, TELEGRAM BOT & WHATSAPP QR */}
      {settingsTab === 'payments' && (
      <div className="glass-card p-6 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 space-y-6 text-xs">
        <div className="flex items-center justify-between pb-2 border-b border-slate-200/60 dark:border-slate-800/60">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4 text-emerald-500" />
            <h2 className="font-bold text-sm text-slate-900 dark:text-white">
              7. QRIS Pembayaran, Rekening, Telegram Bot &amp; WhatsApp QR
            </h2>
          </div>
          <span className="text-[11px] px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300 font-semibold">
            EMVCo CRC16 + Bot Terpadu
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
          <div className="md:col-span-7 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">NMID QRIS Toko:</label>
                <input
                  type="text"
                  value={qrisNmid}
                  onChange={(e) => setQrisNmid(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Nama Merchant QRIS:</label>
                <input
                  type="text"
                  value={qrisMerchantName}
                  onChange={(e) => setQrisMerchantName(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Kota Merchant:</label>
                <input
                  type="text"
                  value={qrisMerchantCity}
                  onChange={(e) => setQrisMerchantCity(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Kode Pos:</label>
                <input
                  type="text"
                  value={qrisPostalCode}
                  onChange={(e) => setQrisPostalCode(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                />
              </div>
            </div>

            {/* Bank Accounts */}
            <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800/60 space-y-2">
              <div className="font-bold flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5 text-blue-500" />
                <span>Rekening Bank Transfer:</span>
              </div>
              {bankAccounts.map((b, idx) => (
                <div
                  key={idx}
                  className="p-2 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between"
                >
                  <div>
                    <span className="font-bold mr-2">{b.bankName}</span>
                    <span className="font-mono text-emerald-600 font-semibold mr-2">{b.accountNumber}</span>
                    <span className="text-[11px] text-slate-500">a.n {b.accountHolder}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBankAccounts(bankAccounts.filter((_, i) => i !== idx))}
                    className="text-rose-500 p-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              <div className="flex gap-2">
                <select
                  value={newBankName}
                  onChange={(e) => setNewBankName(e.target.value)}
                  className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
                >
                  <option value="BCA">BCA</option>
                  <option value="Mandiri">Mandiri</option>
                  <option value="BRI">BRI</option>
                  <option value="BNI">BNI</option>
                  <option value="BSI">BSI Syariah</option>
                </select>
                <input
                  type="text"
                  value={newBankNumber}
                  onChange={(e) => setNewBankNumber(e.target.value)}
                  placeholder="No. Rekening"
                  className="flex-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                />
                <input
                  type="text"
                  value={newBankHolder}
                  onChange={(e) => setNewBankHolder(e.target.value)}
                  placeholder="Atas Nama"
                  className="w-28 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
                <button
                  type="button"
                  onClick={handleAddBank}
                  className="skeuo-btn-primary px-3 py-1 rounded-lg cursor-pointer"
                >
                  + Tambah
                </button>
              </div>
            </div>

            {/* E-Wallets */}
            <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800/60 space-y-2">
              <div className="font-bold flex items-center gap-1.5">
                <DollarSign className="w-3.5 h-3.5 text-emerald-500" />
                <span>E-Wallet:</span>
              </div>
              {ewallets.map((w, idx) => (
                <div
                  key={idx}
                  className="p-2 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between"
                >
                  <div>
                    <span className="font-bold mr-2">{w.walletType}</span>
                    <span className="font-mono text-blue-600 font-semibold mr-2">{w.phoneNumber}</span>
                    <span className="text-[11px] text-slate-500">a.n {w.accountHolder}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEwallets(ewallets.filter((_, i) => i !== idx))}
                    className="text-rose-500 p-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              <div className="flex gap-2">
                <select
                  value={newWalletType}
                  onChange={(e) => setNewWalletType(e.target.value as EWalletConfig['walletType'])}
                  className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
                >
                  <option value="DANA">DANA</option>
                  <option value="GOPAY">GoPay</option>
                  <option value="OVO">OVO</option>
                  <option value="SHOPEEPAY">ShopeePay</option>
                </select>
                <input
                  type="text"
                  value={newWalletNumber}
                  onChange={(e) => setNewWalletNumber(e.target.value)}
                  placeholder="0812-xxxx-xxxx"
                  className="flex-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                />
                <input
                  type="text"
                  value={newWalletHolder}
                  onChange={(e) => setNewWalletHolder(e.target.value)}
                  placeholder="Pemilik"
                  className="w-28 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
                <button
                  type="button"
                  onClick={handleAddEWallet}
                  className="skeuo-btn-primary px-3 py-1 rounded-lg cursor-pointer"
                >
                  + Tambah
                </button>
              </div>
            </div>
          </div>

          <div className="md:col-span-5 flex flex-col items-center justify-center p-4 rounded-2xl bg-white text-slate-900 border border-slate-200 text-center space-y-2 shadow-xs">
            <div className="font-bold text-xs text-slate-500 uppercase">Pratinjau QRIS Kasir</div>
            <div className="font-bold text-sm">{qrisMerchantName}</div>
            {previewQRUrl ? (
              <img src={previewQRUrl} alt="QRIS Preview" className="w-40 h-40 rounded-xl border p-1 border-slate-200 bg-white" />
            ) : (
              <div className="w-40 h-40 flex items-center justify-center bg-slate-100 rounded-xl">
                <RefreshCw className="w-6 h-6 animate-spin text-slate-400" />
              </div>
            )}
            <div className="text-[10px] text-slate-500 font-mono">
              NMID: {qrisNmid} | {qrisMerchantCity}
            </div>
          </div>
        </div>

        {/* Telegram & WhatsApp Sub-panel */}
        <div className="pt-4 border-t border-slate-200/60 dark:border-slate-800/60 grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Telegram */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-3">
            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <SendHorizontal className="w-3.5 h-3.5 text-blue-600" />
              <span>Telegram Bot Notifikasi Toko</span>
            </div>
            <input
              type="password"
              value={botToken}
              onChange={(e) => setBotToken(e.target.value)}
              placeholder="Bot Token (@BotFather)"
              className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
            />
            <input
              type="text"
              value={chatId}
              onChange={(e) => setChatId(e.target.value)}
              placeholder="Chat ID (misal 123456789)"
              className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
            />
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={tgAlertLowStock}
                  onChange={(e) => setTgAlertLowStock(e.target.checked)}
                />
                <span>Alert Stok Menipis</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={tgAlertDaily}
                  onChange={(e) => setTgAlertDaily(e.target.checked)}
                />
                <span>Laporan Harian</span>
              </label>
            </div>
            {tgStatus && (
              <div className={tgStatus.type === 'success' ? 'text-emerald-600' : 'text-rose-600'}>
                {tgStatus.text}
              </div>
            )}
            <button
              type="button"
              onClick={handleTestTelegram}
              disabled={isTestingTg}
              className="skeuo-btn-primary px-3.5 py-1.5 rounded-lg cursor-pointer"
            >
              {isTestingTg ? 'Mengirim...' : 'Tes & Simpan Telegram'}
            </button>
          </div>

          {/* WhatsApp QR */}
          <form
            onSubmit={handleSaveWhatsAppConfig}
            className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-4"
          >
            <div className="flex-1 space-y-2.5">
              <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <QrCode className="w-3.5 h-3.5 text-emerald-600" />
                <span>WhatsApp Toko &amp; QR Struk</span>
              </div>
              <input
                type="text"
                value={waPhone}
                onChange={(e) => setWaPhone(e.target.value)}
                placeholder="0812-xxxx-xxxx"
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
              />
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={waSendDigitalReceipt}
                  onChange={(e) => setWaSendDigitalReceipt(e.target.checked)}
                />
                <span>Aktifkan tombol kirim struk WA di kasir</span>
              </label>
              {waStatusMsg && (
                <div className={waStatusMsg.type === 'success' ? 'text-emerald-600' : 'text-rose-600'}>
                  {waStatusMsg.text}
                </div>
              )}
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="skeuo-btn-primary px-3 py-1.5 rounded-lg cursor-pointer"
                >
                  Aktifkan WA QR
                </button>
                {waConnected && (
                  <button
                    type="button"
                    onClick={handleDisconnectWhatsApp}
                    className="skeuo-btn-secondary px-3 py-1.5 rounded-lg cursor-pointer"
                  >
                    Putuskan
                  </button>
                )}
              </div>
            </div>
            {waQrDataUrl && (
              <img
                src={waQrDataUrl}
                alt="WhatsApp Store QR"
                className="w-24 h-24 rounded-xl bg-white p-1 border border-slate-200 shrink-0"
              />
            )}
          </form>
        </div>
      </div>
      )}

      {/* SECTION 8: GOOGLE DRIVE, GOOGLE SHEETS & LOCAL FOLDER SYNC */}
      {settingsTab === 'sync' && (
      <div className="glass-card p-6 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 space-y-5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/60 dark:border-slate-800/60">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-emerald-500" />
            <h2 className="font-bold text-sm text-slate-900 dark:text-white">
              8. Google Drive, Google Sheets &amp; Folder Lokal Database
            </h2>
          </div>
          <span className="text-[11px] font-mono text-slate-500">
            {workspaceSyncPrefs?.lastCloudSyncAt
              ? `Cloud: ${new Date(workspaceSyncPrefs.lastCloudSyncAt).toLocaleString('id-ID')}`
              : 'Cloud belum disinkronkan'}
          </span>
        </div>

        {/* Google Drive + Sheets */}
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white text-xs">
                Google Drive Workspace &amp; Google Sheets Master Database
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Menyimpan data toko, memori &amp; skrip agent, MCP, dan spreadsheet lengkap di akun Google kamu.
              </p>
            </div>
            {hasGoogleToken ? (
              <div className="flex items-center gap-2 shrink-0">
                <span className="px-2.5 py-1 rounded-md bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 font-semibold text-[11px]">
                  {googleEmail || 'Terhubung'}
                </span>
                <button
                  type="button"
                  onClick={handleGoogleSignOut}
                  className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
                  title="Keluar akun Google"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <GoogleSignInButton
                onClick={handleGoogleSignIn}
                disabled={isGoogleSigningIn}
                label={isGoogleSigningIn ? 'Menghubungkan...' : 'Sign in with Google'}
              />
            )}
          </div>

          {googleSyncMessage && (
            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px]">
              {googleSyncMessage}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleOpenCloudSyncConfirm}
              disabled={!hasGoogleToken || isSyncingGoogle}
              className="skeuo-btn-primary px-4 py-2 rounded-lg disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
            >
              <CloudUpload className="w-3.5 h-3.5" />
              <span>Sinkronkan ke Google Drive &amp; Sheets</span>
            </button>
            {workspaceSyncPrefs?.googleFolderUrl && (
              <a
                href={workspaceSyncPrefs.googleFolderUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="skeuo-btn-secondary px-3 py-2 rounded-lg flex items-center gap-1.5"
              >
                <FolderOpen className="w-3.5 h-3.5 text-emerald-600" />
                <span>Buka Folder Drive</span>
              </a>
            )}
            {workspaceSyncPrefs?.googleSpreadsheetUrl && (
              <a
                href={workspaceSyncPrefs.googleSpreadsheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="skeuo-btn-secondary px-3 py-2 rounded-lg flex items-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5 text-emerald-600" />
                <span>Buka Google Spreadsheet</span>
              </a>
            )}
          </div>
        </div>

        {/* Local Folder DB */}
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-emerald-600" />
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white text-xs">
                  Local Folder Database (mitastock_workspace_db/)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Otomatis menyimpan arsip JSON &amp; CSV lokal yang rapi saat online maupun transaksi baru.
                </p>
              </div>
            </div>
            {localStatus && (
              <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                {localStatus.totalFiles} berkas · {(localStatus.totalBytes / 1024).toFixed(1)} KB
              </span>
            )}
          </div>

          {localSyncMsg && (
            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px]">
              {localSyncMsg}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSyncLocalServerNow}
              className="skeuo-btn-primary px-3.5 py-2 rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Sync Folder Lokal</span>
            </button>
            <button
              type="button"
              onClick={handlePickBrowserLocalFolder}
              className="skeuo-btn-secondary px-3.5 py-2 rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5 text-emerald-600" />
              <span>
                Pilih Folder Komputer{' '}
                {workspaceSyncPrefs?.localFolderName ? `(${workspaceSyncPrefs.localFolderName})` : ''}
              </span>
            </button>
            <button
              type="button"
              onClick={handleRestoreFromLocalServer}
              className="skeuo-btn-secondary px-3.5 py-2 rounded-lg cursor-pointer"
            >
              Pulihkan Lokal
            </button>
          </div>
        </div>

        {/* Antrean Sinkronisasi Offline (IndexedDB & Batch Server Sync) */}
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-emerald-600" />
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white text-xs">
                  Antrean Sinkronisasi Offline (IndexedDB &amp; Batch Sync)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Menyimpan perubahan kasir POS, mutasi stok, opname, pembelian &amp; produk di IndexedDB saat offline, lalu mengirimkannya secara batch otomatis saat koneksi stabil.
                </p>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 font-semibold text-[11px]">
              {queueSnapshot.supportedIndexedDb ? 'IndexedDB Aktif' : 'Penyimpanan Lokal Aktif'}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="skeuo-well p-2.5 rounded-xl">
              <div className="text-[10px] text-slate-500">Menunggu Sync</div>
              <div className="text-sm font-extrabold font-mono tabular-nums text-amber-600 dark:text-amber-400">
                {queueSnapshot.pendingCount}
              </div>
            </div>
            <div className="skeuo-well p-2.5 rounded-xl">
              <div className="text-[10px] text-slate-500">Perlu Coba Ulang</div>
              <div className="text-sm font-extrabold font-mono tabular-nums text-rose-600 dark:text-rose-400">
                {queueSnapshot.failedCount}
              </div>
            </div>
            <div className="skeuo-well p-2.5 rounded-xl">
              <div className="text-[10px] text-slate-500">Tersinkron Lokal</div>
              <div className="text-sm font-extrabold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                {queueSnapshot.syncedCount}
              </div>
            </div>
            <div className="skeuo-well p-2.5 rounded-xl">
              <div className="text-[10px] text-slate-500">Total Batch Server</div>
              <div className="text-sm font-extrabold font-mono tabular-nums text-slate-800 dark:text-slate-100">
                {serverBatchStatus ? serverBatchStatus.totalBatches : 0}
              </div>
            </div>
          </div>

          {(batchSyncMsg || queueSnapshot.lastBatchMessage || queueSnapshot.lastBatchError) && (
            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] space-y-0.5">
              <div>{batchSyncMsg || queueSnapshot.lastBatchMessage}</div>
              {queueSnapshot.lastBatchError && (
                <div className="text-rose-600 dark:text-rose-400">{queueSnapshot.lastBatchError}</div>
              )}
              {queueSnapshot.lastFlushAt && (
                <div className="text-[10px] font-mono text-slate-400">
                  Terakhir diproses: {new Date(queueSnapshot.lastFlushAt).toLocaleString('id-ID')}
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleFlushOfflineBatchNow}
              disabled={queueSnapshot.isFlushing}
              className="skeuo-btn-primary px-3.5 py-2 rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${queueSnapshot.isFlushing ? 'animate-spin' : ''}`} />
              <span>{queueSnapshot.isFlushing ? 'Mengirim Batch...' : 'Sync Batch Sekarang'}</span>
            </button>
            {queueSnapshot.syncedCount > 0 && (
              <button
                type="button"
                onClick={handleClearOfflineSyncedHistory}
                className="skeuo-btn-secondary px-3 py-2 rounded-lg cursor-pointer"
              >
                Bersihkan Riwayat Tersinkron
              </button>
            )}
          </div>

          {queueSnapshot.items.length > 0 && (
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1 pt-1">
              {queueSnapshot.items.slice(0, 15).map((item) => {
                const statusBadge =
                  item.status === 'synced'
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                    : item.status === 'failed'
                    ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                    : item.status === 'syncing'
                    ? 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300';
                const statusText =
                  item.status === 'synced'
                    ? 'Tersinkron'
                    : item.status === 'failed'
                    ? 'Gagal'
                    : item.status === 'syncing'
                    ? 'Mengirim'
                    : 'Menunggu';
                return (
                  <div
                    key={item.id}
                    className="skeuo-well p-2.5 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-[11px]"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-slate-900 dark:text-white">
                          {OFFLINE_ENTITY_LABELS[item.entityType] || item.entityType}
                        </span>
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${statusBadge}`}>
                          {statusText}
                        </span>
                        <span className="text-[10px] font-mono text-slate-500">
                          {new Date(item.createdAt).toLocaleString('id-ID')}
                        </span>
                      </div>
                      <div className="text-slate-600 dark:text-slate-300 truncate">{item.summary}</div>
                      {item.lastError && (
                        <div className="text-[10px] text-rose-600 dark:text-rose-400">
                          {item.lastError} (percobaan {item.attempts}x)
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Manual Sheet & Webhook */}
        <div className="space-y-2.5">
          <div className="flex gap-2">
            <input
              type="text"
              value={spreadsheetUrl}
              onChange={(e) => setSpreadsheetUrl(e.target.value)}
              placeholder="Opsional — Tautan Spreadsheet Manual (https://docs.google.com/spreadsheets/d/...)"
              className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
            />
            <button
              type="button"
              onClick={handleValidateSheetUrl}
              className="skeuo-btn-primary px-4 py-2 rounded-xl cursor-pointer shrink-0"
            >
              Verifikasi
            </button>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={syncUrl}
              onChange={(e) => setSyncUrl(e.target.value)}
              placeholder="Opsional — URL Apps Script Webhook (/exec)"
              className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
            />
            <button
              type="button"
              onClick={handleSyncWebhookNow}
              disabled={isSyncingWebhook}
              className="skeuo-btn-primary px-4 py-2 rounded-xl cursor-pointer shrink-0"
            >
              {isSyncingWebhook ? 'Mengirim...' : 'Push Webhook'}
            </button>
          </div>
          {sheetValidationStatus && (
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 font-mono text-[11px]">
              {sheetValidationStatus}
            </div>
          )}
        </div>

        {/* RIWAYAT LOG SINKRONISASI DATA (SERVER LOKAL, FOLDER KOMPUTER, GOOGLE DRIVE & WEBHOOK) */}
        <div className="pt-4 border-t border-slate-200/60 dark:border-slate-800/60 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white text-xs flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-emerald-600" />
                <span>Riwayat Log Sinkronisasi Data ({syncLogs.length})</span>
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Pantau riwayat keberhasilan &amp; kendala sinkronisasi ke Server Lokal, Folder Komputer, maupun Google Drive &amp; Sheets.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSyncAllDestinationsNow}
                disabled={isSyncingAll}
                className="skeuo-btn-primary px-3 py-1.5 rounded-lg text-[11px] flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncingAll ? 'animate-spin' : ''}`} />
                <span>{isSyncingAll ? 'Menyinkronkan...' : 'Sync Semua Sekarang'}</span>
              </button>
              {syncLogs.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    storage.clearSyncLogs();
                    setSyncLogs([]);
                  }}
                  className="skeuo-btn-secondary px-2.5 py-1.5 rounded-lg text-[11px] text-rose-600 cursor-pointer"
                >
                  Bersihkan Log
                </button>
              )}
            </div>
          </div>

          {/* Summary & Filter Pills */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'ALL', label: `Semua (${syncLogs.length})` },
                  { id: 'success', label: `Berhasil (${syncSuccessCount})` },
                  { id: 'error', label: `Gagal (${syncErrorCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSyncLogFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                    syncLogFilter === tab.id ? 'skeuo-btn-primary' : 'skeuo-btn-secondary'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <span className="text-[10px] font-mono text-slate-500">
              Menyimpan maks. 100 catatan terakhir
            </span>
          </div>

          {filteredSyncLogs.length === 0 ? (
            <div className="skeuo-well p-6 rounded-xl text-center text-slate-500 text-xs">
              Belum ada catatan sinkronisasi untuk filter ini. Tekan "Sync Semua Sekarang" untuk mulai mencatat.
            </div>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {filteredSyncLogs.map((log) => {
                const targetLabel =
                  log.target === 'google-drive'
                    ? 'Google Drive & Sheets'
                    : log.target === 'browser-folder'
                    ? 'Folder Komputer'
                    : log.target === 'google-sheets-webhook'
                    ? 'Google Sheets Webhook'
                    : log.target === 'offline-batch-queue'
                    ? 'Antrean Batch Offline (IndexedDB)'
                    : 'Folder Server Lokal';
                const isOk = log.status === 'success';
                return (
                  <div
                    key={log.id}
                    className="skeuo-well p-3 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {isOk ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                        )}
                        <span className="font-bold text-slate-900 dark:text-white">{targetLabel}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                            isOk
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                              : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                          }`}
                        >
                          {isOk ? 'Berhasil' : 'Gagal'}
                        </span>
                        <span className="text-[10px] font-mono text-slate-500">
                          {new Date(log.timestamp).toLocaleString('id-ID')}
                        </span>
                      </div>
                      <div className="text-slate-700 dark:text-slate-200 font-medium">{log.summary}</div>
                      {log.details && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 break-words">
                          {log.details}
                        </div>
                      )}
                      {log.recordCounts && (
                        <div className="text-[10px] font-mono text-slate-500">
                          Data: {log.recordCounts.products} produk · {log.recordCounts.sales} penjualan · {log.recordCounts.movements} mutasi
                        </div>
                      )}
                    </div>
                    {log.url && (
                      <a
                        href={log.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="skeuo-btn-secondary px-2.5 py-1 rounded-lg text-[11px] inline-flex items-center gap-1 shrink-0"
                      >
                        <ExternalLink className="w-3 h-3 text-emerald-600" />
                        <span>Buka</span>
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
      )}

      <WorkspaceConfirmModal
        isOpen={Boolean(cloudPreview)}
        preview={cloudPreview}
        isSyncing={isSyncingGoogle}
        onConfirm={handleConfirmGoogleSync}
        onCancel={() => setCloudPreview(null)}
      />

      {/* SECTION 9: KATEGORI & UNIT */}
      {settingsTab === 'store' && (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
        <div className="glass-card p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-200/60 dark:border-slate-800/60">
            <div className="font-bold flex items-center gap-2">
              <Layers className="w-4 h-4 text-emerald-500" />
              <span>Kategori Produk ({categories.length})</span>
            </div>
          </div>
          <div className="space-y-1.5 max-h-36 overflow-y-auto">
            {categories.map((c) => (
              <div key={c.id} className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/50 flex items-center gap-2">
                <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: c.color || '#10B981' }} />
                <span className="font-semibold">{c.name}</span>
              </div>
            ))}
          </div>
          <form onSubmit={handleAddCategory} className="flex gap-2">
            <input
              type="text"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="Kategori baru..."
              className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
            <input
              type="color"
              value={newCatColor}
              onChange={(e) => setNewCatColor(e.target.value)}
              className="w-8 h-8 rounded-lg cursor-pointer"
            />
            <button type="submit" className="skeuo-btn-primary px-3 py-1.5 rounded-lg cursor-pointer">
              Tambah
            </button>
          </form>
        </div>

        <div className="glass-card p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-200/60 dark:border-slate-800/60">
            <div className="font-bold flex items-center gap-2">
              <Plus className="w-4 h-4 text-teal-500" />
              <span>Satuan Unit ({units.length})</span>
            </div>
          </div>
          <div className="space-y-1.5 max-h-36 overflow-y-auto">
            {units.map((u) => (
              <div key={u.id} className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/50 flex justify-between">
                <span className="font-semibold">
                  {u.name} ({u.symbol})
                </span>
                <span className="text-[10px] text-slate-400">
                  {u.allowDecimals ? 'Desimal' : 'Bulat'}
                </span>
              </div>
            ))}
          </div>
          <form onSubmit={handleAddUnit} className="flex gap-2">
            <input
              type="text"
              value={newUnitName}
              onChange={(e) => setNewUnitName(e.target.value)}
              placeholder="Nama (Karton)"
              className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
            <input
              type="text"
              value={newUnitSymbol}
              onChange={(e) => setNewUnitSymbol(e.target.value)}
              placeholder="ktn"
              className="w-20 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
            />
            <button type="submit" className="skeuo-btn-primary px-3 py-1.5 rounded-lg cursor-pointer">
              Tambah
            </button>
          </form>
        </div>
      </div>
      )}

      {/* SECTION 10: BACKUP JSON / EXCEL & INSTALL MULTI-PLATFORM */}
      {settingsTab === 'sync' && (
      <div className="glass-card p-6 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-slate-200/60 dark:border-slate-800/60">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-blue-500" />
            <h2 className="font-bold text-sm text-slate-900 dark:text-white">
              9. Cadangan Data &amp; Pasang di Perangkat (Android, Windows, Mac, iOS)
            </h2>
          </div>
          <PWAInstallButton />
        </div>

        <div className="skeuo-well p-3.5 rounded-xl space-y-2.5">
          <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-emerald-600" />
            <span>Format Tanggal/Waktu &amp; Branding Ekspor Excel</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-center">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Format Tanggal Ekspor:</label>
              <select
                value={exportPrefs.dateFormat}
                onChange={(e) =>
                  handleUpdateExportPrefs({ dateFormat: e.target.value as ExportPreferences['dateFormat'] })
                }
                className="w-full px-3 py-1.5 rounded-lg"
              >
                <option value="auto-iso">Otomatis Tanggal ISO (YYYY-MM-DD)</option>
                <option value="id-full">Lengkap Bahasa Indonesia</option>
                <option value="date-time-local">Tanggal &amp; Jam Lokal</option>
                <option value="custom">Label Tanggal Kustom</option>
              </select>
            </div>
            {exportPrefs.dateFormat === 'custom' && (
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Label Tanggal Kustom:</label>
                <input
                  type="text"
                  value={exportPrefs.customDateLabel || ''}
                  onChange={(e) => handleUpdateExportPrefs({ customDateLabel: e.target.value })}
                  placeholder="mis. Periode Nov 2026"
                  className="w-full px-3 py-1.5 rounded-lg"
                />
              </div>
            )}
            <label className="flex items-center gap-2 cursor-pointer pt-4 sm:pt-0">
              <input
                type="checkbox"
                checked={exportPrefs.includeThemeAccent}
                onChange={(e) => handleUpdateExportPrefs({ includeThemeAccent: e.target.checked })}
                className="rounded text-emerald-600"
              />
              <span>Sertakan Nama Toko &amp; Aksen Warna Aktif ke Excel</span>
            </label>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="skeuo-btn-secondary px-4 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Unduh Backup JSON</span>
          </button>
          <button
            type="button"
            onClick={() => ExportEngine.exportToExcel14Sheets()}
            className="skeuo-btn-primary px-4 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Unduh Excel 14+ Sheet</span>
          </button>
          <input
            ref={restoreInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleRestoreFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => restoreInputRef.current?.click()}
            className="skeuo-btn-secondary px-4 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer"
          >
            <UploadCloud className="w-3.5 h-3.5 text-emerald-600" />
            <span>Pulihkan dari JSON</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-1">
          {[
            { title: 'Android (APK/AAB)', badge: 'Siap Build' },
            { title: 'Windows Desktop', badge: 'NSIS / Portable' },
            { title: 'macOS Desktop', badge: 'DMG / Universal' },
            { title: 'iOS (iPhone/iPad)', badge: 'Capacitor + PWA' },
            { title: 'Web PWA Offline', badge: 'Standalone' },
          ].map((item) => (
            <div
              key={item.title}
              className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700"
            >
              <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1">
                <Smartphone className="w-3 h-3 text-emerald-600" />
                <span className="truncate">{item.title}</span>
              </div>
              <div className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 mt-1">
                {item.badge}
              </div>
            </div>
          ))}
        </div>
      </div>
      )}

      {/* BOTTOM SECTION: TENTANG MITASTOCK (ABOUT & CREDIT) */}
      <div className="glass-card p-6 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 text-xs">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl overflow-hidden border border-emerald-500/40 bg-slate-900 shrink-0 shadow-xs">
              <img src={DEFAULT_MITASTOCK_LOGO} alt="MitaStock" className="w-full h-full object-cover" />
            </div>
            <div>
              <div className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <Info className="w-4 h-4 text-emerald-600" />
                <span>Tentang MitaStock · v2.3.0</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Aplikasi kasir POS, stok barang, pembukuan, dan AI Agent otonom siap pakai untuk UMKM &amp; toko modern.
              </p>
            </div>
          </div>

          <div className="sm:text-right space-y-0.5">
            <div className="text-[11px] text-slate-500">Dibuat &amp; dikembangkan oleh:</div>
            <div className="font-bold text-slate-900 dark:text-white">Mulky Malikul Dhaher</div>
            <a
              href="mailto:mulkymalikuldhaher@email.com"
              className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400 hover:underline block"
            >
              mulkymalikuldhaher@email.com
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
