// Kasadaki bir kaydın içeriği (çekirdekte RecordPayload: { data, metadata }).

/** Gizli kısım: kullanıcı adı, parola, varsa doğrulama kodu anahtarı, geçiş anahtarı ve not. */
export interface ParolaData {
  kullaniciAdi: string;
  parola: string;
  /** İki adımlı doğrulama: otpauth://totp bağlantısı (src/core/otp.ts). Kayıtta sadece kod da olabilir (parolasız). */
  otp?: string;
  /** Geçiş anahtarı; kayıtta sadece o da olabilir (parolasız). */
  passkey?: PasskeyData;
  /**
   * Kaydın notu (çok satırlı; kurtarma kodları, güvenlik soruları, müşteri numarası; KASA_VE_ANAHTARLAR.md 3.6): gizlidir,
   * özete yalnız var olduğu girer, eklentiye ve sistemin önerilerine gitmez. Önceki sürümler bilmedikleri bu alanı korur.
   */
  not?: string;
}

/**
 * Geçiş anahtarı (WebAuthn, ES256): iPhone'un otomatik doldurma uzantısı oluşturur ve onunla giriş yapar
 * (apple/Sources/CodeyzerKasa/Passkey.swift), kayıtla diğer cihazlara eşitlenir. Özel anahtar eklentiye ve sayfaya gitmez.
 */
export interface PasskeyData {
  /** base64url */
  credentialId: string;
  /** Sitenin kimliği (alan adı, ör. whatsapp.com). */
  rpId: string;
  /** Sitenin verdiği kullanıcı kimliği (base64url). */
  userHandle: string;
  userName: string;
  /** PKCS#8 (DER), base64url. */
  privateKey: string;
  /** Oluşturulma anı (ms). */
  createdAt: number;
}

export function isPasskeyData(value: unknown): value is PasskeyData {
  const passkey = value as Partial<PasskeyData> | null;
  return (
    typeof passkey === 'object' &&
    passkey !== null &&
    ['credentialId', 'rpId', 'userHandle', 'userName', 'privateKey'].every((key) => typeof passkey[key as keyof PasskeyData] === 'string') &&
    typeof passkey.createdAt === 'number'
  );
}

/** Kaydı tanımlayan bilgiler: site, uygulama ve son değişiklik zamanı. */
export interface ParolaMetadata {
  serviceName?: string;
  url?: string;
  /** Kayda bağlı ilk Android uygulamasının paket adı; önceki sürümler yalnız bunu okur. Bütün liste: androidAppsOf. */
  android?: string;
  /** Bağlı diğer Android uygulamaları (ilki `android`'de): aynı hesap birden çok uygulamada (inceleme bulgusu O4). */
  androidApps?: string[];
  /**
   * Bağlı Android uygulamalarının imza sertifikası özetleri (paket adı → SHA-256, "AA:BB:…"): bağlantı otomatik
   * doldurmada kurulunca yazılır, uygulama ancak imzası tutarsa eşleşir (inceleme bulgusu O11: aynı paket adıyla
   * dışarıdan yüklenmiş uygulama hesabı alıyordu). Elle yazılan ve önceki sürümün kurduğu bağlantıda yoktur: onlar paket
   * adıyla eşleşir. Okuma: androidCertsOf.
   */
  androidCerts?: Record<string, string[]>;
  /** v3'ten kalan iOS kimliği: arayüzde yok, kayıtta korunur. iOS sağlayıcıya paket kimliği vermez, eşleşme alan adıyla. */
  ios?: string;
  /** v3'ün simge alanı: okurken atılır (withoutLegacyFavicon), yazılmaz. */
  favicon?: string;
  lastUpdated?: string; // ISO tarih
  /**
   * Kullanıcı bu kaydın parola uyarısını (zayıf, başka hesapta da kullanılıyor) gizledi: bankanın 6 haneli parolası gibi
   * bilerek seçilen parola (ARAYUZ_KURALLARI.md 5.16). Yalnız true yazılır, yeniden gösterilince alan kalkar; kullanıcının
   * değişikliğidir, eşitlenir. Parola değişince kalkar (withPasswordCheck). Önceki sürümler bilmedikleri bu alanı korur.
   */
  uyariGizli?: true;
}

/** Kaydın parola uyarısı gizli mi (bozuk değer gizlemez). */
export function isWarningHidden(metadata: Pick<ParolaMetadata, 'uyariGizli'> | undefined): boolean {
  return metadata?.uyariGizli === true;
}

/** Uyarıyı gizler ya da yeniden gösterir (alan kalkar); kaydın diğer alanları ve bilinmeyenleri korunur. */
export function withWarningHidden<M extends ParolaMetadata>(metadata: M, hidden: boolean): M {
  if (hidden) return { ...metadata, uyariGizli: true };
  const { uyariGizli: _hidden, ...rest } = metadata;
  return rest as M;
}

/**
 * Kayıt yeniden yazılırken: parola değiştiyse gizlenen uyarı kalkar (yeni parola yeniden denetlenir); parola aynıysa
 * (ad, adres, not değişti) ya da kayıt yeniyse içerik olduğu gibi döner. Önceki parola eski alan adıyla (sifre) da olabilir.
 */
export function withPasswordCheck<P extends { data: unknown; metadata: ParolaMetadata }>(before: { data: unknown } | undefined, after: P): P {
  if (!before || !isWarningHidden(after.metadata)) return after;
  const passwordOf = (data: unknown) => (normalizeParolaData(data) as { parola?: unknown } | undefined)?.parola;
  if (passwordOf(before.data) === passwordOf(after.data)) return after;
  return { ...after, metadata: withWarningHidden(after.metadata, false) };
}

/**
 * Kaydın bağlı olduğu Android uygulamaları (paket adları), sırayla ve tekrarsız: aynı hesap birden çok uygulamada
 * kullanılır (Instagram ve Threads, bankanın bireysel ve kurumsal uygulaması). İlki `android` alanındadır, önceki
 * sürümler yalnız onu okur ve yazar; diğerleri `androidApps`'te. Önceki sürüm kaydı düzenleyip ilk uygulamayı sildiyse
 * diğerleri kalır. Bozuk alan yok sayılır.
 */
export function androidAppsOf(metadata: Pick<ParolaMetadata, 'android' | 'androidApps'> | undefined): string[] {
  const others: unknown = metadata?.androidApps;
  return uniqueApps([metadata?.android, ...(Array.isArray(others) ? others : [])]);
}

/**
 * Uygulama listesini kayda yazar: ilki `android`'e, diğerleri `androidApps`'e; tek uygulamada önceki sürümün biçimi
 * (androidApps yok), liste boşsa iki alan da kalkar. Kaydın diğer alanları ve sırası korunur.
 */
export function withAndroidApps<M extends ParolaMetadata>(metadata: M, apps: readonly string[]): M {
  const [first, ...others] = uniqueApps(apps);
  const result: ParolaMetadata = { ...metadata, android: first, androidApps: others };
  if (!first) delete result.android;
  if (others.length === 0) delete result.androidApps;
  // Listeden çıkan uygulamanın imza özeti de kalkar
  return (metadata.androidCerts === undefined ? result : withAndroidCerts(result, androidCertsOf(metadata))) as M;
}

/** Android'in imza sertifikası özeti: SHA-256, iki nokta üst üsteyle ayrılmış büyük harfli onaltılık (TrustedBrowsers.fingerprint). */
const CERT_FINGERPRINT = /^[0-9A-F]{2}(:[0-9A-F]{2}){31}$/;
const ANDROID_PACKAGE = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/;

export const isCertFingerprint = (value: string): boolean => CERT_FINGERPRINT.test(value);

/** Android uygulamasının paket adı (com.ornek.uygulama; AppLinks.isPackageName). */
export const isAndroidPackageName = (value: string): boolean => value.length <= 255 && ANDROID_PACKAGE.test(value);

/**
 * Bağlı uygulamaların imza özetleri (paket adı → SHA-256 listesi): yalnız kayda bağlı uygulamalarınki, geçerli ve
 * tekrarsız; uygulama sırasıyla. Bozuk alan yok sayılır.
 */
export function androidCertsOf(metadata: Pick<ParolaMetadata, 'android' | 'androidApps' | 'androidCerts'> | undefined): Record<string, string[]> {
  const stored: unknown = metadata?.androidCerts;
  if (typeof stored !== 'object' || stored === null || Array.isArray(stored)) return {};
  return certsFor(androidAppsOf(metadata), stored as Record<string, unknown>);
}

/** İmza özetlerini kayda yazar: yalnız bağlı uygulamalarınki (androidAppsOf); hiç yoksa alan kalkar. Kaydın diğer alanları ve sırası korunur. */
export function withAndroidCerts<M extends ParolaMetadata>(metadata: M, certs: Readonly<Record<string, readonly string[]>>): M {
  const kept = certsFor(androidAppsOf(metadata), certs);
  const result: ParolaMetadata = { ...metadata, androidCerts: kept };
  if (Object.keys(kept).length === 0) delete result.androidCerts;
  return result as M;
}

function certsFor(apps: readonly string[], certs: Readonly<Record<string, unknown>>): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  for (const app of apps) {
    const value = certs[app];
    const list = [...new Set((Array.isArray(value) ? value : []).filter((cert): cert is string => typeof cert === 'string' && CERT_FINGERPRINT.test(cert)))];
    if (list.length > 0) result[app] = list;
  }
  return result;
}

function uniqueApps(values: readonly unknown[]): string[] {
  return [...new Set(values.flatMap((value) => (typeof value === 'string' && value.trim() ? [value.trim()] : [])))];
}

/** Kimliği ve açık içeriğiyle bir kayıt; v3'ün yedek dosyası (codeyzerpass_backup_….json) bunların listesidir. */
export interface ParolaKaydi {
  id: string;
  data: ParolaData;
  metadata: ParolaMetadata;
}

/**
 * Parola ilk sürümlerde `sifre` alanındaydı: v3'ün yedek dosyası ve v4'ün ilk kayıtları (diskte, eşitlemede, mektuplarda).
 * Okunan her kayıt buradan geçer: eski alan `parola`ya taşınır, bilinmeyen gizli alanlar korunur. Kayıtlar yeniden
 * yazılmaz; yazılsaydı başka cihazda henüz eşitlenmemiş bir düzenleme "son yazan kazanır" kuralıyla ezilebilirdi.
 */
export function normalizeParolaData<T>(data: T): T {
  if (!data || typeof data !== 'object' || !('sifre' in data)) return data;
  const { sifre, ...rest } = data as Record<string, unknown>;
  return { ...rest, parola: rest.parola ?? sifre } as T;
}

/**
 * v3'ün kayıtta bıraktığı simge alanı (Google'ın simge servisine adres ya da gömülü görsel): v4 simgeyi kayıtta değil
 * cihazın önbelleğinde tutar (3.11). Okurken atılır, kayıt bunun için yeniden yazılmaz (inceleme bulgusu S28: kilit
 * açılışında kayda yazarak siliniyordu, başka cihazdaki eşitlenmemiş düzenlemeyi ezebilirdi); kullanıcı kaydı
 * değiştirince diskten de gider.
 */
export function withoutLegacyFavicon<M>(metadata: M): M {
  if (!metadata || typeof metadata !== 'object' || !('favicon' in metadata)) return metadata;
  const { favicon: _legacy, ...rest } = metadata as Record<string, unknown>;
  return rest as M;
}

/** Kaydın içeriğini (data, metadata) bugünkü biçime getirir; silinmiş kaydın içeriği yoktur. */
export function normalizeParolaPayload<P extends { data: unknown }>(payload: P): P;
export function normalizeParolaPayload<P extends { data: unknown }>(payload: P | undefined): P | undefined;
export function normalizeParolaPayload<P extends { data: unknown }>(payload: P | undefined): P | undefined {
  if (!payload) return payload;
  const data = normalizeParolaData(payload.data);
  const metadata: unknown = (payload as { metadata?: unknown }).metadata;
  const cleaned = withoutLegacyFavicon(metadata);
  if (data === payload.data && cleaned === metadata) return payload;
  return { ...payload, data, ...(cleaned !== metadata && { metadata: cleaned }) };
}
