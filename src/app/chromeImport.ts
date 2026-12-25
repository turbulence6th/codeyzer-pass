import { base64UrlToBytes, UserError } from '../core';
import type { FileFilter } from '../services/files/FileService';
import { isAndroidPackageName, androidAppsOf, withAndroidApps, withAndroidCerts } from '../types/Parola';
import type { ParolaMetadata } from '../types/Parola';
import { recordTitle, siteOf } from './recordView';
import type { MsgId } from '../i18n';

/**
 * Tarayıcıdan parola aktarma (YEDEK_VE_KURTARMA.md 3.19): Chrome ve Chromium tabanlı tarayıcılar (Brave, Edge), Google
 * Parola Yöneticisi, Safari ve Apple Parolalar. Eklenti Chrome'un kayıtlı parolalarını okuyamaz; tek yol tarayıcının
 * "Şifreleri dışa aktar" CSV'si. Dosya bellekte okunur, kasaya göre plan çıkar: yeni kayıtlar eklenir, kasadakiyle aynı
 * olan atlanır, aynı site ve kullanıcı adıyla farklı parolası olan eklenmez, listelenir (kullanıcı isterse ayrı kayıt
 * olarak eklenir). Satırın notu yeni kaydın notuna yazılır. Kasadaki kayıtlar hiçbir durumda değişmez.
 */

/**
 * Dosyanın bir satırı: Chrome'un sütunları (eski sürümlerde `note` yok); Safari'de ad `Title`, not `Notes`. otp: satırda
 * iki adımlı doğrulama anahtarı var (Safari'nin `OTPAuth`'u); anahtarın kendisi okunmaz, aktarılmaz.
 */
export interface ChromeRow {
  name: string;
  url: string;
  username: string;
  password: string;
  note: string;
  otp: boolean;
}

/** En çok satır: binlerce parolalı kasa da sığar, yanlış seçilmiş dev bir dosya belleği doldurmaz. */
export const MAX_CHROME_ROWS = 20_000;

/** En çok karakter (20 000 satır, satır başına ortalama ~800 karakter). Dosya servisinin kendi sınırı 64 MB. */
export const MAX_CHROME_FILE_CHARS = 16 * 1024 * 1024;

/** Dosya seçilirken: bazı sağlayıcılar (Android, USB bellek) CSV'ye düz metin, Excel ya da ikili tür verir. */
export const CHROME_FILE_FILTER: FileFilter = {
  extensions: ['csv'],
  mimeTypes: ['text/csv', 'text/comma-separated-values', 'application/csv', 'application/vnd.ms-excel', 'text/plain', 'application/octet-stream'],
};

const NOT_CHROME: MsgId = "Bu dosya tarayıcının parola dosyası değil. Tarayıcında Şifreleri dışa aktar'la indirilen CSV dosyasını seç.";
const BROKEN: MsgId = 'Parola dosyası okunamadı: dosya bozuk görünüyor.';

/**
 * RFC 4180 CSV: tırnaklı alan, alan içinde virgül ve satır sonu, çift tırnak kaçışı; CRLF, LF ve CR; baştaki UTF-8 BOM.
 * Tamamen boş satır atlanır. Tırnaksız alanın ortasındaki tırnak ve kapanan tırnaktan sonraki karakterler olduğu gibi
 * alınır (hoşgörülü); kapanmayan tırnak dosyayı bozuk sayar. maxRows aşılırsa onRowLimit çağrılır (erken durmak için).
 */
export function parseCsv(text: string, maxRows = Infinity, onRowLimit?: () => never): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const endRow = () => {
    row.push(field);
    field = '';
    if (row.length > 1 || row[0] !== '') {
      if (rows.length >= maxRows) onRowLimit?.();
      rows.push(row);
    }
    row = [];
  };
  for (; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') field += char;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (char === '"' && field === '') quoted = true;
    else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\r' || char === '\n') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      endRow();
    } else field += char;
  }
  if (quoted) throw new UserError(BROKEN);
  if (field !== '' || row.length > 0) endRow();
  return rows;
}

/**
 * Tarayıcının parola dosyası: Chrome'da başlık `name,url,username,password,note` (eski sürümlerde `note` yok), Safari'de
 * `Title,URL,Username,Password,Notes,OTPAuth`. Sütunlar başlıktan okunur (büyük harf ve boşluk önemsiz), bilinmeyen
 * sütun yok sayılır, eksik alan boş sayılır, bütün alanları boş satır atlanır. `url`, `username` ve `password` sütunları olmayan dosya (başlıksız, başka
 * bir CSV) anlaşılır hatayla reddedilir.
 */
export function parseChromePasswords(text: string): ChromeRow[] {
  if (text.length > MAX_CHROME_FILE_CHARS) throw new UserError('Dosya çok büyük.');
  const tooMany = (): never => {
    throw new UserError('Dosyada çok fazla satır var: en çok {count} parola aktarılabilir.', { params: { count: MAX_CHROME_ROWS } });
  };
  // Başlık da bir satırdır
  const [header, ...rows] = parseCsv(text, MAX_CHROME_ROWS + 1, tooMany);
  const columns = (header ?? []).map((name) => name.trim().toLowerCase());
  // İlk bulunan ad: Chrome'unki, yoksa Safari'ninki
  const index = (...names: string[]) => names.map((name) => columns.indexOf(name)).find((at) => at >= 0) ?? -1;
  const at = { name: index('name', 'title'), url: index('url'), username: index('username'), password: index('password'), note: index('note', 'notes'), otp: index('otpauth') };
  if (at.url < 0 || at.username < 0 || at.password < 0) throw new UserError(NOT_CHROME);
  const read = (cells: string[], column: number) => (column < 0 ? '' : (cells[column] ?? ''));
  // Yalnız virgüllerden (ve boşluktan) oluşan satır boştur: tabloda kaydedilen dosyada olur, parolasız sayılmamalı
  return rows.filter((cells) => cells.some((cell) => cell.trim() !== '')).map((cells) => ({
    name: read(cells, at.name).trim(),
    url: read(cells, at.url).trim(),
    username: read(cells, at.username),
    password: read(cells, at.password),
    note: read(cells, at.note),
    otp: read(cells, at.otp).trim() !== '',
  }));
}

/**
 * Kasaya yazılacak yeni kayıt (kimliği yok: her zaman yeni kayıt olur). Dosyadaki not kaydın notuna yazılır (noteOfRow).
 * hasOtp: dosyadaki iki adımlı doğrulama anahtarı aktarılmaz (kullanıcı kayda kendisi ekler).
 */
export interface ChromeEntry {
  payload: { data: { kullaniciAdi: string; parola: string; not?: string }; metadata: ParolaMetadata };
  hasOtp: boolean;
}

/** Satırın notu: satır sonları LF, baştaki ve sondaki boşluklar atılır; boşsa undefined (kayıtta alan olmaz). */
function noteOfRow(row: ChromeRow): string | undefined {
  return row.note.replace(/\r\n?/g, '\n').trim() || undefined;
}

/** Aynı site ve kullanıcı adıyla farklı parola: kasada (existing: o kaydın kimliği) ya da dosyada daha önce (existing yok). */
export interface ChromeConflict {
  title: string;
  username: string;
  existing?: string;
  entry: ChromeEntry;
}

export interface ChromeImportPlan {
  /** Eklenecek yeni kayıtlar. */
  add: ChromeEntry[];
  /** Kasada aynı site ve kullanıcı adıyla farklı parola: varsayılan olarak eklenmez, kasadaki kayıt hiç değişmez. */
  conflicts: ChromeConflict[];
  /**
   * Kasada olmayan hesabın dosyada daha önce başka parolayla geçmesi: ilki eklenir, sonrakiler varsayılan olarak
   * eklenmez (conflicts gibi, aynı anahtarla ayrı kayıt olarak eklenebilir).
   */
  fileConflicts: ChromeConflict[];
  /** fileConflicts'in kaç ayrı hesabı (aynı hesabın üç parolası bir hesap, iki satır). */
  fileConflictAccounts: number;
  /** Kasada aynı site, kullanıcı adı ve parolayla zaten var. */
  same: number;
  /** Dosyada daha önceki bir satırın aynısı (aynı site, kullanıcı adı ve parola): atlandı, ilk satırın sonucu geçerli. */
  duplicates: number;
  /** Parolası boş satır (Google ile giriş gibi): atlandı. */
  empty: number;
}

/** Karşılaştırma için kasadaki kayıt: liste bilgisi ve (yalnız aday kayıtlar için çözülen) parolası. */
export interface VaultLogin {
  id: string;
  metadata: ParolaMetadata;
  kullaniciAdi: string;
  parola: string;
}

/** Android uygulama satırı: android://<imza özeti>@<paket adı>/ */
const ANDROID_URL = /^android:\/\/([A-Za-z0-9+/_=-]*)@([^/?#]+)\/?$/;

/** Chrome'un özeti base64; 32 bayt (SHA-256) ise Android'in biçiminde (AA:BB:…), değilse (Chrome'unki SHA-512) yok. */
function sha256Fingerprint(hash: string): string | undefined {
  try {
    const bytes = base64UrlToBytes(hash.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''));
    if (bytes.length !== 32) return undefined;
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0').toUpperCase()).join(':');
  } catch {
    return undefined;
  }
}

/** Safari'nin adı "github.com (deniz)": sondaki kullanıcı adı atılır (kayıtta kullanıcı adı zaten var). */
function nameOf(row: ChromeRow): string {
  const suffix = ` (${row.username.trim()})`;
  return row.username.trim() !== '' && row.name.endsWith(suffix) ? row.name.slice(0, -suffix.length).trim() : row.name;
}

/**
 * Şemasız adres (elle düzenlenmiş dosya: `github.com/login`, `mail.sirket.com.tr:8443`): alan adına benziyorsa https ile
 * okunur. Noktasız tek sözcük ve boşluklu yazı adres sayılmaz.
 */
const SCHEMELESS_HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?([/?#]|$)/i;

/** Satırdan kaydın bilgileri: web'de adresin kökeni ve sitenin adı, Android'de bağlı uygulama, başka adreste yalnız ad. */
function metadataOf(source: ChromeRow): ParolaMetadata {
  const row = { ...source, name: nameOf(source) };
  const android = ANDROID_URL.exec(row.url);
  if (android) {
    const [, hash, app] = android;
    if (!isAndroidPackageName(app)) return row.name ? { serviceName: row.name } : {};
    const named: ParolaMetadata = row.name && row.name !== app ? { serviceName: row.name } : {};
    const linked = withAndroidApps(named, [app]);
    const cert = sha256Fingerprint(hash);
    return cert ? withAndroidCerts(linked, { [app]: [cert] }) : linked;
  }
  let origin: string | undefined;
  try {
    const url = new URL(SCHEMELESS_HOST.test(row.url) ? `https://${row.url}` : row.url);
    if (url.protocol === 'https:' || url.protocol === 'http:') origin = url.origin;
  } catch {
    // Adres değil: yalnız ad kalır
  }
  if (!origin) return row.name ? { serviceName: row.name } : {};
  const site = siteOf(origin) ?? '';
  // Chrome'un adı çoğunlukla alan adıdır (accounts.google.com): kayıt sitenin adını alır; başka bir ad olduğu gibi kalır
  const hostLike = row.name !== '' && !/\s/.test(row.name) && siteOf(row.name) === site;
  return { serviceName: row.name && !hostLike ? row.name : site, url: origin };
}

/** Site, uygulama ve adı olmayan kayıt: hesabı kullanıcı adı ve parolasıyla tanınır (bkz. accountsOf). */
const NO_KEY = 'yok:';

/** Kaydın eşleşme anahtarları: kayıt edilebilir alan adı, bağlı uygulamalar; ikisi de yoksa adı; o da yoksa NO_KEY. */
function keysOf(metadata: ParolaMetadata): string[] {
  const site = siteOf(metadata.url);
  const keys = [...(site ? [`site:${site}`] : []), ...androidAppsOf(metadata).map((app) => `app:${app}`)];
  if (keys.length > 0) return keys;
  const name = metadata.serviceName?.trim().toLowerCase();
  return [name ? `name:${name}` : NO_KEY];
}

/** Kullanıcı adı büyük harf ve baştaki, sondaki boşluk gözetmeden karşılaştırılır (deniz@gmail.com ve Deniz@Gmail.com). */
const userOf = (name: string) => name.trim().toLowerCase();

/**
 * Hesabın karşılaştırma anahtarları: eşleşme anahtarı ve kullanıcı adı. Anahtarsız kayıtta parola da hesabın parçasıdır:
 * hangi siteye ait olduğu bilinmeyen iki parola aynı hesabın iki parolası sayılmaz, aynısı tekrar sayılır.
 */
function accountsOf(metadata: ParolaMetadata, username: string, password: string): string[] {
  return keysOf(metadata).map((key) => `${key}\n${userOf(username)}${key === NO_KEY ? `\n${password}` : ''}`);
}

/**
 * Karşılaştırma için çözülecek kayıtlar: dosyadaki bir satırla aynı site ve kullanıcı adlı olanlar. Kasanın geri kalanı
 * çözülmez (AGENTS.md 1.4: parola yalnız kullanılacağı an çözülür).
 */
export function chromeCandidates(rows: readonly ChromeRow[], records: ReadonlyArray<Pick<VaultLogin, 'id' | 'metadata' | 'kullaniciAdi'>>): string[] {
  const wanted = new Set(rows.flatMap((row) => keysOf(metadataOf(row)).map((key) => `${key}\n${userOf(row.username)}`)));
  return records.filter((record) => keysOf(record.metadata).some((key) => wanted.has(`${key}\n${userOf(record.kullaniciAdi)}`))).map((record) => record.id);
}

/**
 * Plan: satırlar sırayla. Parolası boş satır atlanır; dosyada aynı site, kullanıcı adı ve parolayla tekrar eden satır
 * atlanır (ilkinin sonucu geçerli); kasada aynısı varsa atlanır; kasada aynı site ve kullanıcı adıyla farklı parola varsa
 * eklenmez, conflicts'e girer; kasada yok ama dosyada daha önce başka parolayla geçtiyse ilki eklenir, bu fileConflicts'e
 * girer. Site, uygulama ve adı olmayan satır kullanıcı adı ve parolasıyla tanınır (accountsOf). vault: chromeCandidates'in
 * kayıtları parolalarıyla (diğerleri de verilebilir).
 */
export function chromeImportPlan(rows: readonly ChromeRow[], vault: readonly VaultLogin[]): ChromeImportPlan {
  const byAccount = new Map<string, VaultLogin[]>();
  for (const login of vault) {
    for (const account of accountsOf(login.metadata, login.kullaniciAdi, login.parola)) {
      byAccount.set(account, [...(byAccount.get(account) ?? []), login]);
    }
  }
  const plan: ChromeImportPlan = { add: [], conflicts: [], fileConflicts: [], fileConflictAccounts: 0, same: 0, duplicates: 0, empty: 0 };
  const seen = new Set<string>();
  const seenAccounts = new Set<string>();
  // Dosya içindeki farklı parolaların hesapları: ilk ad sayılır
  const conflictedAccounts = new Set<string>();
  for (const row of rows) {
    if (row.password === '') {
      plan.empty++;
      continue;
    }
    const metadata = metadataOf(row);
    const accounts = accountsOf(metadata, row.username, row.password);
    const exact = accounts.map((account) => `${account}\n${row.password}`);
    if (exact.some((each) => seen.has(each))) {
      plan.duplicates++;
      continue;
    }
    exact.forEach((each) => seen.add(each));
    const inVault = accounts.flatMap((account) => byAccount.get(account) ?? []);
    if (inVault.some((login) => login.parola === row.password)) {
      plan.same++;
      continue;
    }
    const not = noteOfRow(row);
    const entry: ChromeEntry = {
      payload: { data: { kullaniciAdi: row.username, parola: row.password, ...(not !== undefined && { not }) }, metadata },
      hasOtp: row.otp,
    };
    const inFile = accounts.filter((account) => seenAccounts.has(account));
    accounts.forEach((account) => seenAccounts.add(account));
    const conflict = { title: recordTitle(entry.payload), username: row.username, entry };
    if (inVault.length > 0) plan.conflicts.push({ ...conflict, existing: inVault[0].id });
    else if (inFile.length > 0) {
      plan.fileConflicts.push(conflict);
      if (!inFile.some((account) => conflictedAccounts.has(account))) plan.fileConflictAccounts++;
      accounts.forEach((account) => conflictedAccounts.add(account));
    } else plan.add.push(entry);
  }
  return plan;
}

/** Yazılacak kayıtlar: yeniler ve kullanıcı seçtiyse farklı parolalılar (ayrı kayıt olarak; kasadaki kayıt değişmez). */
export function chromeImportEntries(plan: ChromeImportPlan, { includeConflicts }: { includeConflicts: boolean }): ChromeEntry[] {
  return includeConflicts ? [...plan.add, ...[...plan.conflicts, ...plan.fileConflicts].map((conflict) => conflict.entry)] : plan.add;
}

/** Sayılı bir metin: tCount(count, one, other). */
export interface ChromeCountText {
  count: number;
  one: MsgId;
  other: MsgId;
}

/**
 * Özetin satırları (sırasıyla): zaten kasada, tekrar eden, parolasız ve aktarılmayacak doğrulama kodu anahtarları. Anahtar
 * yalnız eklenecek kayıtlar (entries) için sayılır: atlanan satırınki zaten kaybolmaz. Notlar yeni kayda aktarıldığı için
 * sayılmaz. Sıfır olan satır yok.
 */
export function chromeImportSummary(plan: ChromeImportPlan, entries: readonly ChromeEntry[]): ChromeCountText[] {
  const lines: ChromeCountText[] = [
    { count: plan.same, one: '{count} kayıt zaten kasada; atlanacak.·tekil', other: '{count} kayıt zaten kasada; atlanacak.' },
    {
      count: plan.duplicates,
      one: '{count} satır dosyada daha önceki bir satırın aynısı; atlanacak.·tekil',
      other: '{count} satır dosyada daha önceki bir satırın aynısı; atlanacak.',
    },
    {
      count: plan.empty,
      one: '{count} satırda parola yok (Google ile giriş gibi); atlanacak.·tekil',
      other: '{count} satırda parola yok (Google ile giriş gibi); atlanacak.',
    },
    chromeOtpNotice(entries),
  ];
  return lines.filter((line) => line.count > 0);
}

/** Aktarılmayacak iki adımlı doğrulama anahtarları (özette). */
function chromeOtpNotice(entries: readonly ChromeEntry[]): ChromeCountText {
  return {
    count: entries.filter((entry) => entry.hasOtp).length,
    one: "{count} hesabın iki adımlı doğrulama anahtarı aktarılmayacak; kaydı düzenleyip İki adımlı doğrulama kodu ekle'yle ekleyebilirsin.·tekil",
    other: "{count} hesabın iki adımlı doğrulama anahtarı aktarılmayacak; kaydı düzenleyip İki adımlı doğrulama kodu ekle'yle ekleyebilirsin.",
  };
}

/** Aktarma bitince: yazılan kayıtların aktarılmayan iki adımlı doğrulama anahtarları (sonuç ekranında, sıfırsa gösterilmez). */
export function chromeOtpResult(written: readonly ChromeEntry[]): ChromeCountText {
  return {
    count: written.filter((entry) => entry.hasOtp).length,
    one: "{count} hesabın iki adımlı doğrulama anahtarı aktarılmadı; kaydı düzenleyip İki adımlı doğrulama kodu ekle'yle ekleyebilirsin.·tekil",
    other: "{count} hesabın iki adımlı doğrulama anahtarı aktarılmadı; kaydı düzenleyip İki adımlı doğrulama kodu ekle'yle ekleyebilirsin.",
  };
}

/** Farklı parolaların bir listesi: başlığı, açıklaması ve satırları. */
export interface ChromeConflictSection {
  heading: ChromeCountText;
  description: MsgId;
  items: ChromeConflict[];
}

/**
 * Farklı parolaların listeleri: kasadakinden farklı olanlar ve kasada olmayıp dosyada farklı parolalarla tekrar edenler
 * ayrı başlıkla (boş kasada "kasadakinden farklı" denmez). İkisini de "ayrı kayıt olarak ekle" anahtarı ekler.
 */
export function chromeConflictSections(plan: ChromeImportPlan): ChromeConflictSection[] {
  const sections: ChromeConflictSection[] = [
    {
      heading: { count: plan.conflicts.length, one: '{count} hesabın parolası kasadakinden farklı·tekil', other: '{count} hesabın parolası kasadakinden farklı' },
      description: 'Aynı site ve kullanıcı adıyla kasada başka bir parola var. Kasadaki kayıtlar değişmez; bu parolalar eklenmez. İstersen ayrı kayıt olarak ekleyebilirsin.',
      items: plan.conflicts,
    },
    {
      heading: {
        count: plan.fileConflictAccounts,
        one: '{count} hesap dosyada farklı parolalarla birden çok kez geçiyor·tekil',
        other: '{count} hesap dosyada farklı parolalarla birden çok kez geçiyor',
      },
      description: 'Aynı site ve kullanıcı adı dosyada farklı parolalarla tekrar ediyor. İlki eklenir, aşağıdakiler eklenmez. İstersen ayrı kayıt olarak ekleyebilirsin.',
      items: plan.fileConflicts,
    },
  ];
  return sections.filter((section) => section.items.length > 0);
}
