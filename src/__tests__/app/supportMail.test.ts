// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { SUPPORT_EMAIL, supportMailUrl } from '../../app/supportMail';
import { setLocale } from '../../i18n/locale';
import type { FeedbackService } from '../../services/feedback/FeedbackService';
import { MobileFeedbackService } from '../../services/feedback/feedbackServiceFactory';

/** mailto bağlantısını alıcı, konu ve gövde olarak açar (RFC 6068). */
function parse(url: string) {
  const match = /^mailto:([^?]+)\?subject=([^&]*)&body=([^&]*)$/.exec(url);
  if (!match) throw new Error(`mailto biçiminde değil: ${url}`);
  return { to: decodeURIComponent(match[1]), subject: decodeURIComponent(match[2]), body: decodeURIComponent(match[3]) };
}

// Telefonların destek e-postası (kullanıcının kararı, 9 Aralık 2026; MASAUSTU_UYGULAMASI.md 7.12 › Telefonlar): uygulama bir şey
// göndermez, e-posta uygulamasını açar; postayı kullanıcı gönderir. Bu yüzden mağazaların "veri toplanmaz" beyanları değişmez.
describe('destek e-postası (telefonlar)', () => {
  afterEach(() => setLocale('tr'));

  it('alıcı destek adresi; konu uygulamanın dilinde; gövde boş satırlarla başlar, sonda yalnız sürüm ve sistem', () => {
    setLocale('tr');
    const tr = parse(supportMailUrl({ version: '4.0.5', system: 'Android' }));
    expect(tr.to).toBe('support@codeyzer.com');
    expect(SUPPORT_EMAIL).toBe('support@codeyzer.com');
    expect(tr.subject).toBe('Codeyzer Pass geri bildirimi');
    expect(tr.body).toBe('\r\n\r\n\r\n--\r\nCodeyzer Pass 4.0.5 · Android');
    setLocale('en');
    expect(parse(supportMailUrl({ version: '4.0.5', system: 'iOS' })).subject).toBe('Codeyzer Pass feedback');
  });

  it('satır sonu %0D%0A, boşluk %20 (RFC 6068: + boşluk değildir); adreste kodlanmamış karakter yok', () => {
    const url = supportMailUrl({ version: '4.0.5', system: 'Android' });
    expect(url).toContain('%0D%0A');
    expect(url).not.toMatch(/[\s+]/);
    expect(url.startsWith('mailto:support@codeyzer.com?subject=Codeyzer%20Pass%20')).toBe(true);
  });

  it('sürüm ya da sistem bilinmiyorsa satır yine düzgün', () => {
    expect(parse(supportMailUrl({ version: '', system: 'Android' })).body.endsWith('\r\nCodeyzer Pass · Android')).toBe(true);
    expect(parse(supportMailUrl({ version: '4.0.5', system: '' })).body.endsWith('\r\nCodeyzer Pass 4.0.5')).toBe(true);
    expect(parse(supportMailUrl({ version: '', system: '' })).body.endsWith('\r\nCodeyzer Pass')).toBe(true);
  });

  it('telefonun servisi: form yok, e-posta var; sürüm uygulamadan, alınamazsa boş', async () => {
    const android: FeedbackService = new MobileFeedbackService('Android', async () => '4.0.5');
    expect(android.isSupported()).toBe(false);
    expect(android.supportsMail()).toBe(true);
    await expect(android.mailContext()).resolves.toEqual({ version: '4.0.5', system: 'Android' });
    await expect(android.send({ text: 'x' })).rejects.toThrow();
    const broken = new MobileFeedbackService('iOS', async () => {
      throw new Error('App.getInfo yok');
    });
    await expect(broken.mailContext()).resolves.toEqual({ version: '', system: 'iOS' });
  });
});
