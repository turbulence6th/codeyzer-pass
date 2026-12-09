import type { FeedbackDraft } from '../../app/feedback';

/**
 * Kullanıcının geri bildirimi (MASAUSTU_UYGULAMASI.md 7.12; Ayarlar › Destek): metin, isteğe bağlı cevap adresi ve kendi
 * eklediği ekran görüntüsü Codeyzer'ın geri bildirim sunucusuna gider. Şimdilik yalnız masaüstünde (kullanıcının kararı,
 * 9 Aralık 2026); diğer platformlarda desteklenmez, Destek bölümü görünmez.
 */
export interface FeedbackService {
  isSupported(): boolean;
  /** Sunucunun reddi ve ağ hatası kullanıcı hatasıdır (`UserError`); taslak hiçbir yere saklanmaz. */
  send(draft: FeedbackDraft): Promise<void>;
}
