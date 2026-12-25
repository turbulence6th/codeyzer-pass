/**
 * İşletim sisteminin kasayı kilitleme isteği: ekran kilitlendi, bilgisayar uykuya geçti ya da kullanıcı menü
 * çubuğundan "Kasayı kilitle"yi seçti. Hareketsizlik kilidi ayrıca VaultApp'te sayılır.
 */
export interface LockSignalService {
  /** İstek gelince çağrılır, her zaman kilitlenir; dönen fonksiyon dinlemeyi bırakır. */
  subscribe(onLock: () => void): () => void;
  /**
   * Kullanıcı uygulama menüsünden "Kasayı kilitle"yi seçti (Mac, ⌘L): klavye kısayolu gibi açık pencerede (kaydedilmemiş
   * form) kilitlemez, karar arayüzde (vaultKeys.ts › menuLockAllowed). Telefonlarda gelmez. Dönen fonksiyon dinlemeyi bırakır.
   */
  onShortcutLock(handler: () => void): () => void;
  /**
   * Bilgisayar uykudan uyandı (masaüstü; inceleme bulgusu S3): eşitleme ağı ve bulut kutusunu yeniler. Telefonlarda
   * uygulamanın öne gelmesi aynı işi görür. Dönen fonksiyon dinlemeyi bırakır.
   */
  onWake(handler: () => void): () => void;
  /**
   * Kullanıcı uygulamadan çıktı: telefonda uygulama arka plana geçti, masaüstünde pencere kapatıldı (gizlenir), küçültüldü
   * ya da Mac'te uygulama gizlendi. Masaüstünde pencerenin odağını kaybetmesi ve başka pencerenin altında kalması sayılmaz
   * (Mac'te sayfanın görünürlüğü ve pencerenin 'hide' olayı örtülünce de gelir: karar desktop/src/windowLeave.ts). Otomatik kilit
   * "Uygulamadan çıkınca"yı besler (src/app/leaveLock.ts). Dönen fonksiyon dinlemeyi bırakır.
   */
  onLeave(handler: () => void): () => void;
  /**
   * Kasa açıldı ya da kilitlendi (masaüstü: menü çubuğu ve bildirim alanı simgesi kilidi açık işarete döner;
   * MASAUSTU_UYGULAMASI.md 7.4). Telefonlarda bir şey yapmaz.
   */
  reportUnlocked(unlocked: boolean): void;
}
