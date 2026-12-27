// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { LAZY_MS, OWED_MS, SETTLE_MS, TellQueue } from '../../app/tellQueue';

const bulut = (now: number, toldAt?: number) => ({ now, nearby: false, ...(toldAt !== undefined && { toldAt }) });
const yakin = (now: number) => ({ now, nearby: true });

describe('TellQueue: zaman (POSTA_VE_BULUT.md 3.8 › Söyleme kuyruğu)', () => {
  it('ulaştı bilgisi her yolda hemen; acil bilgi aynı ağda hemen, bulutta SETTLE_MS toplanır', () => {
    const q = new TellQueue();
    expect(q.add('A', { confirm: true, via: 'icloud' }, bulut(1000)).due).toBe(1000);
    expect(q.add('B', { urgent: true }, yakin(1000)).due).toBe(1000);
    expect(q.add('C', { urgent: true }, bulut(1000)).due).toBe(1000 + SETTLE_MS);
  });

  it('acil olmayan bilgi bulutta son söylenenden LAZY_MS, en az SETTLE_MS; hiç söylenmediyse SETTLE_MS', () => {
    const q = new TellQueue();
    expect(q.add('A', {}, bulut(10_000, 9_000)).due).toBe(9_000 + LAZY_MS);
    expect(q.add('B', {}, bulut(10_000 + LAZY_MS, 10_000)).due).toBe(10_000 + LAZY_MS + SETTLE_MS);
    expect(q.add('C', {}, bulut(10_000)).due).toBe(10_000 + SETTLE_MS);
  });

  it('aynı ağda acil olmayan bilgi bir sonraki konuşmayı bekler: zamanlayıcı kurulmaz, ateşlenmez', () => {
    const q = new TellQueue();
    const tell = q.add('A', {}, yakin(0));
    expect(tell.lazy).toBe(true);
    expect(q.nextDue()).toBe(Infinity);
    expect(q.takeDue(Number.MAX_SAFE_INTEGER)).toBeUndefined();
  });

  it('testin kısalttığı aralıkta toplama süresi de en çok o kadar', () => {
    const q = new TellQueue(500);
    expect(q.add('A', { urgent: true }, bulut(0)).due).toBe(500);
    expect(q.add('B', {}, bulut(0, 0)).due).toBe(500);
  });
});

describe('TellQueue: birleşme (eş başına tek girdi, iş yutulmaz)', () => {
  it('zaman en erkeni: sonra gelen acil bilgi bekleyen tembel girdiyi öne çeker, tersi geri itmez', () => {
    const q = new TellQueue();
    q.add('A', {}, bulut(0, 0));
    expect(q.get('A')?.due).toBe(LAZY_MS);
    q.add('A', { urgent: true }, bulut(1000));
    expect(q.get('A')).toEqual({ due: 1000 + SETTLE_MS, urgent: true });
    q.add('A', {}, bulut(2000, 0));
    expect(q.get('A')).toEqual({ due: 1000 + SETTLE_MS, urgent: true });
  });

  it('ulaştı ve getiren bulut korunur; yeni bulut eskisinin yerine geçer', () => {
    const q = new TellQueue();
    q.add('A', { confirm: true, via: 'drive' }, bulut(0));
    q.add('A', { urgent: true }, bulut(5));
    expect(q.get('A')).toEqual({ due: 0, urgent: true, confirm: true, via: 'drive' });
    q.add('A', { confirm: true, via: 'icloud' }, bulut(6));
    expect(q.get('A')?.via).toBe('icloud');
  });

  it('tembel girdiye acil bilgi gelince tembellik kalkar (aynı ağda hemen)', () => {
    const q = new TellQueue();
    q.add('A', {}, yakin(0));
    const tell = q.add('A', { urgent: true }, yakin(100));
    expect(tell).toEqual({ due: 100, urgent: true });
    expect(q.nextDue()).toBe(100);
  });

  it('bulut girdisine aynı ağdan acil olmayan bilgi gelince bulut zamanı kalır (tembelleşmez)', () => {
    const q = new TellQueue();
    q.add('A', {}, bulut(0));
    const tell = q.add('A', {}, yakin(10));
    expect(tell.lazy).toBeUndefined();
    expect(tell.due).toBe(SETTLE_MS);
  });

  it('nextDue en erken girdi; takeDue zamanı gelenleri teker teker çıkarır', () => {
    const q = new TellQueue();
    q.add('A', { urgent: true }, bulut(0));
    q.add('B', { confirm: true }, bulut(3));
    q.add('C', {}, yakin(0));
    expect(q.nextDue()).toBe(3);
    expect(q.takeDue(2)).toBeUndefined();
    expect(q.takeDue(3)?.[0]).toBe('B');
    expect(q.takeDue(3)).toBeUndefined();
    expect(q.takeDue(SETTLE_MS)?.[0]).toBe('A');
    expect(q.has('C')).toBe(true);
  });

  it('gidemeyen bilgi aralık sonra yeniden denenir; arada yeni girdi geldiyse o kalır', () => {
    const q = new TellQueue();
    q.retry('A', 100);
    expect(q.get('A')).toEqual({ due: 100 + LAZY_MS, urgent: false });
    q.add('B', { urgent: true }, bulut(0));
    q.retry('B', 50);
    expect(q.get('B')?.due).toBe(SETTLE_MS);
  });

  it('gidemeyen ulaştı bilgisi yeniden denenirken ulaştı ve bulutu kalır (iki cihazlı kasada iz boştur, yalnız ulaştı götürür)', () => {
    const q = new TellQueue();
    q.retry('A', 100, { urgent: false, due: 0, confirm: true, via: 'drive' });
    expect(q.get('A')).toEqual({ due: 100 + LAZY_MS, urgent: false, confirm: true, via: 'drive' });
  });
});

describe('TellQueue: eş ağdan çıktı (drop)', () => {
  it('bir sonraki konuşmayı bekleyen bilgi bulut kuralına geçer, hemen', () => {
    const q = new TellQueue();
    q.add('A', {}, yakin(0));
    expect(q.drop('A', 500, false)).toBe(true);
    expect(q.get('A')).toEqual({ due: 500, urgent: false });
  });

  it('tabloyu hemen bekleyen eş girdisi olmasa da acil girer; bekleyen bir şey yoksa değişmez', () => {
    const q = new TellQueue();
    expect(q.drop('A', 7, true)).toBe(true);
    expect(q.get('A')).toEqual({ due: 7, urgent: true });
    expect(q.drop('B', 7, false)).toBe(false);
    q.add('C', { urgent: true }, bulut(0));
    expect(q.drop('C', 7, false)).toBe(false);
    expect(q.get('C')?.due).toBe(SETTLE_MS);
  });
});

describe('TellQueue: söylendi (told)', () => {
  it('girdi düşer; ulaştı bilgisi mektubun tablosuyla düşmez, çerçeveyle (kısa özetli konuşma) düşer', () => {
    const q = new TellQueue();
    q.add('A', { urgent: true }, bulut(0));
    q.told('A', false, 1, () => undefined);
    expect(q.has('A')).toBe(false);
    q.add('B', { confirm: true }, bulut(0));
    expect(q.confirming()).toBe(true);
    q.told('B', false, 1, () => undefined);
    expect(q.has('B')).toBe(true);
    q.told('B', true, 2, () => undefined);
    expect(q.has('B')).toBe(false);
    expect(q.confirming()).toBe(false);
  });
});

describe('TellQueue: borç kuralı', () => {
  it('borcu olan cihazın parçası değişince acil; borçsuz başka cihazın değişikliği acil değil', () => {
    const q = new TellQueue();
    q.owe('P', ['Q'], 5, 0);
    const before = new Map([['Q', 'c:eski'], ['R', 'c:eski']]);
    expect(q.urgentFor('P', new Map([['Q', 'c:yeni'], ['R', 'c:eski']]), before, 1)).toBe(true);
    expect(q.urgentFor('P', new Map([['Q', 'c:eski'], ['R', 'c:yeni']]), before, 1)).toBe(false);
  });

  it('borç süreyle ya da eski halle değil, cihazın sırası aktarılanı kapsayınca söylenip kapanır', () => {
    const q = new TellQueue();
    q.owe('P', ['Q'], 5, 0);
    const before = new Map([['Q', 'c:1']]);
    // Eski hal söylendi: Q'nun sırası henüz 4, borç açık kalır
    q.told('P', true, 10, () => 4);
    expect(q.owes('P', 'Q', 11)).toBe(true);
    expect(q.urgentFor('P', new Map([['Q', 'c:2']]), before, 11)).toBe(true);
    // Q aktarılanı aldı (sıra 5): söylenince kapanır, sonraki değişiklik acil değil
    q.told('P', true, 12, (id) => (id === 'Q' ? 5 : undefined));
    expect(q.owes('P', 'Q', 13)).toBe(false);
    expect(q.urgentFor('P', new Map([['Q', 'c:3']]), new Map([['Q', 'c:2']]), 13)).toBe(false);
  });

  it('borç en geç OWED_MS sonra düşer', () => {
    const q = new TellQueue();
    q.owe('P', ['Q'], 5, 0);
    expect(q.owes('P', 'Q', OWED_MS)).toBe(true);
    expect(q.owes('P', 'Q', OWED_MS + 1)).toBe(false);
    q.owe('P', ['Q'], 5, 0);
    q.told('P', false, OWED_MS + 1, () => undefined);
    expect(q.owes('P', 'Q', 0)).toBe(false);
  });

  it('yeni aktarma borcu yeniler; boş liste borç açmaz', () => {
    const q = new TellQueue();
    q.owe('P', [], 5, 0);
    expect(q.owes('P', 'Q', 0)).toBe(false);
    q.owe('P', ['Q'], 5, 0);
    q.owe('P', ['Q'], 9, OWED_MS);
    expect(q.owes('P', 'Q', OWED_MS + 10)).toBe(true);
    q.told('P', true, OWED_MS + 10, () => 5);
    expect(q.owes('P', 'Q', OWED_MS + 10)).toBe(true);
  });

  it('bu cihazın kendi gözlemi (o:) değişince borçsuz da acil; yalnız duyduğu (i:) değişince acil değil', () => {
    const q = new TellQueue();
    expect(q.urgentFor('P', new Map([['Q', 'o:r1=h2']]), new Map([['Q', 'o:r1=h1']]), 0)).toBe(true);
    expect(q.urgentFor('P', new Map([['Q', 'i:r1=h2']]), new Map([['Q', 'i:r1=h1']]), 0)).toBe(false);
  });

  it('uygulama yeniden açıldı (önceki parçalar bilinmiyor): bütün cihazlar değişmiş sayılır', () => {
    const q = new TellQueue();
    q.owe('P', ['Q'], 5, 0);
    expect(q.urgentFor('P', new Map([['Q', 'c:1']]), undefined, 0)).toBe(true);
    expect(q.urgentFor('X', new Map([['Q', 'c:1']]), undefined, 0)).toBe(false);
  });

  it('listeden çıkan cihazın girdisi ve borçları (borçlu ya da alacaklı) düşer', () => {
    const q = new TellQueue();
    q.add('P', { urgent: true }, bulut(0));
    q.add('Z', { urgent: true }, bulut(0));
    q.owe('P', ['Q', 'Z'], 5, 0);
    q.owe('Z', ['Q'], 5, 0);
    q.keepOnly(new Set(['P', 'Q']));
    expect(q.has('Z')).toBe(false);
    expect(q.has('P')).toBe(true);
    expect(q.owes('P', 'Q', 0)).toBe(true);
    expect(q.owes('P', 'Z', 0)).toBe(false);
    expect(q.owes('Z', 'Q', 0)).toBe(false);
  });
});
