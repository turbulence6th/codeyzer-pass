// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { RecordPayload, VaultRecord } from '../../core';
import { HybridLogicalClock } from '../../core';
import {
  type PendingLogin,
  type PendingLoginAnswer,
  type PendingLoginEntry,
  parsePendingLogin,
  parsePendingStore,
  pendingLoginChanges,
  saveKeyStore,
} from '../../app/savedLogins';
import { testVerisi } from '../testVerisi';

/**
 * Otomatik doldurmada kaydedilen parolanın biçimi: Android servisi yazar (CapturedLogin.toJson), çekirdek okur. Örnekler
 * iki tarafın ortak dosyasında (test-verileri/otomatik-doldurma-kaydi/kayit.json).
 */
interface EntryVectors {
  valid: Array<{ name: string; json: Record<string, unknown> }>;
  invalid: Array<{ name: string; json: unknown }>;
  store: { name: string; json: { v: number; items: Array<{ epk: string; ct: string; at: number }> } };
  saveKey: { name: string; json: { v: number; ecdhPublicKey: string } };
}

const vectors = testVerisi<EntryVectors>('otomatik-doldurma-kaydi/kayit.json');

describe('bekleyen kaydın biçimi (ortak örnekler)', () => {
  it.each(vectors.valid)('kabul eder: $name', ({ json }) => {
    expect(parsePendingLogin(json)).toEqual(json);
  });

  it.each(vectors.invalid)('reddeder: $name', ({ json }) => {
    expect(parsePendingLogin(json)).toBeUndefined();
  });

  it('bilmediği alanı atar (önceki sürüm yeni alanı tanımaz, kayıt yine okunur)', () => {
    const json = { ...vectors.valid[0]!.json, sonradanEklenen: 'x' };
    expect(parsePendingLogin(json)).toEqual(vectors.valid[0]!.json);
  });
});

describe('servisin mühürlediği anahtarın dosyası (ortak örnek)', () => {
  it(vectors.saveKey.name, () => {
    expect(JSON.parse(saveKeyStore(vectors.saveKey.json.ecdhPublicKey))).toEqual(vectors.saveKey.json);
  });
});

describe('bekleyen kayıtların dosyası (ortak örnek)', () => {
  it(vectors.store.name, () => {
    expect(parsePendingStore(JSON.stringify(vectors.store.json))).toEqual(vectors.store.json.items);
  });

  it.each([
    ['dosya yok', null],
    ['JSON değil', '{bozuk'],
    ['bilinmeyen sürüm', JSON.stringify({ v: 2, items: [] })],
    ['öğeler dizi değil', JSON.stringify({ v: 1, items: {} })],
  ])('boş sayar: %s', (_name, raw) => {
    expect(parsePendingStore(raw)).toEqual([]);
  });

  it('eksik alanlı öğeyi atlar, diğerlerini okur', () => {
    const [first, second] = vectors.store.json.items;
    const raw = JSON.stringify({ v: 1, items: [{ epk: first!.epk, at: first!.at }, second, 'yazı'] });
    expect(parsePendingStore(raw)).toEqual([second]);
  });
});

const T0 = 1_790_000_000_000;
const CERT = Array.from({ length: 32 }, (_, index) => (index + 16).toString(16).toUpperCase()).join(':');
const CERT2 = Array.from({ length: 32 }, () => 'AB').join(':');

const kayit = (id: string, payload: RecordPayload, changedAt = T0, deleted = false): VaultRecord => ({
  id,
  hlc: HybridLogicalClock.format({ wallMs: changedAt, counter: 0, nodeId: 'cihaz' }),
  deleted,
  payload,
});
const web = (url: string, kullaniciAdi: string, parola: string, extra: Partial<RecordPayload['data']> = {}): RecordPayload => ({
  data: { kullaniciAdi, parola, ...extra },
  metadata: { url, lastUpdated: '2026-01-01T00:00:00.000Z' },
});
let sira = 0;
/** Kutudaki öğe: kimliği (epk) her girişte farklı. */
const giris = (login: Partial<PendingLogin> & Pick<PendingLogin, 'user' | 'password'>, at = T0 + 1000): PendingLoginEntry => ({
  id: `kutu-${++sira}`,
  login: { kind: 'giris' as const, url: 'https://giris.ornek.com', ...login },
  at,
});
const iso = (ms: number) => new Date(ms).toISOString();
/** Yeni kayıtlar sırayla yeni-1, yeni-2… kimliğini alır. */
const uygula = (records: VaultRecord[], entries: PendingLoginEntry[], answers: Record<string, PendingLoginAnswer> = {}) => {
  let yeni = 0;
  return pendingLoginChanges(records, entries, new Map(Object.entries(answers)), () => `yeni-${++yeni}`);
};

describe('bekleyen kayıtları kasaya yazmak (Chrome eklentisinin kararıyla)', () => {
  it('sitede hesap yoksa yeni kayıt: site adı, adres, kullanıcı adı, parola ve zaman', () => {
    const { changes, outcomes } = uygula([], [giris({ user: 'deniz', password: 'p1' })]);
    expect(changes).toEqual([
      {
        id: 'yeni-1',
        change: 'yeni',
        payload: { data: { kullaniciAdi: 'deniz', parola: 'p1' }, metadata: { serviceName: 'ornek.com', url: 'https://giris.ornek.com', lastUpdated: iso(T0 + 1000) } },
      },
    ]);
    expect(outcomes).toEqual(['yeni']);
  });

  it('aynı kullanıcının parolası farklıysa günceller; kod ve bağlı uygulama kalır', () => {
    const eski = web('https://ornek.com/oturum', 'Deniz', 'eski', { otp: 'otpauth://totp/x?secret=JBSWY3DPEHPK3PXP' });
    eski.metadata.android = 'com.ornek.uygulama';
    const { changes, outcomes } = uygula([kayit('k1', eski)], [giris({ user: 'deniz', password: 'yeni' })]);
    expect(changes).toEqual([
      { id: 'k1', change: 'guncellendi', payload: { data: { ...eski.data, parola: 'yeni' }, metadata: { ...eski.metadata, lastUpdated: iso(T0 + 1000) } } },
    ]);
    expect(outcomes).toEqual(['guncellendi']);
  });

  it('gizlenen parola uyarısı parola güncellenince kalkmalı (yeni parola yeniden denetlenir)', () => {
    const eski = web('https://ornek.com', 'deniz', '482913');
    eski.metadata.uyariGizli = true;
    const { changes } = uygula([kayit('k1', eski)], [giris({ user: 'deniz', password: '777111' })]);
    expect(changes[0].payload.metadata).not.toHaveProperty('uyariGizli');
    expect(changes[0].payload.metadata).toMatchObject({ url: 'https://ornek.com' });
  });

  it('parola aynıysa bir şey yazmaz', () => {
    const { changes, outcomes } = uygula([kayit('k1', web('https://ornek.com', 'deniz', 'p1'))], [giris({ user: 'deniz', password: 'p1' })]);
    expect(changes).toEqual([]);
    expect(outcomes).toEqual(['ayni']);
  });

  it('kullanıcı adında büyük küçük harf ve Türkçe İ fark etmez; başka sitenin aynı kullanıcısı aday değildir', () => {
    const records = [kayit('baska', web('https://baska.com', 'DENİZ', 'x')), kayit('k1', web('https://ornek.com', 'DENİZ', 'x'))];
    const { changes } = uygula(records, [giris({ user: 'deniz', password: 'y' })]);
    expect(changes.map((change) => change.id)).toEqual(['k1']);
  });

  it('bağlı sitenin aynı kullanıcı adı ve parolalı kaydı varsa bir şey yazmaz; parolası farklıysa o kayıt değişmez, sayfanın sitesine yeni kayıt (CHROME_EKLENTISI.md 6.15)', () => {
    const steam = kayit('steam', web('https://store.steampowered.com', 'oyuncu', 'p1'));
    const ayni = uygula([steam], [giris({ url: 'https://steamcommunity.com/login', user: 'oyuncu', password: 'p1' })]);
    expect(ayni.outcomes).toEqual(['ayni']);
    expect(ayni.changes).toEqual([]);
    const farkli = uygula([steam], [giris({ url: 'https://steamcommunity.com/login', user: 'oyuncu', password: 'p2' })]);
    expect(farkli.outcomes).toEqual(['yeni']);
    expect(farkli.changes.map((change) => [change.id, change.payload.metadata.url])).toEqual([['yeni-1', 'https://steamcommunity.com/login']]);
    // Tek yönlü bağın tersi bağlı sayılmaz: discord.com'un kaydı discordapp.com'da
    const ters = uygula([kayit('d', web('https://discord.com', 'oyuncu', 'p1'))], [giris({ url: 'https://discordapp.com', user: 'oyuncu', password: 'p1' })]);
    expect(ters.outcomes).toEqual(['yeni']);
  });

  it('silinmiş kayıt aday değildir', () => {
    const { outcomes } = uygula([kayit('k1', web('https://ornek.com', 'deniz', 'x'), T0, true)], [giris({ user: 'deniz', password: 'y' })]);
    expect(outcomes).toEqual(['yeni']);
  });

  it('kayıt bekleyen kayıttan sonra değiştiyse ezilmez (başka cihazda daha yeni parola); yazılmayan kayıt bildirilir', () => {
    const records = [kayit('k1', web('https://ornek.com', 'deniz', 'daha-yeni'), T0 + 5000)];
    const { changes, outcomes, stale } = uygula(records, [giris({ user: 'deniz', password: 'eski-giris' }, T0 + 1000)]);
    expect(changes).toEqual([]);
    expect(outcomes).toEqual(['eski']);
    expect(stale).toEqual(['k1']);
  });

  it('sırayla uygulanır: aynı hesabın iki kaydı tek yeni kayıt olur, son parola kalır; sonuçlar girdinin sırasıyla', () => {
    const later = giris({ user: 'deniz', password: 'ikinci' }, T0 + 2000);
    const earlier = giris({ user: 'deniz', password: 'birinci' }, T0 + 1000);
    const { changes, outcomes } = uygula([], [later, earlier]);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ id: 'yeni-1', change: 'yeni' });
    expect(changes[0]!.payload.data.parola).toBe('ikinci');
    expect(outcomes).toEqual(['guncellendi', 'yeni']);
  });

  describe('parola değiştirme', () => {
    const degistir = (login: Partial<PendingLogin>): PendingLoginEntry => ({
      id: `kutu-${++sira}`,
      login: { kind: 'degistir' as const, url: 'https://ornek.com', user: 'deniz', current: 'eski', password: 'yeni', ...login },
      at: T0 + 1000,
    });

    it('mevcut parolası formdaki eski parola olan hesap güncellenir', () => {
      const records = [kayit('baska-hesap', web('https://ornek.com', 'deniz', 'baska')), kayit('k1', web('https://ornek.com', 'deniz', 'eski'))];
      const { changes } = uygula(records, [degistir({})]);
      expect(changes.map((change) => [change.id, change.payload.data.parola])).toEqual([['k1', 'yeni']]);
    });

    it('yeni parola zaten kayıtlıysa bir şey yazmaz', () => {
      expect(uygula([kayit('k1', web('https://ornek.com', 'deniz', 'yeni'))], [degistir({})]).outcomes).toEqual(['ayni']);
    });

    it('kullanıcı adı yoksa sitenin bütün hesaplarına bakılır', () => {
      const { changes } = uygula([kayit('k1', web('https://ornek.com', 'deniz', 'eski'))], [degistir({ user: '' })]);
      expect(changes.map((change) => change.id)).toEqual(['k1']);
    });

    it('eşleşen hesap yoksa yeni kayıt (kullanıcı "Kaydet" dedi)', () => {
      expect(uygula([kayit('k1', web('https://ornek.com', 'deniz', 'tutmayan'))], [degistir({})]).outcomes).toEqual(['yeni']);
    });

    it('mevcut parolası bilinmeyen değiştirme giriş gibidir', () => {
      const { changes } = uygula([kayit('k1', web('https://ornek.com', 'deniz', 'tutmayan'))], [degistir({ current: undefined })]);
      expect(changes.map((change) => [change.id, change.payload.data.parola])).toEqual([['k1', 'yeni']]);
    });
  });

  describe('uygulamada', () => {
    const uygulamada = (login: Partial<PendingLogin> = {}, at = T0 + 1000): PendingLoginEntry => ({
      id: `kutu-${++sira}`,
      login: { kind: 'giris' as const, app: 'com.ornek.uygulama', appCerts: [CERT], title: 'Örnek', user: 'deniz', password: 'yeni', ...login },
      at,
    });
    const bagli = (certs?: string[]): RecordPayload => ({
      data: { kullaniciAdi: 'deniz', parola: 'eski' },
      metadata: { serviceName: 'Örnek', android: 'com.ornek.uygulama', ...(certs && { androidCerts: { 'com.ornek.uygulama': certs } }) },
    });
    const gmail = () => web('https://mail.google.com', 'deniz', 'yeni');

    it('yeni kayıt: uygulamanın adı, paket adı ve imza özetleri', () => {
      const { changes } = uygula([], [uygulamada()]);
      expect(changes).toEqual([
        {
          id: 'yeni-1',
          change: 'yeni',
          payload: {
            data: { kullaniciAdi: 'deniz', parola: 'yeni' },
            metadata: { serviceName: 'Örnek', android: 'com.ornek.uygulama', androidCerts: { 'com.ornek.uygulama': [CERT] }, lastUpdated: iso(T0 + 1000) },
          },
        },
      ]);
    });

    it('imzası tutan bağlı kayıt sorusuz güncellenir', () => {
      const { changes, questions } = uygula([kayit('k1', bagli([CERT]))], [uygulamada()]);
      expect(questions).toEqual([]);
      expect(changes).toHaveLength(1);
      expect(changes[0]).toMatchObject({ id: 'k1', change: 'guncellendi' });
      expect(changes[0]!.payload.data.parola).toBe('yeni');
    });

    it('imza özeti olmayan bağa uygulamanın imzası sorusuz eklenmez: aynı soru, aday o kayıt (H11)', () => {
      const entry = uygulamada();
      const { changes, outcomes, questions } = uygula([kayit('k1', bagli())], [entry]);
      expect(changes).toEqual([]);
      expect(outcomes).toEqual(['soru']);
      expect(questions).toEqual([{ id: entry.id, kind: 'imza', app: 'com.ornek.uygulama', title: 'Örnek', user: 'deniz', candidates: ['k1'] }]);
    });

    it('imza özeti olmayan bağda "bağla" parolayı günceller ve imzayı ekler; "yeni" ayrı kayıt açar', () => {
      const entry = uygulamada();
      const bagla = uygula([kayit('k1', bagli())], [entry], { [entry.id]: { record: 'k1' } });
      expect(bagla.outcomes).toEqual(['guncellendi']);
      expect(bagla.changes).toHaveLength(1);
      expect(bagla.changes[0]).toMatchObject({ id: 'k1', change: 'guncellendi' });
      expect(bagla.changes[0]!.payload.data.parola).toBe('yeni');
      expect(bagla.changes[0]!.payload.metadata.androidCerts).toEqual({ 'com.ornek.uygulama': [CERT] });

      const yeni = uygula([kayit('k1', bagli())], [entry], { [entry.id]: 'yeni' });
      expect(yeni.outcomes).toEqual(['yeni']);
      expect(yeni.changes.map((change) => change.id)).toEqual(['yeni-1']);
    });

    it('uygulamanın imzası okunamadıysa eklenecek imza yok: paket adıyla bağlı kayıt sorusuz güncellenir', () => {
      const { changes, questions } = uygula([kayit('k1', bagli())], [uygulamada({ appCerts: undefined })]);
      expect(questions).toEqual([]);
      expect(changes.map((change) => [change.id, change.change, change.payload.data.parola])).toEqual([['k1', 'guncellendi', 'yeni']]);
      expect(changes[0]!.payload.metadata.androidCerts).toBeUndefined();
    });

    it('imza özeti tutmayan bağlı kayıt aday değildir: aynı paket adlı başka uygulama, yeni kayıt açılır', () => {
      const { changes, outcomes } = uygula([kayit('k1', bagli([CERT2]))], [uygulamada()]);
      expect(outcomes).toEqual(['yeni']);
      expect(changes[0]!.id).toBe('yeni-1');
    });

    it('bağlı kayıt yoksa aynı kullanıcı adı ve parolalı kayda sorusuz bağlanmaz: kullanıcıya sorulur (H11)', () => {
      const entry = uygulamada();
      const { changes, outcomes, questions } = uygula([kayit('gmail', gmail())], [entry]);
      expect(changes).toEqual([]);
      expect(outcomes).toEqual(['soru']);
      expect(questions).toEqual([{ id: entry.id, kind: 'bagla', app: 'com.ornek.uygulama', title: 'Örnek', user: 'deniz', candidates: ['gmail'] }]);
    });

    it('"bağla" cevabı uygulamayı seçilen kayda imzasıyla bağlar, parola değişmez', () => {
      const site = gmail();
      const entry = uygulamada();
      const { changes, outcomes, questions } = uygula([kayit('gmail', site)], [entry], { [entry.id]: { record: 'gmail' } });
      expect(outcomes).toEqual(['baglandi']);
      expect(questions).toEqual([]);
      expect(changes).toEqual([
        {
          id: 'gmail',
          change: 'baglandi',
          app: 'Örnek',
          payload: { data: site.data, metadata: { ...site.metadata, android: 'com.ornek.uygulama', androidCerts: { 'com.ornek.uygulama': [CERT] } } },
        },
      ]);
    });

    it('"yeni" cevabı yeni kayıt açar, aday kayda dokunmaz', () => {
      const entry = uygulamada();
      const { changes, outcomes } = uygula([kayit('gmail', gmail())], [entry], { [entry.id]: 'yeni' });
      expect(outcomes).toEqual(['yeni']);
      expect(changes.map((change) => [change.id, change.change])).toEqual([['yeni-1', 'yeni']]);
    });

    it('birden çok aday adlarına göre sıralı ve en çok üç; imzası tutmayan bağı olan kayıt aday değildir', () => {
      const ayni = (serviceName: string, extra: Partial<RecordPayload['metadata']> = {}): RecordPayload => ({
        data: { kullaniciAdi: 'Deniz', parola: 'yeni' },
        metadata: { serviceName, ...extra },
      });
      const records = [
        kayit('z', ayni('Zoom')),
        kayit('a', ayni('Amazon')),
        kayit('o', ayni('Outlook')),
        kayit('g', ayni('Gmail')),
        kayit('taklit', ayni('Ana kayıt', { android: 'com.ornek.uygulama', androidCerts: { 'com.ornek.uygulama': [CERT2] } })),
      ];
      const { questions } = uygula(records, [uygulamada()]);
      expect(questions.map((question) => question.candidates)).toEqual([['a', 'g', 'o']]);
    });

    it('geçersiz cevapta yeniden sorulur: seçilen kayıt silinmiş; başka imzayla bağlanmış kayda bağlanmaz', () => {
      const entry = uygulamada();
      const outlook = kayit('outlook', web('https://outlook.com', 'deniz', 'yeni'), T0, true);
      const silinmis = uygula([kayit('gmail', gmail()), outlook], [entry], { [entry.id]: { record: 'outlook' } });
      expect(silinmis.outcomes).toEqual(['soru']);
      expect(silinmis.questions[0]!.candidates).toEqual(['gmail']);
      const site = gmail();
      const baskaImza = { ...site, metadata: { ...site.metadata, android: 'com.ornek.uygulama', androidCerts: { 'com.ornek.uygulama': [CERT2] } } };
      const taklit = uygula([kayit('gmail', baskaImza)], [entry], { [entry.id]: { record: 'gmail' } });
      expect(taklit.changes.map((change) => change.id)).toEqual(['yeni-1']);
    });

    it('seçilen kayıt sonradan değiştiyse uygulama bağlanır, daha yeni parola ezilmez', () => {
      const entry = uygulamada({ password: 'eski-giris' }, T0 + 1000);
      const records = [kayit('gmail', web('https://mail.google.com', 'deniz', 'daha-yeni'), T0 + 5000)];
      const { changes, outcomes } = uygula(records, [entry], { [entry.id]: { record: 'gmail' } });
      expect(outcomes).toEqual(['baglandi']);
      expect(changes[0]!.payload.data.parola).toBe('daha-yeni');
      expect(changes[0]!.payload.metadata.android).toBe('com.ornek.uygulama');
    });

    it('sorulan girişten sonra aynı uygulama ve kullanıcı için gelenler bekler; cevaptan sonra sırayla uygulanır', () => {
      const ilk = uygulamada({}, T0 + 1000);
      const sonraki = uygulamada({ password: 'daha-yeni' }, T0 + 2000);
      const baskaKullanici = uygulamada({ user: 'ali', password: 'p' }, T0 + 3000);
      const sor = uygula([kayit('gmail', gmail())], [ilk, sonraki, baskaKullanici]);
      expect(sor.outcomes).toEqual(['soru', 'bekliyor', 'yeni']);
      expect(sor.questions.map((question) => question.id)).toEqual([ilk.id]);

      // Cevaptan sonraki turda kutuda kalan iki giriş: uygulama kayda bağlanır, sonra gelen parola onu günceller
      const cevap = uygula([kayit('gmail', gmail())], [ilk, sonraki], { [ilk.id]: { record: 'gmail' } });
      expect(cevap.outcomes).toEqual(['baglandi', 'guncellendi']);
      expect(cevap.changes).toHaveLength(1);
      expect(cevap.changes[0]).toMatchObject({ id: 'gmail', change: 'guncellendi' });
      expect(cevap.changes[0]!.payload.data.parola).toBe('daha-yeni');
      expect(cevap.changes[0]!.payload.metadata.androidCerts).toEqual({ 'com.ornek.uygulama': [CERT] });
    });

    it('aynı turda başka bir girişle açılan kayıt da aday olur', () => {
      const sitede = giris({ url: 'https://ornek.com', user: 'deniz', password: 'yeni' }, T0 + 1000);
      const { changes, outcomes, questions } = uygula([], [sitede, uygulamada({}, T0 + 2000)]);
      expect(outcomes).toEqual(['yeni', 'soru']);
      expect(changes.map((change) => change.id)).toEqual(['yeni-1']);
      expect(questions[0]!.candidates).toEqual(['yeni-1']);
    });
  });
});
