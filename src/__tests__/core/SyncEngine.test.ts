// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { DeviceIdentity } from '@/core/crypto/DeviceIdentity';
import { LocalCipher } from '@/core/crypto/LocalCipher';
import { openEnvelope, sealEnvelope } from '@/core/crypto/envelope';
import { generateKemKeyPair } from '@/core/crypto/kem';
import { ML_DSA_87, ML_KEM_1024, entryOf } from '@/core/crypto/algorithms';
import { randomBytes } from '@/core/crypto/primitives';
import { bytesToBase64Url, bytesToUtf8, utf8ToBytes } from '@/core/encoding';
import { SyncEngine, type EngineChange } from '@/core/sync/SyncEngine';
import { DeviceRegistry } from '@/core/sync/DeviceRegistry';
import { knowledgeDigest, storedKnowledge } from '@/core/sync/knowledge';
import { HybridLogicalClock } from '@/core/hlc';
import { EngineClosedError, EnvelopeError, IdentityError, SyncProtocolError, UntrustedDeviceError } from '@/core/errors';
import type { RecordPayload, SealedEnvelope } from '@/core/types';
import {
  BASLANGIC_MS,
  cihazOlustur,
  eslestir,
  flipByte,
  ozet,
  senkronize,
  parolaKaydi,
  tekTur,
  yenidenAc,
} from './coreTestHelpers';

const BIR_DAKIKA_MS = 60 * 1000;
const BIR_GUN_MS = 24 * 60 * BIR_DAKIKA_MS;

describe('SyncEngine - Sunucusuz eşitleme motoru', () => {
  describe('Yerel işlemler (önce yerele yazma)', () => {
    it('kaydedilen parola listede görünmeli', async () => {
      // Arrange
      const mac = await cihazOlustur('Mac', 'macos');

      // Act
      const kayit = await mac.engine.save(parolaKaydi('GitHub'));

      // Assert
      expect(await mac.engine.list()).toEqual([kayit]);
      expect(await mac.engine.get(kayit.id)).toEqual(kayit);
    });

    it('güncelleme aynı kimliği korumalı ve zaman damgasını artırmalı', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const ilk = await mac.engine.save(parolaKaydi('GitHub', 'eski'));

      const guncel = await mac.engine.save(parolaKaydi('GitHub', 'yeni'), ilk.id);

      expect(guncel.id).toBe(ilk.id);
      expect(HybridLogicalClock.compare(guncel.hlc, ilk.hlc)).toBeGreaterThan(0);
      expect(await mac.engine.list()).toEqual([guncel]);
    });

    it('silinen kayıt listeden çıkmalı ama silme işareti saklanmalı', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const kayit = await mac.engine.save(parolaKaydi('GitHub'));

      expect(await mac.engine.remove(kayit.id)).toBe(true);

      expect(await mac.engine.list()).toEqual([]);
      expect(await mac.engine.get(kayit.id)).toBeUndefined();
      const saklananlar = await mac.records.getAll();
      expect(saklananlar).toHaveLength(1);
      expect(saklananlar[0].deleted).toBe(true);
      expect(await mac.engine.remove('olmayan-kayit')).toBe(false);
      expect(await mac.engine.remove(kayit.id)).toBe(false);
    });

    it('geçersiz kimlik veya içerikle kaydetme reddedilmeli', async () => {
      const mac = await cihazOlustur('Mac', 'macos');

      await expect(mac.engine.save(parolaKaydi('A'), '')).rejects.toThrow();
      await expect(mac.engine.save(parolaKaydi('A'), 'x'.repeat(201))).rejects.toThrow();
      await expect(mac.engine.save(null as unknown as RecordPayload)).rejects.toThrow();

      expect(await mac.engine.list()).toEqual([]);
    });

    it('toplu kayıt tek yazmada saklanmalı ve verilen kimlikleri korumalı', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const yazmalar: number[] = [];
      const putMany = mac.records.putMany.bind(mac.records);
      mac.records.putMany = (kayitlar) => {
        yazmalar.push(kayitlar.length);
        return putMany(kayitlar);
      };

      const kayitlar = await mac.engine.saveMany([
        { id: 'v3-github', payload: parolaKaydi('GitHub') },
        { payload: parolaKaydi('Gmail') },
      ]);

      expect(yazmalar).toEqual([2]);
      expect(kayitlar[0].id).toBe('v3-github');
      expect(HybridLogicalClock.compare(kayitlar[1].hlc, kayitlar[0].hlc)).toBeGreaterThan(0);
      expect(await mac.engine.list()).toHaveLength(2);
      expect(await mac.engine.get('v3-github')).toEqual(kayitlar[0]);
    });

    it('toplu kayıtta tek bir geçersiz girdi hiçbir şeyin yazılmamasına yol açmalı', async () => {
      const mac = await cihazOlustur('Mac', 'macos');

      await expect(mac.engine.saveMany([{ payload: parolaKaydi('A') }, { id: '', payload: parolaKaydi('B') }])).rejects.toThrow();
      await expect(mac.engine.saveMany([{ payload: parolaKaydi('A') }, { payload: null as unknown as RecordPayload }])).rejects.toThrow();

      expect(await mac.engine.list()).toEqual([]);
      expect(await mac.records.getAll()).toEqual([]);
    });

    it('depoda düz metin parola bulunmamalı', async () => {
      const mac = await cihazOlustur('Mac', 'macos');

      await mac.engine.save(parolaKaydi('Banka', 'Cok-Gizli-987'));

      expect(JSON.stringify(await mac.records.getAll())).not.toContain('Cok-Gizli-987');
    });

    it('yeniden açılınca veriler ve saat sırası korunmalı', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const ilk = await mac.engine.save(parolaKaydi('GitHub'));

      // Platform katmanı anahtarları işletim sistemi deposundan geri yükler; cihaz saati bir saat geri gitmiş olsun
      const ac = async (now: () => number) =>
        SyncEngine.open({
          identity: await DeviceIdentity.restore(mac.exported),
          cipher: await LocalCipher.fromRawKey(mac.rawKey),
          records: mac.records,
          registryStore: mac.registryStore,
          now,
        });
      const yeniden = await ac(() => BASLANGIC_MS - 60 * BIR_DAKIKA_MS);
      const ikinci = await yeniden.save(parolaKaydi('GitLab'));

      expect(await yeniden.get(ilk.id)).toEqual(ilk);
      expect(HybridLogicalClock.compare(ikinci.hlc, ilk.hlc)).toBeGreaterThan(0);

      // Bir günden çok geri gittiyse yeni kayıt saati izler (ileri tarihli kendi damgasından devam etmez, inceleme bulgusu
      // S4); var olan kaydın düzenlemesi yine onun damgasını geçer
      const pilBitti = await ac(() => 1_000);
      const yeni = await pilBitti.save(parolaKaydi('Gmail'));
      const {
        records: [duzenleme],
      } = await pilBitti.update([ilk.id], () => [{ id: ilk.id, payload: parolaKaydi('GitHub', 'yeni') }]);
      expect(HybridLogicalClock.parse(yeni.hlc).wallMs).toBe(1_000);
      expect(HybridLogicalClock.compare(duzenleme.hlc, ilk.hlc)).toBeGreaterThan(0);
    });

    it('bozulan bir kayıt listeyi düşürmemeli ve silinebilmeli', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const github = await mac.engine.save(parolaKaydi('GitHub'));
      await mac.engine.save(parolaKaydi('Gmail'));
      const saklanan = (await mac.records.get(github.id))!;
      await mac.records.putMany([{ ...saklanan, ciphertext: flipByte(saklanan.ciphertext) }]);

      const yeniMac = await yenidenAc(mac);

      expect((await ozet(yeniMac)).map((k) => k.servis)).toEqual(['Gmail']);
      expect(await yeniMac.engine.get(github.id)).toBeUndefined();
      expect(yeniMac.engine.unreadableRecordIds()).toEqual([github.id]);

      expect(await yeniMac.engine.remove(github.id)).toBe(true);
      expect(yeniMac.engine.unreadableRecordIds()).toEqual([]);
    });

    it('uygulama açıkken bozulan kayıt da listeyi düşürmemeli', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const github = await mac.engine.save(parolaKaydi('GitHub'));
      await mac.engine.save(parolaKaydi('Gmail'));
      const saklanan = (await mac.records.get(github.id))!;

      await mac.records.putMany([{ ...saklanan, ciphertext: flipByte(saklanan.ciphertext) }]);

      expect((await ozet(mac)).map((k) => k.servis)).toEqual(['Gmail']);
      expect(mac.engine.unreadableRecordIds()).toEqual([github.id]);
    });

    it('depodaki başka cihaza ait ileri tarihli damga açılışta saati kilitlememeli', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const cipher = await LocalCipher.fromRawKey(mac.rawKey);
      const gelecek = HybridLogicalClock.format({ wallMs: BASLANGIC_MS + 300 * BIR_GUN_MS, counter: 0, nodeId: 'baskaCihaz' });
      await mac.records.putMany([
        await cipher.encryptRecord({ id: 'eski-kayit', hlc: gelecek, deleted: false, payload: parolaKaydi('Eski') }),
      ]);

      const yeniMac = await yenidenAc(mac);
      const kayit = await yeniMac.engine.save(parolaKaydi('Yeni'));

      expect(HybridLogicalClock.parse(kayit.hlc).wallMs).toBe(BASLANGIC_MS);
    });
  });

  describe('İki cihaz arası eşitleme', () => {
    it('eşleşmiş iki cihaz kayıtlarını karşılıklı almalı', async () => {
      // Arrange
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      await eslestir(mac, iphone);
      await mac.engine.save(parolaKaydi('GitHub'));
      await mac.engine.save(parolaKaydi('Gmail'));
      await iphone.engine.save(parolaKaydi('Banka'));

      // Act
      const mesajSayisi = await senkronize(mac, iphone);

      // Assert
      expect(mesajSayisi).toBe(3);
      expect(await ozet(mac)).toHaveLength(3);
      expect(await ozet(iphone)).toEqual(await ozet(mac));
    });

    it('aynı kayıt iki cihazda düzenlenirse son düzenleme kazanmalı', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      await eslestir(mac, iphone);
      const kayit = await mac.engine.save(parolaKaydi('GitHub', 'ilk'));
      await senkronize(mac, iphone);

      mac.saat.set(BASLANGIC_MS + 10_000);
      await mac.engine.save(parolaKaydi('GitHub', 'mac-degisikligi'), kayit.id);
      iphone.saat.set(BASLANGIC_MS + 20_000);
      await iphone.engine.save(parolaKaydi('GitHub', 'iphone-degisikligi'), kayit.id);
      await senkronize(mac, iphone);

      for (const cihaz of [mac, iphone]) {
        expect((await ozet(cihaz)).map((k) => k.parola)).toEqual(['iphone-degisikligi']);
      }
    });

    it('silme diğer cihaza yayılmalı ve daha eski bir düzenleme kaydı geri getirmemeli', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      await eslestir(mac, iphone);
      const kayit = await mac.engine.save(parolaKaydi('GitHub'));
      await senkronize(mac, iphone);

      iphone.saat.set(BASLANGIC_MS + 5_000);
      await iphone.engine.save(parolaKaydi('GitHub', 'eski-duzenleme'), kayit.id);
      mac.saat.set(BASLANGIC_MS + 10_000);
      await mac.engine.remove(kayit.id);
      await senkronize(iphone, mac);

      expect(await mac.engine.list()).toEqual([]);
      expect(await iphone.engine.list()).toEqual([]);
    });

    it('taşınan mesajlarda düz metin parola bulunmamalı', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      await eslestir(mac, iphone);
      await mac.engine.save(parolaKaydi('Banka', 'Cok-Gizli-987'));

      const istek = await iphone.engine.startSync(mac.engine.deviceId);
      const cevap = await mac.engine.receive(istek);

      expect(cevap).not.toBeNull();
      expect(JSON.stringify(cevap)).not.toContain('Cok-Gizli-987');
    });

    it('yakalanıp tekrar gönderilen mesaj reddedilmeli ve veriyi bozmamalı', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      await eslestir(mac, iphone);
      await mac.engine.save(parolaKaydi('GitHub'));
      await iphone.engine.save(parolaKaydi('Banka'));

      const ozetMesaji = await mac.engine.startSync(iphone.engine.deviceId);
      const fark = await iphone.engine.receive(ozetMesaji);
      const sonMesaj = await mac.engine.receive(fark!);
      expect(await iphone.engine.receive(sonMesaj!)).toBeNull();

      // Kullanılmış oturuma ait mesajlar reddedilir
      await expect(iphone.engine.receive(sonMesaj!)).rejects.toThrow(SyncProtocolError);
      await expect(mac.engine.receive(fark!)).rejects.toThrow(SyncProtocolError);
      // Tekrar gönderilen özet de reddedilir (inceleme bulgusu G6)
      await expect(iphone.engine.receive(ozetMesaji)).rejects.toThrow(SyncProtocolError);

      expect(await ozet(iphone)).toEqual(await ozet(mac));
      expect(await ozet(mac)).toHaveLength(2);
    });

    it('yeniden başlatılan cihaz yakalanmış mesajı tekrar kabul etmemeli', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      await eslestir(mac, iphone);
      await mac.engine.save(parolaKaydi('GitHub'));

      const ozetMesaji = await mac.engine.startSync(iphone.engine.deviceId);
      const fark = await iphone.engine.receive(ozetMesaji);
      const sonMesaj = await mac.engine.receive(fark!);
      await iphone.engine.receive(sonMesaj!);

      const yeniIphone = await yenidenAc(iphone);
      const yeniMac = await yenidenAc(mac);

      await expect(yeniIphone.engine.receive(sonMesaj!)).rejects.toThrow(SyncProtocolError);
      await expect(yeniMac.engine.receive(fark!)).rejects.toThrow(SyncProtocolError);
    });

    it('zaman aşımına uğrayan oturumun cevabı reddedilmeli', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      await eslestir(mac, iphone);

      const fark = await iphone.engine.receive(await mac.engine.startSync(iphone.engine.deviceId));
      mac.saat.ilerlet(3 * BIR_DAKIKA_MS);

      await expect(mac.engine.receive(fark!)).rejects.toThrow(SyncProtocolError);
    });

    it('saatleri farklı iki cihaz eşitlenebilmeli ve saat farkı bildirilmeli', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      await eslestir(mac, iphone);
      iphone.saat.ilerlet(15 * BIR_DAKIKA_MS);
      await mac.engine.save(parolaKaydi('GitHub'));

      await senkronize(mac, iphone);

      expect((await ozet(iphone)).map((k) => k.servis)).toEqual(['GitHub']);
      expect(mac.engine.clockOffsetWith(iphone.engine.deviceId)).toBe(15 * BIR_DAKIKA_MS);
      expect(iphone.engine.clockOffsetWith(mac.engine.deviceId)).toBe(-15 * BIR_DAKIKA_MS);
    });

    describe('Turu açan özetin tekrarı (inceleme bulgusu G6)', () => {
      it('yakalanıp yeniden gönderilen özet cevaplanmamalı: kayıt çözülmemeli, gerçek turun oturumu düşmemeli', async () => {
        const mac = await cihazOlustur('Mac', 'macos');
        const iphone = await cihazOlustur('iPhone', 'ios');
        await eslestir(mac, iphone);
        await mac.engine.save(parolaKaydi('GitHub'));
        await mac.engine.save(parolaKaydi('Gmail'));
        await iphone.engine.save(parolaKaydi('Banka'));
        const okunan: string[] = [];
        const get = mac.records.get.bind(mac.records);
        mac.records.get = (id) => {
          okunan.push(id);
          return get(id);
        };

        const ozetMesaji = await iphone.engine.startSync(mac.engine.deviceId);
        const fark = await mac.engine.receive(ozetMesaji);
        expect(okunan).toHaveLength(2);

        // Aynı ağdaki biri özeti bekleyen oturum sınırından (32) fazla kez yeniden gönderir
        for (let i = 0; i < 40; i++) {
          await expect(mac.engine.receive(JSON.parse(JSON.stringify(ozetMesaji)))).rejects.toThrow(SyncProtocolError);
        }
        expect(okunan).toHaveLength(2);

        // Gerçek tur sürer: Mac'in cevap verdiği oturum düşmedi
        const sonMesaj = await iphone.engine.receive(fark!);
        expect(await mac.engine.receive(sonMesaj!)).toBeNull();
        expect(await ozet(mac)).toHaveLength(3);
        expect(await ozet(iphone)).toEqual(await ozet(mac));
      });

      it('eşin en yeni özetinden 10 dakika önce gönderilmiş özet reddedilmeli, pencere içinde gecikmiş özet bir kez cevaplanmalı', async () => {
        const mac = await cihazOlustur('Mac', 'macos');
        const iphone = await cihazOlustur('iPhone', 'ios');
        await eslestir(mac, iphone);
        // Saatlerin birbirini tutmaması önemsiz: iPhone'un özetleri iPhone'un kendi saatleriyle karşılaştırılır
        iphone.saat.ilerlet(3 * 60 * BIR_DAKIKA_MS);

        const eski = await iphone.engine.startSync(mac.engine.deviceId);
        iphone.saat.ilerlet(2 * BIR_DAKIKA_MS);
        const gecikmis = await iphone.engine.startSync(mac.engine.deviceId);
        iphone.saat.ilerlet(9 * BIR_DAKIKA_MS);
        expect(await tekTur(iphone, mac)).toBe(3);

        // Hiç ulaştırılmamış, en yeni özetten 11 dakika önce gönderilmiş özet
        await expect(mac.engine.receive(eski)).rejects.toThrow(SyncProtocolError);
        // En yenisinden 9 dakika önce gönderilmiş, yolda gecikmiş özet: bir kez cevaplanır
        expect(await mac.engine.receive(gecikmis)).not.toBeNull();
        await expect(mac.engine.receive(gecikmis)).rejects.toThrow(SyncProtocolError);
      });

      it('saat farkı gecikmiş özetten değil, oturuma bağlı mesajdan ölçülmeli', async () => {
        const mac = await cihazOlustur('Mac', 'macos');
        const iphone = await cihazOlustur('iPhone', 'ios');
        await eslestir(mac, iphone);
        iphone.saat.ilerlet(15 * BIR_DAKIKA_MS);
        const gecikmis = await iphone.engine.startSync(mac.engine.deviceId);
        await tekTur(iphone, mac);
        expect(mac.engine.clockOffsetWith(iphone.engine.deviceId)).toBe(15 * BIR_DAKIKA_MS);

        // Özet 5 dakika sonra ulaşır: ondan ölçülseydi fark 10 dakika görünürdü
        mac.saat.ilerlet(5 * BIR_DAKIKA_MS);
        iphone.saat.ilerlet(5 * BIR_DAKIKA_MS);
        expect(await mac.engine.receive(gecikmis)).not.toBeNull();
        expect(mac.engine.clockOffsetWith(iphone.engine.deviceId)).toBe(15 * BIR_DAKIKA_MS);
      });

      it('saati 10 dakikadan fazla geri alınan eşin özeti reddedilmeli; bu cihazın başlattığı turdan sonra yine kabul edilmeli', async () => {
        const mac = await cihazOlustur('Mac', 'macos');
        const iphone = await cihazOlustur('iPhone', 'ios');
        await eslestir(mac, iphone);
        await tekTur(iphone, mac);

        // iPhone'un saati bir saat geri alındı
        iphone.saat.set(BASLANGIC_MS - 60 * BIR_DAKIKA_MS);
        await iphone.engine.save(parolaKaydi('Banka'));
        await expect(tekTur(iphone, mac)).rejects.toThrow(SyncProtocolError);

        // Mac'in başlattığı tur iki yöne de veri taşır; Mac iPhone'un bugünkü saatini oturuma bağlı cevaptan öğrenir
        expect(await tekTur(mac, iphone)).toBe(3);
        expect((await ozet(mac)).map((k) => k.servis)).toEqual(['Banka']);
        expect(await tekTur(iphone, mac)).toBe(3);
        expect(mac.engine.clockOffsetWith(iphone.engine.deviceId)).toBe(-60 * BIR_DAKIKA_MS);
      });

      it('hatırlanan özet sınırı aşılınca unutulan özet de yeniden oynatılamamalı', async () => {
        const mac = await cihazOlustur('Mac', 'macos');
        const iphone = await cihazOlustur('iPhone', 'ios');
        await eslestir(mac, iphone);
        const ozetler: SealedEnvelope[] = [];
        let ulasmayan: SealedEnvelope | undefined;
        for (let i = 0; i < 260; i++) {
          iphone.saat.ilerlet(1_000);
          const ozetMesaji = await iphone.engine.startSync(mac.engine.deviceId);
          // Aynı anda gönderilmiş, yakalanıp Mac'e hiç ulaştırılmamış bir özet
          if (i === 3) ulasmayan = await iphone.engine.startSync(mac.engine.deviceId);
          await mac.engine.receive(ozetMesaji);
          ozetler.push(ozetMesaji);
        }

        // Mac son 256 özeti hatırlar. Unutulan ilk dördü (en son unutulan, defalarca da) ve hatırlananlar reddedilir
        for (const i of [0, 3, 3, 3, 4, 259]) {
          await expect(mac.engine.receive(ozetler[i])).rejects.toThrow(SyncProtocolError);
        }
        // Unutulanla aynı anda gönderilmiş özet de: unutma gerçekten oldu, eşik unutulanın ardına geçti
        await expect(mac.engine.receive(ulasmayan!)).rejects.toThrow(SyncProtocolError);
        iphone.saat.ilerlet(1_000);
        expect(await tekTur(iphone, mac)).toBe(3);
      });
    });

    it('eşitleme sırasında yapılan yerel yazmalar kaybolmamalı', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      await eslestir(mac, iphone);

      await Promise.all([
        senkronize(mac, iphone),
        mac.engine.save(parolaKaydi('A')),
        iphone.engine.save(parolaKaydi('B')),
        mac.engine.save(parolaKaydi('C')),
      ]);
      await senkronize(mac, iphone);

      expect(await ozet(mac)).toHaveLength(3);
      expect(await ozet(iphone)).toEqual(await ozet(mac));
    });

    it('çok ileri tarihli kayıt kabul edilmemeli', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      await eslestir(mac, iphone);

      // iPhone'un saati bir süre 2 gün ileride kalmış, kayıt o sırada yazılmış, sonra saat düzelmiş
      iphone.saat.set(BASLANGIC_MS + 2 * BIR_GUN_MS);
      await iphone.engine.save(parolaKaydi('Gelecek'));
      iphone.saat.set(BASLANGIC_MS);
      await mac.engine.save(parolaKaydi('Normal'));
      await senkronize(mac, iphone);

      expect((await ozet(mac)).map((k) => k.servis)).toEqual(['Normal']);
      expect((await ozet(iphone)).map((k) => k.servis).sort()).toEqual(['Gelecek', 'Normal']);
    });

    it('boyut sınırını aşan mesaj reddedilmeli', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios', { maxEnvelopeLength: 2_000 });
      await eslestir(mac, iphone);
      for (let i = 0; i < 20; i++) {
        await mac.engine.save(parolaKaydi(`Servis${i}`));
      }

      const cevap = await mac.engine.receive(await iphone.engine.startSync(mac.engine.deviceId));

      await expect(iphone.engine.receive(cevap!)).rejects.toThrow(SyncProtocolError);
      expect(await iphone.engine.list()).toEqual([]);
    });

    it('büyük farklar mesaj başına kayıt sınırıyla parça parça aktarılmalı', async () => {
      const mac = await cihazOlustur('Mac', 'macos', { maxRecordsPerMessage: 5 });
      const iphone = await cihazOlustur('iPhone', 'ios', { maxRecordsPerMessage: 5 });
      await eslestir(mac, iphone);
      for (let i = 0; i < 12; i++) {
        await mac.engine.save(parolaKaydi(`Mac${i}`));
      }
      for (let i = 0; i < 7; i++) {
        await iphone.engine.save(parolaKaydi(`iPhone${i}`));
      }

      await tekTur(mac, iphone);

      // Her yönde en fazla 5 kayıt aktarılır, kalanlar sonraki turlara kalır
      expect(await ozet(mac)).toHaveLength(12 + 5);
      expect(await ozet(iphone)).toHaveLength(7 + 5);
      expect(mac.engine.needsAnotherRound(iphone.engine.deviceId)).toBe(true);

      await senkronize(mac, iphone);

      expect(await ozet(mac)).toHaveLength(19);
      expect(await ozet(iphone)).toEqual(await ozet(mac));
      expect(mac.engine.needsAnotherRound(iphone.engine.deviceId)).toBe(false);
    });

    it('cevaplayan, tek turda kendi sınırından fazla kayıt istememeli', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios', { maxRecordsPerMessage: 5 });
      await eslestir(mac, iphone);
      for (let i = 0; i < 12; i++) {
        await mac.engine.save(parolaKaydi(`Mac${i}`));
      }

      await tekTur(mac, iphone);
      expect(await ozet(iphone)).toHaveLength(5);

      await senkronize(mac, iphone);
      expect(await ozet(iphone)).toHaveLength(12);
    });

    it('başlatanın kayıt sınırı daha küçükse kalanlar sonraki turlarda gönderilmeli', async () => {
      const mac = await cihazOlustur('Mac', 'macos', { maxRecordsPerMessage: 5 });
      const iphone = await cihazOlustur('iPhone', 'ios');
      await eslestir(mac, iphone);
      for (let i = 0; i < 12; i++) {
        await mac.engine.save(parolaKaydi(`Mac${i}`));
      }

      await senkronize(mac, iphone);

      expect(await ozet(iphone)).toHaveLength(12);
    });

    it('oturum değeri sadece açıldığı cihazla kullanılabilmeli', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      const android = await cihazOlustur('Android', 'android');
      await eslestir(mac, iphone);
      await eslestir(mac, android);
      const ozetMesaji = await mac.engine.startSync(iphone.engine.deviceId);
      const { plaintext } = await openEnvelope(iphone.identity, () => mac.identity.publicInfo, ozetMesaji);
      const { session } = JSON.parse(bytesToUtf8(plaintext));

      // Güvenilir başka bir cihaz, Mac'in iPhone ile açtığı oturumun değerini kullanmaya çalışıyor
      const sahte = {
        type: 'delta',
        session,
        sentAt: BASLANGIC_MS,
        next: bytesToBase64Url(randomBytes(16)),
        want: { records: [], ops: [] },
        records: [],
        ops: [],
      };
      const zarf = await sealEnvelope(android.identity, mac.identity.publicInfo, utf8ToBytes(JSON.stringify(sahte)));

      await expect(mac.engine.receive(zarf)).rejects.toThrow(SyncProtocolError);
    });

    it('karşı taraftaki geçersiz kimlikli bir kayıt eşitlemeyi durdurmamalı', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      await eslestir(mac, iphone);
      await mac.engine.save(parolaKaydi('GitHub'));
      // Örneğin eski bir sürümün yazdığı geçersiz kimlikli kayıt
      const cipher = await LocalCipher.fromRawKey(mac.rawKey);
      const hlc = HybridLogicalClock.format({ wallMs: BASLANGIC_MS, counter: 99, nodeId: mac.engine.deviceId });
      await mac.records.putMany([
        await cipher.encryptRecord({ id: 'x'.repeat(300), hlc, deleted: false, payload: parolaKaydi('Bozuk') }),
      ]);
      const yeniMac = await yenidenAc(mac);

      await senkronize(yeniMac, iphone);
      await senkronize(iphone, yeniMac);

      expect((await ozet(iphone)).map((k) => k.servis)).toEqual(['GitHub']);
    });

    it('mesajdaki geçersiz girdiler atlanmalı, geçerli kayıtlar işlenmeli', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      await eslestir(mac, iphone);
      const ozetMesaji = await mac.engine.startSync(iphone.engine.deviceId);
      const { plaintext } = await openEnvelope(iphone.identity, () => mac.identity.publicInfo, ozetMesaji);
      const { session } = JSON.parse(bytesToUtf8(plaintext));
      const hlc = HybridLogicalClock.format({ wallMs: BASLANGIC_MS, counter: 1, nodeId: iphone.engine.deviceId });

      // Güvenilir ama hatalı bir cihazın, geçerli ve geçersiz girdileri karışık içeren cevabı
      const cevap = {
        type: 'delta',
        session,
        sentAt: BASLANGIC_MS,
        next: bytesToBase64Url(randomBytes(16)),
        want: { records: ['', 42], ops: [7] },
        records: [
          { id: 'gecerli-kayit', hlc, deleted: false, payload: parolaKaydi('Gecerli') },
          { id: '', hlc, deleted: false, payload: parolaKaydi('BosKimlik') },
          { id: 'bozuk-damga', hlc: 'bozuk', deleted: false, payload: parolaKaydi('BozukDamga') },
          { id: 'icerik-yok', hlc, deleted: false },
          42,
        ],
        ops: ['islem-degil'],
      };
      const zarf = await sealEnvelope(iphone.identity, mac.identity.publicInfo, utf8ToBytes(JSON.stringify(cevap)));

      expect(await mac.engine.receive(zarf)).not.toBeNull();
      expect((await ozet(mac)).map((k) => k.servis)).toEqual(['Gecerli']);
    });

    it('bozulan kayıt karşı cihazdaki sağlam kopyasından onarılmalı', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      await eslestir(mac, iphone);
      const github = await mac.engine.save(parolaKaydi('GitHub'));
      await mac.engine.save(parolaKaydi('Gmail'));
      await senkronize(mac, iphone);
      const saklanan = (await mac.records.get(github.id))!;
      await mac.records.putMany([{ ...saklanan, ciphertext: flipByte(saklanan.ciphertext) }]);
      const yeniMac = await yenidenAc(mac);

      await senkronize(yeniMac, iphone);

      expect((await ozet(yeniMac)).map((k) => k.servis).sort()).toEqual(['GitHub', 'Gmail']);
      expect(yeniMac.engine.unreadableRecordIds()).toEqual([]);
    });
  });

  describe('Cihaz adı', () => {
    it('değişen ad kendine imzalı işlemle bütün eşlere yayılmalı; kimlik ve eşitleme aynı kalmalı', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      const tablet = await cihazOlustur('Tablet', 'android');
      await eslestir(mac, iphone);
      await eslestir(iphone, tablet);
      await senkronize(iphone, tablet);

      const yeni = mac.identity.withName('Deniz’in MacBook’u');
      await mac.engine.announce(yeni);
      await mac.engine.save(parolaKaydi('GitHub'));
      await senkronize(mac, iphone);
      await senkronize(iphone, tablet);

      expect(yeni.deviceId).toBe(mac.identity.deviceId);
      for (const cihaz of [mac, iphone, tablet]) {
        expect(cihaz.engine.registry.getDevice(mac.identity.deviceId)?.name).toBe('Deniz’in MacBook’u');
      }
      expect(await tablet.engine.list()).toHaveLength(1);
    });

    it('başka bir cihazın kimliğiyle ad değiştirilememeli', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');

      await expect(mac.engine.announce(iphone.identity.withName('Mac'))).rejects.toThrow(IdentityError);
    });
  });

  describe('Karma mühür (ML-KEM-1024)', () => {
    it('ML-KEM anahtarını duyuran cihazlar birbirine karma mühürle yazmalı; duyurmayan cihazla bugünkü mühürle', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      const tablet = await cihazOlustur('Tablet', 'android');
      await eslestir(mac, iphone);
      await eslestir(mac, tablet);
      // Mac'in ve tabletin çalışma ortamı ML-KEM'i destekliyor, iPhone'unki henüz desteklemiyor
      await mac.engine.announce(await mac.identity.withKem(ML_KEM_1024.id, await generateKemKeyPair(ML_KEM_1024)));
      await tablet.engine.announce(await tablet.identity.withKem(ML_KEM_1024.id, await generateKemKeyPair(ML_KEM_1024)));

      await mac.engine.save(parolaKaydi('GitHub'));
      await senkronize(mac, tablet);
      await tablet.engine.save(parolaKaydi('Gmail'));
      await senkronize(tablet, mac);
      await senkronize(mac, iphone);

      for (const cihaz of [mac, iphone, tablet]) {
        expect((await ozet(cihaz)).map((k) => k.servis).sort()).toEqual(['GitHub', 'Gmail']);
      }
      expect(entryOf(iphone.engine.registry.getDevice(tablet.identity.deviceId)?.algKeys, ML_KEM_1024.id)).toBeDefined();
      expect((await mac.engine.startSync(tablet.identity.deviceId)).kem?.map((kem) => kem.alg)).toEqual([ML_KEM_1024.id]);
      expect((await tablet.engine.startSync(mac.identity.deviceId)).kem?.map((kem) => kem.alg)).toEqual([ML_KEM_1024.id]);
      expect((await mac.engine.startSync(iphone.identity.deviceId)).kem).toBeUndefined();
      expect((await iphone.engine.startSync(mac.identity.deviceId)).kem).toBeUndefined();
    });
  });

  describe('ML-DSA-87: kuantuma dayanıklı imza (3.14)', () => {
    /** Çalışma ortamı ML-DSA'yı destekliyor: cihaz anahtarını duyurur (kimliği aynı kalır). */
    const gecir = async (cihaz: Awaited<ReturnType<typeof cihazOlustur>>) => {
      const kimlik = await cihaz.identity.withSignature(ML_DSA_87.id, randomBytes(32));
      await cihaz.engine.announce(kimlik);
      return kimlik;
    };
    const guncelleme = (kayitlar: unknown[] = [], islemler: unknown[] = []) =>
      utf8ToBytes(JSON.stringify({ type: 'update', records: kayitlar, ops: islemler, sentAt: BASLANGIC_MS }));

    it('geçen cihazlar: duyuru önceki klasik işlemleri onaylamalı, mektuplar imzalı gitmeli; kimlik ve güven listesi değişmemeli', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      await eslestir(mac, iphone);
      await senkronize(mac, iphone);
      const onceki = mac.engine.registry.trustedDevices().map((cihaz) => cihaz.deviceId);

      const macPq = await gecir(mac);
      const iphonePq = await gecir(iphone);
      await mac.engine.save(parolaKaydi('GitHub'));
      await senkronize(mac, iphone);

      expect(macPq.deviceId).toBe(mac.identity.deviceId);
      expect(iphone.engine.registry.trustedDevices().map((cihaz) => cihaz.deviceId)).toEqual(onceki);
      expect(entryOf(iphone.engine.registry.getDevice(mac.engine.deviceId)?.algKeys, ML_DSA_87.id)?.key).toBe(macPq.publicKeyOf(ML_DSA_87.id));
      expect(entryOf(mac.engine.registry.getDevice(iphone.engine.deviceId)?.algKeys, ML_DSA_87.id)?.key).toBe(iphonePq.publicKeyOf(ML_DSA_87.id));
      const duyuru = mac.engine.registry.getOps().find((op) => op.actor.deviceId === mac.engine.deviceId && op.targetId === mac.engine.deviceId);
      expect(duyuru?.target?.priorOps).toEqual([{ alg: ML_DSA_87.id, ops: [expect.any(String)] }]);
      expect((await mac.engine.sealUpdate(iphone.engine.deviceId, [], [])).sg).toBeDefined();
      expect((await mac.engine.startSync(iphone.engine.deviceId)).sg).toBeDefined();
      expect((await ozet(iphone)).map((k) => k.servis)).toEqual(['GitHub']);
    });

    it('anahtarı bilinen göndericinin imzası silinmiş ya da klasik anahtarı kırılarak uydurulmuş mesajı reddedilmeli', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      const saldirgan = await cihazOlustur('Saldırgan', 'android');
      await eslestir(mac, iphone);
      await gecir(mac);
      await gecir(iphone);
      await senkronize(mac, iphone);

      const { sg: _sg, ...imzasiz } = await mac.engine.sealUpdate(iphone.engine.deviceId, [], []);
      await expect(iphone.engine.receiveLetter(imzasiz)).rejects.toThrow(EnvelopeError);
      const { sg: _ozetImzasi, ...imzasizOzet } = await mac.engine.startSync(iphone.engine.deviceId);
      await expect(iphone.engine.receive(imzasizOzet)).rejects.toThrow(EnvelopeError);

      // Kuantum bilgisayarlı saldırgan Mac'in klasik anahtarlarını bulmuş: kendi cihazını eklettirmek ister
      const uydurma = await DeviceRegistry.createAddOp(
        mac.identity,
        saldirgan.identity.publicInfo,
        HybridLogicalClock.format({ wallMs: BASLANGIC_MS + 1, counter: 0, nodeId: mac.engine.deviceId })
      );
      const iphoneBilgisi = iphone.engine.registry.getDevice(iphone.engine.deviceId)!;
      const sahteMac = await mac.identity.withSignature(ML_DSA_87.id, randomBytes(32));
      for (const zarf of [
        await sealEnvelope(mac.identity, iphoneBilgisi, guncelleme([], [uydurma])),
        await sealEnvelope(sahteMac, iphoneBilgisi, guncelleme([], [uydurma])),
      ]) {
        await expect(iphone.engine.receiveLetter(zarf)).rejects.toThrow(EnvelopeError);
      }
      expect(iphone.engine.registry.hasOp(uydurma.opId)).toBe(false);
      expect(iphone.engine.registry.isTrusted(saldirgan.engine.deviceId)).toBe(false);
    });

    it('cihaz kendi adına uydurulmuş işlemi (kendi ML-DSA imzası olmadan) başkasından almamalı', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      const saldirgan = await cihazOlustur('Saldırgan', 'android');
      await eslestir(mac, iphone);
      await gecir(mac);
      // Geçiş anı: iPhone henüz geçmemiş, Mac'in klasik anahtarıyla uydurulan işlemi kabul eder ve Mac'e geri verir
      const uydurma = await DeviceRegistry.createAddOp(
        mac.identity,
        saldirgan.identity.publicInfo,
        HybridLogicalClock.format({ wallMs: BASLANGIC_MS + 1, counter: 0, nodeId: mac.engine.deviceId })
      );
      const zarf = await sealEnvelope(mac.identity, iphone.identity.publicInfo, guncelleme([], [uydurma]));
      await iphone.engine.receiveLetter(zarf);
      await senkronize(iphone, mac);

      expect(mac.engine.registry.hasOp(uydurma.opId)).toBe(false);
      expect(mac.engine.registry.isTrusted(saldirgan.engine.deviceId)).toBe(false);
      // Desteklemeyen iPhone uydurmayı ayırt edemez; ML-DSA'ya geçince Mac'in duyurusuyla uydurma orada da düşer
      expect(iphone.engine.registry.isTrusted(saldirgan.engine.deviceId)).toBe(true);
      await gecir(iphone);
      await senkronize(mac, iphone);
      expect(iphone.engine.registry.isTrusted(saldirgan.engine.deviceId)).toBe(false);
    });

    it('karışık sürümler: desteklemeyen cihazla klasik eşitleme sürmeli; onun aktardığı imzalı işlemler bozulmadan geçmeli', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const tablet = await cihazOlustur('Tablet', 'android');
      const iphone = await cihazOlustur('iPhone', 'ios');
      const yeni = await cihazOlustur('iPad', 'ios');
      await eslestir(mac, tablet);
      await eslestir(tablet, iphone);
      await gecir(mac);
      await gecir(iphone);
      // Tablet ML-DSA'yı desteklemiyor (eski WebView): anahtar duyurmaz, imzalamaz, doğrulamaz
      await senkronize(mac, tablet);
      await senkronize(tablet, iphone);
      await eslestir(mac, yeni);
      await mac.engine.save(parolaKaydi('GitHub'));
      await tablet.engine.save(parolaKaydi('Gmail'));
      await senkronize(mac, tablet);
      await senkronize(tablet, iphone);

      for (const cihaz of [mac, tablet, iphone]) {
        expect((await ozet(cihaz)).map((k) => k.servis).sort()).toEqual(['GitHub', 'Gmail']);
      }
      // Mac'in iPad'i eklemesi tabletten (imzayı bilmeyen cihazdan) geçti: iPhone ML-DSA imzasını doğruladı
      expect(iphone.engine.registry.isTrusted(yeni.engine.deviceId)).toBe(true);
      expect(iphone.engine.registry.getDevice(tablet.engine.deviceId)?.algKeys).toBeUndefined();
      expect((await tablet.engine.sealUpdate(iphone.engine.deviceId, [], [])).sg).toBeUndefined();
    });

    it('anahtar gelince geçersiz kalan işlem depodan silinmeli; yeniden açılınca aynı liste kurulmalı', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      const saldirgan = await cihazOlustur('Saldırgan', 'android');
      await eslestir(mac, iphone);
      const iphonePq = await gecir(iphone);
      // Geçiş anı: Mac anahtarını henüz duyurmamışken uydurulan klasik işlem iPhone'a ulaşır
      const uydurma = await DeviceRegistry.createAddOp(
        mac.identity,
        saldirgan.identity.publicInfo,
        HybridLogicalClock.format({ wallMs: BASLANGIC_MS + 1, counter: 0, nodeId: mac.engine.deviceId })
      );
      await iphone.engine.receiveLetter(await sealEnvelope(mac.identity, iphonePq.listedInfo, guncelleme([], [uydurma])));
      expect(iphone.engine.registry.isTrusted(saldirgan.engine.deviceId)).toBe(true);

      await gecir(mac);
      await senkronize(mac, iphone);

      expect(iphone.engine.registry.isTrusted(saldirgan.engine.deviceId)).toBe(false);
      expect((await iphone.registryStore.getAll()).some((op) => op.opId === uydurma.opId)).toBe(false);
      const yeniden = await SyncEngine.open({
        identity: iphonePq,
        cipher: await LocalCipher.fromRawKey(iphone.rawKey),
        records: iphone.records,
        registryStore: iphone.registryStore,
        now: iphone.now,
      });
      expect(yeniden.registry.trustedDevices()).toEqual(iphone.engine.registry.trustedDevices());
      expect(yeniden.knowledge()).toEqual(iphone.engine.knowledge());
    });

    it('eski veri: ML-DSA\'dan önce mühürlenmiş mektup, anahtarı henüz bilinmeyen göndericiden açılmalı', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      await eslestir(mac, iphone);
      const kayit = await mac.engine.save(parolaKaydi('Eski'));
      const eskiMektup = await mac.engine.sealUpdate(iphone.engine.deviceId, [kayit], []);
      await gecir(iphone);

      expect(eskiMektup.sg).toBeUndefined();
      expect((await iphone.engine.receiveLetter(eskiMektup)).changed).toBe(true);
      expect((await ozet(iphone)).map((k) => k.servis)).toEqual(['Eski']);
    });
  });

  describe('Çok cihazlı senaryolar ve güven', () => {
    it('değişiklikler ara cihaz üzerinden yayılmalı ve güven geçişli olmalı', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      const android = await cihazOlustur('Android', 'android');
      await eslestir(mac, iphone);
      await eslestir(mac, android);
      await iphone.engine.save(parolaKaydi('Netflix'));

      await senkronize(iphone, mac);
      await senkronize(mac, android);

      expect((await ozet(android)).map((k) => k.servis)).toEqual(['Netflix']);
      // Android, iPhone ile hiç QR eşleşmesi yapmadı ama Mac'in imzaladığı ekleme sayesinde ona güvenir
      expect(android.engine.registry.isTrusted(iphone.engine.deviceId)).toBe(true);

      await android.engine.save(parolaKaydi('Spotify'));
      await senkronize(android, iphone);

      expect((await ozet(iphone)).map((k) => k.servis).sort()).toEqual(['Netflix', 'Spotify']);
    });

    it('eşleşmemiş cihazla eşitleme reddedilmeli', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const yabanci = await cihazOlustur('Yabancı', 'android');

      await expect(mac.engine.startSync(yabanci.engine.deviceId)).rejects.toThrow(UntrustedDeviceError);

      // Yabancı, Mac'in açık bilgisini tek taraflı eklese bile Mac onu kabul etmez
      await yabanci.engine.pairWith(mac.identity.publicInfo);
      const zarf = await yabanci.engine.startSync(mac.engine.deviceId);
      await expect(mac.engine.receive(zarf)).rejects.toThrow(UntrustedDeviceError);
    });

    it('çıkarılan cihaz artık eşitlenememeli', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      const android = await cihazOlustur('Android', 'android');
      await eslestir(mac, iphone);
      await eslestir(mac, android);
      await senkronize(mac, iphone);
      await senkronize(mac, android);

      await mac.engine.removeDevice(android.engine.deviceId);
      await senkronize(mac, iphone);

      expect(iphone.engine.registry.isTrusted(android.engine.deviceId)).toBe(false);
      await expect(mac.engine.startSync(android.engine.deviceId)).rejects.toThrow(UntrustedDeviceError);
      // Android çıkarıldığından habersiz; iPhone'a bağlanmaya çalışsa da reddedilir
      const zarf = await android.engine.startSync(iphone.engine.deviceId);
      await expect(iphone.engine.receive(zarf)).rejects.toThrow(UntrustedDeviceError);
    });

    it('birlikte çıkarılan cihazlar tek değişiklik olmalı: eşlere tek mektup gider', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      const android = await cihazOlustur('Android', 'android');
      const tablet = await cihazOlustur('Tablet', 'android');
      await eslestir(mac, iphone);
      await eslestir(mac, android);
      // Tablet kasaya Android üzerinden katıldı; Mac onu eşitlemeyle öğrendi
      await eslestir(android, tablet);
      await senkronize(mac, android);
      const degisiklikler: EngineChange<RecordPayload>[] = [];
      mac.engine.onChange((change) => degisiklikler.push(change));

      const islemler = await mac.engine.removeDevices([android.engine.deviceId, tablet.engine.deviceId]);

      expect(islemler.map((op) => op.targetId)).toEqual([android.engine.deviceId, tablet.engine.deviceId]);
      expect(degisiklikler).toHaveLength(1);
      expect(degisiklikler[0].ops).toEqual(islemler);
      expect(mac.engine.registry.trustedPeers().map((device) => device.deviceId)).toEqual([iphone.engine.deviceId]);
    });

    it('kendini çıkarma (3.16): her eşe mühürlenen ayrılış onu listeden düşürmeli; işlem bu cihazda uygulanmamalı, aktarılmalı', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      const tablet = await cihazOlustur('Tablet', 'android');
      await eslestir(mac, tablet);
      await eslestir(mac, iphone);
      await senkronize(mac, tablet);
      const depodakiler = (await tablet.registryStore.getAll()).length;
      const degisiklikler: EngineChange<RecordPayload>[] = [];
      tablet.engine.onChange((change) => degisiklikler.push(change));

      const { op, letters } = await tablet.engine.sealLeave();

      // Yapan ve hedef bu cihaz; işlem bu cihazda uygulanmaz, depoya yazılmaz (cihaz kasasını hemen siler)
      expect(op).toMatchObject({ kind: 'remove', targetId: tablet.engine.deviceId });
      expect(op.actor.deviceId).toBe(tablet.engine.deviceId);
      expect(letters.map((letter) => letter.peerId).sort()).toEqual([mac.engine.deviceId, iphone.engine.deviceId].sort());
      expect(tablet.engine.registry.isSelfRemoved()).toBe(false);
      expect(await tablet.registryStore.getAll()).toHaveLength(depodakiler);
      expect(degisiklikler).toEqual([]);

      const macinkiler: EngineChange<RecordPayload>[] = [];
      mac.engine.onChange((change) => macinkiler.push(change));
      const macaGiden = letters.find((letter) => letter.peerId === mac.engine.deviceId)?.envelope as SealedEnvelope;
      expect(await mac.engine.receiveLetter(JSON.parse(JSON.stringify(macaGiden)))).toEqual({ sender: tablet.engine.deviceId, changed: true });
      expect(mac.engine.registry.isTrusted(tablet.engine.deviceId)).toBe(false);
      // Mektupta "yolda" listesi yok: alan cihaz, mektubu almamış olabilecek eşlere aktarır
      expect(macinkiler.map((change) => [change.from, change.covered])).toEqual([[tablet.engine.deviceId, undefined]]);
      // Tablet artık Mac'le eşitlenemez
      await expect(mac.engine.receive(await tablet.engine.startSync(mac.engine.deviceId))).rejects.toThrow(UntrustedDeviceError);
    });

    it('kendisi zaten çıkarılmış cihaz ayrılış mühürleyememeli', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const tablet = await cihazOlustur('Tablet', 'android');
      await eslestir(mac, tablet);
      await tablet.registryStore.putMany([await mac.engine.removeDevice(tablet.engine.deviceId)]);

      await expect((await yenidenAc(tablet)).engine.sealLeave()).rejects.toThrow(UntrustedDeviceError);
    });

    it('çıkarılmadan önce yola çıkmış mesaj da reddedilmeli', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const android = await cihazOlustur('Android', 'android');
      await eslestir(mac, android);
      await senkronize(mac, android);

      const ozetMesaji = await android.engine.startSync(mac.engine.deviceId);
      await mac.engine.removeDevice(android.engine.deviceId);

      await expect(mac.engine.receive(ozetMesaji)).rejects.toThrow(UntrustedDeviceError);
      expect(mac.engine.registry.isTrusted(android.engine.deviceId)).toBe(false);
    });

    it('kendisinin çıkarıldığı kayıtlı olan cihaz eşitleme başlatamamalı', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const android = await cihazOlustur('Android', 'android');
      await eslestir(mac, android);
      const cikarma = await mac.engine.removeDevice(android.engine.deviceId);

      // Çıkarma işlemi bir şekilde Android'in deposuna ulaşmış olsun
      await android.registryStore.putMany([cikarma]);
      const yeniAndroid = await yenidenAc(android);

      expect(yeniAndroid.engine.registry.isSelfRemoved()).toBe(true);
      await expect(yeniAndroid.engine.startSync(mac.engine.deviceId)).rejects.toThrow(UntrustedDeviceError);
    });

    it('aldığı mesajla kendisinin çıkarıldığını öğrenen cihaz oturumu sürdürmemeli', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      const android = await cihazOlustur('Android', 'android');
      await eslestir(mac, iphone);
      await eslestir(mac, android);
      await iphone.engine.save(parolaKaydi('Banka'));

      // Android, Mac'i çıkarır; bu işlem iPhone'a, Android'i henüz tanımadığı bir anda ulaşmış olsun
      const cikarma = await android.engine.removeDevice(mac.engine.deviceId);
      await iphone.registryStore.putMany([cikarma]);
      const yeniIphone = await yenidenAc(iphone);
      expect(yeniIphone.engine.registry.isTrusted(mac.engine.deviceId)).toBe(true);

      const fark = await yeniIphone.engine.receive(await mac.engine.startSync(yeniIphone.engine.deviceId));
      const cevap = await mac.engine.receive(fark!);

      expect(mac.engine.registry.isSelfRemoved()).toBe(true);
      expect(cevap).toBeNull();
      expect(await mac.engine.list()).toEqual([]);
    });

    it('kayma sınırını aşan cihaz listesi işlemi saklanmamalı ve saati etkilememeli', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      const android = await cihazOlustur('Android', 'android');
      await eslestir(mac, iphone);

      // iPhone'un saati 2 gün ilerideyken imzaladığı ekleme işlemi
      iphone.saat.set(BASLANGIC_MS + 2 * BIR_GUN_MS);
      await iphone.engine.pairWith(android.identity.publicInfo);
      iphone.saat.set(BASLANGIC_MS);
      await senkronize(iphone, mac);

      expect(mac.engine.registry.isTrusted(android.engine.deviceId)).toBe(false);
      expect((await mac.registryStore.getAll()).some((op) => op.targetId === android.engine.deviceId)).toBe(false);
      const yeniMac = await yenidenAc(mac);
      const kayit = await yeniMac.engine.save(parolaKaydi('Yeni'));
      expect(HybridLogicalClock.parse(kayit.hlc).wallMs).toBeLessThan(BASLANGIC_MS + BIR_GUN_MS);
    });

    it('yolda değiştirilen mesaj reddedilmeli', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      await eslestir(mac, iphone);
      await mac.engine.save(parolaKaydi('GitHub'));

      const zarf = await mac.engine.startSync(iphone.engine.deviceId);

      await expect(iphone.engine.receive({ ...zarf, ct: flipByte(zarf.ct) })).rejects.toThrow(EnvelopeError);
    });
  });

  describe('Kapanış: kasa kilitlendi (inceleme bulgusu S11)', () => {
    it('kapanınca yeni iş reddedilmeli, sürmekte olan iş bitmeli; diske yazılanın mektubu yine mühürlenmeli', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      await eslestir(mac, iphone);
      // Kayıt diske yazılırken kasa kilitlenir
      let birak!: () => void;
      const kapi = new Promise<void>((resolve) => (birak = resolve));
      const yaz = mac.records.putMany.bind(mac.records);
      mac.records.putMany = async (records) => {
        await kapi;
        return yaz(records);
      };
      const suren = mac.engine.save(parolaKaydi('GitHub'));
      await new Promise((resolve) => setTimeout(resolve, 10));
      let kapandi = false;
      const kapanis = mac.engine.close().then(() => (kapandi = true));
      const yeniKayit = mac.engine.save(parolaKaydi('Slack'));
      const tur = mac.engine.startSync(iphone.engine.deviceId);
      const mektup = mac.engine.receiveLetter(await iphone.engine.sealUpdate(mac.engine.deviceId, [], []));
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(kapandi).toBe(false);

      birak();
      await kapanis;
      const kayit = await suren;
      await expect(yeniKayit).rejects.toBeInstanceOf(EngineClosedError);
      await expect(tur).rejects.toBeInstanceOf(EngineClosedError);
      await expect(mektup).rejects.toBeInstanceOf(EngineClosedError);
      expect((await mac.records.getAll()).map((record) => record.id)).toEqual([kayit.id]);
      // Kilitten önce yazılan değişikliğin mektubu kilitte tamamlanır
      const zarf = await mac.engine.sealUpdate(iphone.engine.deviceId, [kayit], []);
      await expect(iphone.engine.receiveLetter(zarf)).resolves.toMatchObject({ sender: mac.engine.deviceId, changed: true });
    });
  });

  describe('Saat kayması (inceleme bulgusu S4)', () => {
    const duvar = (hlc: string) => HybridLogicalClock.parse(hlc).wallMs;
    const adlar = async (cihaz: { engine: SyncEngine }) =>
      (await cihaz.engine.list()).map((kayit) => (kayit.payload as RecordPayload).metadata.serviceName).sort();

    it('saati ileriyken yazan cihazın saati düzelince yeni değişiklikleri eşlerde hemen alınmalı: kendi ileri tarihli damgası saatini çekmemeli', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      await eslestir(mac, iphone);

      // iPhone'un tarihi oyun için iki gün ileri alındı, bir kayıt yazıldı, saat düzeltildi
      iphone.saat.set(BASLANGIC_MS + 2 * BIR_GUN_MS);
      await iphone.engine.save(parolaKaydi('Oyun'));
      iphone.saat.set(BASLANGIC_MS + BIR_DAKIKA_MS);
      // Uygulama açık kalsa da yeniden açılsa da sonraki yazma bugünün damgasını taşır
      const acikken = await iphone.engine.save(parolaKaydi('GitHub'));
      const yeniIphone = await yenidenAc(iphone);
      const acilinca = await yeniIphone.engine.save(parolaKaydi('Gmail'));
      expect(duvar(acikken.hlc)).toBeLessThan(BASLANGIC_MS + BIR_GUN_MS);
      expect(duvar(acilinca.hlc)).toBeLessThan(BASLANGIC_MS + BIR_GUN_MS);

      await senkronize(mac, yeniIphone);

      expect(await adlar(mac)).toEqual(['GitHub', 'Gmail']);
      // İleri tarihli kayıt saatler uyuşana kadar bekler; Mac neden beklediğini bilir
      expect(mac.engine.clockRejectionsFrom(iphone.engine.deviceId)).toBe(1);
      // Saatler uyuşunca gelir; o cihazın yalnız alınabilen girdileri gelince uyarı kalkar
      mac.saat.set(BASLANGIC_MS + 2 * BIR_GUN_MS);
      await senkronize(mac, yeniIphone);
      expect(await adlar(mac)).toEqual(['GitHub', 'Gmail', 'Oyun']);
      expect(mac.engine.clockRejectionsFrom(iphone.engine.deviceId)).toBe(0);
    });

    it('açılışta saat kayma sınırı içindeki damgaların hepsini geçmeli, yalnız ileri tarihli olanları atlamalı', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      await eslestir(mac, iphone);
      // Mac'in saati bir saat ileride: kaydı iPhone'a gelir (sınır içinde)
      mac.saat.set(BASLANGIC_MS + 60 * BIR_DAKIKA_MS);
      const macKaydi = await mac.engine.save(parolaKaydi('GitHub'));
      await senkronize(mac, iphone);
      // iPhone'un saati iki gün ileriyken bir kayıt yazıldı; saat düzeltildi, uygulama yeniden açıldı
      iphone.saat.set(BASLANGIC_MS + 2 * BIR_GUN_MS);
      await iphone.engine.save(parolaKaydi('Oyun'));
      iphone.saat.set(BASLANGIC_MS);
      const yeniIphone = await yenidenAc(iphone);

      const kayit = await yeniIphone.engine.save(parolaKaydi('Gmail'));

      expect(HybridLogicalClock.compare(kayit.hlc, macKaydi.hlc)).toBeGreaterThan(0);
      expect(duvar(kayit.hlc)).toBeLessThan(BASLANGIC_MS + BIR_GUN_MS);
    });

    it('ileri tarihli kaydın düzenlemesi ve silinmesi onun damgasını geçmeli, saat o damgaya çekilmemeli', async () => {
      const iphone = await cihazOlustur('iPhone', 'ios');
      iphone.saat.set(BASLANGIC_MS + 2 * BIR_GUN_MS);
      const oyun = await iphone.engine.save(parolaKaydi('Oyun'));
      iphone.saat.set(BASLANGIC_MS);

      const {
        records: [duzenleme],
      } = await iphone.engine.update([oyun.id], () => [{ id: oyun.id, payload: parolaKaydi('Oyun', 'yeni') }]);
      const diger = await iphone.engine.save(parolaKaydi('GitHub'));
      await iphone.engine.remove(oyun.id);
      const silme = await iphone.records.get(oyun.id);

      expect(HybridLogicalClock.compare(duzenleme.hlc, oyun.hlc)).toBeGreaterThan(0);
      expect(HybridLogicalClock.parse(duzenleme.hlc).nodeId).toBe(iphone.engine.deviceId);
      expect(duvar(diger.hlc)).toBeLessThan(BASLANGIC_MS + BIR_GUN_MS);
      expect(silme?.deleted).toBe(true);
      expect(HybridLogicalClock.compare(silme?.hlc ?? '', duzenleme.hlc)).toBeGreaterThan(0);
    });

    it('saati geride kalan cihazın düzenlemesi eşlerde kaybolmamalı: yeni damga kaydın bildiği damgasını geçmeli', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      await eslestir(mac, iphone);
      iphone.saat.ilerlet(60 * BIR_DAKIKA_MS);
      const github = await iphone.engine.save(parolaKaydi('GitHub'));
      await senkronize(iphone, mac);

      // Mac'in pili bitti: saati üç gün geride açıldı
      mac.saat.set(BASLANGIC_MS - 3 * BIR_GUN_MS);
      const yeniMac = await yenidenAc(mac);
      const {
        records: [duzenleme],
      } = await yeniMac.engine.update([github.id], () => [{ id: github.id, payload: parolaKaydi('GitHub', 'yeni') }]);
      expect(HybridLogicalClock.compare(duzenleme.hlc, github.hlc)).toBeGreaterThan(0);

      await senkronize(iphone, yeniMac);

      expect(((await iphone.engine.get(github.id))?.payload as RecordPayload).data).toMatchObject({ parola: 'yeni' });
    });

    it('saati geride kalan cihazın çıkarması geriye dönük olmamalı: çıkarılan cihazın eklediği cihaz listede kalmalı', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      const tablet = await cihazOlustur('Tablet', 'android');
      await eslestir(mac, iphone);
      iphone.saat.ilerlet(60 * BIR_DAKIKA_MS);
      tablet.saat.ilerlet(60 * BIR_DAKIKA_MS);
      await eslestir(iphone, tablet);
      await senkronize(iphone, mac);
      expect(mac.engine.registry.isTrusted(tablet.engine.deviceId)).toBe(true);

      // Mac'in saati üç gün geride açıldı; iPhone kayboldu, çıkarılıyor
      mac.saat.set(BASLANGIC_MS - 3 * BIR_GUN_MS);
      const yeniMac = await yenidenAc(mac);
      const cikarma = await yeniMac.engine.removeDevice(iphone.engine.deviceId);

      const iphoneEklemesi = (await mac.registryStore.getAll()).find(
        (op) => op.actor.deviceId === iphone.engine.deviceId && op.targetId === tablet.engine.deviceId
      );
      expect(HybridLogicalClock.compare(cikarma.hlc, iphoneEklemesi?.hlc ?? '')).toBeGreaterThan(0);
      expect(yeniMac.engine.registry.isTrusted(iphone.engine.deviceId)).toBe(false);
      expect(yeniMac.engine.registry.isTrusted(tablet.engine.deviceId)).toBe(true);
    });

    it('saati ileriyken yapılan ad değişikliğinden sonraki ad değişikliği onu geçmeli', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      await eslestir(mac, iphone);
      iphone.saat.set(BASLANGIC_MS + 2 * BIR_GUN_MS);
      const ilk = await iphone.engine.announce(iphone.identity.withName('iPhone (oyun)'));
      iphone.saat.set(BASLANGIC_MS);

      const ikinci = await iphone.engine.announce(iphone.identity.withName('Deniz’in iPhone’u'));

      expect(HybridLogicalClock.compare(ikinci.hlc, ilk.hlc)).toBeGreaterThan(0);
      expect(iphone.engine.registry.getDevice(iphone.engine.deviceId)?.name).toBe('Deniz’in iPhone’u');
      // İleri tarihli olsa da kendi işlemi saklanır; saatler uyuşunca eşe son ad gider
      expect((await iphone.registryStore.getAll()).some((op) => op.opId === ikinci.opId)).toBe(true);
      mac.saat.set(BASLANGIC_MS + 2 * BIR_GUN_MS);
      await senkronize(mac, iphone);
      expect(mac.engine.registry.getDevice(iphone.engine.deviceId)?.name).toBe('Deniz’in iPhone’u');
      // Saati düzelen cihazın eşleştirmesi bugünün damgasını taşır: eşler hemen alır
      const tablet = await cihazOlustur('Tablet', 'android');
      const ekleme = await iphone.engine.pairWith(tablet.identity.publicInfo);
      expect(duvar(ekleme.hlc)).toBeLessThan(BASLANGIC_MS + BIR_GUN_MS);
    });

    it('ilerlemeyen tur yeniden açılmamalı: hiçbir şey alınmadı ve eşin istekleri değişmedi', async () => {
      const mac = await cihazOlustur('Mac', 'macos', { maxRecordsPerMessage: 2 });
      const iphone = await cihazOlustur('iPhone', 'ios', { maxRecordsPerMessage: 2 });
      await eslestir(mac, iphone);
      await senkronize(mac, iphone);
      // Mesaj sınırından çok ileri tarihli kayıt: iPhone her turda aynılarını verir, Mac hiçbirini alamaz
      iphone.saat.set(BASLANGIC_MS + 2 * BIR_GUN_MS);
      await iphone.engine.saveMany(['A', 'B', 'C', 'D', 'E'].map((ad) => ({ payload: parolaKaydi(ad) })));
      iphone.saat.set(BASLANGIC_MS);

      const turlar = async () => {
        let tur = 0;
        do {
          await tekTur(mac, iphone);
          tur += 1;
        } while (mac.engine.needsAnotherRound(iphone.engine.deviceId) && tur < 50);
        return tur;
      };

      // İkinci tur da bir şey getirmedi ve eşin istekleri değişmedi: yenisi açılmaz (düzeltmeden önce 50 tur)
      expect(await turlar()).toBe(2);
      expect(await mac.engine.list()).toEqual([]);
      expect(mac.engine.clockRejectionsFrom(iphone.engine.deviceId)).toBe(2);
      // Bir şey taşıyan tur sürer: saatler uyuşunca kalan kayıtlar turlarla gelir
      mac.saat.set(BASLANGIC_MS + 2 * BIR_GUN_MS);
      expect(await turlar()).toBe(3);
      expect(await adlar(mac)).toEqual(['A', 'B', 'C', 'D', 'E']);
    });
  });

  describe('Kısa özet (boşta eşitleme)', () => {
    it('aynı kayıtları ve işlemleri bilen iki cihazın kısa özeti aynı olmalı; bir kayıt ya da işlem farklıysa değişmeli', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      await eslestir(mac, iphone);
      const github = await mac.engine.save(parolaKaydi('GitHub'));
      await mac.engine.save(parolaKaydi('Gmail'));
      await senkronize(mac, iphone);
      const ozetMac = await knowledgeDigest(mac.engine.knowledge());

      expect(await knowledgeDigest(iphone.engine.knowledge())).toBe(ozetMac);
      // Sıradan bağımsız; base64url, 32 bayt
      const { records, ops } = mac.engine.knowledge();
      expect(await knowledgeDigest({ records: [...records].reverse(), ops: [...ops].reverse() })).toBe(ozetMac);
      expect(ozetMac).toMatch(/^[A-Za-z0-9_-]{43}$/);

      // Kaydın yeni sürümü, silinmesi ve yeni bir işlem özeti değiştirir
      await mac.engine.save(parolaKaydi('GitHub', 'Yeni-Parola-1'), github.id);
      expect(await knowledgeDigest(mac.engine.knowledge())).not.toBe(ozetMac);
      await senkronize(mac, iphone);
      expect(await knowledgeDigest(iphone.engine.knowledge())).toBe(await knowledgeDigest(mac.engine.knowledge()));
      await iphone.engine.remove(github.id);
      expect(await knowledgeDigest(iphone.engine.knowledge())).not.toBe(await knowledgeDigest(mac.engine.knowledge()));
      const tablet = await cihazOlustur('Tablet', 'android');
      const once = await knowledgeDigest(mac.engine.knowledge());
      await mac.engine.pairWith(tablet.identity.publicInfo);
      expect(await knowledgeDigest(mac.engine.knowledge())).not.toBe(once);
    });

    it('kasa kilitliyken depodan hesaplanan kısa özet, açık kasanın motorundakiyle aynı olmalı', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      await eslestir(mac, iphone);
      const github = await mac.engine.save(parolaKaydi('GitHub'));
      await mac.engine.save(parolaKaydi('Gmail'));
      await mac.engine.remove(github.id);

      const kilitli = storedKnowledge(await mac.records.getAll(), await mac.registryStore.getAll());
      expect(await knowledgeDigest(kilitli)).toBe(await knowledgeDigest(mac.engine.knowledge()));
      // Silme işareti de sayılır: silme de eşe ulaşmalı
      expect(kilitli.records.map(([id]) => id)).toContain(github.id);
      // Kayıt kimliği sınırını aşan girdi (bozuk depo) sayılmaz: motor da saymaz
      const uzun = 'x'.repeat(201);
      const bozuk = storedKnowledge([...(await mac.records.getAll()), { id: uzun, hlc: github.hlc }], []);
      expect(bozuk.records.map(([id]) => id)).not.toContain(uzun);
    });

    it('okunamayan kayıt motorun bildiklerinde olmamalı: özet tutmaz, tur onu karşıdan onarır', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      await eslestir(mac, iphone);
      const github = await mac.engine.save(parolaKaydi('GitHub'));
      await senkronize(mac, iphone);
      const saklanan = (await mac.records.get(github.id))!;
      await mac.records.putMany([{ ...saklanan, ciphertext: flipByte(saklanan.ciphertext) }]);
      const yeniMac = await yenidenAc(mac);

      expect(yeniMac.engine.knowledge().records.map(([id]) => id)).not.toContain(github.id);
      expect(await knowledgeDigest(yeniMac.engine.knowledge())).not.toBe(await knowledgeDigest(iphone.engine.knowledge()));
    });

    it('mektubu açan, mektubun yeni bir şey getirip getirmediğini bilmeli', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      await eslestir(mac, iphone);
      const kayit = await mac.engine.save(parolaKaydi('GitHub'));
      const mektup = JSON.parse(JSON.stringify(await mac.engine.sealUpdate(iphone.engine.deviceId, [kayit], [])));

      expect(await iphone.engine.receiveLetter(mektup)).toEqual({ sender: mac.engine.deviceId, changed: true });
      // Aynı değişiklik başka yoldan (aktarma, ikinci kopya) yeniden gelirse kasada değişen bir şey yoktur
      expect(await iphone.engine.receiveLetter(mektup)).toEqual({ sender: mac.engine.deviceId, changed: false });
      const islem = (await mac.registryStore.getAll()).map((op) => op);
      const islemMektubu = await mac.engine.sealUpdate(iphone.engine.deviceId, [], islem);
      expect(await iphone.engine.receiveLetter(islemMektubu)).toEqual({ sender: mac.engine.deviceId, changed: true });
    });

    it('güncelleme mektubu değişikliğin yolda olduğu cihazları taşımalı (aktaran onlara yeniden göndermez); önceki sürümün mektubunda yoktur', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      await eslestir(mac, iphone);
      const degisiklikler: EngineChange[] = [];
      iphone.engine.onChange((change) => degisiklikler.push(change));
      const yolda = [mac.engine.deviceId, iphone.engine.deviceId, 'tablet-cihaz-kimligi'];

      const github = await mac.engine.save(parolaKaydi('GitHub'));
      await iphone.engine.receiveLetter(await mac.engine.sealUpdate(iphone.engine.deviceId, [github], [], yolda));
      expect(degisiklikler.at(-1)).toMatchObject({ from: mac.engine.deviceId, covered: yolda });
      // İşlemler de aynı mektupla gelir: cihaz listesi değişikliği de yeniden aktarılmaz
      const tablet = await cihazOlustur('Tablet', 'android');
      await mac.engine.pairWith(tablet.identity.publicInfo);
      const islem = (await mac.registryStore.getAll()).filter((op) => !iphone.engine.registry.hasOp(op.opId));
      await iphone.engine.receiveLetter(await mac.engine.sealUpdate(iphone.engine.deviceId, [], islem, yolda));
      expect(degisiklikler.at(-1)).toMatchObject({ ops: islem, covered: yolda });

      // Önceki sürüm alanı yazmaz: aktaran eskisi gibi herkese gönderir
      const gmail = await mac.engine.save(parolaKaydi('Gmail'));
      await iphone.engine.receiveLetter(await mac.engine.sealUpdate(iphone.engine.deviceId, [gmail], []));
      expect(degisiklikler.at(-1)?.records.map((record) => record.id)).toEqual([gmail.id]);
      expect(degisiklikler.at(-1)?.covered).toBeUndefined();
      // Yerel değişiklikte de yoktur
      const yerel: EngineChange[] = [];
      mac.engine.onChange((change) => yerel.push(change));
      await mac.engine.save(parolaKaydi('Slack'));
      expect(yerel.at(-1)?.covered).toBeUndefined();
    });

    it('mektuptaki bozuk yolda listesi değişikliği bozmamalı: metin olmayanlar atılır, liste değilse yok sayılır', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const iphone = await cihazOlustur('iPhone', 'ios');
      await eslestir(mac, iphone);
      const degisiklikler: EngineChange[] = [];
      iphone.engine.onChange((change) => degisiklikler.push(change));
      const mektup = async (covered: unknown) => {
        const kayit = await mac.engine.save(parolaKaydi(`Site ${degisiklikler.length}`));
        const icerik = { type: 'update', records: [kayit], ops: [], sentAt: Date.now(), covered };
        return sealEnvelope(mac.identity, iphone.identity.publicInfo, utf8ToBytes(JSON.stringify(icerik)));
      };

      expect((await iphone.engine.receiveLetter(await mektup([mac.engine.deviceId, 7, null, '']))).changed).toBe(true);
      expect(degisiklikler.at(-1)?.covered).toEqual([mac.engine.deviceId]);
      expect((await iphone.engine.receiveLetter(await mektup('hepsi'))).changed).toBe(true);
      expect(degisiklikler.at(-1)?.covered).toBeUndefined();
      // Aşırı uzun liste kırpılır (cihaz listesi bundan küçüktür)
      const uzun = Array.from({ length: 1000 }, (_, i) => `cihaz-${i}`);
      await iphone.engine.receiveLetter(await mektup(uzun));
      expect(degisiklikler.at(-1)?.covered?.length).toBeLessThanOrEqual(256);
    });
  });
});
