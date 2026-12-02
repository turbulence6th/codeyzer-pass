/**
 * İşletim sisteminin kasayı kilitleme isteği: ekran kilitlendi, bilgisayar uykuya geçti ya da kullanıcı menü
 * çubuğundan "Kasayı kilitle"yi seçti. Hareketsizlik kilidi ayrıca VaultApp'te sayılır.
 */
export interface LockSignalService {
  /** İstek gelince çağrılır; dönen fonksiyon dinlemeyi bırakır. */
  subscribe(onLock: () => void): () => void;
}
