// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { DeviceIdentity } from '@/core/crypto/DeviceIdentity';
import { LocalCipher } from '@/core/crypto/LocalCipher';
import { SyncEngine } from '@/core/sync/SyncEngine';
import type { EngineChange, RecordSummarizer } from '@/core/sync/SyncEngine';
import { knowledgeDigest } from '@/core/sync/knowledge';
import type { RecordPayload, StoredRecord } from '@/core/types';
import type { RecordStore } from '@/core/ports';
import { cihazOlustur, eslestir, flipByte, parolaKaydi } from './coreTestHelpers';
import type { TestCihazi } from './coreTestHelpers';

/** Sınamalık özet kuralı: site adı ve kullanıcı adı, parolası var mı; sürüm 1. */
interface Ozet {
  v: number;
  site?: string;
  kullanici: string;
  parolasiVar: boolean;
}
const kural: RecordSummarizer<RecordPayload, Ozet> = {
  summarize: (payload) => ({ v: 1, site: payload.metadata.serviceName, kullanici: payload.data.kullaniciAdi, parolasiVar: Boolean(payload.data.parola) }),
  read: (value) => (typeof value === 'object' && value !== null && (value as Ozet).v === 1 ? (value as Ozet) : undefined),
};

/** Cihazı aynı depolar ve anahtarlarla özet kuralıyla (yeniden) açar. */
async function ozetliAc(cihaz: TestCihazi, records: RecordStore = cihaz.records, summarizer = kural): Promise<{ engine: SyncEngine<RecordPayload, Ozet>; cipher: LocalCipher }> {
  const cipher = await LocalCipher.fromRawKey(cihaz.rawKey);
  const engine = await SyncEngine.open<RecordPayload, Ozet>({
    identity: await DeviceIdentity.restore(cihaz.exported),
    cipher,
    records,
    registryStore: cihaz.registryStore,
    now: cihaz.now,
    summarizer,
  });
  return { engine, cipher };
}

describe('SyncEngine - Kayıtların özeti (liste bilgisi, mimari 4.2)', () => {
  it('kasa açılınca yalnız özetler okunmalı: tam içerik çözülüp JSON olarak okunmamalı', async () => {
    const mac = await cihazOlustur('Mac', 'macos');
    const { engine: ilk } = await ozetliAc(mac);
    await ilk.save(parolaKaydi('GitHub'), 'kayit-1');
    await ilk.save(parolaKaydi('Banka'), 'kayit-2');

    const decrypt = vi.spyOn(LocalCipher.prototype, 'decryptRecord');
    const { engine } = await ozetliAc(mac);
    await engine.get('olmayan');

    expect(decrypt).not.toHaveBeenCalled();
    decrypt.mockRestore();
    expect(engine.summaries().map((entry) => entry.summary.site).sort()).toEqual(['Banka', 'GitHub']);
    expect(JSON.stringify(engine.summaries())).not.toContain('Gizli-123!');
  });

  it('özeti olmayan eski kayıt okunmalı ve özeti bir kez aynı damgayla yazılmalı: olay yayılmamalı, kısa özet değişmemeli', async () => {
    const mac = await cihazOlustur('Mac', 'macos');
    // Önceki sürüm: özet kuralı yok
    await mac.engine.save(parolaKaydi('GitHub'), 'kayit-1');
    const once = await mac.records.getAll();
    const kisaOnce = await knowledgeDigest(mac.engine.knowledge());
    expect(once[0].summary).toBeUndefined();

    const { engine, cipher } = await ozetliAc(mac);
    const olaylar: EngineChange[] = [];
    engine.onChange((change) => olaylar.push(change));
    expect(engine.summaryOf('kayit-1')?.summary).toEqual({ v: 1, site: 'GitHub', kullanici: 'deniz', parolasiVar: true });
    await engine.get('kayit-1');

    const sonra = (await mac.records.getAll())[0];
    expect(sonra.hlc).toBe(once[0].hlc);
    expect(sonra.ciphertext).toBe(once[0].ciphertext);
    expect(await cipher.decryptSummary(sonra)).toEqual({ v: 1, site: 'GitHub', kullanici: 'deniz', parolasiVar: true });
    expect(olaylar).toEqual([]);
    expect(await knowledgeDigest(engine.knowledge())).toBe(kisaOnce);
  });

  it('özeti eski kuralla yazılmış kayıt yeniden doldurulmalı', async () => {
    const mac = await cihazOlustur('Mac', 'macos');
    const eskiKural: RecordSummarizer<RecordPayload, Ozet> = { ...kural, summarize: (payload) => ({ ...kural.summarize(payload), v: 0 }) };
    const { engine: ilk } = await ozetliAc(mac, mac.records, eskiKural);
    await ilk.save(parolaKaydi('GitHub'), 'kayit-1');

    const { engine, cipher } = await ozetliAc(mac);
    await engine.get('kayit-1');

    expect(((await cipher.decryptSummary((await mac.records.getAll())[0])) as Ozet).v).toBe(1);
  });

  it('geri doldurmadan önce kayıt değiştiyse özet yazılmamalı (yeni gelen kayıt ezilmez)', async () => {
    const mac = await cihazOlustur('Mac', 'macos');
    await mac.engine.save(parolaKaydi('GitHub'), 'kayit-1');
    const { engine: baska } = await ozetliAc(mac);
    await baska.get('x');
    // Diskteki kayıt geri doldurma okurken başka bir yazmayla değişmiş: dizindeki damga eskisi
    const eski = (await mac.records.getAll())[0];
    const ikinci = await cihazOlustur('Mac2', 'macos');
    await ikinci.engine.save(parolaKaydi('Yeni'), 'kayit-1');
    const yeni: StoredRecord = (await ikinci.records.getAll())[0];
    let okundu = false;
    const depo: RecordStore = {
      getAll: async () => [{ ...eski, summary: undefined, summaryIv: undefined }],
      get: async () => {
        okundu = true;
        return yeni;
      },
      putMany: vi.fn(async () => undefined),
    };

    const { engine } = await ozetliAc(mac, depo);
    await engine.summaries();
    await engine.knowledge();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(okundu).toBe(true);
    expect(depo.putMany).not.toHaveBeenCalled();
  });

  it('başka cihazdan gelen kaydın özeti de yazılmalı', async () => {
    const mac = await cihazOlustur('Mac', 'macos');
    const iphone = await cihazOlustur('iPhone', 'ios');
    await eslestir(mac, iphone);
    const { engine: macOzetli } = await ozetliAc(mac);
    await iphone.engine.save(parolaKaydi('GitHub'), 'kayit-1');
    const [kayit] = await iphone.engine.list();

    await macOzetli.receiveLetter(await iphone.engine.sealUpdate(mac.engine.deviceId, [kayit], []));

    expect(macOzetli.summaryOf('kayit-1')?.summary.site).toBe('GitHub');
    expect((await mac.records.get('kayit-1'))?.summary).toBeDefined();
  });

  it('silinen kaydın özeti listeden çıkmalı', async () => {
    const mac = await cihazOlustur('Mac', 'macos');
    const { engine } = await ozetliAc(mac);
    await engine.save(parolaKaydi('GitHub'), 'kayit-1');

    await engine.remove('kayit-1');

    expect(engine.summaries()).toEqual([]);
  });

  it('özeti bozuk kayıt tam içerikten okunmalı; tam içeriği bozuk kayıt açılışta okunamaz sayılmalı', async () => {
    const mac = await cihazOlustur('Mac', 'macos');
    const { engine: ilk } = await ozetliAc(mac);
    await ilk.save(parolaKaydi('GitHub'), 'kayit-1');
    await ilk.save(parolaKaydi('Banka'), 'kayit-2');
    const [a, b] = await Promise.all([mac.records.get('kayit-1'), mac.records.get('kayit-2')]);
    await mac.records.putMany([
      { ...(a as StoredRecord), summary: flipByte((a as StoredRecord).summary as string) },
      { ...(b as StoredRecord), ciphertext: flipByte((b as StoredRecord).ciphertext) },
    ]);

    const { engine } = await ozetliAc(mac);

    expect(engine.summaries().map((entry) => entry.id)).toEqual(['kayit-1']);
    expect(engine.unreadableRecordIds()).toEqual(['kayit-2']);
  });

  describe('update: kaydı tam içerikten yeniden kurmak', () => {
    it('bilinmeyen gizli alanlar korunmalı, önceki şifreli hal dönmeli', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const { engine } = await ozetliAc(mac);
      const icerik = parolaKaydi('GitHub');
      await engine.save({ ...icerik, data: { ...icerik.data, otp: 'otpauth://totp/x?secret=JBSWY3DPEHPK3PXP', gelecek: 'bilinmeyen' } as RecordPayload['data'] }, 'kayit-1');
      const once = await mac.records.get('kayit-1');

      const { records, previous } = await engine.update(['kayit-1'], (current) => {
        const full = current.get('kayit-1')?.payload as RecordPayload;
        return [{ id: 'kayit-1', payload: { ...full, data: { ...full.data, parola: 'Yeni-Parola-1' } } }];
      });

      const [kayit] = await engine.list();
      expect(kayit.payload?.data).toEqual({ kullaniciAdi: 'deniz', parola: 'Yeni-Parola-1', otp: 'otpauth://totp/x?secret=JBSWY3DPEHPK3PXP', gelecek: 'bilinmeyen' });
      expect(records).toHaveLength(1);
      expect(previous.get('kayit-1')).toEqual(once);
    });

    it('tam içeriği okunmamış var olan kayıt yazılamamalı', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const { engine } = await ozetliAc(mac);
      await engine.save(parolaKaydi('GitHub'), 'kayit-1');

      await expect(engine.update([], () => [{ id: 'kayit-1', payload: parolaKaydi('Özetten') }])).rejects.toThrow('tam içeriği okunmadan');
      expect((await engine.list())[0].payload?.metadata.serviceName).toBe('GitHub');
    });

    it('yeni kayıt ve silme yazılabilmeli', async () => {
      const mac = await cihazOlustur('Mac', 'macos');
      const { engine } = await ozetliAc(mac);
      await engine.save(parolaKaydi('GitHub'), 'kayit-1');

      await engine.update(['kayit-1'], () => [{ id: 'kayit-2', payload: parolaKaydi('Banka') }, { id: 'kayit-1', deleted: true }]);

      expect(engine.summaries().map((entry) => entry.summary.site)).toEqual(['Banka']);
    });
  });
});
