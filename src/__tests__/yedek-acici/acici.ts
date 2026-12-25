import { createCipheriv, createHash, pbkdf2Sync, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

/**
 * Yedek açıcı (MIT; `yedek-acici/yedek-acici.html`, YEDEK_VE_KURTARMA.md 3.13): testler sayfanın kendi betiğini çalıştırır,
 * kopyasını değil. Açıcı uygulamanın kodunu içe aktarmaz; testler onu uygulamanın ürettiği yedeklerle ve uygulamadan
 * bağımsız üretilen örneklerle (`test-verileri/yedek/`) sınar.
 */
export const ACICI = new URL('../../../yedek-acici/yedek-acici.html', import.meta.url);

export const aciciHtml = (): string => readFileSync(ACICI, 'utf8');

/** Sayfadaki `<script>` ya da `<style>` öğeleri: etiketin nitelikleri ve tarayıcının özetini aldığı metin. */
export function ogeler(html: string, etiket: 'script' | 'style'): Array<{ nitelikler: string; metin: string }> {
  return [...html.matchAll(new RegExp(`<${etiket}\\b([^>]*)>([\\s\\S]*?)</${etiket}>`, 'g'))].map(([, nitelikler, metin]) => ({
    nitelikler,
    metin: metin.replace(/\r\n?/g, '\n'),
  }));
}

/** CSP'deki biçimiyle SHA-256 özeti ('sha256-…'). */
export const ozet = (metin: string): string => `'sha256-${createHash('sha256').update(metin, 'utf8').digest('base64')}'`;

/** Açıcının ekranda gösterdiği kayıt. */
export interface AciciKaydi {
  id: string;
  title: string;
  url: string;
  username: string;
  password: string;
  otpauth: string;
  androidApps: string[];
  passkey: { site: string; user: string } | null;
  /** Kaydın notu (çok satırlı); yoksa boş. */
  note: string;
  lastUpdated: string;
}

export interface TotpAyarlari {
  secret: Uint8Array;
  secretText: string;
  hash: string;
  digits: number;
  period: number;
}

export interface AcilanYedek {
  createdAt: number;
  device: { name: string; platform: string };
  records: unknown[];
}

/** Açıcının mantık betiğinin dışa verdiği (`YedekAcici`). */
export interface Acici {
  MAX_FILE_BYTES: number;
  readHeader(kaynak: string): { kdf: Record<string, unknown>; iterations: number; salt: Uint8Array; iv: Uint8Array; ciphertext: Uint8Array };
  openBackup(kaynak: string, parola: string): Promise<AcilanYedek>;
  entriesOf(kayitlar: unknown): AciciKaydi[];
  sortEntries(kayitlar: AciciKaydi[]): AciciKaydi[];
  parseTotp(uri: string): TotpAyarlari | null;
  totpCode(ayarlar: TotpAyarlari, nowMs: number): Promise<{ code: string; remaining: number }>;
}

/**
 * Mantık betiği, sayfasız ve ağsız bir ortamda: yalnız WebCrypto, metin kodlayıcıları, base64 ve adres ayrıştırıcıları
 * verilir; fetch, XMLHttpRequest, WebSocket, Blob, document, navigator ve tarayıcının depoları yoktur. Betik onlara uzansa
 * hata verirdi.
 */
export function aciciMantigi(): Acici {
  const betik = ogeler(aciciHtml(), 'script').find((oge) => /\bid="mantik"/.test(oge.nitelikler));
  if (!betik) throw new Error('Açıcının mantık betiği (id="mantik") bulunamadı.');
  const ortam = vm.createContext({ crypto: globalThis.crypto, TextEncoder, TextDecoder, atob, URL, URLSearchParams });
  return vm.runInContext(`${betik.metin}\n;YedekAcici`, ortam, { filename: 'yedek-acici.html#mantik' }) as Acici;
}

/** Ağsız ortamın iç nesneleri test dünyasına düz JSON olarak alınır (karşılaştırma nesnenin dünyasına bakmasın). */
export const duz = <T>(deger: T): T => JSON.parse(JSON.stringify(deger)) as T;

/** Anahtarları sıralı, boşluksuz JSON (yedeğin AAD'si; biçim belgesindeki gibi). */
const kanonik = (deger: unknown): string =>
  Array.isArray(deger)
    ? `[${deger.map(kanonik).join(',')}]`
    : deger !== null && typeof deger === 'object'
      ? `{${Object.keys(deger)
          .sort()
          .map((anahtar) => `${JSON.stringify(anahtar)}:${kanonik((deger as Record<string, unknown>)[anahtar])}`)
          .join(',')}}`
      : JSON.stringify(deger);

/**
 * Yedek dosyası, uygulamadan bağımsız (node:crypto; `test-verileri/yedek/uret.mjs`'teki gibi). Kurcalanmış ya da biçimin
 * genişlemiş hallerini üretmek için: içerik metin olarak da verilebilir, başlığa ve türetme ayarlarına alan eklenebilir.
 */
export function muhurle(
  icerik: unknown,
  parola: string,
  secenekler: { iterations?: number; kdfEk?: Record<string, unknown>; ustEk?: Record<string, unknown> } = {},
): string {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const kdf = { name: 'PBKDF2-SHA-256', iterations: secenekler.iterations ?? 1_000, salt: salt.toString('base64url'), ...secenekler.kdfEk };
  const anahtar = pbkdf2Sync(Buffer.from(parola.normalize('NFC'), 'utf8'), salt, kdf.iterations, 32, 'sha256');
  const sifre = createCipheriv('aes-256-gcm', anahtar, iv);
  sifre.setAAD(Buffer.from(kanonik(['codeyzer-yedek-v1', 'codeyzer-pass-yedek', 1, kdf]), 'utf8'));
  const duzMetin = typeof icerik === 'string' ? icerik : JSON.stringify(icerik);
  const govde = Buffer.concat([sifre.update(duzMetin, 'utf8'), sifre.final(), sifre.getAuthTag()]);
  return `${JSON.stringify({ format: 'codeyzer-pass-yedek', v: 1, kdf, iv: iv.toString('base64url'), ciphertext: govde.toString('base64url'), ...secenekler.ustEk }, null, 2)}\n`;
}
