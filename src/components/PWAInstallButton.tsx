/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { CheckCircle2, Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  className = '',
}) => {
  const { canInstall, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [showBrowserGuide, setShowBrowserGuide] = useState(false);
  const [installFeedback, setInstallFeedback] = useState('');

  if (isInstalled) {
    if (compact) return null;
    return (
      <div
        className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-medium ${className}`}
      >
        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
        <span>Aplikasi sudah terpasang di perangkat ini</span>
      </div>
    );
  }

  const handleInstallClick = async () => {
    if (isIOS) {
      setShowIOSGuide(true);
      return;
    }
    if (canInstall) {
      const outcome = await promptInstall();
      if (outcome === 'accepted') {
        setInstallFeedback('Sip! MitaStock sedang dipasang ke layar utama.');
      }
      return;
    }
    setShowBrowserGuide(true);
  };

  if (compact && !canInstall && !isIOS) {
    return null;
  }

  return (
    <>
      <div className="inline-flex flex-col gap-1.5">
        <button
          type="button"
          onClick={handleInstallClick}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors shadow-xs cursor-pointer whitespace-nowrap shrink-0 ${className}`}
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>{isIOS ? 'Pasang di iPhone / iPad' : 'Pasang Aplikasi (PWA)'}</span>
        </button>
        {installFeedback && (
          <span className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">
            {installFeedback}
          </span>
        )}
      </div>

      {/* Friendly iOS Safari Installation Guide Modal */}
      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="glass-card max-w-sm w-full rounded-2xl p-5 border border-slate-200 dark:border-slate-700 space-y-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-emerald-600" />
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                  Cara Pasang di iPhone & iPad
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              Supaya MitaStock lebih cepat dibuka dan tetap jalan saat internet mati, tambahkan ke Layar Utama ya:
            </p>

            <ol className="space-y-2.5 text-slate-700 dark:text-slate-200 leading-relaxed">
              <li className="flex items-start gap-2">
                <span className="font-mono font-bold text-emerald-600">1.</span>
                <span>
                  Ketuk tombol <strong className="inline-flex items-center gap-1">Bagikan <Share className="w-3.5 h-3.5 inline text-emerald-600" /></strong> di bagian bawah browser Safari.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-mono font-bold text-emerald-600">2.</span>
                <span>
                  Geser ke bawah lalu pilih <strong>Tambahkan ke Layar Utama</strong> (Add to Home Screen).
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-mono font-bold text-emerald-600">3.</span>
                <span>
                  Ketuk <strong>Tambah</strong> di pojok kanan atas. Beres!
                </span>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
            >
              Oke, Paham
            </button>
          </div>
        </div>
      )}

      {/* Friendly Desktop / Chrome Guide when beforeinstallprompt is not fired (e.g. iframe preview) */}
      {showBrowserGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
          onClick={() => setShowBrowserGuide(false)}
        >
          <div
            className="glass-card max-w-sm w-full rounded-2xl p-5 border border-slate-200 dark:border-slate-700 space-y-3 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                Pasang di Perangkat Anda
              </h3>
              <button
                type="button"
                onClick={() => setShowBrowserGuide(false)}
                className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              Buka MitaStock langsung di Chrome, Edge, atau Safari (di luar pratinjau frame), lalu pilih menu browser{' '}
              <strong>Pasang Aplikasi / Install App</strong> di bilah alamat untuk memasangnya di Android, Windows, atau Mac.
            </p>
            <button
              type="button"
              onClick={() => setShowBrowserGuide(false)}
              className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
            >
              Siap, Terima Kasih
            </button>
          </div>
        </div>
      )}
    </>
  );
};
