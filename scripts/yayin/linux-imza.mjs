#!/usr/bin/env node
// Linux güncellemesinin imzası (dokumanlar/MASAUSTU_UYGULAMASI.md 7.11). Linux'ta işletim sistemi indirilen paketin kod
// imzasını denetlemez: GitHub hesabı ele geçirilse sahte paket kurulurdu. Sürümün latest-linux.yml'si bu betikle Ed25519
// ile imzalanır, imza sürüme latest-linux.yml.sig olarak yüklenir. Uygulama indirdiği paketi ancak imza açık anahtarla
// (desktop/src/linux/updateKeys.ts) doğrulanırsa ve paketin adı, sürümü ve sha512'si imzalı listede varsa kurar
// (desktop/src/linux/updateSignature.ts).
//
// Özel anahtar depoya hiç girmez: ~/Projeler/codeyzer-pass-sertifika/guncelleme-ed25519.pem (izinleri 600; başka yol
// CZ_GUNCELLEME_ANAHTARI ya da --anahtar ile). Betik özel anahtarı hiçbir çıktıya yazmaz.
//
//   node scripts/yayin/linux-imza.mjs anahtar-uret            yeni anahtar (dosya varsa üstüne yazmaz); açık anahtarı yazar
//   node scripts/yayin/linux-imza.mjs imzala <latest-linux.yml>   listedeki paketleri denetler, .sig yazar, koddaki anahtarla doğrular
//   node scripts/yayin/linux-imza.mjs dogrula <latest-linux.yml>  .sig'i ve listedeki paketleri koddaki anahtarla denetler
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_KEY_PATH = path.join(os.homedir(), 'Projeler', 'codeyzer-pass-sertifika', 'guncelleme-ed25519.pem');
const KEYS_SOURCE = fileURLToPath(new URL('../../desktop/src/linux/updateKeys.ts', import.meta.url));

/** Ed25519 açık anahtarının SPKI DER'inin base64'ü: ilk 12 bayt (16 karakter) her anahtarda aynıdır. */
export const PUBLIC_KEY_PATTERN = /MCowBQYDK2VwAyEA[A-Za-z0-9+/]{43}=/g;
const SIGNATURE_PATTERN = /^[A-Za-z0-9+/]{86}==$/;

/** Kaynak dosyadaki açık anahtarlar (desktop/src/linux/updateKeys.ts); test aynı listeyi modülün kendisiyle karşılaştırır. */
export function publicKeysInSource(text) {
  return [...new Set(text.match(PUBLIC_KEY_PATTERN) ?? [])];
}

export function codePublicKeys() {
  return publicKeysInSource(readFileSync(KEYS_SOURCE, 'utf8'));
}

/** Açık anahtarın SPKI DER'inin base64'ü; özel anahtar verilirse ondan türetilir. */
export function publicKeyText(key) {
  const publicKey = key.type === 'public' ? key : createPublicKey(key);
  return publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
}

/** Yeni anahtar çifti: özel anahtar yalnız dosyaya (600, varsa hata), açık anahtar döner. */
export function generateKey(keyPath) {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  writeFileSync(keyPath, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600, flag: 'wx' });
  return publicKeyText(publicKey);
}

/** Özel anahtar; dosya başkalarına açıksa okunmaz. */
export function readPrivateKey(keyPath) {
  const mode = statSync(keyPath).mode & 0o777;
  if ((mode & 0o077) !== 0) {
    throw new Error(`Özel anahtar başka kullanıcılara açık (izinler ${mode.toString(8)}): chmod 600 ${keyPath}`);
  }
  return createPrivateKey(readFileSync(keyPath));
}

/** latest-linux.yml'nin baytlarının imzası: base64, sonda satır sonu. */
export function signChannel(bytes, privateKey) {
  return `${sign(null, bytes, privateKey).toString('base64')}\n`;
}

/** İmza verilen anahtarlardan biriyle doğrulanıyor mu (uygulamanın kuralıyla aynı: updateSignature.ts › signatureValid). */
export function verifyChannel(bytes, signatureText, publicKeys) {
  const text = String(signatureText).trim();
  if (!SIGNATURE_PATTERN.test(text)) return false;
  const signature = Buffer.from(text, 'base64');
  return publicKeys.some((key) => {
    try {
      return verify(null, bytes, createPublicKey({ key: Buffer.from(key, 'base64'), format: 'der', type: 'spki' }), signature);
    } catch {
      return false;
    }
  });
}

/** Listeyi uygulamanın kendi ayrıştırıcısıyla okur (electron-updater; uygulama da onu kullanır). */
export function parseChannel(text, file) {
  const require = createRequire(fileURLToPath(new URL('../../desktop/package.json', import.meta.url)));
  const { parseUpdateInfo } = require('electron-updater/out/providers/Provider');
  return parseUpdateInfo(text, path.basename(file), new URL('file:///latest-linux.yml'));
}

/**
 * İmzalanacak liste gönderilecek paketlerle aynı mı: listedeki her dosya yanında durmalı ve sha512'si tutmalı. Sorunlar
 * metin olarak döner (boşsa liste tutarlı).
 */
export function listedFileProblems(ymlFile) {
  const info = parseChannel(readFileSync(ymlFile, 'utf8'), ymlFile);
  const problems = [];
  const files = Array.isArray(info.files) ? info.files : [];
  if (typeof info.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(info.version)) problems.push(`Sürüm geçersiz: ${info.version}`);
  if (files.length === 0) problems.push('Listede dosya yok.');
  for (const entry of files) {
    const name = String(entry.url ?? '');
    const local = path.join(path.dirname(ymlFile), name);
    if (!/^[0-9A-Za-z._-]+$/.test(name) || !existsSync(local)) {
      problems.push(`Listedeki dosya yanında yok: ${name}`);
      continue;
    }
    const digest = createHash('sha512').update(readFileSync(local)).digest('base64');
    if (digest !== entry.sha512) problems.push(`sha512 tutmuyor: ${name}`);
  }
  return { version: info.version, files: files.map((entry) => String(entry.url)), problems };
}

function keyPathOf(args) {
  const flag = args.indexOf('--anahtar');
  return flag >= 0 && args[flag + 1] ? path.resolve(args[flag + 1]) : process.env.CZ_GUNCELLEME_ANAHTARI || DEFAULT_KEY_PATH;
}

function fail(message) {
  console.error(`DUR: ${message}`);
  process.exit(1);
}

function main(argv) {
  const [command, target] = argv;
  const keyPath = keyPathOf(argv);
  switch (command) {
    case 'anahtar-uret': {
      if (existsSync(keyPath)) fail(`${keyPath} zaten var; üstüne yazılmaz. Açık anahtarı: node scripts/yayin/linux-imza.mjs acik-anahtar`);
      const publicKey = generateKey(keyPath);
      console.log(`Özel anahtar yazıldı (izinler 600): ${keyPath}`);
      console.log(`Açık anahtar (desktop/src/linux/updateKeys.ts › LINUX_UPDATE_KEYS'e ekle):\n${publicKey}`);
      return;
    }
    case 'acik-anahtar': {
      console.log(publicKeyText(readPrivateKey(keyPath)));
      return;
    }
    case 'imzala':
    case 'dogrula': {
      if (!target) fail('latest-linux.yml dosyasının yolu verilmedi.');
      const ymlFile = path.resolve(target);
      if (path.basename(ymlFile) !== 'latest-linux.yml') fail('Yalnız latest-linux.yml imzalanır.');
      const listed = listedFileProblems(ymlFile);
      if (listed.problems.length > 0) fail(`liste paketlerle tutarlı değil:\n  ${listed.problems.join('\n  ')}`);
      const keys = codePublicKeys();
      if (keys.length === 0) fail('desktop/src/linux/updateKeys.ts içinde açık anahtar yok.');
      const bytes = readFileSync(ymlFile);
      const sigFile = `${ymlFile}.sig`;
      if (command === 'imzala') {
        const privateKey = readPrivateKey(keyPath);
        if (!keys.includes(publicKeyText(privateKey))) fail('Özel anahtarın açık anahtarı uygulamada yok (desktop/src/linux/updateKeys.ts): uygulama bu imzayı kabul etmez.');
        writeFileSync(sigFile, signChannel(bytes, privateKey));
      }
      if (!existsSync(sigFile)) fail(`${path.basename(sigFile)} yok.`);
      if (!verifyChannel(bytes, readFileSync(sigFile, 'utf8'), keys)) fail('İmza koddaki açık anahtarla doğrulanmadı.');
      console.log(`${command === 'imzala' ? 'İmzalandı' : 'Doğrulandı'}: ${path.basename(sigFile)} · sürüm ${listed.version} · ${listed.files.join(', ')}`);
      console.log('latest-linux.yml bundan sonra değiştirilmez: imza dosyanın baytlarınadır.');
      return;
    }
    default:
      fail('Komut: anahtar-uret | acik-anahtar | imzala <latest-linux.yml> | dogrula <latest-linux.yml>');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2));
}
