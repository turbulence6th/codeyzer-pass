// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { encode } from 'uqr';
import { DeviceIdentity } from '@/core/crypto/DeviceIdentity';
import { openEnvelope, sealEnvelope } from '@/core/crypto/envelope';
import { randomBytes } from '@/core/crypto/primitives';
import { base64UrlToBytes, bytesToBase64Url, bytesToUtf8, utf8ToBytes } from '@/core/encoding';
import { PairingError } from '@/core/errors';
import {
  JoinerCode,
  PairingSession,
  createPairingHello,
  createPairingRequest,
  matchesPairingAdvertisement,
  openPairingHelloReply,
  parseInvitation,
  parseJoinerCode,
  safetyCode,
} from '@/core/pairing';
import type { DevicePublicInfo } from '@/core/types';
import { BASLANGIC_MS, cihazOlustur, ozet, senkronize, parolaKaydi } from './coreTestHelpers';

/** İlk sürümlerin QR biçimi: önek + JSON. */
const QR_ONEKI = 'codeyzer-pair:';

/**
 * İnceleme bulgusu H19'un saldırısı, gerçek anahtarlarla. QR'ı gören biri telefonun ilanından onun anahtarını öğrenir,
 * telefonun sayı olmadan göstereceği 6 haneli kodu hesaplar ve aynı kodu veren bir anahtar öğütür: bu üçlü böyle bulundu
 * (Node'un crypto'suyla, on çekirdekte 9 saniye; bir kez). Bilgisayar QR'ı gösteren yeni cihaz, telefon onu okutan.
 */
const OGUTULMUS: Record<'bilgisayar' | 'telefon' | 'saldirgan', DevicePublicInfo> = {
  bilgisayar: {
    deviceId: '5PYbR259ztxFzVoB4esAYQ',
    name: 'Masaüstü',
    platform: 'windows',
    ecdhPublicKey: 'BBrEOZlS0ueVezwQlT06QYxL5XIbie_aQh30jS1t2HB6J1ELaQ_MEs9_6s-rMUtRp2gS2EMagF-1iK3xARXgeow',
    signingPublicKey: 'BKnXzJF6jYoxw_P2KdlXfc-iPbbvdh6q81PzgLCRNcRl76qOjZ1z05vs8HbAta7hFGPpDQuVd6AgHRHmGaf636o',
  },
  telefon: {
    deviceId: 'vfEpHaoxqEl1oBNDRj_Haw',
    name: 'iPhone',
    platform: 'ios',
    ecdhPublicKey: 'BOO3U2Y5_c33MXpsl58H97NLFwwbBHzz2uih2iUCFlcNdJdpcg0G8cUW_FmO6fM1l8ImAW7H6TXvze7grTJI7bM',
    signingPublicKey: 'BKqxiNTOyEKnUh8BTZmasOSInciAT8NWdrkReFkY3RsgpKCjfx-PXMJFWxuB-ZP6jlu9iR6VqvmMBsIHPuVW8gw',
  },
  saldirgan: {
    deviceId: 'F8VhUds9e0FnbmbSuosE5w',
    name: 'iPhone',
    platform: 'ios',
    ecdhPublicKey: 'BGADfXMbXBMBbi_FdGT-dZQmBt4gcrLlVap52zHKY7b8L6TeW8WyT6DU-xt0iHzj4BY8yrKyLAaXh2CY2kDm_uo',
    signingPublicKey: 'BMTbwkdJkCB68bus1_A1SSWpYFExlTJhs241LDZ0NedvCppzNv-Ip3pw9BimhNEqAP6b-ik5gzfzwuy3hQ3CZkM',
  },
};

const rakamdanBayta = (rakamlar: string): Uint8Array => {
  let hex = BigInt(rakamlar).toString(16);
  if (hex.length % 2) hex = '0' + hex;
  return Uint8Array.from(hex.match(/../g)!, (cift) => parseInt(cift, 16));
};
const bayttanRakama = (bytes: Uint8Array): string =>
  BigInt('0x' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')).toString(10);

describe('Pairing - QR ile güvenli eşleştirme', () => {
  let mac: DeviceIdentity;
  let iphone: DeviceIdentity;
  let android: DeviceIdentity;
  let windows: DeviceIdentity;
  let simdi: number;
  const saat = { now: () => simdi };

  beforeAll(async () => {
    mac = (await DeviceIdentity.create('MacBook-Deniz', 'macos')).identity;
    iphone = (await DeviceIdentity.create('iPhone-Deniz', 'ios')).identity;
    android = (await DeviceIdentity.create('Android-Deniz', 'android')).identity;
    windows = (await DeviceIdentity.create('Masaüstü-Deniz', 'windows')).identity;
  });

  beforeEach(() => {
    simdi = BASLANGIC_MS;
  });

  describe('QR kodu', () => {
    it('ayrıştırılıp doğrulanabilmeli', async () => {
      const oturum = PairingSession.create(mac, saat);

      const davet = await parseInvitation(oturum.qrPayload, saat);

      expect(davet.device).toEqual(mac.publicInfo);
      expect(davet.expiresAt).toBe(oturum.expiresAt);
    });

    it('sadece rakamdan oluşmalı ve seyrek bir QR\'a sığmalı', () => {
      const qr = PairingSession.create(mac, saat).qrPayload;

      expect(qr).toMatch(/^\d+$/);
      // Eski JSON biçimi aynı cihazla 16. sürüme (81 modül) çıkıyordu
      expect(encode(qr, { ecc: 'M' }).version).toBeLessThanOrEqual(8);
    });

    it('Türkçe harfli ve emojili cihaz adını aynen taşımalı', async () => {
      const telefon = (await DeviceIdentity.create('Deniz’in iPhone’u 📱', 'ios')).identity;

      const davet = await parseInvitation(PairingSession.create(telefon, saat).qrPayload, saat);

      expect(davet.device).toEqual(telefon.publicInfo);
    });

    it('satırlara bölünerek yapıştırılan kodu da okumalı', async () => {
      const oturum = PairingSession.create(mac, saat);
      const bolunmus = ` ${oturum.qrPayload.replace(/(.{60})/g, '$1\n')} `;

      const davet = await parseInvitation(bolunmus, saat);

      expect(davet.device).toEqual(mac.publicInfo);
    });

    it('eski biçimdeki (JSON) kodu da okumalı ve eşleşme yürümeli', async () => {
      const oturum = PairingSession.create(mac, saat);
      const yeni = await parseInvitation(oturum.qrPayload, saat);
      const eski = QR_ONEKI + bytesToBase64Url(utf8ToBytes(JSON.stringify(yeni)));

      const davet = await parseInvitation(eski, saat);
      const yeniCihaz = await oturum.acceptRequest(await createPairingRequest(iphone, davet));

      expect(davet).toEqual(yeni);
      expect(yeniCihaz).toEqual(iphone.publicInfo);
    });

    it('süresi dolmuşsa reddedilmeli', async () => {
      const oturum = PairingSession.create(mac, { ...saat, ttlMs: 1_000 });

      simdi += 2_000;

      await expect(parseInvitation(oturum.qrPayload, saat)).rejects.toThrow(PairingError);
    });

    it('bozuksa reddedilmeli', async () => {
      const qr = PairingSession.create(mac, saat).qrPayload;
      const baytlar = rakamdanBayta(qr);
      const baskaBicim = Uint8Array.from(baytlar);
      baskaBicim[0] = 3;
      const bilinmeyenPlatform = Uint8Array.from(baytlar);
      bilinmeyenPlatform[1 + 33 + 33 + 32 + 4] = 9;
      for (const bozuk of [
        'merhaba',
        `${QR_ONEKI}bozuk!!`,
        QR_ONEKI + bytesToBase64Url(utf8ToBytes('{"v":1}')),
        '',
        '0' + qr,
        qr + 'a',
        '9'.repeat(900),
        bayttanRakama(baytlar.subarray(0, 90)),
        bayttanRakama(baskaBicim),
        bayttanRakama(bilinmeyenPlatform),
      ]) {
        await expect(parseInvitation(bozuk, saat)).rejects.toThrow(PairingError);
      }
    });

    it('anahtarı eğri üzerinde değilse reddedilmeli', async () => {
      const baytlar = rakamdanBayta(PairingSession.create(mac, saat).qrPayload);
      // x = 1 P-256 eğrisinde değil
      baytlar.set([0x02, ...new Uint8Array(31), 1], 1);

      await expect(parseInvitation(bayttanRakama(baytlar), saat)).rejects.toThrow(PairingError);
    });

    it('eski biçimde içindeki cihaz bilgisi değiştirilmişse reddedilmeli', async () => {
      const oturum = PairingSession.create(mac, saat);
      const davet = JSON.parse(JSON.stringify(await parseInvitation(oturum.qrPayload, saat)));
      davet.device.ecdhPublicKey = android.publicInfo.ecdhPublicKey;

      const bozuk = QR_ONEKI + bytesToBase64Url(utf8ToBytes(JSON.stringify(davet)));

      await expect(parseInvitation(bozuk, saat)).rejects.toThrow(PairingError);
    });
  });

  describe('Eşleştirme isteği', () => {
    it('QR sahibi tarafından doğrulanmalı ve yeni cihazın bilgisini vermeli', async () => {
      // Arrange
      const oturum = PairingSession.create(mac, saat);
      const davet = await parseInvitation(oturum.qrPayload, saat);

      // Act
      const istek = await createPairingRequest(iphone, davet);
      const yeniCihaz = await oturum.acceptRequest(JSON.parse(JSON.stringify(istek)));

      // Assert
      expect(yeniCihaz).toEqual(iphone.publicInfo);
    });

    it('QR sırrını bilmeyen cihazın isteği reddedilmeli ve oturum tükenmemeli', async () => {
      const oturum = PairingSession.create(mac, saat);
      const davet = await parseInvitation(oturum.qrPayload, saat);
      const sahteDavet = { ...davet, secret: bytesToBase64Url(randomBytes(32)) };

      await expect(oturum.acceptRequest(await createPairingRequest(android, sahteDavet))).rejects.toThrow(
        PairingError
      );
      expect(await oturum.acceptRequest(await createPairingRequest(iphone, davet))).toEqual(iphone.publicInfo);
    });

    it('oturum tek kullanımlık olmalı', async () => {
      const oturum = PairingSession.create(mac, saat);
      const davet = await parseInvitation(oturum.qrPayload, saat);
      await oturum.acceptRequest(await createPairingRequest(iphone, davet));

      await expect(oturum.acceptRequest(await createPairingRequest(android, davet))).rejects.toThrow(PairingError);
    });

    it('aynı anda gelen iki geçerli istekten sadece biri kabul edilmeli', async () => {
      // QR'ı gören bir saldırgan, gerçek cihazla aynı anda istek gönderiyor
      const oturum = PairingSession.create(mac, saat);
      const davet = await parseInvitation(oturum.qrPayload, saat);
      const [gercek, saldirgan] = await Promise.all([
        createPairingRequest(iphone, davet),
        createPairingRequest(android, davet),
      ]);

      const sonuclar = await Promise.allSettled([oturum.acceptRequest(gercek), oturum.acceptRequest(saldirgan)]);

      expect(sonuclar.filter((s) => s.status === 'fulfilled')).toHaveLength(1);
      expect(sonuclar.filter((s) => s.status === 'rejected')).toHaveLength(1);
    });

    it('süresi dolan oturum isteği reddetmeli', async () => {
      const oturum = PairingSession.create(mac, { ...saat, ttlMs: 1_000 });
      const davet = await parseInvitation(oturum.qrPayload, saat);
      const istek = await createPairingRequest(iphone, davet);

      simdi += 2_000;

      await expect(oturum.acceptRequest(istek)).rejects.toThrow(PairingError);
    });

    it('başka bir cihaza mühürlenmiş istek reddedilmeli', async () => {
      const oturum = PairingSession.create(mac, saat);
      const baskaDavet = await parseInvitation(PairingSession.create(android, saat).qrPayload, saat);

      await expect(oturum.acceptRequest(await createPairingRequest(iphone, baskaDavet))).rejects.toThrow(
        PairingError
      );
    });

    it('bugünkü yönde selam olmamalı: selam reddedilir, istek bugünkü gibi sayı olmadan kabul edilir', async () => {
      // Yeni cihaz QR sahibinin anahtarını QR'dan bilir; selam ters yönün işidir (inceleme bulgusu H19)
      const oturum = PairingSession.create(mac, saat);
      const davet = await parseInvitation(oturum.qrPayload, saat);

      await expect(oturum.receive((await createPairingHello(iphone, davet)).envelope)).rejects.toThrow(PairingError);
      expect(await oturum.receive(await createPairingRequest(iphone, davet))).toEqual({
        type: 'request',
        joiner: iphone.publicInfo,
        code: await safetyCode(mac.publicInfo, iphone.publicInfo),
      });
    });
  });

  describe('mDNS ve güvenlik kodu', () => {
    it('yeni cihaz QR sahibini mDNS ilanından IP girmeden tanıyabilmeli', async () => {
      const oturum = PairingSession.create(mac, saat);
      const davet = await parseInvitation(oturum.qrPayload, saat);
      const baskaDavet = await parseInvitation(PairingSession.create(mac, saat).qrPayload, saat);

      const txt = await oturum.advertisementTxt();

      expect(await matchesPairingAdvertisement(davet, txt)).toBe(true);
      expect(await matchesPairingAdvertisement(baskaDavet, txt)).toBe(false);
      expect(JSON.stringify(txt)).not.toContain(davet.secret);
      expect(JSON.stringify(txt)).not.toContain(mac.deviceId);
    });

    it('güvenlik kodu iki tarafta aynı, farklı eşlerde farklı olmalı', async () => {
      const kod = await safetyCode(mac.publicInfo, iphone.publicInfo);

      expect(kod).toMatch(/^\d{6}$/);
      expect(await safetyCode(iphone.publicInfo, mac.publicInfo)).toBe(kod);
      expect(await safetyCode(mac.publicInfo, android.publicInfo)).not.toBe(kod);
    });

    it('sayı verilmezse kod bugünkü yönün kodu olarak kalmalı (sabit örnek)', async () => {
      // Sayı yalnız ters yönde girer: bugünkü yönde iki sürüm aynı kodu gösterir
      expect(await safetyCode(OGUTULMUS.telefon, OGUTULMUS.bilgisayar)).toBe('973575');
    });
  });

  describe('Ters yön: kamerası olmayan yeni cihaz QR gösterir, kasası açık cihaz okur', () => {
    it('yeni cihazın QR\'ı ayrıştırılmalı; iki yönün kodu birbirine karışmamalı', async () => {
      const kod = JoinerCode.create(windows, saat);

      const okunan = await parseJoinerCode(kod.qrPayload, saat);

      expect(okunan.device).toEqual(windows.publicInfo);
      expect(okunan.expiresAt).toBe(kod.expiresAt);
      expect(kod.qrPayload).toMatch(/^\d+$/);
      expect(encode(kod.qrPayload, { ecc: 'M' }).version).toBeLessThanOrEqual(8);
      await expect(parseInvitation(kod.qrPayload, saat)).rejects.toThrow(/yeni bir cihazın kodu/);
      await expect(parseJoinerCode(PairingSession.create(iphone, saat).qrPayload, saat)).rejects.toThrow(/kasası açık bir cihazın kodu/);
    });

    it('süresi dolan kod okutulamamalı', async () => {
      const kod = JoinerCode.create(windows, saat);
      simdi = kod.expiresAt + 1;

      await expect(parseJoinerCode(kod.qrPayload, saat)).rejects.toThrow(PairingError);
    });

    it('okutan cihazın açık bilgisi ilanda şifreli durmalı, sadece QR\'ın sahibi çözebilmeli', async () => {
      const kod = JoinerCode.create(windows, saat);
      const oturum = PairingSession.forJoiner(iphone, await parseJoinerCode(kod.qrPayload, saat), saat);

      const txt = await oturum.advertisementTxt();
      const davet = await kod.readAdvertisement(txt);

      expect(davet?.device).toEqual(iphone.publicInfo);
      const ilan = JSON.stringify(txt);
      expect(ilan).not.toContain(iphone.deviceId);
      expect(ilan).not.toContain(iphone.publicInfo.ecdhPublicKey);
      expect(ilan).not.toContain('iPhone');
      expect(ilan).not.toContain(davet?.secret);
      // Başka bir yeni cihazın kodu bu ilanı tanımaz; değiştirilmiş ilan çözülmez
      expect(await JoinerCode.create(android, saat).readAdvertisement(txt)).toBeUndefined();
      const bozuk = { ...txt, o0: txt.o0.slice(0, -2) + (txt.o0.endsWith('AA') ? 'BB' : 'AA') };
      expect(await kod.readAdvertisement(bozuk)).toBeUndefined();
      // Bugünkü yönün ilanında (şifreli bilgi yok) ters yön bir şey bulamaz
      expect(await kod.readAdvertisement(await PairingSession.create(iphone, saat).advertisementTxt())).toBeUndefined();
    });

    it('ilan eşleştirme süresince aynı kalmalı: ağ katmanları aynı ilanı yeniden yayınlamaz', async () => {
      const kod = JoinerCode.create(windows, saat);
      const tersYon = PairingSession.forJoiner(iphone, await parseJoinerCode(kod.qrPayload, saat), saat);
      const bugunku = PairingSession.create(mac, saat);

      expect(JSON.stringify(await tersYon.advertisementTxt())).toBe(JSON.stringify(await tersYon.advertisementTxt()));
      expect(JSON.stringify(await bugunku.advertisementTxt())).toBe(JSON.stringify(await bugunku.advertisementTxt()));
      expect((await kod.readAdvertisement(await tersYon.advertisementTxt()))?.device).toEqual(iphone.publicInfo);
    });

    it('uzun adlı cihazın bilgisi TXT dizesinin sınırına (255 bayt) sığacak parçalara bölünmeli', async () => {
      const uzunAd = (await DeviceIdentity.create('Ğğüşiöç Ğğüşiöç Ğğüşiöç Ğğüşiöç Ğğüşi😀', 'ios')).identity;
      const kod = JoinerCode.create(windows, saat);
      const txt = await PairingSession.forJoiner(uzunAd, await parseJoinerCode(kod.qrPayload, saat), saat).advertisementTxt();

      expect(Object.keys(txt).filter((anahtar) => anahtar.startsWith('o')).length).toBeGreaterThan(1);
      for (const [anahtar, deger] of Object.entries(txt)) {
        expect(utf8ToBytes(`${anahtar}=${deger}`).length).toBeLessThanOrEqual(255);
      }
      expect((await kod.readAdvertisement(txt))?.device.name).toBe(uzunAd.publicInfo.name);
    });

    /** Windows QR gösterir, iPhone okur; Windows iPhone'un ilanından teklifini çözer. */
    async function tersYon() {
      const kod = JoinerCode.create(windows, saat);
      const okunan = await parseJoinerCode(kod.qrPayload, saat);
      const oturum = PairingSession.forJoiner(iphone, okunan, saat);
      const davet = await kod.readAdvertisement(await oturum.advertisementTxt());
      if (!davet) throw new Error('İlan çözülemedi');
      return { kod, okunan, oturum, davet };
    }

    it('selam gidiş-dönüş: okutan cihaz sayıyı alıp cevap vermeli, yeni cihaz cevabı teklif sahibinin anahtarıyla doğrulamalı', async () => {
      const { oturum, davet } = await tersYon();

      const selam = await createPairingHello(windows, davet);
      const alinan = await oturum.receive(JSON.parse(JSON.stringify(selam.envelope)));
      if (alinan.type !== 'hello') throw new Error('Selam kabul edilmedi');

      expect(alinan.joiner).toEqual(windows.publicInfo);
      expect(alinan.nonce).toBe(selam.nonce);
      expect(base64UrlToBytes(selam.nonce)).toHaveLength(16);
      // Sayı zarfın içinde: ağı dinleyen görmez
      expect(JSON.stringify(selam.envelope)).not.toContain(selam.nonce);
      await expect(openPairingHelloReply(windows, davet, selam, JSON.parse(JSON.stringify(alinan.reply)))).resolves.toEqual({ inviter: iphone.publicInfo });
    });

    it('selamın cevabı yalnız teklif sahibinden ve aynı sayıyla geçerli olmalı; cevap yoksa kod gösterilmez', async () => {
      const { oturum, davet } = await tersYon();
      const selam = await createPairingHello(windows, davet);
      const alinan = await oturum.receive(selam.envelope);
      if (alinan.type !== 'hello') throw new Error('Selam kabul edilmedi');

      // Her selam yeni bir sayı taşır; cevap başka sayıyla gelen selama uymaz
      const baskaSelam = await createPairingHello(windows, davet);
      expect(baskaSelam.nonce).not.toBe(selam.nonce);
      await expect(openPairingHelloReply(windows, davet, baskaSelam, alinan.reply)).rejects.toThrow(PairingError);
      // Teklif sahibinden başkasının mühürlediği cevap, yanlış türde ileti ve cevapsızlık reddedilir
      const sahteCevap = await sealEnvelope(android, windows.publicInfo, utf8ToBytes(JSON.stringify({ type: 'pair-hello-reply', nonce: selam.nonce })));
      await expect(openPairingHelloReply(windows, davet, selam, sahteCevap)).rejects.toThrow(PairingError);
      const yanlisTur = await sealEnvelope(iphone, windows.publicInfo, utf8ToBytes(JSON.stringify({ type: 'pair-hello', nonce: selam.nonce })));
      await expect(openPairingHelloReply(windows, davet, selam, yanlisTur)).rejects.toThrow(PairingError);
      await expect(openPairingHelloReply(windows, davet, selam, null)).rejects.toThrow(/Kodu okutan cihaz doğrulanamadı/);
    });

    it('iki tarafın güvenlik kodu selamın sayısıyla aynı olmalı', async () => {
      const { okunan, oturum, davet } = await tersYon();
      const selam = await createPairingHello(windows, davet);
      const alinan = await oturum.receive(selam.envelope);
      if (alinan.type !== 'hello') throw new Error('Selam kabul edilmedi');

      const bilgisayarda = await safetyCode(windows.publicInfo, davet.device, selam.nonce);
      const telefonda = await safetyCode(iphone.publicInfo, okunan.device, alinan.nonce);
      // Oturum kodu kendisi hesaplar ve selamla birlikte verir (telefon onu gösterir)
      expect(alinan.code).toBe(telefonda);

      expect(bilgisayarda).toMatch(/^\d{6}$/);
      expect(bilgisayarda).toBe(telefonda);
    });

    it('güvenlik kodu selamın sayısına bağlı olmalı: saldırganın önceden öğüttüğü anahtar tutmamalı (inceleme bulgusu H19)', async () => {
      const { bilgisayar, telefon, saldirgan } = OGUTULMUS;
      for (const cihaz of [bilgisayar, telefon, saldirgan]) {
        expect(await DeviceIdentity.verifyPublicInfo(cihaz)).toBe(true);
      }
      // Sayı olmadan öğütme tutuyor: bilgisayar saldırganın teklifini seçseydi iki ekranda aynı kod çıkardı
      expect(await safetyCode(saldirgan, bilgisayar)).toBe(await safetyCode(telefon, bilgisayar));

      // Sayı, teklif seçildikten sonra bilgisayarda üretilir: öğütülen anahtar onunla tutmaz, kod sayıyla değişir
      const ornekler = [
        { sayi: bytesToBase64Url(new Uint8Array(16)), telefonda: '253314', saldirganla: '374645' },
        { sayi: bytesToBase64Url(new Uint8Array(16).fill(0xff)), telefonda: '218032', saldirganla: '474287' },
      ];
      for (const { sayi, telefonda, saldirganla } of ornekler) {
        expect(await safetyCode(telefon, bilgisayar, sayi)).toBe(telefonda);
        expect(await safetyCode(bilgisayar, saldirgan, sayi)).toBe(saldirganla);
      }
    });

    it('QR\'ı gören birinin teklifi seçilirse telefon selamı alamamalı: sayısı ve kodu olmaz', async () => {
      const { kod, okunan, oturum } = await tersYon();
      // Saldırgan QR'ı görmüş: aynı sırla kendi teklifini ilan eder, bilgisayar ilk bulduğunu seçer
      const saldirgan = PairingSession.forJoiner(android, okunan, saat);
      const sahteDavet = await kod.readAdvertisement(await saldirgan.advertisementTxt());
      if (!sahteDavet) throw new Error('İlan çözülemedi');
      expect(sahteDavet.device).toEqual(android.publicInfo);

      // Selam seçilen teklife mühürlü: telefon açamaz, sayıyı alamaz; isteği de kabul etmez
      const selam = await createPairingHello(windows, sahteDavet);
      await expect(oturum.receive(selam.envelope)).rejects.toThrow(PairingError);
      expect(await saldirgan.receive(selam.envelope)).toMatchObject({ type: 'hello', nonce: selam.nonce });
      const telefonaIstek = await createPairingRequest(windows, { ...sahteDavet, device: iphone.publicInfo }, selam);
      await expect(oturum.receive(telefonaIstek)).rejects.toThrow('Eşleştirme isteği beklenen sırada gelmedi.');
    });

    it('okutan cihaz selamı ve isteği yalnız QR\'ı okunan cihazdan kabul etmeli', async () => {
      const { oturum, davet } = await tersYon();

      // QR'ı başkası da görmüş olabilir: sırrı bilen ama QR'ın sahibi olmayan cihazın selamı ve isteği kabul edilmez
      const yabanciSelam = await createPairingHello(android, davet);
      await expect(oturum.receive(yabanciSelam.envelope)).rejects.toThrow(PairingError);
      // QR'ın sahibi olsa da sırrı bilmeyen selam (kanıtı tutmaz) kabul edilmez; reddedilen selam oturumu tüketmez
      const sahteSir = { ...davet, secret: bytesToBase64Url(randomBytes(32)) };
      await expect(oturum.receive((await createPairingHello(windows, sahteSir)).envelope)).rejects.toThrow('Eşleştirme kanıtı geçersiz.');
      const selam = await createPairingHello(windows, davet);
      await oturum.receive(selam.envelope);

      await expect(oturum.acceptRequest(await createPairingRequest(android, davet, selam))).rejects.toThrow(PairingError);
      expect(await oturum.acceptRequest(await createPairingRequest(windows, davet, selam))).toEqual(windows.publicInfo);
    });

    it('aynı sayıyla tekrar gelen selam zararsız olmalı, başka sayıyla ikinci selam reddedilmeli', async () => {
      const { oturum, davet } = await tersYon();
      const selam = await createPairingHello(windows, davet);
      await oturum.receive(selam.envelope);

      // Cevap kaybolmuş olabilir: aynı selam yine cevaplanır
      const tekrar = await oturum.receive(selam.envelope);
      if (tekrar.type !== 'hello') throw new Error('Tekrar gelen selam cevaplanmadı');
      expect(tekrar.nonce).toBe(selam.nonce);
      await expect(openPairingHelloReply(windows, davet, selam, tekrar.reply)).resolves.toEqual({ inviter: iphone.publicInfo });
      // Gösterilen kod değişmesin: başka sayıyla ikinci selam reddedilir, istek ilk sayıya bağlı kalır
      const ikinci = await createPairingHello(windows, davet);
      await expect(oturum.receive(ikinci.envelope)).rejects.toThrow('Bu eşleştirme zaten başladı.');
      await expect(oturum.acceptRequest(await createPairingRequest(windows, davet, ikinci))).rejects.toThrow(PairingError);
      expect(await oturum.acceptRequest(await createPairingRequest(windows, davet, selam))).toEqual(windows.publicInfo);
    });

    it('selamdan önce istek kabul edilmemeli; isteğin kanıtı selamın sayısına bağlı olmalı', async () => {
      const { oturum, davet } = await tersYon();

      // Selamsız (önceki sürümün) isteği reddedilir, oturum tükenmez
      await expect(oturum.acceptRequest(await createPairingRequest(windows, davet))).rejects.toThrow('Eşleştirme isteği beklenen sırada gelmedi.');
      const selam = await createPairingHello(windows, davet);
      await oturum.receive(selam.envelope);
      // Sayı olmadan ya da başka sayıyla üretilen kanıt geçmez
      await expect(oturum.acceptRequest(await createPairingRequest(windows, davet))).rejects.toThrow('Eşleştirme kanıtı geçersiz.');
      const baskaSayi = bytesToBase64Url(randomBytes(16));
      await expect(oturum.acceptRequest(await createPairingRequest(windows, davet, { ...selam, nonce: baskaSayi }))).rejects.toThrow('Eşleştirme kanıtı geçersiz.');

      // İstek kabul edilince onaydaki kod da selamın sayısıyla hesaplanır
      expect(await oturum.receive(await createPairingRequest(windows, davet, selam))).toEqual({
        type: 'request',
        joiner: windows.publicInfo,
        code: await safetyCode(iphone.publicInfo, windows.publicInfo, selam.nonce),
      });
      await expect(oturum.receive(selam.envelope)).rejects.toThrow('Bu eşleştirme kodu zaten kullanıldı.');
    });

    it('selamın kanıtı istek yerine geçmemeli (ayrı bağlam)', async () => {
      const { oturum, davet } = await tersYon();
      const selam = await createPairingHello(windows, davet);
      await oturum.receive(selam.envelope);

      // Selamı açan telefon kanıtını görür; aynı kanıtla mühürlenen istek geçmez
      const { plaintext } = await openEnvelope(iphone, (gonderen) => gonderen, selam.envelope);
      const { proof } = JSON.parse(bytesToUtf8(plaintext));
      const istekKiliginda = await sealEnvelope(windows, iphone.publicInfo, utf8ToBytes(JSON.stringify({ type: 'pair-request', proof })));
      await expect(oturum.receive(istekKiliginda)).rejects.toThrow('Eşleştirme kanıtı geçersiz.');
      expect(await oturum.acceptRequest(await createPairingRequest(windows, davet, selam))).toEqual(windows.publicInfo);
    });

    it('uçtan uca: QR\'ı yeni cihaz gösterir, telefon okur; sonra iki cihaz eşitlenir', async () => {
      const iphoneCihazi = await cihazOlustur('iPhone-Deniz', 'ios');
      const windowsCihazi = await cihazOlustur('Masaüstü', 'windows');
      await iphoneCihazi.engine.save(parolaKaydi('GitHub'));

      // Windows QR gösterir, iPhone okur ve QR'ın sahibine güvenir
      const kod = JoinerCode.create(windowsCihazi.identity, saat);
      const oturum = PairingSession.forJoiner(iphoneCihazi.identity, await parseJoinerCode(kod.qrPayload, saat), saat);

      // Windows iPhone'un ilanından onun bilgisini çözer, selam verir, cevabı doğrular; sonra isteğini gönderir. iPhone
      // yalnız QR'ın sahibini kabul eder.
      const davet = await kod.readAdvertisement(await oturum.advertisementTxt());
      if (!davet) throw new Error('İlan çözülemedi');
      const selam = await createPairingHello(windowsCihazi.identity, davet);
      const alinan = await oturum.receive(selam.envelope);
      if (alinan.type !== 'hello') throw new Error('Selam kabul edilmedi');
      await openPairingHelloReply(windowsCihazi.identity, davet, selam, alinan.reply);
      await windowsCihazi.engine.pairWith(davet.device);
      await iphoneCihazi.engine.pairWith(
        await oturum.acceptRequest(await createPairingRequest(windowsCihazi.identity, davet, selam))
      );

      await senkronize(windowsCihazi, iphoneCihazi);

      expect((await ozet(windowsCihazi)).map((k) => k.servis)).toEqual(['GitHub']);
    });
  });

  it('uçtan uca: QR eşleştirmesinden sonra iki cihaz eşitlenebilmeli', async () => {
    const macCihazi = await cihazOlustur('MacBook-Deniz', 'macos');
    const iphoneCihazi = await cihazOlustur('iPhone-Deniz', 'ios');
    await macCihazi.engine.save(parolaKaydi('GitHub'));

    // Mac QR gösterir, iPhone okur ve QR sahibine güvenir
    const oturum = PairingSession.create(macCihazi.identity, saat);
    const davet = await parseInvitation(oturum.qrPayload, saat);
    await iphoneCihazi.engine.pairWith(davet.device);

    // iPhone isteğini gönderir, Mac doğrulayıp iPhone'a güvenir
    const yeniCihaz = await oturum.acceptRequest(await createPairingRequest(iphoneCihazi.identity, davet));
    await macCihazi.engine.pairWith(yeniCihaz);

    await senkronize(iphoneCihazi, macCihazi);

    expect((await ozet(iphoneCihazi)).map((k) => k.servis)).toEqual(['GitHub']);
  });
});
