import { t, tCount } from '../i18n/locale';

/**
 * Yedek açıcının arayüzdeki yerleri (YEDEK_VE_KURTARMA.md 3.13): yedek kaydedilince bildirim açıcıyı da kaydetmeyi önerir
 * (tek dokunuş), Ayarlar › Yedekleme'de de kendi satırı vardır. Açıcıyı kaydetmek kimlik sormaz: kasa verisi taşımaz.
 */

/** Öneri okunup dokunulacak kadar ekranda kalır (varsayılan bildirim 2,5 sn). */
export const BACKUP_OFFER_MS = 10_000;

export function backupSavedNotice(count: number): { message: string; action: string; duration: number } {
  return {
    message: tCount(count, 'Yedek kaydedildi · {count} kayıt·tekil', 'Yedek kaydedildi · {count} kayıt'),
    action: t('Açıcıyı da kaydet'),
    duration: BACKUP_OFFER_MS,
  };
}

export type BackupRow = 'authenticator' | 'chrome' | 'backup' | 'opener' | 'restore';

/**
 * Ayarlar › Yedekleme'nin satırları sırayla: içe aktarmalar (kodlar, Chrome'un parola dosyası; YEDEK_VE_KURTARMA.md 3.19),
 * sonra yedek. Dosya açılıp kaydedilemeyen yerde (eklenti) yalnız kod aktarma.
 */
export function backupRows(canUseFiles: boolean): BackupRow[] {
  return canUseFiles ? ['authenticator', 'chrome', 'backup', 'opener', 'restore'] : ['authenticator'];
}
