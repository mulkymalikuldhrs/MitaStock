#!/usr/bin/env node
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const gradlePath = path.join(ROOT, 'android', 'app', 'build.gradle');
const gradleText = fs.readFileSync(gradlePath, 'utf8');
const assetsIndex = path.join(ROOT, 'android', 'app', 'src', 'main', 'assets', 'public', 'index.html');
const keystoreProps = path.join(ROOT, 'android', 'keystore.properties');
const gradlewPath = path.join(ROOT, 'android', 'gradlew');

function hasCommand(cmd) {
  try {
    execSync(`command -v ${cmd}`, { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

console.log('\n==============================================================');
console.log(` MitaStock Android Release APK/AAB Preparation (v${pkg.version})`);
console.log('==============================================================');

if (!fs.existsSync(assetsIndex)) {
  console.error('[ERROR] android/app/src/main/assets/public/index.html tidak ditemukan. Jalankan npm run android:sync.');
  process.exit(1);
}

const versionCodeMatch = gradleText.match(/versionCode\s+(\d+)/);
const versionNameMatch = gradleText.match(/versionName\s+"([^"]+)"/);

const hasKeystoreFile =
  fs.existsSync(keystoreProps) ||
  Boolean(process.env.MITASTOCK_KEYSTORE_PATH && fs.existsSync(process.env.MITASTOCK_KEYSTORE_PATH));

const hasJava = hasCommand('java') && hasCommand('javac');
const hasGradle = fs.existsSync(gradlewPath) || hasCommand('gradle');
const hasAndroidSdk = Boolean(process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT);

console.log(`  App ID           : com.mitakeuna.mitastock`);
console.log(`  Versi Rilis      : ${versionNameMatch?.[1] || pkg.version} (versionCode ${versionCodeMatch?.[1] || '?'})`);
console.log(`  Web Bundle       : Ter-sinkron di android/app/src/main/assets/public/`);
console.log(`  Signing Keystore : ${hasKeystoreFile ? 'Production keystore terkonfigurasi' : 'Mode Fallback (debug-signed release APK — isi android/keystore.properties untuk Play Store)'}`);
console.log(`  JDK 17 (javac)   : ${hasJava ? 'Tersedia' : 'Tidak tersedia di container ini'}`);
console.log(`  Gradle / gradlew : ${hasGradle ? 'Tersedia' : 'Gunakan Gradle 8.9 atau Android Studio untuk generate gradlew'}`);
console.log(`  Android SDK      : ${hasAndroidSdk ? (process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT) : 'Tidak terdeteksi (diperlukan di host build)'}`);

console.log('\nTarget Output Setelah Kompilasi Gradle:');
console.log('  - Universal APK : android/app/build/outputs/apk/release/app-universal-release.apk');
console.log('  - Split APK     : android/app/build/outputs/apk/release/app-{armeabi-v7a,arm64-v8a,x86_64}-release.apk');
console.log('  - Play Store AAB: android/app/build/outputs/bundle/release/app-release.aab');

if (hasJava && hasGradle && hasAndroidSdk) {
  console.log('\n[READY] Toolchain Android lengkap tersedia. Jalankan:');
  console.log(fs.existsSync(gradlewPath) ? '  npm run android:apk' : '  cd android && gradle wrapper && ./gradlew assembleRelease');
} else {
  console.log('\n[INFO] Aset & konfigurasi Android Release APK sudah siap 100%, namun kompilasi biner .apk memerlukan');
  console.log('       mesin dengan JDK 17 + Android SDK (Android Studio lokal atau GitHub Actions `.github/workflows/android-release.yml`).');
}
console.log('');
