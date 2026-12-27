// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { leftBehindNotice, lostKeysResetNotice, rejoinNotice, resetNotice } from '../../ui/resetNotice';
import { setLocale } from '../../i18n/locale';

describe('bu cihazdaki kasayı silme onayı', () => {
  it('kasa başka cihazda yoksa bütün kayıtların gideceğini söylemeli ve önce yedek önermeli', () => {
    const notice = resetNotice([{ isSelf: true }], true);
    expect(notice.message).toContain('yalnız bu cihazda');
    expect(notice.message).not.toContain('diğer cihazlarında durur');
    expect(notice.offerBackup).toBe(true);
  });

  it('başka cihaz varsa kasanın onlarda durduğunu ve bu cihazın kendini onların listesinden çıkaracağını söylemeli', () => {
    const notice = resetNotice([{ isSelf: false }, { isSelf: true }], true);
    expect(notice.message).toContain('Kasa diğer cihazlarında durur');
    expect(notice.message).toContain('kendini onların listesinden çıkarır');
    expect(notice.message).toContain('silindikten sonra söylenir');
    // Kullanıcıya elle çıkarma işi bırakılmaz (önceki metin "çıkarmayı unutma" diyordu)
    expect(notice.message).not.toContain('unutma');
    expect(notice.offerBackup).toBe(false);
  });

  it('İngilizcesi de aynı şeyi söylemeli', () => {
    setLocale('en');
    try {
      expect(resetNotice([{ isSelf: false }, { isSelf: true }], true).message).toContain('removes itself from their list');
    } finally {
      setLocale('tr');
    }
  });

  it('bu cihaz kasadan çıkarıldıysa: burada yapılan değişikliklerin diğer cihazlarda olmayabileceğini söylemeli ve önce yedek önermeli', () => {
    const notice = resetNotice([{ isSelf: false }, { isSelf: true }], true, true);
    expect(notice.message).toContain('diğer cihazlarında olmayabilir');
    // Kasa diğer cihazlarda dursa da burada sonradan yapılanlar orada yok: "durur" güvencesi verilmez
    expect(notice.message).not.toContain('Kasa diğer cihazlarında durur');
    expect(notice.message).toContain('Silmeden önce şifreli yedek al.');
    expect(notice.offerBackup).toBe(true);
    // Yedek alınamayan yerde yedek önerilmez, uyarı kalır
    const noBackup = resetNotice([{ isSelf: false }, { isSelf: true }], false, true);
    expect(noBackup.message).toContain('diğer cihazlarında olmayabilir');
    expect(noBackup.message).not.toContain('yedek');
    expect(noBackup.offerBackup).toBe(false);
    setLocale('en');
    try {
      expect(resetNotice([{ isSelf: false }, { isSelf: true }], true, true).message).toContain('may not be on your other devices');
    } finally {
      setLocale('tr');
    }
  });

  it('yedek alınamayan yerde yedek önerilmemeli', () => {
    const notice = resetNotice([{ isSelf: true }], false);
    expect(notice.message).toContain('yalnız bu cihazda');
    expect(notice.message).not.toContain('yedek');
    expect(notice.offerBackup).toBe(false);
  });
});

describe('anahtarları kaybolan kasayı silme onayı (kilit ekranı)', () => {
  it('kasa diğer cihazlarda duruyorsa onları adlarıyla söylemeli: bu cihaz yeniden bağlanır, listelerinden çıkarılır', () => {
    const message = lostKeysResetNotice({ devices: ['iPhone', 'Pixel 8'], unsent: 0 });
    expect(message).toContain('Kasa diğer cihazlarında durur (iPhone, Pixel 8)');
    expect(message).toContain('yeniden bağla');
    expect(message).toContain('listesinden de çıkar');
    expect(message).not.toContain('değişiklik');
  });

  it('henüz hiçbir yere gitmemiş değişiklik varsa önce onların kaybolacağını ve nasıl gideceklerini söylemeli', () => {
    const message = lostKeysResetNotice({ devices: ['iPhone'], unsent: 2 });
    expect(message).toMatch(/^Bu cihazdaki 2 değişiklik henüz diğer cihazlarına gitmedi: silersen kaybolur\./);
    expect(message).toContain('aynı ağa');
    expect(message).toContain('Kasa diğer cihazlarında durur (iPhone)');
  });

  it('diğer cihazlar bilinmiyorsa (ağ sırları da açılamadı) iki durumu da söylemeli: başka cihazdaysa onlarda durur, yalnız bu cihazdaysa yedek', () => {
    const message = lostKeysResetNotice({ unsent: 0 });
    expect(message).toContain('okunamıyor');
    expect(message).toContain('Kasa başka cihazlarındaysa onlarda durur');
    expect(message).toContain('yeniden bağla');
    expect(message).toContain('listesinden de çıkar');
    expect(message).toContain('şifreli yedeğin varsa');
    expect(message).not.toContain('yalnız bu cihazdaydı');
  });

  it('kasa yalnız bu cihazdaysa kayıtların zaten açılamadığını söylemeli ve yedeği göstermeli', () => {
    const message = lostKeysResetNotice({ devices: [], unsent: 0 });
    expect(message).toContain('yalnız bu cihazdaydı');
    expect(message).toContain('şifreli yedeğin varsa');
    expect(message).not.toContain('diğer cihazlarında');
  });
});

describe('silmeden sonra: ayrılışın ulaşamadığı cihazlar (kurulum ekranındaki not)', () => {
  it('hiçbirine ulaşılamadıysa hepsini adlarıyla söyleyip onlarda bu cihazı çıkarmayı istemeli', () => {
    const message = leftBehindNotice({ self: 'Tablet', devices: ['MacBook', 'Pixel'], someReached: false });
    expect(message).toBe("Kasanın bu cihazdan silindiği diğer cihazlarına bildirilemedi: MacBook, Pixel. Onlarda Tablet cihazını Cihazlar'dan çıkar.");
  });

  it('tek cihaza ulaşılamadıysa tekil cümle', () => {
    const message = leftBehindNotice({ self: 'Tablet', devices: ['MacBook'], someReached: false });
    expect(message).toBe("Kasanın bu cihazdan silindiği MacBook cihazına bildirilemedi. Orada Tablet cihazını Cihazlar'dan çıkar.");
  });

  it('bir kısmına ulaşıldıysa: ulaşılanların ileteceğini, yine de kalırsa elle çıkarılacağını söylemeli', () => {
    const tek = leftBehindNotice({ self: 'Tablet', devices: ['Pixel'], someReached: true });
    expect(tek).toContain('Pixel cihazına doğrudan bildirilemedi');
    expect(tek).toContain('eşitlenince bunu iletir');
    expect(tek).toContain("Cihazlar'dan çıkar");
    const cok = leftBehindNotice({ self: 'Tablet', devices: ['iPhone', 'Pixel'], someReached: true });
    expect(cok).toContain('şu cihazlarına doğrudan bildirilemedi: iPhone, Pixel.');
  });

  it('İngilizce', () => {
    setLocale('en');
    try {
      expect(leftBehindNotice({ self: 'Tablet', devices: ['MacBook', 'Pixel'], someReached: false })).toBe(
        "Your other devices couldn't be told that the vault was deleted from this device: MacBook, Pixel. On them, remove Tablet from Devices."
      );
    } finally {
      setLocale('tr');
    }
  });
});

describe('silme onayı: bu cihazın eklediği cihaz henüz duyurulmadı (25 Aralık 2026 olayı)', () => {
  const iki = [{ isSelf: false }, { isSelf: true }];

  it('yeni cihazı diğerlerine yalnız bu cihazın tanıtabileceğini söyler, önce eşitlemeyi önerir', () => {
    const notice = resetNotice(iki, true, false, ['Fedora']);
    expect(notice.message).toContain('Fedora cihazını diğer cihazlarına yalnız bu cihaz tanıtabilir, henüz tanıtamadı. Silersen Fedora onlarla eşitlenemez.');
    expect(notice.syncFirst).toBe(true);
    expect(notice.offerBackup).toBe(false);
  });

  it('birden çok yeni cihaz için çoğul tam cümle', () => {
    const notice = resetNotice(iki, true, false, ['Fedora', 'Pixel']);
    expect(notice.message).toContain('Fedora ve Pixel cihazlarını diğer cihazlarına yalnız bu cihaz tanıtabilir, henüz tanıtamadı. Silersen Fedora ve Pixel onlarla eşitlenemez.');
  });

  it('normal kullanımda görünmez', () => {
    expect(resetNotice(iki, true).syncFirst).toBeFalsy();
    expect(resetNotice(iki, true, false, []).message).not.toContain('tanıtabilir');
    // Kasadan çıkarılmış cihaz kimseyi tanıtamaz: uyarı yok
    expect(resetNotice(iki, true, true, ['Fedora']).syncFirst).toBeFalsy();
  });

  it('İngilizce', () => {
    setLocale('en');
    try {
      expect(resetNotice(iki, true, false, ['Fedora']).message).toContain('Only this device can introduce Fedora to your other devices');
    } finally {
      setLocale('tr');
    }
  });
});

describe('yeniden bağlanmanın onayı (ekleyen yeni cihazı tanıtamadan ayrıldı)', () => {
  it('kasanın silinip başka cihazdan yeniden bağlanacağını söyler', () => {
    const notice = rejoinNotice(0, true);
    expect(notice.message).toContain('diğer cihazlarından birinden yeniden bağlarsın');
    expect(notice.offerBackup).toBe(false);
  });

  it('yalnız bu cihazda duran değişiklik varsa kaybolacağını söyler ve önce yedek önerir', () => {
    const notice = rejoinNotice(2, true);
    expect(notice.message).toContain('Bu cihazdaki 2 değişiklik diğer cihazlarına gitmedi: silersen kaybolur.');
    expect(notice.offerBackup).toBe(true);
    expect(rejoinNotice(1, false).offerBackup).toBe(false);
  });
});
