/**
 * Chrome eklentisi ile masaüstü uygulaması arasındaki istekler (native messaging üzerinden).
 * Yol: eklenti → Chrome'un başlattığı köprü programı → yerel soket → masaüstü uygulaması → açık kasa.
 */

import { UserError } from '../../core/errors';
import { isMsgId, MsgId } from '../../i18n';
import { t } from '../../i18n/locale';
import { cleanParams, I18nParams } from '../../i18n/text';
import { isIconData } from '../siteIcon/SiteIconService';

/** Masaüstü uygulamasının Chrome'a kaydettiği köprü programının adı. */
export const NATIVE_HOST_NAME = 'com.codeyzer.pass';

/**
 * Eklentinin masaüstündeki kimliği. İlk bağlantıda eklenti üretir ve kullanıcı Mac'te bir kez onaylar;
 * masaüstü anahtarın kendisini değil özetini saklar. Onaysız istemcinin istekleri cevaplanmaz.
 */
export interface ExtensionClient {
  id: string;
  /** 32 bayt rastgele, base64url. */
  key: string;
  /** Onay ekranında görünen ad (Chrome, Brave...). */
  name: string;
}

/** Eklentide düzenlenebilen alanlar; uygulama bağlantıları gibi diğer alanlar güncellemede korunur. */
export interface EditableRecord {
  serviceName: string;
  url: string;
  username: string;
  password: string;
  /** Sayfanın simgesi (Chrome'un indirdiği, yeniden çizilmiş): kayda değil, Mac'in simge önbelleğine yazılır. */
  icon?: string;
  /**
   * Kayıtta eklentinin göstermediği gizli alan var (doğrulama kodu ya da geçiş anahtarı): parola boş kalabilir (inceleme
   * bulgusu A10). Yalnız kayit-getir cevabında; kaydet isteğinde yok sayılır.
   */
  otherSecret?: boolean;
}

/**
 * Kaydetme önerisinin yakaladığı giriş (Chrome eklentisi, CHROME_EKLENTISI.md 6.10). Karşılaştırmayı masaüstü yapar:
 * kasadaki parolalar karşılaştırma için eklentiye gelmez (inceleme bulgusu H16).
 */
export interface CapturedCredentials {
  /** Sayfanın kökeni (pageOrigin): masaüstü yalnız siteye bakar. */
  url: string;
  /** giris: tek parola alanı; kayit: yeni parola ve tekrarı; degistir: mevcut ve yeni parola. */
  kind: 'giris' | 'kayit' | 'degistir';
  /** Boş olabilir: formda kullanıcı adı yoktu. */
  username: string;
  /** Girişte yazılan, üyelikte ve değiştirmede yeni parola. */
  password: string;
  /** Parola değiştirmede formdaki mevcut parola. */
  currentPassword?: string;
  /**
   * Var olan kaydı seçen değeri (girişte ve üyelikte kullanıcı adı, parola değiştirmede mevcut parola) kullanıcı yazdı ya
   * da eklenti doldurdu, o andan beri değişmedi. Yoksa kayıt güncellenmez, yeni kayıt önerilir: sayfanın betikle yazdığı
   * kullanıcı adı kasadaki bir kaydın parolasını ezdiremez (H16).
   */
  trusted?: true;
}

/** `kaydetme-karari`nın cevabı: masaüstünün kararı. */
export type SaveDecision =
  /** Önerilecek bir şey yok: aynı kullanıcı adı ve parola kasada; ya da değiştirmede eşleşen kayıt ve kullanıcı adı yok. */
  | { state: 'yok' }
  /** Yeni kayıt. existing: o kullanıcı adının kaydı var ama değer güvenilir değil (trusted yok); o kayıt değişmez. */
  | { state: 'yeni'; existing?: true }
  /** Var olan kaydın parolası güncellenir; kaydın adı ve kullanıcı adı öneride görünür. */
  | { state: 'guncelle'; accountId: string; title: string; username: string };

/** `parola-guncelle`nin cevabı. undoMs: güncelleme bu kadar süre geri alınabilir (`geri-al`). updated false: karar değişti, bir şey yazılmadı. */
export type PasswordUpdate = { updated: true; id: string; undoMs?: number } | { updated: false };

/** `geri-al`ın cevabı (VaultApp.undoUpdate): geri alındı; süre doldu ya da kayıt bu arada değişti, bir şey yazılmadı. */
export type UndoOutcome = 'undone' | 'expired' | 'changed';

export type ExtensionRequest =
  | { type: 'durum' }
  /** Bu tarayıcıyı Mac uygulamasıyla eşleştirir; kullanıcı Mac'te onaylayana kadar bekler. */
  | { type: 'eslestir' }
  /** Kasa kilitliyse Mac'te Touch ID sorulur. */
  | { type: 'kilit-ac' }
  /**
   * Sitenin hesapları. Hepsi aynı sitenin olduğundan simgeleri de aynıdır: simge yalnız ilk hesapta gelir, eklenti
   * hepsine dağıtır (inceleme bulgusu C11: onlarca hesaplı sitede her hesapta 24 KB'lık simge Chrome'un 1 MB'lık mesaj
   * sınırını aşıyordu). simgesiz: simge hiç gelmez (alan içi özet, doldurma ve kaydetme kararı simgeye bakmaz). bagli:
   * bağlı sitelerin hesapları da gelir (CHROME_EKLENTISI.md 6.15), sitenin kendi hesaplarından sonra ve her biri kendi
   * sitesi (linkedSite) ve simgesiyle; önceki sürüm eklenti istemez, bağlı hesabı etiketsiz göstermez.
   */
  | { type: 'site-hesaplari'; url: string; simgesiz?: true; bagli?: true }
  /**
   * Mac otomatik doldurma uzantısı için bütün hesaplar (parola ve kod anahtarı olmadan); Chrome eklentisine verilmez.
   * urls: sayfanın kökenleri (sistemin verdiği kimlikler, en çok MAX_AUTOFILL_SITES); onlara uyan hesaplar `matched`
   * işaretlenir. Uzantı listeyi tek istekle alır: site başına `site-hesaplari` ve onun simgeleri gerekmez (inceleme
   * bulgusu O6).
   */
  | { type: 'hesaplar'; urls?: string[] }
  /**
   * Mac otomatik doldurma uzantısı: uygulama sistemin önerilerini yeniden yazar (kasa kilitliyse kilit açılınca).
   * Sağlayıcı Sistem Ayarları'nda açılınca (sistem önerileri silmiş olabilir) her zaman; ifStale: liste açılınca, ancak
   * son yazma başarısızsa ya da eskiyse (inceleme bulgusu O6).
   */
  | { type: 'oneriler-tazele'; ifStale?: boolean }
  | { type: 'ara'; query: string }
  | { type: 'kimlik-bilgisi'; accountId: string }
  /** Hesabın o anki doğrulama kodu; anahtarın kendisi eklentiye hiç gelmez. */
  | { type: 'dogrulama-kodu'; accountId: string }
  | { type: 'kayit-getir'; accountId: string }
  /** accountId yoksa yeni kayıt; varsa o kayıt güncellenir. */
  | { type: 'kaydet'; accountId?: string; record: EditableRecord }
  | { type: 'sil'; accountId: string }
  | { type: 'kilitle' }
  /**
   * Hesabın parolasını ya da o anki doğrulama kodunu masaüstü panoya yazar (inceleme bulgusu H6): eklentiye gelmez;
   * masaüstü gizli işaretler, süresi dolunca, kilitte ve çıkışta siler. Önceki sürüm bilmez ('gecersiz'): eklenti kendisi
   * kopyalar.
   */
  | { type: 'kopyala'; accountId: string; field: 'parola' | 'kod' }
  /** Masaüstü yeni bir parola üretip panoya yazar (kasa kilitliyken de; parola eklentiye gelmez). */
  | { type: 'uret-kopyala' }
  /**
   * Kaydetme önerisinin kararı (inceleme bulgusu H16): yakalanan giriş kasada yok mu, aynı mı, parolası farklı mı.
   * Karşılaştırmayı masaüstü yapar, kasadaki parolalar eklentiye gelmez. Kullanıcının eylemi değildir: otomatik kilidi
   * ertelemez. Önceki sürüm bilmez ('gecersiz'): eklenti o zaman yalnız sitede o kullanıcı adının kaydı yoksa önerir.
   */
  | { type: 'kaydetme-karari'; login: CapturedCredentials }
  /**
   * Önerideki "Güncelle": masaüstü kararı yeniden verir. Hâlâ bu kaydın güncellenmesiyse yalnız parolayı değiştirir,
   * güncelleme birkaç dakika geri alınabilir (`geri-al`); değilse bir şey yazmaz.
   */
  | { type: 'parola-guncelle'; accountId: string; login: CapturedCredentials }
  /**
   * Kaydın son güncellemesini geri alır: önceki parola yalnız masaüstünün belleğinde, birkaç dakika durur (kullanıcının
   * kararı, H16). Önceki sürüm bilmez ('gecersiz'): eklenti "Geri al"ı göstermez.
   */
  | { type: 'geri-al'; accountId: string };

/** Otomatik doldurma uzantısının listesi ve sistemin öneri kimlikleri: parola ve kod anahtarı yok, sadece olup olmadıkları. */
export interface AutofillAccount {
  id: string;
  title: string;
  username: string;
  /** Kaydın adresindeki alan adı (listede gösterilir). */
  host?: string;
  /** Kayıt edilebilir alan adı (us04web.zoom.us → zoom.us): önerinin sitesi. */
  site?: string;
  password?: true;
  otp?: true;
  /** Sayfanın sitesine uyuyor (`hesaplar` kökenlerle sorulduysa). */
  matched?: true;
  /** Sayfanın sitesine bağlı siteden uyuyor (CHROME_EKLENTISI.md 6.15): listede kaydın kendi sitesi gösterilir; matched da işaretli. */
  linked?: true;
}

/** Eklentiden giden her mesaj: kim olduğu ve ne istediği. Köprü programı mesajı olduğu gibi taşır. */
export interface ExtensionMessage {
  client: ExtensionClient;
  request: ExtensionRequest;
}

/**
 * Eklentinin ayrıca ele aldığı hatalar. gecersiz: masaüstü isteği tanımadı ya da sınırların dışında saydı (eklenti ile
 * uygulamanın sürümleri uyuşmuyor); uygulama çalışıyor, "kapalı" denmez. kilitli: kasa kilitli (eklenti hesapları
 * sorarken kilidi ayrıca durum sormadan öğrenir). buyuk: cevap Chrome'un köprü programından aldığı tek mesaja (1 MB)
 * sığmazdı, ör. sitede binlerce hesap; uygulama çalışıyor. hazir-degil: uygulama açılıyor, onay henüz sorulamadı (ret
 * değil; karşılama sekmesi biraz sonra yeniden ister, CHROME_EKLENTISI.md 6.6).
 */
export type ExtensionErrorCode = 'eslesmemis' | 'reddedildi' | 'hazir-degil' | 'gecersiz' | 'kilitli' | 'buyuk';

/** Hata da bir cevaptır: köprü programı ve soket yalnızca taşır, yorumlamaz. */
export interface ExtensionReply {
  result?: unknown;
  /** Hatanın o anki dildeki metni: iletiyi olduğu gibi gösteren yerel uzantı (Mac'in otomatik doldurması) ve günlük için. */
  error?: string;
  /** Hatanın katalog anahtarı ve değerleri: eklenti iletiyi tarayıcının dilinde gösterir (AGENTS.md 16.4). */
  key?: string;
  params?: I18nParams;
  code?: ExtensionErrorCode;
}

/** Kullanıcıya gösterilecek hata cevabı. */
export function errorReply(key: MsgId, options: { code?: ExtensionErrorCode; params?: I18nParams } = {}): ExtensionReply {
  return {
    error: t(key, options.params),
    key,
    ...(options.params && { params: options.params }),
    ...(options.code && { code: options.code }),
  };
}

/** Yakalanan hata: kullanıcı hatası anahtarıyla gider; teknik hata günlüğe yazılır, yerine `fallback` gider (inceleme bulgusu A7). */
export function errorReplyOf(error: unknown, fallback: MsgId, log: (detail: unknown) => void = console.error): ExtensionReply {
  if (error instanceof UserError && error.message) {
    if (error.cause !== undefined) log(error.cause);
    return { error: isMsgId(error.key) ? t(error.key, error.params) : error.message, key: error.key, ...(error.params && { params: error.params }) };
  }
  log(error);
  return errorReply(fallback);
}

/**
 * Cevabın iletisi o anki dilde yeniden kurulur (anahtarı katalogdaysa). İletiyi olduğu gibi gösteren yerel uzantı (Mac'in
 * otomatik doldurması) uygulamanın dilini görsün: cevap başka bir bağlamda (preload sistemin dilini bilir) kurulmuş olabilir.
 */
export function localizeReply(reply: ExtensionReply): ExtensionReply {
  return reply.error !== undefined && reply.key !== undefined && isMsgId(reply.key) ? { ...reply, error: t(reply.key, cleanParams(reply.params)) } : reply;
}

export type ExtensionRequestHandler = (request: ExtensionRequest) => Promise<ExtensionReply>;

const MAX_TEXT = 2048;
/** Uygulamalar birden çok alan adı bildirebilir (ilişkili alanlar); fazlası istekte gönderilmez. */
export const MAX_AUTOFILL_SITES = 16;

/**
 * Sitenin hesapları sorulurken masaüstüne giden adres: yalnız sayfanın kökeni (şema, alan adı, kapı). Masaüstü sadece
 * siteye ve şifrelenmemiş bağlantıya bakar; tam adres (sorgu dizesindeki belirteçler) ona gitmez. Microsoft, Okta ve
 * SAML girişlerinin 2 KB'ı geçen adresleri isteği geçersiz kılıyordu (inceleme bulgusu C3). Web adresi değilse boş.
 */
export function pageOrigin(url: string): string {
  try {
    const { origin } = new URL(url);
    return origin === 'null' ? '' : origin;
  } catch {
    return '';
  }
}
const CLIENT_ID = /^[0-9a-f-]{36}$/i;
const CLIENT_KEY = /^[A-Za-z0-9_-]{43}$/;

export function isExtensionRequest(value: unknown): value is ExtensionRequest {
  const request = value as Record<string, unknown> | null;
  switch (request?.type) {
    case 'durum':
    case 'eslestir':
    case 'kilit-ac':
    case 'kilitle':
    case 'uret-kopyala':
      return true;
    case 'kopyala':
      return isText(request.accountId) && (request.field === 'parola' || request.field === 'kod');
    case 'hesaplar':
      return request.urls === undefined || (Array.isArray(request.urls) && request.urls.length <= MAX_AUTOFILL_SITES && request.urls.every(isText));
    case 'oneriler-tazele':
      return request.ifStale === undefined || typeof request.ifStale === 'boolean';
    case 'site-hesaplari':
      return isText(request.url) && (request.simgesiz === undefined || request.simgesiz === true) && (request.bagli === undefined || request.bagli === true);
    case 'ara':
      return isText(request.query);
    case 'kimlik-bilgisi':
    case 'dogrulama-kodu':
    case 'kayit-getir':
    case 'sil':
      return isText(request.accountId);
    case 'kaydet':
      return (request.accountId === undefined || isText(request.accountId)) && isEditableRecord(request.record);
    case 'kaydetme-karari':
      return isCapturedCredentials(request.login);
    case 'parola-guncelle':
      return isText(request.accountId) && isCapturedCredentials(request.login);
    case 'geri-al':
      return isText(request.accountId);
    default:
      return false;
  }
}

function isCapturedCredentials(value: unknown): value is CapturedCredentials {
  const login = value as Record<string, unknown> | null;
  if (!login || !isText(login.url) || !isText(login.username) || !isText(login.password) || login.password === '') return false;
  if (login.trusted !== undefined && login.trusted !== true) return false;
  switch (login.kind) {
    case 'giris':
    case 'kayit':
      return login.currentPassword === undefined;
    case 'degistir':
      return isText(login.currentPassword) && login.currentPassword !== '';
    default:
      return false;
  }
}

export function isExtensionClient(value: unknown): value is ExtensionClient {
  const client = value as Record<string, unknown> | null;
  return (
    typeof client?.id === 'string' &&
    CLIENT_ID.test(client.id) &&
    typeof client.key === 'string' &&
    CLIENT_KEY.test(client.key) &&
    typeof client.name === 'string' &&
    client.name.length > 0 &&
    client.name.length <= 64
  );
}

/**
 * Eşleştirme onayında iki tarafta gösterilen 6 haneli kod. İstemci anahtarından türer: eklenti her açıldığında
 * aynı kodu gösterir, Mac'teki onay penceresi de aynı kodu gösterir.
 */
export async function pairingCode(key: string): Promise<string> {
  const digest = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`codeyzer-eklenti-eslestirme-v1:${key}`))
  );
  const value = ((digest[0] << 16) | (digest[1] << 8) | digest[2]) % 1_000_000;
  return String(value).padStart(6, '0');
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_TEXT;
}

function isEditableRecord(value: unknown): value is EditableRecord {
  const record = value as Record<string, unknown> | null;
  return (
    Boolean(record) &&
    ['serviceName', 'url', 'username', 'password'].every((key) => isText(record?.[key])) &&
    (record?.icon === undefined || isIconData(record.icon))
  );
}
