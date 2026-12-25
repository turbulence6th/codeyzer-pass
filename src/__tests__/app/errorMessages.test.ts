// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { isVerificationCancelled, messageOf, UNEXPECTED_ERROR, VERIFICATION_CANCELLED } from '../../app/errorMessages';
import { asUserError, BackupFormatError, BackupPasswordError, DecryptionError, PairingError, PairingFaultError, SyncProtocolError, UserError } from '../../core/errors';
import { OtpFormatError } from '../../core/otp';
import { LinkError } from '../../services/desktopLink/DesktopLinkService';
import { SecretAccessDeniedError } from '../../services/secretStore/SecretStore';

/** Günlüğe yazılanları toplar (arayüzde console.error). */
function journal() {
  const entries: unknown[] = [];
  return { entries, log: (entry: unknown) => void entries.push(entry) };
}

describe('hatanın kullanıcıya gösterilen iletisi (inceleme bulgusu A7)', () => {
  it('uygulamanın kullanıcı için yazdığı hatanın iletisi olduğu gibi gösterilir, günlüğe yazılmaz', () => {
    const { entries, log } = journal();
    expect(messageOf(new UserError('Cihaza bir ad ver.'), undefined, log)).toBe('Cihaza bir ad ver.');
    expect(entries).toEqual([]);
  });

  it('teknik hatanın iletisi gösterilmez: genel ileti çıkar, hata günlüğe yazılır', () => {
    const { entries, log } = journal();
    // Tarayıcının kendi iletisi (başsız tarayıcıda panoya kopyalarken görüldü)
    const clipboard = new DOMException("Failed to execute 'writeText' on 'Clipboard': Document is not focused.", 'NotAllowedError');
    expect(messageOf(clipboard, undefined, log)).toBe(UNEXPECTED_ERROR);
    // Yerel katmanın iletisi (iOS localizedDescription, Android Exception.message)
    const native = new Error('The operation couldn’t be completed. (OSStatus error -25300.)');
    expect(messageOf(native, undefined, log)).toBe(UNEXPECTED_ERROR);
    expect(entries).toEqual([clipboard, native]);
  });

  it('çekirdeğin iç hataları da teknik ayrıntıdır', () => {
    const { log } = journal();
    expect(messageOf(new SyncProtocolError('Mesaj beklenen yapıda değil.'), undefined, log)).toBe(UNEXPECTED_ERROR);
    expect(messageOf(new DecryptionError('Kayıt çözülemedi.'), undefined, log)).toBe(UNEXPECTED_ERROR);
  });

  it('hata olmayan değerler ve iletisiz kullanıcı hatası genel iletiyi verir', () => {
    const { entries, log } = journal();
    for (const value of ['Kimlik doğrulanamadı.', { message: 'Kimlik doğrulanamadı.' }, undefined, null, 42]) {
      expect(messageOf(value, undefined, log)).toBe(UNEXPECTED_ERROR);
    }
    expect(messageOf(UserError.text(''), undefined, log)).toBe(UNEXPECTED_ERROR);
    expect(entries).toHaveLength(6);
  });

  it('işin kendi genel iletisi verilebilir', () => {
    const { log } = journal();
    expect(messageOf(new Error('Native host has exited.'), 'Kasa açılamadı.', log)).toBe('Kasa açılamadı.');
    expect(messageOf(new UserError('Kimlik doğrulanamadı.'), 'Kasa açılamadı.', log)).toBe('Kimlik doğrulanamadı.');
  });

  it('kullanıcı hatasının sebebi kaybolmaz: ileti gösterilir, sebep günlüğe yazılır', () => {
    const { entries, log } = journal();
    const cause = new DOMException('Document is not focused.', 'NotAllowedError');
    const error = new UserError('Panoya kopyalanamadı.', { cause });
    expect(error.cause).toBe(cause);
    expect(messageOf(error, undefined, log)).toBe('Panoya kopyalanamadı.');
    expect(entries).toEqual([cause]);
  });

  it.each([
    ['eşleştirme', new PairingError('Eşleştirme kodunun süresi doldu.')],
    ['yedek dosyası', new BackupFormatError('Bu dosya bir Codeyzer Pass yedeği değil.')],
    ['yedeğin parolası', new BackupPasswordError('Yedek bu parolayla açılmadı.')],
    ['doğrulama kodu', new OtpFormatError('Kurulum anahtarı çok kısa.')],
    ['kimlik doğrulaması', new SecretAccessDeniedError()],
    ['masaüstünün eklentiye cevabı', new LinkError("Bu tarayıcı Codeyzer Pass'e bağlanmamış.", 'eslesmemis')],
  ])('%s hatası kullanıcı içindir', (_kind, error) => {
    const { entries, log } = journal();
    expect(error).toBeInstanceOf(UserError);
    expect(messageOf(error, undefined, log)).toBe(error.message);
    expect(entries).toEqual([]);
  });

  it('eşleşmenin teknik sebebi tek iletiyle gösterilir, sebebi günlüğe yazılır (ARAYUZ_KURALLARI.md 5.1)', () => {
    const { entries, log } = journal();
    const fault = new PairingFaultError('Eşleştirme kanıtı geçersiz.');
    expect(fault.message).toBe('Eşleştirme kanıtı geçersiz.');
    expect(messageOf(fault, undefined, log)).toBe('Bağlanılamadı. Yeni bir kodla yeniden dene.');
    expect(entries).toEqual([fault.cause]);
    expect((fault.cause as Error).message).toBe('Eşleştirme kanıtı geçersiz.');
  });

  it('asUserError: kullanıcı hatası olduğu gibi kalır; teknik hata verilen iletiyle sarılır, sebebi korunur', () => {
    const own = new PairingError('Eşleştirme kodunun süresi doldu.');
    expect(asUserError(own, 'Bağlanılamadı. Yeni bir kodla yeniden dene.')).toBe(own);
    const technical = new TypeError('fetch failed');
    const wrapped = asUserError(technical, "Google Drive'a bağlanılamadı. İnternet bağlantını kontrol edip yeniden dene.");
    expect(wrapped).toBeInstanceOf(UserError);
    expect(wrapped).toMatchObject({ message: "Google Drive'a bağlanılamadı. İnternet bağlantını kontrol edip yeniden dene.", cause: technical });
  });

  it('alt sınıfın adı korunur', () => {
    expect(new PairingError('Geçersiz eşleştirme kodu.').name).toBe('PairingError');
    expect(new UserError('Kasa kilitli.').name).toBe('UserError');
    expect(new SecretAccessDeniedError().name).toBe('SecretAccessDeniedError');
  });
});

describe('doğrulamadan vazgeçmek', () => {
  it('ana sürecin vazgeçme kodu tanınır (arayüz bildirim çıkarmaz); ret ve diğer hatalar tanınmaz', () => {
    // Köprüden gelen hata: UserError ve kodu (src/services/desktop/bridgeErrors.ts)
    const vazgecti = Object.assign(new UserError('Doğrulama iptal edildi.'), { code: VERIFICATION_CANCELLED });
    expect(isVerificationCancelled(vazgecti)).toBe(true);
    expect(isVerificationCancelled(new UserError('Kimlik doğrulanamadı.'))).toBe(false);
    expect(isVerificationCancelled(Object.assign(new UserError('Kimlik doğrulanamadı.'), { code: 'anahtar-kayip' }))).toBe(false);
    expect(isVerificationCancelled(Object.assign(new Error('x'), { code: VERIFICATION_CANCELLED }))).toBe(false);
    expect(isVerificationCancelled(undefined)).toBe(false);
  });
});
