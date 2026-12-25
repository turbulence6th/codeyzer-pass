// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  chromeCandidates,
  chromeConflictSections,
  chromeImportEntries,
  chromeImportPlan,
  chromeImportSummary,
  chromeOtpResult,
  MAX_CHROME_FILE_CHARS,
  MAX_CHROME_ROWS,
  parseChromePasswords,
  parseCsv,
  type ChromeRow,
  type VaultLogin,
} from '../../app/chromeImport';
import { UserError } from '../../core';

/**
 * Chrome'dan (ve Google Parola Yöneticisi'nden) parola aktarma (YEDEK_VE_KURTARMA.md 3.19): Chrome'un "Şifreleri dışa
 * aktar" CSV'si okunur, kasaya göre plan çıkar; kasadaki kayıtlar hiçbir durumda değişmez. Örnek dosyalar
 * `test-verileri/chrome-parolalari/`'de (Türkçe karakterli, notlu, uygulama satırlı, eski başlıklı, sırası farklı, bozuk).
 */
const dosya = (ad: string) => readFileSync(new URL(`../../../test-verileri/chrome-parolalari/${ad}`, import.meta.url), 'utf8');

const satir = (row: Partial<ChromeRow>): ChromeRow => ({ name: '', url: '', username: '', password: '', note: '', otp: false, ...row });

const hata = (work: () => unknown): UserError => {
  try {
    work();
  } catch (error) {
    if (error instanceof UserError) return error;
    throw error;
  }
  throw new Error('Hata fırlatılmadı.');
};

describe('CSV (RFC 4180)', () => {
  it('tırnaklı alan, alan içinde virgül, çift tırnak kaçışı ve alan içinde satır sonu', () => {
    expect(parseCsv('a,"b,c","d ""e"" f","g\nh"\r\n1,2,3,4')).toEqual([
      ['a', 'b,c', 'd "e" f', 'g\nh'],
      ['1', '2', '3', '4'],
    ]);
  });

  it('CRLF, LF ve CR satır sonları; baştaki BOM ve sondaki boş satırlar', () => {
    expect(parseCsv('\ufeffa,b\r\nc,d\ne,f\rg,h\r\n\r\n\n')).toEqual([
      ['a', 'b'],
      ['c', 'd'],
      ['e', 'f'],
      ['g', 'h'],
    ]);
  });

  it('boş alanlar korunur; tamamen boş satır atlanır', () => {
    expect(parseCsv('a,,c\n\n,,\n')).toEqual([
      ['a', '', 'c'],
      ['', '', ''],
    ]);
  });

  it('kapanmayan tırnak dosyayı bozuk sayar', () => {
    expect(hata(() => parseCsv('a,"b\nc,d')).key).toBe('Parola dosyası okunamadı: dosya bozuk görünüyor.');
  });
});

describe("Chrome'un parola dosyası", () => {
  it('bugünkü Chrome: başlık name,url,username,password,note; Türkçe karakter, tırnak, virgül ve çok satırlı not', () => {
    const rows = parseChromePasswords(dosya('chrome.csv'));
    expect(rows).toHaveLength(9);
    expect(rows[0]).toEqual({ name: 'github.com', url: 'https://github.com/login', username: 'deniz', password: 'Tz9#vQ2!pL@4', note: '', otp: false });
    expect(rows[1].password).toBe('gizli,virgüllü');
    expect(rows[2]).toMatchObject({ username: '12345678901', password: 'Çağrı-Şifre-ğüİı', note: "e-Devlet şifresi; PTT'den alındı" });
    expect(rows[3]).toMatchObject({ password: 'Banka "tırnaklı" 2026', note: 'Müşteri no: 4411\nKart: 4444 **** 1234' });
    expect(rows[7]).toMatchObject({ name: 'stackoverflow.com', password: '' });
  });

  it('eski Chrome (not sütunu yok), LF ve sondaki boş satırlar', () => {
    expect(parseChromePasswords(dosya('chrome-eski.csv'))).toEqual([
      { name: 'twitter.com', url: 'https://twitter.com/i/flow/login', username: 'deniz', password: 'Kus-Parola-33', note: '', otp: false },
      { name: 'www.sahibinden.com', url: 'https://secure.sahibinden.com/giris', username: 'deniz@gmail.com', password: 'İlan-Parola-44', note: '', otp: false },
    ]);
  });

  it('sütun sırası başlıktan okunur, bilinmeyen sütun yok sayılır, BOM atılır', () => {
    expect(parseChromePasswords(dosya('sirasi-farkli.csv'))).toEqual([
      { name: 'trendyol.com', url: 'https://www.trendyol.com/giris', username: 'ayse', password: 'Ayşe-Parola-1', note: '', otp: false },
      { name: '', url: 'https://hepsiburada.com/', username: 'ali', password: 'Ali-Parola-2', note: 'not var', otp: false },
    ]);
  });

  it('yalnız virgüllerden oluşan satır (tabloda kaydedilen dosyanın boş satırları) atlanır: parolasız sayılmaz', () => {
    const rows = parseChromePasswords('name,url,username,password\n,,,\n , , ,\ngithub.com,https://github.com/,deniz,p1\n,,,\n');
    expect(rows).toHaveLength(1);
    expect(chromeImportPlan(rows, []).empty).toBe(0);
  });

  it('başlığın büyük harfi ve boşluğu önemsiz; eksik alan boş sayılır', () => {
    expect(parseChromePasswords(' Name , URL ,Username,Password\nx.com,https://x.com/,deniz')).toEqual([
      { name: 'x.com', url: 'https://x.com/', username: 'deniz', password: '', note: '', otp: false },
    ]);
  });

  it('başlıksız, başka bir CSV ya da boş dosya anlaşılır hatayla reddedilir', () => {
    const beklenen = "Bu dosya tarayıcının parola dosyası değil. Tarayıcında Şifreleri dışa aktar'la indirilen CSV dosyasını seç.";
    expect(hata(() => parseChromePasswords(dosya('baska-dosya.csv'))).key).toBe(beklenen);
    expect(hata(() => parseChromePasswords('github.com,https://github.com/,deniz,parola')).key).toBe(beklenen);
    expect(hata(() => parseChromePasswords('')).key).toBe(beklenen);
    expect(hata(() => parseChromePasswords('{"format":"codeyzer-pass-yedek"}')).key).toBe(beklenen);
  });

  it('bozuk dosya (kapanmayan tırnak) okunmaz', () => {
    expect(hata(() => parseChromePasswords(dosya('bozuk-tirnak.csv'))).key).toBe('Parola dosyası okunamadı: dosya bozuk görünüyor.');
  });

  it('satır ve boyut sınırı aşılırsa anlaşılır hata', () => {
    const fazla = ['name,url,username,password', ...Array.from({ length: MAX_CHROME_ROWS + 1 }, (_, i) => `s${i}.com,https://s${i}.com/,u,p`)].join('\n');
    const satirHatasi = hata(() => parseChromePasswords(fazla));
    expect(satirHatasi.key).toBe('Dosyada çok fazla satır var: en çok {count} parola aktarılabilir.');
    expect(satirHatasi.params).toEqual({ count: MAX_CHROME_ROWS });

    const sinirda = ['name,url,username,password', ...Array.from({ length: MAX_CHROME_ROWS }, (_, i) => `s${i}.com,https://s${i}.com/,u,p`)].join('\n');
    expect(parseChromePasswords(sinirda)).toHaveLength(MAX_CHROME_ROWS);

    expect(hata(() => parseChromePasswords('name,url,username,password\n' + 'x'.repeat(MAX_CHROME_FILE_CHARS))).key).toBe('Dosya çok büyük.');
  });
});

describe('aktarma planı', () => {
  const plan = (rows: ChromeRow[], vault: VaultLogin[] = []) => chromeImportPlan(rows, vault);

  it('web satırı: adres kökene indirilir (yol ve sorgu atılır), ad sitenin kayıt edilebilir alan adı', () => {
    const { add } = plan(parseChromePasswords(dosya('chrome.csv')));
    expect(add[0].payload).toEqual({ data: { kullaniciAdi: 'deniz', parola: 'Tz9#vQ2!pL@4' }, metadata: { serviceName: 'github.com', url: 'https://github.com' } });
    expect(add[1].payload.metadata).toEqual({ serviceName: 'google.com', url: 'https://accounts.google.com' });
    expect(add.map((entry) => entry.payload.metadata.serviceName)).toContain('192.168.1.1');
  });

  it("Chrome'un adı alan adı değilse (elle verilmiş ad) olduğu gibi kalır; adsız satıra site adı", () => {
    const { add } = plan([
      satir({ name: 'İş e-postası', url: 'https://mail.sirket.com.tr/owa/', username: 'deniz', password: 'p1' }),
      satir({ url: 'https://www.hepsiburada.com/uyelik', username: 'ali', password: 'p2' }),
    ]);
    expect(add.map((entry) => entry.payload.metadata)).toEqual([
      { serviceName: 'İş e-postası', url: 'https://mail.sirket.com.tr' },
      { serviceName: 'hepsiburada.com', url: 'https://www.hepsiburada.com' },
    ]);
  });

  it('şemasız adres (elle düzenlenmiş dosya: github.com/login) https ile okunur; alan adına benzemeyen yazı adres sayılmaz', () => {
    const { add } = plan([
      satir({ url: 'github.com/login', username: 'deniz', password: 'p1' }),
      satir({ url: 'mail.sirket.com.tr:8443', username: 'deniz', password: 'p2' }),
      satir({ name: 'Banka', url: 'Benim bankam', username: 'deniz', password: 'p3' }),
      satir({ name: 'Ağ', url: 'intranet', username: 'deniz', password: 'p4' }),
    ]);
    expect(add.map((entry) => entry.payload.metadata)).toEqual([
      { serviceName: 'github.com', url: 'https://github.com' },
      { serviceName: 'sirket.com.tr', url: 'https://mail.sirket.com.tr:8443' },
      { serviceName: 'Banka' },
      { serviceName: 'Ağ' },
    ]);
  });

  it('http ya da https olmayan adres kayda yazılmaz; ad kalır', () => {
    const { add } = plan([satir({ name: 'Eklenti', url: 'chrome-extension://abc/popup.html', username: 'd', password: 'p' })]);
    expect(add[0].payload.metadata).toEqual({ serviceName: 'Eklenti' });
  });

  it("Android uygulama satırı: paket adı kayda bağlanır; Chrome'un SHA-512 özeti imza özeti alanına girmez", () => {
    const rows = parseChromePasswords(dosya('chrome.csv'));
    const { add } = plan(rows);
    const instagram = add.find((entry) => entry.payload.data.kullaniciAdi === 'deniz_insta');
    expect(instagram?.payload).toEqual({
      data: { kullaniciAdi: 'deniz_insta', parola: 'insta-Parola-1' },
      metadata: { serviceName: 'Instagram', android: 'com.instagram.android' },
    });
  });

  it('Android satırında 32 baytlık (SHA-256) özet imza özeti olarak yazılır; adı paket adıysa ayrıca ad yazılmaz', () => {
    const { add } = plan(parseChromePasswords(dosya('chrome.csv')));
    const banka = add.find((entry) => entry.payload.metadata.android === 'com.bankam.mobil');
    expect(banka?.payload.metadata).toEqual({
      android: 'com.bankam.mobil',
      androidCerts: { 'com.bankam.mobil': ['31:4D:8E:B0:E0:C3:51:0D:4F:6D:C5:6E:75:7E:39:40:A3:96:A4:EF:B8:71:80:70:A7:28:77:FE:12:A3:1A:B1'] },
    });
  });

  it('not yeni kayda baştaki ve sondaki boşluklar atılarak, satır sonları LF olarak yazılır; yalnız boşluksa yazılmaz', () => {
    const { add } = plan([
      satir({ name: 'a', url: 'https://a.com/', username: 'd', password: 'p1', note: '  Soru: ilk okul\r\nCevap: x\r\n' }),
      satir({ name: 'b', url: 'https://b.com/', username: 'd', password: 'p2', note: ' \r\n ' }),
    ]);
    expect(add.map((entry) => entry.payload.data.not)).toEqual(['Soru: ilk okul\nCevap: x', undefined]);
    expect(add[1].payload.data).not.toHaveProperty('not');
  });

  it('bozuk Android adresi uygulamaya bağlanmaz', () => {
    const { add } = plan([satir({ name: 'Garip', url: 'android://@../kotu/', username: 'd', password: 'p' })]);
    expect(add[0].payload.metadata).toEqual({ serviceName: 'Garip' });
  });

  it('parolası boş satır atlanır, dosyada tekrar eden satır bir kez eklenir, not yeni kaydın notuna yazılır', () => {
    const result = plan(parseChromePasswords(dosya('chrome.csv')));
    expect(result.empty).toBe(1);
    expect(result.duplicates).toBe(1);
    expect(result.add).toHaveLength(7);
    expect(result.add.filter((entry) => entry.payload.data.not !== undefined).map((entry) => [entry.payload.metadata.serviceName, entry.payload.data.not])).toEqual([
      ['turkiye.gov.tr', "e-Devlet şifresi; PTT'den alındı"],
      ['bankam.com.tr', 'Müşteri no: 4411\nKart: 4444 **** 1234'],
    ]);
    // Notsuz satırın kaydında alan yok
    expect(result.add[0].payload.data).toEqual({ kullaniciAdi: 'deniz', parola: 'Tz9#vQ2!pL@4' });
    expect(result.same).toBe(0);
    expect(result.conflicts).toEqual([]);
  });

  it('kasada aynı site, kullanıcı adı ve parola varsa atlanır (alt alan adı, büyük harf ve boşluk önemsiz)', () => {
    const vault: VaultLogin[] = [{ id: 'k1', metadata: { serviceName: 'GitHub', url: 'https://github.com' }, kullaniciAdi: ' Deniz ', parola: 'Tz9#vQ2!pL@4' }];
    const result = plan([satir({ name: 'gist.github.com', url: 'https://gist.github.com/login', username: 'deniz', password: 'Tz9#vQ2!pL@4' })], vault);
    expect(result).toMatchObject({ add: [], same: 1, conflicts: [] });
  });

  it('kasada aynı site ve kullanıcı adıyla farklı parola: eklenmez, listelenir; var olan kayıt değişmez', () => {
    const vault: VaultLogin[] = [{ id: 'k1', metadata: { serviceName: 'GitHub', url: 'https://github.com' }, kullaniciAdi: 'deniz', parola: 'yeni-parola' }];
    const result = plan([satir({ name: 'github.com', url: 'https://github.com/login', username: 'deniz', password: 'eski-parola' })], vault);
    expect(result.add).toEqual([]);
    expect(result.conflicts).toEqual([
      {
        title: 'github.com',
        username: 'deniz',
        existing: 'k1',
        entry: { payload: { data: { kullaniciAdi: 'deniz', parola: 'eski-parola' }, metadata: { serviceName: 'github.com', url: 'https://github.com' } }, hasOtp: false },
      },
    ]);
    // Seçilirse ayrı kayıt olarak eklenir: kimliği yok, yeni kayıt olur
    expect(chromeImportEntries(result, { includeConflicts: false })).toEqual([]);
    expect(chromeImportEntries(result, { includeConflicts: true })).toEqual([result.conflicts[0].entry]);
  });

  it('başka kullanıcı adı ya da başka site yeni kayıttır', () => {
    const vault: VaultLogin[] = [{ id: 'k1', metadata: { url: 'https://github.com' }, kullaniciAdi: 'deniz', parola: 'p' }];
    const result = plan(
      [
        satir({ url: 'https://github.com/', username: 'deniz-is', password: 'p' }),
        satir({ url: 'https://gitlab.com/', username: 'deniz', password: 'p' }),
      ],
      vault
    );
    expect(result.add).toHaveLength(2);
  });

  it('Android satırı kasadaki kayda bağlı uygulamayla eşleşir', () => {
    const vault: VaultLogin[] = [
      { id: 'k1', metadata: { serviceName: 'Instagram', url: 'https://instagram.com', android: 'com.instagram.barcelona', androidApps: ['com.instagram.android'] }, kullaniciAdi: 'deniz_insta', parola: 'insta-Parola-1' },
    ];
    const result = plan([satir({ name: 'Instagram', url: 'android://abc=@com.instagram.android/', username: 'deniz_insta', password: 'insta-Parola-1' })], vault);
    expect(result).toMatchObject({ add: [], same: 1 });
  });

  it('dosyada aynı site ve kullanıcı adıyla iki farklı parola: ilki eklenir, ikincisi listelenir', () => {
    const result = plan([
      satir({ name: 'live.com', url: 'https://login.live.com/', username: 'deniz@outlook.com', password: 'birinci' }),
      satir({ name: 'live.com', url: 'https://account.live.com/', username: 'deniz@outlook.com', password: 'ikinci' }),
    ]);
    expect(result.add.map((entry) => entry.payload.data.parola)).toEqual(['birinci']);
    // Kasada yok: kasadaki farklı parolalarla aynı listeye girmez, kendi listesinde
    expect(result.conflicts).toEqual([]);
    expect(result.fileConflicts.map((conflict) => [conflict.entry.payload.data.parola, conflict.existing])).toEqual([['ikinci', undefined]]);
    expect(result.fileConflictAccounts).toBe(1);
    // Anahtar açılırsa ayrı kayıt olarak eklenir
    expect(chromeImportEntries(result, { includeConflicts: true }).map((entry) => entry.payload.data.parola)).toEqual(['birinci', 'ikinci']);
  });

  it('dosyada aynı hesabın üç farklı parolası tek hesap sayılır; kasada aynı hesap varsa hepsi kasadaki farklı parolalardır', () => {
    const live = (password: string) => satir({ name: 'live.com', url: 'https://login.live.com/', username: 'deniz@outlook.com', password });
    const result = plan([live('a'), live('b'), live('c')]);
    expect(result.fileConflicts).toHaveLength(2);
    expect(result.fileConflictAccounts).toBe(1);

    const vault: VaultLogin[] = [{ id: 'k1', metadata: { url: 'https://live.com' }, kullaniciAdi: 'deniz@outlook.com', parola: 'kasadaki' }];
    const withVault = plan([live('a'), live('b')], vault);
    expect(withVault.conflicts.map((conflict) => conflict.existing)).toEqual(['k1', 'k1']);
    expect(withVault).toMatchObject({ fileConflicts: [], fileConflictAccounts: 0 });
  });

  it('site, uygulama ve adı olmayan satır: aynısı bir kez eklenir, kasada aynısı varsa atlanır; parolası farklıysa ayrı hesaptır', () => {
    const bos = (username: string, password: string) => satir({ username, password });
    const result = plan([bos('u', 'p'), bos('u', 'p'), bos('u', 'q')]);
    expect(result.add.map((entry) => entry.payload.data.parola)).toEqual(['p', 'q']);
    expect(result).toMatchObject({ duplicates: 1, conflicts: [], fileConflicts: [] });

    const vault: VaultLogin[] = [{ id: 'k1', metadata: {}, kullaniciAdi: 'U', parola: 'p' }];
    expect(plan([bos('u', 'p')], vault)).toMatchObject({ add: [], same: 1, conflicts: [] });
    expect(plan([bos('u', 'baska')], vault)).toMatchObject({ conflicts: [], fileConflicts: [] });
    expect(plan([bos('u', 'baska')], vault).add).toHaveLength(1);
    // Karşılaştırma için kasadaki adsız ve sitesiz kayıt da çözülür (aynı kullanıcı adıyla)
    expect(chromeCandidates([bos('u', 'p')], [{ id: 'k1', metadata: {}, kullaniciAdi: 'U' }, { id: 'k2', metadata: {}, kullaniciAdi: 'ali' }])).toEqual(['k1']);
  });

  it('kasaya hiç yazmaz: girdilerde kayıt kimliği yoktur', () => {
    const vault: VaultLogin[] = [{ id: 'k1', metadata: { url: 'https://github.com' }, kullaniciAdi: 'deniz', parola: 'a' }];
    const result = plan(parseChromePasswords(dosya('chrome.csv')), vault);
    for (const entry of chromeImportEntries(result, { includeConflicts: true })) expect(entry).not.toHaveProperty('id');
  });

  it('karşılaştırma için yalnız aynı site ve kullanıcı adlı kayıtlar çözülür', () => {
    const records = [
      { id: 'github', metadata: { url: 'https://github.com' }, kullaniciAdi: 'DENIZ' },
      { id: 'github-baska', metadata: { url: 'https://github.com' }, kullaniciAdi: 'ali' },
      { id: 'gitlab', metadata: { url: 'https://gitlab.com' }, kullaniciAdi: 'deniz' },
      { id: 'insta', metadata: { android: 'com.instagram.android' }, kullaniciAdi: 'deniz_insta' },
    ];
    expect(chromeCandidates(parseChromePasswords(dosya('chrome.csv')), records).sort()).toEqual(['github', 'insta']);
  });
});

describe('Safari ve Apple Parolalar dosyası', () => {
  it('başlık Title,URL,Username,Password,Notes,OTPAuth: ad Title\'dan, not Notes\'tan; doğrulama kodu anahtarı okunmaz, yalnız varlığı', () => {
    const rows = parseChromePasswords(dosya('safari.csv'));
    expect(rows).toEqual([
      { name: 'github.com (deniz)', url: 'https://github.com/', username: 'deniz', password: 'Safari-Parola-1', note: '', otp: true },
      { name: 'İş e-postası', url: 'https://mail.sirket.com.tr/owa/', username: 'deniz', password: 'Safari-Is-2', note: 'Müşteri no: 4411', otp: false },
      { name: 'Ev modemi', url: '', username: 'admin', password: 'modem-Parola-9', note: '', otp: false },
    ]);
    expect(JSON.stringify(rows)).not.toContain('JBSWY3DPEHPK3PXP');
  });

  it("Safari'nin adındaki \"(kullanıcı adı)\" atılır; kayıtta doğrulama kodu yoktur, işaretlenir", () => {
    const { add } = chromeImportPlan(parseChromePasswords(dosya('safari.csv')), []);
    expect(add.map((entry) => entry.payload)).toEqual([
      { data: { kullaniciAdi: 'deniz', parola: 'Safari-Parola-1' }, metadata: { serviceName: 'github.com', url: 'https://github.com' } },
      { data: { kullaniciAdi: 'deniz', parola: 'Safari-Is-2', not: 'Müşteri no: 4411' }, metadata: { serviceName: 'İş e-postası', url: 'https://mail.sirket.com.tr' } },
      { data: { kullaniciAdi: 'admin', parola: 'modem-Parola-9' }, metadata: { serviceName: 'Ev modemi' } },
    ]);
    expect(add.map((entry) => entry.hasOtp)).toEqual([true, false, false]);
  });
});

describe('özet metinleri', () => {
  const lines = (rows: ChromeRow[], vault: VaultLogin[] = [], includeConflicts = false) => {
    const result = chromeImportPlan(rows, vault);
    return chromeImportSummary(result, chromeImportEntries(result, { includeConflicts })).map(({ count, other }) => [other, count]);
  };

  it('tekrar eden satır: kasada olanın ya da farklı parolalının tekrarı da sayılır, ileti "bir kez eklenecek" demez', () => {
    const github = satir({ url: 'https://github.com/', username: 'deniz', password: 'p' });
    const vault: VaultLogin[] = [{ id: 'k1', metadata: { url: 'https://github.com' }, kullaniciAdi: 'deniz', parola: 'p' }];
    expect(lines([github, github], vault)).toEqual([
      ['{count} kayıt zaten kasada; atlanacak.', 1],
      ['{count} satır dosyada daha önceki bir satırın aynısı; atlanacak.', 1],
    ]);
  });

  it('parolasız ve doğrulama kodlu satırlar; kodlar yalnız eklenecekler için sayılır, notlar aktarıldığı için sayılmaz', () => {
    expect(lines(parseChromePasswords(dosya('safari.csv')))).toEqual([
      ["{count} hesabın iki adımlı doğrulama anahtarı aktarılmayacak; kaydı düzenleyip İki adımlı doğrulama kodu ekle'yle ekleyebilirsin.", 1],
    ]);
    expect(lines([satir({ url: 'https://x.com/', username: 'd', password: '' })])).toEqual([['{count} satırda parola yok (Google ile giriş gibi); atlanacak.', 1]]);
    const vault: VaultLogin[] = [{ id: 'k1', metadata: { url: 'https://github.com' }, kullaniciAdi: 'deniz', parola: 'Safari-Parola-1' }];
    expect(lines(parseChromePasswords(dosya('safari.csv')), vault).map(([key]) => key)).not.toContain(
      "{count} hesabın iki adımlı doğrulama anahtarı aktarılmayacak; kaydı düzenleyip İki adımlı doğrulama kodu ekle'yle ekleyebilirsin."
    );
  });

  it('aktarma bitince yazılan kayıtların aktarılmayan doğrulama kodu anahtarları geçmiş zamanla', () => {
    const { add } = chromeImportPlan(parseChromePasswords(dosya('safari.csv')), []);
    expect(chromeOtpResult(add)).toEqual({
      count: 1,
      one: "{count} hesabın iki adımlı doğrulama anahtarı aktarılmadı; kaydı düzenleyip İki adımlı doğrulama kodu ekle'yle ekleyebilirsin.·tekil",
      other: "{count} hesabın iki adımlı doğrulama anahtarı aktarılmadı; kaydı düzenleyip İki adımlı doğrulama kodu ekle'yle ekleyebilirsin.",
    });
  });

  it('her satırın tekil ve çoğul anahtarı', () => {
    const result = chromeImportPlan([satir({ url: 'https://x.com/', username: 'd', password: '' })], []);
    expect(chromeImportSummary(result, [])).toEqual([
      { count: 1, one: '{count} satırda parola yok (Google ile giriş gibi); atlanacak.·tekil', other: '{count} satırda parola yok (Google ile giriş gibi); atlanacak.' },
    ]);
  });
});

describe('farklı parolaların listeleri', () => {
  const live = (password: string) => satir({ name: 'live.com', url: 'https://login.live.com/', username: 'deniz@outlook.com', password });

  it('boş kasada dosya içindeki farklı parolalar "kasadakinden farklı" denmeden kendi başlığıyla', () => {
    const sections = chromeConflictSections(chromeImportPlan([live('a'), live('b')], []));
    expect(sections.map(({ heading, description, items }) => [heading.other, heading.count, description, items.length])).toEqual([
      [
        '{count} hesap dosyada farklı parolalarla birden çok kez geçiyor',
        1,
        'Aynı site ve kullanıcı adı dosyada farklı parolalarla tekrar ediyor. İlki eklenir, aşağıdakiler eklenmez. İstersen ayrı kayıt olarak ekleyebilirsin.',
        1,
      ],
    ]);
  });

  it('kasadaki farklı parola ve dosya içindeki farklı parola ayrı listelerde', () => {
    const vault: VaultLogin[] = [{ id: 'k1', metadata: { url: 'https://github.com' }, kullaniciAdi: 'deniz', parola: 'kasadaki' }];
    const github = satir({ url: 'https://github.com/', username: 'deniz', password: 'dosyadaki' });
    const sections = chromeConflictSections(chromeImportPlan([github, live('a'), live('b')], vault));
    expect(sections.map(({ heading, items }) => [heading.other, heading.count, items.map((item) => item.entry.payload.data.parola)])).toEqual([
      ['{count} hesabın parolası kasadakinden farklı', 1, ['dosyadaki']],
      ['{count} hesap dosyada farklı parolalarla birden çok kez geçiyor', 1, ['b']],
    ]);
    expect(sections.map(({ heading }) => heading.one)).toEqual([
      '{count} hesabın parolası kasadakinden farklı·tekil',
      '{count} hesap dosyada farklı parolalarla birden çok kez geçiyor·tekil',
    ]);
  });

  it('farklı parola yoksa liste yok', () => {
    expect(chromeConflictSections(chromeImportPlan([live('a')], []))).toEqual([]);
  });
});
