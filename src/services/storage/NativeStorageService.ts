import { registerPlugin } from '@capacitor/core';
import { StorageService } from './StorageService';

interface SharedStoragePlugin {
  get(options: { key: string }): Promise<{ value?: string | null }>;
  set(options: { key: string; value: string }): Promise<void>;
  remove(options: { key: string }): Promise<void>;
  /** Değer ya da beklenen değer verilmezse dosya yok demektir (null köprüde "null" metnine dönüşebilir). */
  replace(options: { key: string; value?: string; expected?: string }): Promise<{ replaced: boolean }>;
}

const SharedStorage = registerPlugin<SharedStoragePlugin>('SharedStorage');

/**
 * iOS ve Android: depolar anahtar başına dosyadır. iOS'ta App Group klasöründe (ios/App/Shared/VaultStore.swift; otomatik
 * doldurma uzantısı kayıtları buradan okur), Android'de uygulamanın yedeklenmeyen klasöründe (android/.../vault/VaultFiles.kt).
 * İçerik zaten şifrelidir. Hata olursa başka yere yazılmaz, hata yukarı çıkar.
 */
export class NativeStorageService implements StorageService {
  async getItem(key: string): Promise<string | null> {
    return (await SharedStorage.get({ key })).value ?? null;
  }

  setItem(key: string, value: string): Promise<void> {
    return SharedStorage.set({ key, value });
  }

  removeItem(key: string): Promise<void> {
    return SharedStorage.remove({ key });
  }

  /**
   * Gelen kutusunu yerel kod da yazar (iPhone: ios/App/Shared/PostaFetcher.swift ve uzantı; Android: posta/Inbox.kt):
   * karşılaştırma ve yazma yerel tarafta aynı kilit altındadır.
   */
  async replaceItem(key: string, value: string | null, expected: string | null): Promise<boolean> {
    const result = await SharedStorage.replace({ key, ...(value !== null && { value }), ...(expected !== null && { expected }) });
    return result.replaced === true;
  }
}
