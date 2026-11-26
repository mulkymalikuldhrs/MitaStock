/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { LocalWebGpuModelId } from '../types';

export interface LocalWebGpuModelMeta {
  id: LocalWebGpuModelId;
  name: string;
  shortName: string;
  sizeLabel: string;
  estimatedBytes: number;
  dtype: 'q4';
  description: string;
  recommendedFor: string;
  isSmallestDefault?: boolean;
}

export const DEFAULT_SMALLEST_LOCAL_MODEL_ID: LocalWebGpuModelId =
  'HuggingFaceTB/SmolLM2-135M-Instruct';

export const LOCAL_WEBGPU_MODELS: LocalWebGpuModelMeta[] = [
  {
    id: 'HuggingFaceTB/SmolLM2-135M-Instruct',
    name: 'SmolLM2 135M Instruct (WebGPU/ONNX)',
    shortName: 'SmolLM2-135M',
    sizeLabel: '~135 MB',
    estimatedBytes: 135 * 1024 * 1024,
    dtype: 'q4',
    description:
      'Model terkecil namun tercukup untuk HP/browser (q4). Diunduh otomatis saat aplikasi pertama dibuka & dipasang agar langsung siap offline.',
    recommendedFor: 'Default Auto-Unduh · Terkecil & Tercepat',
    isSmallestDefault: true,
  },
  {
    id: 'HuggingFaceTB/SmolLM2-360M-Instruct',
    name: 'SmolLM2 360M Instruct (WebGPU/ONNX)',
    shortName: 'SmolLM2-360M',
    sizeLabel: '~260 MB',
    estimatedBytes: 260 * 1024 * 1024,
    dtype: 'q4',
    description:
      'Kapasitas penalaran lebih stabil untuk tanya-jawab katalog, strategi stok, dan ringkasan toko offline.',
    recommendedFor: 'Laptop / HP kelas menengah',
  },
  {
    id: 'onnx-community/Qwen2.5-0.5B-Instruct',
    name: 'Qwen2.5 0.5B Instruct (WebGPU/ONNX)',
    shortName: 'Qwen2.5-0.5B',
    sizeLabel: '~390 MB',
    estimatedBytes: 390 * 1024 * 1024,
    dtype: 'q4',
    description:
      'Model multibahasa terbaik di kelas sub-1B untuk bahasa Indonesia, angka kasir, dan analisis toko offline.',
    recommendedFor: 'Kualitas bahasa Indonesia terbaik (WebGPU disarankan)',
  },
];

export type LocalModelDownloadStatus = 'not_downloaded' | 'downloading' | 'ready' | 'error';

export interface DownloadedLocalModelRecord {
  modelId: string;
  device: 'webgpu' | 'wasm';
  dtype: string;
  downloadedAt: string;
  totalBytes: number;
}

export interface LocalTransformersState {
  selectedModelId: string;
  downloadStatus: LocalModelDownloadStatus;
  progressPct: number;
  loadedBytes: number;
  totalBytes: number;
  currentFile: string;
  statusMessage: string;
  errorMessage?: string;
  webgpuSupported: boolean | null;
  activeDevice: 'webgpu' | 'wasm';
  downloadedModels: Record<string, DownloadedLocalModelRecord>;
  loadedInMemoryModelId: string | null;
  autoDownloadActive: boolean;
  bootstrapTrigger?: 'first-open' | 'app-installed' | 'online-retry';
}

const STORAGE_KEY_DOWNLOADED_MODELS = 'mitastock_local_webgpu_models_v1';
const STORAGE_KEY_BOOTSTRAP_META = 'mitastock_local_model_bootstrap_v1';

interface BootstrapMeta {
  status: 'idle' | 'completed' | 'pending_online' | 'user_deleted';
  lastTrigger?: string;
  lastAttemptAt?: string;
}

function readBootstrapMeta(): BootstrapMeta {
  try {
    if (typeof localStorage === 'undefined') return { status: 'idle' };
    const raw = localStorage.getItem(STORAGE_KEY_BOOTSTRAP_META);
    if (!raw) return { status: 'idle' };
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : { status: 'idle' };
  } catch {
    return { status: 'idle' };
  }
}

function writeBootstrapMeta(meta: BootstrapMeta): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORAGE_KEY_BOOTSTRAP_META, JSON.stringify(meta));
  } catch {
    // ignore
  }
}

function readPersistedDownloads(): Record<string, DownloadedLocalModelRecord> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(STORAGE_KEY_DOWNLOADED_MODELS);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, DownloadedLocalModelRecord>;
    }
    return {};
  } catch {
    return {};
  }
}

function writePersistedDownloads(records: Record<string, DownloadedLocalModelRecord>): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORAGE_KEY_DOWNLOADED_MODELS, JSON.stringify(records));
  } catch {
    // Ignore storage quota issues safely
  }
}

export function formatMegabytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

class LocalTransformersLlmEngine {
  private listeners = new Set<() => void>();
  private pipelines = new Map<string, any>();
  private activeDownloads = new Map<string, Promise<boolean>>();
  private state: LocalTransformersState;

  constructor() {
    const persisted = readPersistedDownloads();
    const defaultModelId = LOCAL_WEBGPU_MODELS[0].id;
    const isReady = Boolean(persisted[defaultModelId]);
    this.state = {
      selectedModelId: defaultModelId,
      downloadStatus: isReady ? 'ready' : 'not_downloaded',
      progressPct: isReady ? 100 : 0,
      loadedBytes: isReady ? persisted[defaultModelId].totalBytes : 0,
      totalBytes: isReady ? persisted[defaultModelId].totalBytes : 0,
      currentFile: '',
      statusMessage: isReady
        ? 'Model offline siap digunakan dari cache perangkat.'
        : 'Belum diunduh. Unduh sekali saat online agar siap saat perangkat offline.',
      webgpuSupported: null,
      activeDevice: 'wasm',
      downloadedModels: persisted,
      loadedInMemoryModelId: null,
      autoDownloadActive: false,
    };

    if (typeof window !== 'undefined') {
      void this.detectHardwareSupport();
    }
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    this.listeners.forEach((cb) => cb());
  }

  private refreshPersistedIfChanged(): void {
    const persisted = readPersistedDownloads();
    this.state = {
      ...this.state,
      downloadedModels: persisted,
    };
  }

  public getState(): LocalTransformersState {
    this.refreshPersistedIfChanged();
    const sel = this.state.selectedModelId;
    const downloadedRec = this.state.downloadedModels[sel];
    if (this.state.downloadStatus !== 'downloading') {
      if (downloadedRec && this.state.downloadStatus !== 'ready') {
        this.state = {
          ...this.state,
          downloadStatus: 'ready',
          progressPct: 100,
          loadedBytes: downloadedRec.totalBytes || this.state.loadedBytes,
          totalBytes: downloadedRec.totalBytes || this.state.totalBytes,
          statusMessage: `Model ${this.getShortName(sel)} tersimpan di cache offline (${downloadedRec.device.toUpperCase()}).`,
        };
      } else if (!downloadedRec && this.state.downloadStatus === 'ready') {
        this.state = {
          ...this.state,
          downloadStatus: 'not_downloaded',
          progressPct: 0,
          loadedBytes: 0,
          totalBytes: 0,
          statusMessage: 'Model belum diunduh ke cache perangkat.',
        };
      }
    }
    return { ...this.state };
  }

  public getShortName(modelId: string): string {
    const found = LOCAL_WEBGPU_MODELS.find((m) => m.id === modelId);
    if (found) return found.shortName;
    const parts = modelId.split('/');
    return parts[parts.length - 1] || modelId;
  }

  public setSelectedModelId(modelId: string): void {
    if (!modelId || modelId === this.state.selectedModelId) return;
    this.refreshPersistedIfChanged();
    const rec = this.state.downloadedModels[modelId];
    const isDownloading = this.activeDownloads.has(modelId);
    this.state = {
      ...this.state,
      selectedModelId: modelId,
      downloadStatus: isDownloading ? 'downloading' : rec ? 'ready' : 'not_downloaded',
      progressPct: rec ? 100 : 0,
      loadedBytes: rec?.totalBytes || 0,
      totalBytes: rec?.totalBytes || 0,
      currentFile: '',
      errorMessage: undefined,
      statusMessage: rec
        ? `Model ${this.getShortName(modelId)} siap dipakai offline.`
        : 'Model belum diunduh. Klik Unduh Model Offline saat tersambung internet.',
    };
    this.notify();
  }

  public async detectHardwareSupport(): Promise<{ webgpuSupported: boolean; activeDevice: 'webgpu' | 'wasm' }> {
    let supported = false;
    try {
      const nav = typeof navigator !== 'undefined' ? (navigator as any) : null;
      if (nav?.gpu && typeof nav.gpu.requestAdapter === 'function') {
        const adapter = await Promise.race([
          nav.gpu.requestAdapter(),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
        ]);
        supported = Boolean(adapter);
      }
    } catch {
      supported = false;
    }

    const activeDevice: 'webgpu' | 'wasm' = supported ? 'webgpu' : 'wasm';
    this.state = {
      ...this.state,
      webgpuSupported: supported,
      activeDevice,
    };
    this.notify();
    return { webgpuSupported: supported, activeDevice };
  }

  public getDownloadedModels(): Record<string, DownloadedLocalModelRecord> {
    this.refreshPersistedIfChanged();
    return { ...this.state.downloadedModels };
  }

  public hasDownloadedModel(modelId?: string): boolean {
    this.refreshPersistedIfChanged();
    if (modelId) {
      return Boolean(this.state.downloadedModels[modelId]);
    }
    return Object.keys(this.state.downloadedModels).length > 0;
  }

  public getAnyDownloadedModelId(preferredModelId?: string): string | null {
    this.refreshPersistedIfChanged();
    if (preferredModelId && this.state.downloadedModels[preferredModelId]) {
      return preferredModelId;
    }
    const keys = Object.keys(this.state.downloadedModels);
    return keys.length > 0 ? keys[0] : null;
  }

  private async hasBrowserCacheEntriesForModel(modelId: string): Promise<boolean> {
    try {
      if (typeof caches === 'undefined') return true;
      const cache = await caches.open('transformers-cache');
      const keys = await cache.keys();
      return keys.some((req) => req.url.includes(encodeURIComponent(modelId)) || req.url.includes(modelId));
    } catch {
      return true;
    }
  }

  public async ensureAutoBootstrapDownload(
    trigger: 'first-open' | 'app-installed' | 'online-retry' = 'first-open'
  ): Promise<boolean> {
    if (this.hasDownloadedModel(DEFAULT_SMALLEST_LOCAL_MODEL_ID) || this.hasDownloadedModel()) {
      writeBootstrapMeta({
        status: 'completed',
        lastTrigger: trigger,
        lastAttemptAt: new Date().toISOString(),
      });
      return true;
    }

    const meta = readBootstrapMeta();
    if (meta.status === 'user_deleted' && trigger !== 'app-installed') {
      return false;
    }

    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (isOffline) {
      writeBootstrapMeta({
        status: 'pending_online',
        lastTrigger: trigger,
        lastAttemptAt: new Date().toISOString(),
      });
      return false;
    }

    if (this.activeDownloads.has(DEFAULT_SMALLEST_LOCAL_MODEL_ID)) {
      return this.activeDownloads.get(DEFAULT_SMALLEST_LOCAL_MODEL_ID)!;
    }

    this.state = {
      ...this.state,
      autoDownloadActive: true,
      bootstrapTrigger: trigger,
      selectedModelId: DEFAULT_SMALLEST_LOCAL_MODEL_ID,
      statusMessage:
        trigger === 'app-installed'
          ? 'Aplikasi terpasang — mengunduh otomatis model offline terkecil (SmolLM2-135M)...'
          : 'Menyiapkan otomatis model offline terkecil (SmolLM2-135M) untuk akses tanpa internet...',
    };
    this.notify();

    const ok = await this.downloadModel(DEFAULT_SMALLEST_LOCAL_MODEL_ID);
    writeBootstrapMeta({
      status: ok ? 'completed' : 'pending_online',
      lastTrigger: trigger,
      lastAttemptAt: new Date().toISOString(),
    });
    this.state = {
      ...this.state,
      autoDownloadActive: false,
    };
    this.notify();
    return ok;
  }

  public async downloadModel(modelId: string = this.state.selectedModelId): Promise<boolean> {
    if (this.activeDownloads.has(modelId)) {
      return this.activeDownloads.get(modelId)!;
    }

    writeBootstrapMeta({
      status: 'idle',
      lastTrigger: 'manual-or-auto',
      lastAttemptAt: new Date().toISOString(),
    });

    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (isOffline && !this.hasDownloadedModel(modelId)) {
      this.state = {
        ...this.state,
        selectedModelId: modelId,
        downloadStatus: 'error',
        errorMessage:
          'Perangkat sedang offline. Sambungkan internet terlebih dahulu untuk mengunduh bobot model.',
        statusMessage: 'Gagal mengunduh: perangkat offline.',
      };
      this.notify();
      return false;
    }

    const runPromise = (async (): Promise<boolean> => {
      const hw = await this.detectHardwareSupport();
      const fileProgress = new Map<string, { loaded: number; total: number }>();

      this.state = {
        ...this.state,
        selectedModelId: modelId,
        downloadStatus: 'downloading',
        progressPct: 1,
        loadedBytes: 0,
        totalBytes: 0,
        currentFile: 'Menyiapkan runtime Transformers.js...',
        errorMessage: undefined,
        statusMessage: `Mengunduh ${this.getShortName(modelId)} (${hw.activeDevice.toUpperCase()})...`,
      };
      this.notify();

      try {
        const transformers = await import('@huggingface/transformers');
        const { pipeline, env } = transformers;

        env.useBrowserCache = true;
        env.allowRemoteModels = !isOffline;
        env.allowLocalModels = false;

        const meta = LOCAL_WEBGPU_MODELS.find((m) => m.id === modelId);
        const dtype = meta?.dtype || 'q4';

        const loadWithDevice = async (device: 'webgpu' | 'wasm') => {
          return pipeline('text-generation', modelId, {
            device,
            dtype,
            local_files_only: isOffline,
            progress_callback: (info: any) => {
              if (!info || typeof info !== 'object') return;
              const fileName = typeof info.file === 'string' ? info.file.split('/').pop() || info.file : '';
              if (fileName && typeof info.loaded === 'number' && typeof info.total === 'number' && info.total > 0) {
                fileProgress.set(fileName, { loaded: info.loaded, total: info.total });
              } else if (info.status === 'done' && fileName) {
                const existing = fileProgress.get(fileName);
                if (existing) {
                  fileProgress.set(fileName, { loaded: existing.total, total: existing.total });
                }
              }

              let aggLoaded = 0;
              let aggTotal = 0;
              fileProgress.forEach((v) => {
                aggLoaded += v.loaded;
                aggTotal += v.total;
              });

              const computedPct =
                aggTotal > 0
                  ? Math.min(99, Math.max(1, Math.round((aggLoaded / aggTotal) * 100)))
                  : typeof info.progress === 'number'
                  ? Math.min(99, Math.max(1, Math.round(info.progress)))
                  : this.state.progressPct;

              this.state = {
                ...this.state,
                selectedModelId: modelId,
                downloadStatus: 'downloading',
                progressPct: info.status === 'ready' ? 100 : computedPct,
                loadedBytes: aggLoaded,
                totalBytes: aggTotal || meta?.estimatedBytes || 0,
                currentFile: fileName || this.state.currentFile,
                statusMessage:
                  info.status === 'ready'
                    ? `Model ${this.getShortName(modelId)} siap dipakai offline.`
                    : `Mengunduh ${fileName || 'komponen model'} (${computedPct}%)...`,
              };
              this.notify();
            },
          });
        };

        let usedDevice: 'webgpu' | 'wasm' = hw.activeDevice;
        let generator: any;
        try {
          generator = await loadWithDevice(usedDevice);
        } catch (firstErr) {
          if (usedDevice === 'webgpu') {
            usedDevice = 'wasm';
            this.state = {
              ...this.state,
              activeDevice: 'wasm',
              statusMessage: `WebGPU tidak kompatibel untuk model ini, beralih ke WASM...`,
            };
            this.notify();
            generator = await loadWithDevice('wasm');
          } else {
            throw firstErr;
          }
        }

        this.pipelines.set(modelId, generator);

        let finalTotalBytes = this.state.totalBytes || meta?.estimatedBytes || 0;
        if (this.state.loadedBytes > finalTotalBytes) {
          finalTotalBytes = this.state.loadedBytes;
        }

        const nextRecords = {
          ...readPersistedDownloads(),
          [modelId]: {
            modelId,
            device: usedDevice,
            dtype,
            downloadedAt: new Date().toISOString(),
            totalBytes: finalTotalBytes,
          },
        };
        writePersistedDownloads(nextRecords);

        this.state = {
          ...this.state,
          selectedModelId: modelId,
          downloadStatus: 'ready',
          progressPct: 100,
          loadedBytes: finalTotalBytes,
          totalBytes: finalTotalBytes,
          currentFile: '',
          activeDevice: usedDevice,
          downloadedModels: nextRecords,
          loadedInMemoryModelId: modelId,
          errorMessage: undefined,
          statusMessage: `Siap Offline! ${this.getShortName(modelId)} tersimpan di cache (${usedDevice.toUpperCase()}).`,
        };
        this.notify();
        return true;
      } catch (err: any) {
        this.state = {
          ...this.state,
          selectedModelId: modelId,
          downloadStatus: 'error',
          errorMessage: err?.message || 'Gagal mengunduh model Transformers.js.',
          statusMessage: `Unduhan gagal: ${err?.message || 'Kesalahan jaringan atau browser'}`,
        };
        this.notify();
        return false;
      } finally {
        this.activeDownloads.delete(modelId);
      }
    })();

    this.activeDownloads.set(modelId, runPromise);
    return runPromise;
  }

  public async verifyOrLoadCachedModel(modelId: string = this.state.selectedModelId): Promise<boolean> {
    if (this.pipelines.has(modelId)) {
      this.state = {
        ...this.state,
        selectedModelId: modelId,
        downloadStatus: 'ready',
        progressPct: 100,
        loadedInMemoryModelId: modelId,
        statusMessage: `${this.getShortName(modelId)} aktif di memori (${this.state.activeDevice.toUpperCase()}).`,
      };
      this.notify();
      return true;
    }

    const cacheFound = await this.hasBrowserCacheEntriesForModel(modelId);
    if (!cacheFound && typeof navigator !== 'undefined' && navigator.onLine === false) {
      const nextRecords = { ...readPersistedDownloads() };
      delete nextRecords[modelId];
      writePersistedDownloads(nextRecords);
      this.state = {
        ...this.state,
        selectedModelId: modelId,
        downloadStatus: 'not_downloaded',
        progressPct: 0,
        downloadedModels: nextRecords,
        errorMessage: 'Cache model offline tidak ditemukan di browser (mungkin dibersihkan).',
        statusMessage: 'Cache model tidak ditemukan. Unduh ulang saat online.',
      };
      this.notify();
      return false;
    }

    return this.downloadModel(modelId);
  }

  public async deleteModel(modelId: string = this.state.selectedModelId): Promise<void> {
    const existingPipe = this.pipelines.get(modelId);
    if (existingPipe && typeof existingPipe.dispose === 'function') {
      try {
        await existingPipe.dispose();
      } catch {
        // Ignore pipeline dispose errors
      }
    }
    this.pipelines.delete(modelId);

    const nextRecords = { ...readPersistedDownloads() };
    delete nextRecords[modelId];
    writePersistedDownloads(nextRecords);
    if (Object.keys(nextRecords).length === 0) {
      writeBootstrapMeta({
        status: 'user_deleted',
        lastTrigger: 'manual-delete',
        lastAttemptAt: new Date().toISOString(),
      });
    }

    try {
      if (typeof caches !== 'undefined') {
        const cache = await caches.open('transformers-cache');
        const keys = await cache.keys();
        await Promise.all(
          keys
            .filter((req) => req.url.includes(encodeURIComponent(modelId)) || req.url.includes(modelId))
            .map((req) => cache.delete(req))
        );
      }
    } catch {
      // Ignore browser cache deletion errors
    }

    this.state = {
      ...this.state,
      downloadStatus: this.state.selectedModelId === modelId ? 'not_downloaded' : this.state.downloadStatus,
      progressPct: this.state.selectedModelId === modelId ? 0 : this.state.progressPct,
      loadedBytes: this.state.selectedModelId === modelId ? 0 : this.state.loadedBytes,
      totalBytes: this.state.selectedModelId === modelId ? 0 : this.state.totalBytes,
      currentFile: '',
      errorMessage: undefined,
      downloadedModels: nextRecords,
      loadedInMemoryModelId:
        this.state.loadedInMemoryModelId === modelId ? null : this.state.loadedInMemoryModelId,
      statusMessage: `Cache model ${this.getShortName(modelId)} dihapus dari perangkat.`,
    };
    this.notify();
  }

  public async generateStoreAwareReply(
    userPrompt: string,
    history: { role: 'user' | 'assistant' | 'system'; content: string }[],
    storeGroundingSummary: string,
    options?: {
      modelId?: string;
      temperature?: number;
      storeName?: string;
    }
  ): Promise<{ reply: string; modelId: string; device: 'webgpu' | 'wasm' } | null> {
    const modelId = options?.modelId || this.getAnyDownloadedModelId(this.state.selectedModelId);
    if (!modelId || !this.hasDownloadedModel(modelId)) {
      return null;
    }

    try {
      let generator = this.pipelines.get(modelId);
      if (!generator) {
        const ok = await this.verifyOrLoadCachedModel(modelId);
        if (!ok) return null;
        generator = this.pipelines.get(modelId);
      }
      if (!generator) return null;

      const storeName = options?.storeName || 'UD. MITA KEUNA';
      const systemMsg =
        `Kamu adalah asisten toko "${storeName}" yang berjalan 100% lokal di perangkat (offline-ready).\n` +
        `Jawab singkat, ramah, akurat dalam bahasa Indonesia berdasarkan data toko berikut (JANGAN mengarang angka):\n` +
        `${storeGroundingSummary.slice(0, 1200)}`;

      const chatMessages = [
        { role: 'system', content: systemMsg },
        ...history
          .slice(-4)
          .filter((m) => m.role === 'user' || m.role === 'assistant')
          .map((m) => ({ role: m.role, content: String(m.content || '').slice(0, 360) })),
        { role: 'user', content: userPrompt },
      ];

      const output = await generator(chatMessages, {
        max_new_tokens: 220,
        temperature: Math.max(0.1, Math.min(0.8, options?.temperature ?? 0.3)),
        do_sample: true,
      });

      const first = Array.isArray(output) ? output[0] : output;
      let text = '';
      if (Array.isArray(first?.generated_text)) {
        const lastMsg = first.generated_text[first.generated_text.length - 1];
        text = String(lastMsg?.content || '').trim();
      } else if (typeof first?.generated_text === 'string') {
        text = first.generated_text.trim();
      }

      if (!text) return null;
      return {
        reply: text,
        modelId,
        device: this.state.downloadedModels[modelId]?.device || this.state.activeDevice,
      };
    } catch (err) {
      console.warn('Local Transformers.js inference fallback:', err);
      return null;
    }
  }
}

export const localTransformersLlm = new LocalTransformersLlmEngine();
