#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, 'dist');
const ANDROID_ASSETS_PUBLIC = path.join(ROOT, 'android', 'app', 'src', 'main', 'assets', 'public');

if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
  console.error('dist/index.html belum ada. Jalankan "npm run build" terlebih dahulu.');
  process.exit(1);
}

fs.rmSync(ANDROID_ASSETS_PUBLIC, { recursive: true, force: true });
fs.mkdirSync(ANDROID_ASSETS_PUBLIC, { recursive: true });
fs.cpSync(DIST_DIR, ANDROID_ASSETS_PUBLIC, { recursive: true });

let fileCount = 0;
let totalBytes = 0;
const walk = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else {
      fileCount++;
      totalBytes += fs.statSync(full).size;
    }
  }
};
walk(ANDROID_ASSETS_PUBLIC);

console.log(
  `[Android Sync] Berhasil menyalin ${fileCount} berkas (${(totalBytes / 1024).toFixed(1)} KB) ke android/app/src/main/assets/public/`
);
