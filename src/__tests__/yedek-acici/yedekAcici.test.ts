// @vitest-environment node
import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { recordTitle, sortRecords } from '@/app/recordView';
import { VaultApp } from '@/app/VaultApp';
import { openBackup } from '@/core/backup';
import { bytesToBase32, parseOtpAuth, totp } from '@/core/otp';
import type { RecordPayload } from '@/core/types';
import { normalizeParolaPayload } from '@/types/Parola';
import { kayit, testPlatform } from '../app/appTestHelpers';
import { testVerisi } from '../testVerisi';
import { ACICI, aciciHtml, aciciMantigi, duz, muhurle, ogeler, ozet } from './acici';
import type { Acici, AcilanYedek } from './acici';

/**
 * Yedek açıcı (yedek-acici/, MIT; YEDEK_VE_KURTARMA.md 3.13): uygulamanın aldığı ve uygulamadan bağımsız üretilen
 * yedekleri açar, kayıtları yalnız ekranda gösterir (dışa aktarma yok), ağa hiçbir istek atmaz, dışarı hiçbir şey yazmaz.
 * Sayfanın kendi betiği çalıştırılır (acici.ts); arayüzü başsız Chromium'da denenir (tarayici/yedekAcici.test.ts).
 */

interface OrnekYedek {
  password: string;
  iterations: number;
  createdAt: number;
  device: { name: string; platform: string };
  records: Array<{ id: string; hlc: string; payload: RecordPayload }>;
}

const ornek = testVerisi<OrnekYedek>('yedek/ornek.json');
const ornekYedekDosyasi = readFileSync(new URL('../../../test-verileri/yedek/ornek-yedek.json', import.meta.url), 'utf8');

const PAROLA = 'Çiçekli-Bahçe 2026!';
const ICERIK = { createdAt: ornek.createdAt, device: { name: 'MacBook', platform: 'macos' }, records: ornek.records };

/** Örnek kayıtlar uygulamanın listesindeki sırayla, başlık ve kullanıcı adıyla (src/app/recordView.ts). */
const uygulamaninSirasi = sortRecords(
  ornek.records.map(({ id, hlc, payload }) => ({ id, hlc, deleted: false, payload: normalizeParolaPayload(payload), metadata: payload.metadata })),
).map((record) => `${recordTitle(record)}|${record.payload?.data.kullaniciAdi}`);

let acici: Acici;
beforeAll(() => {
  acici = aciciMantigi();
});

const kodu = async (sonuc: Promise<unknown>): Promise<string | undefined> =>
  sonuc.then(
    () => undefined,
    (hata: { code?: string }) => hata.code,
  );

const ekrandaki = (kayitlar: unknown) => acici.sortEntries(acici.entriesOf(kayitlar)).map((entry) => `${entry.title}|${entry.username}`);

describe('Yedek açıcı: yedeği açma', () => {
  const acik: VaultApp[] = [];
  afterEach(async () => {
    await Promise.all(
      acik.splice(0).map(async (app) => {
        app.lock();
        if (app.getState().phase === 'locked') await app.updateSettings({ autoSync: false });
      }),
    );
  });

  it('uygulamanın aldığı yedek açılmalı: içerik uygulamanın açtığıyla aynı, kayıtlar uygulamanın listesindeki sırada', async () => {
    const test = testPlatform();
    // Tur yedeği alan cihazda ölçülür; açıcı onu başlıktan okur (burada kısa, 600 000 ayrı denenir)
    const app = new VaultApp(test.platform, { backupIterations: async () => 1_200 });
    acik.push(app);
    await app.start();
    await app.createVault("Deniz'in MacBook'u");
    await app.importRecords(ornek.records.map(({ id, payload }) => ({ id, ...payload })));
    const silinen = await app.saveRecord(kayit('Silinecek', 'deniz', 'silinen-parola', 'silinecek.ornek.com'));
    await app.deleteRecord(silinen);

    const yedek = await app.createBackup(PAROLA);
    const acilan = duz(await acici.openBackup(yedek.text, PAROLA));

    expect(acici.readHeader(yedek.text).iterations).toBe(1_200);
    expect(acilan).toEqual(duz(await openBackup(yedek.text, PAROLA)));
    expect(acilan.device.name).toBe("Deniz'in MacBook'u");
    expect(acilan.records.map((record) => (record as { id: string }).id).sort()).toEqual(ornek.records.map((record) => record.id).sort());
    expect(ekrandaki(acilan.records)).toEqual(uygulamaninSirasi);
    expect(JSON.stringify(acici.entriesOf(acilan.records))).not.toContain('silinen-parola');
  });

  it('600 000 turluk, uygulamadan bağımsız üretilmiş örnek yedek açılmalı; uygulama da aynısını açmalı', async () => {
    const acilan = duz(await acici.openBackup(ornekYedekDosyasi, ornek.password));

    expect(acici.readHeader(ornekYedekDosyasi).iterations).toBe(600_000);
    expect(acilan.createdAt).toBe(ornek.createdAt);
    expect(acilan.device).toEqual(ornek.device);
    expect(acilan.records).toEqual(ornek.records);
    expect(duz(await openBackup(ornekYedekDosyasi, ornek.password))).toEqual(acilan);
  }, 30_000);

  it('parola NFC’ye getirilmeli: başka bir klavyede NFD baytlarıyla yazılan parola da açmalı', async () => {
    const parola = 'Çağrı Işık şöyle düşün';
    const dosya = muhurle(ICERIK, parola);
    expect(parola.normalize('NFD')).not.toBe(parola);

    await expect(acici.openBackup(dosya, parola.normalize('NFD'))).resolves.toMatchObject({ createdAt: ICERIK.createdAt });
  });

  it('yanlış parola reddedilmeli', async () => {
    const dosya = muhurle(ICERIK, PAROLA);

    expect(await kodu(acici.openBackup(dosya, 'Çiçekli-Bahçe 2027!'))).toBe('parola');
    expect(await kodu(acici.openBackup(dosya, PAROLA.toLowerCase()))).toBe('parola');
    expect(await kodu(acici.openBackup(dosya, ''))).toBe('parola');
  });

  it('kurcalanan şifreli metin ve başlık parola hatası vermeli (AES-GCM ikisini ayırmaz, başlık AAD’dir)', async () => {
    const dosya = JSON.parse(muhurle(ICERIK, PAROLA));
    const ciphertext = Buffer.from(dosya.ciphertext, 'base64url');
    ciphertext[ciphertext.length - 1] ^= 0x01;
    const degisik = [
      { ...dosya, ciphertext: ciphertext.toString('base64url') },
      { ...dosya, iv: Buffer.alloc(12, 7).toString('base64url') },
      { ...dosya, kdf: { ...dosya.kdf, iterations: dosya.kdf.iterations + 1 } },
      { ...dosya, kdf: { ...dosya.kdf, salt: Buffer.alloc(16, 9).toString('base64url') } },
      // Başlığa sonradan eklenen alan da AAD'yi değiştirir
      { ...dosya, kdf: { ...dosya.kdf, eklenen: true } },
    ];

    for (const bozuk of degisik) expect(await kodu(acici.openBackup(JSON.stringify(bozuk), PAROLA)), JSON.stringify(bozuk.kdf)).toBe('parola');
  });

  it('bozuk dosya parola denenmeden reddedilmeli', async () => {
    const dosya = JSON.parse(muhurle(ICERIK, PAROLA));
    const degisik: Array<[string, unknown]> = [
      ['sürüm metin', { ...dosya, v: '1' }],
      ['sürüm 0', { ...dosya, v: 0 }],
      ['türetme ayarı yok', { ...dosya, kdf: undefined }],
      ['türetme ayarı liste', { ...dosya, kdf: [] }],
      ['türetmenin adı yok', { ...dosya, kdf: { ...dosya.kdf, name: undefined } }],
      ['tur 0', { ...dosya, kdf: { ...dosya.kdf, iterations: 0 } }],
      ['tur kesirli', { ...dosya, kdf: { ...dosya.kdf, iterations: 1000.5 } }],
      ['tur metin', { ...dosya, kdf: { ...dosya.kdf, iterations: '1000' } }],
      ['10 milyondan çok tur', { ...dosya, kdf: { ...dosya.kdf, iterations: 10_000_001 } }],
      ['tuz kısa', { ...dosya, kdf: { ...dosya.kdf, salt: Buffer.alloc(8).toString('base64url') } }],
      ['tuz base64url değil', { ...dosya, kdf: { ...dosya.kdf, salt: 'tuz+/=' } }],
      ['IV 16 bayt', { ...dosya, iv: Buffer.alloc(16).toString('base64url') }],
      ['IV yok', { ...dosya, iv: undefined }],
      ['şifreli metin boş', { ...dosya, ciphertext: '' }],
      ['şifreli metin etiketten kısa', { ...dosya, ciphertext: Buffer.alloc(16).toString('base64url') }],
      ['şifreli metnin uzunluğu base64 olamaz', { ...dosya, ciphertext: `${dosya.ciphertext}A`.slice(0, 4 * Math.floor(dosya.ciphertext.length / 4) + 1) }],
    ];

    for (const [ad, bozuk] of degisik) {
      expect(() => acici.readHeader(JSON.stringify(bozuk)), ad).toThrow();
      expect(await kodu(acici.openBackup(JSON.stringify(bozuk), PAROLA)), ad).toBe('bozuk');
    }
  });

  it('içeriği okunamayan yedek bozuk sayılmalı (doğru parolayla açılsa da)', async () => {
    expect(await kodu(acici.openBackup(muhurle('bu JSON değil', PAROLA), PAROLA))).toBe('bozuk');
    expect(await kodu(acici.openBackup(muhurle({ createdAt: 1 }, PAROLA), PAROLA))).toBe('bozuk');
    expect(await kodu(acici.openBackup(muhurle([1, 2, 3], PAROLA), PAROLA))).toBe('bozuk');
  });

  it('yedek olmayan dosya ve bilinmeyen biçim ayrı hata vermeli', async () => {
    const dosya = JSON.parse(muhurle(ICERIK, PAROLA));
    const yedekDegil = [
      '',
      'bu bir yedek değil',
      '[]',
      'null',
      JSON.stringify({ ...dosya, format: 'baska-bir-yedek' }),
      // v3'ün düz kayıt listesi (codeyzerpass_backup_….json)
      JSON.stringify([{ id: '1', data: { kullaniciAdi: 'deniz', sifre: 'x' }, metadata: { serviceName: 'GitHub' } }]),
    ];
    for (const kaynak of yedekDegil) expect(await kodu(acici.openBackup(kaynak, PAROLA)), kaynak).toBe('yedek-degil');

    expect(await kodu(acici.openBackup(JSON.stringify({ ...dosya, v: 2 }), PAROLA))).toBe('yeni-bicim');
    expect(await kodu(acici.openBackup(JSON.stringify({ ...dosya, kdf: { ...dosya.kdf, name: 'Argon2id' } }), PAROLA))).toBe('yeni-bicim');
  });

  it('biçim isteğe bağlı alanla genişlerse açılmalı: türetme ayarındaki alan AAD’ye girer, üstteki alan yok sayılır', async () => {
    const dosya = muhurle(ICERIK, PAROLA, { kdfEk: { gelecekAyar: 3 }, ustEk: { aciklama: 'sonraki sürümün alanı' } });

    const acilan = duz(await acici.openBackup(dosya, PAROLA));
    expect(acilan.records).toEqual(ornek.records);
    // Uygulama da aynı kuralla açar
    expect(duz(await openBackup(dosya, PAROLA))).toEqual(acilan);
  });
});

describe('Yedek açıcı: ekrandaki kayıtlar', () => {
  it('kayıtlar uygulamanın listesindeki sırada: başlığa göre Türkçe, sayılar sayı gibi, aynı başlıklılar geldiği sırayla', () => {
    const sirali = ekrandaki(ornek.records);

    expect(sirali).toEqual(uygulamaninSirasi);
    expect(sirali.slice(0, 5)).toEqual([
      'Ali\'nin "eski" e-postası|ali',
      'amazon|deniz@ornek.com',
      'Apple|deniz@icloud.example',
      'com.ornek.banka|deniz',
      'Çiçek Sepeti|deniz@ornek.com',
    ]);
    expect(sirali.filter((satir) => satir.startsWith('GitHub|'))).toEqual(['GitHub|deniz@ornek.com', 'GitHub|deniz@is.ornek.com']);
    expect(sirali.indexOf('Kargo 26|deniz')).toBeLessThan(sirali.indexOf('Kargo 104|+905551112233'));
    expect(sirali.indexOf('Işık Üniversitesi|deniz.yilmaz')).toBeLessThan(sirali.indexOf('İş Bankası|12345678'));
  });

  it('başlık: site adı, yoksa adresin alan adı, o da yoksa ilk bağlı uygulama', () => {
    const basliklar = acici.entriesOf([
      { id: 'a', hlc: 'x', payload: { data: {}, metadata: { serviceName: '  GitHub  ', url: 'github.com' } } },
      { id: 'b', hlc: 'x', payload: { data: {}, metadata: { serviceName: ' ', url: 'https://www.ornek.com.tr/giris?x=1' } } },
      { id: 'c', hlc: 'x', payload: { data: {}, metadata: { url: 'giris.ornek.com:8443' } } },
      { id: 'd', hlc: 'x', payload: { data: {}, metadata: { android: ' ', androidApps: ['com.ornek.ikinci', 'com.ornek.ikinci'] } } },
      { id: 'e', hlc: 'x', payload: { data: {}, metadata: {} } },
    ]).map((entry) => entry.title);

    expect(basliklar).toEqual(['GitHub', 'ornek.com.tr', 'giris.ornek.com', 'com.ornek.ikinci', '']);
  });

  it('önceki sürümün parolası (sifre) okunmalı; silinmiş ve içeriksiz kayıt atılmalı', () => {
    const girdiler = acici.entriesOf([
      { id: 'eski', hlc: 'x', payload: { data: { kullaniciAdi: 'deniz', sifre: 'v3' }, metadata: { serviceName: 'Eski' } } },
      { id: 'yeni', hlc: 'x', payload: { data: { kullaniciAdi: 'deniz', parola: 'v4', sifre: 'v3' }, metadata: { serviceName: 'Yeni' } } },
      { id: 'silinmis', hlc: 'x', deleted: true, payload: { data: { parola: 'x' }, metadata: {} } },
      { id: 'icerik-yok', hlc: 'x', deleted: false },
      null,
      'kayıt değil',
    ]);

    expect(duz(girdiler).map(({ id, password }) => [id, password])).toEqual([
      ['eski', 'v3'],
      ['yeni', 'v4'],
    ]);
  });

  it('kaydın gösterilen alanları; not satırlarıyla, geçiş anahtarından yalnız site ve kullanıcı, bilinmeyen alanlar yok', () => {
    const girdiler = duz(acici.entriesOf(ornek.records));
    const github = girdiler.find((entry) => entry.username === 'deniz@ornek.com' && entry.title === 'GitHub');
    const banka = girdiler.find((entry) => entry.title === 'com.ornek.banka');
    const gecis = girdiler.find((entry) => entry.passkey);

    expect(github).toEqual({
      id: '0c4b1f2e-6a1d-4e7b-9c3a-000000000001',
      title: 'GitHub',
      url: 'https://github.com/login',
      username: 'deniz@ornek.com',
      password: 'Tz9#vQ2!"pL,4',
      otpauth: 'otpauth://totp/GitHub:deniz%40ornek.com?secret=JBSWY3DPEHPK3PXP&issuer=GitHub',
      androidApps: [],
      passkey: null,
      note: 'Kurtarma kodları:\n1a2b-3c4d\n5e6f-7a8b',
      lastUpdated: '2026-11-01T09:00:00.000Z',
    });
    // Notsuz kayıtta boş
    expect(banka?.note).toBe('');
    expect(banka?.androidApps).toEqual(['com.ornek.banka', 'com.ornek.banka.kurumsal']);
    expect(gecis?.passkey).toEqual({ site: 'whatsapp.com', user: '+90 555 111 22 33' });
    const tumu = JSON.stringify(girdiler);
    for (const gizli of ['T1JORUstT1pFTC1BTkFIVEFSLUdPU1RFUklMTUVa', 'b3JuZWstZ2VjaXMtYW5haHRhcmk', 'bilinmeyen gizli alan', 'favicon', 'androidCerts']) {
      expect(tumu).not.toContain(gizli);
    }
  });
});

describe('Yedek açıcı: doğrulama kodları', () => {
  // RFC 6238 Ek B: 8 haneli kodlar, 30 saniye
  const RFC = new TextEncoder();
  const anahtarlar = {
    SHA1: bytesToBase32(RFC.encode('12345678901234567890')),
    SHA256: bytesToBase32(RFC.encode('12345678901234567890123456789012')),
    SHA512: bytesToBase32(RFC.encode('1234567890123456789012345678901234567890123456789012345678901234')),
  };
  const vektorler: Array<[number, string, string, string]> = [
    [59, '94287082', '46119246', '90693936'],
    [1111111109, '07081804', '68084774', '25091201'],
    [1111111111, '14050471', '67062674', '99943326'],
    [1234567890, '89005924', '91819424', '93441116'],
    [2000000000, '69279037', '90698825', '38618901'],
    [20000000000, '65353130', '77737706', '47863826'],
  ];

  it('RFC 6238’in test vektörleri (SHA1, SHA256, SHA512; 8 hane)', async () => {
    for (const [saniye, ...kodlar] of vektorler) {
      for (const [sira, algoritma] of (['SHA1', 'SHA256', 'SHA512'] as const).entries()) {
        const ayarlar = acici.parseTotp(`otpauth://totp/RFC:test?secret=${anahtarlar[algoritma]}&algorithm=${algoritma}&digits=8`);
        expect(ayarlar, algoritma).not.toBeNull();
        expect((await acici.totpCode(ayarlar!, saniye * 1000)).code, `${algoritma} ${saniye}`).toBe(kodlar[sira]);
      }
    }
  });

  it('kod ve kalan süre uygulamanınkiyle aynı olmalı (src/core/otp.ts)', async () => {
    const baglantilar = ornek.records.map((record) => record.payload.data.otp).filter((otp): otp is string => Boolean(otp));
    expect(baglantilar).toHaveLength(2);

    for (const baglanti of baglantilar) {
      for (const an of [1_793_492_340_000, 1_793_492_359_999, 1_793_492_360_000, Date.now()]) {
        const uygulamanin = await totp(parseOtpAuth(baglanti), an);
        const acicinin = await acici.totpCode(acici.parseTotp(baglanti)!, an);
        expect(acicinin.code, `${baglanti} ${an}`).toBe(uygulamanin.code);
        expect(acicinin.remaining).toBe(Math.ceil((uygulamanin.expiresAt - an) / 1000));
      }
    }
  });

  it('kurulum anahtarı büyük harfle, boşluksuz gösterilmeli; ayarlar bağlantıdan okunmalı', () => {
    const ayarlar = duz(acici.parseTotp('otpauth://totp/%C3%96rnek:deniz?secret=jbsw%20y3dp-ehpk%203pxp&issuer=%C3%96rnek&algorithm=sha-256&digits=7&period=45'));

    expect(ayarlar).toMatchObject({ secretText: 'JBSWY3DPEHPK3PXP', hash: 'SHA-256', digits: 7, period: 45 });
  });

  it('zamana dayalı olmayan ya da okunamayan bağlantının kodu hesaplanmamalı', () => {
    for (const baglanti of [
      'otpauth://hotp/Ornek:deniz?secret=JBSWY3DPEHPK3PXP&counter=1',
      'otpauth://totp/Ornek:deniz?secret=JBSWY3DPEHPK3PXP&algorithm=MD5',
      'otpauth://totp/Ornek:deniz?secret=JBSWY3DPEHPK3PXP&digits=9',
      'otpauth://totp/Ornek:deniz?secret=JBSWY3DPEHPK3PXP&period=0',
      'otpauth://totp/Ornek:deniz?secret=',
      'otpauth://totp/Ornek:deniz?secret=JBSW1Y3DP',
      'otpauth://totp/Ornek:deniz?secret=A',
      'https://ornek.com/?secret=JBSWY3DPEHPK3PXP',
      '',
    ]) {
      expect(acici.parseTotp(baglanti), baglanti).toBeNull();
    }
  });
});

describe('Yedek açıcı: tek dosya, ağsız, dışarı yazmaz, MIT', () => {
  const html = aciciHtml();
  /** Betik ve stil gövdeleri çıkarılmış sayfa: etiketler ve nitelikleri. */
  const iskelet = html.replace(/<(script|style)\b([^>]*)>[\s\S]*?<\/\1>/g, '<$1$2></$1>').replace(/<!--[\s\S]*?-->/g, '');
  /** Betiklerin kodu (sayfadaki metinler TEXTS'te; yasak arayüz adları kodda aranır). */
  const betikler = ogeler(html, 'script').map((oge) => oge.metin).join('\n');

  it('ağa istek atacak hiçbir arayüz ve dış adres olmamalı', () => {
    for (const yasak of [
      /\bfetch\s*\(/,
      /XMLHttpRequest/,
      /WebSocket/,
      /EventSource/,
      /sendBeacon/,
      /importScripts/,
      /\bimport\s*\(/,
      /\bWorker\s*\(/,
      /RTCPeerConnection/,
      /serviceWorker/,
      /window\.open\s*\(/,
      /location\.(href|assign|replace)/,
    ]) {
      expect(html, String(yasak)).not.toMatch(yasak);
    }
    // Stil de bir şey yüklemez: ne url() ne @import
    for (const stil of ogeler(html, 'style')) expect(stil.metin).not.toMatch(/url\s*\(|@import/i);
    // Tek adres SVG'nin ad alanı (bir istek değil, simgenin XML kimliği); şemasız kayıt adresine eklenen "https://" bir
    // sunucu adı taşımaz (alan adını okumak içindir)
    expect([...new Set(html.match(/https?:\/\/[A-Za-z0-9][^\s'"<>)`]*/g))]).toEqual(['http://www.w3.org/2000/svg']);
  });

  it('dışarı hiçbir şey yazmamalı: indirme, dosya, pano, tarayıcının depoları ve yazdırma arayüzü yok', () => {
    for (const yasak of [
      /\bdownload\b/i,
      /createObjectURL/,
      /\bBlob\b/,
      /\bFile(Reader|System)\b/,
      /show(Save|Open|Directory)FilePicker|showDirectoryPicker/,
      /msSave(Or)?(Open)?Blob/,
      /navigator\s*\.\s*clipboard/,
      /execCommand/,
      /\b(local|session)Storage\b/,
      /\bindexedDB\b/,
      /document\s*\.\s*cookie/,
      /\bcaches\b/,
      /\.print\s*\(/,
      /createElement\(\s*['"]a['"]\s*\)/,
    ]) {
      expect(betikler, String(yasak)).not.toMatch(yasak);
    }
    // Sayfada bağlantı (ve onunla indirme) yok
    expect(iskelet).not.toMatch(/<a\b/i);
    // Kayıtlar yazdırılan sayfaya girmez
    const stil = ogeler(html, 'style')[0].metin;
    expect(stil).toMatch(/@media print\s*\{\s*#sonuc\s*\{\s*display:\s*none !important;/);
  });

  it('dış kaynak yüklenmemeli: src niteliği, çerçeve ve görüntü yok, tek bağlantı veri adresindeki simge', () => {
    expect(iskelet).not.toMatch(/\s(src|srcset|action|formaction|background|poster|data)\s*=/i);
    expect(iskelet).not.toMatch(/<(img|iframe|frame|object|embed|audio|video|source|track|picture|base)\b/i);
    const baglantilar = iskelet.match(/<link\b[^>]*>/g) ?? [];
    expect(baglantilar).toHaveLength(1);
    expect(baglantilar[0]).toMatch(/^<link rel="icon" href="data:image\/svg\+xml,/);
  });

  it('içerik güvenliği politikası hiçbir yüklemeye ve bağlantıya izin vermemeli; yalnız sayfanın kendi betikleri ve stili', () => {
    const politika = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(html)?.[1];
    expect(politika).toBeDefined();
    const yonergeler = Object.fromEntries(
      politika!.split(';').map((yonerge) => {
        const [ad, ...degerler] = yonerge.trim().split(/\s+/);
        return [ad, degerler.join(' ')];
      }),
    );
    const betikOgeleri = ogeler(html, 'script');
    const stiller = ogeler(html, 'style');

    expect(betikOgeleri.map((oge) => /\bid="(\w+)"/.exec(oge.nitelikler)?.[1])).toEqual(['mantik', 'arayuz']);
    expect(yonergeler).toEqual({
      'default-src': "'none'",
      'script-src': betikOgeleri.map((oge) => ozet(oge.metin)).join(' '),
      'style-src': stiller.map((oge) => ozet(oge.metin)).join(' '),
      'img-src': 'data:',
      'base-uri': "'none'",
      'form-action': "'none'",
    });
    expect(politika).not.toMatch(/unsafe|https?:|\*/);
    // Politika betiklerden, stilden ve simgeden önce gelir: onlar daha okunmadan geçerlidir
    const yer = html.indexOf('http-equiv="Content-Security-Policy"');
    for (const oge of ['<style', '<script', '<link']) expect(yer, oge).toBeLessThan(html.indexOf(oge));
  });

  it('satır içi olay niteliği ve stil niteliği olmamalı (politika onları zaten çalıştırmaz)', () => {
    expect(iskelet).not.toMatch(/<[^>]*\son[a-z]+\s*=/i);
    expect(iskelet).not.toMatch(/<[^>]*\sstyle\s*=/i);
  });

  it('değerler sayfaya HTML olarak girmemeli', () => {
    expect(html).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\s*\(|new Function/);
  });

  it('MIT lisansının metni sayfada ve klasördeki LICENSE’ta aynı olmalı', () => {
    const lisans = readFileSync(new URL('LICENSE', ACICI), 'utf8').trim();

    expect(lisans).toMatch(/^MIT License\n\nCopyright \(c\) 2026 Abdullah Oğuz Tanrıkulu\n/);
    expect(html).toContain(lisans);
  });

  it('mantık betiği ağ, dosya ve depo arayüzü olmayan ortamda çalışmalı', async () => {
    // aciciMantigi() fetch, XMLHttpRequest, WebSocket, Blob, document, navigator ve depoları vermez: açma orada çalışır
    const acilan: AcilanYedek = await acici.openBackup(muhurle(ICERIK, PAROLA), PAROLA);
    expect(ekrandaki(acilan.records)).toEqual(uygulamaninSirasi);
  });
});
