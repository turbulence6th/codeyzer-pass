// @vitest-environment node
/**
 * Masaüstünün geri bildirim göndermesi (MASAUSTU_UYGULAMASI.md 7.12): sayfa yalnız taslağı verir; adres sabit, sürümü,
 * dili ve işletim sisteminin sürümünü ana süreç ekler. Sayfanın eklediği alanlar düşer.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sahte = vi.hoisted(() => ({
  istekler: [] as Array<{ url: string; init: { method: string; body: string; redirect: string } }>,
  durum: 202,
}));

vi.mock('../../../desktop/node_modules/electron/index.js', () => ({
  app: { getVersion: () => '4.0.5' },
  net: {
    fetch: async (url: string, init: { method: string; body: string; redirect: string }) => {
      sahte.istekler.push({ url, init });
      return { status: sahte.durum, text: async () => '{"id":"deneme"}' };
    },
  },
}));

import { UserError } from '../../core/errors';
import { FEEDBACK_URL } from '../../app/feedback';
import { setLocale } from '../../i18n/locale';
import { sendFeedback } from '../../../desktop/src/feedback';

const PLATFORM = { darwin: 'mac', win32: 'windows', linux: 'linux' }[process.platform as string];

describe('ana süreçten geri bildirim', () => {
  beforeEach(() => {
    sahte.istekler.length = 0;
    sahte.durum = 202;
    setLocale('en');
    Object.defineProperty(process, 'getSystemVersion', { value: () => '15.1.0', configurable: true });
  });

  afterEach(() => {
    setLocale('tr');
    delete (process as { getSystemVersion?: unknown }).getSystemVersion;
  });

  it('sabit adrese gönderir; sürümü, dili ve sistemin sürümünü ana süreç ekler, sayfanın eklediği alanlar düşer', async () => {
    await sendFeedback({ text: 'Merhaba', replyTo: 'kisi@ornek.com', url: 'https://kotu.example/', product: 'screen', app: { version: '9.9.9' } });
    expect(sahte.istekler).toHaveLength(1);
    const [istek] = sahte.istekler;
    expect(istek.url).toBe(FEEDBACK_URL);
    expect(istek.init).toMatchObject({ method: 'POST', redirect: 'error' });
    expect(JSON.parse(istek.init.body)).toEqual({
      v: 1,
      product: 'pass',
      kind: 'message',
      text: 'Merhaba',
      replyTo: 'kisi@ornek.com',
      app: { platform: PLATFORM, version: '4.0.5', locale: 'en' },
      host: { model: '', os: '15.1.0' },
    });
  });

  it('eksik taslak sunucuya gitmeden kullanıcının iletisiyle reddedilir', async () => {
    await expect(sendFeedback({ text: '   ' })).rejects.toBeInstanceOf(UserError);
    await expect(sendFeedback('metin')).rejects.toThrow();
    expect(sahte.istekler).toHaveLength(0);
  });

  it('sunucunun reddi kullanıcının iletisi olur', async () => {
    sahte.durum = 429;
    await expect(sendFeedback({ text: 'x' })).rejects.toMatchObject({ key: 'Kısa sürede çok fazla geri bildirim gönderildi. Biraz sonra yeniden dene.' });
  });
});
