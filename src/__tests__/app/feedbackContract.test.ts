// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  checkFeedbackDraft,
  FEEDBACK_SCREENSHOT_MAX,
  FEEDBACK_TEXT_MAX,
  FEEDBACK_TIMEOUT_MS,
  FEEDBACK_URL,
  feedbackDraftProblem,
  feedbackPayload,
  SCREENSHOT_TYPES,
  sendFeedbackRequest,
  type FeedbackEnvironment,
  type FeedbackFetch,
} from '../../app/feedback';
import { feedbackPayloadProblem } from '../../app/feedbackContract';
import { UserError } from '../../core/errors';
import { testVerisi } from '../testVerisi';

/*
 * Geri bildirim isteğinin sözleşmesi (MASAUSTU_UYGULAMASI.md 7.12, TEST_STRATEJISI.md 9.5): test-verileri/geri-bildirim/istek.json,
 * Codeyzer Screen deposundaki shared/fixtures/feedback-request.json'ın birebir kopyası; sunucu (FeedbackServer) aynı
 * örnekleri kendi testlerinde sınar. Pass'in istemcisi bütün örnekleri sınar: sunucunun kuralı değişip kopya yenilenince
 * burası kırmızı olur.
 */

interface Case {
  name: string;
  /** Yalnız Pass'in gönderdiği alanları (ürün, ekran görüntüsü) sınayan örnek. */
  client?: 'pass';
  error?: string;
  payload: Record<string, unknown>;
}

interface Contract {
  endpoint: string;
  maxBodyBytes: number;
  maxBodyBytesWithScreenshot: number;
  maxTextRunes: number;
  maxScreenshotBytes: number;
  screenshotTypes: string[];
  products: string[];
  valid: Case[];
  invalid: Case[];
}

const contract = testVerisi<Contract>('geri-bildirim/istek.json');
const passCases = (cases: Case[]) => cases.filter((item) => item.client === 'pass');
const ENV: FeedbackEnvironment = { platform: 'mac', version: '4.0.5', locale: 'tr', os: '27.2.1' };

/** Örneğin isteğinden, sayfanın vereceği taslak ve ana sürecin ekleyeceği bilgi. */
function sides(payload: Record<string, unknown>) {
  const { text, replyTo, screenshot, product, app, host } = payload as {
    text: string;
    replyTo?: string;
    screenshot?: unknown;
    product?: string;
    app: { platform: FeedbackEnvironment['platform']; version: string; locale: string };
    host: { os: string };
  };
  const draft = { text, ...(replyTo !== undefined && { replyTo }), ...(screenshot !== undefined && { screenshot }), product };
  const env: FeedbackEnvironment = { platform: app.platform, version: app.version, locale: app.locale, os: host.os };
  return { draft, env };
}

describe('geri bildirim sözleşmesi (Screen ile ortak)', () => {
  it('adres ve sınırlar sunucununkiyle aynı; ürün listesinde Pass var', () => {
    expect(FEEDBACK_URL).toBe(contract.endpoint);
    expect(FEEDBACK_TEXT_MAX).toBe(contract.maxTextRunes);
    expect(FEEDBACK_SCREENSHOT_MAX).toBe(contract.maxScreenshotBytes);
    expect([...SCREENSHOT_TYPES]).toEqual(contract.screenshotTypes);
    expect(contract.products).toContain('pass');
  });

  it('sunucunun kuralları: her geçerli örnek geçer, her geçersiz örnek sunucunun verdiği alan adıyla reddedilir', () => {
    expect(contract.valid.length + contract.invalid.length).toBeGreaterThanOrEqual(28);
    for (const item of contract.valid) expect(feedbackPayloadProblem(item.payload), item.name).toBeNull();
    for (const item of contract.invalid) expect(feedbackPayloadProblem(item.payload), item.name).toBe(item.error);
  });

  it("Pass'in geçerli örnekleri: sayfanın taslağından ve ana sürecin bilgisinden aynı istek çıkar", () => {
    const cases = passCases(contract.valid);
    expect(cases.map((item) => item.name)).toHaveLength(3);
    for (const item of cases) {
      const { draft, env } = sides(item.payload);
      expect(feedbackPayload(checkFeedbackDraft(draft), env), item.name).toEqual(item.payload);
    }
  });

  it("Pass'in geçersiz örnekleri: bozuk görüntü ana süreçte reddedilir, ürünü sayfa seçemez", () => {
    const cases = passCases(contract.invalid);
    expect(cases.map((item) => item.error).sort()).toEqual(['product', ...Array(5).fill('screenshot')]);
    for (const item of cases) {
      const { draft, env } = sides(item.payload);
      if (item.error === 'product') {
        const payload = feedbackPayload(checkFeedbackDraft(draft), env);
        expect(payload.product, item.name).toBe('pass');
        expect(feedbackPayloadProblem(payload), item.name).toBeNull();
      } else {
        expect(() => checkFeedbackDraft(draft), item.name).toThrow();
      }
    }
  });

  it('ana sürecin bilgisi sunucunun alanına sığar: işletim sisteminin sürümü tek satır, en çok 32 karakter', () => {
    const os = `6.17.0-1015-azure-fips-çok-uzun-bir-çekirdek\n${'x'.repeat(40)}`;
    const payload = feedbackPayload({ text: 'x' }, { platform: 'linux', version: '4.0.5', locale: 'tr', os });
    expect([...payload.host.os]).toHaveLength(32);
    expect(feedbackPayloadProblem(payload)).toBeNull();
  });

  it('cevap adresinin uzunluğu baytla sayılır (sunucu UTF-8 baytına bakar, en çok 254)', () => {
    const fits = `${'ö'.repeat(122)}@ornek.com`; // 132 karakter, 254 bayt
    const tooLong = `${'ö'.repeat(123)}@ornek.com`; // 133 karakter, 256 bayt
    expect(feedbackDraftProblem({ text: 'x', replyTo: fits })).toBeNull();
    expect(feedbackPayloadProblem(feedbackPayload({ text: 'x', replyTo: fits }, ENV))).toBeNull();
    expect(feedbackDraftProblem({ text: 'x', replyTo: tooLong })).toBe('E-posta adresi geçerli görünmüyor.');
    expect(feedbackPayloadProblem(feedbackPayload({ text: 'x', replyTo: tooLong }, ENV))).toBe('replyTo');
  });

  it('en uzun istek de sunucunun gövde sınırına sığar (görüntülü ve görüntüsüz)', () => {
    // JSON'da en uzun yazılan karakter: tek başına vekil (\udXXX, 6 bayt); sunucu onu tek karakter (U+FFFD) sayar
    const text = '\ud800'.repeat(FEEDBACK_TEXT_MAX);
    const replyTo = `${'ö'.repeat(122)}@ornek.com`;
    const env: FeedbackEnvironment = { platform: 'windows', version: '4.0.5-beta.10', locale: 'tr', os: '\ud800'.repeat(40) };
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(FEEDBACK_SCREENSHOT_MAX - 3)]).toString('base64');
    const bytes = (body: unknown) => Buffer.byteLength(JSON.stringify(body));
    const plain = feedbackPayload({ text, replyTo }, env);
    const withImage = feedbackPayload({ text, replyTo, screenshot: { type: 'image/jpeg', data: jpeg } }, env);
    expect(feedbackPayloadProblem(plain)).toBeNull();
    expect(feedbackPayloadProblem(withImage)).toBeNull();
    expect(bytes(plain)).toBeLessThanOrEqual(contract.maxBodyBytes);
    expect(bytes(withImage)).toBeLessThanOrEqual(contract.maxBodyBytesWithScreenshot);
  });

  it('gizlilik politikası (site, iki dil) ve README sunucunun adını yazar: adres değişirse burası kırmızı olur', () => {
    const host = `\`${new URL(FEEDBACK_URL).host}\``;
    for (const file of ['site/pass.codeyzer.com/src/content/tr.ts', 'site/pass.codeyzer.com/src/content/en.ts', 'README.md']) {
      const text = readFileSync(new URL(`../../../${file}`, import.meta.url), 'utf8');
      // Sitede bağlanılan adresler listesinde ve geri bildirim bölümünde; README'de iki dilin adres listesinde
      expect(text.split(host).length - 1, file).toBeGreaterThanOrEqual(2);
    }
  });

  it('görüntülü isteği bekler: sunucu gövdeyi 60 sn okur, cevabı 75 sn içinde yazar (istemci en az 90 sn)', () => {
    expect(FEEDBACK_TIMEOUT_MS).toBeGreaterThanOrEqual(90_000);
  });

  it('sunucunun reddedeceği istek gönderilmez: kullanıcıya iletisi, günlüğe bozuk alanın adı', async () => {
    const calls: unknown[] = [];
    const fetch: FeedbackFetch = async (...args) => {
      calls.push(args);
      return { status: 202, text: async () => '{"id":"x"}' };
    };
    const error = (await sendFeedbackRequest(fetch, { text: 'x' }, { ...ENV, version: '4.0.5 ; rm' }).catch((caught: unknown) => caught)) as UserError;
    expect(error).toBeInstanceOf(UserError);
    expect(error.message).toBe("Geri bildirim gönderilemedi. Sorun sürerse support@codeyzer.com'a yazabilirsin.");
    expect(String(error.cause)).toContain('app');
    expect(calls).toHaveLength(0);
    await sendFeedbackRequest(fetch, { text: 'x' }, ENV);
    expect(calls).toHaveLength(1);
  });
});
