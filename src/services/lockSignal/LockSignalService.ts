/**
 * İşletim sisteminin kasayı kilitleme isteği: ekran kilitlendi, bilgisayar uykuya geçti ya da kullanıcı menü
 * çubuğundan "Kasayı kilitle"yi seçti. Hareketsizlik kilidi ayrıca VaultApp'te sayılır.
 */
export interface LockSignalService {
  /** İstek gelince çağrılır; dönen fonksiyon dinlemeyi bırakır. */
  subscribe(onLock: () => void): () => void;
  /**
   * Bilgisayar uykudan uyandı (masaüstü; inceleme bulgusu S3): eşitleme ağı ve bulut kutusunu yeniler. Telefonlarda
   * uygulamanın öne gelmesi aynı işi görür. Dönen fonksiyon dinlemeyi bırakır.
   */
  onWake(handler: () => void): () => void;
}
