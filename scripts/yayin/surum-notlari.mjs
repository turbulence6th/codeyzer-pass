#!/usr/bin/env node
// Sürüm notlarının denetimi (dokumanlar/MASAUSTU_UYGULAMASI.md 7.11). Her GitHub sürümüne arayüz dili başına bir not dosyası
// ek dosya olarak yüklenir (desktop/release-notes.<dil>.md → release-notes.<dil>.md); uygulama kullanıcının dilindekinin
// özet bloğunu güncelleme şeridinde gösterir (desktop/src/releaseNotes.ts). Yayından önce:
//
//   node scripts/yayin/surum-notlari.mjs denetle
//
// Her dilin dosyası olmalı, başlığı uygulamanın sürümünü (desktop/package.json) taşımalı ("## Codeyzer Pass v4.0.1"), özet
// bloğu dolu, en çok SUMMARY_MAX maddeli ve bütün dillerde aynı sayıda maddeli olmalı. Eksikte yayın durur. Ayrıştırma
// desktop/src/releaseNotes.ts'inkinin JS ikizidir; ikisinin aynı sonucu verdiği src/__tests__/desktop/releaseNotes.test.ts'te
// sınanır.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
export const SUMMARY_MAX = 4;

/** Dil listesi uygulamanınkiyle aynı (src/i18n/index.ts › LOCALES); ikinci bir liste tutulmaz. */
export function parseLocales(source) {
  const list = /export const LOCALES = \[([^\]]*)\]/.exec(source)?.[1] ?? '';
  return [...list.matchAll(/'([a-z]{2,3})'/g)].map((match) => match[1]);
}

export function fileName(locale) {
  return `release-notes.${locale}.md`;
}

function plain(text) {
  return text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseSummary(markdown) {
  const text = (markdown ?? '').replace(/\r\n?/g, '\n');
  const open = /<!--\s*summary\s*-->/i.exec(text);
  if (!open) return [];
  const rest = text.slice(open.index + open[0].length);
  const close = /<!--\s*\/\s*summary\s*-->/i.exec(rest);
  if (!close) return [];
  const items = [];
  let current = null;
  const flush = () => {
    if (current !== null) {
      const item = plain(current);
      if (item) items.push(item);
    }
    current = null;
  };
  for (const line of rest.slice(0, close.index).split('\n')) {
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
    if (bullet) {
      flush();
      current = bullet[1] ?? '';
    } else if (line.trim() === '') {
      flush();
    } else if (current !== null) {
      current += ` ${line.trim()}`;
    }
  }
  flush();
  return items;
}

/** Klasördeki not dosyalarının sorunları (boşsa yayına hazır); files: yüklenecek dosyalar, ilki İngilizce (sürümün gövdesi). */
export function checkReleaseNotes(dir, locales, version) {
  const problems = [];
  const counts = new Map();
  for (const locale of locales) {
    const file = path.join(dir, fileName(locale));
    if (!existsSync(file)) {
      problems.push(`${fileName(locale)} yok.`);
      continue;
    }
    const text = readFileSync(file, 'utf8');
    const header = /^##\s+Codeyzer Pass v(\S+)\s*$/m.exec(text)?.[1];
    if (header !== version) problems.push(`${fileName(locale)}: başlıktaki sürüm ${header ?? 'yok'}, uygulamanınki ${version}.`);
    const items = parseSummary(text);
    if (items.length === 0) problems.push(`${fileName(locale)}: özet bloğu yok ya da boş.`);
    if (items.length > SUMMARY_MAX) problems.push(`${fileName(locale)}: özette ${items.length} madde var, en çok ${SUMMARY_MAX}.`);
    counts.set(locale, items.length);
  }
  if (new Set(counts.values()).size > 1) {
    problems.push(`Özetlerin madde sayısı dillerde farklı: ${[...counts].map(([locale, count]) => `${fileName(locale)} ${count}`).join(', ')}.`);
  }
  const files = ['en', ...locales.filter((locale) => locale !== 'en')].map(fileName);
  return { problems, files };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command] = process.argv.slice(2);
  if (command !== 'denetle') {
    console.error('Komut: denetle');
    process.exit(1);
  }
  const locales = parseLocales(readFileSync(path.join(ROOT, 'src', 'i18n', 'index.ts'), 'utf8'));
  const { version } = JSON.parse(readFileSync(path.join(ROOT, 'desktop', 'package.json'), 'utf8'));
  const { problems, files } = checkReleaseNotes(path.join(ROOT, 'desktop'), locales, version);
  if (problems.length > 0) {
    console.error(`DUR: sürüm notları hazır değil:\n  ${problems.join('\n  ')}`);
    process.exit(1);
  }
  console.log(`Sürüm notları hazır (v${version}): ${files.join(', ')}; sürümün gövdesi ${files[0]}.`);
}
