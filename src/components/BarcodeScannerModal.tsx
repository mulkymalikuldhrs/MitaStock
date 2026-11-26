/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { Camera, X, Scan, CheckCircle2, AlertCircle, RefreshCw, Volume2, Search, ArrowRight } from 'lucide-react';
import { storage } from '../core/storage';
import { Product } from '../types';

export interface BarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: 'POS_CHECKOUT' | 'FILL_PRODUCT' | 'PRODUCT_LOOKUP' | 'VERIFY_RECEIPT';
  onScanSuccess: (barcodeOrCode: string, matchedProduct?: Product) => void;
  title?: string;
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  isOpen,
  onClose,
  mode,
  onScanSuccess,
  title,
}) => {
  const [manualCode, setManualCode] = useState('');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scannedFeedback, setScannedFeedback] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanIntervalRef = useRef<number | null>(null);

  // Synthesize pleasant scan beep using Web Audio API
  const playScanBeep = () => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime); // A5 note
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.15);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.15);
    } catch (e) {
      // Audio autoplay policy or not supported
    }
  };

  const handleDetectedCode = (code: string) => {
    const clean = code.trim();
    if (!clean) return;

    playScanBeep();
    setScannedFeedback(`Kode Terdeteksi: ${clean}`);

    // Lookup matching product if applicable
    const products = storage.getProducts();
    const matched = products.find(
      (p) =>
        (p.barcode && p.barcode.toLowerCase() === clean.toLowerCase()) ||
        p.sku.toLowerCase() === clean.toLowerCase() ||
        p.name.toLowerCase().includes(clean.toLowerCase())
    );

    setTimeout(() => {
      onScanSuccess(clean, matched);
      stopCamera();
      onClose();
    }, 450);
  };

  const startCamera = async () => {
    setCameraError(null);
    setIsScanning(true);
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Kamera tidak didukung oleh browser ini. Anda dapat mengetik kode secara manual.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play();
      }

      // Check BarcodeDetector API
      if ('BarcodeDetector' in window) {
        const detector = new (window as any).BarcodeDetector({
          formats: ['ean_13', 'ean_8', 'qr_code', 'code_128', 'code_39', 'upc_a'],
        });

        scanIntervalRef.current = window.setInterval(async () => {
          if (!videoRef.current || videoRef.current.readyState < 2) return;
          try {
            const barcodes = await detector.detect(videoRef.current);
            if (barcodes && barcodes.length > 0) {
              const detected = barcodes[0].rawValue;
              if (detected) {
                if (scanIntervalRef.current) clearInterval(scanIntervalRef.current);
                handleDetectedCode(detected);
              }
            }
          } catch (detErr) {
            // detection frame error
          }
        }, 300);
      }
    } catch (err: any) {
      console.warn('Camera stream error:', err);
      setCameraError(err.message || 'Tidak dapat mengakses kamera. Pastikan izin kamera telah diberikan.');
      setIsScanning(false);
    }
  };

  const stopCamera = () => {
    if (scanIntervalRef.current) {
      clearInterval(scanIntervalRef.current);
      scanIntervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setIsScanning(false);
  };

  useEffect(() => {
    if (isOpen) {
      setScannedFeedback(null);
      setManualCode('');
      startCamera();
    } else {
      stopCamera();
      setScannedFeedback(null);
      setManualCode('');
    }
    return () => {
      stopCamera();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const modeDescriptions = {
    POS_CHECKOUT: 'Pindai barcode barang untuk langsung memasukkan ke keranjang kasir POS.',
    FILL_PRODUCT: 'Pindai barcode kemasan produk untuk mengisi otomatis formulir produk.',
    PRODUCT_LOOKUP: 'Pindai kode untuk memeriksa sisa stok dan histori kartu gudang.',
    VERIFY_RECEIPT: 'Pindai QR nota struk untuk melihat verifikasi keaslian transaksi.',
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 animate-in fade-in duration-200">
      <div className="glass-card w-full max-w-md rounded-3xl shadow-2xl border border-slate-200/80 dark:border-slate-800/80 overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200/60 dark:border-slate-800/60 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <Scan className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white text-sm">
                {title || 'Pemindai Barcode & QR Code'}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {modeDescriptions[mode]}
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Viewfinder Area */}
        <div className="p-5 space-y-4">
          <div className="relative aspect-4/3 w-full rounded-2xl overflow-hidden bg-slate-900 flex items-center justify-center border border-slate-700">
            {isScanning && !cameraError && (
              <video
                ref={videoRef}
                playsInline
                muted
                className="w-full h-full object-cover"
              />
            )}

            {/* Scanning Laser Animation */}
            {isScanning && !cameraError && (
              <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center">
                <div className="w-56 h-40 border-2 border-emerald-400/80 rounded-xl relative overflow-hidden shadow-[0_0_20px_rgba(16,185,129,0.3)]">
                  {/* Laser line */}
                  <div className="w-full h-0.5 bg-emerald-500" />
                  <div className="absolute top-1 left-1 w-3 h-3 border-t-2 border-l-2 border-emerald-400" />
                  <div className="absolute top-1 right-1 w-3 h-3 border-t-2 border-r-2 border-emerald-400" />
                  <div className="absolute bottom-1 left-1 w-3 h-3 border-b-2 border-l-2 border-emerald-400" />
                  <div className="absolute bottom-1 right-1 w-3 h-3 border-b-2 border-r-2 border-emerald-400" />
                </div>
                <span className="text-[10px] text-emerald-300 mt-2 font-mono tracking-wider bg-slate-950/80 px-2.5 py-1 rounded-md border border-emerald-500/30">
                  Arahkan kamera ke barcode / QR
                </span>
              </div>
            )}

            {/* Camera Error / Fallback State */}
            {cameraError && (
              <div className="p-6 text-center text-slate-300 space-y-2">
                <Camera className="w-10 h-10 mx-auto text-amber-400 opacity-60" />
                <p className="text-xs font-semibold">{cameraError}</p>
                <button
                  type="button"
                  onClick={startCamera}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 text-xs font-semibold text-white hover:bg-slate-700 flex items-center gap-1 mx-auto"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Coba Lagi Kamera</span>
                </button>
              </div>
            )}

            {/* Scanned Confirmation Pill */}
            {scannedFeedback && (
              <div className="absolute bottom-3 left-4 right-4 p-2 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-lg animate-in zoom-in-95">
                <CheckCircle2 className="w-4 h-4" />
                <span>{scannedFeedback}</span>
              </div>
            )}
          </div>

          {/* Quick Barcode / Manual Input */}
          <div className="space-y-2 pt-1">
            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
              Input Cepat atau Ketik Barcode / SKU Manual:
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && manualCode.trim()) {
                      handleDetectedCode(manualCode);
                    }
                  }}
                  placeholder="Contoh: 899100220002 atau BR-ROJO-10KG"
                  className="w-full pl-3 pr-8 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/70 dark:bg-slate-900/70 text-slate-900 dark:text-white font-mono text-xs focus:ring-2 focus:ring-emerald-500 outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  if (manualCode.trim()) handleDetectedCode(manualCode);
                }}
                disabled={!manualCode.trim()}
                className="px-3 py-2 rounded-xl font-semibold text-xs text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 transition-colors flex items-center gap-1 cursor-pointer"
              >
                <span>Proses</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Quick Presets from Catalog */}
            <div className="pt-2">
              <span className="text-[10px] text-slate-400 block mb-1">
                Akses Cepat Produk Toko (Barcode / SKU):
              </span>
              <div className="flex flex-wrap gap-1.5">
                {storage.getProducts().slice(0, 4).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleDetectedCode(p.barcode || p.sku)}
                    className="text-[10px] px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-slate-600 dark:text-slate-300 transition-colors font-mono"
                  >
                    {p.name.slice(0, 18)}... ({p.barcode || p.sku})
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
