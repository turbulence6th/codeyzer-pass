// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { LocalCipher } from '@/core/crypto/LocalCipher';
import { HybridLogicalClock } from '@/core/hlc';
import { DecryptionError } from '@/core/errors';
import type { StoredRecord, VaultRecord } from '@/core/types';
import { flipByte } from './coreTestHelpers';
import { base64UrlToBytes } from '@/core/encoding';
import { testVerisi } from '../testVerisi';

const HLC = HybridLogicalClock.format({ wallMs: 1_000, counter: 0, nodeId: 'cihazA' });

const ornekKayit = (): VaultRecord => ({
  id: 'kayit-1',
  hlc: HLC,
  deleted: false,
  payload: {
    data: { kullaniciAdi: 'deniz', parola: 'Çok$Gizli-Parola1' },
    metadata: { serviceName: 'Örnek', url: 'https://ornek.com' },
  },
});

describe('LocalCipher - Cihaz içi kasa şifrelemesi', () => {
  it('kaydı şifreleyip çözebilmeli', async () => {
    // Arrange
    const { cipher } = await LocalCipher.create();
    const kayit = ornekKayit();

    // Act
    const saklanan = await cipher.encryptRecord(kayit);

    // Assert
    expect(await cipher.decryptRecord(saklanan)).toEqual(kayit);
  });

  it('saklanan kayıt düz metin içermemeli', async () => {
    const { cipher } = await LocalCipher.create();

    const json = JSON.stringify(await cipher.encryptRecord(ornekKayit()));

    expect(json).not.toContain('Çok$Gizli-Parola1');
    expect(json).not.toContain('deniz');
    expect(json).not.toContain('ornek.com');
  });

  it('silme işaretini de şifreleyip doğrulamalı', async () => {
    const { cipher } = await LocalCipher.create();
    const silme: VaultRecord = { id: 'kayit-1', hlc: HLC, deleted: true };

    const saklanan = await cipher.encryptRecord(silme);

    expect(saklanan.deleted).toBe(true);
    expect(saklanan.ciphertext.length).toBeGreaterThan(0);
    expect(await cipher.decryptRecord(saklanan)).toEqual(silme);
  });

  const degisiklikler: Array<[string, (s: StoredRecord) => StoredRecord]> = [
    ['id', (s) => ({ ...s, id: 'baska-kayit' })],
    ['hlc', (s) => ({ ...s, hlc: HybridLogicalClock.format({ wallMs: 2_000, counter: 0, nodeId: 'cihazA' }) })],
    ['deleted', (s) => ({ ...s, deleted: true })],
    ['ciphertext', (s) => ({ ...s, ciphertext: flipByte(s.ciphertext) })],
    ['iv', (s) => ({ ...s, iv: flipByte(s.iv) })],
  ];

  it.each(degisiklikler)('%s alanı değiştirilirse çözmeyi reddetmeli', async (_alan, degistir) => {
    const { cipher } = await LocalCipher.create();
    const saklanan = await cipher.encryptRecord(ornekKayit());

    await expect(cipher.decryptRecord(degistir(saklanan))).rejects.toThrow(DecryptionError);
  });

  it('farklı anahtarla çözmeyi reddetmeli', async () => {
    const { cipher } = await LocalCipher.create();
    const { cipher: baska } = await LocalCipher.create();
    const saklanan = await cipher.encryptRecord(ornekKayit());

    await expect(baska.decryptRecord(saklanan)).rejects.toThrow(DecryptionError);
  });

  it('aynı kaydı iki kez şifrelemek farklı IV ve şifreli metin üretmeli', async () => {
    const { cipher } = await LocalCipher.create();

    const a = await cipher.encryptRecord(ornekKayit());
    const b = await cipher.encryptRecord(ornekKayit());

    expect(a.iv).not.toBe(b.iv);
    expect(a.ciphertext).not.toBe(b.ciphertext);
  });

  it('ham anahtardan yeniden oluşturulan şifreleyici eski kayıtları çözebilmeli', async () => {
    const { cipher, rawKey } = await LocalCipher.create();
    const saklanan = await cipher.encryptRecord(ornekKayit());

    const yeniden = await LocalCipher.fromRawKey(rawKey);

    expect(await yeniden.decryptRecord(saklanan)).toEqual(ornekKayit());
  });

  it('32 bayt olmayan anahtarı reddetmeli', async () => {
    await expect(LocalCipher.fromRawKey(new Uint8Array(16))).rejects.toThrow();
  });

  it('silinmemiş ama içeriği olmayan kaydı şifrelemeyi reddetmeli', async () => {
    const { cipher } = await LocalCipher.create();

    await expect(cipher.encryptRecord({ id: 'x', hlc: HLC, deleted: false })).rejects.toThrow();
  });

  it('cihaza özel veri (simge önbelleği) şifreli saklanmalı, açık içerik görünmemeli, başka adla ya da başka anahtarla açılmamalı', async () => {
    const { cipher } = await LocalCipher.create();
    const veri = { siteler: { 'github.com': { checkedAt: 1 } } };

    const saklanan = await cipher.encryptBlob('simgeler', veri);
    expect(JSON.stringify(saklanan)).not.toContain('github');
    expect(await cipher.decryptBlob('simgeler', saklanan)).toEqual(veri);

    await expect(cipher.decryptBlob('baska', saklanan)).rejects.toThrow('Yerel veri çözülemedi');
    const { cipher: yabanci } = await LocalCipher.create();
    await expect(yabanci.decryptBlob('simgeler', saklanan)).rejects.toThrow('Yerel veri çözülemedi');
  });
});

describe('LocalCipher - Kaydın ayrı şifreli özeti (liste bilgisi, mimari 4.2)', () => {
  const ozet = { v: 1, kullaniciAdi: 'deniz', parola: true };

  it('özet tam içerikten ayrı şifrelenmeli, açık metin görünmemeli, ikisi de çözülmeli', async () => {
    const { cipher } = await LocalCipher.create();

    const saklanan = await cipher.encryptRecord(ornekKayit(), ozet);

    expect(saklanan.summary).toBeDefined();
    expect(saklanan.summaryIv).toBeDefined();
    expect(JSON.stringify(saklanan)).not.toContain('deniz');
    expect(await cipher.decryptSummary(saklanan)).toEqual(ozet);
    expect(await cipher.decryptRecord(saklanan)).toEqual(ornekKayit());
  });

  it('özetsiz kayıtta özet yok sayılmalı; silme işaretine özet yazılmamalı', async () => {
    const { cipher } = await LocalCipher.create();

    expect(await cipher.decryptSummary(await cipher.encryptRecord(ornekKayit()))).toBeUndefined();
    const silme = await cipher.encryptRecord({ id: 'kayit-1', hlc: HLC, deleted: true }, ozet);
    expect(silme.summary).toBeUndefined();
  });

  const tasimalar: Array<[string, (s: StoredRecord, baska: StoredRecord) => StoredRecord]> = [
    ['başka kayda', (s, baska) => ({ ...baska, summaryIv: s.summaryIv, summary: s.summary })],
    ['başka damgaya', (s) => ({ ...s, hlc: HybridLogicalClock.format({ wallMs: 2_000, counter: 0, nodeId: 'cihazA' }) })],
    ['başka şifreli içeriğe (iv)', (s, baska) => ({ ...s, iv: baska.iv, ciphertext: baska.ciphertext })],
    ['silme işaretine', (s) => ({ ...s, deleted: true })],
    ['bozulmuş haliyle', (s) => ({ ...s, summary: flipByte(s.summary as string) })],
  ];

  it.each(tasimalar)('özet %s taşınırsa açılmamalı', async (_ad, tasi) => {
    const { cipher } = await LocalCipher.create();
    const saklanan = await cipher.encryptRecord(ornekKayit(), ozet);
    const baska = await cipher.encryptRecord({ ...ornekKayit(), id: 'kayit-2' }, { ...ozet, kullaniciAdi: 'ali' });

    await expect(cipher.decryptSummary(tasi(saklanan, baska))).rejects.toThrow(DecryptionError);
  });

  it('özet sonradan eklenebilmeli (geri doldurma): tam içerik ve damga değişmemeli', async () => {
    const { cipher } = await LocalCipher.create();
    const eski = await cipher.encryptRecord(ornekKayit());

    const ozetli = await cipher.withSummary(eski, ozet);

    expect({ ...ozetli, summary: undefined, summaryIv: undefined }).toEqual({ ...eski, summary: undefined, summaryIv: undefined });
    expect(await cipher.decryptSummary(ozetli)).toEqual(ozet);
  });

  it('tam içerik okunmadan doğrulanabilmeli', async () => {
    const { cipher } = await LocalCipher.create();
    const saklanan = await cipher.encryptRecord(ornekKayit());

    expect(await cipher.verifyRecord(saklanan)).toBe(true);
    expect(await cipher.verifyRecord({ ...saklanan, ciphertext: flipByte(saklanan.ciphertext) })).toBe(false);
  });
});

describe('LocalCipher - Halin ayrı şifreli geçmişi (inceleme bulgusu S7)', () => {
  const ONCEKI = HybridLogicalClock.format({ wallMs: 500, counter: 0, nodeId: 'cihazB' });
  const gecmisli = (): VaultRecord => ({ ...ornekKayit(), history: [HLC, ONCEKI] });

  it('geçmiş tam içerikten ayrı şifrelenmeli, açık görünmemeli; tam içerik bugünkü gibi çözülmeli', async () => {
    const { cipher } = await LocalCipher.create();

    const saklanan = await cipher.encryptRecord(gecmisli(), { v: 1, kullaniciAdi: 'deniz' });

    expect(saklanan.history).toBeDefined();
    expect(saklanan.historyIv).toBeDefined();
    expect(JSON.stringify(saklanan)).not.toContain('cihazB');
    expect(await cipher.decryptHistory(saklanan)).toEqual([HLC, ONCEKI]);
    // Önceki sürümün okuduğu tam içerik ve özet değişmez: geçmiş onların AAD'sine girmez
    expect(await cipher.decryptRecord(saklanan)).toEqual(ornekKayit());
    expect(await cipher.decryptSummary(saklanan)).toEqual({ v: 1, kullaniciAdi: 'deniz' });
  });

  it('geçmişsiz kayıtta (önceki sürümün yazdığı) geçmiş yok sayılmalı; silme işaretinin geçmişi yazılmalı', async () => {
    const { cipher } = await LocalCipher.create();

    expect(await cipher.decryptHistory(await cipher.encryptRecord(ornekKayit()))).toBeUndefined();
    const silme = await cipher.encryptRecord({ id: 'kayit-1', hlc: HLC, deleted: true, history: [HLC] });
    expect(await cipher.decryptHistory(silme)).toEqual([HLC]);
  });

  const tasimalar: Array<[string, (s: StoredRecord, baska: StoredRecord) => StoredRecord]> = [
    ['başka kayda', (s, baska) => ({ ...baska, historyIv: s.historyIv, history: s.history })],
    ['başka damgaya', (s) => ({ ...s, hlc: HybridLogicalClock.format({ wallMs: 2_000, counter: 0, nodeId: 'cihazA' }) })],
    ['başka şifreli içeriğe (iv)', (s, baska) => ({ ...s, iv: baska.iv, ciphertext: baska.ciphertext })],
    ['bozulmuş haliyle', (s) => ({ ...s, history: flipByte(s.history as string) })],
    ['özetin yerine', (s) => ({ ...s, historyIv: s.summaryIv, history: s.summary })],
  ];

  it.each(tasimalar)('geçmiş %s taşınırsa açılmamalı', async (_ad, tasi) => {
    const { cipher } = await LocalCipher.create();
    const saklanan = await cipher.encryptRecord(gecmisli(), { v: 1 });
    const baska = await cipher.encryptRecord({ ...gecmisli(), id: 'kayit-2' });

    await expect(cipher.decryptHistory(tasi(saklanan, baska))).rejects.toThrow(DecryptionError);
  });

  it('özet sonradan eklenince (geri doldurma) geçmiş kalmalı', async () => {
    const { cipher } = await LocalCipher.create();

    const ozetli = await cipher.withSummary(await cipher.encryptRecord(gecmisli()), { v: 1 });

    expect(await cipher.decryptHistory(ozetli)).toEqual([HLC, ONCEKI]);
  });
});

describe('LocalCipher - Ortak örnekler (test-verileri/yerel-kasa, 9.5)', () => {
  interface Ornek {
    name: string;
    stored: StoredRecord;
    summaryUsed: boolean;
    summary: unknown;
    /** Halin geçmişi (inceleme bulgusu S7); yoksa kayıtta geçmiş yok. */
    history?: string[];
    payload: unknown;
  }
  const dosya = testVerisi<{ localKey: string; cases: Ornek[] }>('yerel-kasa/ornekler.json');

  it.each(dosya.cases.map((ornek) => [ornek.name, ornek] as const))('%s', async (_ad, ornek) => {
    const cipher = await LocalCipher.fromRawKey(base64UrlToBytes(dosya.localKey));

    if (ornek.summaryUsed) {
      expect(await cipher.decryptSummary(ornek.stored)).toEqual(ornek.summary);
    } else if (ornek.stored.summary !== undefined) {
      await expect(cipher.decryptSummary(ornek.stored)).rejects.toThrow(DecryptionError);
    } else {
      expect(await cipher.decryptSummary(ornek.stored)).toBeUndefined();
    }
    if (ornek.payload === null) {
      if (ornek.stored.deleted) expect((await cipher.decryptRecord(ornek.stored)).deleted).toBe(true);
      else await expect(cipher.decryptRecord(ornek.stored)).rejects.toThrow(DecryptionError);
    } else {
      expect((await cipher.decryptRecord(ornek.stored)).payload).toEqual(ornek.payload);
    }
    expect(await cipher.decryptHistory(ornek.stored)).toEqual(ornek.history);
  });
});
