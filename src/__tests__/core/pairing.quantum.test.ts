// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { encode } from 'uqr';
import { DeviceIdentity } from '@/core/crypto/DeviceIdentity';
import { LocalCipher } from '@/core/crypto/LocalCipher';
import { openEnvelope, sealEnvelope } from '@/core/crypto/envelope';
import { generateKemKeyPair } from '@/core/crypto/kem';
import { ML_DSA_87, ML_KEM_1024, entryOf } from '@/core/crypto/algorithms';
import { hmacSha256, randomBytes } from '@/core/crypto/primitives';
import { base64UrlToBytes, bytesToBase64Url, bytesToUtf8, canonicalJson, utf8ToBytes } from '@/core/encoding';
import { PairingError } from '@/core/errors';
import {
  JoinerCode,
  PairingSession,
  committedCode,
  createPairingHello,
  createPairingRequest,
  createPairingReveal,
  invitationParty,
  joinerSafetyCode,
  openPairingHelloReply,
  openPairingRevealAck,
  pairingSelfInfo,
  parseInvitation,
  parseJoinerCode,
  safetyCode,
  type PairingHello,
  type PairingInvitation,
  type PairingReply,
} from '@/core/pairing';
import { SyncEngine } from '@/core/sync/SyncEngine';
import type { AlgKey, DevicePlatform, SealedEnvelope } from '@/core/types';
import { BASLANGIC_MS, cihazOlustur, ozet, parolaKaydi, type TestCihazi } from './coreTestHelpers';

/**
 * Eşleşmede kuantuma dayanıklı anahtarlar (AGENTS.md 3.14): QR'ın sahibi anahtarlarının özetini QR'da taşır; iki taraf
 * anahtarlarını eşleşme iletilerinde verir, ilk tur (kasanın tamamı) karma mühürle gider.
 */
const KEM = ML_KEM_1024;
const DSA = ML_DSA_87;
/** Bir kimliğin tek algoritmadaki anahtarı, algKeys öğesi olarak. */
const yalniz = (kimlik: DeviceIdentity, alg: string): AlgKey[] => [{ alg, key: kimlik.publicKeyOf(alg) as string }];

describe('Eşleşmede kuantuma dayanıklı anahtarlar (3.14)', () => {
  let mac: DeviceIdentity;
  let iphone: DeviceIdentity;
  let windows: DeviceIdentity;
  /** Aynı klasik anahtarlar, başka ML-KEM ve ML-DSA anahtarları: klasik anahtarı Shor'la kırılmış cihaz adına saldırgan. */
  let macSahte: DeviceIdentity;
  let windowsSahte: DeviceIdentity;
  /** Kuantuma dayanıklı anahtarı olmayan (desteklemeyen ya da önceki sürüm) cihazlar. */
  let macKlasik: DeviceIdentity;
  let iphoneKlasik: DeviceIdentity;
  let windowsKlasik: DeviceIdentity;
  let simdi: number;
  const saat = { now: () => simdi };

  const tam = async (kimlik: DeviceIdentity) =>
    (await kimlik.withKem(KEM.id, await generateKemKeyPair(KEM))).withSignature(DSA.id, randomBytes(32));

  beforeAll(async () => {
    macKlasik = (await DeviceIdentity.create('MacBook-Deniz', 'macos')).identity;
    iphoneKlasik = (await DeviceIdentity.create('iPhone-Deniz', 'ios')).identity;
    windowsKlasik = (await DeviceIdentity.create('Masaüstü-Deniz', 'windows')).identity;
    mac = await tam(macKlasik);
    iphone = await tam(iphoneKlasik);
    windows = await tam(windowsKlasik);
    macSahte = await tam(macKlasik);
    windowsSahte = await tam(windowsKlasik);
  });

  beforeEach(() => {
    simdi = BASLANGIC_MS;
  });

  const ozetOf = async (kimlik: DeviceIdentity) =>
    bytesToBase64Url((await DeviceIdentity.keysDigest(kimlik.algKeys)) as Uint8Array);

  /**
   * Selamın cevabı, QR'ı gören (sırrı bilen) saldırganın elinden: istediği anahtarlarla ve rastgele değerle, geçerli kanıtla.
   * random null ise bugünkü (taahhütsüz) biçimde.
   */
  async function sahteCevap(
    gonderen: DeviceIdentity,
    alici: DeviceIdentity,
    davet: PairingInvitation,
    selam: PairingHello,
    anahtarlar: AlgKey[],
    { kanitli = true, random = bytesToBase64Url(randomBytes(32)) }: { kanitli?: boolean; random?: string | null } = {}
  ): Promise<SealedEnvelope> {
    const ozet = await DeviceIdentity.keysDigest(anahtarlar);
    const temel = ['codeyzer-pair-v1', 'hello-reply', gonderen.deviceId, alici.deviceId, selam.nonce, ozet ? bytesToBase64Url(ozet) : ''];
    const veri = canonicalJson(random === null ? temel : [...temel, 'commit', selam.commitment?.commit, random]);
    const kanit = bytesToBase64Url(await hmacSha256(base64UrlToBytes(davet.secret), utf8ToBytes(veri)));
    const ileti = { type: 'pair-hello-reply', nonce: selam.nonce, ...(random !== null && { random }), ...(anahtarlar.length > 0 && { algKeys: anahtarlar }), ...(kanitli && { proof: kanit }) };
    return sealEnvelope(gonderen, alici.publicInfo, utf8ToBytes(JSON.stringify(ileti)));
  }

  /** Bugünkü yön, eksiksiz: selam, cevap, istek; iki tarafın kodu. */
  async function bugunkuEslesme(davetEden: DeviceIdentity, yeni: DeviceIdentity) {
    const oturum = PairingSession.create(davetEden, saat);
    const davet = await parseInvitation(oturum.qrPayload, saat);
    const selam = await createPairingHello(yeni, davet);
    const alinan = await oturum.receive(JSON.parse(JSON.stringify(selam.envelope)));
    if (alinan.type !== 'hello') throw new Error('Selam kabul edilmedi');
    const cevap = await openPairingHelloReply(yeni, davet, selam, JSON.parse(JSON.stringify(alinan.reply)));
    const yeniKod = await joinerSafetyCode(yeni, davet, selam, cevap);
    const istek = await oturum.receive(await createPairingRequest(yeni, davet, selam, cevap));
    if (istek.type !== 'request') throw new Error('İstek kabul edilmedi');
    return { oturum, davet, selam, alinan, cevap, yeniKod, istek };
  }

  /** Ters yön, eksiksiz: ilan, selam, cevap, açma, istek; iki tarafın kodu. */
  async function tersEslesme(yeni: DeviceIdentity, okutan: DeviceIdentity) {
    const kod = JoinerCode.create(yeni, saat);
    const okunan = await parseJoinerCode(kod.qrPayload, saat);
    const oturum = PairingSession.forJoiner(okutan, okunan, saat);
    const davet = await kod.readAdvertisement(await oturum.advertisementTxt());
    if (!davet) throw new Error('İlan çözülemedi');
    const selam = await createPairingHello(yeni, davet);
    const alinan = await oturum.receive(selam.envelope);
    if (alinan.type !== 'hello') throw new Error('Selam kabul edilmedi');
    const cevap = await openPairingHelloReply(yeni, davet, selam, alinan.reply);
    let telefonKodu = alinan.code;
    if (davet.quantum) {
      const acma = await oturum.receive(await createPairingReveal(yeni, davet, selam, cevap));
      if (acma.type !== 'reveal') throw new Error('Açma kabul edilmedi');
      await openPairingRevealAck(yeni, davet, selam, cevap, acma.reply);
      telefonKodu = acma.code;
    }
    const yeniKod = await joinerSafetyCode(yeni, davet, selam, cevap);
    return { kod, okunan, oturum, davet, selam, alinan, cevap, yeniKod, telefonKodu };
  }

  describe('QR', () => {
    it('destekleyen cihazın QR\'ı anahtarlarının özetini (SHA-256, 32 bayt) taşımalı; cihaz bilgisi aynı kalmalı', async () => {
      const davet = await parseInvitation(PairingSession.create(mac, saat).qrPayload, saat);
      const kod = await parseJoinerCode(JoinerCode.create(windows, saat).qrPayload, saat);

      expect(davet.device).toEqual(macKlasik.publicInfo);
      expect(davet.keyDigest).toBe(await ozetOf(mac));
      expect(base64UrlToBytes(davet.keyDigest as string)).toHaveLength(32);
      expect(davet.quantum).toBe(true);
      expect(kod.device).toEqual(windowsKlasik.publicInfo);
      expect(kod.keyDigest).toBe(await ozetOf(windows));
    });

    it('desteklemeyen cihazın QR\'ı bugünkü biçimde kalmalı: özet yok, anahtarlar değiş tokuş edilmez', async () => {
      const klasik = PairingSession.create(macKlasik, saat).qrPayload;
      const davet = await parseInvitation(klasik, saat);

      expect(davet.keyDigest).toBeUndefined();
      expect(davet.quantum).toBeUndefined();
      // Aynı klasik anahtarlı QR'dan tek farkı özet: 32 bayt (~77 rakam)
      const ozetli = PairingSession.create(mac, saat).qrPayload;
      expect(ozetli.length - klasik.length).toBeGreaterThanOrEqual(76);
      expect(ozetli.length - klasik.length).toBeLessThanOrEqual(78);
    });

    it('QR boyu: özetle de seyrek kalmalı (bu adla sürüm 8, 49 modül), en çok bir sürüm büyümeli', async () => {
      const surum = (qr: string) => encode(qr, { ecc: 'M' }).version;
      for (const kimlik of [mac, windows]) {
        expect(surum(PairingSession.create(kimlik, saat).qrPayload)).toBeLessThanOrEqual(8);
        expect(surum(JoinerCode.create(kimlik, saat).qrPayload)).toBeLessThanOrEqual(8);
      }
      // Uygulamanın kabul ettiği en uzun ad (40 karakter), çok baytlı harflerle: özetsiz 10, özetle 11 (61 modül)
      const uzunKlasik = (await DeviceIdentity.create('Ğ'.repeat(40), 'ios')).identity;
      const uzun = await tam(uzunKlasik);
      const ozetsiz = surum(PairingSession.create(uzunKlasik, saat).qrPayload);
      expect(surum(PairingSession.create(uzun, saat).qrPayload)).toBeLessThanOrEqual(Math.max(ozetsiz + 1, 11));
      expect(surum(PairingSession.create(uzun, saat).qrPayload)).toBeLessThanOrEqual(11);
    });

    it('özeti bozulmuş ya da eksik QR reddedilmeli', async () => {
      const qr = PairingSession.create(mac, saat).qrPayload;
      let hex = BigInt(qr).toString(16);
      if (hex.length % 2) hex = '0' + hex;
      // Biçim (1), iki anahtar (66), sır (32), süre (4), platform (1), özet (32), ad: adı ve özetin bir kısmını kes
      const kesik = BigInt('0x' + hex.slice(0, (1 + 66 + 32 + 4 + 1 + 20) * 2)).toString(10);

      await expect(parseInvitation(kesik, saat)).rejects.toThrow(PairingError);
    });
  });

  describe('bugünkü yön: QR\'ı kasası açık cihaz gösterir', () => {
    it('yeni cihaz QR sahibinin anahtarlarını selamın cevabından, QR\'daki özetle doğrulanmış öğrenmeli; kendi anahtarları istekle gitmeli', async () => {
      const { oturum, alinan, cevap, yeniKod, istek, selam } = await bugunkuEslesme(mac, iphone);

      expect(alinan.code).toBeUndefined();
      expect(cevap.inviter).toEqual(mac.listedInfo);
      expect(base64UrlToBytes(cevap.random as string)).toHaveLength(32);
      expect(istek.joiner).toEqual(iphone.listedInfo);
      // İki ekranda aynı kod: iki tarafın anahtarlarına ve iki rastgele değere bağlı
      expect(istek.code).toBe(yeniKod);
      expect(yeniKod).toMatch(/^\d{6}$/);
      expect(yeniKod).toBe(await committedCode(oturum.selfInfo, iphone.listedInfo, cevap.random as string, selam.commitment?.reveal as string));
    });

    it('QR\'daki özete uymayan, eksik ya da kanıtsız anahtarlar reddedilmeli (düşürmeye karşı)', async () => {
      const oturum = PairingSession.create(mac, saat);
      const davet = await parseInvitation(oturum.qrPayload, saat);
      const selam = await createPairingHello(iphone, davet);

      // QR'ı gören, Mac'in klasik anahtarını kırmış saldırgan: kendi anahtarlarıyla, anahtarsız (düşürme), kanıtsız
      const baskaAnahtar = await sahteCevap(macSahte, iphone, davet, selam, macSahte.algKeys as AlgKey[]);
      const anahtarsiz = await sahteCevap(macSahte, iphone, davet, selam, []);
      const yalnizKem = await sahteCevap(macSahte, iphone, davet, selam, yalniz(mac, KEM.id));
      const gercekAnahtarlar = mac.algKeys as AlgKey[];
      const kanitsiz = await sahteCevap(mac, iphone, davet, selam, gercekAnahtarlar, { kanitli: false });
      // Taahhütsüz (rastgele değersiz) cevap: kod öğütülebilir kalırdı
      const degersiz = await sahteCevap(mac, iphone, davet, selam, gercekAnahtarlar, { random: null });
      const bugunku = await sealEnvelope(mac, iphone.publicInfo, utf8ToBytes(JSON.stringify({ type: 'pair-hello-reply', nonce: selam.nonce })));

      for (const cevap of [baskaAnahtar, anahtarsiz, yalnizKem]) {
        await expect(openPairingHelloReply(iphone, davet, selam, cevap)).rejects.toThrow('Eşleştirme kodundaki cihaz bilgisi doğrulanamadı.');
      }
      for (const cevap of [kanitsiz, degersiz, bugunku]) {
        await expect(openPairingHelloReply(iphone, davet, selam, cevap)).rejects.toThrow(PairingError);
      }
      // Gerçek cevap hâlâ geçer
      const alinan = await oturum.receive(selam.envelope);
      if (alinan.type !== 'hello') throw new Error('Selam kabul edilmedi');
      expect((await openPairingHelloReply(iphone, davet, selam, alinan.reply)).inviter).toEqual(mac.listedInfo);
    });

    it('yeni cihazın anahtarları QR\'ın sırrıyla kanıtlı olmalı: değiştirilen ya da silinen anahtar kanıtı bozar', async () => {
      const oturum = PairingSession.create(mac, saat);
      const davet = await parseInvitation(oturum.qrPayload, saat);
      const selam = await createPairingHello(iphone, davet);
      const alinan = await oturum.receive(selam.envelope);
      if (alinan.type !== 'hello') throw new Error('Selam kabul edilmedi');
      const cevap = await openPairingHelloReply(iphone, davet, selam, alinan.reply);
      const istek = await createPairingRequest(iphone, davet, selam, cevap);
      const { plaintext } = await openEnvelope(mac, (gonderen) => gonderen, istek);
      const ileti = JSON.parse(bytesToUtf8(plaintext));
      const yeniden = (degisik: object) => sealEnvelope(iphone, mac.publicInfo, utf8ToBytes(JSON.stringify(degisik)));

      const { algKeys: _anahtarlar, ...anahtarsiz } = ileti;
      const { reveal: _acma, ...acmasiz } = ileti;
      for (const bozuk of [{ ...ileti, algKeys: windows.algKeys }, { ...ileti, algKeys: yalniz(iphone, DSA.id) }, anahtarsiz, { ...ileti, algKeys: [] }, { ...ileti, algKeys: 5 }, acmasiz]) {
        await expect(oturum.receive(await yeniden(bozuk))).rejects.toThrow(PairingError);
      }
      // Reddedilen istek oturumu tüketmez
      expect(await oturum.receive(istek)).toMatchObject({ type: 'request', joiner: iphone.listedInfo });
    });

    it('selamsız ya da taahhütsüz istek ve selam reddedilmeli (önceki biçim kodu öğütülebilir bırakırdı)', async () => {
      const oturum = PairingSession.create(mac, saat);
      const davet = await parseInvitation(oturum.qrPayload, saat);
      const sir = base64UrlToBytes(davet.secret);
      const ozet = bytesToBase64Url(iphone.keyDigest as Uint8Array);
      const anahtarlar = { algKeys: iphone.algKeys };
      // Taahhüdü olmayan selam (bugüne kadarki biçim), QR'ı görmüş biri gibi geçerli kanıtla
      const sayi = bytesToBase64Url(randomBytes(16));
      const selamKaniti = await hmacSha256(sir, utf8ToBytes(canonicalJson(['codeyzer-pair-v1', 'hello', mac.deviceId, iphone.deviceId, sayi, 'keys', ozet])));
      const taahhutsuz = { type: 'pair-hello', nonce: sayi, proof: bytesToBase64Url(selamKaniti), ...anahtarlar };
      await expect(oturum.receive(await sealEnvelope(iphone, mac.publicInfo, utf8ToBytes(JSON.stringify(taahhutsuz))))).rejects.toThrow(
        'Eşleştirme isteği beklenen yapıda değil.'
      );
      // Selamsız istek, bugüne kadarki biçimde (kanıt anahtar özetiyle)
      const istekKaniti = await hmacSha256(sir, utf8ToBytes(canonicalJson(['codeyzer-pair-v1', 'proof', mac.deviceId, iphone.deviceId, null, 'keys', ozet])));
      const selamsiz = { type: 'pair-request', proof: bytesToBase64Url(istekKaniti), ...anahtarlar };
      await expect(oturum.receive(await sealEnvelope(iphone, mac.publicInfo, utf8ToBytes(JSON.stringify(selamsiz))))).rejects.toThrow(
        'Eşleştirme isteği beklenen sırada gelmedi.'
      );
    });

    it('desteklemeyen yeni cihaz: QR özetli olsa da anahtarsız istek kabul edilmeli, kod iki tarafta aynı olmalı', async () => {
      const { cevap, istek, yeniKod } = await bugunkuEslesme(mac, iphoneKlasik);

      expect(cevap.inviter).toEqual(mac.listedInfo);
      expect(istek.joiner).toEqual(iphoneKlasik.publicInfo);
      expect(istek.code).toBe(yeniKod);
    });

    it('özetsiz QR (önceki sürüm ya da desteklemeyen cihaz): selam yok, anahtar verilmez, istek ve kod bugünkü gibi', async () => {
      const oturum = PairingSession.create(macKlasik, saat);
      const davet = await parseInvitation(oturum.qrPayload, saat);

      await expect(oturum.receive((await createPairingHello(iphone, davet)).envelope)).rejects.toThrow(PairingError);
      const istek = await createPairingRequest(iphone, davet);
      const { plaintext } = await openEnvelope(macKlasik, (gonderen) => gonderen, istek);
      expect(Object.keys(JSON.parse(bytesToUtf8(plaintext))).sort()).toEqual(['proof', 'type']);
      const bugunkuKod = await safetyCode(iphoneKlasik.publicInfo, macKlasik.publicInfo);
      expect(await oturum.receive(istek)).toEqual({ type: 'request', joiner: iphoneKlasik.publicInfo, code: bugunkuKod });
      expect(pairingSelfInfo(iphone, davet)).toEqual(iphoneKlasik.publicInfo);
      expect(await joinerSafetyCode(iphone, davet)).toBe(bugunkuKod);
      expect(await safetyCode(pairingSelfInfo(iphone, davet), invitationParty(davet))).toBe(bugunkuKod);
    });
  });

  describe('ters yön: QR\'ı yeni cihaz gösterir, kasası açık cihaz okur', () => {
    async function tersYon(yeni = windows, okutan = iphone) {
      const kod = JoinerCode.create(yeni, saat);
      const okunan = await parseJoinerCode(kod.qrPayload, saat);
      const oturum = PairingSession.forJoiner(okutan, okunan, saat);
      const davet = await kod.readAdvertisement(await oturum.advertisementTxt());
      if (!davet) throw new Error('İlan çözülemedi');
      return { kod, okunan, oturum, davet };
    }

    it('iki taraf birbirinin anahtarlarını öğrenmeli; kod açmadan sonra iki tarafta aynı ve anahtarlara bağlı olmalı', async () => {
      const { oturum, alinan, cevap, yeniKod, telefonKodu, davet, selam } = await tersEslesme(windows, iphone);

      expect(alinan.joiner).toEqual(windows.listedInfo);
      // Selamda kod yok: yeni cihazın değeri henüz açılmadı
      expect(alinan.code).toBeUndefined();
      expect(cevap.inviter).toEqual(iphone.listedInfo);
      expect(telefonKodu).toBe(yeniKod);
      expect(await oturum.receive(await createPairingRequest(windows, davet, selam, cevap))).toEqual({
        type: 'request',
        joiner: windows.listedInfo,
        code: yeniKod,
      });
      expect(yeniKod).not.toBe(await safetyCode(windowsKlasik.publicInfo, iphoneKlasik.publicInfo, selam.nonce));
    });

    it('QR\'daki özete uymayan ya da anahtarsız selam ve istek reddedilmeli (düşürmeye karşı)', async () => {
      const { oturum, davet } = await tersYon();
      // Bilgisayarın klasik anahtarını kırmış, QR'ı görmüş saldırgan: kendi anahtarlarıyla ya da anahtarsız
      const anahtarsizDavet: PairingInvitation = { v: 1, device: davet.device, secret: davet.secret, expiresAt: davet.expiresAt };
      await expect(oturum.receive((await createPairingHello(windowsSahte, davet)).envelope)).rejects.toThrow('Eşleştirme kanıtı geçersiz.');
      await expect(oturum.receive((await createPairingHello(windowsKlasik, anahtarsizDavet)).envelope)).rejects.toThrow(PairingError);

      const selam = await createPairingHello(windows, davet);
      const alinan = await oturum.receive(selam.envelope);
      if (alinan.type !== 'hello') throw new Error('Selam kabul edilmedi');
      const cevap = await openPairingHelloReply(windows, davet, selam, alinan.reply);
      await expect(oturum.receive(await createPairingRequest(windowsSahte, davet, selam, cevap))).rejects.toThrow('Eşleştirme kanıtı geçersiz.');
      await expect(oturum.receive(await createPairingRequest(windowsKlasik, anahtarsizDavet, selam))).rejects.toThrow('Eşleştirme kanıtı geçersiz.');
      expect(await oturum.acceptRequest(await createPairingRequest(windows, davet, selam, cevap))).toEqual(windows.listedInfo);
    });

    it('okutan cihazın anahtarları QR\'ın sırrıyla kanıtlı gelmeli: kanıtsız, değiştirilmiş ya da bugünkü biçimde cevap reddedilmeli', async () => {
      const { davet } = await tersYon();
      const selam = await createPairingHello(windows, davet);
      const bugunku = await sealEnvelope(iphone, windows.publicInfo, utf8ToBytes(JSON.stringify({ type: 'pair-hello-reply', nonce: selam.nonce })));
      const kanitsiz = await sahteCevap(iphone, windows, davet, selam, yalniz(iphone, DSA.id), { kanitli: false });
      const baskaSir = { ...davet, secret: bytesToBase64Url(randomBytes(32)) };
      const yanlisKanit = await sahteCevap(iphone, windows, baskaSir, selam, yalniz(iphone, DSA.id));
      const degersiz = await sahteCevap(iphone, windows, davet, selam, yalniz(iphone, DSA.id), { random: null });

      for (const cevap of [bugunku, kanitsiz, yanlisKanit, degersiz]) {
        await expect(openPairingHelloReply(windows, davet, selam, cevap)).rejects.toThrow(/Kodu okutan cihaz doğrulanamadı/);
      }
      // Desteklemeyen okutan cihaz anahtarsız ama kanıtlı cevap verir: kabul edilir, kod onun anahtarsızlığıyla hesaplanır
      const random = bytesToBase64Url(randomBytes(32));
      expect(await openPairingHelloReply(windows, davet, selam, await sahteCevap(iphone, windows, davet, selam, [], { random }))).toEqual({
        inviter: iphone.publicInfo,
        random,
      });
    });

    it('desteklemeyen okutan cihaz: anahtarı yoksa yeni cihazınkiler yine öğrenilmeli, kod aynı olmalı', async () => {
      const { oturum, cevap, yeniKod, telefonKodu, davet, selam } = await tersEslesme(windows, iphoneKlasik);

      expect(cevap.inviter).toEqual(iphoneKlasik.publicInfo);
      expect(telefonKodu).toBe(yeniKod);
      expect(await oturum.acceptRequest(await createPairingRequest(windows, davet, selam, cevap))).toEqual(windows.listedInfo);
    });

    it('özetsiz QR (önceki sürümün ya da desteklemeyen bilgisayarın kodu): anahtar değiş tokuşu ve taahhüt yok, cevap bugünkü biçimde', async () => {
      const { kod, oturum, davet } = await tersYon(windowsKlasik, iphone);

      expect(davet.quantum).toBeUndefined();
      const selam = await createPairingHello(windowsKlasik, davet);
      expect(selam.commitment).toBeUndefined();
      const alinan = await oturum.receive(selam.envelope);
      if (alinan.type !== 'hello') throw new Error('Selam kabul edilmedi');
      const { plaintext } = await openEnvelope(windowsKlasik, (gonderen) => gonderen, alinan.reply);

      expect(JSON.parse(bytesToUtf8(plaintext))).toEqual({ type: 'pair-hello-reply', nonce: selam.nonce });
      const cevap = await openPairingHelloReply(windowsKlasik, davet, selam, alinan.reply);
      expect(cevap).toEqual({ inviter: iphoneKlasik.publicInfo });
      expect(oturum.selfInfo).toEqual(iphoneKlasik.publicInfo);
      const bugunkuKod = await safetyCode(kod.selfInfo, davet.device, selam.nonce);
      expect(alinan.code).toBe(bugunkuKod);
      expect(await joinerSafetyCode(windowsKlasik, davet, selam, cevap)).toBe(bugunkuKod);
    });
  });

  describe('taahhütlü güvenlik kodu: QR\'ı görmüş kuantum bilgisayarlı saldırgan kodu seçemez (inceleme, Kasım 2026)', () => {
    /** iPhone'un klasik anahtarlarıyla (kırılmış), saldırganın kuantuma dayanıklı anahtarları. */
    let iphoneSahte: DeviceIdentity;
    let iphoneSahte2: DeviceIdentity;

    beforeAll(async () => {
      iphoneSahte = await tam(iphoneKlasik);
      iphoneSahte2 = await tam(iphoneKlasik);
    });

    it('bugünkü yön: oturum tek taahhüt kabul eder; Mac\'in değeri geldikten sonra saldırgan anahtarını da açtığı değeri de değiştiremez', async () => {
      const oturum = PairingSession.create(mac, saat);
      const davet = await parseInvitation(oturum.qrPayload, saat);
      // Saldırgan Mac'in ECDH'sini kırmış: yeni cihazın selamını açabilir, sırrı QR'dan bilir. Önce kendi selamını verir
      // (iPhone'un klasik kimliği, kendi anahtarları, kendi taahhüdü)
      const sahteSelam = await createPairingHello(iphoneSahte, davet);
      const alinan = await oturum.receive(sahteSelam.envelope);
      if (alinan.type !== 'hello') throw new Error('Selam kabul edilmedi');
      const cevap = await openPairingHelloReply(iphoneSahte, davet, sahteSelam, alinan.reply);

      // Aynı selamın tekrarı aynı değeri alır; yeni taahhütle ikinci selam (yeni değer, yeni deneme) reddedilir
      const tekrar = await oturum.receive(sahteSelam.envelope);
      expect(tekrar.type === 'hello' && tekrar.reply).toEqual(alinan.reply);
      for (const yeni of [await createPairingHello(iphoneSahte, davet), await createPairingHello(iphoneSahte2, davet), await createPairingHello(iphone, davet)]) {
        await expect(oturum.receive(yeni.envelope)).rejects.toThrow('Bu eşleştirme zaten başladı.');
      }
      // Mac'in değerini gördükten sonra: başka bir açılış değeri ya da başka anahtarlar taahhüde uymaz
      for (let deneme = 0; deneme < 20; deneme++) {
        const baskaDeger = { ...sahteSelam, commitment: { ...(sahteSelam.commitment as { reveal: string; commit: string }), reveal: bytesToBase64Url(randomBytes(32)) } };
        await expect(oturum.receive(await createPairingRequest(iphoneSahte, davet, baskaDeger, cevap))).rejects.toThrow('Eşleştirme kanıtı geçersiz.');
      }
      await expect(oturum.receive(await createPairingRequest(iphoneSahte2, davet, sahteSelam, cevap))).rejects.toThrow('Eşleştirme kanıtı geçersiz.');
      // Mac'in gösterebileceği tek kod: taahhüt edilen anahtarlar ve değer, Mac'in sonradan ürettiği değerle
      const istek = await oturum.receive(await createPairingRequest(iphoneSahte, davet, sahteSelam, cevap));
      expect(istek).toMatchObject({ type: 'request', code: await joinerSafetyCode(iphoneSahte, davet, sahteSelam, cevap) });
    });

    it('kod, taahhüt sabitken karşı tarafın değeriyle tek biçimli dağılır: bütün girdileri bilen saldırgan da önceden seçemez', async () => {
      // Saldırganın elindekiler: iki tarafın anahtarları ve kendi değeri. Karşının değeri (32 bayt) taahhütten sonra gelir:
      // 2000 farklı değerde kod 6 haneye yayılır, hedeflenen kod ancak şansla (~10^-6) tutar
      const hedef = '123456';
      const kodlar = new Set<string>();
      const kendiDegeri = bytesToBase64Url(randomBytes(32));
      let tutan = 0;
      for (let deneme = 0; deneme < 2000; deneme++) {
        const kod = await committedCode(mac.listedInfo, iphoneSahte.listedInfo, bytesToBase64Url(randomBytes(32)), kendiDegeri);
        kodlar.add(kod);
        if (kod === hedef) tutan++;
      }
      expect(kodlar.size).toBeGreaterThan(1990);
      expect(tutan).toBeLessThanOrEqual(1);
      // Kod iki değere ve iki tarafın anahtarlarına bağlı; rol sırası da girer
      const [a, b] = [bytesToBase64Url(randomBytes(32)), bytesToBase64Url(randomBytes(32))];
      const kod = await committedCode(mac.listedInfo, iphone.listedInfo, a, b);
      expect(await committedCode(mac.listedInfo, iphoneSahte.listedInfo, a, b)).not.toBe(kod);
      expect(await committedCode(macKlasik.publicInfo, iphone.listedInfo, a, b)).not.toBe(kod);
      expect(await committedCode(iphone.listedInfo, mac.listedInfo, a, b)).not.toBe(kod);
      expect(await committedCode(mac.listedInfo, iphone.listedInfo, b, a)).not.toBe(kod);
    });

    it('yeni cihaz değerini ancak cevaptan sonra açar: taahhüt değeri göstermez, cevap değeri taahhüde bağlar', async () => {
      const oturum = PairingSession.create(mac, saat);
      const davet = await parseInvitation(oturum.qrPayload, saat);
      const selam = await createPairingHello(iphone, davet);
      // Selamı açabilen saldırgan taahhüdü görür, değeri görmez
      const { plaintext } = await openEnvelope(mac, (gonderen) => gonderen, selam.envelope);
      const ileti = JSON.parse(bytesToUtf8(plaintext));
      expect(base64UrlToBytes(ileti.commit)).toHaveLength(32);
      expect(bytesToUtf8(plaintext)).not.toContain(selam.commitment?.reveal as string);
      // Başka bir taahhüde verilmiş cevap (saldırganın Mac'ten aldığı değer) bu selamla açılmaz
      const sahteSelam = await createPairingHello(iphoneSahte, davet);
      const alinan = await oturum.receive(sahteSelam.envelope);
      if (alinan.type !== 'hello') throw new Error('Selam kabul edilmedi');
      const { plaintext: cevapMetni } = await openEnvelope(iphoneSahte, () => mac.publicInfo, alinan.reply);
      const macCevabi = JSON.parse(bytesToUtf8(cevapMetni));
      const aktarilan = await sealEnvelope(mac, iphone.publicInfo, utf8ToBytes(JSON.stringify(macCevabi)));
      await expect(openPairingHelloReply(iphone, davet, selam, aktarilan)).rejects.toThrow(/Kodu okutan cihaz doğrulanamadı/);
    });

    it('ters yön: telefon kodu ancak açmadan sonra gösterir; tek taahhüt; açılan değer taahhüde uymalı', async () => {
      const kod = JoinerCode.create(windows, saat);
      const oturum = PairingSession.forJoiner(iphone, await parseJoinerCode(kod.qrPayload, saat), saat);
      const davet = await kod.readAdvertisement(await oturum.advertisementTxt());
      if (!davet) throw new Error('İlan çözülemedi');
      const selam = await createPairingHello(windows, davet);
      const alinan = await oturum.receive(selam.envelope);
      if (alinan.type !== 'hello') throw new Error('Selam kabul edilmedi');
      expect(alinan.code).toBeUndefined();
      const cevap = await openPairingHelloReply(windows, davet, selam, alinan.reply);

      // Başka taahhütle ikinci selam reddedilir
      await expect(oturum.receive((await createPairingHello(windows, davet)).envelope)).rejects.toThrow('Bu eşleştirme zaten başladı.');
      // Taahhüde uymayan açma reddedilir, oturum tükenmez
      const baskaDeger = { ...selam, commitment: { ...(selam.commitment as { reveal: string; commit: string }), reveal: bytesToBase64Url(randomBytes(32)) } };
      await expect(oturum.receive(await createPairingReveal(windows, davet, baskaDeger, cevap))).rejects.toThrow('Eşleştirme kanıtı geçersiz.');
      // Açmadan önce istek gelirse de aynı değeri açmalı
      const acma = await oturum.receive(await createPairingReveal(windows, davet, selam, cevap));
      if (acma.type !== 'reveal') throw new Error('Açma kabul edilmedi');
      expect(acma.code).toBe(await joinerSafetyCode(windows, davet, selam, cevap));
      await openPairingRevealAck(windows, davet, selam, cevap, acma.reply);
      await expect(openPairingRevealAck(windows, davet, selam, cevap, null)).rejects.toThrow(PairingError);
      await expect(oturum.receive(await createPairingRequest(windows, davet, baskaDeger, cevap))).rejects.toThrow('Eşleştirme kanıtı geçersiz.');
      expect(await oturum.receive(await createPairingRequest(windows, davet, selam, cevap))).toMatchObject({ type: 'request', code: acma.code });
    });
  });

  describe('eşleştirme iletilerinin ML-DSA imzası doğrulanan anahtarla denetlenir (inceleme bulgusu S23)', () => {
    /** Klasik anahtarı kırılmış (Shor) cihaz adına saldırgan: kendi ML-KEM ve ML-DSA anahtarları. */
    let iphoneSahte: DeviceIdentity;

    beforeAll(async () => {
      iphoneSahte = await tam(iphoneKlasik);
    });

    /**
     * Gerçek ileti, QR'ı görmüş ve göndericinin klasik anahtarını kırmış saldırganın elinden: aynı içerik (gerçek anahtarlar,
     * QR'ın sırrıyla kanıt), zarf saldırganın ML-DSA anahtarıyla imzalı. Klasik doğrulama geçer (ECDH anahtarı aynı).
     */
    async function sahteImzali(zarf: SealedEnvelope, alici: DeviceIdentity, saldirgan: DeviceIdentity): Promise<SealedEnvelope> {
      const { plaintext } = await openEnvelope(alici, (iddia) => iddia, zarf);
      return sealEnvelope(saldirgan, alici.publicInfo, plaintext);
    }

    /** Aynı zarf, imzası silinmiş. */
    const imzasiz = (zarf: SealedEnvelope): SealedEnvelope => {
      const { sg: _imza, ...kalan } = zarf;
      return kalan;
    };

    it('bugünkü yön: QR sahibi adına üretilen ya da imzası silinen selam cevabı reddedilmeli', async () => {
      const oturum = PairingSession.create(mac, saat);
      const davet = await parseInvitation(oturum.qrPayload, saat);
      const selam = await createPairingHello(iphone, davet);
      const alinan = await oturum.receive(selam.envelope);
      if (alinan.type !== 'hello' || !alinan.reply) throw new Error('Selam kabul edilmedi');

      // İçerik gerçek (Mac'in anahtarları QR'daki özete uyar, kanıt geçerli); imza saldırganın
      await expect(openPairingHelloReply(iphone, davet, selam, await sahteImzali(alinan.reply, iphone, macSahte))).rejects.toThrow(PairingError);
      await expect(openPairingHelloReply(iphone, davet, selam, imzasiz(alinan.reply))).rejects.toThrow(PairingError);
      expect((await openPairingHelloReply(iphone, davet, selam, alinan.reply)).inviter.algKeys).toEqual(mac.algKeys);
    });

    it('ters yön: QR\'ı gösteren yeni cihaz adına üretilen selam, açma ve istek reddedilmeli; oturum tükenmemeli', async () => {
      const kod = JoinerCode.create(windows, saat);
      const oturum = PairingSession.forJoiner(iphone, await parseJoinerCode(kod.qrPayload, saat), saat);
      const davet = await kod.readAdvertisement(await oturum.advertisementTxt());
      if (!davet) throw new Error('İlan çözülemedi');
      const selam = await createPairingHello(windows, davet);

      // Windows'un gerçek anahtarları (QR'daki özete uyar) ve geçerli kanıt; imza saldırganın ya da hiç yok
      await expect(oturum.receive(await sahteImzali(selam.envelope, iphone, windowsSahte))).rejects.toThrow('Eşleştirme kanıtı geçersiz.');
      await expect(oturum.receive(imzasiz(selam.envelope))).rejects.toThrow('Eşleştirme kanıtı geçersiz.');
      const alinan = await oturum.receive(selam.envelope);
      if (alinan.type !== 'hello') throw new Error('Selam kabul edilmedi');
      const cevap = await openPairingHelloReply(windows, davet, selam, alinan.reply);

      const acma = await createPairingReveal(windows, davet, selam, cevap);
      await expect(oturum.receive(await sahteImzali(acma, iphone, windowsSahte))).rejects.toThrow('Eşleştirme kanıtı geçersiz.');
      await expect(oturum.receive(imzasiz(acma))).rejects.toThrow('Eşleştirme kanıtı geçersiz.');
      const acildi = await oturum.receive(acma);
      if (acildi.type !== 'reveal' || !acildi.reply) throw new Error('Açma kabul edilmedi');

      const istek = await createPairingRequest(windows, davet, selam, cevap);
      await expect(oturum.receive(await sahteImzali(istek, iphone, windowsSahte))).rejects.toThrow('Eşleştirme kanıtı geçersiz.');
      await expect(oturum.receive(imzasiz(istek))).rejects.toThrow('Eşleştirme kanıtı geçersiz.');
      expect(await oturum.receive(istek)).toMatchObject({ type: 'request', code: acildi.code });
    });

    it('ters yön: okutan cihaz adına üretilen ya da imzası silinen açma alındısı reddedilmeli', async () => {
      const { davet, selam, cevap, oturum } = await (async () => {
        const kod = JoinerCode.create(windows, saat);
        const oturum = PairingSession.forJoiner(iphone, await parseJoinerCode(kod.qrPayload, saat), saat);
        const davet = await kod.readAdvertisement(await oturum.advertisementTxt());
        if (!davet) throw new Error('İlan çözülemedi');
        const selam = await createPairingHello(windows, davet);
        const alinan = await oturum.receive(selam.envelope);
        if (alinan.type !== 'hello') throw new Error('Selam kabul edilmedi');
        return { davet, selam, oturum, cevap: await openPairingHelloReply(windows, davet, selam, alinan.reply) };
      })();
      const acildi = await oturum.receive(await createPairingReveal(windows, davet, selam, cevap));
      if (acildi.type !== 'reveal' || !acildi.reply) throw new Error('Açma kabul edilmedi');

      // Telefonun anahtarları selamın cevabında doğrulandı: alındı onlarla imzalı olmalı
      expect(cevap.inviter.algKeys).toEqual(iphone.algKeys);
      await expect(openPairingRevealAck(windows, davet, selam, cevap, await sahteImzali(acildi.reply, windows, iphoneSahte))).rejects.toThrow(PairingError);
      await expect(openPairingRevealAck(windows, davet, selam, cevap, imzasiz(acildi.reply))).rejects.toThrow(PairingError);
      await openPairingRevealAck(windows, davet, selam, cevap, acildi.reply);
    });
  });

  describe('ilk tur: kasanın tamamı karma mühürle gider, gönderen ML-DSA ile doğrulanır', () => {
    /** Motoruyla bir test cihazı: kuantuma dayanıklı anahtarlarıyla ya da onlarsız. */
    async function cihaz(ad: string, platform: DevicePlatform, destekli = true): Promise<TestCihazi> {
      const temel = await cihazOlustur(ad, platform);
      const identity = destekli ? await tam(temel.identity) : temel.identity;
      const engine = await SyncEngine.open({
        identity,
        cipher: await LocalCipher.fromRawKey(temel.rawKey),
        records: temel.records,
        registryStore: temel.registryStore,
        now: temel.now,
      });
      // Kasadaki cihaz anahtarlarını duyurmuş (kilit açılışında)
      if (destekli) await engine.announce(identity);
      return { ...temel, identity, engine };
    }

    /** Eşitleme turu, taşınan zarflarla (göndereniyle). */
    async function tur(baslatan: TestCihazi, karsi: TestCihazi, ilk?: SealedEnvelope) {
      const zarflar: Array<{ gonderen: string; zarf: SealedEnvelope }> = [];
      let mesaj: SealedEnvelope | null = ilk ?? (await baslatan.engine.startSync(karsi.identity.deviceId));
      let [gonderen, alici] = [baslatan, karsi];
      while (mesaj) {
        zarflar.push({ gonderen: gonderen.identity.publicInfo.name, zarf: mesaj });
        mesaj = await alici.engine.receive(JSON.parse(JSON.stringify(mesaj)));
        [gonderen, alici] = [alici, gonderen];
      }
      return zarflar;
    }

    /** Bugünkü yön, joinVault ve SyncCoordinator'ın sırasıyla; onaydan sonraki ilk tur zarfları. */
    async function bugunkuYon(davetEden: TestCihazi, yeni: TestCihazi) {
      const oturum = PairingSession.create(davetEden.identity, saat);
      const davet = await parseInvitation(oturum.qrPayload, saat);
      let selam: PairingHello | undefined;
      let cevap: PairingReply | undefined;
      if (davet.quantum) {
        selam = await createPairingHello(yeni.identity, davet);
        const alinan = await oturum.receive(selam.envelope);
        if (alinan.type !== 'hello') throw new Error('Selam kabul edilmedi');
        cevap = await openPairingHelloReply(yeni.identity, davet, selam, alinan.reply);
        await yeni.engine.pairWith(cevap.inviter);
      } else {
        await yeni.engine.pairWith(davet.device);
      }
      const istek = await oturum.receive(await createPairingRequest(yeni.identity, davet, selam, cevap));
      await davetEden.engine.pairWith(istek.joiner);
      return { ilk: await davetEden.engine.startSync(yeni.identity.deviceId) };
    }
    it('bugünkü yön: ilk turun bütün zarfları karma mühürlü ve imzalı; yeni cihaz QR sahibinin imzasını ilk zarftan denetler', async () => {
      const macCihazi = await cihaz('MacBook', 'macos');
      const iphoneCihazi = await cihaz('iPhone', 'ios');
      await macCihazi.engine.save(parolaKaydi('GitHub'));

      const { ilk } = await bugunkuYon(macCihazi, iphoneCihazi);
      // İmzası silinmiş ilk zarf (klasik anahtarı kırılmış Mac adına) reddedilir: yeni cihaz anahtarı turdan önce biliyor
      const { sg: _imza, ...imzasiz } = ilk;
      await expect(iphoneCihazi.engine.receive(imzasiz)).rejects.toThrow();
      const zarflar = await tur(macCihazi, iphoneCihazi, ilk);

      expect(zarflar.length).toBeGreaterThanOrEqual(3);
      for (const { zarf } of zarflar) {
        expect(zarf.kem?.map((kem) => kem.alg)).toEqual([KEM.id]);
        expect(zarf.sg).toBeDefined();
      }
      expect((await ozet(iphoneCihazi)).map((k) => k.servis)).toEqual(['GitHub']);
      expect(entryOf(iphoneCihazi.engine.registry.getDevice(macCihazi.identity.deviceId)?.algKeys, DSA.id)?.key).toBe(macCihazi.identity.publicKeyOf(DSA.id));
      expect(entryOf(macCihazi.engine.registry.getDevice(iphoneCihazi.identity.deviceId)?.algKeys, DSA.id)?.key).toBe(iphoneCihazi.identity.publicKeyOf(DSA.id));
      expect(entryOf(macCihazi.engine.registry.getDevice(iphoneCihazi.identity.deviceId)?.algKeys, KEM.id)?.key).toBe(iphoneCihazi.identity.publicKeyOf(KEM.id));
    });

    it('ters yön: ilk turun bütün zarfları karma mühürlü ve imzalı', async () => {
      const iphoneCihazi = await cihaz('iPhone', 'ios');
      const windowsCihazi = await cihaz('Masaüstü', 'windows');
      await iphoneCihazi.engine.save(parolaKaydi('GitHub'));

      const { oturum, davet, selam, cevap, yeniKod, telefonKodu } = await tersEslesme(windowsCihazi.identity, iphoneCihazi.identity);
      expect(telefonKodu).toBe(yeniKod);
      await windowsCihazi.engine.pairWith(cevap.inviter);
      await iphoneCihazi.engine.pairWith(await oturum.acceptRequest(await createPairingRequest(windowsCihazi.identity, davet, selam, cevap)));

      const zarflar = await tur(iphoneCihazi, windowsCihazi);

      for (const { zarf } of zarflar) {
        expect(zarf.kem?.map((kem) => kem.alg)).toEqual([KEM.id]);
        expect(zarf.sg).toBeDefined();
      }
      expect((await ozet(windowsCihazi)).map((k) => k.servis)).toEqual(['GitHub']);
    });

    it('karışık: desteklemeyen yeni cihaza ilk tur bugünkü mühürle gider; özetsiz QR\'da da eşleşme yürür', async () => {
      const macCihazi = await cihaz('MacBook', 'macos');
      const eskiTelefon = await cihaz('iPhone', 'ios', false);
      await macCihazi.engine.save(parolaKaydi('GitHub'));
      const { ilk } = await bugunkuYon(macCihazi, eskiTelefon);
      const zarflar = await tur(macCihazi, eskiTelefon, ilk);
      expect(zarflar.every(({ zarf }) => zarf.kem === undefined)).toBe(true);
      expect((await ozet(eskiTelefon)).map((k) => k.servis)).toEqual(['GitHub']);

      // Desteklemeyen Mac'in özetsiz QR'ı: destekleyen yeni cihaz klasik yoldan katılır
      const eskiMac = await cihaz('MacBook', 'macos', false);
      const yeniTelefon = await cihaz('iPhone', 'ios');
      await eskiMac.engine.save(parolaKaydi('Netflix'));
      const ikinci = await bugunkuYon(eskiMac, yeniTelefon);
      const zarflar2 = await tur(eskiMac, yeniTelefon, ikinci.ilk);
      expect(zarflar2.every(({ zarf }) => zarf.kem === undefined)).toBe(true);
      expect((await ozet(yeniTelefon)).map((k) => k.servis)).toEqual(['Netflix']);
    });
  });
});
