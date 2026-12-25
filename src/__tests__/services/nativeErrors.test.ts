import { describe, expect, it } from 'vitest';
import { UserError } from '@/core/errors';
import { cloudIssueOf } from '@/services/cloudPost/CloudPostService';
import { NativeDriveTransport, NoDriveTransport } from '@/services/cloudPost/driveTransportFactory';
import { CapacitorFileService } from '@/services/files/CapacitorFileService';
import { fileError } from '@/services/files/FileService';
import { CapacitorQrScannerService, ScanTexts } from '@/services/qrScanner/CapacitorQrScannerService';
import { setLanguage } from '@/i18n/locale';
import { NativeSecretStore } from '@/services/secretStore/NativeSecretStore';
import { DesktopSecretStore } from '@/services/secretStore/DesktopSecretStore';
import { SecretAccessDeniedError, SecretLostError } from '@/services/secretStore/SecretStore';
import type { CodeyzerDesktopBridge } from '@/services/desktop/desktopBridge';

/**
 * iPhone ve Android: yerel eklentilerin reddi (inceleme bulguları A7 ve E11). Capacitor reddi iletisi ve yerel katmanın
 * verdiyse koduyla getirir (CapacitorException). İleti çoğu zaman yerel kodun Türkçe iletisidir, ama yer yer sistemin
 * iletisidir (iOS localizedDescription, Android Exception.message): sarmalayıcı kullanıcıya ne gösterileceğine karar verir.
 */
const rejection = (message: string, code?: string) => Object.assign(new Error(message), code ? { code } : {});

async function failureOf(work: Promise<unknown>): Promise<unknown> {
  return work.then(
    () => {
      throw new Error('reddedilmedi');
    },
    (error: unknown) => error
  );
}

const keychain = (failure: unknown) => ({
  unlockMethod: async () => ({ method: 'face' as const }),
  get: async (): Promise<{ value?: string | null }> => {
    throw failure;
  },
  set: async () => undefined,
  remove: async () => undefined,
});

describe('anahtar deposu', () => {
  it('doğrulama reddedilince kimlik doğrulanamadı hatası', async () => {
    const store = new NativeSecretStore(keychain(rejection('Kimlik doğrulanamadı.', 'reddedildi')));
    await expect(store.load('codeyzer.anahtarlar', 'Kasayı aç')).rejects.toBeInstanceOf(SecretAccessDeniedError);
  });

  it('ekran kilidi kaldırılınca (Android, Keystore anahtarı geçersiz) anahtar kayıp sayılır; ileti ne olduğunu ve ne yapılacağını söyler', async () => {
    const native = 'Bu cihazın kilit ekranı değiştiği için anahtarları kullanılamıyor.';
    const message = 'Ekran kilidi kaldırıldığı için kasanın anahtarları silindi: kasa bu cihazda artık açılamaz. Bu cihazdaki kasayı sil; sonra kasası açık başka bir cihazın varsa ondan yeniden bağlan, yoksa şifreli yedekten geri yükle.';
    const error = await failureOf(new NativeSecretStore(keychain(rejection(native, 'gecersiz'))).load('codeyzer.anahtarlar', 'Kasayı aç'));
    // Kilit ekranı kasayı doğrulamasız silmeyi önerir (VaultApp › keysLost)
    expect(error).toBeInstanceOf(SecretLostError);
    expect(error).toBeInstanceOf(UserError);
    expect(error).toMatchObject({ message });
  });

  it('masaüstünde sistemdeki anahtar silinince (ana sürecin anahtar-kayip kodu) anahtar kayıp sayılır', async () => {
    const message = "Windows Hello'nun bu kasa için sakladığı anahtar silinmiş: kasa bu bilgisayarda artık açılamaz.";
    const reddet = (failure: unknown) => async () => {
      throw failure;
    };
    const kopru = (failure: unknown) => ({ secrets: { load: reddet(failure) } }) as unknown as CodeyzerDesktopBridge;
    try {
      // Ana sürecin hatası köprüden düz nesne olarak gelir (bridgeErrors.ts)
      window.codeyzerDesktop = kopru({ ok: false, message, code: 'anahtar-kayip', user: true });
      const kayip = await failureOf(new DesktopSecretStore().load('codeyzer.anahtarlar', 'Kasayı aç'));
      expect(kayip).toBeInstanceOf(SecretLostError);
      expect(kayip).toMatchObject({ message });

      // Reddedilen doğrulama ve sistemin başka hatası kayıp sayılmaz
      window.codeyzerDesktop = kopru({ ok: false, message: 'Kimlik doğrulanamadı.', user: true });
      const ret = await failureOf(new DesktopSecretStore().load('codeyzer.anahtarlar', 'Kasayı aç'));
      expect(ret).toBeInstanceOf(UserError);
      expect(ret).not.toBeInstanceOf(SecretLostError);
    } finally {
      delete window.codeyzerDesktop;
    }
  });

  it('sistemin hatası teknik kalır', async () => {
    const technical = rejection('The operation couldn’t be completed. (OSStatus error -25300.)');
    const error = await failureOf(new NativeSecretStore(keychain(technical)).load('codeyzer.anahtarlar', 'Kasayı aç'));
    expect(error).toBe(technical);
    expect(error).not.toBeInstanceOf(UserError);
  });
});

function scanner(plugin: { scan?: (texts: ScanTexts) => Promise<{ value?: string | null }>; readImage?: () => Promise<{ values: string[] }> }) {
  return new CapacitorQrScannerService({
    isSupported: async () => ({ supported: true }),
    scan: plugin.scan ?? (async () => ({ value: null })),
    cancel: async () => undefined,
    readImage: plugin.readImage ?? (async () => ({ values: [] })),
  });
}

const signal = () => new AbortController().signal;

describe('QR tarayıcı', () => {
  it('kamera izni yoksa yerel katmanın yol tarif eden iletisi gösterilir', async () => {
    const message = "Kamera izni yok. Ayarlar › Codeyzer Pass'ten kameraya izin ver ya da kodu yapıştır.";
    const error = await failureOf(scanner({ scan: async () => Promise.reject(rejection(message, 'kamera-izni')) }).scan({ signal: signal() }));
    expect(error).toBeInstanceOf(UserError);
    expect(error).toMatchObject({ message });
  });

  it('kamera açılamazsa sebebi günlüğe kalır', async () => {
    const cause = rejection('Kamera açılamadı.');
    const error = await failureOf(scanner({ scan: async () => Promise.reject(cause) }).scan({ signal: signal() }));
    expect(error).toBeInstanceOf(UserError);
    expect(error).toMatchObject({ message: 'Kamera açılamadı.', cause });
  });

  it('tarama ekranının metinleri uygulamanın o anki dilinde, ipucu ekranınki (AGENTS.md 16)', async () => {
    const sent: ScanTexts[] = [];
    const service = scanner({ scan: async (texts) => (sent.push(texts), { value: null }) });
    setLanguage('en', 'tr-TR');
    try {
      await service.scan({ signal: signal(), hint: 'Fit the code in the frame.' });
    } finally {
      setLanguage('tr');
    }
    await service.scan({ signal: signal() });
    expect(sent).toEqual([
      { title: 'Scan the QR code', hint: 'Fit the code in the frame.', tip: "If it's blurry, move back a little or tap to focus.", cancel: 'Cancel' },
      { title: 'QR kodunu okut', hint: '', tip: 'Bulanıksa biraz uzaklaştır ya da dokunarak odakla.', cancel: 'Vazgeç' },
    ]);
  });

  it('okunan kod ve vazgeçme olduğu gibi döner', async () => {
    expect(await scanner({ scan: async () => ({ value: '7300123' }) }).scan({ signal: signal() })).toBe('7300123');
    expect(await scanner({ scan: async () => ({ value: null }) }).scan({ signal: signal() })).toBeNull();
  });

  it('görüntü okunamazsa', async () => {
    const cause = rejection('Görüntüdeki QR okunamadı.');
    const error = await failureOf(scanner({ readImage: async () => Promise.reject(cause) }).readImage(new Blob(['png'])));
    expect(error).toBeInstanceOf(UserError);
    expect(error).toMatchObject({ message: 'Görüntüdeki QR okunamadı.', cause });
    expect(await scanner({ readImage: async () => ({ values: ['otpauth://totp/x?secret=JBSWY3DP'] }) }).readImage(new Blob(['png']))).toEqual([
      'otpauth://totp/x?secret=JBSWY3DP',
    ]);
  });
});

describe('dosyalar', () => {
  const files = (plugin: { save?: () => Promise<{ saved: boolean }>; open?: () => Promise<{ name?: string; text?: string }> }) =>
    new CapacitorFileService({ save: plugin.save ?? (async () => ({ saved: true })), open: plugin.open ?? (async () => ({})) });
  const backup = { name: 'codeyzer-pass-yedek-2026-11-02.json', text: '{}', mimeType: 'application/json' };
  const filter = { extensions: ['json'], mimeTypes: ['application/json'] };

  it('kaydedilemezse', async () => {
    const cause = rejection('Dosya yazılamadı.');
    const error = await failureOf(files({ save: async () => Promise.reject(cause) }).save(backup));
    expect(error).toBeInstanceOf(UserError);
    expect(error).toMatchObject({ message: 'Dosya kaydedilemedi.', cause });
  });

  it('açılamazsa; çok büyük dosya ayrıca söylenir', async () => {
    const cause = rejection('Dosya okunamadı.');
    const error = await failureOf(files({ open: async () => Promise.reject(cause) }).open(filter));
    expect(error).toBeInstanceOf(UserError);
    expect(error).toMatchObject({ message: 'Dosya açılamadı.', cause });
    const large = await failureOf(files({ open: async () => Promise.reject(rejection('Dosya çok büyük.', 'buyuk')) }).open(filter));
    expect(large).toBeInstanceOf(UserError);
    expect(large).toMatchObject({ message: 'Dosya çok büyük.' });
  });

  it('vazgeçilen pencere hata değildir', async () => {
    expect(await files({ save: async () => ({ saved: false }) }).save(backup)).toBe(false);
    expect(await files({ open: async () => ({}) }).open(filter)).toBeNull();
  });

  it('masaüstüyle ortak kural: uygulamanın kendi iletisi olduğu gibi, sistemin hatası genel iletiyle (fileError)', () => {
    // Masaüstünün ana süreci sınırı aşan dosyayı UserError ve 'buyuk' koduyla verir (köprüden kodu ve sınıfıyla gelir)
    const own = Object.assign(new UserError('Dosya çok büyük.'), { code: 'buyuk' });
    expect(fileError(own, 'open')).toBe(own);
    const denied = Object.assign(new Error("EACCES: permission denied, open '/Volumes/USB/yedek.json'"), { code: 'EACCES' });
    expect(fileError(denied, 'save')).toMatchObject({ message: 'Dosya kaydedilemedi.', cause: denied });
    expect(fileError(denied, 'open')).toMatchObject({ message: 'Dosya açılamadı.', cause: denied });
    expect(fileError(denied, 'open')).toBeInstanceOf(UserError);
  });
});

describe('Google Drive', () => {
  const drive = (plugin: { connect?: () => Promise<{ token: string }>; token?: () => Promise<{ token: string }> }) =>
    new NativeDriveTransport({
      connect: plugin.connect ?? (async () => ({ token: 'b1' })),
      token: plugin.token ?? (async () => ({ token: 'b1' })),
      disconnect: async () => undefined,
    });

  it('izin verilmezse yerel katmanın iletisi; bağlanılamazsa sebebi günlüğe kalır', async () => {
    const denied = await failureOf(drive({ connect: async () => Promise.reject(rejection('Google Drive izni verilmedi.', 'iptal')) }).connect());
    expect(denied).toBeInstanceOf(UserError);
    expect(denied).toMatchObject({ message: 'Google Drive izni verilmedi.' });
    // Android: Play hizmetlerinin İngilizce iletisi
    const cause = rejection('7: A network error (such as timeout, interrupted connection or unreachable host) has occurred.', 'drive-hesap');
    const failed = await failureOf(drive({ connect: async () => Promise.reject(cause) }).connect());
    expect(failed).toBeInstanceOf(UserError);
    expect(failed).toMatchObject({ message: "Google Drive'a bağlanılamadı. İnternet bağlantını kontrol edip yeniden dene.", cause });
  });

  it('bağlantı kopunca hesap sorunu bildirilir', async () => {
    const error = await failureOf(drive({ token: async () => Promise.reject(rejection('Google Drive bağlı değil.', 'drive-hesap')) }).token());
    expect(error).toBeInstanceOf(UserError);
    expect(cloudIssueOf(error)).toBe('account');
  });

  it('geçici ağ hatası bağlantı koptu sayılmaz (inceleme bulgusu E11)', async () => {
    // iPhone: belirteç yenilenirken ağ yok; yerel katman kodsuz reddeder
    const offline = rejection('The Internet connection appears to be offline.');
    const error = await failureOf(drive({ token: async () => Promise.reject(offline) }).token());
    expect(cloudIssueOf(error)).toBeUndefined();
    expect(error).not.toBeInstanceOf(UserError);
  });

  it('Drive olmayan cihazda', async () => {
    const none = new NoDriveTransport();
    expect(cloudIssueOf(await failureOf(none.token()))).toBe('account');
    const error = await failureOf(none.connect());
    expect(error).toBeInstanceOf(UserError);
    expect(error).toMatchObject({ message: 'Bu cihazda Google Drive ile eşitleme yok.' });
  });
});
