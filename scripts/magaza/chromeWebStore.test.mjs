// @vitest-environment node
/**
 * Chrome Web Store aracı (chromeWebStore.mjs): belge, sürüm karşılaştırması, prova ve yükleme. Sahte Web Store gerçeğindeki
 * gibi yayındaki ve gönderilmiş sürümü verir, yüklemeyi isteğe göre bekletir; araç yayına göndermeyi (`:publish`) hiç
 * çağırmamalı.
 */
import { generateKeyPairSync } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { StoreApi, compareVersions, parseSettings, runChromeWebStore } from './chromeWebStore.mjs';
import { PROVA } from './ortak.mjs';

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const SA = {
  type: 'service_account', client_email: 'deneme@codeyzer-store.iam.gserviceaccount.com',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }), token_uri: 'https://oauth2.googleapis.com/token',
};
const ITEM = 'abcdefghijklmnopabcdefghijklmnop';
const DOC = `# Chrome Web Store\n\n## Ayarlar\n\n- Kategori: \`Make Chrome Yours › Privacy & Security\`\n- Yayıncı kimliği: \`yayinci-1\`\n- Öğe kimliği: \`${ITEM}\`\n`;

class FakeStore {
  constructor({ published = '1.3.3', submitted = null, upload = 'SUCCEEDED', later = 'SUCCEEDED' } = {}) {
    this.published = published;
    this.submitted = submitted;
    this.upload = upload;
    this.later = later;
    this.calls = [];
    this.send = this.send.bind(this);
  }

  async send(method, url, headers, body) {
    this.calls.push({ method, url, headers, size: body?.length ?? 0 });
    const ok = (j) => ({ status: 200, body: Buffer.from(JSON.stringify(j)) });
    if (url.endsWith('/token')) return ok({ access_token: 'jeton' });
    expect(headers.Authorization).toBe('Bearer jeton');
    if (url.includes(':publish')) throw new Error('araç yayına göndermemeli');
    if (url.endsWith(':fetchStatus')) {
      const rev = (v, state) => (v ? { state, distributionChannels: [{ deployPercentage: 100, crxVersion: v }] } : undefined);
      return ok({ itemId: ITEM, publishedItemRevisionStatus: rev(this.published, 'PUBLISHED'), submittedItemRevisionStatus: rev(this.submitted, 'PENDING_REVIEW'), lastAsyncUploadState: this.later });
    }
    if (url.endsWith(':upload')) return ok({ itemId: ITEM, uploadState: this.upload, ...(this.upload === 'SUCCEEDED' ? { crxVersion: '4.0.0' } : {}) });
    return { status: 404, body: Buffer.from('{"error":{"message":"bilinmeyen"}}') };
  }
}

let tmp;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cws-'));
  fs.mkdirSync(path.join(tmp, 'magaza/paket'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'magaza/chrome-web-store.md'), DOC);
  fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ version: '4.0.0' }));
  fs.writeFileSync(path.join(tmp, 'magaza/paket/codeyzer-pass-chrome-4.0.0.zip'), 'PK zip');
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

const run = (fake, opts = {}) => runChromeWebStore({ root: tmp, api: new StoreApi(SA, { send: fake.send, sleep: async () => {} }), ...opts });

describe('Chrome Web Store aracı', () => {
  it('belgeden yayıncı ve öğe kimliği; eksikse nereden bulunacağını söyler', () => {
    expect(parseSettings(DOC)).toEqual({ publisherId: 'yayinci-1', itemId: ITEM });
    expect(() => parseSettings('## Ayarlar\n\n- Kategori: `x`\n')).toThrow(/Yayıncı kimliği.*Öğe kimliği/);
    expect(() => parseSettings(DOC.replace(ITEM, 'kisa'))).toThrow(/32 harf/);
  });

  it('sürümler sayı sayı karşılaştırılır', () => {
    expect(compareVersions('4.0.0', '1.3.3')).toBe(1);
    expect(compareVersions('1.10.0', '1.9.9')).toBe(1);
    expect(compareVersions('4.0', '4.0.0')).toBe(0);
    expect(compareVersions('3.9.9.9', '4.0.0')).toBe(-1);
  });

  it('prova durumu okur, hiçbir şey yüklemez', async () => {
    const fake = new FakeStore();
    const rep = (await run(fake)).join('\n');
    expect(rep).toMatch(/yayında: 1\.3\.3 \(PUBLISHED\)/);
    expect(rep).toMatch(/codeyzer-pass-chrome-4\.0\.0\.zip \(4\.0\.0/);
    expect(rep).toContain(PROVA);
    expect(fake.calls.some((c) => c.url.includes(':upload'))).toBe(false);
  });

  it('kaydetme paketi yükler, taslakta bırakır; yayına göndermez', async () => {
    const fake = new FakeStore();
    const rep = (await run(fake, { commit: true })).join('\n');
    const upload = fake.calls.find((c) => c.url.includes(':upload'));
    expect(upload.url).toBe(`https://chromewebstore.googleapis.com/upload/v2/publishers/yayinci-1/items/${ITEM}:upload`);
    expect(upload.method).toBe('POST');
    expect(upload.size).toBe(6);
    expect(rep).toMatch(/taslağa yüklendi \(4\.0\.0\).*GÖNDERİLMEDİ/);
  });

  it('yükleme sürerken bitene kadar durum izlenir; başarısızsa hata', async () => {
    const slow = new FakeStore({ upload: 'IN_PROGRESS', later: 'SUCCEEDED' });
    expect((await run(slow, { commit: true })).join('\n')).toMatch(/taslağa yüklendi/);
    const failed = new FakeStore({ upload: 'IN_PROGRESS', later: 'FAILED' });
    await expect(run(failed, { commit: true })).rejects.toThrow(/yükleme bitmedi: FAILED/);
  });

  it('mağazada aynı ya da büyük sürüm varsa yüklemeden durur', async () => {
    const same = new FakeStore({ published: '4.0.0' });
    await expect(run(same, { commit: true })).rejects.toThrow(/sürüm artırılmalı/);
    const pending = new FakeStore({ submitted: '4.0.1' });
    await expect(run(pending, { commit: true })).rejects.toThrow(/4\.0\.1/);
    expect([...same.calls, ...pending.calls].some((c) => c.url.includes(':upload'))).toBe(false);
  });

  it('yerel paket yoksa nasıl üretileceğini söyler', async () => {
    fs.rmSync(path.join(tmp, 'magaza/paket/codeyzer-pass-chrome-4.0.0.zip'));
    await expect(run(new FakeStore())).rejects.toThrow(/chrome-paket\.mjs/);
  });
});
