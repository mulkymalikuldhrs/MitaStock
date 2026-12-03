#!/usr/bin/env node
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const results = [];

function check(category, name, fn) {
  try {
    const detail = fn();
    results.push({ category, name, ok: true, detail: detail || 'OK' });
    console.log(`  [PASS] [${category}] ${name}${detail ? ` — ${detail}` : ''}`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    results.push({ category, name, ok: false, detail: msg });
    console.error(`  [FAIL] [${category}] ${name} — ${msg}`);
  }
}

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

function readText(relPath) {
  const full = path.join(ROOT, relPath);
  assert(fs.existsSync(full), `Missing file: ${relPath}`);
  return fs.readFileSync(full, 'utf8');
}

function assertPng(relPath) {
  const full = path.join(ROOT, relPath);
  assert(fs.existsSync(full), `Missing PNG: ${relPath}`);
  const buf = fs.readFileSync(full);
  assert(buf.length > 24, `PNG too small: ${relPath}`);
  assert(buf.subarray(0, 8).equals(PNG_MAGIC), `Invalid PNG signature: ${relPath}`);
}

function collectFiles(dirRel, exts) {
  const out = [];
  const rootDir = path.join(ROOT, dirRel);
  if (!fs.existsSync(rootDir)) return out;
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (exts.some((ext) => entry.name.endsWith(ext))) out.push(full);
    }
  };
  walk(rootDir);
  return out;
}

console.log('\n==============================================================');
console.log(' MitaStock Pre-Shipping Quality Gate (PWA + Multi-Platform)');
console.log('==============================================================\n');

// 1. TypeScript & Production Build
check('Build', 'TypeScript strict check (npm run lint)', () => {
  execSync('npm run lint', { cwd: ROOT, stdio: 'pipe' });
  return '0 TypeScript errors';
});

check('Build', 'Vite + PWA production bundle (npm run build)', () => {
  execSync('npm run build', { cwd: ROOT, stdio: 'pipe' });
  assert(fs.existsSync(path.join(ROOT, 'dist', 'index.html')), 'Missing dist/index.html');
  assert(fs.existsSync(path.join(ROOT, 'dist', 'manifest.webmanifest')), 'Missing dist/manifest.webmanifest');
  assert(fs.existsSync(path.join(ROOT, 'dist', 'sw.js')), 'Missing dist/sw.js');
  return 'dist/index.html, manifest.webmanifest, sw.js generated';
});

// 2. PWA Manifest & Icons
check('PWA', 'Manifest validity & icon rules', () => {
  const raw = readText('dist/manifest.webmanifest');
  const manifest = JSON.parse(raw);
  assert(typeof manifest.short_name === 'string' && manifest.short_name.length <= 12, 'short_name must be <= 12 chars');
  assert(manifest.display === 'standalone', `display must be standalone, got ${manifest.display}`);
  assert(Array.isArray(manifest.icons) && manifest.icons.length >= 3, 'Expected >= 3 icons');
  const hasAny = manifest.icons.some((i) => i.purpose === 'any');
  const hasMaskable = manifest.icons.some((i) => i.purpose === 'maskable');
  assert(hasAny && hasMaskable, 'Both purpose="any" and purpose="maskable" icons are required');
  return `${manifest.short_name}, ${manifest.icons.length} icons verified`;
});

check('PWA', 'Public PNG assets signature check', () => {
  const files = ['public/pwa-192x192.png', 'public/pwa-512x512.png', 'public/pwa-maskable-512x512.png', 'public/apple-touch-icon.png'];
  files.forEach(assertPng);
  return `${files.length} valid PNG icons`;
});

check('PWA', 'Workbox NetworkOnly rule for live agent/sync APIs', () => {
  const viteCfg = readText('vite.config.ts');
  assert(viteCfg.includes("handler: 'NetworkOnly'"), 'Missing NetworkOnly runtimeCaching rule');
  assert(viteCfg.includes('ai|agent|mcp|workspace|telegram|sync'), 'NetworkOnly pattern must exclude live AI/MCP/sync endpoints');
  return 'Live API routes excluded from SW cache';
});

// 3. Android Release Configuration (Priority)
check('Android', 'Capacitor config & AndroidManifest security', () => {
  const cap = readText('capacitor.config.ts');
  assert(cap.includes("appId: 'com.mitakeuna.mitastock'"), 'Invalid Capacitor appId');
  assert(cap.includes("webDir: 'dist'"), 'Capacitor webDir must be dist');

  const manifest = readText('android/app/src/main/AndroidManifest.xml');
  assert(manifest.includes('android:usesCleartextTraffic="false"'), 'AndroidManifest must set usesCleartextTraffic="false"');
  assert(manifest.includes('android:networkSecurityConfig="@xml/network_security_config"'), 'Missing networkSecurityConfig');
  assert(manifest.includes('android:hardwareAccelerated="true"'), 'hardwareAccelerated should be true');
  assert(manifest.includes('androidx.core.content.FileProvider'), 'Missing FileProvider');
  return 'Manifest HTTPS & hardware acceleration verified';
});

check('Android', 'Gradle R8 full mode, splits & resource shrinking', () => {
  const gradleProps = readText('android/gradle.properties');
  assert(gradleProps.includes('android.enableR8.fullMode=true'), 'R8 fullMode must be enabled');
  assert(gradleProps.includes('android.useAndroidX=true'), 'AndroidX must be enabled');

  const appGradle = readText('android/app/build.gradle');
  assert(appGradle.includes('minifyEnabled true'), 'Release minifyEnabled must be true');
  assert(appGradle.includes('shrinkResources true'), 'Release shrinkResources must be true');
  assert(appGradle.includes('crunchPngs true'), 'Release crunchPngs must be true');
  assert(appGradle.includes('universalApk true'), 'APK ABI split universalApk missing');
  assert(appGradle.includes('enableSplit = true'), 'AAB bundle split configuration missing');
  assert(appGradle.includes('signingConfigs'), 'Release signingConfigs missing');
  readText('android/keystore.properties.example');

  const proguard = readText('android/app/proguard-rules.pro');
  assert(proguard.includes('@android.webkit.JavascriptInterface'), 'ProGuard JavascriptInterface rule missing');
  return 'APK/AAB release shrinking, signing, ABI & bundle splits verified';
});

check('Android', 'Manifest referenced XML/Values resources & mipmap PNGs', () => {
  const netSec = readText('android/app/src/main/res/xml/network_security_config.xml');
  assert(netSec.includes('cleartextTrafficPermitted="false"'), 'Base cleartextTrafficPermitted must be false');
  readText('android/app/src/main/res/xml/file_paths.xml');
  const strings = readText('android/app/src/main/res/values/strings.xml');
  assert(strings.includes('<string name="app_name">MitaStock</string>'), 'strings.xml missing app_name');
  const styles = readText('android/app/src/main/res/values/styles.xml');
  assert(styles.includes('AppTheme.NoActionBarLaunch'), 'styles.xml missing launch theme');
  readText('android/app/src/main/res/values/colors.xml');

  const densities = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'];
  let count = 0;
  for (const d of densities) {
    assertPng(`android/app/src/main/res/mipmap-${d}/ic_launcher.png`);
    assertPng(`android/app/src/main/res/mipmap-${d}/ic_launcher_round.png`);
    count += 2;
  }
  return `5 XML/values files + ${count} mipmap launcher PNGs verified`;
});

check('Android', 'MainActivity, Gradle wrapper & synced assets bundle', () => {
  const mainAct = readText('android/app/src/main/java/com/mitakeuna/mitastock/MainActivity.java');
  assert(mainAct.includes('WebViewAssetLoader'), 'MainActivity must use WebViewAssetLoader');
  assert(mainAct.includes('MIXED_CONTENT_NEVER_ALLOW'), 'MainActivity must disallow mixed content');
  const wrapper = readText('android/gradle/wrapper/gradle-wrapper.properties');
  assert(wrapper.includes('gradle-8.9'), 'Gradle wrapper should specify gradle-8.9');
  execSync('node scripts/sync-android-assets.mjs', { cwd: ROOT, stdio: 'pipe' });
  readText('android/app/src/main/assets/public/index.html');
  return 'MainActivity, Gradle 8.9 wrapper & assets/public/index.html verified';
});

// 4. Desktop (Windows & macOS) + iOS Configs
check('Desktop', 'Windows & macOS Electron hardened config', () => {
  const mainCjs = readText('desktop/main.cjs');
  assert(mainCjs.includes('contextIsolation: true'), 'Electron contextIsolation must be true');
  assert(mainCjs.includes('nodeIntegration: false'), 'Electron nodeIntegration must be false');
  assert(mainCjs.includes('sandbox: true'), 'Electron sandbox must be true');

  const builder = JSON.parse(readText('desktop/electron-builder.json'));
  assert(builder.appId === 'com.mitakeuna.mitastock', 'Invalid desktop appId');
  assert(builder.win && Array.isArray(builder.win.target), 'Missing Windows target');
  assert(builder.mac && Array.isArray(builder.mac.target), 'Missing macOS target');
  return 'Windows NSIS/Portable & macOS DMG/ZIP verified';
});

check('iOS', 'Info.plist permissions & compliance keys', () => {
  const plist = readText('ios/App/App/Info.plist');
  assert(plist.includes('<key>NSCameraUsageDescription</key>'), 'Missing NSCameraUsageDescription');
  assert(plist.includes('<key>ITSAppUsesNonExemptEncryption</key>'), 'Missing ITSAppUsesNonExemptEncryption');
  assert(plist.includes('com.mitakeuna.mitastock'), 'Missing bundle identifier');
  return 'iOS Info.plist privacy & export compliance verified';
});

check('Docs', 'Documentation suite (README, CHANGELOG, ANDROID_BUILD, Blueprint) & Author Credit', () => {
  const docFiles = [
    'README.md',
    'CHANGELOG.md',
    'ANDROID_BUILD.md',
    'public/assets/aistudio/MitaStock_Blueprint_353b35bd.md',
  ];
  for (const df of docFiles) {
    const content = readText(df);
    assert(content.includes('Mulky Malikul Dhaher'), `Missing author credit in ${df}`);
    assert(content.includes('mulkymalikuldhaher@email.com'), `Missing author email in ${df}`);
  }
  return `${docFiles.length} markdown files verified with author credit`;
});

// 5. Security, Navigation & UX Hygiene
check('Security', 'No unsafe browser dialogs, legacy mic/notch, or persistent OAuth tokens', () => {
  const pkg = JSON.parse(readText('package.json'));
  const gradle = readText('android/app/build.gradle');
  assert(gradle.includes(`versionName "${pkg.version}"`), `android/app/build.gradle versionName must match package.json (${pkg.version})`);

  const srcFiles = collectFiles('src', ['.ts', '.tsx']);
  assert(srcFiles.length > 10, 'Unexpected low count of source files');
  for (const file of srcFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(ROOT, file);
    assert(!/\bwindow\.(alert|confirm|open)\s*\(/.test(content), `Forbidden window dialog/open in ${rel}`);
    assert(!content.includes('onOpenVoiceModal'), `Legacy onOpenVoiceModal found in ${rel}`);
    assert(!content.includes('VoiceAssistantModal'), `Legacy VoiceAssistantModal found in ${rel}`);
    assert(!/\bnotch\b/i.test(content), `Forbidden notch reference found in ${rel}`);
    assert(!/localStorage\.setItem\([^)]*(google.*access_token|oauth.*token)/i.test(content), `OAuth token must not use localStorage in ${rel}`);
  }
  const serverCode = readText('server.ts');
  assert(serverCode.includes('isPrivateOrLocalHost') || serverCode.includes('169.254.'), 'Missing SSRF guard in server.ts');
  assert(serverCode.includes(`version: '${pkg.version}'`), `server.ts version must match package.json (${pkg.version})`);
  return `${srcFiles.length} source files + server.ts clean (v${pkg.version})`;
});

const passed = results.filter((r) => r.ok).length;
const total = results.length;
const score = Math.round((passed / total) * 100);

console.log('\n--------------------------------------------------------------');
console.log(` QA Preflight Summary: ${passed}/${total} checks passed (Score: ${score}/100)`);
console.log('--------------------------------------------------------------\n');

if (passed !== total) {
  process.exit(1);
}
