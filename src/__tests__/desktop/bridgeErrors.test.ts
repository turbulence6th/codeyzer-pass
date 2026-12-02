// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { UserError } from '../../core/errors';
import { BridgeResult, errorFromBridge, failureOf, valueOf, withPageErrors } from '../../services/desktop/bridgeErrors';

/**
 * Masaüstü köprüsünün hataları (inceleme bulguları E10 ve A7). Electron'un contextBridge'i köprüden atılan Error'ın yalnız
 * iletisini geçirir, kodu ve sınıfı düşer; düz nesne alanlarıyla geçer (Electron 44'te denendi). Ana süreç hatayı düz
 * nesneyle bildirir (failureOf), preload onu olduğu gibi reddeder (valueOf), sayfa yeniden Error'a çevirir (withPageErrors).
 */

const caught = (work: () => unknown): unknown => {
  try {
    work();
  } catch (error) {
    return error;
  }
  throw new Error('hata atılmadı');
};

describe('ana süreç: hatanın köprüden geçecek biçimi', () => {
  it('kullanıcı hatası işaretlenir', () => {
    expect(failureOf(new UserError('Kimlik doğrulanamadı.'))).toEqual({ ok: false, message: 'Kimlik doğrulanamadı.', user: true, key: 'Kimlik doğrulanamadı.' });
  });

  it('kullanıcı hatası anahtarı ve değerleriyle geçer: sayfa iletiyi kendi dilinde gösterir (AGENTS.md 16.3)', () => {
    const failure = failureOf(new UserError('Windows Hello açılamadı: {detail}', { params: { detail: 'çıkış kodu 5' } }));
    expect(failure).toEqual({
      ok: false,
      message: 'Windows Hello açılamadı: çıkış kodu 5',
      user: true,
      key: 'Windows Hello açılamadı: {detail}',
      params: { detail: 'çıkış kodu 5' },
    });
    const error = errorFromBridge(failure) as UserError;
    expect(error).toBeInstanceOf(UserError);
    expect(error.key).toBe('Windows Hello açılamadı: {detail}');
    expect(error.params).toEqual({ detail: 'çıkış kodu 5' });
  });

  it('kod korunur: iCloud ve Google Drive reddi', () => {
    const full = Object.assign(new Error('iCloud depolama alanı dolu.'), { code: 'icloud-dolu' });
    expect(failureOf(full)).toEqual({ ok: false, message: 'iCloud depolama alanı dolu.', code: 'icloud-dolu' });
    const account = Object.assign(new UserError('Google Drive bağlantısı koptu: yeniden bağlan.'), { code: 'drive-hesap' });
    expect(failureOf(account)).toEqual({
      ok: false,
      message: 'Google Drive bağlantısı koptu: yeniden bağlan.',
      code: 'drive-hesap',
      user: true,
      key: 'Google Drive bağlantısı koptu: yeniden bağlan.',
    });
  });

  it('kullanıcı hatasının sebebi metin olarak geçer: sayfanın günlüğünde görünsün', () => {
    const cause = new TypeError('fetch failed');
    expect(failureOf(new UserError("Google Drive'a bağlanılamadı. İnternet bağlantını kontrol edip yeniden dene.", { cause }))).toEqual({
      ok: false,
      message: "Google Drive'a bağlanılamadı. İnternet bağlantını kontrol edip yeniden dene.",
      user: true,
      key: "Google Drive'a bağlanılamadı. İnternet bağlantını kontrol edip yeniden dene.",
      cause: 'TypeError: fetch failed',
    });
    expect(failureOf(new UserError('Kasa açık değil.', { cause: 'pencere yok' }))).toMatchObject({ cause: 'pencere yok' });
  });

  it('teknik hata kullanıcı hatası sayılmaz; hata olmayan değer de bildirilir', () => {
    expect(failureOf(new Error('ENOENT: no such file or directory'))).toEqual({ ok: false, message: 'ENOENT: no such file or directory' });
    expect(failureOf({ code: 42 })).toEqual({ ok: false, message: '[object Object]' });
    expect(failureOf('bozuk')).toEqual({ ok: false, message: 'bozuk' });
  });
});

describe('preload: cevabın değeri', () => {
  it('başarılı cevabın değeri döner', () => {
    expect(valueOf({ ok: true, value: 'Mac' })).toBe('Mac');
  });

  it('başarısız cevap Error değil düz nesne olarak atılır: köprü Error\'ın kodunu düşürür', () => {
    const failure: BridgeResult<string> = { ok: false, message: 'Google Drive bağlı değil.', code: 'drive-hesap', user: true };
    const thrown = caught(() => valueOf(failure));
    expect(thrown).not.toBeInstanceOf(Error);
    expect(thrown).toEqual(failure);
  });
});

describe('sayfa: köprünün hataları yeniden Error olur', () => {
  it('kullanıcı hatası UserError olur, kodu taşınır', () => {
    const error = errorFromBridge({ ok: false, message: 'Google Drive bağlı değil.', code: 'drive-hesap', user: true });
    expect(error).toBeInstanceOf(UserError);
    expect(error).toMatchObject({ message: 'Google Drive bağlı değil.', code: 'drive-hesap' });
    expect((error as Error).cause).toBeUndefined();
    const withCause = errorFromBridge({ ok: false, message: "Google Drive'a bağlanılamadı.", user: true, cause: 'TypeError: fetch failed' });
    expect((withCause as Error).cause).toBe('TypeError: fetch failed');
  });

  it('teknik hata sıradan Error olur', () => {
    const error = errorFromBridge({ ok: false, message: 'iCloud depolama alanı dolu.', code: 'icloud-dolu' });
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(UserError);
    expect(error).toMatchObject({ message: 'iCloud depolama alanı dolu.', code: 'icloud-dolu' });
    expect(errorFromBridge({ ok: false, message: 'Yetkisiz istek.' })).not.toHaveProperty('code');
  });

  it('köprünün bilmediği hatalar olduğu gibi kalır', () => {
    const ipc = new Error("Error invoking remote method 'sir:oku': Error: No handler registered for 'sir:oku'");
    expect(errorFromBridge(ipc)).toBe(ipc);
    for (const value of [undefined, 'metin', { message: 'ok alanı yok' }, { ok: false, message: 42 }]) {
      expect(errorFromBridge(value)).toBe(value);
    }
  });

  it('köprünün bütün işlevleri sarılır, değerler ve iç içe nesneler korunur', async () => {
    const unsubscribe = () => undefined;
    const raw = {
      os: 'macos' as const,
      deviceName: async () => 'Mac',
      drive: {
        supported: true,
        token: async (): Promise<string> => {
          throw { ok: false, message: 'Google Drive bağlantısı koptu: yeniden bağlan.', code: 'drive-hesap', user: true };
        },
      },
      cloudPost: {
        send: async (): Promise<void> => {
          throw { ok: false, message: 'iCloud depolama alanı dolu.', code: 'icloud-dolu' };
        },
        // Eşzamanlı: abonelik hemen döner (bekletilseydi aboneliği bırakan işlev Promise olurdu)
        onIncoming: (handler: () => void) => (handler === noop ? unsubscribe : undefined),
      },
      visibility: {
        isVisible: (): boolean => {
          throw { ok: false, message: 'Kasa hazır değil.', user: true };
        },
      },
    };
    const noop = () => undefined;
    const bridge = withPageErrors(raw);

    expect(bridge.os).toBe('macos');
    expect(bridge.drive.supported).toBe(true);
    await expect(bridge.deviceName()).resolves.toBe('Mac');

    const token = await bridge.drive.token().catch((error: unknown) => error);
    expect(token).toBeInstanceOf(UserError);
    expect(token).toMatchObject({ message: 'Google Drive bağlantısı koptu: yeniden bağlan.', code: 'drive-hesap' });

    const send = await bridge.cloudPost.send().catch((error: unknown) => error);
    expect(send).toBeInstanceOf(Error);
    expect(send).toMatchObject({ code: 'icloud-dolu' });

    // Geri çağrı olduğu gibi iletilir, eşzamanlı dönen değer Promise'e çevrilmez
    expect(bridge.cloudPost.onIncoming(noop)).toBe(unsubscribe);
    const sync = caught(() => bridge.visibility.isVisible());
    expect(sync).toBeInstanceOf(UserError);
    expect(sync).toMatchObject({ message: 'Kasa hazır değil.' });
  });

  it('aynı köprü bir kez sarılır', () => {
    const raw = { deviceName: async () => 'Mac' };
    expect(withPageErrors(raw)).toBe(withPageErrors(raw));
  });
});
