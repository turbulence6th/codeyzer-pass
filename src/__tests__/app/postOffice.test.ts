// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { SealedEnvelope } from '../../core';
import { PostOffice, RETRY_TAKEN_MS, RETRY_TAKEN_REMOVAL_MS } from '../../app/postOffice';
import { MemoryStorage } from './appTestHelpers';

const mektup = (epk: string): SealedEnvelope => ({ v: 1, epk, sid: 's', ct: 'c' });
const hlc = (ms: number) => `${String(ms).padStart(15, '0')}:000000:mac`;

/** Depoya yazma, silme ve okuma sayılır (anahtar başına). */
class SayanDepo extends MemoryStorage {
  readonly yazma = new Map<string, number>();
  readonly okuma = new Map<string, number>();

  override async getItem(key: string): Promise<string | null> {
    this.okuma.set(key, (this.okuma.get(key) ?? 0) + 1);
    return super.getItem(key);
  }

  override async setItem(key: string, value: string): Promise<void> {
    this.yazma.set(key, (this.yazma.get(key) ?? 0) + 1);
    return super.setItem(key, value);
  }

  override async removeItem(key: string): Promise<void> {
    this.yazma.set(key, (this.yazma.get(key) ?? 0) + 1);
    return super.removeItem(key);
  }
}

function postane() {
  const storage = new SayanDepo();
  let now = 1_700_000_000_000;
  return { storage, post: new PostOffice(storage, 'test.giden', 'test.gelen', () => now++) };
}

describe('Giden ve gelen kutuları (kasa kilitliyken eşitleme)', () => {
  it('eşin özetinde aynı ya da daha yeni sürümü olan mektup silinmeli, gelen kutusundakiler atlanmalı', async () => {
    const { post } = postane();
    await post.post('iphone', { envelope: mektup('a'), records: [['r1', hlc(1)]], ops: [] });
    await post.post('iphone', { envelope: mektup('b'), records: [['r2', hlc(2)]], ops: ['islem'] });
    await post.post('iphone', { envelope: mektup('c'), records: [['r3', hlc(3)]], ops: [] });

    const cevap = await post.collect('iphone', { records: [['r1', hlc(5)], ['r2', hlc(2)]], ops: [], have: ['c'] });
    // a eskidi (silindi); b'nin kaydı eşte var ama işlemi yok; c gelen kutusunda bekliyor: bırakılmış sayılır (telefonun arka
    // plan alıcısı kısa özetsiz sorar; inceleme bulgusu S12)
    expect(cevap).toEqual({ letters: [mektup('b')], more: false });
    expect((await post.undelivered('iphone')).map((letter) => letter.envelope.epk)).toEqual(['b']);
    expect((await post.lettersFor('iphone')).map((letter) => [letter.id, letter.where])).toEqual([['b', 'here'], ['c', 'inbox']]);
  });

  it('yoldaki kayıtlar: henüz bırakılmamış mektuptakiler giden kutusunda, bırakılanlar gelen kutusunda, buluta yüklenenler bulutta', async () => {
    const { post } = postane();
    await post.post('iphone', { envelope: mektup('a'), records: [['r1', hlc(1)]], ops: [] });
    await post.post('iphone', { envelope: mektup('b'), records: [['r2', hlc(2)]], ops: [] });
    await post.post('iphone', { envelope: mektup('c'), records: [['r3', hlc(3)], ['r1', hlc(4)]], ops: [] });
    await post.markDelivered('iphone', ['a']);
    await post.markUploaded('iphone', ['b'], 'icloud');

    expect((await post.inTransit()).iphone).toEqual({
      inbox: { r1: hlc(1) },
      cloud: { icloud: { r2: hlc(2) } },
      outbox: { r3: hlc(3), r1: hlc(4) },
      letters: 3,
      // Kart da pencere gibi gönderimleri sayar: başka cihazın aktarılan değişikliği ve cihaz listesi işlemleri dahil
      lettersHere: 1,
      lettersInCloud: 1,
    });
  });

  it('mektupların üstündekiler okunmalı: nerede bekliyor, hangi kayıtların hangi hali; zarf verilmez (POSTA_VE_BULUT.md 3.8)', async () => {
    const { post } = postane();
    await post.post('iphone', { envelope: mektup('a'), records: [['r1', hlc(1)]], ops: [] });
    await post.post('iphone', { envelope: mektup('b'), records: [['r2', hlc(2)]], ops: ['islem'] });
    await post.post('iphone', { envelope: mektup('c'), records: [['r3', hlc(3)], ['r1', hlc(4)]], ops: [] });
    await post.markDelivered('iphone', ['a']);
    await post.markUploaded('iphone', ['b'], 'icloud');
    const yerler = async () => (await post.lettersFor('iphone')).map((letter) => letter.where);

    expect(await post.lettersFor('iphone')).toEqual([
      { id: 'a', createdAt: expect.any(Number), where: 'inbox', records: [['r1', hlc(1)]], ops: [] },
      { id: 'b', createdAt: expect.any(Number), where: 'icloud', records: [['r2', hlc(2)]], ops: ['islem'] },
      { id: 'c', createdAt: expect.any(Number), where: 'here', records: [['r3', hlc(3)], ['r1', hlc(4)]], ops: [] },
    ]);
    // Drive'a bırakıldı, sonra kutudan kayboldu: alıcıda sayılır (yalnız ipucu)
    await post.markUploaded('iphone', ['c'], 'drive');
    expect(await yerler()).toEqual(['inbox', 'icloud', 'drive']);
    await post.markTaken('iphone', ['c']);
    expect(await yerler()).toEqual(['inbox', 'icloud', 'taken']);
    // Okuyan listeyi değiştirse de kutu değişmez
    (await post.lettersFor('iphone'))[0].records.push(['r9', hlc(9)]);
    expect((await post.lettersFor('iphone'))[0].records).toEqual([['r1', hlc(1)]]);
    expect(await post.lettersFor('ipad')).toEqual([]);
  });

  it('bırakılan mektup bir daha bırakılmamalı ama eş isterse yine verilmeli; tur bitince kutu boşalmalı', async () => {
    const { post } = postane();
    await post.post('mac', { envelope: mektup('a'), records: [['r1', hlc(1)]], ops: [] });
    await post.markDelivered('mac', ['a']);
    expect(await post.undelivered('mac')).toEqual([]);
    expect((await post.collect('mac', { records: [], ops: [], have: [] })).letters).toEqual([mektup('a')]);

    await post.clear('mac', Number.MAX_SAFE_INTEGER);
    expect((await post.collect('mac', { records: [], ops: [], have: [] })).letters).toEqual([]);
  });

  it('gelen kutusu aynı mektubu iki kez almamalı; doluyken yenisini almamalı, eskisini de düşürmemeli (inceleme bulgusu H7)', async () => {
    const { post } = postane();
    // Dönen: sırayla alınan (kutuda zaten olan da alınmış sayılır)
    expect(await post.receive([mektup('a'), mektup('a'), mektup('b')], 'mac')).toBe(3);
    expect(await post.receive([mektup('b')], 'mac')).toBe(1);
    expect(await post.inboxIds()).toEqual(['a', 'b']);
    // Sahte zarflarla doldurma gerçek mektupları atamaz: kutu dolunca gerisi alınmaz, bulutta ya da göndericide kalır
    expect(await post.receive(Array.from({ length: 600 }, (_, i) => mektup(`m${i}`)), 'mac')).toBe(498);
    const ids = await post.inboxIds();
    expect(ids).toHaveLength(500);
    expect(ids.slice(0, 2)).toEqual(['a', 'b']);
    expect(await post.receive([mektup('yeni')], 'mac')).toBe(0);
    await post.removeFromInbox(ids);
    expect(await post.inbox()).toEqual([]);
    expect(await post.receive([mektup('yeni')], 'mac')).toBe(1);
  });

  it('giden kutusu taşınca ya da eş güvenilmez olunca bulut kutusunda kalan mektuplar silinmek üzere işaretlenmeli', async () => {
    const { post } = postane();
    for (let i = 0; i < 3; i++) await post.post('tablet', { envelope: mektup(`d${i}`), records: [], ops: [] });
    await post.markUploaded('tablet', ['d0', 'd1', 'd2'], 'drive');
    // d1'i tablet kutusundan aldı: silinecek bir şey yok
    await post.markTaken('tablet', ['d1']);
    // d2 yerel ağdan da bırakıldı: buluttaki kopyası durabilir, o da silinir (inceleme bulgusu S13)
    await post.markDelivered('tablet', ['d2']);
    for (let i = 0; i < 200; i++) await post.post('tablet', { envelope: mektup(`y${i}`), records: [], ops: [] });

    expect(await post.expired('drive')).toEqual({ tablet: ['d0', 'd2'] });

    await post.post('iphone', { envelope: mektup('i0'), records: [], ops: [] });
    await post.post('iphone', { envelope: mektup('i1'), records: [], ops: [] });
    await post.markUploaded('iphone', ['i0'], 'icloud');
    await post.keepOnly(['tablet']);

    expect(await post.expired('icloud')).toEqual({ iphone: ['i0'] });
    await post.forgetExpired('tablet', ['d0', 'd2']);
    expect(await post.expired('drive')).toEqual({});
  });

  it('eşin artık bildiği ya da turla aldığı mektuplar bulut kutusundan da silinmek üzere işaretlenmeli (inceleme bulgusu S13)', async () => {
    const { post } = postane();
    // iCloud eşitlemesi kapalı iPhone kutusuna hiç bakmaz: bırakılan mektuplar orada sonsuza dek kalıyordu
    await post.post('iphone', { envelope: mektup('a'), records: [['r1', hlc(1)]], ops: [] });
    await post.post('iphone', { envelope: mektup('b'), records: [['r2', hlc(2)]], ops: [] });
    await post.post('iphone', { envelope: mektup('c'), records: [['r3', hlc(3)]], ops: [] });
    await post.post('iphone', { envelope: mektup('d'), records: [['r4', hlc(4)]], ops: [] });
    await post.markUploaded('iphone', ['a', 'b', 'c', 'd'], 'icloud');
    await post.markTaken('iphone', ['b']);

    // Durum mektubu: a ve b eşte var (b kutudan zaten alınmış)
    await post.prune('iphone', { records: [['r1', hlc(1)], ['r2', hlc(2)]], ops: [] });
    expect(await post.expired('icloud')).toEqual({ iphone: ['a'] });

    // Telefonun arka plan alıcısı: c eşte var
    await post.collect('iphone', { records: [['r3', hlc(3)]], ops: [], have: [] });
    expect(await post.expired('icloud')).toEqual({ iphone: ['a', 'c'] });

    // Etkileşimli tur: önce yazılanların hepsi ulaştı
    await post.clear('iphone', Number.MAX_SAFE_INTEGER);
    expect(await post.expired('icloud')).toEqual({ iphone: ['a', 'c', 'd'] });
    expect(await post.lettersFor('iphone')).toEqual([]);
  });

  it('Google Drive bağlantısı kesilince Drive\'dan silinecekler unutulmalı, iCloud\'unkiler kalmalı (inceleme bulgusu S13)', async () => {
    const { post } = postane();
    await post.post('tablet', { envelope: mektup('d'), records: [], ops: [] });
    await post.post('iphone', { envelope: mektup('i'), records: [], ops: [] });
    await post.markUploaded('tablet', ['d'], 'drive');
    await post.markUploaded('iphone', ['i'], 'icloud');
    await post.keepOnly([]);

    await post.forgetCloud('drive');
    expect(await post.expired('drive')).toEqual({});
    expect(await post.expired('icloud')).toEqual({ iphone: ['i'] });
  });

  it('artık güvenilmeyen eşin mektupları atılmalı', async () => {
    const { post } = postane();
    await post.post('eski', { envelope: mektup('a'), records: [['r1', hlc(1)]], ops: [] });
    await post.post('mac', { envelope: mektup('b'), records: [['r2', hlc(1)]], ops: [] });
    await post.keepOnly(['mac']);
    expect(await post.undelivered('eski')).toEqual([]);
    expect(await post.undelivered('mac')).toHaveLength(1);
  });

  it('değişmeyen kutu yeniden yazılmamalı (boşta eşitleme diski yormasın)', async () => {
    const { storage, post } = postane();
    // Hiç mektup yokken: budamak, temizlemek, eş listesini daraltmak ve boş gelen kutusundan silmek bir şey yazmaz
    await post.prune('iphone', { records: [], ops: [] });
    await post.clear('iphone', Number.MAX_SAFE_INTEGER);
    await post.keepOnly(['iphone']);
    await post.markDelivered('iphone', ['yok']);
    await post.removeFromInbox(['yok']);
    expect(await post.collect('iphone', { records: [], ops: [], have: [] })).toEqual({ letters: [], more: false });
    expect(storage.yazma.size).toBe(0);

    await post.post('iphone', { envelope: mektup('a'), records: [['r1', hlc(1)]], ops: [] });
    await post.markDelivered('iphone', ['a']);
    expect(storage.yazma.get('test.giden')).toBe(2);
    // Aynı işaret ikinci kez, eskimeyen mektup için budama: kutu aynı kalır
    await post.markDelivered('iphone', ['a']);
    await post.prune('iphone', { records: [['r1', hlc(0)]], ops: [] });
    expect(storage.yazma.get('test.giden')).toBe(2);
    await post.prune('iphone', { records: [['r1', hlc(1)]], ops: [] });
    expect(storage.yazma.get('test.giden')).toBe(3);
  });

  it('bir değişikliğin bütün eşlere giden mektupları tek yazmayla kutuya girmeli', async () => {
    const { storage, post } = postane();
    await post.postMany([
      { peerId: 'iphone', letter: { envelope: mektup('a'), records: [['r1', hlc(1)]], ops: [] } },
      { peerId: 'ipad', letter: { envelope: mektup('b'), records: [['r1', hlc(1)]], ops: [] } },
    ]);
    expect(storage.yazma.get('test.giden')).toBe(1);
    expect((await post.undelivered('iphone')).map((letter) => letter.envelope.epk)).toEqual(['a']);
    expect((await post.undelivered('ipad')).map((letter) => letter.envelope.epk)).toEqual(['b']);
    await post.postMany([]);
    expect(storage.yazma.get('test.giden')).toBe(1);
  });

  it('mektupları kurulan son kendi değişikliğinin damgası mektuplarla aynı yazmada ilerlemeli, geri gitmemeli, korunmalı (inceleme bulgusu S18)', async () => {
    const { storage, post } = postane();
    expect(await post.sealedThrough()).toBeUndefined();
    // Eşi olmayan kasada da (mektup yok) ilerler
    await post.postMany([], hlc(1));
    expect(await post.sealedThrough()).toBe(hlc(1));
    await post.postMany([{ peerId: 'iphone', letter: { envelope: mektup('a'), records: [['r1', hlc(2)]], ops: [] } }], hlc(2));
    expect(storage.yazma.get('test.giden')).toBe(2);
    expect(await post.sealedThrough()).toBe(hlc(2));
    // Geri gitmez; kutunun öteki değişiklikleri onu silmez
    await post.postMany([], hlc(1));
    await post.prune('iphone', { records: [['r1', hlc(2)]], ops: [] });
    await post.keepOnly([]);
    expect(await post.undelivered('iphone')).toEqual([]);
    expect(await post.sealedThrough()).toBe(hlc(2));
    // Bozuk damga yok sayılır
    await storage.setItem('test.giden', JSON.stringify({ v: 1, peers: {}, sealedThrough: 'bozuk' }));
    expect(await post.sealedThrough()).toBeUndefined();
    await post.postMany([], hlc(3));
    expect(await post.sealedThrough()).toBe(hlc(3));
  });

  it('bırakılmamış mektubu olan eşler bilinmeli; kısa yoklamada verilen mektup bırakıldı sayılmalı', async () => {
    const { post } = postane();
    await post.post('iphone', { envelope: mektup('a'), records: [['r1', hlc(1)]], ops: [] });
    await post.post('iphone', { envelope: mektup('b'), records: [['r2', hlc(2)]], ops: [] });
    await post.post('ipad', { envelope: mektup('c'), records: [['r1', hlc(1)]], ops: [] });
    await post.markDelivered('ipad', ['c']);
    expect(await post.waitingPeers()).toEqual(['iphone']);

    // Eş "a"yı gelen kutusunda tutuyor: sadece "b" verilir. "a" onaylı; "b" ancak eşin sonraki isteği onu gösterince
    // bırakılmış sayılır (inceleme bulgusu H8: kaydedilip yeniden gönderilen istek "bırakıldı" saydıramaz)
    expect(await post.collectUndelivered('iphone', ['a'])).toEqual({ letters: [mektup('b')], more: false });
    expect((await post.undelivered('iphone')).map((letter) => letter.envelope.epk)).toEqual(['b']);
    expect(await post.waitingPeers()).toEqual(['iphone']);
    // Aynı istek yeniden: "b" yine verilir, hâlâ onaysız
    expect(await post.collectUndelivered('iphone', ['a'])).toEqual({ letters: [mektup('b')], more: false });
    expect(await post.waitingPeers()).toEqual(['iphone']);
    // Eşin sonraki isteği "b"yi gelen kutusunda gösteriyor: bırakıldı
    expect(await post.collectUndelivered('iphone', ['a', 'b'])).toEqual({ letters: [], more: false });
    expect(await post.undelivered('iphone')).toEqual([]);
    expect(await post.waitingPeers()).toEqual([]);
  });

  it('bulut kutusundan kaybolan mektup yalnız ipucu: alıcı onaylamazsa yeniden bırakılmalı, çıkarma taşıyan daha erken (inceleme bulgusu H7)', async () => {
    let now = 1_000_000;
    const post = new PostOffice(new MemoryStorage(), 'test.giden', 'test.gelen', () => now);
    await post.post('ipad', { envelope: mektup('k'), records: [['r1', hlc(1)]], ops: [] });
    await post.post('ipad', { envelope: mektup('c'), records: [], ops: ['op-c'], removals: ['op-c'] });
    await post.markUploaded('ipad', ['k', 'c'], 'icloud');
    await post.markTaken('ipad', ['k', 'c']);
    // Alıcıda sayılır (arayüz: gelen kutusunda), bulut turunda yeniden yüklenmez
    expect(await post.notUploaded('ipad')).toEqual([]);
    expect((await post.inTransit()).ipad).toMatchObject({ inbox: { r1: hlc(1) }, removals: 1 });

    now += RETRY_TAKEN_REMOVAL_MS;
    expect(await post.retryTaken()).toBe(1);
    expect((await post.notUploaded('ipad')).map((letter) => letter.envelope.epk)).toEqual(['c']);
    now += RETRY_TAKEN_MS;
    expect(await post.retryTaken()).toBe(1);
    expect((await post.notUploaded('ipad')).map((letter) => letter.envelope.epk)).toEqual(['k', 'c']);

    // Alıcı bildiğini söyledi (durum mektubu): mektuplar ve çıkarma uyarısı gider
    await post.prune('ipad', { records: [['r1', hlc(1)]], ops: ['op-c'] });
    expect((await post.inTransit()).ipad).toBeUndefined();
  });

  it('eşin henüz bildiğini söylemediği cihaz çıkarmaları sorulabilmeli (sonraki mektuplar taşır; inceleme bulgusu S10)', async () => {
    const { post } = postane();
    await post.post('ipad', { envelope: mektup('c1'), records: [], ops: ['op-c1'], removals: ['op-c1'] });
    await post.post('ipad', { envelope: mektup('k'), records: [['r1', hlc(1)]], ops: ['op-c1', 'op-c2'], removals: ['op-c1', 'op-c2'] });
    await post.post('iphone', { envelope: mektup('k2'), records: [['r1', hlc(1)]], ops: [] });

    expect((await post.pendingRemovals('ipad')).sort()).toEqual(['op-c1', 'op-c2']);
    expect(await post.pendingRemovals('iphone')).toEqual([]);
    // Eş çıkarmaları ve kaydı bildiğini söyledi: mektuplar gider, sonraki mektup taşımaz
    await post.prune('ipad', { records: [['r1', hlc(1)]], ops: ['op-c1', 'op-c2'] });
    expect(await post.pendingRemovals('ipad')).toEqual([]);
  });

  it('giden kutusu taşınca cihaz çıkarma taşıyan mektup düşmemeli (inceleme bulgusu H7)', async () => {
    const { post } = postane();
    await post.post('tablet', { envelope: mektup('cikar'), records: [], ops: ['op'], removals: ['op'] });
    for (let i = 0; i < 205; i++) await post.post('tablet', { envelope: mektup(`y${i}`), records: [], ops: [] });
    const kalan = (await post.undelivered('tablet')).map((letter) => letter.envelope.epk);
    expect(kalan).toHaveLength(200);
    expect(kalan[0]).toBe('cikar');
  });

  it('giden kutusunu başka biri de yazmış olabilir (ör. yeniden yüklenen sayfanın yolda kalan yazması): yenisi görülmeli, sonraki yazma onu ezmemeli', async () => {
    const { storage, post } = postane();
    expect(await post.undelivered('iphone')).toEqual([]);
    // Aynı depoya başka bir postane (yeniden başlatılmadan önceki uygulama) mektup yazdı
    const onceki = new PostOffice(storage, 'test.giden', 'test.gelen');
    await onceki.post('iphone', { envelope: mektup('a'), records: [['r1', hlc(1)]], ops: [] });
    expect((await post.undelivered('iphone')).map((letter) => letter.envelope.epk)).toEqual(['a']);
    await post.post('iphone', { envelope: mektup('b'), records: [['r2', hlc(2)]], ops: [] });
    expect((await onceki.undelivered('iphone')).map((letter) => letter.envelope.epk)).toEqual(['a', 'b']);
  });

  it('iPhone\'daki Swift kodunun yazdığı gelen kutusu okunmalı', async () => {
    // ios/App/Shared/PostaFetcher.swift › Inbox.append biçimi (JSONSerialization: anahtar sırası farklı, "/" kaçışlı)
    const { storage, post } = postane();
    storage.items.set('test.gelen', SWIFT_GELEN);
    expect(await post.inboxIds()).toEqual(['e/1']);
    expect((await post.inbox())[0]).toMatchObject({ from: IPHONE, receivedAt: 1_700_000_000_000 });
    // Kutuda olan da alınmış sayılır: ikisi de alındı
    expect(await post.receive([mektup('e/1'), mektup('yeni')], 'mac')).toBe(2);
    expect(await post.inboxIds()).toEqual(['e/1', 'yeni']);
  });

  it('yerel kodun (iPhone uzantısı, Android arka plan işi) JS okuduktan sonra eklediği mektup JS\'in yazmasıyla kaybolmamalı', async () => {
    const storage = new YerelDepo();
    const post = new PostOffice(storage, 'test.giden', 'test.gelen');
    await post.receive([mektup('a')], 'mac');

    // Kasa açıldı, a birleşti; JS a'yı kutudan çıkarırken uzantı Drive'dan b'yi ekler
    storage.araya = () => yerelEkle(storage, 'b');
    await post.removeFromInbox(['a']);
    expect(await post.inboxIds()).toEqual(['b']);

    // Kasa kilitli, aynı ağdan c geldi; JS c'yi eklerken uzantı iCloud'dan d'yi ekler
    storage.araya = () => yerelEkle(storage, 'd');
    expect(await post.receive([mektup('c')], 'mac')).toBe(1);
    expect((await post.inboxIds()).sort()).toEqual(['b', 'c', 'd']);

    // Kutu boşken de: JS ilk mektubu yazarken uzantı ilk mektubu yazmış olabilir
    await post.removeFromInbox(['b', 'c', 'd']);
    expect(storage.items.has('test.gelen')).toBe(false);
    storage.araya = () => yerelEkle(storage, 'f');
    expect(await post.receive([mektup('e')], 'mac')).toBe(1);
    expect((await post.inboxIds()).sort()).toEqual(['e', 'f']);
  });

  it('gelen kutusu durmadan değişirse sınırlı sayıda denenmeli; yazılamayan mektup eklendi sayılmamalı', async () => {
    const storage = new YerelDepo();
    const post = new PostOffice(storage, 'test.giden', 'test.gelen');
    let sayac = 0;
    storage.herOkumada = () => yerelEkle(storage, `yerel${sayac++}`);
    await expect(post.receive([mektup('a')], 'mac')).rejects.toThrow();
    expect(sayac).toBeLessThanOrEqual(10);
    storage.herOkumada = undefined;
    expect(await post.inboxIds()).not.toContain('a');
    // Sonraki deneme yazar
    expect(await post.receive([mektup('a')], 'mac')).toBe(1);
  });
});

/**
 * iPhone ve Android'in dosya deposu: gelen kutusuna yerel kod da yazar (otomatik doldurma uzantısı, iCloud bildirimi,
 * arka plan işi). Karşılaştırarak yazma (replaceItem) yerel tarafta kilit altındadır: okunduğundan beri değişmiş dosyaya
 * yazılmaz. araya: JS gelen kutusunu okuduktan hemen sonra yerel kodun yaptığı yazma (bir kez); herOkumada: her seferinde.
 */
class YerelDepo extends MemoryStorage {
  araya?: () => void;
  herOkumada?: () => void;

  override async getItem(key: string): Promise<string | null> {
    const value = await super.getItem(key);
    const araya = this.araya;
    this.araya = undefined;
    araya?.();
    this.herOkumada?.();
    return value;
  }

  async replaceItem(key: string, value: string | null, expected: string | null): Promise<boolean> {
    if ((this.items.get(key) ?? null) !== expected) return false;
    if (value === null) this.items.delete(key);
    else this.items.set(key, value);
    return true;
  }
}

/** iPhone'un Swift kodu ve Android'in Kotlin kodu gibi: kutuyu okuyup mektubu ekler. */
function yerelEkle(storage: MemoryStorage, epk: string): void {
  const raw = storage.items.get('test.gelen');
  const inbox = raw ? (JSON.parse(raw) as { v: number; letters: unknown[] }) : { v: 1, letters: [] };
  inbox.letters.push({ envelope: mektup(epk), from: IPHONE, receivedAt: 1_700_000_000_000 });
  storage.items.set('test.gelen', JSON.stringify(inbox));
}

const IPHONE = 'meEZD-pUFQqeobrfYIl3VA';
const SWIFT_GELEN = "{\"letters\":[{\"receivedAt\":1700000000000,\"envelope\":{\"v\":1,\"sid\":\"s\",\"epk\":\"e\\/1\",\"ct\":\"c\"},\"from\":\"meEZD-pUFQqeobrfYIl3VA\"}],\"v\":1}";
