// @vitest-environment node
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { connect, createServer, type Socket } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { encodeFrame, readFrame } from '../../../desktop/src/framing';

// Windows köprü yardımcısının gerçek programı (desktop/windows/yardimci.cpp; Windows'ta npm --prefix desktop run build
// derler). Chrome'un yerine test yazar, uygulamanın yerine sahte bir named pipe sunucusu cevap verir.
const HELPER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../desktop/out/yardimci/Codeyzer Pass Helper.exe');
const ORIGIN = 'chrome-extension://afilhpmoecigmkpafckepgbclnbfbihd/';

const temizlik: Array<() => void> = [];
afterEach(() => {
  temizlik.splice(0).forEach((temizle) => temizle());
});

/** Uygulamanın yerine: borudan gelen isteği okur, verilen baytlarla cevaplar. Sunucu bu testin süreci (aynı kullanıcı). */
async function sahteUygulama(cevap: (istek: unknown) => Buffer) {
  const pipe = `\\\\.\\pipe\\codeyzer-pass-deneme-${randomBytes(6).toString('hex')}`;
  const gelen: unknown[] = [];
  const sunucu = createServer((baglanti: Socket) => {
    readFrame(baglanti).then(
      (istek) => {
        gelen.push(istek);
        baglanti.end(cevap(istek));
      },
      () => baglanti.destroy(),
    );
  });
  await new Promise<void>((resolve) => sunucu.listen(pipe, resolve));
  temizlik.push(() => sunucu.close());
  return { pipe, gelen };
}

/** Chrome gibi: yardımcıyı köprü kipinde başlatır, tek mesaj yollar (4 bayt küçük uçlu uzunluk + JSON), cevabı okur. */
function yardimciylaSor(pipe: string, mesaj: unknown): Promise<unknown> {
  const yardimci = spawn(HELPER, ['kopru', pipe, ORIGIN], { stdio: ['pipe', 'pipe', 'ignore'] });
  temizlik.push(() => yardimci.kill());
  const govde = Buffer.from(JSON.stringify(mesaj), 'utf8');
  const baslik = Buffer.alloc(4);
  baslik.writeUInt32LE(govde.length);
  yardimci.stdin.write(Buffer.concat([baslik, govde]));
  return new Promise((resolve, reject) => {
    let okunan = Buffer.alloc(0);
    yardimci.stdout.on('data', (parca: Buffer) => {
      okunan = Buffer.concat([okunan, parca]);
      if (okunan.length < 4 || okunan.length < 4 + okunan.readUInt32LE(0)) return;
      // Cevap geldi: Chrome bağlantıyı kapatınca yardımcı biter
      yardimci.stdin.end();
      resolve(JSON.parse(okunan.subarray(4, 4 + okunan.readUInt32LE(0)).toString('utf8')));
    });
    yardimci.on('exit', (kod) => reject(new Error(`Yardımcı cevap vermeden bitti (çıkış kodu ${kod}).`)));
  });
}

const MESAJ = { id: 7, client: { id: '6f1c2b8e-1d2a-4c3b-9e4f-5a6b7c8d9e0f', key: 'a'.repeat(43), name: 'Chrome' }, request: { type: 'durum' } };
const boruAdi = () => `\\\\.\\pipe\\codeyzer-pass-deneme-${randomBytes(6).toString('hex')}`;

/** Sunucu kipindeki yardımcı (uygulamanın yerine test başlatır): hazır çerçevesini ve sonraki çerçeveleri toplar. */
function sunucuKipi(pipe: string) {
  const yardimci = spawn(HELPER, ['kopru-sunucu', pipe], { stdio: ['pipe', 'pipe', 'pipe'] });
  temizlik.push(() => yardimci.kill());
  let okunan = Buffer.alloc(0);
  const cerceveler: Array<{ baglanti: number; govde: string }> = [];
  yardimci.stdout.on('data', (parca: Buffer) => {
    okunan = Buffer.concat([okunan, parca]);
    while (okunan.length >= 8 && okunan.length >= 8 + okunan.readUInt32BE(4)) {
      const uzunluk = okunan.readUInt32BE(4);
      cerceveler.push({ baglanti: okunan.readUInt32BE(0), govde: okunan.subarray(8, 8 + uzunluk).toString('utf8') });
      okunan = okunan.subarray(8 + uzunluk);
    }
  });
  let hata = '';
  yardimci.stderr.on('data', (parca: Buffer) => (hata += parca.toString('utf8')));
  const bitti = new Promise<number | null>((resolve) => yardimci.once('exit', resolve));
  return { yardimci, cerceveler, hata: () => hata, bitti };
}

async function bekle(kosul: () => boolean, ms = 10_000) {
  const basla = Date.now();
  while (!kosul()) {
    if (Date.now() - basla > ms) throw new Error('Beklenen olmadı');
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

/**
 * Yardımcının iki kipi, gerçek programla (geliştirme derlemesi: Codeyzer Test sertifikasıyla imzalı; inceleme bulgusu H23).
 * Olumlu yol (Chrome → cmd.exe → köprü → sunucu → uygulama) uçtan uca testte, Chrome for Testing'le
 * (src/__tests__/uctan-uca/eklenti.test.ts).
 */
describe.runIf(process.platform === 'win32' && existsSync(HELPER))('Windows köprü yardımcısı (gerçek program)', () => {
  it('köprü kipi bir tarayıcı başlatmadıysa açılmaz: istek uygulamaya gitmez', async () => {
    const { pipe, gelen } = await sahteUygulama(() => encodeFrame({ result: 'durum' }));
    await expect(yardimciylaSor(pipe, MESAJ)).rejects.toThrow(/çıkış kodu 78/);
    expect(gelen).toEqual([]);
  });

  it('sunucu kipi boruyu açınca hazır çerçevesi yollar; bağlanan imzalı yardımcımız değilse cevapsız kapatır, isteği uygulamaya vermez', async () => {
    const pipe = boruAdi();
    const sunucu = sunucuKipi(pipe);
    await bekle(() => sunucu.cerceveler.length > 0);
    expect(sunucu.cerceveler[0]).toEqual({ baglanti: 0, govde: '' });
    // Bu test süreci (Node) aynı kullanıcı ama bizim imzalı yardımcımız değil
    const sonuc = await new Promise<string>((resolve) => {
      const baglanti = connect(pipe, () => baglanti.write(encodeFrame({ ...MESAJ, origin: ORIGIN })));
      baglanti.on('error', () => undefined);
      readFrame(baglanti).then(
        () => resolve('cevap'),
        () => resolve('kapandı'),
      );
    });
    expect(sonuc).toBe('kapandı');
    expect(sunucu.cerceveler).toHaveLength(1);
  });

  it('borunun adı başka bir süreçteyse sunucu açılmaz (ad önceden alınmış)', async () => {
    const { pipe } = await sahteUygulama(() => encodeFrame({ result: 'durum' }));
    const sunucu = sunucuKipi(pipe);
    expect(await sunucu.bitti).toBe(3);
    expect(sunucu.hata()).toContain('borusu açılamadı');
  });

  it('uygulama kapanınca (standart giriş biter) sunucu da biter', async () => {
    const sunucu = sunucuKipi(boruAdi());
    await bekle(() => sunucu.cerceveler.length > 0);
    sunucu.yardimci.stdin.end();
    expect(await sunucu.bitti).toBe(0);
  });
});

/**
 * Yardımcının panosu (inceleme bulgusu H6; desktop/src/clipboard.ts), gerçek programla. Test SSH oturumunda koşar: o pencere
 * istasyonunun kendi panosu vardır, kullanıcının masaüstündeki panoya dokunulmaz.
 */
describe.runIf(process.platform === 'win32' && existsSync(HELPER))('Windows yardımcısının panosu (gerçek program)', () => {
  const yardimci = (args: string[], input = '') => spawnSync(HELPER, args, { input, encoding: 'utf8', timeout: 10_000 });
  const pano = () => {
    const script =
      "[Console]::OutputEncoding = [Text.Encoding]::UTF8; Add-Type -AssemblyName System.Windows.Forms; " +
      "$d = [Windows.Forms.Clipboard]::GetDataObject(); [Console]::Out.Write(($d.GetFormats() -join ',') + '|' + [Windows.Forms.Clipboard]::GetText())";
    const [formats = '', text = ''] = spawnSync('powershell', ['-NoProfile', '-STA', '-Command', script], { encoding: 'utf8' }).stdout.split('|');
    return { formats: formats.split(','), text };
  };

  it('pano-yaz --gizli metni geçmişe ve buluta gitmez işaretiyle yazar; pano-sil yalnız arada değişmediyse siler', () => {
    const yazilan = yardimci(['pano-yaz', '--gizli'], 'gizli-parola-ğüş');
    expect(yazilan.status).toBe(0);
    const sira = yazilan.stdout.trim();
    expect(sira).toMatch(/^\d+$/);
    const ilk = pano();
    expect(ilk.text).toBe('gizli-parola-ğüş');
    expect(ilk.formats).toEqual(expect.arrayContaining(['CanIncludeInClipboardHistory', 'CanUploadToCloudClipboard', 'ExcludeClipboardContentFromMonitorProcessing']));

    // Kullanıcı arada başka bir şey kopyaladı (gizli değil): sıra değişti, silinmez
    expect(yardimci(['pano-yaz'], 'başka').status).toBe(0);
    expect(pano().formats).not.toContain('CanIncludeInClipboardHistory');
    expect(yardimci(['pano-sil', sira]).status).toBe(0);
    expect(pano().text).toBe('başka');

    // Değişmediyse silinir
    const ikinci = yardimci(['pano-yaz', '--gizli'], 'parola-2').stdout.trim();
    expect(yardimci(['pano-sil', ikinci]).status).toBe(0);
    expect(pano().text).toBe('');
  });
});
