import { noteOf } from '../app/recordForm';
import type { RecordSummary } from '../app/recordSummary';
import { formatAndroidApps, parseAndroidApps } from '../app/recordView';
import type { RecordEdit } from '../app/VaultApp';
import type { RecordPayload } from '../core';
import { androidAppsOf, withAndroidApps } from '../types/Parola';

/** Kayıt formunun değerleri (RecordFormDialog). */
export interface FormValues {
  serviceName: string;
  url: string;
  kullaniciAdi: string;
  parola: string;
  /** Kayıtlı doğrulama kodu anahtarı (otpauth bağlantısı); yoksa boş. */
  otp: string;
  /** Bağlı Android uygulamaları, virgülle ayrılmış paket adları. */
  android: string;
  /** Kaydın notu (gizli, çok satırlı); yoksa boş. */
  not: string;
}

/** Formun değerleri: düzenlemede kaydın tam içeriğinden (form açılınca yalnız o kayıt çözülür), yeni kayıtta boş. */
export function valuesOf(full?: RecordPayload, initialName = ''): FormValues {
  return {
    serviceName: full?.metadata.serviceName ?? initialName,
    url: full?.metadata.url ?? '',
    kullaniciAdi: full?.data.kullaniciAdi ?? '',
    parola: full?.data.parola ?? '',
    otp: full?.data.otp ?? '',
    android: formatAndroidApps(androidAppsOf(full?.metadata)),
    not: typeof full?.data.not === 'string' ? full.data.not : '',
  };
}

/**
 * Formdaki değişiklik: kayıt VaultApp'te tam içeriğinin üzerine yazılır, formun göstermediği alanlar (geçiş anahtarı,
 * bilinmeyen gizli alanlar) korunur. Düzenlemede (initial: form açılınca okunan hal) yalnız kullanıcının değiştirdiği
 * alanlar yazılır; dokunulmayanlar kaydın güncel halinden gelir: form açıkken başka cihazdan gelen değişiklik (yeni
 * parola) eski değerle ezilmez (inceleme, 25 Aralık 2026). Aynı alanı iki cihaz değiştirdiyse son kaydeden kazanır.
 * record: kaydın güncel özeti (metadata'sı eşitlemeyle tazelenir).
 */
export function editOf(values: FormValues, otp: string | undefined, record?: RecordSummary, initial?: FormValues): RecordEdit {
  const optional = (value: string) => value.trim() || undefined;
  const data: RecordEdit['data'] = { kullaniciAdi: values.kullaniciAdi.trim(), parola: values.parola, otp, not: noteOf(values.not) };
  if (!record || !initial) {
    return { data, metadata: withAndroidApps({ serviceName: optional(values.serviceName), url: optional(values.url) }, parseAndroidApps(values.android)) };
  }
  const changed = (name: keyof FormValues) => values[name] !== initial[name];
  const edit: NonNullable<RecordEdit['data']> = {};
  if (changed('kullaniciAdi')) edit.kullaniciAdi = data.kullaniciAdi;
  if (changed('parola')) edit.parola = data.parola;
  if (changed('not')) edit.not = data.not;
  if ((otp ?? '') !== initial.otp) edit.otp = otp;
  const metadata = { ...record.metadata };
  if (changed('serviceName')) metadata.serviceName = optional(values.serviceName);
  if (changed('url')) metadata.url = optional(values.url);
  return { data: edit, metadata: changed('android') ? withAndroidApps(metadata, parseAndroidApps(values.android)) : metadata };
}
