/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { DatabaseDump } from '../types';
import { getGoogleAccessToken } from './googleAuth';

export interface LocalFolderStatus {
  exists: boolean;
  rootPath: string;
  totalFiles: number;
  totalBytes: number;
  folders: Record<string, { name: string; bytes: number; modifiedAt: string }[]>;
  lastSyncedAt?: string;
}

export interface GoogleSyncPreview {
  folderName: string;
  spreadsheetTitle: string;
  filesCount: number;
  sheetsCount: number;
  isUpdate: boolean;
  fileNames: string[];
  sheetNames: string[];
}

export interface GoogleSyncResult {
  success: boolean;
  folderId?: string;
  folderUrl?: string;
  spreadsheetId?: string;
  spreadsheetUrl?: string;
  filesSynced: number;
  sheetsUpdated: number;
  syncedAt: string;
  message: string;
}

const ROOT_DRIVE_FOLDER = 'MitaStock_Workspace';
const SUBFOLDER_STORE = '01_Store_Database';
const SUBFOLDER_AGENTS = '02_Agents_And_Memories';
const SUBFOLDER_REPORTS = '03_Reports_Spreadsheets';
const MASTER_SPREADSHEET_TITLE = 'MitaStock_Master_Database';

// In-memory browser directory handle (File System Access API)
let browserDirHandle: any = null;

export function hasBrowserDirectoryHandle(): boolean {
  return Boolean(browserDirHandle);
}

export function getGoogleSyncPreview(dump: DatabaseDump): GoogleSyncPreview {
  const fileNames = [
    `${SUBFOLDER_STORE}/mitastock_full_db.json`,
    `${SUBFOLDER_STORE}/products_catalog.json`,
    `${SUBFOLDER_STORE}/sales_and_purchases.json`,
    `${SUBFOLDER_STORE}/inventory_ledger.json`,
    `${SUBFOLDER_AGENTS}/agent_memories.json`,
    `${SUBFOLDER_AGENTS}/agent_facts.json`,
    `${SUBFOLDER_AGENTS}/agent_skills.json`,
    `${SUBFOLDER_AGENTS}/habit_and_context.json`,
    `${SUBFOLDER_AGENTS}/agent_scripts.json`,
    `${SUBFOLDER_AGENTS}/mcp_servers.json`,
    `${SUBFOLDER_AGENTS}/cron_jobs.json`,
  ];
  const sheetNames = [
    'Products',
    'Sales',
    'Purchases',
    'StockMovements',
    'Suppliers',
    'AgentMemories',
    'AgentFacts',
    'SkillsAndHabits',
    'ScriptsAndMCP',
    'CronJobs',
    'AppSettings',
  ];
  return {
    folderName: ROOT_DRIVE_FOLDER,
    spreadsheetTitle: MASTER_SPREADSHEET_TITLE,
    filesCount: fileNames.length,
    sheetsCount: sheetNames.length,
    isUpdate: Boolean(dump.appSettings.workspaceSync?.googleFolderId),
    fileNames,
    sheetNames,
  };
}

function buildFilesMap(dump: DatabaseDump): { folder: string; name: string; content: string }[] {
  return [
    {
      folder: SUBFOLDER_STORE,
      name: 'mitastock_full_db.json',
      content: JSON.stringify(dump, null, 2),
    },
    {
      folder: SUBFOLDER_STORE,
      name: 'products_catalog.json',
      content: JSON.stringify(
        {
          exportedAt: dump.exportedAt,
          products: dump.products,
          categories: dump.categories,
          units: dump.units,
        },
        null,
        2
      ),
    },
    {
      folder: SUBFOLDER_STORE,
      name: 'sales_and_purchases.json',
      content: JSON.stringify(
        {
          exportedAt: dump.exportedAt,
          sales: dump.sales,
          purchases: dump.purchases,
          payments: dump.payments,
          expenses: dump.expenses,
        },
        null,
        2
      ),
    },
    {
      folder: SUBFOLDER_STORE,
      name: 'inventory_ledger.json',
      content: JSON.stringify(
        {
          exportedAt: dump.exportedAt,
          stockBalances: dump.stockBalances,
          stockMovements: dump.stockMovements,
          suppliers: dump.suppliers,
          customers: dump.customers,
          tasks: dump.tasks,
        },
        null,
        2
      ),
    },
    {
      folder: SUBFOLDER_AGENTS,
      name: 'agent_memories.json',
      content: JSON.stringify(dump.agentMemories, null, 2),
    },
    {
      folder: SUBFOLDER_AGENTS,
      name: 'agent_facts.json',
      content: JSON.stringify(dump.agentFacts || [], null, 2),
    },
    {
      folder: SUBFOLDER_AGENTS,
      name: 'agent_skills.json',
      content: JSON.stringify(dump.agentSkills || [], null, 2),
    },
    {
      folder: SUBFOLDER_AGENTS,
      name: 'habit_and_context.json',
      content: JSON.stringify(
        {
          habitProfile: dump.habitProfile || null,
          contextCheckpoint: dump.contextCheckpoint || null,
          weatherSnapshot: dump.weatherSnapshot || null,
        },
        null,
        2
      ),
    },
    {
      folder: SUBFOLDER_AGENTS,
      name: 'agent_scripts.json',
      content: JSON.stringify(dump.agentScripts || [], null, 2),
    },
    {
      folder: SUBFOLDER_AGENTS,
      name: 'mcp_servers.json',
      content: JSON.stringify(dump.mcpServers || [], null, 2),
    },
    {
      folder: SUBFOLDER_AGENTS,
      name: 'cron_jobs.json',
      content: JSON.stringify(dump.cronJobs || [], null, 2),
    },
  ];
}

function buildSheetTabsData(dump: DatabaseDump): { title: string; rows: (string | number)[][] }[] {
  return [
    {
      title: 'Products',
      rows: [
        ['ID', 'SKU', 'Barcode', 'Nama_Produk', 'Kategori_ID', 'Satuan', 'HPP', 'Harga_Jual', 'Stok', 'Min_Stok', 'Status'],
        ...dump.products.map((p) => [
          p.id,
          p.sku,
          p.barcode || '-',
          p.name,
          p.categoryId,
          p.unit,
          p.costPrice,
          p.sellingPrice,
          p.currentStock,
          p.minStockThreshold,
          p.status,
        ]),
      ],
    },
    {
      title: 'Sales',
      rows: [
        ['ID', 'No_Struk', 'Status', 'Subtotal', 'Diskon', 'Pajak', 'Total', 'Metode_Bayar', 'Pelanggan', 'Waktu'],
        ...dump.sales.map((s) => [
          s.id,
          s.receiptNumber,
          s.status,
          s.subtotal,
          s.discount,
          s.taxAmount,
          s.totalAmount,
          s.paymentMethod,
          s.customerName || 'Umum',
          s.timestamp,
        ]),
      ],
    },
    {
      title: 'Purchases',
      rows: [
        ['ID', 'No_Faktur', 'Pemasok', 'Total', 'Status', 'Catatan', 'Waktu'],
        ...dump.purchases.map((p) => [
          p.id,
          p.invoiceNumber,
          p.supplierNameSnapshot,
          p.totalAmount,
          p.status,
          p.notes || '-',
          p.createdAt,
        ]),
      ],
    },
    {
      title: 'StockMovements',
      rows: [
        ['ID', 'Produk_ID', 'Tipe', 'Kuantitas', 'Saldo_Akhir', 'Biaya_Unit', 'Alasan', 'Waktu'],
        ...dump.stockMovements.slice(0, 200).map((m) => [
          m.id,
          m.productId,
          m.movementType,
          m.quantity,
          m.balanceAfter,
          m.costPerUnit,
          m.reason,
          m.timestamp,
        ]),
      ],
    },
    {
      title: 'Suppliers',
      rows: [
        ['ID', 'Nama', 'Telepon', 'Alamat', 'Status'],
        ...dump.suppliers.map((sup) => [
          sup.id,
          sup.name,
          sup.phone || '-',
          sup.address || '-',
          sup.status,
        ]),
      ],
    },
    {
      title: 'AgentMemories',
      rows: [
        ['ID', 'Peran', 'Konten', 'Tags', 'Waktu'],
        ...dump.agentMemories.slice(-150).map((m) => [
          m.id,
          m.role,
          m.content,
          (m.contextTags || []).join(', '),
          m.timestamp,
        ]),
      ],
    },
    {
      title: 'AgentFacts',
      rows: [
        ['ID', 'Key', 'Kategori', 'Fakta_Persisten', 'Sumber', 'Diperbarui'],
        ...(dump.agentFacts || []).map((f) => [
          f.id,
          f.key,
          f.category,
          f.content,
          f.source,
          f.updatedAt,
        ]),
      ],
    },
    {
      title: 'SkillsAndHabits',
      rows: [
        ['Tipe', 'Nama_Atau_Kota', 'Detail', 'Status_Atau_Nilai', 'Diperbarui'],
        ...(dump.agentSkills || []).map((sk) => [
          'SKILL',
          sk.name,
          sk.description,
          `${sk.enabled ? 'Aktif' : 'Nonaktif'} (${sk.usageCount}x)`,
          sk.updatedAt,
        ]),
        ...(dump.contextCheckpoint
          ? [
              [
                'CONTEXT',
                `${dump.contextCheckpoint.city} (${dump.contextCheckpoint.timezone})`,
                `${dump.contextCheckpoint.greeting} · Last: ${dump.contextCheckpoint.lastTab} - ${dump.contextCheckpoint.lastTopic}`,
                `Aksi: ${dump.contextCheckpoint.todayActions} (Baseline: ${dump.contextCheckpoint.rollingBaselineAvg})`,
                dump.contextCheckpoint.savedAt,
              ],
            ]
          : []),
      ],
    },
    {
      title: 'ScriptsAndMCP',
      rows: [
        ['Tipe', 'ID', 'Nama', 'Endpoint_Atau_Trigger', 'Status', 'Terakhir_Run'],
        ...(dump.agentScripts || []).map((sc) => [
          'SCRIPT',
          sc.id,
          sc.name,
          sc.trigger,
          sc.status,
          sc.lastRunAt || '-',
        ]),
        ...(dump.mcpServers || []).map((m) => [
          'MCP_SERVER',
          m.id,
          m.name,
          m.endpointUrl,
          m.status,
          m.lastSyncedAt || '-',
        ]),
      ],
    },
    {
      title: 'CronJobs',
      rows: [
        ['ID', 'Nama', 'Cron', 'Tipe', 'Aktif', 'Run_Count', 'Terakhir_Run', 'Ringkasan'],
        ...(dump.cronJobs || []).map((c) => [
          c.id,
          c.name,
          c.cronExpression,
          c.taskType,
          c.enabled ? 'Aktif' : 'Nonaktif',
          c.runCount,
          c.lastRunAt || '-',
          c.lastSummary || '-',
        ]),
      ],
    },
    {
      title: 'AppSettings',
      rows: [
        ['Parameter', 'Nilai'],
        ['Nama Toko', dump.appSettings.storeName],
        ['Nama Aplikasi', dump.appSettings.appName],
        ['Alamat', dump.appSettings.address],
        ['Telepon', dump.appSettings.phone],
        ['AI Provider', dump.appSettings.aiConfig.provider],
        ['AI Model', dump.appSettings.aiConfig.model],
        ['Theme Mode', dump.appSettings.themePreference],
        ['Primary Color', dump.appSettings.glassTheme.primaryHex],
        ['Diperbarui', new Date().toISOString()],
      ],
    },
  ];
}

export async function syncToServerLocalFolder(dump: DatabaseDump): Promise<{
  success: boolean;
  status?: LocalFolderStatus;
  message: string;
}> {
  try {
    const res = await fetch('/api/workspace/local-sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dump }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Gagal menyinkronkan ke folder lokal server.');
    }
    return {
      success: true,
      status: data.status,
      message: data.message || 'Database tersimpan rapi ke folder lokal.',
    };
  } catch (err: any) {
    return {
      success: false,
      message: err?.message || 'Gagal menyinkronkan ke folder lokal.',
    };
  }
}

export async function fetchServerLocalFolderStatus(): Promise<LocalFolderStatus | null> {
  try {
    const res = await fetch('/api/workspace/local-status');
    if (!res.ok) return null;
    return (await res.json()) as LocalFolderStatus;
  } catch {
    return null;
  }
}

export async function restoreFromServerLocalFolder(): Promise<{
  success: boolean;
  dump?: DatabaseDump;
  message: string;
}> {
  try {
    const res = await fetch('/api/workspace/local-restore');
    const data = await res.json();
    if (!res.ok || !data.dump) {
      throw new Error(data.error || 'Data lokal folder belum ditemukan.');
    }
    return { success: true, dump: data.dump as DatabaseDump, message: 'Data folder lokal dimuat.' };
  } catch (err: any) {
    return { success: false, message: err?.message || 'Gagal memulihkan dari folder lokal.' };
  }
}

async function writeFilesToBrowserDirectoryHandle(dirHandle: any, dump: DatabaseDump): Promise<number> {
  const rootAppDir = await dirHandle.getDirectoryHandle('MitaStock_Local_DB', { create: true });
  const files = buildFilesMap(dump);
  let count = 0;

  const folderCache: Record<string, any> = {};
  for (const f of files) {
    if (!folderCache[f.folder]) {
      folderCache[f.folder] = await rootAppDir.getDirectoryHandle(f.folder, { create: true });
    }
    const fileHandle = await folderCache[f.folder].getFileHandle(f.name, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(f.content);
    await writable.close();
    count++;
  }

  // Also write individual .js files for agent scripts
  if (dump.agentScripts && dump.agentScripts.length > 0) {
    const scriptsSub = await folderCache[SUBFOLDER_AGENTS].getDirectoryHandle('scripts', { create: true });
    for (const sc of dump.agentScripts) {
      const safeName = sc.name.replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase() + '.js';
      const fh = await scriptsSub.getFileHandle(safeName, { create: true });
      const w = await fh.createWritable();
      await w.write(`// ${sc.name}\n// ${sc.description}\n\n${sc.code}`);
      await w.close();
      count++;
    }
  }

  return count;
}

export async function pickAndSyncBrowserLocalFolder(dump: DatabaseDump): Promise<{
  success: boolean;
  folderName?: string;
  filesWritten?: number;
  message: string;
}> {
  if (typeof window === 'undefined' || typeof (window as any).showDirectoryPicker !== 'function') {
    return {
      success: false,
      message:
        'Browser ini membatasi Direct Directory Picker di dalam frame. Gunakan Folder Lokal Workspace Otomatis (aktif di server) atau Unduh Arsip.',
    };
  }
  try {
    browserDirHandle = await (window as any).showDirectoryPicker({ mode: 'readwrite' });
    const filesWritten = await writeFilesToBrowserDirectoryHandle(browserDirHandle, dump);
    return {
      success: true,
      folderName: browserDirHandle.name || 'MitaStock_Local_DB',
      filesWritten,
      message: `${filesWritten} berkas tersimpan ke folder lokal "${browserDirHandle.name}/MitaStock_Local_DB".`,
    };
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return { success: false, message: 'Pemilihan folder dibatalkan oleh pengguna.' };
    }
    return {
      success: false,
      message: `Akses folder browser dibatasi (${err?.message || 'SecurityError'}). Folder Lokal Workspace Server tetap menyinkronkan data Anda secara otomatis.`,
    };
  }
}

export async function syncExistingBrowserFolderIfActive(dump: DatabaseDump): Promise<boolean> {
  if (!browserDirHandle) return false;
  try {
    await writeFilesToBrowserDirectoryHandle(browserDirHandle, dump);
    return true;
  } catch {
    return false;
  }
}

// --- GOOGLE DRIVE v3 & SHEETS v4 HELPERS ---

async function driveJsonFetch(url: string, token: string, init?: RequestInit): Promise<any> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.headers || {}),
    },
  });
  const text = await res.text();
  let json: any = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }
  if (!res.ok) {
    throw new Error(json?.error?.message || `Google API Error (${res.status})`);
  }
  return json;
}

async function ensureDriveFolder(
  token: string,
  folderName: string,
  parentId?: string
): Promise<string> {
  const qParts = [
    `name='${folderName.replace(/'/g, "\\'")}'`,
    `mimeType='application/vnd.google-apps.folder'`,
    `trashed=false`,
  ];
  if (parentId) {
    qParts.push(`'${parentId}' in parents`);
  }
  const searchUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
    qParts.join(' and ')
  )}&fields=files(id,name)&pageSize=5`;

  const found = await driveJsonFetch(searchUrl, token);
  if (Array.isArray(found.files) && found.files.length > 0) {
    return found.files[0].id as string;
  }

  const created = await driveJsonFetch('https://www.googleapis.com/drive/v3/files?fields=id', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder',
      ...(parentId ? { parents: [parentId] } : {}),
    }),
  });
  return created.id as string;
}

async function upsertDriveJsonFile(
  token: string,
  parentId: string,
  fileName: string,
  content: string
): Promise<string> {
  const q = `name='${fileName.replace(/'/g, "\\'")}' and '${parentId}' in parents and trashed=false`;
  const searchUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
    q
  )}&fields=files(id)&pageSize=1`;
  const found = await driveJsonFetch(searchUrl, token);
  const existingId: string | undefined = found.files?.[0]?.id;

  const boundary = 'mitastock_boundary_' + Date.now();
  const metadata = existingId
    ? { name: fileName, mimeType: 'application/json' }
    : { name: fileName, mimeType: 'application/json', parents: [parentId] };

  const multipartBody =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${content}\r\n` +
    `--${boundary}--`;

  const uploadUrl = existingId
    ? `https://www.googleapis.com/upload/drive/v3/files/${existingId}?uploadType=multipart&fields=id`
    : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id`;

  const res = await driveJsonFetch(uploadUrl, token, {
    method: existingId ? 'PATCH' : 'POST',
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartBody,
  });

  return res.id as string;
}

async function ensureAndUpdateMasterSpreadsheet(
  token: string,
  reportsFolderId: string,
  dump: DatabaseDump,
  knownSpreadsheetId?: string
): Promise<{ spreadsheetId: string; spreadsheetUrl: string; sheetsUpdated: number }> {
  let spreadsheetId = knownSpreadsheetId || '';

  if (spreadsheetId) {
    // Verify spreadsheet still exists and is not trashed
    try {
      const check = await driveJsonFetch(
        `https://www.googleapis.com/drive/v3/files/${spreadsheetId}?fields=id,trashed`,
        token
      );
      if (check.trashed) spreadsheetId = '';
    } catch {
      spreadsheetId = '';
    }
  }

  if (!spreadsheetId) {
    const q = `name='${MASTER_SPREADSHEET_TITLE}' and '${reportsFolderId}' in parents and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false`;
    const found = await driveJsonFetch(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id)&pageSize=1`,
      token
    );
    if (found.files?.[0]?.id) {
      spreadsheetId = found.files[0].id;
    }
  }

  const tabsData = buildSheetTabsData(dump);

  if (!spreadsheetId) {
    const created = await driveJsonFetch('https://sheets.googleapis.com/v4/spreadsheets', token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        properties: { title: MASTER_SPREADSHEET_TITLE },
        sheets: tabsData.map((t) => ({ properties: { title: t.title } })),
      }),
    });
    spreadsheetId = created.spreadsheetId;

    // Move newly created spreadsheet into 03_Reports_Spreadsheets folder
    const meta = await driveJsonFetch(
      `https://www.googleapis.com/drive/v3/files/${spreadsheetId}?fields=parents`,
      token
    );
    const prevParents = Array.isArray(meta.parents) ? meta.parents.join(',') : '';
    await driveJsonFetch(
      `https://www.googleapis.com/drive/v3/files/${spreadsheetId}?addParents=${reportsFolderId}${
        prevParents ? `&removeParents=${encodeURIComponent(prevParents)}` : ''
      }&fields=id`,
      token,
      { method: 'PATCH' }
    );
  } else {
    // Inspect existing sheet tab titles cleanly before mutating (never assume Sheet1)
    const meta = await driveJsonFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=sheets.properties.title`,
      token
    );
    const existingTitles = new Set<string>(
      (meta.sheets || []).map((s: any) => s?.properties?.title).filter(Boolean)
    );
    const missingTabs = tabsData.filter((t) => !existingTitles.has(t.title));
    if (missingTabs.length > 0) {
      await driveJsonFetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
        token,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            requests: missingTabs.map((t) => ({
              addSheet: { properties: { title: t.title } },
            })),
          }),
        }
      );
    }
  }

  // Clear existing ranges first so old deleted rows don't linger, then batchWrite
  await driveJsonFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchClear`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ranges: tabsData.map((t) => `'${t.title}'!A1:Z1000`),
      }),
    }
  );

  await driveJsonFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: tabsData.map((t) => ({
          range: `'${t.title}'!A1`,
          values: t.rows,
        })),
      }),
    }
  );

  return {
    spreadsheetId,
    spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    sheetsUpdated: tabsData.length,
  };
}

/**
 * Menjalankan sinkronisasi lengkap ke Google Drive (folder terstruktur) & Google Sheets.
 * PENTING: Panggil fungsi ini HANYA setelah mendapatkan konfirmasi eksplisit pengguna melalui WorkspaceConfirmModal.
 */
export async function syncToGoogleDriveAndSheets(dump: DatabaseDump): Promise<GoogleSyncResult> {
  const token = getGoogleAccessToken();
  if (!token) {
    return {
      success: false,
      filesSynced: 0,
      sheetsUpdated: 0,
      syncedAt: new Date().toISOString(),
      message: 'Sesi Google belum aktif. Silakan Sign in with Google terlebih dahulu.',
    };
  }

  try {
    const rootFolderId =
      dump.appSettings.workspaceSync?.googleFolderId ||
      (await ensureDriveFolder(token, ROOT_DRIVE_FOLDER));

    const [storeFolderId, agentsFolderId, reportsFolderId] = await Promise.all([
      ensureDriveFolder(token, SUBFOLDER_STORE, rootFolderId),
      ensureDriveFolder(token, SUBFOLDER_AGENTS, rootFolderId),
      ensureDriveFolder(token, SUBFOLDER_REPORTS, rootFolderId),
    ]);

    const filesMap = buildFilesMap(dump);
    let filesSynced = 0;
    for (const file of filesMap) {
      const parentId = file.folder === SUBFOLDER_STORE ? storeFolderId : agentsFolderId;
      await upsertDriveJsonFile(token, parentId, file.name, file.content);
      filesSynced++;
    }

    const sheetRes = await ensureAndUpdateMasterSpreadsheet(
      token,
      reportsFolderId,
      dump,
      dump.appSettings.workspaceSync?.googleSpreadsheetId
    );

    const syncedAt = new Date().toISOString();
    return {
      success: true,
      folderId: rootFolderId,
      folderUrl: `https://drive.google.com/drive/folders/${rootFolderId}`,
      spreadsheetId: sheetRes.spreadsheetId,
      spreadsheetUrl: sheetRes.spreadsheetUrl,
      filesSynced,
      sheetsUpdated: sheetRes.sheetsUpdated,
      syncedAt,
      message: `${filesSynced} file terstruktur & ${sheetRes.sheetsUpdated} tab Google Spreadsheet berhasil disinkronkan ke folder ${ROOT_DRIVE_FOLDER}.`,
    };
  } catch (err: any) {
    return {
      success: false,
      filesSynced: 0,
      sheetsUpdated: 0,
      syncedAt: new Date().toISOString(),
      message: err?.message || 'Gagal menyinkronkan data ke Google Drive & Sheets.',
    };
  }
}
