/**
 * Üçüncü taraf lisans bildirimi (ARAYUZ_KURALLARI.md 5.10): derlemenin ürettiği `lisanslar.json` (scripts/lisanslar/uret.mjs).
 * Dosya paketin içindedir (dist/: masaüstü, mobil uygulamalar ve eklenti aynı dosyayı taşır), okumak ağa gitmez. Arayüz
 * onu Ayarlar › Genel › Üçüncü taraf lisansları'nda gösterir.
 */

/** npm paketi: ad, sürüm, SPDX lisansı ve paketteki lisans dosyalarının metni; dosyası olmayanda package.json'daki yazar. */
export interface PackageNotice {
  name: string;
  version: string;
  license?: string;
  text?: string;
  author?: string;
}

/** Bileşenin bulunduğu uygulama: Android, masaüstü, iPhone ve Android, bütün uygulamalar ve eklenti. */
export type ComponentPlace = 'android' | 'desktop' | 'mobile' | 'all';

/**
 * npm'den gelmeyen platform bileşeni (scripts/lisanslar/bilesenler.mjs). file: lisans metni bu adla uygulamanın paketinde
 * gelir (Electron, Chromium); url: koşullar ya da kaynak; text: bileşenin kendi bildirimi. Metni de dosyası da olmayanın
 * metni lisansın paylaşılan metnidir (licenseTexts).
 */
export interface ComponentNotice {
  name: string;
  license: string;
  where: ComponentPlace;
  copyright?: string;
  text?: string;
  file?: string;
  url?: string;
}

export interface LicenseNotices {
  packages: PackageNotice[];
  components: ComponentNotice[];
  /** Bileşenlerin paylaştığı lisans metinleri: SPDX kimliği → metin (Apache-2.0). */
  licenseTexts: Record<string, string>;
}

/** Paketteki dosya: sayfanın adresine göre (masaüstünde app://codeyzer/, mobilde Capacitor'ın kökü, eklentide kendi kökü). */
export const NOTICE_FILE = 'lisanslar.json';

const PLACES: readonly ComponentPlace[] = ['android', 'desktop', 'mobile', 'all'];

const isText = (value: unknown): value is string => typeof value === 'string' && value.length > 0;
const optionalText = (value: unknown): string | undefined => (isText(value) ? value : undefined);
const record = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;

/** Biçime uymayan girdi atlanır (ad ya da sürüm yok); dosya bütünüyle bozuksa (listeler yok) hata. */
export function parseLicenseNotices(value: unknown): LicenseNotices {
  const root = record(value);
  if (!root || !Array.isArray(root.packages) || !Array.isArray(root.components)) throw new Error('Lisans bildiriminin biçimi tanınmadı');
  const packages: PackageNotice[] = [];
  for (const item of root.packages.map(record)) {
    if (!item || !isText(item.name) || !isText(item.version)) continue;
    packages.push(
      withoutEmpty({ name: item.name, version: item.version, license: optionalText(item.license), text: optionalText(item.text), author: optionalText(item.author) })
    );
  }
  const components: ComponentNotice[] = [];
  for (const item of root.components.map(record)) {
    const where = PLACES.find((place) => place === item?.where);
    if (!item || !isText(item.name) || !isText(item.license) || !where) continue;
    components.push(
      withoutEmpty({
        name: item.name,
        license: item.license,
        where,
        copyright: optionalText(item.copyright),
        text: optionalText(item.text),
        file: optionalText(item.file),
        url: safeUrl(item.url),
      })
    );
  }
  const licenseTexts: Record<string, string> = {};
  for (const [id, text] of Object.entries(record(root.licenseTexts) ?? {})) if (isText(text)) licenseTexts[id] = text;
  return { packages, components, licenseTexts };
}

/** Bağlantı yalnız https: dosya derlemenin ürünü olsa da sayfaya giden adres denetlenir. */
function safeUrl(value: unknown): string | undefined {
  return isText(value) && /^https:\/\/[^\s]+$/.test(value) ? value : undefined;
}

function withoutEmpty<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, field]) => field !== undefined)) as T;
}

/** Paketteki bildirimi okur. Dosya yoksa (geliştirme sunucusunda derlenmeden) ya da bozuksa hata. */
export async function loadLicenseNotices(fetcher: typeof fetch = (input, init) => fetch(input, init)): Promise<LicenseNotices> {
  const response = await fetcher(NOTICE_FILE, { cache: 'no-store' });
  if (!response.ok) throw new Error(`Lisans bildirimi okunamadı: ${response.status}`);
  return parseLicenseNotices(await response.json());
}

/** Arama için küçük harf: dilden bağımsız (paket ve lisans adları İngilizce; Türkçe klavyedeki ı ve İ de eşleşir). */
function fold(value: string): string {
  return value.toLowerCase().replace(/ı/g, 'i').replace(/̇/g, '');
}

/** Paketler ve bileşenler adına ya da lisansına göre süzülür; boş arama hepsini verir. */
export function matchesNotice(notice: { name: string; license?: string }, query: string): boolean {
  const needle = fold(query.trim());
  if (!needle) return true;
  return [notice.name, notice.license].some((value) => value !== undefined && fold(value).includes(needle));
}

/** Bileşenin açılan metni: telif satırı, kendi bildirimi ve (dosyası yoksa) lisansın paylaşılan metni. */
export function componentText(component: ComponentNotice, licenseTexts: Record<string, string>): string | undefined {
  const shared = component.text || component.file ? undefined : licenseTexts[component.license];
  const parts = [component.copyright, component.text, shared].filter(isText);
  return parts.length > 0 ? parts.join('\n\n') : undefined;
}
