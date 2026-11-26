/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  DatabaseDump,
  OfflineQueueEntityType,
  OfflineQueueItem,
  OfflineQueueSnapshot,
} from '../types';

const IDB_NAME = 'mitastock_offline_queue_db';
const IDB_VERSION = 1;
const STORE_NAME = 'queue_items';
const FALLBACK_STORAGE_KEY = 'mitastock_offline_queue_fallback_v1';
const BATCH_SIZE = 25;
const MAX_SYNCED_HISTORY = 40;
const MAX_AUTO_ATTEMPTS = 6;

export interface BatchFlushResult {
  ok: boolean;
  syncedCount: number;
  failedCount: number;
  duplicateCount: number;
  message: string;
  skippedReason?: 'empty' | 'offline' | 'unstable' | 'busy';
}

function hasNativeIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined' && typeof indexedDB.open === 'function';
}

function sortByCreatedAsc(items: OfflineQueueItem[]): OfflineQueueItem[] {
  return [...items].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
}

class OfflineSyncQueueManager {
  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private itemsCache: OfflineQueueItem[] = [];
  private readyFlag = false;
  private isFlushingFlag = false;
  private activeFlushPromise: Promise<BatchFlushResult> | null = null;
  private lastFlushAt?: string;
  private lastBatchMessage?: string;
  private lastBatchError?: string;
  private listeners = new Set<() => void>();
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private dumpProvider?: () => DatabaseDump;
  private onBatchCompletedCb?: (result: BatchFlushResult) => void;

  constructor() {
    if (typeof window !== 'undefined') {
      void this.init();
    }
  }

  public configure(options: {
    getDump?: () => DatabaseDump;
    onBatchCompleted?: (result: BatchFlushResult) => void;
  }): void {
    if (options.getDump) this.dumpProvider = options.getDump;
    if (options.onBatchCompleted) this.onBatchCompletedCb = options.onBatchCompleted;
  }

  public isDeviceOnline(): boolean {
    if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
      return navigator.onLine;
    }
    return true;
  }

  private openDatabase(): Promise<IDBDatabase | null> {
    if (!hasNativeIndexedDb()) {
      return Promise.resolve(null);
    }
    if (this.dbPromise) return this.dbPromise;

    this.dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(IDB_NAME, IDB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
            store.createIndex('status', 'status', { unique: false });
            store.createIndex('createdAt', 'createdAt', { unique: false });
            store.createIndex('entityType', 'entityType', { unique: false });
          }
        };
        req.onsuccess = () => {
          const db = req.result;
          db.onversionchange = () => {
            db.close();
            this.dbPromise = null;
          };
          resolve(db);
        };
        req.onerror = () => {
          this.dbPromise = null;
          resolve(null);
        };
        req.onblocked = () => {
          resolve(null);
        };
      } catch {
        this.dbPromise = null;
        resolve(null);
      }
    });

    return this.dbPromise;
  }

  private readFallbackStorage(): OfflineQueueItem[] {
    try {
      if (typeof localStorage === 'undefined') return [];
      const raw = localStorage.getItem(FALLBACK_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private writeFallbackStorage(items: OfflineQueueItem[]): void {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Ignore storage quota errors
    }
  }

  public async init(): Promise<void> {
    if (this.readyFlag) return;
    const db = await this.openDatabase();
    if (!db) {
      this.itemsCache = sortByCreatedAsc(this.readFallbackStorage());
      this.readyFlag = true;
      this.notify();
      return;
    }

    const loaded = await new Promise<OfflineQueueItem[]>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.getAll();
        req.onsuccess = () => {
          const rows = Array.isArray(req.result) ? (req.result as OfflineQueueItem[]) : [];
          // Recover any rows stuck in 'syncing' from an unexpected tab close back to 'pending'
          const normalized = rows.map((row) =>
            row.status === 'syncing' ? { ...row, status: 'pending' as const } : row
          );
          resolve(sortByCreatedAsc(normalized));
        };
        req.onerror = () => resolve(sortByCreatedAsc(this.readFallbackStorage()));
      } catch {
        resolve(sortByCreatedAsc(this.readFallbackStorage()));
      }
    });

    this.itemsCache = loaded;
    this.readyFlag = true;
    this.notify();
  }

  private async persistAllToIdb(itemsToPut: OfflineQueueItem[], idsToDelete: string[] = []): Promise<void> {
    const db = await this.openDatabase();
    if (!db) {
      this.writeFallbackStorage(this.itemsCache);
      return;
    }

    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        for (const item of itemsToPut) {
          store.put(item);
        }
        for (const delId of idsToDelete) {
          store.delete(delId);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => {
          this.writeFallbackStorage(this.itemsCache);
          resolve();
        };
      } catch {
        this.writeFallbackStorage(this.itemsCache);
        resolve();
      }
    });
  }

  public getSnapshot(): OfflineQueueSnapshot {
    const pendingCount = this.itemsCache.filter(
      (i) => i.status === 'pending' || i.status === 'syncing'
    ).length;
    const failedCount = this.itemsCache.filter((i) => i.status === 'failed').length;
    const syncedCount = this.itemsCache.filter((i) => i.status === 'synced').length;

    return {
      supportedIndexedDb: hasNativeIndexedDb(),
      ready: this.readyFlag,
      isFlushing: this.isFlushingFlag,
      pendingCount,
      failedCount,
      syncedCount,
      totalCount: this.itemsCache.length,
      lastFlushAt: this.lastFlushAt,
      lastBatchMessage: this.lastBatchMessage,
      lastBatchError: this.lastBatchError,
      items: [...this.itemsCache].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
    };
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    this.listeners.forEach((fn) => {
      try {
        fn();
      } catch {
        // Ignore subscriber error
      }
    });
  }

  /**
   * Menyimpan perubahan kasir/stok/produk ke antrean IndexedDB secara lokal
   */
  public async enqueue(input: {
    entityType: OfflineQueueEntityType;
    summary: string;
    payload: Record<string, any>;
    idempotencyKey?: string;
  }): Promise<OfflineQueueItem> {
    if (!this.readyFlag) {
      await this.init();
    }

    const now = new Date().toISOString();
    const idempotencyKey =
      input.idempotencyKey ||
      `${input.entityType}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    // Prevent duplicate enqueue with exact same idempotencyKey
    const existingIdx = this.itemsCache.findIndex((i) => i.idempotencyKey === idempotencyKey);
    if (existingIdx !== -1) {
      return this.itemsCache[existingIdx];
    }

    const item: OfflineQueueItem = {
      id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      idempotencyKey,
      entityType: input.entityType,
      summary: input.summary.slice(0, 320),
      payload: input.payload,
      status: 'pending',
      attempts: 0,
      createdAt: now,
      updatedAt: now,
    };

    this.itemsCache = sortByCreatedAsc([...this.itemsCache, item]);
    this.notify();

    await this.persistAllToIdb([item]);
    return item;
  }

  /**
   * Memastikan koneksi ke server benar-benar stabil sebelum mengirim batch
   */
  public async verifyServerStability(stabilizeDelayMs = 0): Promise<boolean> {
    if (!this.isDeviceOnline()) return false;
    if (stabilizeDelayMs > 0) {
      await new Promise((r) => setTimeout(r, stabilizeDelayMs));
      if (!this.isDeviceOnline()) return false;
    }

    try {
      const res = await fetch('/api/health', {
        method: 'GET',
        cache: 'no-store',
        signal: AbortSignal.timeout(4500),
      });
      if (!res.ok) return false;
      const data = await res.json().catch(() => ({}));
      return Boolean(data?.status === 'ok' || res.ok);
    } catch {
      return false;
    }
  }

  /**
   * Menjalankan sinkronisasi batch ke server secara otomatis saat koneksi stabil
   */
  public async flushBatch(options?: {
    stabilizeDelayMs?: number;
    force?: boolean;
    dump?: DatabaseDump;
  }): Promise<BatchFlushResult> {
    if (!this.readyFlag) {
      await this.init();
    }

    if (this.activeFlushPromise) {
      return this.activeFlushPromise;
    }

    const run = async (): Promise<BatchFlushResult> => {
      try {
        const eligible = sortByCreatedAsc(
          this.itemsCache.filter(
            (i) =>
              i.status === 'pending' ||
              (i.status === 'failed' && (options?.force ? true : i.attempts < MAX_AUTO_ATTEMPTS))
          )
        );

        if (eligible.length === 0) {
          return {
            ok: true,
            syncedCount: 0,
            failedCount: 0,
            duplicateCount: 0,
            message: 'Tidak ada antrean offline yang perlu disinkronkan.',
            skippedReason: 'empty',
          };
        }

        if (!this.isDeviceOnline()) {
          return {
            ok: false,
            syncedCount: 0,
            failedCount: eligible.length,
            duplicateCount: 0,
            message: 'Perangkat masih offline — antrean tetap tersimpan aman di IndexedDB.',
            skippedReason: 'offline',
          };
        }

        this.isFlushingFlag = true;
        this.lastBatchError = undefined;
        this.notify();

        const stable = await this.verifyServerStability(options?.stabilizeDelayMs ?? 0);
        if (!stable) {
          this.lastBatchError = 'Koneksi belum stabil untuk mengirim batch ke server.';
          this.scheduleBackoffRetry();
          return {
            ok: false,
            syncedCount: 0,
            failedCount: eligible.length,
            duplicateCount: 0,
            message: 'Koneksi belum stabil — sinkronisasi batch dijadwalkan ulang otomatis.',
            skippedReason: 'unstable',
          };
        }

        let totalSynced = 0;
        let totalFailed = 0;
        let totalDuplicates = 0;

        for (let offset = 0; offset < eligible.length; offset += BATCH_SIZE) {
          const chunk = eligible.slice(offset, offset + BATCH_SIZE);
          const isLastChunk = offset + BATCH_SIZE >= eligible.length;
          const chunkIds = new Set(chunk.map((c) => c.id));
          const nowIso = new Date().toISOString();

          // Mark chunk as syncing
          this.itemsCache = this.itemsCache.map((item) =>
            chunkIds.has(item.id)
              ? { ...item, status: 'syncing', updatedAt: nowIso }
              : item
          );
          this.notify();

          try {
            const dumpPayload = isLastChunk
              ? options?.dump || (this.dumpProvider ? this.dumpProvider() : undefined)
              : undefined;

            const res = await fetch('/api/sync/batch', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                batchId: `batch-${Date.now()}-${Math.floor(offset / BATCH_SIZE)}`,
                clientTimestamp: nowIso,
                items: chunk,
                ...(dumpPayload ? { dump: dumpPayload } : {}),
              }),
              signal: AbortSignal.timeout(12000),
            });

            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data?.success) {
              throw new Error(data?.error || `Server merespons HTTP ${res.status}`);
            }

            const syncedIso = data.serverSyncedAt || new Date().toISOString();
            const changedItems: OfflineQueueItem[] = [];
            this.itemsCache = this.itemsCache.map((item) => {
              if (!chunkIds.has(item.id)) return item;
              const updated: OfflineQueueItem = {
                ...item,
                status: 'synced',
                attempts: item.attempts + 1,
                lastError: undefined,
                updatedAt: syncedIso,
                syncedAt: syncedIso,
              };
              changedItems.push(updated);
              return updated;
            });

            await this.persistAllToIdb(changedItems);
            totalSynced += Number(data.processedCount ?? chunk.length);
            totalDuplicates += Number(data.duplicateCount ?? 0);
          } catch (err: any) {
            const errMsg = err?.message || 'Gagal mengirim batch ke server.';
            const failedItems: OfflineQueueItem[] = [];
            this.itemsCache = this.itemsCache.map((item) => {
              if (!chunkIds.has(item.id)) return item;
              const updated: OfflineQueueItem = {
                ...item,
                status: 'failed',
                attempts: item.attempts + 1,
                lastError: errMsg,
                updatedAt: new Date().toISOString(),
              };
              failedItems.push(updated);
              return updated;
            });
            await this.persistAllToIdb(failedItems);
            totalFailed += chunk.length;
            this.lastBatchError = errMsg;
          }
        }

        await this.trimOldSyncedItems();

        const completedAt = new Date().toISOString();
        this.lastFlushAt = completedAt;

        const ok = totalFailed === 0;
        const msg = ok
          ? `Sinkronisasi batch berhasil: ${totalSynced} perubahan kasir & stok diproses server${totalDuplicates > 0 ? ` (${totalDuplicates} sudah tersinkron sebelumnya)` : ''}.`
          : `Sinkronisasi batch selesai sebagian (${totalSynced} berhasil, ${totalFailed} gagal akan dicoba ulang).`;

        this.lastBatchMessage = msg;
        if (!ok) {
          this.scheduleBackoffRetry();
        } else if (this.retryTimer) {
          clearTimeout(this.retryTimer);
          this.retryTimer = null;
        }

        const result: BatchFlushResult = {
          ok,
          syncedCount: totalSynced,
          failedCount: totalFailed,
          duplicateCount: totalDuplicates,
          message: msg,
        };

        if (this.onBatchCompletedCb && (totalSynced > 0 || totalFailed > 0)) {
          try {
            this.onBatchCompletedCb(result);
          } catch {
            // ignore callback errors
          }
        }

        return result;
      } catch (err: any) {
        return {
          ok: false,
          syncedCount: 0,
          failedCount: 0,
          duplicateCount: 0,
          message: err?.message || 'Terjadi kendala saat menyinkronkan antrean batch.',
        };
      }
    };

    const p = run().finally(() => {
      this.isFlushingFlag = false;
      if (this.activeFlushPromise === p) {
        this.activeFlushPromise = null;
      }
      this.notify();
    });
    this.activeFlushPromise = p;
    return p;
  }

  private scheduleBackoffRetry(): void {
    if (typeof window === 'undefined' || this.retryTimer) return;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.isDeviceOnline()) {
        void this.flushBatch({ stabilizeDelayMs: 600 });
      }
    }, 15000);
  }

  private async trimOldSyncedItems(): Promise<void> {
    const synced = this.itemsCache
      .filter((i) => i.status === 'synced')
      .sort(
        (a, b) =>
          new Date(b.syncedAt || b.updatedAt).getTime() -
          new Date(a.syncedAt || a.updatedAt).getTime()
      );
    if (synced.length <= MAX_SYNCED_HISTORY) return;
    const toRemove = new Set(synced.slice(MAX_SYNCED_HISTORY).map((i) => i.id));
    this.itemsCache = this.itemsCache.filter((i) => !toRemove.has(i.id));
    await this.persistAllToIdb([], Array.from(toRemove));
  }

  public async retryFailedNow(): Promise<BatchFlushResult> {
    if (!this.readyFlag) await this.init();
    const resetItems: OfflineQueueItem[] = [];
    this.itemsCache = this.itemsCache.map((item) => {
      if (item.status !== 'failed') return item;
      const updated: OfflineQueueItem = {
        ...item,
        status: 'pending',
        attempts: 0,
        lastError: undefined,
        updatedAt: new Date().toISOString(),
      };
      resetItems.push(updated);
      return updated;
    });
    if (resetItems.length > 0) {
      await this.persistAllToIdb(resetItems);
      this.notify();
    }
    return this.flushBatch({ force: true, stabilizeDelayMs: 0 });
  }

  public async clearSyncedHistory(): Promise<number> {
    if (!this.readyFlag) await this.init();
    const toDelete = this.itemsCache.filter((i) => i.status === 'synced').map((i) => i.id);
    if (toDelete.length === 0) return 0;
    const delSet = new Set(toDelete);
    this.itemsCache = this.itemsCache.filter((i) => !delSet.has(i.id));
    await this.persistAllToIdb([], toDelete);
    this.notify();
    return toDelete.length;
  }

  public async clearAllForReset(): Promise<void> {
    const allIds = this.itemsCache.map((i) => i.id);
    this.itemsCache = [];
    this.lastBatchError = undefined;
    this.lastBatchMessage = undefined;
    await this.persistAllToIdb([], allIds);
    this.notify();
  }
}

export const offlineSyncQueue = new OfflineSyncQueueManager();
