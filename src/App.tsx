/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { BottomDock, ActiveTab } from './components/BottomDock';
import { Topbar } from './components/Topbar';
import { DashboardView } from './views/DashboardView';
import { ProductsView } from './views/ProductsView';
import { StockLedgerView } from './views/StockLedgerView';
import { PosCashierView } from './views/PosCashierView';
import { PurchasingView } from './views/PurchasingView';
import { AnalyticsView } from './views/AnalyticsView';
import { ReportsView } from './views/ReportsView';
import { AgentView } from './views/AgentView';
import { SettingsView } from './views/SettingsView';
import { NotificationDrawer } from './components/NotificationDrawer';
import { GlassCustomizerModal } from './components/GlassCustomizerModal';
import { BarcodeScannerModal } from './components/BarcodeScannerModal';
import { WorkspaceConfirmModal } from './components/WorkspaceConfirmModal';
import { storage } from './core/storage';
import { useTheme } from './core/useTheme';
import { updateBrowserFavicon } from './core/imageProcessor';
import { agentHarness } from './core/agentHarness';
import { localTransformersLlm } from './core/localTransformersLlm';
import { habitEngine } from './core/habitEngine';
import { ExportEngine } from './core/export';
import { feedbackAudio } from './core/feedbackAudio';
import { backgroundNotifier } from './core/backgroundNotifier';
import { getGoogleAccessToken } from './core/googleAuth';
import {
  getGoogleSyncPreview,
  GoogleSyncPreview,
  syncExistingBrowserFolderIfActive,
  syncToGoogleDriveAndSheets,
  syncToServerLocalFolder,
} from './core/googleWorkspaceSync';
import { offlineSyncQueue } from './core/offlineSyncQueue';
import { EcosystemContextCheckpoint, OfflineQueueSnapshot, StoreNotification } from './types';
import { CloudUpload, Database, RefreshCw, WifiOff } from 'lucide-react';

const TAB_LABELS: Record<ActiveTab, string> = {
  dashboard: 'Beranda Toko',
  products: 'Daftar Barang',
  stock: 'Catatan Stok',
  pos: 'Kasir Penjualan',
  purchasing: 'Belanja & Pemasok',
  analytics: 'Grafik & Analitik',
  reports: 'Laporan Keuangan',
  agent: 'AI Agent Toko',
  settings: 'Pengaturan',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    if (typeof window !== 'undefined') {
      const tabParam = new URLSearchParams(window.location.search).get('tab');
      if (tabParam && tabParam in TAB_LABELS) {
        return tabParam as ActiveTab;
      }
    }
    return 'dashboard';
  });
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [isNotificationOpen, setIsNotificationOpen] = useState(false);
  const [isGlassCustomizerOpen, setIsGlassCustomizerOpen] = useState(false);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [isSyncingWeather, setIsSyncingWeather] = useState(false);
  const [selectedProductIdFromDash, setSelectedProductIdFromDash] = useState<string | null>(null);
  const [pendingAgentPrompt, setPendingAgentPrompt] = useState<string | null>(null);

  // Cloud / Local Workspace Sync State
  const [pendingCloudConfirmBanner, setPendingCloudConfirmBanner] = useState(false);
  const [cloudConfirmPreview, setCloudConfirmPreview] = useState<GoogleSyncPreview | null>(null);
  const [isCloudSyncing, setIsCloudSyncing] = useState(false);
  const syncDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Online / Offline status & IndexedDB Offline Queue
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [queueSnapshot, setQueueSnapshot] = useState<OfflineQueueSnapshot>(() =>
    offlineSyncQueue.getSnapshot()
  );

  // Habit, Greeting & Weather context
  const [ecoContext, setEcoContext] = useState<EcosystemContextCheckpoint>(() =>
    habitEngine.getCompactedEcosystemContext(true)
  );

  // Notifications
  const [notifications, setNotifications] = useState<StoreNotification[]>(() =>
    storage.getNotifications()
  );
  const unreadCount = notifications.filter((n) => !n.read).length;

  // Central Theme & Real-Time Color Emitter Subscription
  const { resolvedTheme, isDark, toggleTheme } = useTheme();

  // Settings & Live Products
  const settings = storage.getSettings();
  const products = storage.getProducts();
  const lowStockCount = products.filter(
    (p) => p.status === 'active' && p.currentStock <= p.minStockThreshold
  ).length;

  // Sync title and favicon on mount and setting change
  useEffect(() => {
    document.title = `${settings.appName || 'MitaStock'} - ${settings.storeName || 'UD. MITA KEUNA'}`;
    if (settings.appIconUrl) {
      updateBrowserFavicon(settings.appIconUrl);
    }
  }, [settings.appName, settings.storeName, settings.appIconUrl, refreshTrigger]);

  // One-time gesture intro feedback sound (< 1s) & live background notification evaluator
  useEffect(() => {
    let playedIntro = false;
    const handleFirstGesture = () => {
      if (playedIntro) return;
      playedIntro = true;
      feedbackAudio.playIntro();
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
    };

    window.addEventListener('pointerdown', handleFirstGesture, { passive: true });
    window.addEventListener('keydown', handleFirstGesture, { passive: true });

    const bgTimer = setInterval(() => {
      backgroundNotifier.evaluateAndDispatch(document.visibilityState === 'hidden');
    }, 30000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        backgroundNotifier.evaluateAndDispatch(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      clearInterval(bgTimer);
    };
  }, []);

  // Start autonomous Cron Scheduler, fetch city weather, subscribe to habit context & local workspace sync
  useEffect(() => {
    agentHarness.startScheduler(() => {
      handleRefreshData();
    });

    const unsubHabit = habitEngine.subscribe(() => {
      setEcoContext(habitEngine.getCompactedEcosystemContext(false));
    });

    // Fetch live Open-Meteo weather (prefer device GPS when enabled)
    if (settings.gpsWeatherEnabled !== false) {
      habitEngine.syncWithDeviceGps(false).then(() => {
        setEcoContext(habitEngine.getCompactedEcosystemContext(true));
        setNotifications(storage.getNotifications());
      });
    } else {
      const targetCity = settings.city || settings.qrisConfig?.city || 'Jakarta';
      habitEngine.refreshWeather(targetCity).then(() => {
        setEcoContext(habitEngine.getCompactedEcosystemContext(true));
        setNotifications(storage.getNotifications());
      });
    }

    // Ensure server local folder workspace exists cleanly on startup & log sync result
    const dump = storage.exportFullDump();
    syncToServerLocalFolder(dump).then((res) => {
      if (res.success) {
        storage.updateWorkspaceSync({
          lastLocalSyncAt: new Date().toISOString(),
          lastSyncStatus: 'synced',
        });
        storage.addSyncLog({
          target: 'server-local',
          status: 'success',
          summary: 'Sinkronisasi awal folder workspace server berhasil.',
          details: res.message,
        });
      } else {
        storage.addSyncLog({
          target: 'server-local',
          status: 'error',
          summary: 'Sinkronisasi awal folder workspace server gagal.',
          details: res.message,
        });
      }
    });

    // Configure IndexedDB Offline Sync Queue & auto-flush pending batches when online & stable
    offlineSyncQueue.configure({
      getDump: () => storage.exportFullDump(),
      onBatchCompleted: (result) => {
        if (result.syncedCount > 0 || result.failedCount > 0) {
          storage.addSyncLog({
            target: 'offline-batch-queue',
            status: result.ok ? 'success' : 'error',
            summary: result.message,
            details: `Diproses: ${result.syncedCount} · Duplikat aman: ${result.duplicateCount} · Gagal: ${result.failedCount}`,
          });
          if (result.ok && result.syncedCount > 0) {
            storage.updateWorkspaceSync({
              lastLocalSyncAt: new Date().toISOString(),
              lastSyncStatus: 'synced',
            });
            feedbackAudio.playExportDone();
          }
          setRefreshTrigger((prev) => prev + 1);
          setNotifications(storage.getNotifications());
        }
      },
    });

    const unsubQueue = offlineSyncQueue.subscribe(() => {
      setQueueSnapshot(offlineSyncQueue.getSnapshot());
    });

    void offlineSyncQueue.init().then(() => {
      const snap = offlineSyncQueue.getSnapshot();
      setQueueSnapshot(snap);
      if (offlineSyncQueue.isDeviceOnline() && snap.pendingCount + snap.failedCount > 0) {
        void offlineSyncQueue.flushBatch({ stabilizeDelayMs: 1200 });
      }
    });

    // Auto-download smallest adequate local AI model (SmolLM2-135M) on first open & on PWA install
    const bootstrapTimer = setTimeout(() => {
      void localTransformersLlm.ensureAutoBootstrapDownload('first-open');
    }, 1500);

    const handleAppInstalled = () => {
      void localTransformersLlm.ensureAutoBootstrapDownload('app-installed');
    };
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      clearTimeout(bootstrapTimer);
      window.removeEventListener('appinstalled', handleAppInstalled);
      unsubQueue();
      unsubHabit();
      agentHarness.stopScheduler();
      if (syncDebounceRef.current) {
        clearTimeout(syncDebounceRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Online/Offline listener + Auto Batch Flush on Stable Reconnect
  useEffect(() => {
    const handleOnline = async () => {
      setIsOnline(true);
      void localTransformersLlm.ensureAutoBootstrapDownload('online-retry');
      const current = storage.getSettings();
      habitEngine.refreshWeather(current.city || current.qrisConfig?.city || 'Jakarta');

      // Verify connection stability then flush IndexedDB offline queue in batches
      await offlineSyncQueue.flushBatch({ stabilizeDelayMs: 1200 });

      if (current.workspaceSync?.autoSyncOnOnline !== false) {
        const dump = storage.exportFullDump();
        const localRes = await syncToServerLocalFolder(dump);
        const browserSynced = await syncExistingBrowserFolderIfActive(dump);
        if (localRes.success) {
          storage.updateWorkspaceSync({
            lastLocalSyncAt: new Date().toISOString(),
            lastSyncStatus: 'synced',
          });
          storage.addSyncLog({
            target: 'server-local',
            status: 'success',
            summary: 'Auto-sync saat kembali online ke folder server berhasil.',
            details: localRes.message,
          });
        } else {
          storage.addSyncLog({
            target: 'server-local',
            status: 'error',
            summary: 'Auto-sync saat kembali online ke folder server gagal.',
            details: localRes.message,
          });
        }
        if (browserSynced) {
          storage.addSyncLog({
            target: 'browser-folder',
            status: 'success',
            summary: 'Auto-sync saat online ke folder komputer berhasil.',
          });
        }
        // Prompt confirmation before writing to Google Drive/Sheets
        if (getGoogleAccessToken()) {
          setPendingCloudConfirmBanner(true);
        }
      }
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const queuePollTimer = setInterval(() => {
      if (!offlineSyncQueue.isDeviceOnline()) return;
      const snap = offlineSyncQueue.getSnapshot();
      if (!snap.isFlushing && (snap.pendingCount > 0 || snap.failedCount > 0)) {
        void offlineSyncQueue.flushBatch({ stabilizeDelayMs: 800 });
      }
    }, 30000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      clearInterval(queuePollTimer);
    };
  }, []);

  const handleSelectTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    const updatedCtx = habitEngine.recordInteraction(
      tab,
      `Buka menu ${TAB_LABELS[tab] || tab}`,
      TAB_LABELS[tab] || tab
    );
    setEcoContext(updatedCtx);
    setNotifications(storage.getNotifications());
  };

  const handleRefreshData = () => {
    setRefreshTrigger((prev) => prev + 1);
    setEcoContext(habitEngine.getCompactedEcosystemContext(true));
    setNotifications(storage.getNotifications());
    backgroundNotifier.evaluateAndDispatch(false);

    const current = storage.getSettings();
    if (current.workspaceSync?.autoSyncOnMutation !== false) {
      if (syncDebounceRef.current) clearTimeout(syncDebounceRef.current);
      syncDebounceRef.current = setTimeout(async () => {
        const dump = storage.exportFullDump();
        const res = await syncToServerLocalFolder(dump);
        const browserSynced = await syncExistingBrowserFolderIfActive(dump);
        if (res.success) {
          storage.updateWorkspaceSync({
            lastLocalSyncAt: new Date().toISOString(),
            lastSyncStatus: 'synced',
          });
          storage.addSyncLog({
            target: 'server-local',
            status: 'success',
            summary: 'Auto-sync data terbaru ke folder server berhasil.',
            details: res.message,
          });
        } else {
          storage.addSyncLog({
            target: 'server-local',
            status: 'error',
            summary: 'Auto-sync data terbaru ke folder server gagal.',
            details: res.message,
          });
        }
        if (browserSynced) {
          storage.addSyncLog({
            target: 'browser-folder',
            status: 'success',
            summary: 'Auto-sync data terbaru ke folder komputer berhasil.',
          });
        }
        if (getGoogleAccessToken()) {
          setPendingCloudConfirmBanner(true);
        }
      }, 1500);
    }
  };

  const handleRequestCloudSyncConfirm = () => {
    const dump = storage.exportFullDump();
    setCloudConfirmPreview(getGoogleSyncPreview(dump));
  };

  const handleConfirmCloudSync = async () => {
    setIsCloudSyncing(true);
    try {
      const dump = storage.exportFullDump();
      const result = await syncToGoogleDriveAndSheets(dump);
      if (result.success) {
        storage.updateWorkspaceSync({
          lastCloudSyncAt: result.syncedAt,
          googleFolderId: result.folderId,
          googleFolderUrl: result.folderUrl,
          googleSpreadsheetId: result.spreadsheetId,
          googleSpreadsheetUrl: result.spreadsheetUrl,
          lastSyncStatus: 'synced',
        });
        storage.addSyncLog({
          target: 'google-drive',
          status: 'success',
          summary: `${result.filesSynced} file Drive & ${result.sheetsUpdated} tab Google Sheets tersinkron.`,
          details: result.message,
          url: result.spreadsheetUrl || result.folderUrl,
        });
        storage.addNotification({
          title: 'Data Tersimpan ke Google Drive & Sheets',
          message: result.message,
          type: 'SYNC_DETECTED',
          severity: 'success',
          actionTab: 'settings',
        });
        feedbackAudio.playExportDone();
        setPendingCloudConfirmBanner(false);
        setCloudConfirmPreview(null);
      } else {
        storage.addSyncLog({
          target: 'google-drive',
          status: 'error',
          summary: 'Sinkronisasi Google Drive & Sheets gagal.',
          details: result.message,
        });
        storage.addNotification({
          title: 'Sinkronisasi Google Drive Perlu Dicek',
          message: result.message,
          type: 'SYNC_DETECTED',
          severity: 'warning',
          actionTab: 'settings',
        });
      }
      setRefreshTrigger((prev) => prev + 1);
      setNotifications(storage.getNotifications());
    } finally {
      setIsCloudSyncing(false);
    }
  };

  const handleNavigateWithProduct = (productId: string) => {
    setSelectedProductIdFromDash(productId);
    handleSelectTab('products');
  };

  const handleGlobalBarcodeScanned = (code: string) => {
    const match = products.find(
      (p) => p.sku.toLowerCase() === code.toLowerCase() || p.barcode?.toLowerCase() === code.toLowerCase()
    );
    if (match) {
      handleNavigateWithProduct(match.id);
    } else {
      storage.addNotification({
        title: 'Barcode Belum Ada di Daftar Barang',
        message: `Kode "${code}" belum terdaftar di toko nih. Yuk tambahkan atau tanya AI Agent.`,
        type: 'LOW_STOCK',
        severity: 'warning',
        actionTab: 'products',
        metricLabel: code,
        agentSuggestion: 'AI Agent bisa bantu cek produk yang mirip atau buatkan data barang baru.',
        agentPrompt: `Saya baru memindai barcode "${code}" yang belum ada di katalog toko. Bantu periksa apakah ada barang yang mirip dan pandu cara menambahkannya ya.`,
      });
      handleRefreshData();
    }
  };

  return (
    <div className="min-h-screen app-glass-canvas text-slate-900 dark:text-slate-100 flex flex-col transition-colors duration-200">
      {/* Main Content Area (Full-width with Bottom Dock clearance) */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Sticky Scroll-Aware Real-World Store Topbar */}
        <Topbar
          title={TAB_LABELS[activeTab] || 'MitaStock'}
          settings={settings}
          onOpenNotifications={() => setIsNotificationOpen(true)}
          onSyncGpsWeather={async () => {
            setIsSyncingWeather(true);
            try {
              await habitEngine.syncWithDeviceGps(true);
              setEcoContext(habitEngine.getCompactedEcosystemContext(true));
              setNotifications(storage.getNotifications());
              setRefreshTrigger((prev) => prev + 1);
            } finally {
              setIsSyncingWeather(false);
            }
          }}
          isSyncingWeather={isSyncingWeather}
          unreadNotificationsCount={unreadCount}
          isOnline={isOnline}
          pendingQueueCount={queueSnapshot.pendingCount + queueSnapshot.failedCount}
          isBatchSyncing={queueSnapshot.isFlushing}
          weather={ecoContext.weather}
          greeting={ecoContext.greeting}
        />

        {/* Single Calm Contextual Status Strip (Offline -> Batch Queue -> Cloud Confirm) */}
        {!isOnline ? (
          <div className="mx-3.5 sm:mx-5 lg:mx-8 mt-3 px-4 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800/70 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-100">
            <div className="flex items-center gap-2">
              <WifiOff className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                Mode Offline — kasir &amp; stok tetap berjalan normal dan disimpan di antrean lokal.
              </span>
            </div>
            {queueSnapshot.pendingCount + queueSnapshot.failedCount > 0 && (
              <span className="font-mono font-semibold text-[11px] inline-flex items-center gap-1 shrink-0 tabular-nums">
                <Database className="w-3 h-3" />
                <span>{queueSnapshot.pendingCount + queueSnapshot.failedCount} menunggu sync</span>
              </span>
            )}
          </div>
        ) : queueSnapshot.isFlushing ||
          queueSnapshot.pendingCount > 0 ||
          queueSnapshot.failedCount > 0 ? (
          <div className="mx-3.5 sm:mx-5 lg:mx-8 mt-3 px-4 py-2 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800/70 flex flex-wrap items-center justify-between gap-2 text-xs text-sky-900 dark:text-sky-100">
            <div className="flex items-center gap-2">
              <RefreshCw
                className={`w-4 h-4 text-sky-600 shrink-0 ${
                  queueSnapshot.isFlushing ? 'animate-spin' : ''
                }`}
              />
              <span>
                {queueSnapshot.isFlushing
                  ? `Menyinkronkan ${queueSnapshot.pendingCount + queueSnapshot.failedCount} perubahan offline ke server...`
                  : `${queueSnapshot.pendingCount + queueSnapshot.failedCount} perubahan offline siap dikirim ke server.`}
              </span>
            </div>
            {!queueSnapshot.isFlushing && (
              <button
                type="button"
                onClick={() => void offlineSyncQueue.retryFailedNow()}
                className="skeuo-btn-primary px-3 py-1 rounded-lg text-[11px] cursor-pointer"
              >
                Sync Sekarang
              </button>
            )}
          </div>
        ) : pendingCloudConfirmBanner && getGoogleAccessToken() ? (
          <div className="mx-3.5 sm:mx-5 lg:mx-8 mt-3 px-4 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/70 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-100">
              <CloudUpload className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Simpan perubahan terbaru ke Google Drive &amp; Sheets?</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleRequestCloudSyncConfirm}
                className="skeuo-btn-primary px-3 py-1 rounded-lg cursor-pointer"
              >
                Tinjau &amp; Simpan
              </button>
              <button
                type="button"
                onClick={() => setPendingCloudConfirmBanner(false)}
                className="skeuo-btn-secondary px-2.5 py-1 rounded-lg cursor-pointer"
              >
                Nanti
              </button>
            </div>
          </div>
        ) : null}

        {/* Viewport Content with bottom dock clearance */}
        <main className="flex-1 p-3.5 sm:p-5 lg:p-7 pb-28 max-w-7xl w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardView
              onNavigate={(tab) => handleSelectTab(tab as ActiveTab)}
              onSelectProduct={handleNavigateWithProduct}
              onRefresh={handleRefreshData}
              refreshTrigger={refreshTrigger}
            />
          )}

          {activeTab === 'products' && (
            <ProductsView
              onRefresh={handleRefreshData}
              selectedProductIdFromDash={selectedProductIdFromDash}
              onClearSelectedProductId={() => setSelectedProductIdFromDash(null)}
            />
          )}

          {activeTab === 'stock' && <StockLedgerView onRefresh={handleRefreshData} />}

          {activeTab === 'pos' && <PosCashierView onSaleCompleted={handleRefreshData} />}

          {activeTab === 'purchasing' && <PurchasingView onRefresh={handleRefreshData} />}

          {activeTab === 'analytics' && (
            <AnalyticsView
              onNavigate={(tab) => handleSelectTab(tab as ActiveTab)}
              onRefresh={handleRefreshData}
              refreshTrigger={refreshTrigger}
            />
          )}

          {activeTab === 'reports' && <ReportsView />}

          {activeTab === 'agent' && (
            <AgentView
              onNavigateTab={(tab) => handleSelectTab(tab as ActiveTab)}
              onRefresh={handleRefreshData}
              onRequestWorkspaceSync={handleRequestCloudSyncConfirm}
              pendingPrompt={pendingAgentPrompt}
              onConsumePendingPrompt={() => setPendingAgentPrompt(null)}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              onRefresh={handleRefreshData}
              onOpenGlassCustomizer={() => setIsGlassCustomizerOpen(true)}
            />
          )}
        </main>
      </div>

      {/* Floating Customizable Bottom Dock Navigation */}
      <BottomDock
        activeTab={activeTab}
        setActiveTab={handleSelectTab}
        lowStockCount={lowStockCount}
        toggleTheme={toggleTheme}
        currentTheme={resolvedTheme}
        onOpenScanner={() => setIsScannerOpen(true)}
        onExportExcel={() => ExportEngine.exportToExcel14Sheets()}
        onAskAgentPrompt={(prompt) => {
          setPendingAgentPrompt(prompt);
          handleSelectTab('agent');
        }}
        onRefreshSettings={handleRefreshData}
      />

      {/* Slide-over Smart Agent Notification Drawer */}
      <NotificationDrawer
        isOpen={isNotificationOpen}
        onClose={() => setIsNotificationOpen(false)}
        onNavigateTab={(tab) => {
          const normalized = tab === 'purchases' ? 'purchasing' : tab;
          handleSelectTab(normalized as ActiveTab);
          setIsNotificationOpen(false);
        }}
        onAskAgent={(prompt) => {
          setPendingAgentPrompt(prompt);
          handleSelectTab('agent');
          setIsNotificationOpen(false);
        }}
        onRefresh={handleRefreshData}
      />

      {/* Surface & Theme Customizer Modal */}
      <GlassCustomizerModal
        isOpen={isGlassCustomizerOpen}
        onClose={() => setIsGlassCustomizerOpen(false)}
        isDark={isDark}
        onSaved={handleRefreshData}
      />

      {/* Global Barcode & QR Scanner Modal */}
      <BarcodeScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        mode="PRODUCT_LOOKUP"
        onScanSuccess={handleGlobalBarcodeScanned}
      />

      {/* Explicit Confirmation Modal for Google Drive & Sheets Sync */}
      <WorkspaceConfirmModal
        isOpen={Boolean(cloudConfirmPreview)}
        preview={cloudConfirmPreview}
        isSyncing={isCloudSyncing}
        onConfirm={handleConfirmCloudSync}
        onCancel={() => setCloudConfirmPreview(null)}
      />
    </div>
  );
}
