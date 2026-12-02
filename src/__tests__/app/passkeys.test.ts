// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { RecordPayload, VaultRecord } from '../../core';
import { ozet } from './ozet';
import { HybridLogicalClock, UserError } from '../../core';
import { NEW_RECORD_TARGET, passkeyChanges, passkeyMove, passkeyTargets } from '../../app/passkeys';

const anahtar = (rpId = 'google.com', userName = 'deniz@gmail.com') => ({
  credentialId: 'QUFB',
  rpId,
  userHandle: 'ZGVuaXo',
  userName,
  privateKey: 'MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQg',
  createdAt: 1_790_000_000_000,
});

const kayit = (id: string, payload: RecordPayload): VaultRecord => ({
  id,
  hlc: HybridLogicalClock.format({ wallMs: 1_790_000_000_000, counter: 0, nodeId: 'cihaz' }),
  deleted: false,
  payload,
});

describe('geçiş anahtarını başka kayda taşıma', () => {
  // Eski kayıt @'siz kullanıcı adıyla, geçiş anahtarı @'li adla ayrı kayıt olarak gelmiş
  const anahtarli: RecordPayload = {
    data: { kullaniciAdi: 'deniz@gmail.com', parola: '', passkey: anahtar() },
    metadata: { url: 'https://google.com', lastUpdated: '2026-11-01T10:00:00.000Z' },
  };
  const eski: RecordPayload = {
    data: { kullaniciAdi: 'deniz', parola: 'eski-gizli', otp: 'otpauth://totp/Google:deniz?secret=JBSWY3DPEHPK3PXP' },
    metadata: { url: 'https://accounts.google.com/signin', android: 'com.google.android.gm', lastUpdated: '2026-01-01T10:00:00.000Z' },
  };

  it('anahtar seçilen kayda geçer, oradaki parola, kod ve bağlı uygulama kalır; anahtardan başka şeyi olmayan kayıt silinir', () => {
    const move = passkeyMove(anahtarli, eski);
    expect(move.target).toEqual({ data: { ...eski.data, passkey: anahtar() }, metadata: eski.metadata });
    expect(move.source).toBeUndefined();
  });

  it('parolası, kodu, bağlı uygulaması ya da bilinmeyen gizli alanı olan kayıt anahtarsız kalır', () => {
    const kalir = (payload: RecordPayload) => passkeyMove(payload, eski).source;
    const parolali = { ...anahtarli, data: { ...anahtarli.data, parola: 'gizli' } };
    expect(kalir(parolali)).toEqual({ data: { kullaniciAdi: 'deniz@gmail.com', parola: 'gizli' }, metadata: anahtarli.metadata });
    expect(kalir({ ...anahtarli, data: { ...anahtarli.data, otp: 'otpauth://totp/x?secret=JBSWY3DPEHPK3PXP' } })?.data.otp).toBeDefined();
    expect(kalir({ ...anahtarli, metadata: { ...anahtarli.metadata, android: 'com.ornek' } })?.metadata.android).toBe('com.ornek');
    expect(kalir({ ...anahtarli, metadata: { ...anahtarli.metadata, androidApps: ['com.ornek.ikinci'] } })?.metadata.androidApps).toEqual(['com.ornek.ikinci']);
    expect(kalir({ ...anahtarli, metadata: { ...anahtarli.metadata, ios: 'com.ornek' } })).toBeDefined();
    // Daha yeni bir sürümün eklediği gizli alan: kayıt silinip alan kaybolmasın
    expect(kalir({ ...anahtarli, data: { ...anahtarli.data, notlar: 'yarın değiştir' } as RecordPayload['data'] })).toBeDefined();
  });

  it('anahtarı olmayan kayıttan ya da anahtarı olan kayda taşınmaz (kayıtta tek anahtar olur)', () => {
    expect(() => passkeyMove(eski, anahtarli)).toThrow('geçiş anahtarı yok');
    // İleti kullanıcı içindir: taşıma penceresi olduğu gibi gösterir (inceleme bulgusu A7)
    expect(() => passkeyMove(eski, anahtarli)).toThrow(UserError);
    expect(() => passkeyMove(anahtarli, { ...eski, data: { ...eski.data, passkey: { ...anahtar(), credentialId: 'QkJC' } } })).toThrow(
      'zaten geçiş anahtarı var'
    );
  });

  it("taşınabilecek kayıtlar: anahtarı olmayan diğer kayıtlar, anahtarın sitesinin kayıtları önce", () => {
    const kaynak = kayit('k', anahtarli);
    const records = [
      kayit('github', { data: { kullaniciAdi: 'deniz', parola: 'x' }, metadata: { url: 'https://github.com' } }),
      kaynak,
      kayit('youtube', { data: { kullaniciAdi: 'deniz', parola: 'x' }, metadata: { url: 'https://youtube.com' } }),
      kayit('google', { data: { kullaniciAdi: 'deniz', parola: 'x' }, metadata: { url: 'https://accounts.google.com/signin' } }),
      kayit('baska-anahtar', { data: { kullaniciAdi: 'is', parola: '', passkey: anahtar() }, metadata: { url: 'https://google.com' } }),
    ];
    const targets = passkeyTargets(records.map(ozet), ozet(kaynak));
    expect(targets.map(({ record, sameSite }) => [record.id, sameSite])).toEqual([
      ['google', true],
      ['github', false],
      ['youtube', false],
    ]);
  });

  it('önerilen kayıt: sitede kullanıcı adı anahtardakiyle ya da e-postanın @ öncesiyle aynı olan; yoksa sitenin tek kaydı', () => {
    const kaynak = kayit('k', anahtarli);
    const site = (id: string, kullaniciAdi: string) => kayit(id, { data: { kullaniciAdi, parola: 'x' }, metadata: { url: 'https://google.com' } });
    const onerilen = (records: ReturnType<typeof kayit>[]) =>
      passkeyTargets([kaynak, ...records].map(ozet), ozet(kaynak)).find((target) => target.suggested)?.record.id;
    // Önce gelir ve seçili açılır
    expect(passkeyTargets([kaynak, site('is', 'deniz.is'), site('kisisel', 'Deniz')].map(ozet), ozet(kaynak)).map(({ record }) => record.id)).toEqual(['kisisel', 'is']);
    expect(onerilen([site('is', 'deniz.is'), site('kisisel', 'Deniz')])).toBe('kisisel');
    expect(onerilen([site('is', 'deniz.is'), site('tam', 'deniz@gmail.com')])).toBe('tam');
    expect(onerilen([site('tek', 'baska')])).toBe('tek');
    expect(onerilen([site('a', 'ali'), site('b', 'veli')])).toBeUndefined();
    // Başka sitedeki aynı adlı kayıt önerilmez
    expect(onerilen([kayit('gh', { data: { kullaniciAdi: 'deniz', parola: 'x' }, metadata: { url: 'https://github.com' } })])).toBeUndefined();
  });
});

describe('yeni geçiş anahtarının kaydı: kullanıcının oluştururken seçtiği kayıt', () => {
  const kayitlar: Array<[string, RecordPayload]> = [
    ['eski', { data: { kullaniciAdi: 'deniz', parola: 'eski-gizli' }, metadata: { url: 'https://accounts.google.com' } }],
    ['ayni-ad', { data: { kullaniciAdi: 'deniz@gmail.com', parola: 'x' }, metadata: { url: 'https://google.com' } }],
    ['anahtarli', { data: { kullaniciAdi: 'is', parola: '', passkey: { ...anahtar(), credentialId: 'QkJC', userHandle: 'aXM' } }, metadata: { url: 'https://google.com' } }],
  ];
  const yazilan = (targets?: Record<string, string>) => passkeyChanges(kayitlar, [anahtar()], targets);

  it('seçilen kayda eklenir; seçim yoksa aynı kullanıcı adlı kayda', () => {
    expect(yazilan({ QUFB: 'eski' })).toEqual([
      { id: 'eski', payload: { data: { kullaniciAdi: 'deniz', parola: 'eski-gizli', passkey: anahtar() }, metadata: { url: 'https://accounts.google.com', lastUpdated: new Date(1_790_000_000_000).toISOString() } } },
    ]);
    expect(yazilan().map((change) => change.id)).toEqual(['ayni-ad']);
  });

  it('"Yeni kayıt" seçildiyse aynı kullanıcı adlı kayıt olsa da yeni kayıt olur', () => {
    const [change] = yazilan({ QUFB: NEW_RECORD_TARGET });
    expect(change.id).toBeUndefined();
    expect(change.payload.data).toEqual({ kullaniciAdi: 'deniz@gmail.com', parola: '', passkey: anahtar() });
  });

  it('seçilen kayıt silindiyse ya da bu arada anahtarı olduysa olağan kurala döner', () => {
    expect(yazilan({ QUFB: 'silinmis' }).map((change) => change.id)).toEqual(['ayni-ad']);
    expect(yazilan({ QUFB: 'anahtarli' }).map((change) => change.id)).toEqual(['ayni-ad']);
  });

  it('aynı kullanıcının anahtarı seçimden önce gelir: site anahtarı yeniledi, eskisi yenisiyle değişir', () => {
    const yenilenen = { ...anahtar(), credentialId: 'Q0ND', userHandle: 'aXM' };
    expect(passkeyChanges(kayitlar, [yenilenen], { Q0ND: 'eski' }).map((change) => change.id)).toEqual(['anahtarli']);
  });
});
