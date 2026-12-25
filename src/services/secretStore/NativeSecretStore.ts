import { registerPlugin } from '@capacitor/core';
import { SecretAccessDeniedError, SecretLostError, SecretStore, UNLOCK_READY, UnlockMethod, UnlockReadiness } from './SecretStore';

interface KeychainPlugin {
  unlockMethod(): Promise<{ method: UnlockMethod }>;
  get(options: { key: string; reason?: string; background?: boolean }): Promise<{ value?: string | null }>;
  set(options: { key: string; value: string; background?: boolean }): Promise<void>;
  remove(options: { key: string }): Promise<void>;
}

const Keychain = registerPlugin<KeychainPlugin>('Keychain');

/**
 * iOS ve Android: anahtarlar kullanıcı doğrulamasına bağlı durur. iOS'ta Anahtar Zinciri öğesi (ios/App/Shared/VaultStore.swift),
 * Android'de Keystore'a bağlı mühür (android/.../vault/VaultSecrets.kt). Biyometriyi ya da cihaz parolasını okurken
 * işletim sistemi sorar; doğrulama olmadan anahtar uygulamaya da gelmez. Sadece bu cihazdadır, yedekle taşınmaz.
 */
export class NativeSecretStore implements SecretStore {
  constructor(private readonly keychain: KeychainPlugin = Keychain) {}

  async unlockMethod(): Promise<UnlockMethod> {
    try {
      return (await this.keychain.unlockMethod()).method;
    } catch {
      return 'none';
    }
  }

  /** Hep hazır: cihazda parola (kilit ekranı) yoksa anahtarlar doğrulamasız saklanır, kurulunca da açılır. */
  async unlockReadiness(): Promise<UnlockReadiness> {
    return UNLOCK_READY;
  }

  async openUnlockSetup(): Promise<void> {}

  /**
   * Reddedilen doğrulama kimlik doğrulanamadı hatasıdır. Android'de ekran kilidi kaldırılınca (Yok ya da Kaydır) Keystore
   * doğrulamaya bağlı anahtarı kalıcı olarak geçersiz kılar (KeyPermanentlyInvalidatedException; PIN'i değiştirmek ve yeni
   * parmak izi eklemek kılmaz: setInvalidatedByBiometricEnrollment(false)): anahtar kayıp sayılır, kilit ekranı ne olduğunu
   * ve ne yapılacağını söyler (yerel katmanın iletisi günlüğe). iOS'ta cihaz
   * parolası kaldırılınca öğe silinir: değer gelmez (VaultApp bunu da kayıp sayar). Diğer hatalar sistemin iletisidir
   * (inceleme bulgusu A7).
   */
  async load(key: string, reason: string): Promise<string | null> {
    try {
      return (await this.keychain.get({ key, reason })).value ?? null;
    } catch (error) {
      const failure = error as { code?: unknown; message?: unknown } | null;
      if (failure?.code === 'reddedildi') throw new SecretAccessDeniedError();
      // Android: ekran kilidi kaldırılınca Keystore anahtarı geçersiz kılar (yerel katmanın iletisi günlüğe, sebebiyle)
      if (failure?.code === 'gecersiz') {
        throw new SecretLostError('Ekran kilidi kaldırıldığı için kasanın anahtarları silindi: kasa bu cihazda artık açılamaz. Bu cihazdaki kasayı sil; sonra kasası açık başka bir cihazın varsa ondan yeniden bağlan, yoksa şifreli yedekten geri yükle.', { cause: error });
      }
      throw error;
    }
  }

  save(key: string, value: string): Promise<void> {
    return this.keychain.set({ key, value });
  }

  /** Doğrulamasız öğe: cihazın ilk kilit açılışından sonra okunur (iOS'ta otomatik doldurma uzantısıyla paylaşılır). */
  async loadBackground(key: string): Promise<string | null> {
    return (await this.keychain.get({ key, background: true })).value ?? null;
  }

  saveBackground(key: string, value: string): Promise<void> {
    return this.keychain.set({ key, value, background: true });
  }

  remove(key: string): Promise<void> {
    return this.keychain.remove({ key });
  }
}
