// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { BACKUP_OFFER_MS, backupRows, backupSavedNotice } from '../../ui/backupOpenerNotice';

describe('yedekten sonra açıcının önerisi', () => {
  it('yedek kaydedilince bildirim açıcıyı tek dokunuşla kaydetmeyi önerir ve okunacak kadar ekranda kalır', () => {
    expect(backupSavedNotice(12)).toEqual({ message: 'Yedek kaydedildi · 12 kayıt', action: 'Açıcıyı da kaydet', duration: BACKUP_OFFER_MS });
    expect(backupSavedNotice(1).message).toBe('Yedek kaydedildi · 1 kayıt');
    expect(BACKUP_OFFER_MS).toBeGreaterThanOrEqual(8000);
  });
});

describe('Ayarlar › Yedekleme satırları', () => {
  it("dosya açılabilen yerde Chrome'dan aktarma kodların altında, açıcının kendi satırı yedeğin hemen altında", () => {
    expect(backupRows(true)).toEqual(['authenticator', 'chrome', 'backup', 'opener', 'restore']);
  });

  it('dosya kaydedilemeyen yerde (eklenti) yalnız kod aktarma; Chrome dosyası da seçilemez', () => {
    expect(backupRows(false)).toEqual(['authenticator']);
  });
});
