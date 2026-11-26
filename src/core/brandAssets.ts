/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import defaultLogoImg from '../assets/images/mitastock_logo_1794920657880.jpg';
import glassMeshWallpaper from '../assets/images/wallpaper_glass_mesh_1794920657555.jpg';
import rockSlateWallpaper from '../assets/images/wallpaper_rock_slate_1794920658214.jpg';
import { GlassThemeConfig } from '../types';

export const DEFAULT_MITASTOCK_LOGO = defaultLogoImg;
export const WALLPAPER_GLASS_MESH = glassMeshWallpaper;
export const WALLPAPER_ROCK_SLATE = rockSlateWallpaper;

export const WALLPAPER_PRESETS: {
  id: NonNullable<GlassThemeConfig['wallpaperPreset']>;
  label: string;
  description: string;
  previewUrl?: string;
  cssValue: string;
}[] = [
  {
    id: 'none',
    label: 'Bawaan Bersih',
    description: 'Kanvas arsitektural netral tanpa foto latar',
    cssValue: 'none',
  },
  {
    id: 'glass-mesh',
    label: 'Glass Mesh',
    description: 'Gradasi lembut biru-emerald modern',
    previewUrl: WALLPAPER_GLASS_MESH,
    cssValue: `url("${WALLPAPER_GLASS_MESH}")`,
  },
  {
    id: 'rock-slate',
    label: 'Rock Basalt',
    description: 'Tekstur batu arsitektural gelap berkarakter',
    previewUrl: WALLPAPER_ROCK_SLATE,
    cssValue: `url("${WALLPAPER_ROCK_SLATE}")`,
  },
  {
    id: 'emerald-aurora',
    label: 'Emerald Aurora',
    description: 'Pendar cahaya hijau lembut khas MitaStock',
    cssValue:
      'radial-gradient(85% 65% at 15% 10%, rgba(16, 185, 129, 0.28) 0%, transparent 65%), radial-gradient(75% 60% at 85% 85%, rgba(56, 189, 248, 0.2) 0%, transparent 65%)',
  },
];

export function resolveWallpaperCss(config: GlassThemeConfig): string {
  const preset = config.wallpaperPreset || 'none';
  if (preset === 'custom' && config.wallpaperCustomUrl) {
    return `url("${config.wallpaperCustomUrl}")`;
  }
  const found = WALLPAPER_PRESETS.find((p) => p.id === preset);
  return found?.cssValue || 'none';
}
