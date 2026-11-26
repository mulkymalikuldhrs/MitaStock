/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { Sliders, X, Check, RefreshCw, Eye, CheckCircle2, Sun, Moon, Monitor, Image as ImageIcon, Upload } from 'lucide-react';
import { GlassThemeConfig, AppSettings, DesignSurfaceStyle } from '../types';
import { isValidHexColor, normalizeHexColor } from '../core/glassTheme';
import { WALLPAPER_PRESETS } from '../core/brandAssets';
import { compressImageToBase64 } from '../core/imageProcessor';
import { useTheme } from '../core/useTheme';

export interface GlassCustomizerModalProps {
  isOpen: boolean;
  onClose: () => void;
  isDark?: boolean;
  onSaved?: () => void;
}

export const COLOR_PRESETS = [
  { name: 'Emerald Hijau', hex: '#059669' },
  { name: 'Sapphire Biru', hex: '#2563eb' },
  { name: 'Amethyst Ungu', hex: '#7c3aed' },
  { name: 'Ruby Merah', hex: '#e11d48' },
  { name: 'Amber Oranye', hex: '#d97706' },
  { name: 'Teal Laut', hex: '#0d9488' },
  { name: 'Cyber Cyan', hex: '#0891b2' },
  { name: 'Obsidian Batu', hex: '#334155' },
];

export const DESIGN_STYLE_OPTIONS: {
  id: DesignSurfaceStyle;
  label: string;
  desc: string;
}[] = [
  { id: 'skeuomorphism', label: 'Skeuomorphism', desc: 'Panel 3D timbul bertekstur metalik, tombol fisik & lekukan taktil' },
  { id: 'glassmorphism', label: 'Glassmorphism', desc: 'Kaca buram modern dengan kilau tepi halus' },
  { id: 'neomorphism', label: 'Neomorphism', desc: 'Permukaan timbul lembut dengan bayangan taktil' },
  { id: 'mono', label: 'Mono', desc: 'Kontras tinggi tegas bergaya editorial monokrom' },
  { id: 'minimal', label: 'Minimal', desc: 'Bersih rata dengan garis batas tipis super rapi' },
  { id: 'rock', label: 'Rock', desc: 'Permukaan tegas bergaya batu basalt kokoh' },
];

export const GlassCustomizerModal: React.FC<GlassCustomizerModalProps> = ({
  isOpen,
  onClose,
  onSaved,
}) => {
  const {
    glassTheme,
    themePreference,
    setThemePreference,
    previewGlassTheme,
    updateGlassTheme,
    revertGlassThemePreview,
    resetGlassTheme,
  } = useTheme();

  const [hexInput, setHexInput] = useState(glassTheme.primaryHex || '#059669');
  const [savedFeedback, setSavedFeedback] = useState(false);
  const wallpaperInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setHexInput(glassTheme.primaryHex || '#059669');
  }, [glassTheme.primaryHex, isOpen]);

  if (!isOpen) return null;

  const handlePreviewUpdate = (partial: Partial<GlassThemeConfig>) => {
    if (partial.primaryHex !== undefined) {
      setHexInput(partial.primaryHex);
      if (!isValidHexColor(partial.primaryHex)) {
        return;
      }
      partial = { ...partial, primaryHex: normalizeHexColor(partial.primaryHex) };
    }
    previewGlassTheme(partial);
  };

  const handleUploadWallpaper = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const b64 = await compressImageToBase64(file, 1280, 0.78);
      handlePreviewUpdate({
        wallpaperPreset: 'custom',
        wallpaperCustomUrl: b64,
        wallpaperOpacity: glassTheme.wallpaperOpacity ?? 0.35,
      });
    } catch {
      // ignore invalid image
    }
  };

  const handleSave = () => {
    const finalHex = isValidHexColor(hexInput)
      ? normalizeHexColor(hexInput)
      : glassTheme.primaryHex;
    updateGlassTheme({ ...glassTheme, primaryHex: finalHex }, true);
    setSavedFeedback(true);
    if (onSaved) onSaved();
    setTimeout(() => {
      setSavedFeedback(false);
      onClose();
    }, 350);
  };

  const handleCancel = () => {
    revertGlassThemePreview();
    onClose();
  };

  const handleReset = () => {
    resetGlassTheme(false);
  };

  const themeOptions: { value: AppSettings['themePreference']; label: string; icon: React.ReactNode }[] = [
    { value: 'light', label: 'Terang', icon: <Sun className="w-3.5 h-3.5" /> },
    { value: 'dark', label: 'Gelap', icon: <Moon className="w-3.5 h-3.5" /> },
    { value: 'system', label: 'Sistem', icon: <Monitor className="w-3.5 h-3.5" /> },
  ];

  const activeStyle = glassTheme.designStyle || 'skeuomorphism';
  const activeWallpaper = glassTheme.wallpaperPreset || 'none';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 animate-in fade-in duration-200">
      <div className="glass-card w-full max-w-xl rounded-3xl shadow-2xl border border-slate-200/80 dark:border-slate-800/80 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200/60 dark:border-slate-800/60 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl skeuo-well text-emerald-600 dark:text-emerald-400">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white text-sm">
                Gaya Tampilan, Warna & Wallpaper
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Pilih Skeuomorphism, Glassmorphism, Neomorphism, Mono, Minimal, atau Rock
              </p>
            </div>
          </div>
          <button
            onClick={handleCancel}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body Form */}
        <div className="p-6 space-y-5 text-xs overflow-y-auto">
          {/* Live Preview Box */}
          <div className="p-4 rounded-2xl glass-card space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                <Eye className="w-4 h-4 text-emerald-600" />
                <span>Pratinjau Permukaan ({activeStyle})</span>
              </span>
              <span className="font-mono text-[11px] font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <span
                  className="w-3.5 h-3.5 rounded-full border border-slate-300 shadow-xs inline-block"
                  style={{ backgroundColor: glassTheme.primaryHex }}
                />
                <span>{glassTheme.primaryHex.toUpperCase()}</span>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                className="px-3 py-1.5 rounded-xl text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 shadow-xs transition-colors cursor-pointer"
              >
                Tombol Primer
              </button>
              <span className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                Status Aktif
              </span>
              <span className="font-mono font-bold text-xs text-emerald-600 tabular-nums">
                Rp 1.250.000
              </span>
            </div>
          </div>

          {/* 5 Surface Design Styles */}
          <div className="space-y-2">
            <label className="block font-semibold text-slate-700 dark:text-slate-300">
              Gaya Permukaan (Design Style):
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {DESIGN_STYLE_OPTIONS.map((styleOpt) => {
                const selected = activeStyle === styleOpt.id;
                return (
                  <button
                    key={styleOpt.id}
                    type="button"
                    onClick={() => handlePreviewUpdate({ designStyle: styleOpt.id })}
                    className={`p-2.5 rounded-xl text-left transition-all cursor-pointer ${
                      selected
                        ? 'skeuo-btn-primary'
                        : 'skeuo-btn-secondary'
                    }`}
                  >
                    <div className="font-bold text-[11px]">{styleOpt.label}</div>
                    <div className={`text-[10px] leading-snug mt-0.5 ${selected ? 'text-emerald-50' : 'text-slate-500 dark:text-slate-400'}`}>
                      {styleOpt.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Theme Mode Selector */}
          <div className="space-y-2">
            <label className="block font-semibold text-slate-700 dark:text-slate-300">
              Mode Cahaya:
            </label>
            <div className="grid grid-cols-3 gap-2">
              {themeOptions.map((opt) => {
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
          </div>

          {/* Custom Wallpaper Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-emerald-600" />
                <span>Wallpaper Latar Aplikasi:</span>
              </label>
              <button
                type="button"
                onClick={() => wallpaperInputRef.current?.click()}
                className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
              >
                <Upload className="w-3 h-3" />
                <span>Unggah Foto Sendiri</span>
              </button>
              <input
                ref={wallpaperInputRef}
                type="file"
                accept="image/*"
                onChange={handleUploadWallpaper}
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
                    onClick={() => handlePreviewUpdate({ wallpaperPreset: wp.id })}
                    className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
                      selected
                        ? 'border-emerald-600 ring-2 ring-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-950/50'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div
                      className="w-full h-10 rounded-lg mb-1.5 border border-slate-200/70 dark:border-slate-700/70 bg-slate-100 dark:bg-slate-900 bg-cover bg-center"
                      style={{
                        backgroundImage: wp.previewUrl
                          ? `url("${wp.previewUrl}")`
                          : wp.id === 'emerald-aurora'
                            ? wp.cssValue
                            : 'none',
                      }}
                    />
                    <div className="font-bold text-[10px] truncate">{wp.label}</div>
                  </button>
                );
              })}
            </div>

            {activeWallpaper !== 'none' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span>Kecerahan Wallpaper:</span>
                    <span className="font-mono font-bold text-emerald-600">
                      {Math.round((glassTheme.wallpaperOpacity ?? 0.35) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0.1"
                    max="0.85"
                    step="0.05"
                    value={glassTheme.wallpaperOpacity ?? 0.35}
                    onChange={(e) => handlePreviewUpdate({ wallpaperOpacity: parseFloat(e.target.value) })}
                    className="w-full accent-emerald-600 cursor-pointer"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span>Blur Wallpaper:</span>
                    <span className="font-mono font-bold text-emerald-600">
                      {glassTheme.wallpaperBlur ?? 2} px
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="20"
                    step="1"
                    value={glassTheme.wallpaperBlur ?? 2}
                    onChange={(e) => handlePreviewUpdate({ wallpaperBlur: parseInt(e.target.value, 10) })}
                    className="w-full accent-emerald-600 cursor-pointer"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Color Presets */}
          <div className="space-y-2">
            <label className="block font-semibold text-slate-700 dark:text-slate-300">
              Warna Aksen Utama Toko:
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {COLOR_PRESETS.map((p) => {
                const isSelected = glassTheme.primaryHex.toLowerCase() === p.hex.toLowerCase();
                return (
                  <button
                    key={p.hex}
                    type="button"
                    onClick={() => handlePreviewUpdate({ primaryHex: p.hex })}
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

            <div className="flex items-center gap-2.5 pt-1">
              <span className="text-[11px] text-slate-500">Pilih Bebas:</span>
              <input
                type="color"
                value={normalizeHexColor(hexInput, glassTheme.primaryHex)}
                onChange={(e) => handlePreviewUpdate({ primaryHex: e.target.value })}
                className="w-8 h-8 rounded-lg cursor-pointer border border-slate-300 dark:border-slate-700 bg-transparent"
              />
              <input
                type="text"
                value={hexInput}
                onChange={(e) => handlePreviewUpdate({ primaryHex: e.target.value })}
                placeholder="#059669"
                maxLength={7}
                className="w-24 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 font-mono text-xs uppercase bg-white dark:bg-slate-900"
              />
            </div>
          </div>

          {/* Glass Opacity & Blur */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <div className="flex justify-between font-medium text-slate-700 dark:text-slate-300">
                <span>Kepadatan Panel:</span>
                <span className="font-mono font-bold text-emerald-600">
                  {Math.round(glassTheme.glassOpacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min="0.25"
                max="0.96"
                step="0.05"
                value={glassTheme.glassOpacity}
                onChange={(e) => handlePreviewUpdate({ glassOpacity: parseFloat(e.target.value) })}
                className="w-full accent-emerald-600 cursor-pointer"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between font-medium text-slate-700 dark:text-slate-300">
                <span>Intensitas Blur:</span>
                <span className="font-mono font-bold text-emerald-600">
                  {glassTheme.glassBlur} px
                </span>
              </div>
              <input
                type="range"
                min="4"
                max="32"
                step="2"
                value={glassTheme.glassBlur}
                onChange={(e) => handlePreviewUpdate({ glassBlur: parseInt(e.target.value, 10) })}
                className="w-full accent-emerald-600 cursor-pointer"
              />
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200/60 dark:border-slate-800/60 flex items-center justify-between bg-slate-50/50 dark:bg-slate-900/50">
          <button
            type="button"
            onClick={handleReset}
            className="text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 flex items-center gap-1.5 text-xs cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Reset Standar</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCancel}
              className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 font-semibold cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-5 py-2 rounded-xl font-semibold text-white bg-emerald-600 hover:bg-emerald-500 shadow-sm flex items-center gap-1.5 cursor-pointer"
            >
              {savedFeedback ? (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Tersimpan!</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  <span>Terapkan & Simpan</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
