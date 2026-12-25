// @vitest-environment node
/**
 * Geri bildirim (MASAUSTU_UYGULAMASI.md 7.12): kullanıcının isteyerek gönderdiği metin, isteğe bağlı cevap adresi ve kendi
 * eklediği ekran görüntüsü Codeyzer'ın geri bildirim sunucusuna gider (Screen'le ortak). Kasadan hiçbir şey gitmez; adresi,
 * sürümü ve sistem bilgisini sayfa değil ana süreç verir.
 */
import { describe, expect, it, vi } from 'vitest';
import { UserError } from '../../core/errors';
import {
  checkFeedbackDraft,
  FEEDBACK_SCREENSHOT_MAX,
  FEEDBACK_TEXT_MAX,
  FEEDBACK_URL,
  feedbackDraftProblem,
  feedbackPayload,
  type FeedbackEnvironment,
  type FeedbackFetch,
  screenshotPlan,
  sendFeedbackRequest,
} from '../../app/feedback';

const ENV: FeedbackEnvironment = { platform: 'mac', version: '4.0.5', locale: 'tr', os: '15.1.0' };

/** Küçük ama gerçek başlıklı görüntüler: sunucu yalnız ilk baytlara bakar. */
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]).toString('base64');
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]).toString('base64');

function fakeFetch(status: number, body = '') {
  const calls: Array<{ url: string; init: Parameters<FeedbackFetch>[1] }> = [];
  const fetch: FeedbackFetch = async (url, init) => {
    calls.push({ url, init });
    return { status, text: async () => body };
  };
  return { fetch, calls };
}

describe('geri bildirimin gövdesi', () => {
  it('Pass ürünü, ileti türü, sürüm ve sistem bilgisiyle; cevap adresi ve görüntü yalnız verilince', () => {
    expect(feedbackPayload({ text: 'Senkron takılıyor' }, ENV)).toEqual({
      v: 1,
      product: 'pass',
      kind: 'message',
      text: 'Senkron takılıyor',
      app: { platform: 'mac', version: '4.0.5', locale: 'tr' },
      host: { model: '', os: '15.1.0' },
    });
    expect(feedbackPayload({ text: 'x', replyTo: 'kisi@ornek.com', screenshot: { type: 'image/jpeg', data: JPEG } }, ENV)).toMatchObject({
      replyTo: 'kisi@ornek.com',
      screenshot: { type: 'image/jpeg', data: JPEG },
    });
  });

  it('metnin ve adresin başındaki ve sonundaki boşluk atılır; görünmeyen denetim karakterleri silinir, satır sonu ve sekme kalır', () => {
    const payload = feedbackPayload({ text: '  Satır 1\r\nSatır\t2\u0007\u0000\u009b  ', replyTo: '  kisi@ornek.com ' }, ENV);
    expect(payload.text).toBe('Satır 1\r\nSatır\t2');
    expect(payload.replyTo).toBe('kisi@ornek.com');
  });

  it('boş cevap adresi gönderilmez; sistem sürümü tek satır ve en çok 32 karakter (sunucunun host.os sınırı)', () => {
    const payload = feedbackPayload({ text: 'x', replyTo: '   ' }, { ...ENV, os: `6.17.0-6-generic\n${'x'.repeat(100)}` });
    expect(payload).not.toHaveProperty('replyTo');
    expect(payload.host.os).toBe(`6.17.0-6-generic${'x'.repeat(16)}`);
  });
});

describe('formun eksikleri (arayüz gönder düğmesini buna göre açar)', () => {
  it('metin zorunlu, en çok 4000 karakter (emoji tek karakter sayılır, sunucu gibi)', () => {
    expect(feedbackDraftProblem({ text: '   \n ' })).toBe('Ne olduğunu ya da önerini yaz.');
    expect(feedbackDraftProblem({ text: '😀'.repeat(FEEDBACK_TEXT_MAX) })).toBeNull();
    expect(feedbackDraftProblem({ text: 'a'.repeat(FEEDBACK_TEXT_MAX + 1) })).toBe('Metin en çok {count} karakter olabilir.');
  });

  it('cevap adresi boş olabilir; yazıldıysa sunucunun kabul ettiği biçimde olmalı', () => {
    expect(feedbackDraftProblem({ text: 'x', replyTo: '' })).toBeNull();
    expect(feedbackDraftProblem({ text: 'x', replyTo: 'kisi@ornek.com' })).toBeNull();
    for (const bad of ['merhaba', 'a@b', 'a b@c.com', 'a@b.co\r\nBcc: x@y.z', '"kisi"@ornek.com', `${'a'.repeat(250)}@ornek.com`]) {
      expect(feedbackDraftProblem({ text: 'x', replyTo: bad }), bad).toBe('E-posta adresi geçerli görünmüyor.');
    }
  });
});

describe('ana sürecin denetimi (sayfanın verdiği taslak)', () => {
  it('yalnız metni, cevap adresini ve görüntüyü alır: sayfa adres, ürün ya da sürüm veremez', () => {
    const draft = checkFeedbackDraft({ text: 'x', url: 'https://kotu.example/', product: 'screen', app: { version: '9' }, screenshot: { type: 'image/png', data: PNG } });
    expect(draft).toEqual({ text: 'x', screenshot: { type: 'image/png', data: PNG } });
  });

  it('eksik form kullanıcının iletisiyle reddedilir', () => {
    expect(() => checkFeedbackDraft({ text: ' ' })).toThrow(UserError);
    expect(() => checkFeedbackDraft({ text: 'x', replyTo: 'merhaba' })).toThrow('E-posta adresi geçerli görünmüyor.');
  });

  it('bozuk görüntü reddedilir: tanınmayan tür, bozuk base64, türle uyuşmayan baytlar, sınırı aşan boyut', () => {
    const tooBig = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(FEEDBACK_SCREENSHOT_MAX)]).toString('base64');
    for (const screenshot of [
      { type: 'image/gif', data: JPEG },
      { type: 'image/jpeg', data: 'bu base64 değil!' },
      { type: 'image/jpeg', data: PNG },
      { type: 'image/png', data: JPEG },
      { type: 'image/jpeg', data: tooBig },
      { type: 'image/jpeg', data: `data:image/jpeg;base64,${JPEG}` },
    ]) {
      expect(() => checkFeedbackDraft({ text: 'x', screenshot }), screenshot.type + screenshot.data.slice(0, 12)).toThrow();
    }
    // Sınırın tam altı geçer
    const fits = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(FEEDBACK_SCREENSHOT_MAX - 3)]).toString('base64');
    expect(checkFeedbackDraft({ text: 'x', screenshot: { type: 'image/jpeg', data: fits } }).screenshot?.data).toBe(fits);
  });

  it('taslak nesne değilse ya da alanların türü yanlışsa reddedilir', () => {
    for (const input of [null, 'metin', 42, { text: 5 }, { text: 'x', replyTo: 5 }, { text: 'x', screenshot: 'resim' }]) {
      expect(() => checkFeedbackDraft(input), JSON.stringify(input)).toThrow();
    }
  });
});

describe('gönderme', () => {
  it('sabit adrese JSON gönderir; yönlendirme izlenmez, süre sınırı vardır', async () => {
    const { fetch, calls } = fakeFetch(202, '{"id":"abc"}');
    await sendFeedbackRequest(fetch, { text: 'Merhaba' }, ENV);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(FEEDBACK_URL);
    expect(calls[0].init).toMatchObject({ method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'error' });
    expect(calls[0].init.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(calls[0].init.body)).toEqual(feedbackPayload({ text: 'Merhaba' }, ENV));
  });

  it('sunucunun her cevabı kullanıcıya ne yapacağını söyler', async () => {
    const cases: Array<[number, string]> = [
      [429, 'Kısa sürede çok fazla geri bildirim gönderildi. Biraz sonra yeniden dene.'],
      [413, 'Ekran görüntüsü çok büyük. Daha küçük bir görüntü ekle ya da görüntüyü kaldır.'],
      [400, "Geri bildirim gönderilemedi. Sorun sürerse support@codeyzer.com'a yazabilirsin."],
      [500, "Geri bildirim şu an gönderilemedi. Biraz sonra yeniden dene; olmazsa support@codeyzer.com'a yazabilirsin."],
      [507, "Geri bildirim şu an gönderilemedi. Biraz sonra yeniden dene; olmazsa support@codeyzer.com'a yazabilirsin."],
      [302, "Geri bildirim şu an gönderilemedi. Biraz sonra yeniden dene; olmazsa support@codeyzer.com'a yazabilirsin."],
    ];
    for (const [status, message] of cases) {
      const error = await sendFeedbackRequest(fakeFetch(status, '{"error":"text"}').fetch, { text: 'x' }, ENV).catch((caught: unknown) => caught);
      expect(error, String(status)).toBeInstanceOf(UserError);
      expect((error as UserError).key, String(status)).toBe(message);
    }
  });

  it('400 cevabının bozuk alanı günlüğe gider (sözleşme kaydıysa hangi alan olduğu görünsün)', async () => {
    const error = (await sendFeedbackRequest(fakeFetch(400, '{"error":"replyTo"}').fetch, { text: 'x' }, ENV).catch((caught: unknown) => caught)) as UserError;
    expect(String(error.cause)).toContain('replyTo');
  });

  it('ağ hatasında ve süre dolunca bağlantının denetlenmesini söyler', async () => {
    const failing: FeedbackFetch = vi.fn(async () => {
      throw new TypeError('net::ERR_INTERNET_DISCONNECTED');
    });
    const error = (await sendFeedbackRequest(failing, { text: 'x' }, ENV).catch((caught: unknown) => caught)) as UserError;
    expect(error).toBeInstanceOf(UserError);
    expect(error.key).toBe('Geri bildirim gönderilemedi. İnternet bağlantını kontrol edip yeniden dene.');
  });
});

describe('ekran görüntüsünün küçültülmesi', () => {
  it('uzun kenar en çok 1920 piksel, büyütülmez; sığmazsa önce kalite, sonra boyut düşer, 640 pikselin altına inilmez', () => {
    const plan = screenshotPlan(3840, 2160);
    expect(plan[0]).toEqual({ width: 1920, height: 1080, quality: 0.85 });
    expect(plan[1]).toEqual({ width: 1920, height: 1080, quality: 0.7 });
    expect(plan[2]).toEqual({ width: 1440, height: 810, quality: 0.7 });
    expect(plan.every((step) => Math.max(step.width, step.height) >= 640)).toBe(true);
    expect(plan.at(-1)!.width).toBeLessThan(1000);
    expect(screenshotPlan(800, 600)[0]).toEqual({ width: 800, height: 600, quality: 0.85 });
    expect(screenshotPlan(1080, 2400)[0]).toEqual({ width: 864, height: 1920, quality: 0.85 });
  });
});
