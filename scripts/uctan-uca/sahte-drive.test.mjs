// @vitest-environment node
// Sahte Google Drive (sahte-drive.mjs) uygulamanın gerçek Drive koduna karşı: arayüzün DriveCloudPostService'i, ana
// sürecin sahte kipteki GoogleDrive'ı (desktop/src/googleDrive.ts; istekleri sahte adrese yöneltir) ve sunucu birlikte.
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../desktop/node_modules/electron/index.js', () => ({
  safeStorage: {
    isAsyncEncryptionAvailable: async () => false,
    getSelectedStorageBackend: () => 'basic_text',
  },
  shell: {
    openExternal: async () => {
      throw new Error('Sahte Drive tarayıcı açmamalı.');
    },
  },
}));

const { GoogleDrive } = await import('../../desktop/src/googleDrive.ts');
const { DriveCloudPostService } = await import('../../src/services/cloudPost/DriveCloudPostService.ts');
const { SAHTE_HESAP, sahteDrive, sorguyuCoz } = await import('./sahte-drive.mjs');

let klasor = '';
let profiller = '';
let sunucu;
let kok;

beforeEach(async () => {
  klasor = mkdtempSync(path.join(os.tmpdir(), 'cp-sahte-drive-'));
  profiller = mkdtempSync(path.join(os.tmpdir(), 'cp-sahte-drive-profil-'));
  sunucu = sahteDrive({ klasor });
  await new Promise((tamam) => sunucu.listen(0, '127.0.0.1', tamam));
  kok = new URL(`http://127.0.0.1:${sunucu.address().port}`);
});

afterEach(async () => {
  await new Promise((tamam) => sunucu.close(tamam));
  rmSync(klasor, { recursive: true, force: true });
  rmSync(profiller, { recursive: true, force: true });
});

/** Bir masaüstünün Drive'ı: ana sürecin sahte kipteki GoogleDrive'ı, köprünün yaptığı gibi DriveTransport'a sarılı. */
async function cihaz(ad) {
  const drive = new GoogleDrive(path.join(profiller, `${ad}.bin`), kok);
  const transport = {
    isSupported: () => true,
    isAvailable: async () => drive.supported(),
    connect: () => drive.connect(),
    disconnect: () => drive.disconnect(),
    token: (refresh) => drive.token(refresh),
    request: (request) => drive.request(request),
  };
  await transport.connect();
  return new DriveCloudPostService(transport);
}

const mektup = (id, from = 'cihaz-d') => ({ id, from, envelope: { v: 1, epk: id, sid: `sid-${id}`, ct: `ct-${id}` } });
const klasordekiler = () => readdirSync(klasor).sort();
const ustBilgiler = () =>
  klasordekiler()
    .filter((ad) => ad.endsWith('.json'))
    .map((ad) => JSON.parse(readFileSync(path.join(klasor, ad), 'utf8')));

describe('sahte Google Drive ve DriveCloudPostService', () => {
  it('D’nin bıraktığı mektuplar klasörde görünür, C eskiden yeniye alır ve silince klasörden kalkar', async () => {
    const d = await cihaz('d');
    const c = await cihaz('c');
    expect(await d.accountStatus()).toBe('available');
    expect(await c.account()).toBe(SAHTE_HESAP);

    expect(await c.announce('cihaz-c')).toBe(false);
    expect(await c.announce('cihaz-c')).toBe(true);
    expect(await d.readers()).toEqual(['cihaz-c']);

    await d.send('cihaz-c', [mektup('m1'), mektup('m2'), mektup('m3')]);
    // Kutuda olan yeniden yüklenmez
    await d.send('cihaz-c', [mektup('m2')]);
    const mektuplar = ustBilgiler().filter((dosya) => dosya.appProperties.tur === 'mektup');
    expect(mektuplar.map((dosya) => dosya.appProperties.kimlik)).toEqual(['m1', 'm2', 'm3']);
    expect(mektuplar.every((dosya) => dosya.id.startsWith('mektup-') && dosya.appProperties.alici === 'cihaz-c')).toBe(true);
    expect(klasordekiler().filter((ad) => ad.endsWith('.icerik'))).toHaveLength(4);
    expect(await d.remaining('cihaz-c', ['m1', 'm9'])).toEqual(['m1']);
    expect(await c.senders('cihaz-c')).toEqual(['cihaz-d']);
    expect(await d.fetch('cihaz-d')).toEqual([]);

    const alinan = await c.fetch('cihaz-c');
    expect(alinan).toEqual([mektup('m1'), mektup('m2'), mektup('m3')]);
    await c.remove('cihaz-c', alinan.map((letter) => letter.id));
    expect(await d.remaining('cihaz-c', ['m1', 'm2', 'm3'])).toEqual([]);
    expect(ustBilgiler().map((dosya) => dosya.appProperties.tur)).toEqual(['okur']);
  });

  it('başka bir cihazın sildiği dosyayı silmek hata değildir; kutusunu temizleyen cihaz okur işaretini de kaldırır', async () => {
    const d = await cihaz('d');
    const c = await cihaz('c');
    const c2 = await cihaz('c2');
    await c.announce('cihaz-c');
    await d.send('cihaz-c', [mektup('m1')]);
    await c.fetch('cihaz-c');
    await c2.fetch('cihaz-c');
    await c2.remove('cihaz-c', ['m1']);
    await c.remove('cihaz-c', ['m1']);

    await d.send('cihaz-c', [mektup('m2')]);
    await c.clear('cihaz-c');
    expect(klasordekiler()).toEqual([]);
  });

  it('kilitli alıcı mektubu işaretler (alındı): dosya yerinde kalır, gönderen gelen kutusunda görür; işlenince silinir', async () => {
    const d = await cihaz('d');
    const c = await cihaz('c');
    await d.send('cihaz-c', [mektup('m1'), mektup('m2')]);
    await c.fetch('cihaz-c');
    await c.hold('cihaz-c', ['m1']);

    expect(ustBilgiler().map((ust) => [ust.appProperties.kimlik, ust.appProperties.tur]).sort()).toEqual([['m1', 'alindi'], ['m2', 'mektup']]);
    expect(await d.lookup('cihaz-c', ['m1', 'm2'])).toEqual({ waiting: ['m2'], held: ['m1'] });
    expect(await c.fetch('cihaz-c', new Set(['m1']))).toEqual([mektup('m2')]);
    await c.remove('cihaz-c', ['m1', 'm2']);
    expect(klasordekiler()).toEqual([]);
  });

  it('kesilen bağlantı belirteç vermez; sunucu belirteçsiz isteği 401 ile reddeder', async () => {
    const drive = new GoogleDrive(path.join(profiller, 'x.bin'), kok);
    await expect(drive.token()).rejects.toMatchObject({ code: 'drive-hesap' });
    const cevap = await fetch(new URL('/drive/v3/files?spaces=appDataFolder&q=', kok));
    expect(cevap.status).toBe(401);
  });

  it('liste sayfa sayfa döner; tanınmayan sorgu ve appDataFolder dışı alan reddedilir', async () => {
    const d = await cihaz('d');
    await d.send('cihaz-c', [mektup('a'), mektup('b'), mektup('c')]);
    const al = (sorgu) => fetch(new URL(`/drive/v3/files?${sorgu}`, kok), { headers: { Authorization: 'Bearer x' } });
    const q = encodeURIComponent("appProperties has { key='alici' and value='cihaz-c' }");
    const ilk = await (await al(`spaces=appDataFolder&q=${q}&pageSize=2&orderBy=createdTime`)).json();
    expect(ilk.files.map((f) => f.appProperties.kimlik)).toEqual(['a', 'b']);
    const ikinci = await (await al(`spaces=appDataFolder&q=${q}&pageSize=2&pageToken=${ilk.nextPageToken}`)).json();
    expect(ikinci.files.map((f) => f.appProperties.kimlik)).toEqual(['c']);
    expect(ikinci.nextPageToken).toBeUndefined();
    expect((await al(`spaces=appDataFolder&q=${encodeURIComponent("name = 'x'")}`)).status).toBe(400);
    expect((await al(`spaces=drive&q=${q}`)).status).toBe(400);
  });

  it('sorgudaki kaçışlı tırnak ve ters bölü çözülür', () => {
    expect(sorguyuCoz("appProperties has { key='tur' and value='mektup' } and appProperties has { key='alici' and value='a\\'b\\\\c' }")).toEqual([
      ['tur', 'mektup'],
      ['alici', "a'b\\c"],
    ]);
    expect(sorguyuCoz("appProperties has { key='tur' and value='mektup' } or 1=1")).toBeUndefined();
  });
});
