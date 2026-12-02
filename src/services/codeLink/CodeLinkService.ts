/**
 * Doğrulama kodu kurulum bağlantısı: sitenin otpauth://totp/… bağlantısı ya da Google Authenticator'ın aktarma kodu
 * (otpauth-migration://). İşletim sistemi bağlantıyı bu uygulamaya açtırınca gelir: macOS'ta Sistem Ayarları › Otomatik
 * Doldurma ve Parolalar › "Doğrulama kodlarını ayarlayın" Codeyzer Pass ise Safari'deki ya da bir görüntüdeki kurulum QR'ı.
 */
export interface CodeLinkService {
  /** Bağlantı gelince (uygulama onunla açıldıysa hemen) çağrılır; dönen fonksiyon dinlemeyi bırakır. */
  subscribe(onLink: (url: string) => void): () => void;
}
