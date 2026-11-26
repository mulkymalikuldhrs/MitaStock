import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePngRgba(width, height, pixels) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter None
    pixels.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function distToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const c1 = vx * wx + vy * wy;
  if (c1 <= 0) return Math.hypot(px - ax, py - ay);
  const c2 = vx * vx + vy * vy;
  if (c2 <= c1) return Math.hypot(px - bx, py - by);
  const b = c1 / c2;
  const pbX = ax + b * vx;
  const pbY = ay + b * vy;
  return Math.hypot(px - pbX, py - pbY);
}

function insideRoundedRect(x, y, rx, ry, rw, rh, rad) {
  if (x < rx || x > rx + rw || y < ry || y > ry + rh) return false;
  const cx = Math.min(Math.max(x, rx + rad), rx + rw - rad);
  const cy = Math.min(Math.max(y, ry + rad), ry + rh - rad);
  return Math.hypot(x - cx, y - cy) <= rad;
}

function renderIconPng(size, options = {}) {
  const { maskable = false, opaque = true } = options;
  const buf = Buffer.alloc(size * size * 4);
  const safeScale = maskable ? 0.64 : 0.78;

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const nx = (px + 0.5) / size; // 0..1
      const ny = (py + 0.5) / size; // 0..1

      // Background emerald gradient
      const t = (nx + ny) * 0.5;
      let r = Math.round(5 + (4 - 5) * t);
      let g = Math.round(150 + (120 - 150) * t);
      let b = Math.round(105 + (87 - 105) * t);
      let a = 255;

      // Outer corner rounding only when transparent (non-opaque non-maskable)
      if (!opaque && !maskable) {
        if (!insideRoundedRect(nx, ny, 0.02, 0.02, 0.96, 0.96, 0.21)) {
          a = 0;
        }
      }

      if (a > 0) {
        // Transform into centered glyph coordinates [-0.5..0.5] scaled by safeScale
        const gx = (nx - 0.5) / safeScale + 0.5;
        const gy = (ny - 0.5) / safeScale + 0.5;

        // Subtle inner rim ring
        if (
          insideRoundedRect(gx, gy, 0.06, 0.06, 0.88, 0.88, 0.16) &&
          !insideRoundedRect(gx, gy, 0.08, 0.08, 0.84, 0.84, 0.145)
        ) {
          r = Math.round(r * 0.78 + 255 * 0.22);
          g = Math.round(g * 0.78 + 255 * 0.22);
          b = Math.round(b * 0.78 + 255 * 0.22);
        }

        // Top awning trapezoid
        if (gy >= 0.15 && gy <= 0.30) {
          const roofProg = (gy - 0.15) / 0.15;
          const halfW = 0.23 + roofProg * 0.10;
          if (Math.abs(gx - 0.5) <= halfW) {
            r = 236;
            g = 253;
            b = 245;
          }
        }

        // Scallop trim bar under awning
        if (gy >= 0.30 && gy <= 0.37 && gx >= 0.16 && gx <= 0.84) {
          r = 167;
          g = 243;
          b = 208;
        }

        // White storefront card
        if (insideRoundedRect(gx, gy, 0.21, 0.42, 0.58, 0.42, 0.06)) {
          r = 255;
          g = 255;
          b = 255;

          // Emerald "M" glyph inside storefront card
          const strokeHalf = 0.042;
          const d1 = distToSegment(gx, gy, 0.32, 0.73, 0.32, 0.53);
          const d2 = distToSegment(gx, gy, 0.32, 0.53, 0.50, 0.67);
          const d3 = distToSegment(gx, gy, 0.50, 0.67, 0.68, 0.53);
          const d4 = distToSegment(gx, gy, 0.68, 0.53, 0.68, 0.73);
          const minDist = Math.min(d1, d2, d3, d4);
          if (minDist <= strokeHalf) {
            r = 5;
            g = 150;
            b = 105;
          }

          // Small status accent dot at top-right of card (design ornament inside icon mark)
          if (Math.hypot(gx - 0.71, gy - 0.48) <= 0.028) {
            r = 16;
            g = 185;
            b = 129;
          }
        }
      }

      const idx = (py * size + px) * 4;
      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = a;
    }
  }

  return encodePngRgba(size, size, buf);
}

const publicDir = path.resolve('public');
fs.mkdirSync(publicDir, { recursive: true });

const targets = [
  { out: path.join(publicDir, 'pwa-192x192.png'), size: 192, maskable: false, opaque: false },
  { out: path.join(publicDir, 'pwa-512x512.png'), size: 512, maskable: false, opaque: false },
  { out: path.join(publicDir, 'pwa-maskable-512x512.png'), size: 512, maskable: true, opaque: true },
  { out: path.join(publicDir, 'apple-touch-icon.png'), size: 180, maskable: false, opaque: true },
];

for (const t of targets) {
  const png = renderIconPng(t.size, { maskable: t.maskable, opaque: t.opaque });
  fs.writeFileSync(t.out, png);
  console.log(`Generated ${t.out} (${t.size}x${t.size}, ${png.length} bytes)`);
}

// Also generate Android mipmap launcher icons for APK/AAB packaging
const androidMipmaps = [
  { folder: 'mipmap-mdpi', size: 48 },
  { folder: 'mipmap-hdpi', size: 72 },
  { folder: 'mipmap-xhdpi', size: 96 },
  { folder: 'mipmap-xxhdpi', size: 144 },
  { folder: 'mipmap-xxxhdpi', size: 192 },
];
for (const m of androidMipmaps) {
  const dir = path.resolve('android', 'app', 'src', 'main', 'res', m.folder);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'ic_launcher.png'), renderIconPng(m.size, { maskable: false, opaque: true }));
  fs.writeFileSync(
    path.join(dir, 'ic_launcher_round.png'),
    renderIconPng(m.size, { maskable: true, opaque: true })
  );
}
console.log('Generated Android launcher icons across mipmap-* densities.');
