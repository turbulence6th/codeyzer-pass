// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createRecordSummarizer, readRecordInfo, summarizeRecord, SUMMARY_VERSION, toRecordSummaries } from '../../app/recordSummary';
import type { RecordInfo } from '../../app/recordSummary';
import { isReused } from '../../app/recordView';
import { pendingLoginCandidates } from '../../app/savedLogins';
import { passkeyCandidates } from '../../app/passkeys';
import { base64UrlToBytes, DeviceIdentity, LocalCipher, LocalFingerprint, SyncEngine } from '../../core';
import type { EngineChange, RecordPayload, RecordSummarizer } from '../../core';
import { knowledgeDigest } from '../../core/sync/knowledge';
import { cihazOlustur, eslestir } from '../core/coreTestHelpers';
import { testVerisi } from '../testVerisi';
import { ozet } from './ozet';

interface Ornek {
  name: string;
  summary: unknown;
  /** Uygulamanın eski sürümlü özetten yeniden kurduğu özet. */
  rebuilt?: unknown;
  payload: RecordPayload | null;
}
const dosya = testVerisi<{ localKey: string; fingerprintPurpose: string; cases: Ornek[] }>('yerel-kasa/ornekler.json');
const ornekler = dosya.cases;
const surum = (value: unknown) => (value as { v: number }).v;
const ornekKurali = async () => createRecordSummarizer(await LocalFingerprint.fromVaultKey(base64UrlToBytes(dosya.localKey), dosya.fingerprintPurpose));

describe('kaydın liste bilgisi (özet; test-verileri/yerel-kasa)', () => {
  it('özet kuralının sürümü kaydın notunun bayrağıyla (Aralık 2026) 3 olmalı; örnekler aynı sürümle yazılmalı', () => {
    expect(SUMMARY_VERSION).toBe(3);
    expect(testVerisi<{ summaryVersion: number }>('yerel-kasa/ornekler.json').summaryVersion).toBe(SUMMARY_VERSION);
  });

  it.each(
    ornekler
      .filter((ornek) => ornek.payload !== null && surum(ornek.rebuilt ?? ornek.summary) === SUMMARY_VERSION)
      .map((ornek) => [ornek.name, ornek] as const)
  )('tam içerikten çıkan özet (iziyle) örnektekiyle aynı olmalı: %s', async (_ad, ornek) => {
    const kural = await ornekKurali();
    expect(await kural.summarize(ornek.payload as RecordPayload)).toEqual(ornek.rebuilt ?? ornek.summary);
  });

  it('özet gizli alan taşımamalı', async () => {
    const kural = await ornekKurali();
    for (const ornek of ornekler.filter((each) => each.payload)) {
      const json = JSON.stringify(await kural.summarize(ornek.payload as RecordPayload));
      expect(json).not.toMatch(/JBSWY3DP|GEZDGNBV|ozel-anahtar|Kedi-Balik|123456|Yeni-Parola|Parola1|önceki sürümün bilmediği|Kurtarma kodları/);
    }
  });

  it('kaydın notu özete girmemeli, yalnız var olduğu (ayrıntıda "Not" satırı çözmeden çizilir; KASA_VE_ANAHTARLAR.md 3.6)', () => {
    const notlu = summarizeRecord({ data: { kullaniciAdi: 'a', parola: 'b', not: 'Kurtarma kodları: 1111 2222' }, metadata: {} });
    expect(notlu.not).toBe(true);
    expect(JSON.stringify(notlu)).not.toContain('Kurtarma');
    // Notsuz, boş ya da bozuk not: bayrak yok (önceki özetlerle aynı biçim)
    expect(summarizeRecord({ data: { kullaniciAdi: 'a', parola: 'b' }, metadata: {} })).not.toHaveProperty('not');
    expect(summarizeRecord({ data: { kullaniciAdi: 'a', parola: 'b', not: '' }, metadata: {} })).not.toHaveProperty('not');
    expect(summarizeRecord({ data: { kullaniciAdi: 'a', parola: 'b', not: 5 }, metadata: {} } as unknown as RecordPayload)).not.toHaveProperty('not');
    // Diskten okunurken bayrak korunur, bozuğu özeti geçersiz kılar
    expect(readRecordInfo(notlu)).toEqual(notlu);
    expect(readRecordInfo({ ...notlu, not: 'metin' })).toBeUndefined();
    expect(readRecordInfo({ ...notlu, not: false })).not.toHaveProperty('not');
  });

  it('aynı parolalı kayıtların izi aynı, farklılarınki farklı olmalı; parolasız kaydın izi olmamalı', async () => {
    const kural = await ornekKurali();
    const iz = async (parola: string) => (await kural.summarize({ data: { kullaniciAdi: 'a', parola }, metadata: {} })).iz;
    expect(await iz('Yeni-Parola-2026')).toBe(await iz('Yeni-Parola-2026'));
    expect(await iz('Yeni-Parola-2026')).not.toBe(await iz('Yeni-Parola-2027'));
    expect(await kural.summarize({ data: { kullaniciAdi: 'a', parola: '', otp: 'otpauth://totp/x?secret=JBSWY3DPEHPK3PXP' }, metadata: {} })).not.toHaveProperty('iz');
    // İz yerel anahtarladır: başka cihazın kuralı aynı parolaya başka iz verir
    const baska = createRecordSummarizer(await LocalFingerprint.fromVaultKey(new Uint8Array(32).fill(7), 'parola'));
    expect((await baska.summarize({ data: { kullaniciAdi: 'a', parola: 'Yeni-Parola-2026' }, metadata: {} })).iz).not.toBe(await iz('Yeni-Parola-2026'));
  });

  it('örneklerin bu sürümle yazılmış özetleri okunmalı (sonraki sürümünki de: alanlar yalnız genişler); eskisi ve bozuğu okunmamalı', () => {
    for (const ornek of ornekler.filter((each) => each.summary)) {
      if (surum(ornek.summary) < SUMMARY_VERSION) {
        // Eski güç kuralıyla yazılmış (v 1): tam içerikten yeniden kurulur
        expect(readRecordInfo(ornek.summary), ornek.name).toBeUndefined();
        continue;
      }
      expect(readRecordInfo(ornek.summary)).toMatchObject({ kullaniciAdi: (ornek.summary as { kullaniciAdi: string }).kullaniciAdi });
    }
    const gecerli = { ...summarizeRecord({ data: { kullaniciAdi: 'a', parola: 'b' }, metadata: {} }), iz: 'q83vEjRWeJAq83vEjRWeJA' };
    expect(readRecordInfo(gecerli)).toEqual(gecerli);
    expect(readRecordInfo({ ...gecerli, v: SUMMARY_VERSION - 1 })).toBeUndefined();
    expect(readRecordInfo({ ...gecerli, parola: 'b' })).toBeUndefined();
    expect(readRecordInfo({ ...gecerli, guc: 'bilinmeyen' })).toBeUndefined();
    expect(readRecordInfo({ ...gecerli, iz: 5 })).toBeUndefined();
    expect(readRecordInfo({ ...gecerli, iz: 'kısa' })).toBeUndefined();
    expect(readRecordInfo({ ...gecerli, passkey: { rpId: 'x' } })).toBeUndefined();
    // Parolasız kaydın izi atılır
    expect(readRecordInfo({ ...gecerli, parola: false, guc: undefined })).not.toHaveProperty('iz');
    expect(readRecordInfo(undefined)).toBeUndefined();
  });

  it('bozuk içerikten de özet çıkmalı (başka cihazdan gelen kayıt): hata fırlatmamalı', async () => {
    expect(summarizeRecord({} as RecordPayload)).toEqual({ v: SUMMARY_VERSION, metadata: {}, kullaniciAdi: '', parola: false, otp: false });
    expect(summarizeRecord({ data: { kullaniciAdi: 5, parola: 7 }, metadata: [] } as unknown as RecordPayload)).toMatchObject({ kullaniciAdi: '', parola: false });
    expect(await (await ornekKurali()).summarize({} as RecordPayload)).toEqual({ v: SUMMARY_VERSION, metadata: {}, kullaniciAdi: '', parola: false, otp: false });
  });

  it('v3\'ün simge alanı özete girmemeli, eski özetten de okurken atılmalı (inceleme bulgusu S28)', () => {
    const favicon = 'https://www.google.com/s2/favicons?domain=github.com';
    const ozeti = summarizeRecord({ data: { kullaniciAdi: 'u', parola: 'p' }, metadata: { serviceName: 'GitHub', favicon } });
    const eskiOzet = { ...ozeti, metadata: { serviceName: 'GitHub', favicon } };

    expect(ozeti.metadata).toEqual({ serviceName: 'GitHub' });
    expect(readRecordInfo(eskiOzet)?.metadata).toEqual({ serviceName: 'GitHub' });
  });
});

describe('tekrar eden parolalar (listedeki kayıtlar)', () => {
  const giris = (id: string, iz?: string) => ({ id, hlc: `00000000000000${id.length}:000000:test`, summary: { ...summarizeRecord({ data: { kullaniciAdi: id, parola: iz ? 'x' : '' }, metadata: {} }), ...(iz && { iz }) } });

  it('aynı izli kayıtlar birbirini göstermeli; iz listeye (arayüze, eklentiye) çıkmamalı', () => {
    const liste = toRecordSummaries([giris('a', 'IZ1'), giris('b', 'IZ2'), giris('c', 'IZ1'), giris('d'), giris('e', 'IZ1'), giris('f', 'IZ3')]);
    const tekrar = Object.fromEntries(liste.map((kayit) => [kayit.id, kayit.reusedWith]));

    expect(tekrar).toEqual({ a: ['c', 'e'], b: undefined, c: ['a', 'e'], d: undefined, e: ['a', 'c'], f: undefined });
    expect(liste.every((kayit) => !('iz' in kayit))).toBe(true);
    expect(JSON.stringify(liste)).not.toContain('IZ1');
    expect(liste.filter(isReused).map((kayit) => kayit.id)).toEqual(['a', 'c', 'e']);
  });
});

describe('güç kuralının sürümü artınca (eşitlemeye bir şey gitmeden yeniden hesap)', () => {
  it('eski kuralla yazılmış özet açılışta aynı damgayla yenilenmeli: düzey düzelmeli, iz eklenmeli; olay ve mektup olmamalı', async () => {
    const mac = await cihazOlustur('Mac', 'macos');
    const iphone = await cihazOlustur('iPhone', 'ios');
    await eslestir(mac, iphone);
    const eskiKural: RecordSummarizer<RecordPayload, unknown> = {
      summarize: (payload) => ({ ...summarizeRecord(payload), v: 1, guc: 'guclu' }),
      read: (value) => value,
    };
    const ac = async (summarizer: RecordSummarizer<RecordPayload, unknown>) =>
      SyncEngine.open<RecordPayload, unknown>({
        identity: await DeviceIdentity.restore(mac.exported),
        cipher: await LocalCipher.fromRawKey(mac.rawKey),
        records: mac.records,
        registryStore: mac.registryStore,
        now: mac.now,
        summarizer,
      });
    const once = await ac(eskiKural);
    await once.save({ data: { kullaniciAdi: 'oya', parola: 'Parola1!' }, metadata: { serviceName: 'Eski' } }, 'kayit-1');
    const diskOnce = (await mac.records.getAll())[0];
    const kisaOnce = await knowledgeDigest(once.knowledge());
    const disari = await once.sealUpdate(iphone.engine.deviceId, [], []);
    expect(disari).toBeDefined();

    const kural = createRecordSummarizer(await LocalFingerprint.fromVaultKey(mac.rawKey, 'parola'));
    const engine = await SyncEngine.open<RecordPayload, RecordInfo>({
      identity: await DeviceIdentity.restore(mac.exported),
      cipher: await LocalCipher.fromRawKey(mac.rawKey),
      records: mac.records,
      registryStore: mac.registryStore,
      now: mac.now,
      summarizer: kural,
    });
    const olaylar: EngineChange[] = [];
    engine.onChange((change) => olaylar.push(change));
    expect(engine.summaryOf('kayit-1')?.summary).toMatchObject({ v: SUMMARY_VERSION, guc: 'zayif', iz: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/) });
    await engine.get('kayit-1');

    const diskSonra = (await mac.records.getAll())[0];
    expect({ hlc: diskSonra.hlc, iv: diskSonra.iv, ciphertext: diskSonra.ciphertext }).toEqual({ hlc: diskOnce.hlc, iv: diskOnce.iv, ciphertext: diskOnce.ciphertext });
    expect(diskSonra.summary).not.toBe(diskOnce.summary);
    expect(readRecordInfo(await (await LocalCipher.fromRawKey(mac.rawKey)).decryptSummary(diskSonra))).toMatchObject({ guc: 'zayif' });
    // Eşitlenen bir değişiklik değil: olay (giden kutusu buradan beslenir) yok, kısa özet aynı
    expect(olaylar).toEqual([]);
    expect(await knowledgeDigest(engine.knowledge())).toBe(kisaOnce);
  });
});

describe('yeniden kuran yazmanın çözdüğü kayıtlar (yalnız karara girenler)', () => {
  const kayitlar = [
    ozet({ id: 'gmail', payload: { data: { kullaniciAdi: 'deniz@gmail.com', parola: 'p' }, metadata: { url: 'https://mail.google.com' } } }),
    ozet({ id: 'ayni-ad', payload: { data: { kullaniciAdi: 'Deniz', parola: 'p' }, metadata: { url: 'https://baska.com' } } }),
    ozet({ id: 'uygulama', payload: { data: { kullaniciAdi: 'x', parola: 'p' }, metadata: { android: 'com.ornek.posta' } } }),
    ozet({ id: 'ilgisiz', payload: { data: { kullaniciAdi: 'ali', parola: 'p' }, metadata: { url: 'https://ilgisiz.com' } } }),
    ozet({
      id: 'anahtarli',
      payload: {
        data: { kullaniciAdi: 'z', parola: '', passkey: { credentialId: 'QUFB', rpId: 'z.com', userHandle: 'eg', userName: 'z', privateKey: 'k', createdAt: 1 } },
        metadata: { url: 'https://z.com' },
      },
    }),
  ];

  it('Android\'in bekleyen girişleri: sitenin ya da uygulamanın, aynı kullanıcı adlı ve cevapta seçilen kayıtlar', () => {
    const giris = (login: Record<string, unknown>) => ({ id: 'e', at: 1, login: { kind: 'giris' as const, user: 'deniz', password: 'yeni', ...login } });
    expect(pendingLoginCandidates(kayitlar, [giris({ url: 'https://accounts.google.com' })])).toEqual(['gmail', 'ayni-ad']);
    expect(pendingLoginCandidates(kayitlar, [giris({ app: 'com.ornek.posta', user: 'q' })], new Map([['e', { record: 'ilgisiz' }]]))).toEqual(['uygulama', 'ilgisiz']);
  });

  it('iPhone\'un bekleyen geçiş anahtarları: anahtarlı kayıtlar, anahtarın sitesi ve seçilen kayıt', () => {
    const anahtar = { credentialId: 'QkJC', rpId: 'google.com', userHandle: 'eg', userName: 'deniz', privateKey: 'k', createdAt: 1 };
    expect(passkeyCandidates(kayitlar, [anahtar], { QkJC: 'ilgisiz' })).toEqual(['gmail', 'ilgisiz', 'anahtarli']);
  });
});
