// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { CLOUD_FETCH_BYTES, CLOUD_FETCH_LETTERS, cloudIssueOf } from '@/services/cloudPost/CloudPostService';
import type { CloudLetter } from '@/services/cloudPost/CloudPostService';
import { DriveCloudPostService, DriveTransport } from '@/services/cloudPost/DriveCloudPostService';
import { MemoryDrive } from '../app/appTestHelpers';

const mektup = (id: string, from = 'mac'): CloudLetter => ({
  id,
  from,
  envelope: { v: 1, epk: id, sid: `sid-${id}`, ct: `ct-${id}` },
});

async function bagli(drive = new MemoryDrive()) {
  const transport = drive.join();
  await transport.connect();
  return { drive, transport, posta: new DriveCloudPostService(transport) };
}

describe('Google Drive posta kutusu (gizli uygulama klasörü)', () => {
  it('bırakılan mektup alıcının kutusundan aynen alınmalı; işlenince silinmeli', async () => {
    const { drive, posta } = await bagli();

    await posta.send('telefon', [mektup('a'), mektup('b')]);
    const alinan = await posta.fetch('telefon');
    await posta.remove('telefon', alinan.map((letter) => letter.id));

    expect(alinan.sort((x, y) => x.id.localeCompare(y.id))).toEqual([mektup('a'), mektup('b')]);
    expect(await posta.fetch('mac')).toEqual([]);
    expect(drive.letters('telefon')).toBe(0);
  });

  it('alıcının kutusunda mektubu bekleyen gönderenler (onarım, Z1): içerik indirilmeden, dosya özelliklerinden', async () => {
    const { drive, posta } = await bagli();
    await posta.send('telefon', [mektup('a', 'mac'), mektup('b', 'ipad'), mektup('c', 'mac')]);
    await posta.send('tablet', [mektup('d', 'fedora')]);
    const indirilen = drive.downloaded.length;
    expect((await posta.senders('telefon')).sort()).toEqual(['ipad', 'mac']);
    expect(drive.downloaded.length).toBe(indirilen);
    await posta.remove('telefon', ['b']);
    expect(await posta.senders('telefon')).toEqual(['mac']);
  });

  it('yarıda kesilen gönderim tekrarlanınca kutuda olan yeniden yüklenmemeli (inceleme bulgusu S14)', async () => {
    const { drive, posta } = await bagli();
    // Beş mektubun üçüncüsünde ağ koptu
    drive.failUploadAfter = 2;
    const mektuplar = ['a', 'b', 'c', 'd', 'e'].map((id) => mektup(id));
    await expect(posta.send('telefon', mektuplar)).rejects.toThrow();
    expect(drive.letters('telefon')).toBe(2);

    await posta.send('telefon', mektuplar);
    expect(drive.letters('telefon')).toBe(5);
  });

  it('aynı mektubun kopyaları bir kez alınmalı, silinince hepsi silinmeli; gönderen alındığını görmeli (inceleme bulgusu S14)', async () => {
    const { drive, posta } = await bagli();
    const telefon = (await bagli(drive)).posta;
    // Önceki sürümün yarıda kesilen gönderimi aynı mektubu iki kez yüklemiş
    await posta.send('telefon', [mektup('a')]);
    const kopya = Array.from(drive.files.entries()).find(([, file]) => file.appProperties.kimlik === 'a');
    if (!kopya) throw new Error('Mektup yüklenmedi');
    drive.files.set('kopya', structuredClone(kopya[1]));
    expect(drive.letters('telefon')).toBe(2);

    const alinan = await telefon.fetch('telefon');
    expect(alinan.map((letter) => letter.id)).toEqual(['a']);
    await telefon.remove('telefon', ['a']);

    expect(drive.letters('telefon')).toBe(0);
    expect(await posta.remaining('telefon', ['a'])).toEqual([]);
  });

  it('alıcı kutusundaki mektubu aldıysa gönderen bunu kutuda kalmamasından öğrenmeli', async () => {
    const { posta } = await bagli();
    await posta.send('telefon', [mektup('a'), mektup('b')]);

    await posta.remove('telefon', ['a']);

    expect(await posta.remaining('telefon', ['a', 'b'])).toEqual(['b']);
  });

  it('Drive\'ı açan cihaz kutusundan okuduğunu duyurmalı; bağlantıyı kesince işaret ve kutusu silinmeli', async () => {
    const { drive, posta } = await bagli();
    // İşaret zaten duruyorsa söyler (önceden okuyordu, bağlantı kesilirken silinemedi: eşler onu okumuyor biliyor olabilir)
    expect(await posta.announce('telefon')).toBe(false);
    expect(await posta.announce('telefon')).toBe(true);
    expect(await posta.announce('mac')).toBe(false);
    await posta.send('telefon', [mektup('a')]);

    expect((await posta.readers()).sort()).toEqual(['mac', 'telefon']);

    await posta.clear('telefon');

    expect(await posta.readers()).toEqual(['mac']);
    expect(drive.letters('telefon')).toBe(0);
  });

  it('bağlı Google hesabının e-postası okunmalı', async () => {
    const { posta } = await bagli();

    expect(await posta.account()).toBe('deniz@gmail.com');
  });

  it('depolama doluysa ve izin kaldırıldıysa ret kodla dönmeli (Ayarlar › İzinler)', async () => {
    const { drive, posta } = await bagli();
    drive.full = true;
    const dolu = await posta.send('telefon', [mektup('a')]).catch((error) => error);
    drive.full = false;
    drive.revoked = true;
    const hesap = await posta.fetch('telefon').catch((error) => error);

    expect(cloudIssueOf(dolu)).toBe('full');
    expect(cloudIssueOf(hesap)).toBe('account');
    expect(await posta.accountStatus()).toBe('noAccount');
  });

  it('reddedilen belirteçte bir kez yenisi alınmalı', async () => {
    const drive = new MemoryDrive();
    const asil = drive.join();
    await asil.connect();
    const istenen: boolean[] = [];
    const eskiyen: DriveTransport = {
      ...asil,
      async token(refresh = false) {
        istenen.push(refresh);
        return refresh ? asil.token() : 'suresi-dolmus';
      },
    };
    const posta = new DriveCloudPostService(eskiyen);

    await posta.send('telefon', [mektup('a')]);

    // Her istek (kutuya bakış, yükleme) bir kez yenisini ister
    expect(istenen).toEqual([false, true, false, true]);
    expect(drive.letters('telefon')).toBe(1);
  });

  it('okunamayan dosya kutuda kalmamalı (her bakışta yeniden indirilirdi)', async () => {
    const { drive, posta } = await bagli();
    await posta.send('telefon', [mektup('a'), mektup('bozuk')]);
    const bozuk = Array.from(drive.files.values()).find((file) => file.appProperties.kimlik === 'bozuk');
    if (bozuk) bozuk.content = '{yarım';

    const alinan = await posta.fetch('telefon');

    expect(alinan.map((letter) => letter.id)).toEqual(['a']);
    expect(drive.letters('telefon')).toBe(1);
  });

  it('bir bakışta en çok 500 mektup, eskiden yeniye alınmalı; gerisi kutuda kalmalı (inceleme bulgusu H7)', async () => {
    const { drive, posta } = await bagli();
    await posta.send('telefon', Array.from({ length: CLOUD_FETCH_LETTERS + 20 }, (_, i) => mektup(`m${i}`)));

    const alinan = await posta.fetch('telefon');

    expect(alinan).toHaveLength(CLOUD_FETCH_LETTERS);
    expect(alinan[0]?.id).toBe('m0');
    expect(drive.downloaded).toHaveLength(CLOUD_FETCH_LETTERS);
    await posta.remove('telefon', alinan.map((letter) => letter.id));
    expect((await posta.fetch('telefon')).map((letter) => letter.id)).toEqual(Array.from({ length: 20 }, (_, i) => `m${CLOUD_FETCH_LETTERS + i}`));
  });

  it('bir bakışta indirilen toplam boyut sınırlı olmalı; açılamayacak kadar büyük mektup indirilmeden silinmeli (inceleme bulgusu H7)', async () => {
    const { drive, posta } = await bagli();
    const buyuk = (id: string, megabayt: number): CloudLetter => ({ ...mektup(id), envelope: { ...mektup(id).envelope, ct: 'x'.repeat(megabayt * 1024 * 1024) } });
    await posta.send('telefon', [buyuk('dev', 17), buyuk('a', 6), buyuk('b', 6), buyuk('c', 6), mektup('d')]);
    const dev = Array.from(drive.files.entries()).find(([, file]) => file.appProperties.kimlik === 'dev')?.[0];

    const alinan = await posta.fetch('telefon');

    // 16 MB'a kadar: a ve b; c sığmaz, sırayı korumak için d de beklemede
    expect(alinan.map((letter) => letter.id)).toEqual(['a', 'b']);
    expect(drive.downloaded).not.toContain(dev);
    expect(drive.letters('telefon')).toBe(4);
    expect(2 * 6 * 1024 * 1024).toBeLessThanOrEqual(CLOUD_FETCH_BYTES);
    await posta.remove('telefon', ['a', 'b']);
    expect((await posta.fetch('telefon')).map((letter) => letter.id)).toEqual(['c', 'd']);
  });
});
