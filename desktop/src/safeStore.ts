import { safeStorage } from 'electron';

/**
 * safeStorage'ın deposu (anahtar zinciri, DPAPI, anahtarlık) sırrı gerçekten koruyor mu. Linux'ta anahtarlık yoksa
 * safeStorage sabit bir anahtar kullanır (basic_text): o zaman sır yazılmaz ve okunmaz. Kasa sırları (secrets.ts) ve
 * Google'ın uzun süreli belirteci (googleDrive.ts; inceleme bulgusu G10) aynı denetimi kullanır. safeStorage'ın
 * eşzamansız yöntemleri (Electron 45'te eşzamanlılar kullanımdan kalktı, 46'da yok): eşzamanlıyla şifrelenmiş veriyi de
 * açarlar, biçim aynıdır.
 */
export async function protectedSafeStorage(): Promise<boolean> {
  const weakLinux = process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text';
  return !weakLinux && (await safeStorage.isAsyncEncryptionAvailable());
}
