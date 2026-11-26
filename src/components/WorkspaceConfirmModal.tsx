/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { CloudUpload, FileSpreadsheet, FolderTree, Loader2, ShieldAlert, X } from 'lucide-react';
import { GoogleSyncPreview } from '../core/googleWorkspaceSync';

interface WorkspaceConfirmModalProps {
  isOpen: boolean;
  preview: GoogleSyncPreview | null;
  googleEmail?: string;
  isSyncing: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const WorkspaceConfirmModal: React.FC<WorkspaceConfirmModalProps> = ({
  isOpen,
  preview,
  googleEmail,
  isSyncing,
  onConfirm,
  onCancel,
}) => {
  if (!isOpen || !preview) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/60">
      <div className="glass-card w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden text-xs">
        <div className="px-5 py-4 border-b border-slate-200/70 dark:border-slate-800/70 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
              <ShieldAlert className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white text-sm">
                Konfirmasi Sinkronisasi Google Drive & Sheets
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {googleEmail ? `Akun: ${googleEmail}` : 'Perubahan data cloud memerlukan izin eksplisit'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSyncing}
            onClick={onCancel}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3.5 text-slate-700 dark:text-slate-200">
          <p className="leading-relaxed">
            {preview.isUpdate
              ? `Sinkronisasi akan memperbarui ${preview.filesCount} berkas JSON di folder Google Drive "${preview.folderName}" dan menimpa isi ${preview.sheetsCount} tab pada Google Spreadsheet "${preview.spreadsheetTitle}" dengan data terkini.`
              : `Sinkronisasi akan membuat folder baru "${preview.folderName}" berisi ${preview.filesCount} berkas JSON serta membuat Google Spreadsheet "${preview.spreadsheetTitle}" dengan ${preview.sheetsCount} tab di Google Drive Anda.`}
          </p>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 space-y-2">
            <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
              <FolderTree className="w-3.5 h-3.5 text-emerald-600" />
              <span>Struktur Google Drive ({preview.filesCount} berkas):</span>
            </div>
            <div className="max-h-24 overflow-y-auto font-mono text-[10px] text-slate-600 dark:text-slate-400 space-y-0.5">
              {preview.fileNames.map((fn) => (
                <div key={fn}>• {preview.folderName}/{fn}</div>
              ))}
            </div>

            <div className="pt-1.5 border-t border-slate-200 dark:border-slate-700 flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              <span>Tab Google Sheets ({preview.sheetsCount} sheet):</span>
            </div>
            <div className="font-mono text-[10px] text-slate-600 dark:text-slate-400">
              {preview.sheetNames.join(', ')}
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200/70 dark:border-slate-800/70 flex items-center justify-end gap-2 bg-slate-50/70 dark:bg-slate-900/40">
          <button
            type="button"
            disabled={isSyncing}
            onClick={onCancel}
            className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={isSyncing}
            onClick={onConfirm}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            {isSyncing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <CloudUpload className="w-3.5 h-3.5" />
            )}
            <span>{isSyncing ? 'Menyinkronkan...' : 'Konfirmasi & Sinkronkan'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
