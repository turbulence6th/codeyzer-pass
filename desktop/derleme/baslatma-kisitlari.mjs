// macOS başlatma kısıtları (launch constraints; inceleme bulguları H20, H23). Kısıt kod imzasına gömülür; çekirdek programı
// açmadan önce üst süreci denetler, uymazsa programı açmaz (SIGKILL). Programın kendi denetimi (getppid ile, açılışta bir
// kez) exec yarışına açıktı: programı başlatıp hemen kendini imzalı uygulamaya exec eden süreç denetimi geçerdi. Kısıtı
// macOS 14 ve sonrası uygular; çalışma anındaki denetim (apple/Sources/codeyzer-pass-host/main.swift,
// desktop/mac/ag/main.swift) macOS 13 için ve ikinci kat olarak kalır.
// Biçim (Apple, "Defining launch environment and library constraints"; Kasım 2026'da codesign --validate-constraint ve
// deneme programlarıyla denendi): sözlüğün üst düzeyi örtük "ve"dir. Aynı olgu (team-identifier) birden çok kez
// denetlenecekse $or-array kullanılır: her öğe ['$and', {olgular}] çiftidir.

export const APPLE_TEAM = '4JNG5348BY';
export const APP_IDENTIFIER = 'com.codeyzer.pass';

/**
 * Köprüyü başlatabilen tarayıcılar: üreticinin Apple takımı ve tarayıcının imza kimlikleri. Köprünün çalışma anındaki
 * listesiyle aynıdır (apple/Sources/codeyzer-pass-host/main.swift; testle denetlenir).
 */
export const BROWSERS = [
  { team: 'EQHXZ8M8AV', identifiers: ['com.google.Chrome', 'com.google.Chrome.beta', 'com.google.Chrome.dev', 'com.google.Chrome.canary'] },
  { team: 'UBF8T346G9', identifiers: ['com.microsoft.edgemac', 'com.microsoft.edgemac.Beta', 'com.microsoft.edgemac.Dev', 'com.microsoft.edgemac.Canary'] },
  { team: 'KL8N8XSYF4', identifiers: ['com.brave.Browser', 'com.brave.Browser.beta', 'com.brave.Browser.nightly'] },
  { team: 'A2P9LX4JPN', identifiers: ['com.operasoftware.Opera', 'com.operasoftware.OperaGX'] },
];

/** Yalnız geliştirme derlemesinde: imzası geçici (adhoc) tarayıcılar, kimlikleriyle (uçtan uca testin Chrome for Testing'i). */
export const DEVELOPMENT_BROWSERS = ['Google Chrome for Testing', 'org.chromium.Chromium'];

/** Geliştirme çalıştırmasının Electron'u (node_modules; imzası geçici). */
export const DEVELOPMENT_ELECTRON = 'Electron';

/** validation-category: Developer ID ile imzalı (3 geliştirme sertifikası, 4 App Store). */
const DEVELOPER_ID = 6;

/** Chrome köprüsünün üst süreci: imzalı bir tarayıcı (Chrome köprüyü /bin/sh ile exec eder, üst süreç tarayıcıdır). */
export function bridgeParentConstraint(development) {
  const groups = BROWSERS.map(({ team, identifiers }) => ['$and', { 'team-identifier': team, 'signing-identifier': { $in: identifiers } }]);
  if (development) groups.push(['$and', { 'signing-identifier': { $in: DEVELOPMENT_BROWSERS } }]);
  return { '$or-array': groups };
}

/**
 * Ağ ve iCloud yardımcısının (Codeyzer Pass Sync) üst süreci: Developer ID'li Codeyzer Pass. Geliştirme derlemesi
 * geliştirme Electron'unu da kabul eder; onun imzası geçici olduğu için kimliği taklit edilebilir (geliştirme içindir).
 */
export function syncParentConstraint(development) {
  const app = { 'team-identifier': APPLE_TEAM, 'signing-identifier': APP_IDENTIFIER, 'validation-category': DEVELOPER_ID };
  if (!development) return app;
  return { '$or-array': [['$and', app], ['$and', { 'signing-identifier': DEVELOPMENT_ELECTRON }]] };
}

/** Kısıt dosyası: XML property list (dize, tam sayı, dizi, sözlük). */
export function plist(value) {
  const escape = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const write = (item, indent) => {
    const pad = '\t'.repeat(indent);
    if (typeof item === 'string') return `${pad}<string>${escape(item)}</string>`;
    if (Number.isInteger(item)) return `${pad}<integer>${item}</integer>`;
    if (Array.isArray(item)) return [`${pad}<array>`, ...item.map((entry) => write(entry, indent + 1)), `${pad}</array>`].join('\n');
    if (item && typeof item === 'object') {
      const entries = Object.entries(item).flatMap(([key, entry]) => [`${pad}\t<key>${escape(key)}</key>`, write(entry, indent + 1)]);
      return [`${pad}<dict>`, ...entries, `${pad}</dict>`].join('\n');
    }
    throw new Error(`Kısıtta desteklenmeyen değer: ${JSON.stringify(item)}`);
  };
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    write(value, 0),
    '</plist>',
    '',
  ].join('\n');
}
