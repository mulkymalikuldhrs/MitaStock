/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { AppSettings, DesignSurfaceStyle, GlassThemeConfig } from '../types';
import { resolveWallpaperCss } from './brandAssets';

export function isValidHexColor(hex: string): boolean {
  return /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/.test(hex.trim());
}

export function normalizeHexColor(hex: string, fallback = '#059669'): string {
  const trimmed = hex.trim();
  if (/^#[0-9A-Fa-f]{6}$/.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  if (/^#[0-9A-Fa-f]{3}$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

function parseHexToRgb(hex: string): { r: number; g: number; b: number } {
  const normalized = normalizeHexColor(hex);
  const clean = normalized.slice(1);
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function adjustBrightness(r: number, g: number, b: number, percent: number): string {
  const factor = percent / 100;
  const newR = Math.round(factor > 0 ? r + (255 - r) * factor : r * (1 + factor));
  const newG = Math.round(factor > 0 ? g + (255 - g) * factor : g * (1 + factor));
  const newB = Math.round(factor > 0 ? b + (255 - b) * factor : b * (1 + factor));
  return `rgb(${Math.max(0, Math.min(255, newR))}, ${Math.max(0, Math.min(255, newG))}, ${Math.max(0, Math.min(255, newB))})`;
}

export function resolveThemeMode(preference: AppSettings['themePreference'] = 'system'): 'light' | 'dark' {
  if (preference === 'dark' || preference === 'light') {
    return preference;
  }
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

export function applyGlassTheme(config: GlassThemeConfig, isDark?: boolean): void {
  if (typeof document === 'undefined') return;

  const root = document.documentElement;
  const darkMode = typeof isDark === 'boolean' ? isDark : root.classList.contains('dark');
  const styleMode: DesignSurfaceStyle = config.designStyle || 'skeuomorphism';
  root.setAttribute('data-design-style', styleMode);

  // Primary color & RGB
  const hex = normalizeHexColor(config.primaryHex || '#059669');
  const { r, g, b } = parseHexToRgb(hex);

  root.style.setProperty('--primary-color', hex);
  root.style.setProperty('--primary-rgb', `${r}, ${g}, ${b}`);

  // Dynamic Tailwind accent palette overrides for instant real-time UI updates
  root.style.setProperty('--color-emerald-50', `rgba(${r}, ${g}, ${b}, 0.09)`);
  root.style.setProperty('--color-emerald-100', `rgba(${r}, ${g}, ${b}, 0.17)`);
  root.style.setProperty('--color-emerald-200', `rgba(${r}, ${g}, ${b}, 0.3)`);
  root.style.setProperty('--color-emerald-300', `rgba(${r}, ${g}, ${b}, 0.48)`);
  root.style.setProperty('--color-emerald-400', adjustBrightness(r, g, b, 28));
  root.style.setProperty('--color-emerald-500', adjustBrightness(r, g, b, 14));
  root.style.setProperty('--color-emerald-600', hex);
  root.style.setProperty('--color-emerald-700', adjustBrightness(r, g, b, -14));
  root.style.setProperty('--color-emerald-800', adjustBrightness(r, g, b, -28));
  root.style.setProperty('--color-emerald-900', adjustBrightness(r, g, b, -45));
  root.style.setProperty(
    '--color-emerald-950',
    darkMode ? `rgba(${r}, ${g}, ${b}, 0.35)` : `rgba(${r}, ${g}, ${b}, 0.12)`
  );

  // Wallpaper variables
  const wallpaperCss = resolveWallpaperCss(config);
  const wallpaperOpacity = Math.max(0.05, Math.min(0.85, config.wallpaperOpacity ?? 0.35));
  const wallpaperBlur = Math.max(0, Math.min(24, config.wallpaperBlur ?? 2));
  root.style.setProperty('--app-wallpaper-image', wallpaperCss);
  root.style.setProperty('--app-wallpaper-opacity', wallpaperCss === 'none' ? '0' : String(wallpaperOpacity));
  root.style.setProperty('--app-wallpaper-blur', `${wallpaperBlur}px`);

  // Blur, saturation & surface physics tuned per designStyle
  const baseBlur = Math.max(4, Math.min(32, config.glassBlur ?? 12));
  const blur =
    styleMode === 'minimal' || styleMode === 'mono' || styleMode === 'skeuomorphism'
      ? 0
      : styleMode === 'neomorphism'
        ? 6
        : baseBlur;
  const saturation = Math.max(80, Math.min(180, config.saturation ?? 125));
  root.style.setProperty('--glass-blur', `${blur}px`);
  root.style.setProperty('--glass-saturation', `${saturation}%`);

  const opacity = Math.max(0.25, Math.min(0.97, config.glassOpacity ?? 0.88));
  const hoverOpacity = Math.min(0.98, opacity + 0.08);
  const rimActive = config.borderGlow !== false;

  if (styleMode === 'skeuomorphism') {
    if (darkMode) {
      root.style.setProperty(
        '--glass-bg',
        'linear-gradient(180deg, #222a3a 0%, #1a202e 60%, #141925 100%)'
      );
      root.style.setProperty(
        '--glass-bg-hover',
        'linear-gradient(180deg, #273042 0%, #1e2535 60%, #171d2a 100%)'
      );
      root.style.setProperty('--glass-border', 'rgba(255, 255, 255, 0.14)');
      root.style.setProperty(
        '--glass-nav-bg',
        'linear-gradient(180deg, #202736 0%, #161b26 100%)'
      );
      root.style.setProperty('--glass-rim-opacity', rimActive ? '0.28' : '0.14');
      root.style.setProperty('--glass-rim-tail', `rgba(${r}, ${g}, ${b}, 0.25)`);
      root.style.setProperty('--glass-grain-opacity', '0.035');
      root.style.setProperty(
        '--glass-shadow',
        '0 10px 24px rgba(0, 0, 0, 0.56), 0 2px 5px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.16), inset 0 -2px 0 rgba(0, 0, 0, 0.55)'
      );
      root.style.setProperty(
        '--glass-shadow-hover',
        '0 14px 28px rgba(0, 0, 0, 0.65), 0 3px 6px rgba(0, 0, 0, 0.48), inset 0 1px 0 rgba(255, 255, 255, 0.22), inset 0 -2px 0 rgba(0, 0, 0, 0.6)'
      );
      root.style.setProperty('--skeuo-well-bg', '#0e131c');
      root.style.setProperty('--skeuo-well-border', 'rgba(255, 255, 255, 0.08)');
      root.style.setProperty(
        '--skeuo-well-shadow',
        'inset 0 2px 6px rgba(0, 0, 0, 0.72), inset 0 1px 2px rgba(0, 0, 0, 0.5), 0 1px 0 rgba(255, 255, 255, 0.09)'
      );
      root.style.setProperty('--glass-ambient-primary', `rgba(${r}, ${g}, ${b}, 0.11)`);
      root.style.setProperty('--glass-ambient-secondary', 'rgba(15, 23, 42, 0.28)');
    } else {
      root.style.setProperty(
        '--glass-bg',
        'linear-gradient(180deg, #ffffff 0%, #f5f7fa 62%, #e9edf3 100%)'
      );
      root.style.setProperty(
        '--glass-bg-hover',
        'linear-gradient(180deg, #ffffff 0%, #f8f9fc 62%, #eef2f7 100%)'
      );
      root.style.setProperty('--glass-border', 'rgba(15, 23, 42, 0.15)');
      root.style.setProperty(
        '--glass-nav-bg',
        'linear-gradient(180deg, #fcfdff 0%, #edf0f5 100%)'
      );
      root.style.setProperty('--glass-rim-opacity', rimActive ? '0.95' : '0.6');
      root.style.setProperty('--glass-rim-tail', `rgba(${r}, ${g}, ${b}, 0.16)`);
      root.style.setProperty('--glass-grain-opacity', '0.025');
      root.style.setProperty(
        '--glass-shadow',
        '0 7px 16px rgba(15, 23, 42, 0.12), 0 2px 4px rgba(15, 23, 42, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.96), inset 0 -2px 0 rgba(148, 163, 184, 0.34)'
      );
      root.style.setProperty(
        '--glass-shadow-hover',
        '0 11px 22px rgba(15, 23, 42, 0.15), 0 3px 6px rgba(15, 23, 42, 0.1), inset 0 1px 0 #ffffff, inset 0 -2px 0 rgba(148, 163, 184, 0.42)'
      );
      root.style.setProperty('--skeuo-well-bg', '#dfe4ec');
      root.style.setProperty('--skeuo-well-border', 'rgba(15, 23, 42, 0.14)');
      root.style.setProperty(
        '--skeuo-well-shadow',
        'inset 0 2px 5px rgba(15, 23, 42, 0.14), inset 0 1px 1px rgba(15, 23, 42, 0.09), 0 1px 0 rgba(255, 255, 255, 0.9)'
      );
      root.style.setProperty('--glass-ambient-primary', `rgba(${r}, ${g}, ${b}, 0.07)`);
      root.style.setProperty('--glass-ambient-secondary', 'rgba(148, 163, 184, 0.14)');
    }
    return;
  }

  // Fallback well values for non-skeuomorphism surface modes
  root.style.setProperty('--skeuo-well-bg', darkMode ? 'rgba(15, 23, 42, 0.65)' : 'rgba(241, 245, 249, 0.85)');
  root.style.setProperty('--skeuo-well-border', darkMode ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.1)');
  root.style.setProperty('--skeuo-well-shadow', 'inset 0 1px 2px rgba(0, 0, 0, 0.08)');

  if (styleMode === 'neomorphism') {
    if (darkMode) {
      root.style.setProperty('--glass-bg', '#161f30');
      root.style.setProperty('--glass-bg-hover', '#1b263b');
      root.style.setProperty('--glass-border', 'rgba(255, 255, 255, 0.04)');
      root.style.setProperty('--glass-nav-bg', '#131b2b');
      root.style.setProperty('--glass-rim-opacity', '0');
      root.style.setProperty('--glass-rim-tail', 'transparent');
      root.style.setProperty('--glass-grain-opacity', '0.015');
      root.style.setProperty(
        '--glass-shadow',
        '8px 8px 18px rgba(4, 7, 15, 0.72), -6px -6px 14px rgba(38, 52, 79, 0.35)'
      );
      root.style.setProperty(
        '--glass-shadow-hover',
        '10px 10px 22px rgba(4, 7, 15, 0.8), -7px -7px 16px rgba(45, 62, 95, 0.42)'
      );
    } else {
      root.style.setProperty('--glass-bg', '#eef2f6');
      root.style.setProperty('--glass-bg-hover', '#f3f6fa');
      root.style.setProperty('--glass-border', 'rgba(255, 255, 255, 0.65)');
      root.style.setProperty('--glass-nav-bg', '#edf1f6');
      root.style.setProperty('--glass-rim-opacity', '0');
      root.style.setProperty('--glass-rim-tail', 'transparent');
      root.style.setProperty('--glass-grain-opacity', '0.01');
      root.style.setProperty(
        '--glass-shadow',
        '8px 8px 18px rgba(163, 177, 198, 0.55), -6px -6px 16px rgba(255, 255, 255, 0.92)'
      );
      root.style.setProperty(
        '--glass-shadow-hover',
        '10px 10px 22px rgba(163, 177, 198, 0.65), -8px -8px 18px rgba(255, 255, 255, 0.98)'
      );
    }
    root.style.setProperty('--glass-ambient-primary', `rgba(${r}, ${g}, ${b}, 0.06)`);
    root.style.setProperty('--glass-ambient-secondary', 'rgba(148, 163, 184, 0.05)');
    return;
  }

  if (styleMode === 'mono') {
    if (darkMode) {
      root.style.setProperty('--glass-bg', 'rgba(12, 12, 14, 0.94)');
      root.style.setProperty('--glass-bg-hover', 'rgba(22, 22, 26, 0.97)');
      root.style.setProperty('--glass-border', 'rgba(255, 255, 255, 0.22)');
      root.style.setProperty('--glass-nav-bg', 'rgba(10, 10, 12, 0.96)');
      root.style.setProperty('--glass-shadow', '0 4px 0 rgba(255, 255, 255, 0.08)');
      root.style.setProperty('--glass-shadow-hover', '0 6px 0 rgba(255, 255, 255, 0.14)');
    } else {
      root.style.setProperty('--glass-bg', 'rgba(255, 255, 255, 0.97)');
      root.style.setProperty('--glass-bg-hover', '#ffffff');
      root.style.setProperty('--glass-border', 'rgba(15, 23, 42, 0.2)');
      root.style.setProperty('--glass-nav-bg', 'rgba(255, 255, 255, 0.98)');
      root.style.setProperty('--glass-shadow', '0 3px 0 rgba(15, 23, 42, 0.08)');
      root.style.setProperty('--glass-shadow-hover', '0 5px 0 rgba(15, 23, 42, 0.14)');
    }
    root.style.setProperty('--glass-rim-opacity', '0');
    root.style.setProperty('--glass-rim-tail', 'transparent');
    root.style.setProperty('--glass-grain-opacity', '0');
    root.style.setProperty('--glass-ambient-primary', 'transparent');
    root.style.setProperty('--glass-ambient-secondary', 'transparent');
    return;
  }

  if (styleMode === 'minimal') {
    if (darkMode) {
      root.style.setProperty('--glass-bg', 'rgba(15, 23, 42, 0.92)');
      root.style.setProperty('--glass-bg-hover', 'rgba(24, 34, 56, 0.95)');
      root.style.setProperty('--glass-border', 'rgba(148, 163, 184, 0.16)');
      root.style.setProperty('--glass-nav-bg', 'rgba(11, 17, 30, 0.95)');
      root.style.setProperty('--glass-shadow', '0 1px 3px rgba(0, 0, 0, 0.28)');
      root.style.setProperty('--glass-shadow-hover', '0 4px 12px rgba(0, 0, 0, 0.36)');
    } else {
      root.style.setProperty('--glass-bg', 'rgba(255, 255, 255, 0.95)');
      root.style.setProperty('--glass-bg-hover', '#ffffff');
      root.style.setProperty('--glass-border', 'rgba(226, 232, 240, 0.95)');
      root.style.setProperty('--glass-nav-bg', 'rgba(255, 255, 255, 0.96)');
      root.style.setProperty('--glass-shadow', '0 1px 3px rgba(15, 23, 42, 0.04)');
      root.style.setProperty('--glass-shadow-hover', '0 4px 12px rgba(15, 23, 42, 0.08)');
    }
    root.style.setProperty('--glass-rim-opacity', '0');
    root.style.setProperty('--glass-rim-tail', 'transparent');
    root.style.setProperty('--glass-grain-opacity', '0');
    root.style.setProperty('--glass-ambient-primary', `rgba(${r}, ${g}, ${b}, 0.04)`);
    root.style.setProperty('--glass-ambient-secondary', 'transparent');
    return;
  }

  if (styleMode === 'rock') {
    if (darkMode) {
      root.style.setProperty('--glass-bg', `rgba(18, 20, 24, ${Math.max(0.8, opacity)})`);
      root.style.setProperty('--glass-bg-hover', 'rgba(26, 29, 36, 0.92)');
      root.style.setProperty('--glass-border', `rgba(${r}, ${g}, ${b}, 0.34)`);
      root.style.setProperty('--glass-nav-bg', 'rgba(12, 14, 18, 0.94)');
      root.style.setProperty(
        '--glass-shadow',
        `0 10px 26px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.12), inset 0 -2px 0 rgba(${r}, ${g}, ${b}, 0.22)`
      );
      root.style.setProperty(
        '--glass-shadow-hover',
        `0 14px 32px rgba(0, 0, 0, 0.65), inset 0 1px 0 rgba(255, 255, 255, 0.18), inset 0 -2px 0 rgba(${r}, ${g}, ${b}, 0.42)`
      );
    } else {
      root.style.setProperty('--glass-bg', `rgba(241, 243, 246, ${Math.max(0.84, opacity)})`);
      root.style.setProperty('--glass-bg-hover', 'rgba(248, 250, 252, 0.96)');
      root.style.setProperty('--glass-border', 'rgba(51, 65, 85, 0.28)');
      root.style.setProperty('--glass-nav-bg', 'rgba(226, 232, 240, 0.94)');
      root.style.setProperty(
        '--glass-shadow',
        `0 8px 20px rgba(15, 23, 42, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.75), inset 0 -2px 0 rgba(15, 23, 42, 0.12)`
      );
      root.style.setProperty(
        '--glass-shadow-hover',
        `0 12px 28px rgba(15, 23, 42, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.9), inset 0 -2px 0 rgba(${r}, ${g}, ${b}, 0.32)`
      );
    }
    root.style.setProperty('--glass-rim-opacity', rimActive ? '0.45' : '0.15');
    root.style.setProperty('--glass-rim-tail', `rgba(${r}, ${g}, ${b}, 0.35)`);
    root.style.setProperty('--glass-grain-opacity', '0.05');
    root.style.setProperty('--glass-ambient-primary', `rgba(${r}, ${g}, ${b}, 0.16)`);
    root.style.setProperty('--glass-ambient-secondary', 'rgba(15, 23, 42, 0.14)');
    return;
  }

  // Glassmorphism
  if (darkMode) {
    root.style.setProperty('--glass-bg', `rgba(15, 23, 42, ${opacity})`);
    root.style.setProperty('--glass-bg-hover', `rgba(20, 30, 52, ${hoverOpacity})`);
    root.style.setProperty('--glass-border', `rgba(255, 255, 255, ${rimActive ? 0.16 : 0.08})`);
    root.style.setProperty('--glass-nav-bg', `rgba(11, 16, 28, ${Math.min(0.95, opacity + 0.08)})`);
    root.style.setProperty('--glass-rim-opacity', rimActive ? '0.28' : '0.12');
    root.style.setProperty('--glass-rim-tail', `rgba(${r}, ${g}, ${b}, ${rimActive ? 0.22 : 0.08})`);
    root.style.setProperty('--glass-grain-opacity', '0.045');
    root.style.setProperty(
      '--glass-shadow',
      '0 8px 28px rgba(0, 0, 0, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.14), inset 0 -1px 0 rgba(0, 0, 0, 0.28)'
    );
    root.style.setProperty(
      '--glass-shadow-hover',
      '0 14px 36px rgba(0, 0, 0, 0.44), inset 0 1px 0 rgba(255, 255, 255, 0.22), inset 0 -1px 0 rgba(0, 0, 0, 0.32)'
    );
    root.style.setProperty('--glass-ambient-primary', `rgba(${r}, ${g}, ${b}, 0.13)`);
    root.style.setProperty('--glass-ambient-secondary', 'rgba(148, 163, 184, 0.08)');
  } else {
    root.style.setProperty('--glass-bg', `rgba(255, 255, 255, ${opacity})`);
    root.style.setProperty('--glass-bg-hover', `rgba(255, 255, 255, ${hoverOpacity})`);
    root.style.setProperty('--glass-border', `rgba(15, 23, 42, ${rimActive ? 0.1 : 0.06})`);
    root.style.setProperty('--glass-nav-bg', `rgba(255, 255, 255, ${Math.min(0.95, opacity + 0.08)})`);
    root.style.setProperty('--glass-rim-opacity', rimActive ? '0.85' : '0.45');
    root.style.setProperty('--glass-rim-tail', `rgba(${r}, ${g}, ${b}, ${rimActive ? 0.18 : 0.06})`);
    root.style.setProperty('--glass-grain-opacity', '0.03');
    root.style.setProperty(
      '--glass-shadow',
      '0 8px 28px rgba(15, 23, 42, 0.07), inset 0 1px 0 rgba(255, 255, 255, 0.72), inset 0 -1px 0 rgba(15, 23, 42, 0.05)'
    );
    root.style.setProperty(
      '--glass-shadow-hover',
      '0 14px 36px rgba(15, 23, 42, 0.11), inset 0 1px 0 rgba(255, 255, 255, 0.9), inset 0 -1px 0 rgba(15, 23, 42, 0.06)'
    );
    root.style.setProperty('--glass-ambient-primary', `rgba(${r}, ${g}, ${b}, 0.09)`);
    root.style.setProperty('--glass-ambient-secondary', 'rgba(100, 116, 139, 0.07)');
  }
}

export function applyThemeToDOM(
  themePreference: AppSettings['themePreference'],
  glassTheme: GlassThemeConfig
): 'light' | 'dark' {
  const resolved = resolveThemeMode(themePreference);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    if (resolved === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    applyGlassTheme(glassTheme, resolved === 'dark');
  }
  return resolved;
}
