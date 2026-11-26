/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Product } from '../types';

export interface ProductSpecMeta {
  weightOrVolume?: string;
  packCount?: string;
  variant?: string;
  categoryKey: string;
  summary: string;
}

const CATEGORY_PALETTE: Record<string, { bg: string; accent: string; badge: string; glyph: string }> = {
  sembako: { bg: '#ecfdf5', accent: '#059669', badge: '#065f46', glyph: 'S' },
  minuman: { bg: '#eff6ff', accent: '#2563eb', badge: '#1e40af', glyph: 'M' },
  makanan: { bg: '#fffbeb', accent: '#d97706', badge: '#92400e', glyph: 'F' },
  dapur: { bg: '#f5f3ff', accent: '#7c3aed', badge: '#5b21b6', glyph: 'D' },
  kebersihan: { bg: '#fdf2f8', accent: '#db2777', badge: '#9d174d', glyph: 'K' },
  default: { bg: '#f1f5f9', accent: '#475569', badge: '#1e293b', glyph: 'P' },
};

/**
 * Extracts structured weight, volume, packaging count & category hints from a product name & unit.
 */
export function extractProductSpecs(name: string, unit = 'pcs', categoryName = ''): ProductSpecMeta {
  const cleanName = String(name || '').trim();
  const weightMatch = cleanName.match(/(\d+(?:[.,]\d+)?\s*(?:kg|gr|gram|g|liter|ltr|l|ml|oz))/i);
  const packMatch = cleanName.match(/(\d+\s*(?:pcs|btl|botol|sachet|bks|bungkus|roll|pak|pack))/i);

  const lower = `${cleanName} ${categoryName}`.toLowerCase();
  let categoryKey = 'default';
  if (/beras|minyak|gula|tepung|telur|sembako/.test(lower)) categoryKey = 'sembako';
  else if (/air|mineral|aqua|kopi|teh|susu|sirup|minum/.test(lower)) categoryKey = 'minuman';
  else if (/mie|snack|biskuit|roti|coklat|makanan|kue/.test(lower)) categoryKey = 'makanan';
  else if (/bumbu|kecap|saus|garam|micin|dapur/.test(lower)) categoryKey = 'dapur';
  else if (/sabun|deterjen|sunlight|shampoo|pasta|bersih|pewangi/.test(lower)) categoryKey = 'kebersihan';

  const parts: string[] = [];
  if (weightMatch) parts.push(weightMatch[1].replace(/\s+/g, ' ').trim());
  if (packMatch) parts.push(packMatch[1].replace(/\s+/g, ' ').trim());
  if (parts.length === 0 && unit) parts.push(unit.toUpperCase());

  return {
    weightOrVolume: weightMatch?.[1]?.trim(),
    packCount: packMatch?.[1]?.trim(),
    categoryKey,
    summary: parts.join(' • '),
  };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Generates a realistic 3D isometric retail packaging thumbnail (box/pouch/bottle silhouette
 * with directional lighting, specular bevel, cast ground shadow, and embossed spec tag)
 * so products always look like tangible 3D merchandise even offline.
 */
export function buildGeneratedProductThumbnail(product: {
  name: string;
  unit?: string;
  categoryId?: string;
  categoryName?: string;
}): string {
  const specs = extractProductSpecs(product.name, product.unit, product.categoryName || product.categoryId);
  const palette = CATEGORY_PALETTE[specs.categoryKey] || CATEGORY_PALETTE.default;

  const words = product.name
    .replace(/\([^)]*\)/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const initials =
    words.length >= 2
      ? `${words[0][0] || ''}${words[1][0] || ''}`.toUpperCase()
      : (words[0] || 'MS').slice(0, 2).toUpperCase();

  const specBadge = (specs.weightOrVolume || specs.packCount || product.unit || 'PCS').slice(0, 8).toUpperCase();
  const isBottle = specs.categoryKey === 'minuman';
  const isSack = specs.categoryKey === 'sembako' && /kg|krg|beras|gula|tepung/i.test(product.name);

  const shapeSvg = isBottle
    ? `
      <!-- 3D Studio Bottle / Flask -->
      <ellipse cx="100" cy="144" rx="44" ry="10" fill="rgba(15,23,42,0.22)" />
      <path d="M84 30 L116 30 L114 48 L128 62 L128 134 C128 140 116 144 100 144 C84 144 72 140 72 134 L72 62 L86 48 Z" fill="url(#frontFace)" stroke="${palette.badge}" stroke-opacity="0.35" stroke-width="1.5" />
      <path d="M84 30 L116 30 L116 39 C116 42 84 42 84 39 Z" fill="${palette.badge}" />
      <path d="M77 64 L88 53 L88 139 L77 136 Z" fill="rgba(255,255,255,0.42)" />
      <rect x="75" y="76" width="50" height="36" rx="4" fill="#ffffff" fill-opacity="0.92" stroke="${palette.accent}" stroke-opacity="0.4" />
      <text x="100" y="95" text-anchor="middle" dominant-baseline="central" font-family="system-ui, sans-serif" font-weight="800" font-size="18" fill="${palette.badge}">${escapeXml(initials)}</text>
    `
    : isSack
    ? `
      <!-- 3D Standing Gusset Bag / Sack -->
      <ellipse cx="100" cy="144" rx="52" ry="11" fill="rgba(15,23,42,0.24)" />
      <path d="M58 46 Q100 36 142 46 L148 132 Q100 146 52 132 Z" fill="url(#frontFace)" stroke="${palette.badge}" stroke-opacity="0.35" stroke-width="1.5" />
      <path d="M62 46 Q100 38 138 46 L136 55 Q100 49 64 55 Z" fill="url(#topFace)" />
      <path d="M56 54 L70 57 L66 134 L53 130 Z" fill="rgba(255,255,255,0.28)" />
      <path d="M132 52 L142 49 L147 131 L134 136 Z" fill="rgba(15,23,42,0.16)" />
      <rect x="68" y="68" width="64" height="44" rx="6" fill="#ffffff" fill-opacity="0.94" stroke="${palette.accent}" stroke-opacity="0.45" />
      <text x="100" y="91" text-anchor="middle" dominant-baseline="central" font-family="system-ui, sans-serif" font-weight="800" font-size="22" fill="${palette.badge}">${escapeXml(initials)}</text>
    `
    : `
      <!-- 3D Isometric Retail Carton Box -->
      <ellipse cx="100" cy="146" rx="56" ry="12" fill="rgba(15,23,42,0.24)" />
      <!-- Top Face -->
      <polygon points="100,28 152,50 100,72 48,50" fill="url(#topFace)" stroke="${palette.badge}" stroke-opacity="0.28" stroke-width="1.2" />
      <!-- Left Lit Face -->
      <polygon points="48,50 100,72 100,138 48,116" fill="url(#frontFace)" stroke="${palette.badge}" stroke-opacity="0.28" stroke-width="1.2" />
      <!-- Right Shaded Face -->
      <polygon points="100,72 152,50 152,116 100,138" fill="url(#sideFace)" stroke="${palette.badge}" stroke-opacity="0.32" stroke-width="1.2" />
      <!-- Packing Tape Specular Strip -->
      <polygon points="91,32 109,39 109,68 91,61" fill="rgba(255,255,255,0.42)" />
      <!-- Front Label Sticker -->
      <polygon points="56,66 92,81 92,119 56,104" fill="#ffffff" fill-opacity="0.93" />
      <text x="74" y="93" text-anchor="middle" dominant-baseline="central" transform="skewY(22)" font-family="system-ui, sans-serif" font-weight="800" font-size="16" fill="${palette.badge}">${escapeXml(initials)}</text>
      <!-- Barcode Lines on Side Face -->
      <g opacity="0.65">
        <line x1="112" y1="108" x2="112" y2="122" stroke="#ffffff" stroke-width="2" />
        <line x1="117" y1="106" x2="117" y2="120" stroke="#ffffff" stroke-width="1.2" />
        <line x1="122" y1="104" x2="122" y2="118" stroke="#ffffff" stroke-width="2.5" />
        <line x1="128" y1="101" x2="128" y2="115" stroke="#ffffff" stroke-width="1.5" />
        <line x1="134" y1="99" x2="134" y2="113" stroke="#ffffff" stroke-width="2" />
      </g>
    `;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 180" width="200" height="180">
    <defs>
      <radialGradient id="studioBg" cx="50%" cy="40%" r="65%">
        <stop offset="0%" stop-color="#ffffff" />
        <stop offset="68%" stop-color="${palette.bg}" />
        <stop offset="100%" stop-color="#dde4ee" />
      </radialGradient>
      <linearGradient id="topFace" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#ffffff" />
        <stop offset="100%" stop-color="${palette.bg}" />
      </linearGradient>
      <linearGradient id="frontFace" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${palette.accent}" stop-opacity="0.92" />
        <stop offset="100%" stop-color="${palette.badge}" />
      </linearGradient>
      <linearGradient id="sideFace" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${palette.badge}" />
        <stop offset="100%" stop-color="#0f172a" />
      </linearGradient>
    </defs>
    <rect width="200" height="180" rx="20" fill="url(#studioBg)" />
    ${shapeSvg}
    <rect x="52" y="150" width="96" height="22" rx="7" fill="${palette.badge}" />
    <text x="100" y="161" text-anchor="middle" dominant-baseline="central" font-family="system-ui, -apple-system, sans-serif" font-weight="800" font-size="11" letter-spacing="0.6" fill="#ffffff">${escapeXml(specBadge)}</text>
  </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * Calls server endpoint to automatically identify & fetch a product image from name, barcode, weight/size & category.
 */
export async function autoIdentifyProductPhoto(input: {
  name: string;
  barcode?: string;
  categoryName?: string;
  unit?: string;
}): Promise<{ imageUrl: string; imageSource: 'auto' | 'generated'; specsSummary: string; matchedTitle?: string }> {
  const specs = extractProductSpecs(input.name, input.unit, input.categoryName);
  const fallbackSvg = buildGeneratedProductThumbnail({
    name: input.name,
    unit: input.unit,
    categoryName: input.categoryName,
  });

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { imageUrl: fallbackSvg, imageSource: 'generated', specsSummary: specs.summary };
  }

  try {
    const res = await fetch('/api/products/identify-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: input.name,
        barcode: input.barcode || '',
        categoryName: input.categoryName || '',
        unit: input.unit || '',
        specsSummary: specs.summary,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.imageUrl && typeof data.imageUrl === 'string') {
        return {
          imageUrl: data.imageUrl,
          imageSource: 'auto',
          specsSummary: data.specsSummary || specs.summary,
          matchedTitle: data.matchedTitle,
        };
      }
    }
  } catch {
    // Silent fallback to deterministic packaging emblem
  }

  return {
    imageUrl: fallbackSvg,
    imageSource: 'generated',
    specsSummary: specs.summary,
  };
}

export function resolveProductThumbnailUrl(product: Pick<Product, 'name' | 'unit' | 'categoryId' | 'imageUrl'>): string {
  if (product.imageUrl && product.imageUrl.trim()) {
    return product.imageUrl;
  }
  return buildGeneratedProductThumbnail(product);
}
