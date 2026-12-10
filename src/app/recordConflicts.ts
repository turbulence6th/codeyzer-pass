import { canonicalJson, HybridLogicalClock } from '../core';
import type { RecordConflict, RecordPayload } from '../core';
import { androidAppsOf } from '../types/Parola';
import { recordTitle } from './recordView';

/**
 * Aynı anda düzenlemede ezilen değişiklik (inceleme bulgusu S7; KASA_VE_ANAHTARLAR.md 3.6): bu cihazda yapılan değişiklik,
 * başka cihazın onu görmeden yaptığı değişiklikle ya da silmeyle ezildi; ezilen hal bu cihazda şifreli saklı
 * (SyncEngine.conflicts). Arayüzün bilgisi gizli alan taşımaz: parolanın ve doğrulama kodunun yalnız var olup olmadığı ve
 * farklı olup olmadığı.
 */
export interface RecordConflictInfo {
  /** Çakışmanın anahtarı (conflictKey): çözerken verilir. */
  key: string;
  /** Kaydın kimliği. */
  id: string;
  /** Kaydın adı: kasadaki halden, silindiyse bu cihazdakinden. */
  title: string;
  /** Ezilen değişikliğin bu cihazda yapıldığı an (damgasından, ms). */
  lostAt: number;
  /** Onu ezen değişiklik: yapan cihaz ve anı (damgasından). */
  winner: { deviceId?: string; at: number };
  /** Bu cihazdaki (ezilen) hal. */
  lost: ConflictSide;
  /** Kasadaki hal; kayıt silindiyse yok. */
  current?: ConflictSide;
  /** Kasadaki halle farklı alanlar, gösterim sırasıyla (silinmiş kayıtta boş). */
  differs: ConflictField[];
}

/** Karşılaştırılan alanlar; other: görünmeyen ayrıntılar (bağlı uygulamanın imzası, bilinmeyen alanlar). */
export type ConflictField = 'serviceName' | 'url' | 'kullaniciAdi' | 'parola' | 'otp' | 'passkey' | 'apps' | 'other';

/** Halin gösterilen alanları; parola ve kod anahtarı yer almaz. */
export interface ConflictSide {
  serviceName: string;
  url: string;
  kullaniciAdi: string;
  parola: boolean;
  otp: boolean;
  /** Geçiş anahtarının kullanıcı adı; anahtar yoksa undefined. */
  passkey?: string;
  apps: string[];
}

/** Görünen alanlar ve karşılaştırılan değerleri (gizli alanlar tam değeriyle karşılaştırılır, arayüze gitmez). */
const FIELDS: Array<[Exclude<ConflictField, 'other'>, (payload: RecordPayload) => unknown]> = [
  ['serviceName', (payload) => payload.metadata?.serviceName ?? ''],
  ['url', (payload) => payload.metadata?.url ?? ''],
  ['kullaniciAdi', (payload) => payload.data.kullaniciAdi ?? ''],
  ['parola', (payload) => payload.data.parola ?? ''],
  ['otp', (payload) => payload.data.otp ?? ''],
  ['passkey', (payload) => payload.data.passkey ?? null],
  ['apps', (payload) => androidAppsOf(payload.metadata)],
];

/** Görünen alanlar ve son değişiklik zamanı dışında kalan her şey (lastUpdated her yazmada değişir, fark sayılmaz). */
function hiddenPart({ data, metadata }: RecordPayload): string {
  const { kullaniciAdi: _user, parola: _password, otp: _otp, passkey: _passkey, ...restData } = data;
  const { serviceName: _name, url: _url, android: _android, androidApps: _apps, lastUpdated: _updated, favicon: _favicon, ...restMeta } =
    metadata ?? {};
  return canonicalJson({ data: restData, metadata: restMeta });
}

/** İki halin farklı alanları; boşsa içerik aynıdır (son değişiklik zamanı dışında). */
export function differingFields(lost: RecordPayload, current: RecordPayload): ConflictField[] {
  const visible = FIELDS.filter(([, value]) => canonicalJson(value(lost)) !== canonicalJson(value(current))).map(([field]) => field);
  return hiddenPart(lost) === hiddenPart(current) ? visible : [...visible, 'other'];
}

function sideOf({ data, metadata }: RecordPayload): ConflictSide {
  return {
    serviceName: metadata?.serviceName?.trim() ?? '',
    url: metadata?.url?.trim() ?? '',
    kullaniciAdi: data.kullaniciAdi ?? '',
    parola: Boolean(data.parola),
    otp: Boolean(data.otp),
    ...(data.passkey && { passkey: data.passkey.userName || data.passkey.rpId }),
    apps: androidAppsOf(metadata),
  };
}

const momentOf = (hlc: string): number => HybridLogicalClock.parse(hlc).wallMs;

/**
 * Arayüzün bilgisi; iki hal aynıysa undefined (aynı değişiklik iki cihazda yapıldı ya da kullanıcı sonradan elle
 * birleştirdi): çakışma sessizce atılır. lost ve current normalizeParolaPayload'dan geçmiş olmalı.
 */
export function conflictInfo(key: string, conflict: RecordConflict, lost: RecordPayload, current?: RecordPayload): RecordConflictInfo | undefined {
  const differs = current ? differingFields(lost, current) : [];
  if (current && differs.length === 0) return undefined;
  return {
    key,
    id: conflict.lost.id,
    title: recordTitle(current ?? lost),
    lostAt: momentOf(conflict.lost.hlc),
    winner: { deviceId: HybridLogicalClock.nodeIdOf(conflict.winner), at: momentOf(conflict.winner) },
    lost: sideOf(lost),
    ...(current && { current: sideOf(current) }),
    differs,
  };
}
