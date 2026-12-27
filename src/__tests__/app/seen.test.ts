// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { deriveSeen, inboxFacts, inboxFactsOf, keptInboxFacts, mergeInboxFacts, mergeTransitive, ownPart, partsKey, reachSeqOf, receiveSeen, tellParts, transitiveOf } from '../../app/seen';
import { MAX_INBOX_RECORDS } from '../../core/sync/table';
import type { PeerSyncInfo } from '../../app/SyncCoordinator';

/**
 * Geçişli bilgi (POSTA_VE_BULUT.md 3.8 › Geçişli bilgi; 2. aşama, 25 Aralık 2026). X, P'ye mektup yazarken P'nin
 * özetlerinden (anchors: P'nin bildirdiği ve X'in halkasında bulunan kısa özetler, X'in o anki sayacıyla) yeniden eskiye
 * yürür: sırası (doğrudan ya da geçişli) o sayaca ulaşan her Q o özeti taşır. X kendini de yazar. Başkasının iddiası
 * aktarılmaz: hep kendi ölçtüklerinden kurulur.
 */

const X = 'xxxxxxxxxxxxxxxxxxxxxx';
const P = 'pppppppppppppppppppppp';
const Q1 = 'q1q1q1q1q1q1q1q1q1q1q1';
const Q2 = 'q2q2q2q2q2q2q2q2q2q2q2';
const Q3 = 'q3q3q3q3q3q3q3q3q3q3q3';
const Q4 = 'q4q4q4q4q4q4q4q4q4q4q4';
const CIKAN = 'cccccccccccccccccccccc';
const D1 = 'A'.repeat(43);
const D2 = 'B'.repeat(43);
const D3 = 'C'.repeat(43);

const bilgi = (alanlar: Partial<PeerSyncInfo>): PeerSyncInfo => ({ at: 1, ...alanlar });

describe('geçişli bilginin kurulması (deriveSeen)', () => {
  const meta: Record<string, PeerSyncInfo> = {
    [P]: bilgi({ seq: 10, anchors: [[D2, 10], [D1, 5]] }),
    [Q1]: bilgi({ seq: 12 }),
    [Q2]: bilgi({ seq: 7 }),
    [Q3]: bilgi({ seq: 2, seqVia: 6, viaDevice: Q1, viaAt: 1 }),
    [Q4]: bilgi({ seq: 3 }),
    [CIKAN]: bilgi({ seq: 20 }),
  };
  const uyeler = [P, Q1, Q2, Q3, Q4];

  it('her cihaz, taşıdığı en yeni özetin girdisinde bir kez; bu cihaz en yenisinde; eşin kendisi ve listede olmayan yok', () => {
    expect(deriveSeen(X, P, meta, uyeler)).toEqual([
      { d: D2, by: [X, Q1] },
      { d: D1, by: [Q2, Q3], origin: { [Q3]: Q1 } },
    ]);
  });

  it('bu cihazın son hali de bir girdi: eş o hale hiç eşit olduysa tanır (yalnız bulutla konuşan eşler: eşin yeni özeti gelmez)', () => {
    // Son hal sayaç 12'de D3: ona yalnız Q1 yetişti. Özetlerin girdileri ondan bağımsız kurulur: eş D3'ü tanımasa da bilgi kaybolmaz
    expect(deriveSeen(X, P, meta, uyeler, [D3, 12])).toEqual([
      { d: D3, by: [X, Q1] },
      { d: D2, by: [X, Q1] },
      { d: D1, by: [Q2, Q3], origin: { [Q3]: Q1 } },
    ]);
    // Son hal eşin en yeni özetiyse ikinci kez yazılmaz
    expect(deriveSeen(X, P, meta, uyeler, [D2, 10])).toEqual([
      { d: D2, by: [X, Q1] },
      { d: D1, by: [Q2, Q3], origin: { [Q3]: Q1 } },
    ]);
    // Eşin özeti yoksa yalnız son hal
    expect(deriveSeen(X, Q2, meta, uyeler, [D3, 12])).toEqual([{ d: D3, by: [X, Q1] }]);
  });

  it('yalnız geçişli sırasıyla yazılan cihazın kaynağı da yazılmalı: ilk söyleyen (aracının kendi sözüyse aracı); doğrudan sırası yetenin yazılmaz', () => {
    // Q3'ü Q1 söyledi ama Q1 de Q4'ten duymuştu: kaynak Q4. Q3'ün doğrudan sırası D2'ye (10) yetmez, D1'e (5) yetiyor
    const kaynakli = { ...meta, [Q3]: bilgi({ seq: 5, seqVia: 12, viaDevice: Q1, viaOrigin: Q4, viaAt: 1 }) };
    expect(deriveSeen(X, P, kaynakli, uyeler)).toEqual([
      { d: D2, by: [X, Q1, Q3], origin: { [Q3]: Q4 } },
      { d: D1, by: [Q2] },
    ]);
  });

  it('bilgisi eşin kendisinden gelen (aracısı ya da kaynağı eş) cihaz ona yalnız geçişli sırasıyla yazılmamalı: mektupta da yankı yok', () => {
    // Q3'ün geçişli sırası P'den (aracı) ya da P'nin sözünden (kaynak; aracı Q1) geldi: P'ye geri yazılmaz. Doğrudan sırası
    // yettiği özette yazılır (kendi ölçtüğü)
    for (const yanki of [bilgi({ seq: 5, seqVia: 12, viaDevice: P, viaAt: 1 }), bilgi({ seq: 5, seqVia: 12, viaDevice: Q1, viaOrigin: P, viaAt: 1 })]) {
      expect(deriveSeen(X, P, { ...meta, [Q3]: yanki }, uyeler)).toEqual([
        { d: D2, by: [X, Q1] },
        { d: D1, by: [Q2, Q3] },
      ]);
    }
    // Başka eşe yazılır (bilgi ondan gelmedi)
    const baskasi = { ...meta, [Q2]: bilgi({ seq: 10, anchors: [[D2, 10]] }), [Q3]: bilgi({ seq: 5, seqVia: 12, viaDevice: Q1, viaOrigin: P, viaAt: 1 }) };
    expect(deriveSeen(X, Q2, baskasi, uyeler)).toEqual([{ d: D2, by: [X, P, Q1, Q3], origin: { [Q3]: P } }]);
  });

  it('listede olmayan kaynak yazılmamalı: yerine aracı (yabancı kimlik taşınmaz); aracı da listede yoksa kaynak yok', () => {
    const kaynakli = { ...meta, [Q3]: bilgi({ seq: 5, seqVia: 12, viaDevice: Q1, viaOrigin: CIKAN, viaAt: 1 }) };
    expect(deriveSeen(X, P, kaynakli, uyeler)).toEqual([
      { d: D2, by: [X, Q1, Q3], origin: { [Q3]: Q1 } },
      { d: D1, by: [Q2] },
    ]);
    const aracisiz = { ...meta, [Q3]: bilgi({ seq: 5, seqVia: 12, viaDevice: CIKAN, viaAt: 1 }) };
    expect(deriveSeen(X, P, aracisiz, uyeler)).toEqual([
      { d: D2, by: [X, Q1, Q3] },
      { d: D1, by: [Q2] },
    ]);
  });

  it('eşin özeti yoksa geçişli bilgi yok', () => {
    expect(deriveSeen(X, Q1, meta, uyeler)).toEqual([]);
  });

  it('yeni cihaz eklemeyen eski özet yazılmaz; yalnız bu cihaz varsa tek girdi', () => {
    expect(deriveSeen(X, P, { [P]: bilgi({ anchors: [[D2, 10], [D1, 5]] }) }, [P])).toEqual([{ d: D2, by: [X] }]);
  });

  it('bozuk sıra ve özet bir şey saydırmaz', () => {
    const bozuk: Record<string, PeerSyncInfo> = {
      [P]: bilgi({ anchors: [[D2, 10], ['kısa', 1] as [string, number]] }),
      [Q1]: bilgi({ seq: Number.MAX_VALUE }),
      [Q2]: bilgi({ seqVia: -3 }),
    };
    expect(deriveSeen(X, P, bozuk, [P, Q1, Q2])).toEqual([{ d: D2, by: [X] }]);
  });

  it('söyleme izi yalnız üçüncü cihazların taşıdığı özetten değişir (kendisi ve yeni özet değiştirmez)', () => {
    const iz = (m: Record<string, PeerSyncInfo>) => partsKey(tellParts(deriveSeen(X, P, m, uyeler), X));
    const ilk = iz(meta);
    expect(ilk).not.toBe('');
    // Eşin yeni özeti geldi, henüz kimse taşımıyor: iz aynı
    expect(iz({ ...meta, [P]: bilgi({ anchors: [[D3, 14], [D2, 10], [D1, 5]] }) })).toBe(ilk);
    // Q4 eski özete yetişti: değişir
    expect(iz({ ...meta, [Q4]: bilgi({ seq: 5 }) })).not.toBe(ilk);
    // Eşin kendisinden öğrenilen cihaz ize girmez: o zaten biliyor (yankı olmasın)
    expect(partsKey(tellParts([{ d: D2, by: [X, Q1, Q3] }], X, new Set([Q3])))).toBe(partsKey(tellParts([{ d: D2, by: [X, Q1] }], X)));
  });
});

describe('söylenecek bilginin parçaları (tellParts, partsKey, ownPart; söyleme kuyruğu, 27 Aralık 2026)', () => {
  const H1 = '000001700000000:000000:abc';
  const H2 = '000001700000001:000000:abc';

  it('cihaz başına: taşıdığı özetler, bu cihazın gözlemi ve duyduğu; bu cihaz ve yankı yazılmaz, boş parça yok', () => {
    const parts = tellParts(
      [
        { d: D2, by: [X, Q1, Q2] },
        { d: D1, by: [Q1, P] },
      ],
      X,
      new Set([Q2]),
      { [Q3]: [['k1', H1]] },
      { [Q3]: [['k2', H2]], [Q4]: [] }
    );
    expect(Object.fromEntries(parts)).toEqual({ [Q1]: `c:${D1},${D2}`, [P]: `c:${D1}`, [Q3]: `o:k1@${H1}|i:k2@${H2}` });
    expect(ownPart(parts.get(Q3))).toBe(`o:k1@${H1}`);
    expect(ownPart(parts.get(Q1))).toBe('');
    expect(ownPart(undefined)).toBe('');
  });

  it('iz sıradan bağımsız; söylenecek bir şey yoksa boş', () => {
    const a = tellParts([{ d: D1, by: [Q1, Q2] }, { d: D2, by: [Q1] }], X);
    const b = tellParts([{ d: D2, by: [Q1] }, { d: D1, by: [Q2, Q1] }], X);
    expect(partsKey(a)).toBe(partsKey(b));
    expect(partsKey(tellParts(undefined, X))).toBe('');
    expect(partsKey(tellParts([{ d: D1, by: [X] }], X))).toBe('');
  });
});

describe('geçişli bilginin alınması (receiveSeen)', () => {
  const halka = new Map([
    [D1, 30],
    [D2, 40],
  ]);
  const digestAt = (d: string) => halka.get(d);

  it('gönderenin kendisi doğrudan; diğerleri geçişli; bu cihaz ve bilinmeyen özet atlanır; cihaz başına en büyük sıra', () => {
    const sonuc = receiveSeen(X, P, [
      { d: D2, by: [P, Q1, X] },
      { d: D3, by: [Q2] },
      { d: D1, by: [Q1, Q3] },
    ], digestAt);
    expect(sonuc.direct).toBe(40);
    expect(Object.fromEntries(sonuc.transitive)).toEqual({ [Q1]: 40, [Q3]: 30 });
  });

  it('geçişli her cihazın kaynağı: girdide yazılıysa o, yoksa gönderen (kendi sözü); en büyük sıranın girdisinden', () => {
    const sonuc = receiveSeen(X, P, [
      { d: D2, by: [P, Q1], origin: { [Q1]: Q4 } },
      { d: D1, by: [Q1, Q3] },
    ], digestAt);
    expect(Object.fromEntries(sonuc.origins)).toEqual({ [Q1]: Q4, [Q3]: P });
  });

  it('gönderen kendini yazmadıysa doğrudan bilgi yok', () => {
    expect(receiveSeen(X, P, [{ d: D1, by: [Q1] }], digestAt).direct).toBeUndefined();
  });
});

describe('geçişli sıranın birleşmesi', () => {
  it('yalnız ilerler; aracı ve zaman yalnız ilerleyince değişir', () => {
    expect(mergeTransitive(undefined, 10, Q1, 100)).toEqual({ seqVia: 10, viaDevice: Q1, viaAt: 100 });
    expect(mergeTransitive(bilgi({ seqVia: 12, viaDevice: Q2, viaAt: 50 }), 10, Q1, 100)).toBeUndefined();
    expect(mergeTransitive(bilgi({ seqVia: 12, viaDevice: Q2, viaAt: 50 }), 12, Q1, 100)).toBeUndefined();
    expect(mergeTransitive(bilgi({ seqVia: 12, viaDevice: Q2, viaAt: 50 }), 13, Q1, 100)).toEqual({ seqVia: 13, viaDevice: Q1, viaAt: 100 });
  });

  it('kaynak aracıdan başkaysa saklanır; aracının kendi sözüyse eski kaynak silinir', () => {
    expect(mergeTransitive(undefined, 10, Q1, 100, Q4)).toEqual({ seqVia: 10, viaDevice: Q1, viaAt: 100, viaOrigin: Q4 });
    const ilerledi = mergeTransitive(bilgi({ seqVia: 10, viaDevice: Q1, viaAt: 100, viaOrigin: Q4 }), 11, Q2, 200, Q2);
    expect(ilerledi).toEqual({ seqVia: 11, viaDevice: Q2, viaAt: 200, viaOrigin: undefined });
    expect(transitiveOf(bilgi({ seqVia: 9, viaDevice: Q1, viaOrigin: Q4, viaAt: 7 }))).toEqual({ seq: 9, device: Q1, at: 7, origin: Q4 });
  });

  it('eşte olan sıra doğrudanla geçişlinin büyüğü; geçişli yalnız doğrudandan ilerideyse gösterilir', () => {
    expect(reachSeqOf(bilgi({ seq: 5, seqVia: 9 }))).toBe(9);
    expect(reachSeqOf(bilgi({ seq: 9, seqVia: 5 }))).toBe(9);
    expect(reachSeqOf(bilgi({}))).toBeUndefined();
    expect(transitiveOf(bilgi({ seq: 5, seqVia: 9, viaDevice: Q1, viaAt: 7 }))).toEqual({ seq: 9, device: Q1, at: 7 });
    expect(transitiveOf(bilgi({ seq: 9, seqVia: 9, viaDevice: Q1, viaAt: 7 }))).toBeUndefined();
    expect(transitiveOf(bilgi({ seqVia: 9, viaDevice: Q1, viaAt: 7 }))).toEqual({ seq: 9, device: Q1, at: 7 });
    // Aracısı ya da zamanı bozuksa gösterilmez
    expect(transitiveOf(bilgi({ seqVia: 9, viaAt: 7 }))).toBeUndefined();
  });
});

/**
 * Gelen kutusu olguları (POSTA_VE_BULUT.md 3.8 › Gelen kutusu, geçişli; 27 Aralık 2026): "bu kayıt bu sürümüyle Q'nun gelen
 * kutusunda". X, P'ye kendi bıraktıklarını ve başkalarından duyduklarını birlikte yazar; olgular yalnız büyür (kayıt başına en
 * yeni hlc): sıra, tekrar ve yankı sonucu değiştirmez, damga gerekmez.
 */
describe('gelen kutusu olguları (inboxFacts, mergeInboxFacts, inboxFactsOf)', () => {
  const H = (n: number) => `${String(n).padStart(15, '0')}:000000:${X}`;

  it('P\'ye yazılan: kendi bıraktıkları ve duydukları birlikte, kayıt başına en yeni; P\'nin kendisi, bu cihaz ve listede olmayan yok; yoksa boş', () => {
    const kutular = { [P]: { k1: H(1) }, [Q1]: { k3: H(3), k2: H(2) }, [CIKAN]: { k4: H(4) }, [X]: { k5: H(5) }, [Q2]: {} };
    const duyulan = { [Q1]: [['k2', H(7)], ['k6', H(6)]] as Array<[string, string]>, [Q3]: [['k8', H(8)]] as Array<[string, string]>, [P]: [['k9', H(9)]] as Array<[string, string]> };
    expect(inboxFacts(X, P, kutular, duyulan, [P, Q1, Q2, Q3])).toEqual({
      [Q1]: [['k2', H(7)], ['k3', H(3)], ['k6', H(6)]],
      [Q3]: [['k8', H(8)]],
    });
    expect(inboxFacts(X, P, kutular, {}, [P, Q1, Q2])).toEqual({ [Q1]: [['k2', H(2)], ['k3', H(3)]] });
    expect(inboxFacts(X, P, {}, {}, [P, Q1])).toEqual({});
    expect(inboxFacts(X, Q1, kutular, {}, [P, Q1])).toEqual({ [P]: [['k1', H(1)]] });
  });

  it('boyut sınırlı: en çok MAX_INBOX_RECORDS çift (fazlası yazılmaz: güvenli yön, o kayıtlar bugünkü gibi)', () => {
    const cok = Object.fromEntries(Array.from({ length: MAX_INBOX_RECORDS + 10 }, (_, index) => [`k${String(index).padStart(4, '0')}`, H(index)]));
    const rapor = inboxFacts(X, P, { [Q1]: cok, [Q2]: { a: H(1) } }, {}, [P, Q1, Q2]);
    expect(Object.values(rapor).flat()).toHaveLength(MAX_INBOX_RECORDS);
  });

  it('birleşim yalnız büyür: değişmeli, birleşmeli, eşgüçlü (rastgele sıra ve tekrar aynı sonucu verir); bozuk çift atlanır', () => {
    const olgular: Array<[string, string]> = [
      ['k1', H(1)],
      ['k2', H(5)],
      ['k1', H(3)],
      ['k3', H(4)],
      ['k2', H(2)],
      ['k1', H(3)],
    ];
    const beklenen = [['k1', H(3)], ['k2', H(5)], ['k3', H(4)]];
    let tohum = 7;
    const rastgele = () => (tohum = (tohum * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let deneme = 0; deneme < 50; deneme++) {
      // Olgular rastgele sırayla, rastgele gruplar halinde ve tekrarlarla gelir (zincirde yankı)
      const karisik = [...olgular, ...olgular.slice(0, 3)].sort(() => rastgele() - 0.5);
      let birikim: Array<[string, string]> | undefined;
      for (let i = 0; i < karisik.length; ) {
        const boy = 1 + Math.floor(rastgele() * 3);
        birikim = mergeInboxFacts(birikim, karisik.slice(i, i + boy));
        i += boy;
      }
      expect(birikim).toEqual(beklenen);
    }
    expect(mergeInboxFacts(beklenen as Array<[string, string]>, beklenen as Array<[string, string]>)).toEqual(beklenen);
    expect(mergeInboxFacts([['k1', 'bozuk'], 'x' as never], undefined)).toBeUndefined();
    expect(mergeInboxFacts(undefined, undefined)).toBeUndefined();
    expect(mergeInboxFacts('bozuk' as never, [['k1', H(1)]])).toEqual([['k1', H(1)]]);
  });

  it('eşin gelen kutusunda sayılan: saklanan olgular, kimlik → hlc; yoksa ya da bozuksa undefined', () => {
    expect(inboxFactsOf(bilgi({ inboxHas: [['k1', H(1)], ['k2', H(5)]] }))).toEqual({ k1: H(1), k2: H(5) });
    expect(inboxFactsOf(bilgi({}))).toBeUndefined();
    expect(inboxFactsOf(bilgi({ inboxHas: 'bozuk' as never }))).toBeUndefined();
  });
  it('olgu eş kaydın o sürümünü ya da yenisini taşıyınca düşer; kayıt burada yoksa ya da eskiyse kalır', () => {
    const olgular: Array<[string, string]> = [['yok', H(3)], ['eski', H(3)], ['ayni', H(3)], ['yeni', H(3)], ['tasimiyor', H(3)]];
    const yerel: Record<string, string> = { eski: H(2), ayni: H(3), yeni: H(4), tasimiyor: H(3) };
    // carries hepsine "taşıyor" diyebilir: kayıt yoksa ya da yerel sürüm eskiyse ölçülmez
    const kalan = keptInboxFacts(olgular, (id) => yerel[id], (id) => id !== 'tasimiyor');
    expect(kalan).toEqual([['yok', H(3)], ['eski', H(3)], ['tasimiyor', H(3)]]);
    expect(keptInboxFacts([], () => H(1), () => true)).toEqual([]);
  });
});
