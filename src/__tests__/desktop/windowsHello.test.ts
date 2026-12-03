// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

// Yardımcı programın sahtesi: çıktıyı test belirler; gerçek program (sadece Windows'ta derlenir) çalışmaz
const sahte = vi.hoisted(() => ({ cikti: 'dogrulandi', argumanlar: [] as string[][], calismadi: false }));

vi.mock('node:child_process', () => ({
  execFile: (_file: string, args: string[], _options: unknown, callback: (error: Error | null, stdout: string) => void) => {
    sahte.argumanlar.push(args);
    callback(sahte.calismadi ? new Error('spawn ENOENT') : null, sahte.calismadi ? '' : `${sahte.cikti}\r\n`);
  },
}));
/** Açılan sistem ayarları (Electron'un shell'i; kökte electron yok, masaüstü paketinin modülü). */
const acilan = vi.hoisted(() => [] as string[]);
vi.mock('../../../desktop/node_modules/electron/index.js', () => ({
  shell: {
    openExternal: async (url: string) => {
      acilan.push(url);
    },
  },
}));

import { UserError } from '../../core/errors';
import { AuthCancelledError, AuthFailedError, AuthKeyLostError, AuthUnavailableError } from '../../../desktop/src/systemAuth';
import { windowsHello } from '../../../desktop/src/windows/windowsHello';

/** Electron'un getNativeWindowHandle'ı gibi: 64 bit HWND, küçük uçlu. */
const pencere = (hwnd: bigint) => {
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64LE(hwnd);
  return buffer;
};

describe('Windows Hello (yardımcı program)', () => {
  it('pencere tutamacı ondalık olarak geçmeli; doğrulanınca sorunsuz dönmeli', async () => {
    sahte.argumanlar = [];
    sahte.cikti = 'dogrulandi';

    await windowsHello('yardimci.exe', () => pencere(BigInt(0x2a0b46))).verify('Kasayı aç');

    expect(sahte.argumanlar).toEqual([['hello', '2755398', 'Kasayı aç']]);
  });

  it('vazgeçmek, deneme hakkının bitmesi, Windows Hello kurulu değil ve yardımcının hatası ayrı ayrı bildirilmeli', async () => {
    const { verify: dogrula } = windowsHello('yardimci.exe', () => undefined);

    // Vazgeçmek hata değildir: kodla gelir, arayüz bildirim çıkarmaz
    sahte.cikti = 'iptal';
    await expect(dogrula('Kasayı aç')).rejects.toBeInstanceOf(AuthCancelledError);
    // İletilerin hepsi kullanıcı içindir: köprüden geçip olduğu gibi gösterilir (inceleme bulgusu A7)
    sahte.cikti = 'basarisiz';
    await expect(dogrula('Kasayı aç')).rejects.toThrow('Kimlik doğrulanamadı.');
    await expect(dogrula('Kasayı aç')).rejects.toBeInstanceOf(UserError);
    sahte.cikti = 'yok:NotConfiguredForUser';
    await expect(dogrula('Kasayı aç')).rejects.toBeInstanceOf(AuthUnavailableError);
    await expect(dogrula('Kasayı aç')).rejects.toBeInstanceOf(UserError);
    await expect(dogrula('Kasayı aç')).rejects.toThrow('PIN oluşturunca');
    sahte.cikti = 'hata:Element not found.';
    await expect(dogrula('Kasayı aç')).rejects.toThrow('Windows Hello açılamadı: Element not found.');
    await expect(dogrula('Kasayı aç')).rejects.toBeInstanceOf(UserError);
    // Beklenmeyen çıktı da sebebiyle bildirilir (kimlik doğrulanamadı sanılmasın)
    sahte.cikti = 'Verified';
    await expect(dogrula('Kasayı aç')).rejects.toThrow('Windows Hello açılamadı: "Verified"');
    // Pencere yoksa tutamaç 0
    expect(sahte.argumanlar.at(-1)?.[1]).toBe('0');
  });

  it('PIN\'i olmayan Windows 10 "aygıt yok" der: kasayı açarken de PIN oluşturma yolu söylenmeli', async () => {
    sahte.cikti = 'yok:DeviceNotPresent';
    const hata = await windowsHello('yardimci.exe', () => undefined).verify('Kasayı aç').catch((error: unknown) => error);
    expect(hata).toBeInstanceOf(AuthUnavailableError);
    expect((hata as Error).message).toMatch(/Oturum açma seçenekleri'nden PIN oluşturunca.*parolası yoksa/);
  });

  it('kurulu mu, doğrulama sormadan sorulmalı: PIN yok, ilkeyle kapalı, meşgul, yardımcı çalışmadı', async () => {
    const hazir = windowsHello('yardimci.exe', () => undefined).readiness;
    sahte.argumanlar = [];

    sahte.cikti = 'var';
    expect(await hazir()).toEqual({ ready: true });
    for (const sebep of ['DeviceNotPresent', 'NotConfiguredForUser']) {
      sahte.cikti = `yok:${sebep}`;
      expect(await hazir(), sebep).toMatchObject({ ready: false, setupAction: 'PIN oluştur', message: expect.stringMatching(/PIN oluşturunca/) });
    }
    // Yönetici ilkesi: kullanıcının açabileceği bir ayar yok
    sahte.cikti = 'yok:DisabledByPolicy';
    const ilke = await hazir();
    expect(ilke).toMatchObject({ ready: false, message: expect.stringMatching(/yönetici ilkesiyle/) });
    expect(ilke.setupAction).toBeUndefined();
    // Meşgul ya da sorulamadı: kurulum engellenmez, kilit açarken sebep söylenir
    sahte.cikti = 'yok:DeviceBusy';
    expect(await hazir()).toEqual({ ready: true });
    sahte.calismadi = true;
    expect(await hazir()).toEqual({ ready: true });
    sahte.calismadi = false;

    // Pencere açan komut hiç çalışmadı
    expect(sahte.argumanlar.every((args) => args.length === 1 && args[0] === 'hello-durum')).toBe(true);
  });

  it('PIN oluşturma düğmesi Oturum açma seçeneklerini açmalı', async () => {
    acilan.splice(0);
    await windowsHello('yardimci.exe', () => undefined).openSetup?.();
    expect(acilan).toEqual(['ms-settings:signinoptions']);
  });
});

describe("Windows Hello'nun TPM'deki anahtarı (inceleme bulgusu G2)", () => {
  const ad = 'a3f1c2d4e5b6a7980112233445566778';
  const anahtar = Buffer.alloc(32, 7);
  const sarili = Buffer.alloc(256, 9);

  it('oluştururken pencere ve metin gitmeli; yardımcının ürettiği ad, anahtar ve sarılı anahtar alınmalı', async () => {
    sahte.argumanlar = [];
    sahte.cikti = `olusturuldu:${ad}:${anahtar.toString('base64')}:${sarili.toString('base64')}`;

    const bagli = await windowsHello('yardimci.exe', () => pencere(BigInt(0x2a0b46))).binding!.create();

    expect(sahte.argumanlar).toEqual([['anahtar-olustur', '2755398', 'Codeyzer Pass kasasını Windows Hello ile koru']]);
    expect(bagli).toEqual({ name: ad, key: anahtar, wrapped: sarili });
  });

  it('oluşturma iptal edilirse, Windows Hello kurulu değilse ya da çıktı bozuksa anahtar verilmemeli', async () => {
    const { create } = windowsHello('yardimci.exe', () => undefined).binding!;

    sahte.cikti = 'iptal';
    await expect(create()).rejects.toBeInstanceOf(AuthCancelledError);
    sahte.cikti = 'yok:NotConfiguredForUser';
    await expect(create()).rejects.toBeInstanceOf(AuthUnavailableError);
    sahte.cikti = 'hata:Erişim engellendi.';
    await expect(create()).rejects.toThrow('Windows Hello anahtarı oluşturulamadı: Erişim engellendi.');
    for (const bozuk of [
      `olusturuldu:${ad}:${Buffer.alloc(16).toString('base64')}:${sarili.toString('base64')}`,
      `olusturuldu:../baska:${anahtar.toString('base64')}:${sarili.toString('base64')}`,
      `olusturuldu:${ad}:${anahtar.toString('base64')}:`,
      'olusturuldu',
    ]) {
      sahte.cikti = bozuk;
      await expect(create(), bozuk).rejects.toBeInstanceOf(AuthFailedError);
    }
  });

  it('açarken pencere, ad, sarılı anahtar ve metin gitmeli; açılan anahtar alınmalı', async () => {
    sahte.argumanlar = [];
    sahte.cikti = `acildi:${anahtar.toString('base64')}`;

    const acilan = await windowsHello('yardimci.exe', () => undefined).binding!.open(ad, sarili, 'Kasayı aç');

    expect(acilan).toEqual(anahtar);
    expect(sahte.argumanlar).toEqual([['anahtar-ac', '0', ad, sarili.toString('base64'), 'Kasayı aç']]);
  });

  it("açarken iptal, silinmiş anahtar (PIN kaldırıldı) ve yardımcının hatası ayrı ayrı bildirilmeli", async () => {
    const { open } = windowsHello('yardimci.exe', () => undefined).binding!;

    sahte.cikti = 'iptal';
    await expect(open(ad, sarili, 'Kasayı aç')).rejects.toBeInstanceOf(AuthCancelledError);
    sahte.cikti = 'gecersiz';
    const kayip = await open(ad, sarili, 'Kasayı aç').catch((error: unknown) => error);
    expect(kayip).toBeInstanceOf(AuthKeyLostError);
    expect(kayip).toMatchObject({ code: 'anahtar-kayip', message: expect.stringMatching(/PIN'i kaldırılmış/) });
    sahte.cikti = 'yok:DisabledByPolicy';
    await expect(open(ad, sarili, 'Kasayı aç')).rejects.toThrow(/yönetici ilkesiyle/);
    sahte.cikti = 'hata:Parametre yanlış.';
    await expect(open(ad, sarili, 'Kasayı aç')).rejects.toThrow('Windows Hello açılamadı: Parametre yanlış.');
    sahte.cikti = `acildi:${Buffer.alloc(16).toString('base64')}`;
    await expect(open(ad, sarili, 'Kasayı aç')).rejects.toBeInstanceOf(AuthFailedError);
  });

  it('yalnız geçerli adlar yardımcıya gitmeli; silmenin hatası yutulmalı', async () => {
    const { open, remove } = windowsHello('yardimci.exe', () => undefined).binding!;
    sahte.argumanlar = [];

    await expect(open('../../baska', sarili, 'Kasayı aç')).rejects.toThrow('Geçersiz');
    await remove('ABC');
    expect(sahte.argumanlar).toEqual([]);

    sahte.cikti = 'silindi';
    await remove(ad);
    expect(sahte.argumanlar).toEqual([['anahtar-sil', ad]]);
    sahte.calismadi = true;
    await expect(remove(ad)).resolves.toBeUndefined();
    sahte.calismadi = false;
  });
});
