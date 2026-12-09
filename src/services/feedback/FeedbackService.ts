import type { FeedbackDraft } from '../../app/feedback';
import type { SupportMailContext } from '../../app/supportMail';

/**
 * Kullanıcının geri bildirimi (MASAUSTU_UYGULAMASI.md 7.12; Ayarlar › Destek). Masaüstünde uygulama içi form: metin, isteğe
 * bağlı cevap adresi ve kendi eklediği ekran görüntüsü Codeyzer'ın geri bildirim sunucusuna gider. Telefonlarda form yok,
 * destek e-postayla: uygulama e-posta uygulamasını açar, postayı kullanıcı gönderir (kullanıcının kararı, 9 Aralık 2026:
 * mağazaların "veri toplanmaz" beyanları değişmez). Eklentide ve tarayıcıdaki geliştirme sürümünde ikisi de yok, Destek
 * bölümü görünmez.
 */
export interface FeedbackService {
  /** Uygulama içi form (masaüstü). */
  isSupported(): boolean;
  /** Sunucunun reddi ve ağ hatası kullanıcı hatasıdır (`UserError`); taslak hiçbir yere saklanmaz. */
  send(draft: FeedbackDraft): Promise<void>;
  /** Destek e-postası (telefonlar). */
  supportsMail(): boolean;
  /** Postaya önceden yazılacak sürüm ve sistem (`supportMailUrl`); e-postası olmayan platformda hata. */
  mailContext(): Promise<SupportMailContext>;
}
