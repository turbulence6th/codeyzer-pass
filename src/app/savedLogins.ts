import type { RecordPayload, VaultRecord } from '../core';
import { HybridLogicalClock } from '../core';
import {
  androidAppsOf,
  androidCertsOf,
  isAndroidPackageName,
  isCertFingerprint,
  type ParolaMetadata,
  withAndroidApps,
  withAndroidCerts,
  withPasswordCheck,
} from '../types/Parola';
import { siteMatch } from './linkedSites';
import { recordTitle, siteOf } from './recordView';

/**
 * Otomatik doldurmada kaydedilen parolalar (Android, ANDROID_UYGULAMASI.md 14.2): kullanıcı başka bir uygulamada ya da
 * tarayıcıda girdiği parolayı sistemin "Kaydet" önerisiyle kaydedince servis onu kasa kilitliyken bu cihazın açık
 * anahtarına mühürleyip bekletir (autofill/PendingLogins.kt); kaydı yazmak çekirdeğin işi (imzalı HLC, eşitleme), kasa
 * açılınca yazılır. Biçim diller arası örneklerle sabittir: test-verileri/otomatik-doldurma-kaydi/kayit.json.
 */

/** Yakalamanın türü, Chrome eklentisindeki gibi (background/capture.ts › CaptureKind): giriş, üyelik, parola değiştirme. */
export type PendingLoginKind = 'giris' | 'kayit' | 'degistir';

export interface PendingLogin {
  kind: PendingLoginKind;
  /** Boş olabilir: formda kullanıcı adı kutusu yoktu. */
  user: string;
  /** Girişte girilen, üyelikte ve değiştirmede yeni parola. */
  password: string;
  /** Değiştirmede mevcut parola (formda varsa). */
  current?: string;
  /** Yalnız imzası doğrulanan tarayıcıdan: şema ve alan adı (yol yok). */
  url?: string;
  /** Uygulamada: paket adı. url ile app'ten tam biri vardır. */
  app?: string;
  /** Uygulamanın imza sertifikası özetleri. */
  appCerts?: string[];
  /** Uygulamanın adı (yeni kaydın adı). */
  title?: string;
}

/** Bekleyen kayıtların dosyasındaki öğe: mühürlü kutu ve eklendiği an (ms). */
export interface PendingStoreItem {
  epk: string;
  ct: string;
  at: number;
}

/** Depo anahtarının adı (codeyzer.kaydedilecek; PendingLogins.STORE_KEY). */
export const PENDING_LOGINS = 'kaydedilecek';

/** Mühürün bağlamı (SaveSeal.CONTEXT): başka amaçla mühürlenmiş kutu kayıt diye açılmaz. */
export const PENDING_LOGIN_CONTEXT = 'codeyzer-autofill-save';

/** Servisin mühürlediği açık anahtarın depo adı (codeyzer.kaydetme-anahtari; PendingLogins.SAVE_KEY). */
export const SAVE_KEY = 'kaydetme-anahtari';

/** Servise bırakılan anahtarın dosyası: bu cihazın ECDH açık anahtarı (ortak örnek: kayit.json › saveKey). */
export function saveKeyStore(ecdhPublicKey: string): string {
  return JSON.stringify({ v: 1, ecdhPublicKey });
}

const KINDS: readonly PendingLoginKind[] = ['giris', 'kayit', 'degistir'];

const isText = (value: unknown): value is string => typeof value === 'string';
const isFilled = (value: unknown): value is string => isText(value) && value.length > 0;

/** Şema (http, https), alan adı ve varsa kapı; yol, sorgu ya da kullanıcı bilgisi yok. */
function isOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.origin === value;
  } catch {
    return false;
  }
}

/** Mühürden çıkan kaydı doğrular; biçime uymayan (servisin yazmayacağı) kayıt undefined. Bilinmeyen alanlar atılır. */
export function parsePendingLogin(value: unknown): PendingLogin | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const { kind, user, password, current, url, app, appCerts, title } = value as Record<string, unknown>;
  if (!KINDS.includes(kind as PendingLoginKind) || !isText(user) || !isFilled(password)) return undefined;
  if (current !== undefined && (kind !== 'degistir' || !isFilled(current))) return undefined;
  if ((url === undefined) === (app === undefined)) return undefined;
  if (url !== undefined && (!isText(url) || !isOrigin(url))) return undefined;
  if (app !== undefined && (!isText(app) || !isAndroidPackageName(app))) return undefined;
  if (appCerts !== undefined && (app === undefined || !Array.isArray(appCerts) || !appCerts.every((cert) => isText(cert) && isCertFingerprint(cert)))) {
    return undefined;
  }
  if (title !== undefined && (app === undefined || !isText(title))) return undefined;
  return {
    kind: kind as PendingLoginKind,
    ...(url !== undefined ? { url } : {}),
    ...(app !== undefined ? { app } : {}),
    ...(appCerts !== undefined ? { appCerts: appCerts as string[] } : {}),
    ...(title !== undefined ? { title } : {}),
    user,
    ...(current !== undefined ? { current } : {}),
    password,
  };
}

/** Bekleyen kayıtların dosyası ({ v: 1, items }): okunamıyorsa ya da başka sürümse boş; eksik alanlı öğe atlanır. */
export function parsePendingStore(raw: string | null): PendingStoreItem[] {
  if (!raw) return [];
  let store: unknown;
  try {
    store = JSON.parse(raw);
  } catch {
    return [];
  }
  const { v, items } = (typeof store === 'object' && store !== null ? store : {}) as { v?: unknown; items?: unknown };
  if (v !== 1 || !Array.isArray(items)) return [];
  return items.flatMap((item: unknown) => {
    if (typeof item !== 'object' || item === null) return [];
    const { epk, ct, at } = item as Record<string, unknown>;
    return isFilled(epk) && isFilled(ct) && typeof at === 'number' && Number.isFinite(at) ? [{ epk, ct, at }] : [];
  });
}

/**
 * Bekleyen kaydın sonucu: yeni kayıt, var olan kaydın parolası güncellendi, uygulama kullanıcının seçtiği kayda bağlandı,
 * zaten aynı, kayıt sonradan değişmiş; soru: kullanıcıya sorulacak; bekliyor: aynı hesabın önceki kaydı soruda. Son ikisi
 * kutuda kalır.
 */
export type PendingLoginOutcome = 'yeni' | 'guncellendi' | 'baglandi' | 'ayni' | 'eski' | 'soru' | 'bekliyor';

export interface PendingLoginEntry {
  /** Kutudaki öğenin kimliği (mührün geçici açık anahtarı, epk): soru ve cevap buna bağlıdır. */
  id: string;
  login: PendingLogin;
  /** Servisin kaydı eklediği an (ms). */
  at: number;
}

/** Kullanıcının soruya cevabı: uygulamayı seçtiği kayda bağla ya da yeni kayıt olarak kaydet. */
export type PendingLoginAnswer = { record: string } | 'yeni';

/**
 * Kullanıcıya sorulacak bekleyen giriş (inceleme bulgusu H11): uygulama hiçbir kayda sorusuz bağlanmaz. bagla: uygulamaya
 * bağlı kayıt yok, aynı kullanıcı adı ve parolalı kayıtlar var (parola başka yerde de kullanılıyor olabilir); imza: kayıt bu
 * uygulamaya yalnız paket adıyla bağlı (imza özeti yok), kaydeden uygulamanın imzası ve yeni parolası ancak onayla yazılır.
 * Parola yoktur: cevap gelene kadar giriş kutuda mühürlü bekler.
 */
export interface PendingLoginQuestion {
  id: string;
  kind: 'bagla' | 'imza';
  /** Kaydeden uygulama: paket adı ve adı (yoksa paket adı gösterilir). */
  app: string;
  title?: string;
  user: string;
  /** Aday kayıtların kimlikleri, adlarına göre sıralı (en çok MAX_QUESTION_CANDIDATES). */
  candidates: string[];
}

/** Yazılan kayıt: yeni, parolası güncellenen ya da uygulamaya bağlanan; app bağlanan uygulamanın adı. */
export interface PendingLoginChange {
  id: string;
  payload: RecordPayload;
  change: 'yeni' | 'guncellendi' | 'baglandi';
  app?: string;
}

/** Soruda gösterilen en çok aday kayıt sayısı. */
export const MAX_QUESTION_CANDIDATES = 3;

/**
 * Bekleyen kayıtları kasaya uygular (saf; yazan VaultApp.applyPendingLogins). Karar Chrome eklentisininkiyle aynı
 * (extensionGateway.ts › saveDecision; eklenti kaydı seçen değeri kimin yazdığını da bilir, burada bilinmez: inceleme
 * bulgusu H11): adaylar sitenin (kayıt edilebilir alan adı) ya da uygulamaya bağlı kayıtlardır;
 * aynı kullanıcının parolası aynıysa bir şey yazılmaz, farklıysa ilk hesap güncellenir, hesap yoksa yeni kayıt açılır.
 * Parola değiştirmede mevcut parolası formdaki eski parola olan hesap güncellenir (kullanıcı adı yoksa sitenin bütün
 * hesaplarına bakılır); eşleşme yoksa yeni kayıt açılır: kullanıcı sistemin önerisinde "Kaydet" dedi, kayıt kaybolmasın.
 * Android'e özgü olanlar:
 *  · Uygulamada aday, uygulamaya bağlı kayıttır; kayıtta o uygulamanın imza özeti varsa uygulamanınki tutmalı (inceleme
 *    bulgusu O11: aynı paket adlı taklit uygulama başka hesaptır). İmzası tutan bağ önce gelir.
 *  · Uygulama hiçbir kayda sorusuz bağlanmaz (inceleme bulgusu H11). Bağlı kayıt yoksa ama aynı kullanıcı adı ve parolalı
 *    kayıtlar varsa (ör. Gmail) soru (bagla): "<kayıt> kaydına bağla" ya da "Yeni kayıt olarak kaydet". O paketin imzası
 *    tutmayan bağı olan kayıt aday olmaz. Kayıt uygulamaya yalnız paket adıyla bağlıysa (imza özeti yok) kaydeden
 *    uygulamanın imzası ve parolası da sorusuz yazılmaz (imza): aynı soru, aday o kayıt. Uygulamanın imzası okunamadıysa
 *    eklenecek bir şey yoktur, kayıt paket adıyla eşleştiği için (doldurmadaki gibi) güncellenir.
 *  · Cevap (answers, kutudaki öğenin kimliğiyle) soru gerektiren girişe uygulanır: seçilen kayıt hâlâ varsa ve o paketin
 *    imzası tutmayan bağı yoksa uygulama ona bağlanır, parolası farklıysa ve kayıt sonradan değişmediyse güncellenir;
 *    "yeni" yeni kayıt açar. Geçersiz cevapta yeniden sorulur. Sorulan girişten sonra aynı uygulama ve kullanıcı adı için
 *    gelenler beklemeye alınır (bekliyor): cevaptan sonra uygulanırlar.
 *  · Kayıt bekleyen kayıttan sonra değiştiyse (başka cihazda ya da bu cihazda daha yeni parola) güncellenmez: kullanıcı
 *    uygulamayı uzun süre açmasa da bekleyen eski parola yenisini ezmez.
 *  · Kayıtlar eklenme sırasıyla uygulanır: aynı hesabın iki kaydı tek kayıt olur, son parola kalır. Sonuçlar girdinin
 *    sırasıyladır. Yeni kayıt kimliğini burada alır (newId): aynı turda gelen başka bir giriş için soruda aday olabilir.
 */
export function pendingLoginChanges(
  records: readonly VaultRecord[],
  entries: readonly PendingLoginEntry[],
  answers: ReadonlyMap<string, PendingLoginAnswer> = new Map(),
  newId: () => string = () => crypto.randomUUID()
): { changes: PendingLoginChange[]; outcomes: PendingLoginOutcome[]; stale: string[]; questions: PendingLoginQuestion[] } {
  interface Slot {
    id: string;
    payload: RecordPayload;
    /** Kaydın son değiştiği an (HLC); bu turda açılan ya da değişen kayıt için -∞. */
    changedAt: number;
    change?: PendingLoginChange['change'];
    app?: string;
  }
  const slots: Slot[] = records.flatMap((record) =>
    !record.deleted && record.payload ? [{ id: record.id, payload: record.payload, changedAt: wallMsOf(record.hlc) }] : []
  );
  const outcomes = new Array<PendingLoginOutcome>(entries.length);
  const stale: string[] = [];
  const questions: PendingLoginQuestion[] = [];
  /** Soruda bekleyen hesaplar (uygulama ve kullanıcı adı): sonraki girişleri cevaptan sonra uygulanır. */
  const waiting = new Set<string>();
  const STRENGTH: Record<PendingLoginChange['change'], number> = { baglandi: 0, guncellendi: 1, yeni: 2 };
  const write = (slot: Slot, payload: RecordPayload, change: PendingLoginChange['change']) => {
    // Parola değiştiyse gizlenen uyarı kalkar (withPasswordCheck)
    slot.payload = withPasswordCheck(slot.payload, payload);
    slot.changedAt = -Infinity;
    if (!slot.change || STRENGTH[change] > STRENGTH[slot.change]) slot.change = change;
  };
  const ordered = entries.map((entry, index) => ({ ...entry, index })).sort((a, b) => a.at - b.at);
  for (const { id, login, at, index } of ordered) {
    const user = folded(login.user);
    const app = login.app;
    const key = `${app ?? login.url ?? ''}\n${user}`;
    if (waiting.has(key)) {
      outcomes[index] = 'bekliyor';
      continue;
    }
    const lastUpdated = new Date(at).toISOString();
    const sameUser = (slot: Slot) => folded(slot.payload.data.kullaniciAdi) === user;
    /** Kayıt bu uygulamaya yalnız paket adıyla bağlı (imza özeti yok). */
    const nameOnly = (slot: Slot) => app !== undefined && (androidCertsOf(slot.payload.metadata)[app] ?? []).length === 0;
    const candidates = slots.filter((slot) => belongs(slot.payload.metadata, login));
    const sorted = [...candidates.filter((slot) => !nameOnly(slot)), ...candidates.filter(nameOnly)];
    const change = login.kind === 'degistir' && login.current !== undefined;
    const pool = change && !login.user ? sorted : sorted.filter(sameUser);
    // Bağlı sitenin (CHROME_EKLENTISI.md 6.15) aynı kullanıcılı kaydının parolası aynıysa zaten kayıtlı; değilse o kayıt
    // ne güncellenir ne aday olur (kaydın sitesi değişmez)
    const linkedSame = (slot: Slot) => linkedSite(slot.payload.metadata, login) && sameUser(slot) && slot.payload.data.parola === login.password;
    if (pool.some((slot) => slot.payload.data.parola === login.password) || (login.user && slots.some(linkedSame))) {
      outcomes[index] = 'ayni';
      continue;
    }
    const target = change ? pool.find((slot) => slot.payload.data.parola === login.current) : pool[0];
    if (target && target.changedAt > at) {
      outcomes[index] = 'eski';
      stale.push(target.id);
      continue;
    }
    // İmza özeti olmayan bağa kaydeden uygulamanın imzası sorusuz eklenmez; uygulamanın imzası okunamadıysa eklenecek yok
    const asks = app !== undefined && (target ? nameOnly(target) && (login.appCerts ?? []).length > 0 : true);
    if (target && !asks) {
      write(target, { data: { ...target.payload.data, parola: login.password }, metadata: bound({ ...target.payload.metadata, lastUpdated }, login) }, 'guncellendi');
      outcomes[index] = 'guncellendi';
      continue;
    }
    if (asks && app !== undefined) {
      const answer = answers.get(id);
      const chosen =
        typeof answer === 'object' ? slots.find((slot) => slot.id === answer.record && linkable(slot.payload.metadata, login) && (!login.user || sameUser(slot))) : undefined;
      if (chosen) {
        // Kullanıcı seçti: uygulama bağlanır; parola farklıysa ve kayıt girişten sonra değişmediyse güncellenir
        const update = chosen.payload.data.parola !== login.password && chosen.changedAt <= at;
        const data = update ? { ...chosen.payload.data, parola: login.password } : chosen.payload.data;
        write(chosen, { data, metadata: bound(update ? { ...chosen.payload.metadata, lastUpdated } : chosen.payload.metadata, login) }, update ? 'guncellendi' : 'baglandi');
        chosen.app = login.title || app;
        outcomes[index] = update ? 'guncellendi' : 'baglandi';
        continue;
      }
      if (answer !== 'yeni') {
        const options = target
          ? [target]
          : slots.filter((slot) => sameUser(slot) && slot.payload.data.parola === login.password && !androidAppsOf(slot.payload.metadata).includes(app));
        if (options.length > 0) {
          const byName = [...options].sort((a, b) => folded(recordTitle(a.payload)).localeCompare(folded(recordTitle(b.payload)), 'tr'));
          questions.push({
            id,
            kind: target ? 'imza' : 'bagla',
            app,
            ...(login.title ? { title: login.title } : {}),
            user: login.user,
            candidates: byName.slice(0, MAX_QUESTION_CANDIDATES).map((slot) => slot.id),
          });
          waiting.add(key);
          outcomes[index] = 'soru';
          continue;
        }
      }
    }
    const site = login.url ? siteOf(login.url) : undefined;
    const metadata: ParolaMetadata = login.url
      ? { ...(site ? { serviceName: site } : {}), url: login.url, lastUpdated }
      : bound({ ...(login.title ? { serviceName: login.title } : {}), lastUpdated }, login);
    const created: Slot = { id: newId(), payload: { data: { kullaniciAdi: login.user, parola: login.password }, metadata }, changedAt: -Infinity, change: 'yeni' };
    slots.push(created);
    outcomes[index] = 'yeni';
  }
  const changes = slots.flatMap(({ id, payload, change, app }): PendingLoginChange[] =>
    change ? [{ id, payload, change, ...(change === 'baglandi' && app ? { app } : {}) }] : []
  );
  return { changes, outcomes, stale: [...new Set(stale)], questions };
}

/**
 * pendingLoginChanges'in bakacağı kayıtlar, özetlerden (VaultApp yalnız bunların tam içeriğini çözer): girişlerin sitesinin
 * ya da uygulamasının kayıtları, aynı kullanıcı adlı kayıtlar (bağlama sorusu aynı kullanıcı adı ve parolalı kayıtları arar)
 * ve cevaplarda seçilen kayıtlar. Diğer kayıtlar kararı değiştirmez.
 */
export function pendingLoginCandidates(
  records: ReadonlyArray<{ id: string; metadata: ParolaMetadata; kullaniciAdi: string }>,
  entries: readonly PendingLoginEntry[],
  answers: ReadonlyMap<string, PendingLoginAnswer> = new Map()
): string[] {
  const users = new Set(entries.map((entry) => folded(entry.login.user)));
  const chosen = new Set([...answers.values()].flatMap((answer) => (typeof answer === 'object' ? [answer.record] : [])));
  return records
    .filter(
      (record) =>
        chosen.has(record.id) || users.has(folded(record.kullaniciAdi)) || entries.some((entry) => belongs(record.metadata, entry.login))
    )
    .map((record) => record.id);
}

const folded = (value: string): string => value.trim().toLocaleLowerCase('tr');

/** Kaydın son değiştiği an; damga okunamazsa kayıt ezilmesin diye +∞. */
function wallMsOf(hlc: string): number {
  try {
    return HybridLogicalClock.parse(hlc).wallMs;
  } catch {
    return Infinity;
  }
}

/** Kayıt bekleyen kaydın sitesinin ya da (imzası tutan) uygulamasının mı. */
function belongs(metadata: ParolaMetadata, login: PendingLogin): boolean {
  if (login.url) {
    const site = siteOf(login.url);
    return site !== undefined && siteOf(metadata.url) === site;
  }
  const app = login.app;
  if (!app || !androidAppsOf(metadata).includes(app)) return false;
  const known = androidCertsOf(metadata)[app] ?? [];
  return known.length === 0 || (login.appCerts ?? []).some((cert) => known.includes(cert));
}

/** Kayıt bekleyen kaydın sitesine bağlı bir sitenin mi (CHROME_EKLENTISI.md 6.15; aynı site değil). */
function linkedSite(metadata: ParolaMetadata, login: PendingLogin): boolean {
  return Boolean(login.url) && siteMatch(metadata.url, login.url) === 'bagli';
}

/**
 * Kullanıcının seçtiği kayda uygulama bağlanabilir mi: kayıtta o paket yoksa ya da yalnız paket adıyla varsa evet; imza
 * özetiyle varsa uygulamanınki tutmalı (inceleme bulgusu O11: taklit uygulama cevapla da gerçeğin kaydına bağlanmaz).
 */
function linkable(metadata: ParolaMetadata, login: PendingLogin): boolean {
  const app = login.app;
  if (!app) return false;
  if (!androidAppsOf(metadata).includes(app)) return true;
  const known = androidCertsOf(metadata)[app] ?? [];
  return known.length === 0 || (login.appCerts ?? []).some((cert) => known.includes(cert));
}

/** Uygulamada: uygulama kayda bağlanır, imza özetleri eklenir (AppLinks'teki gibi birleşir). Sitede değişmez. */
function bound<M extends ParolaMetadata>(metadata: M, login: PendingLogin): M {
  const app = login.app;
  if (!app) return metadata;
  const linked = withAndroidApps(metadata, [...androidAppsOf(metadata), app]);
  const certs = androidCertsOf(linked);
  return withAndroidCerts(linked, { ...certs, [app]: [...new Set([...(certs[app] ?? []), ...(login.appCerts ?? [])])] });
}
