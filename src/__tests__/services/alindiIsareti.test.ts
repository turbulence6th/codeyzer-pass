// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DriveCloudPostService, driveBoxState, holdRefusedForGood, planDriveFetch } from '@/services/cloudPost/DriveCloudPostService';
import type { CloudLetter } from '@/services/cloudPost/CloudPostService';
import { MemoryDrive } from '../app/appTestHelpers';
import { testVerisi } from '../testVerisi';

/**
 * Alındı işareti (POSTA_VE_BULUT.md 3.12 › Alındı işareti; 27 Aralık 2026): kasası kilitli alıcı mektubu gelen kutusuna alınca
 * buluttan silmez, yerinde işaretler. Biçim ve kurallar ortak örnekte (test-verileri/posta/alindi.json): Android
 * (DriveLettersTest.kt) ve iPhone (DriveKutusuTests.swift, IcloudPostaTests.swift) aynı örneği okur.
 */
interface Ornek {
  drive: {
    mektup: Record<string, string>;
    alindi: Record<string, string>;
    isaretle: { yontem: string; baslik: Record<string, string>; govde: unknown };
    kutuSorgusu: string;
    oncekiSurumunSorgusu: string;
  };
  kutu: Array<{ id: string; appProperties: Record<string, string> }>;
  alici: { gelenKutusu: string[]; indirilecek: string[]; isaretliIndirilecek: string[]; atlanacak: string[] };
  gonderen: { sorulan: string[]; bekliyor: string[]; gelenKutusunda: string[] };
  isaretlenemeyince: { silinir: number[]; kalir: number[] };
}

const ornek = testVerisi<Ornek>('posta/alindi.json');

const mektup = (id: string, from = 'redmi'): CloudLetter => ({ id, from, envelope: { v: 1, epk: id, sid: `sid-${id}`, ct: `ct-${id}` } });

async function bagli(drive = new MemoryDrive()) {
  const transport = drive.join();
  await transport.connect();
  return { drive, transport, posta: new DriveCloudPostService(transport) };
}

describe('alındı işareti: ortak örnek', () => {
  it('alıcı işaretli mektuplardan gelen kutusunda duranları indirmemeli, olmayanı mektup gibi yeniden almalı', () => {
    const plan = planDriveFetch(ornek.kutu, new Set(ornek.alici.gelenKutusu));
    expect(plan.download.map((file) => file.id)).toEqual(ornek.alici.indirilecek);
    expect(plan.download.filter((file) => file.held).map((file) => file.id)).toEqual(ornek.alici.isaretliIndirilecek);
    expect(plan.skip.map((file) => file.id)).toEqual(ornek.alici.atlanacak);
  });

  it('gönderen işaretli mektubu gelen kutusunda, hiç olmayanı alınmış saymalı', () => {
    expect(driveBoxState(ornek.kutu, ornek.gonderen.sorulan)).toEqual({ waiting: ornek.gonderen.bekliyor, held: ornek.gonderen.gelenKutusunda });
  });

  it('işaretlemek tek istek olmalı: yalnız tur değişir, içerik ve öteki özellikler aynen kalır', async () => {
    const { drive, transport } = await bagli();
    const istekler: Array<{ method: string; url: string; headers?: Record<string, string>; body?: string }> = [];
    const posta = new DriveCloudPostService({ ...transport, request: async (request) => (istekler.push(request), transport.request(request)) });
    await posta.send('casper', [mektup('m1')]);
    const [dosya] = drive.files.keys();
    await posta.fetch('casper');
    istekler.length = 0;

    await posta.hold('casper', ['m1']);

    expect(istekler).toHaveLength(1);
    expect(istekler[0].method).toBe(ornek.drive.isaretle.yontem);
    expect(istekler[0].url).toBe(`https://www.googleapis.com/drive/v3/files/${dosya}`);
    expect(istekler[0].headers).toMatchObject(ornek.drive.isaretle.baslik);
    expect(JSON.parse(istekler[0].body ?? '')).toEqual(ornek.drive.isaretle.govde);
    expect(drive.files.get(dosya)?.appProperties).toEqual({ ...ornek.drive.alindi, kimlik: 'm1', alici: 'casper', gonderen: 'redmi' });
    expect(drive.files.get(dosya)?.content).toBe(JSON.stringify(mektup('m1').envelope));
  });

  it('önceki sürümün sorgusu işaretli dosyayı görmemeli: önceki alıcı almaz, önceki gönderen alınmış sayar', async () => {
    const { drive, posta } = await bagli();
    await posta.send('casper', [mektup('m1'), mektup('m2')]);
    await posta.fetch('casper');
    await posta.hold('casper', ['m1']);
    const onceki = ornek.drive.oncekiSurumunSorgusu;
    const { transport } = await bagli(drive);
    const cevap = await transport.request({
      method: 'GET',
      url: `https://www.googleapis.com/drive/v3/files?${new URLSearchParams({ spaces: 'appDataFolder', q: onceki, fields: 'files(id,appProperties)' })}`,
      headers: { Authorization: 'Bearer belirtec' },
    });
    expect(JSON.parse(cevap.body).files.map((file: { appProperties: Record<string, string> }) => file.appProperties.kimlik)).toEqual(['m2']);
  });
});

describe('alındı işareti: işaretlenemeyen mektup (27 Aralık 2026 incelemesi, bulgu D)', () => {
  it('yalnız kalıcı ret silmeli; ağ, belirteç, hız sınırı, olmayan dosya ve sunucu hatası mektubu kutuda bırakmalı', () => {
    for (const status of ornek.isaretlenemeyince.silinir) expect(holdRefusedForGood(status), String(status)).toBe(true);
    for (const status of ornek.isaretlenemeyince.kalir) expect(holdRefusedForGood(status || undefined), String(status)).toBe(false);
  });

  it('mektuplar tek tek işaretlenmeli: geçici hatada mektup işaretsiz kalmalı ve hata dönmeli, kalıcı ret yalnız kendi mektubunu silmeli', async () => {
    const { drive, transport } = await bagli();
    const reddedilen = new Map<string, number>();
    const posta = new DriveCloudPostService({
      ...transport,
      request: async (request) => {
        const status = [...reddedilen].find(([dosya]) => request.url.endsWith(`/files/${dosya}`) && request.method === 'POST')?.[1];
        if (status === 0) throw new Error('ağ yok');
        return status ? { status, body: '{}' } : transport.request(request);
      },
    });
    await posta.send('casper', [mektup('m1'), mektup('m2'), mektup('m3')]);
    const [d1, d2, d3] = drive.files.keys();
    await posta.fetch('casper');
    reddedilen.set(d1, 503).set(d2, 400);

    await expect(posta.hold('casper', ['m1', 'm2', 'm3'])).rejects.toThrow();
    expect(drive.files.get(d1)?.appProperties.tur).toBe('mektup');
    expect(drive.files.has(d2)).toBe(false);
    expect(drive.files.get(d3)?.appProperties.tur).toBe('alindi');

    reddedilen.clear();
    reddedilen.set(d1, 0);
    await expect(posta.hold('casper', ['m1'])).rejects.toThrow();
    expect(drive.files.get(d1)?.appProperties.tur).toBe('mektup');
  });
});

describe('alındı işareti: listeden çıkarılan cihazın işaretli mektupları (27 Aralık 2026 incelemesi, bulgu D)', () => {
  it('önceki sürüm cihazı listeden çıkarırken yalnız işaretsizleri siler; bu sürüm listede olmayan alıcıların işaretlilerini silmeli, ötekilere dokunmamalı', async () => {
    const { drive, transport, posta } = await bagli();
    await posta.send('eski', [mektup('e1'), mektup('e2')]);
    await posta.send('casper', [mektup('c1'), mektup('c2')]);
    await posta.fetch('eski');
    await posta.hold('eski', ['e1']);
    await posta.fetch('casper');
    await posta.hold('casper', ['c1']);
    // Önceki sürümün kutuyu silmesi: yalnız tur='mektup' sorulur (kutuSorgusu öncesi), işaretli dosya kalır
    const onceki = ornek.drive.oncekiSurumunSorgusu.replace("value='casper'", "value='eski'");
    const cevap = await transport.request({
      method: 'GET',
      url: `https://www.googleapis.com/drive/v3/files?${new URLSearchParams({ spaces: 'appDataFolder', q: onceki, fields: 'files(id)' })}`,
      headers: { Authorization: 'Bearer belirtec' },
    });
    for (const { id } of JSON.parse(cevap.body).files as Array<{ id: string }>) drive.files.delete(id);
    const kalan = () => Array.from(drive.files.values()).map((file) => `${file.appProperties.alici}:${file.appProperties.kimlik}:${file.appProperties.tur}`).sort();
    expect(kalan()).toEqual(['casper:c1:alindi', 'casper:c2:mektup', 'eski:e1:alindi']);

    await posta.clearUnlisted(['casper', 'redmi']);

    expect(kalan()).toEqual(['casper:c1:alindi', 'casper:c2:mektup']);
  });
});

describe('alındı işareti: Drive kutusu', () => {
  it('işaretli mektup gelen kutusundaysa yeniden indirilmemeli; değilse işaretli olarak yeniden alınmalı', async () => {
    const { drive, posta } = await bagli();
    await posta.send('casper', [mektup('m1'), mektup('m2')]);
    await posta.fetch('casper');
    await posta.hold('casper', ['m1', 'm2']);
    const indirilen = drive.downloaded.length;

    expect(await posta.fetch('casper', new Set(['m1', 'm2']))).toEqual([]);
    expect(drive.downloaded.length).toBe(indirilen);
    // Gelen kutusu kayboldu (ya da hesaba giren biri işaretledi): mektup yine alınır
    expect(await posta.fetch('casper', new Set(['m1']))).toEqual([{ ...mektup('m2'), held: true }]);
  });

  it('gönderen bekleyeni ve işaretliyi ayırmalı; işaretli mektup yeniden yüklenmemeli', async () => {
    const { drive, posta } = await bagli();
    await posta.send('casper', [mektup('m1'), mektup('m2'), mektup('m3')]);
    await posta.fetch('casper');
    await posta.hold('casper', ['m2']);
    await posta.remove('casper', ['m3']);

    expect(await posta.lookup('casper', ['m1', 'm2', 'm3'])).toEqual({ waiting: ['m1'], held: ['m2'] });
    // Önceki sürümle aynı anlam: kutuda bekleyen yalnız işaretsiz
    expect(await posta.remaining('casper', ['m1', 'm2', 'm3'])).toEqual(['m1']);
    await posta.send('casper', [mektup('m2')]);
    expect(drive.files.size).toBe(2);
    expect(await posta.senders('casper')).toEqual(['redmi']);
  });

  it('işlenen işaretli mektup silinmeli (uygulama yeniden açıldıktan sonra da); kutu silinince işaretliler de gitmeli', async () => {
    const { drive, transport, posta } = await bagli();
    await posta.send('casper', [mektup('m1'), mektup('m2'), mektup('m3')]);
    await posta.fetch('casper');
    await posta.hold('casper', ['m1', 'm2', 'm3']);

    // Yeni nesne: dosya kimliklerini bilmez
    const yeniden = new DriveCloudPostService(transport);
    await yeniden.remove('casper', ['m1']);
    expect(await posta.lookup('casper', ['m1', 'm2', 'm3'])).toEqual({ waiting: [], held: ['m2', 'm3'] });

    await posta.clear('casper');
    expect(drive.files.size).toBe(0);
  });
});
