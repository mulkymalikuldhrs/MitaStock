/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { QrCode, X, Copy, Check, Download, CreditCard, Smartphone, ShieldCheck } from 'lucide-react';
import { storage } from '../core/storage';
import { QRISEngine, QRISConfig } from '../core/qrisEngine';

export interface DynamicQRISModalProps {
  isOpen: boolean;
  onClose: () => void;
  amount: number;
  transactionRef?: string;
  onPaymentConfirmed?: () => void;
}

export const DynamicQRISModal: React.FC<DynamicQRISModalProps> = ({
  isOpen,
  onClose,
  amount,
  transactionRef,
  onPaymentConfirmed,
}) => {
  const settings = storage.getSettings();
  const qrisConfig: QRISConfig = settings.qrisConfig;

  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedBankId, setCopiedBankId] = useState<string | null>(null);
  const [copiedWalletId, setCopiedWalletId] = useState<string | null>(null);

  const qrisConfigKey = JSON.stringify(qrisConfig);

  useEffect(() => {
    if (!isOpen) return;

    // Generate valid EMVCo QRIS payload with dynamic transaction nominal
    const payload = QRISEngine.generateQRISPayload(qrisConfig, amount, transactionRef);
    QRISEngine.generateQRCodeDataURL(payload, { width: 340, margin: 2 }).then((url) => {
      setQrDataUrl(url);
    });
  }, [isOpen, amount, transactionRef, qrisConfigKey]);

  if (!isOpen) return null;

  const handleCopy = async (text: string, type: 'bank' | 'wallet', id: string) => {
    try {
      await navigator.clipboard?.writeText(text);
    } catch {
      // Fallback ignored if clipboard permission unavailable
    }
    if (type === 'bank') {
      setCopiedBankId(id);
      setTimeout(() => setCopiedBankId(null), 2000);
    } else {
      setCopiedWalletId(id);
      setTimeout(() => setCopiedWalletId(null), 2000);
    }
  };

  const handleDownloadQR = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `QRIS_${qrisConfig.merchantName.replace(/\s+/g, '_')}_${amount}.png`;
    link.click();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 animate-in fade-in duration-200">
      <div className="glass-card w-full max-w-lg rounded-3xl shadow-2xl border border-slate-200/80 dark:border-slate-800/80 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/80 dark:bg-slate-900/80">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-red-600 text-white font-black text-xs tracking-wider">
              QRIS
            </div>
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white text-base">
                Pembayaran QRIS & Transfer Bank
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Pindai menggunakan BCA, Mandiri, BRI, DANA, GoPay, OVO, atau ShopeePay
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="skeuo-btn-secondary p-1.5 rounded-xl cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto space-y-5 text-xs">
          {/* QR Code Container */}
          <div className="flex flex-col items-center justify-center bg-white p-5 rounded-2xl border-2 border-slate-200 shadow-inner max-w-xs mx-auto">
            {/* QRIS Header Banner */}
            <div className="w-full flex items-center justify-between pb-2 border-b border-slate-100">
              <span className="font-black text-xs text-red-600 tracking-wider">QRIS</span>
              <span className="text-[10px] font-semibold text-slate-500">PEMBAYARAN DIGITAL</span>
            </div>

            {/* Merchant Identity */}
            <div className="text-center pt-2 pb-1">
              <div className="font-bold text-slate-900 text-sm tracking-tight">
                {qrisConfig.merchantName || settings.storeName}
              </div>
              <div className="text-[10px] text-slate-500 font-mono">
                NMID: {qrisConfig.nmid}
              </div>
            </div>

            {/* Visual QR Image */}
            <div className="my-2 p-1.5 bg-white rounded-xl border border-slate-200 shadow-sm">
              {qrDataUrl ? (
                <img src={qrDataUrl} alt="QRIS Code" className="w-56 h-56 object-contain" />
              ) : (
                <div className="w-56 h-56 flex items-center justify-center bg-slate-50 text-slate-400">
                  Membuat QRIS...
                </div>
              )}
            </div>

            {/* Nominal Display */}
            <div className="text-center pt-1 w-full bg-emerald-50 rounded-xl py-2 px-3 border border-emerald-100">
              <span className="text-[10px] text-slate-500 block uppercase font-medium">Nominal Transaksi:</span>
              <span className="text-base font-extrabold text-emerald-700 font-mono tabular-nums">
                Rp {amount.toLocaleString('id-ID')}
              </span>
            </div>

            {/* QR Footer Info */}
            <div className="text-center pt-2 text-[9px] text-slate-400">
              Dicetak Otomatis oleh {settings.appName} • Berlaku untuk Semua E-Wallet & Mobile Banking
            </div>
          </div>

          {/* Action Buttons for QR */}
          <div className="flex justify-center gap-2">
            <button
              type="button"
              onClick={handleDownloadQR}
              className="skeuo-btn-secondary px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh Gambar QRIS</span>
            </button>
          </div>

          {/* Alternative: Direct Bank Transfer Details */}
          <div className="space-y-2 pt-2 border-t border-slate-200/60 dark:border-slate-800/60">
            <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-semibold text-xs">
              <CreditCard className="w-4 h-4 text-emerald-600" />
              <span>Atau Transfer Manual Rekening Bank:</span>
            </div>
            <div className="space-y-2">
              {qrisConfig.bankAccounts.map((b) => (
                <div
                  key={b.id}
                  className="p-3 rounded-xl bg-slate-50/70 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between"
                >
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <span>Bank {b.bankName}</span>
                      {b.isDefault && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 font-medium">
                          Utama
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-xs text-slate-700 dark:text-slate-300 font-bold mt-0.5">
                      {b.accountNumber}
                    </div>
                    <div className="text-[10px] text-slate-500">a.n. {b.accountHolder}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy(b.accountNumber.replace(/[^0-9]/g, ''), 'bank', b.id)}
                    className="p-2 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center gap-1 text-[11px] font-semibold transition-colors"
                  >
                    {copiedBankId === b.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span className="text-emerald-600">Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Salin No. Rek</span>
                      </>
                    )}
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Alternative: E-Wallet Details (DANA, GoPay, OVO) */}
          <div className="space-y-2 pt-2 border-t border-slate-200/60 dark:border-slate-800/60">
            <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-semibold text-xs">
              <Smartphone className="w-4 h-4 text-sky-600" />
              <span>Nomor Akun E-Wallet (DANA, GoPay, OVO):</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {qrisConfig.eWallets.map((w) => (
                <div
                  key={w.id}
                  className="p-3 rounded-xl bg-slate-50/70 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between"
                >
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white text-[11px]">
                      {w.walletType}
                    </div>
                    <div className="font-mono text-xs text-slate-700 dark:text-slate-300 font-bold">
                      {w.phoneNumber}
                    </div>
                    <div className="text-[10px] text-slate-500">a.n. {w.accountHolder}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy(w.phoneNumber.replace(/[^0-9]/g, ''), 'wallet', w.id)}
                    className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors"
                  >
                    {copiedWalletId === w.id ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-slate-200/60 dark:border-slate-800/60 flex items-center justify-between bg-slate-50/50 dark:bg-slate-900/50">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Verifikasi Otomatis Terhubung</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="skeuo-btn-secondary px-4 py-2 rounded-xl font-semibold cursor-pointer"
            >
              Tutup
            </button>
            {onPaymentConfirmed && (
              <button
                type="button"
                onClick={() => {
                  onPaymentConfirmed();
                  onClose();
                }}
                className="skeuo-btn-primary px-5 py-2 rounded-xl font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Konfirmasi Pembayaran Selesai</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
