/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Printer, Share2, X, CheckCircle2, Copy, Check } from 'lucide-react';
import { Sale, AppSettings } from '../types';

interface ReceiptModalProps {
  sale: Sale | null;
  settings: AppSettings;
  isOpen: boolean;
  onClose: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  sale,
  settings,
  isOpen,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);

  if (!isOpen || !sale) return null;

  const handlePrint = () => {
    window.print();
  };

  const receiptLines = [
    `NOTA PEMBAYARAN ${settings.storeName.toUpperCase()}`,
    `No. Struk: ${sale.receiptNumber}`,
    `Tanggal: ${new Date(sale.timestamp).toLocaleString('id-ID')}`,
    `Kasir: ${sale.cashierName || 'Kasir'} | Pelanggan: ${sale.customerName || 'Umum'}`,
    `--------------------------------`,
    ...sale.items.map(
      (it) =>
        `${it.nameSnapshot} x${it.quantity} @Rp ${it.priceSnapshot.toLocaleString('id-ID')} = Rp ${it.total.toLocaleString('id-ID')}`
    ),
    `--------------------------------`,
    `Subtotal: Rp ${sale.subtotal.toLocaleString('id-ID')}`,
    sale.discount > 0 ? `Diskon: -Rp ${sale.discount.toLocaleString('id-ID')}` : '',
    sale.taxAmount > 0 ? `Pajak: +Rp ${sale.taxAmount.toLocaleString('id-ID')}` : '',
    `*TOTAL: Rp ${sale.totalAmount.toLocaleString('id-ID')}*`,
    `Bayar (${sale.paymentMethod}): Rp ${sale.paidAmount.toLocaleString('id-ID')}`,
    `Kembalian: Rp ${sale.changeAmount.toLocaleString('id-ID')}`,
    `--------------------------------`,
    `_${settings.receiptFooter}_`,
  ].filter(Boolean);

  const receiptPlainText = receiptLines.join('\n');
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(receiptPlainText)}`;

  const handleCopyReceipt = async () => {
    try {
      await navigator.clipboard.writeText(receiptPlainText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback unavailable
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 animate-in fade-in duration-200">
      <div className="glass-card w-full max-w-md rounded-2xl shadow-2xl border border-slate-200/80 dark:border-slate-800/80 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header toolbar */}
        <div className="px-5 py-3.5 border-b border-slate-200/60 dark:border-slate-800/60 flex items-center justify-between no-print">
          <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="w-5 h-5" />
            <span className="font-bold text-sm text-slate-900 dark:text-white">
              Transaksi Berhasil
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="skeuo-btn-secondary p-1.5 rounded-xl cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Receipt Paper Printable Area */}
        <div className="p-6 overflow-y-auto bg-white text-slate-900 print:p-0 print:m-0 font-mono text-xs select-text">
          {/* Store Brand Header */}
          <div className="text-center space-y-1 pb-4 border-b border-dashed border-slate-300">
            <h2 className="text-base font-bold font-sans tracking-tight">
              {settings.storeName}
            </h2>
            {settings.tagline && (
              <p className="text-[11px] text-slate-600 font-sans">{settings.tagline}</p>
            )}
            <p className="text-[11px] text-slate-500 font-sans">{settings.address}</p>
            <p className="text-[11px] text-slate-500 font-sans">Telp/WA: {settings.phone}</p>
          </div>

          {/* Meta Struk */}
          <div className="py-3 border-b border-dashed border-slate-300 space-y-1 text-[11px]">
            <div className="flex justify-between">
              <span className="text-slate-500">No. Struk:</span>
              <span className="font-bold">{sale.receiptNumber}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Waktu:</span>
              <span>{new Date(sale.timestamp).toLocaleString('id-ID')}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Kasir:</span>
              <span>{sale.cashierName || 'Kasir'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Pelanggan:</span>
              <span>{sale.customerName || 'Umum'}</span>
            </div>
          </div>

          {/* Item List */}
          <div className="py-3 border-b border-dashed border-slate-300 space-y-2">
            {sale.items.map((item) => (
              <div key={item.id} className="space-y-0.5">
                <div className="font-semibold text-slate-900">{item.nameSnapshot}</div>
                <div className="flex justify-between text-slate-600 text-[11px]">
                  <span>
                    {item.quantity} x Rp {item.priceSnapshot.toLocaleString('id-ID')}
                  </span>
                  <span className="font-bold text-slate-900">
                    Rp {item.total.toLocaleString('id-ID')}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Totals */}
          <div className="py-3 border-b border-dashed border-slate-300 space-y-1.5 text-[11px]">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal:</span>
              <span>Rp {sale.subtotal.toLocaleString('id-ID')}</span>
            </div>
            {sale.discount > 0 && (
              <div className="flex justify-between text-rose-600">
                <span>Diskon:</span>
                <span>-Rp {sale.discount.toLocaleString('id-ID')}</span>
              </div>
            )}
            {sale.taxAmount > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>Pajak PPN:</span>
                <span>+Rp {sale.taxAmount.toLocaleString('id-ID')}</span>
              </div>
            )}
            <div className="flex justify-between text-sm font-bold text-slate-900 pt-1 border-t border-slate-200">
              <span>TOTAL AKHIR:</span>
              <span>Rp {sale.totalAmount.toLocaleString('id-ID')}</span>
            </div>
            <div className="flex justify-between text-slate-700 pt-1">
              <span>Metode Bayar:</span>
              <span className="font-semibold">{sale.paymentMethod}</span>
            </div>
            <div className="flex justify-between text-slate-700">
              <span>Diterima:</span>
              <span>Rp {sale.paidAmount.toLocaleString('id-ID')}</span>
            </div>
            <div className="flex justify-between text-slate-700">
              <span>Kembalian:</span>
              <span className="font-bold">Rp {sale.changeAmount.toLocaleString('id-ID')}</span>
            </div>
          </div>

          {/* Footer Note */}
          <div className="pt-4 text-center text-[10px] text-slate-500 font-sans leading-relaxed">
            <p>{settings.receiptFooter}</p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="p-4 border-t border-slate-200/60 dark:border-slate-800/60 flex items-center justify-between gap-2 bg-slate-50/80 dark:bg-slate-900/80 no-print">
          <button
            type="button"
            onClick={handleCopyReceipt}
            className="skeuo-btn-secondary py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Tersalin' : 'Salin'}</span>
          </button>
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="skeuo-btn-secondary flex-1 py-2 px-3 rounded-xl text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center justify-center gap-1.5"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Kirim WhatsApp</span>
          </a>
          <button
            type="button"
            onClick={handlePrint}
            className="skeuo-btn-primary flex-1 py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Cetak Struk</span>
          </button>
        </div>
      </div>
    </div>
  );
};
