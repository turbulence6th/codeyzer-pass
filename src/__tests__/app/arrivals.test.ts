// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  anchorAt,
  noteOps,
  arrivalFloor,
  emptyArrivalLog,
  hasArrivalEvidence,
  legacyArrival,
  legacyMark,
  LegacyTrace,
  MAX_ANCHORS,
  mergeEvidence,
  noteDigest,
  parseArrivalLog,
  RING_SIZE,
  seenAt,
  seqOf,
} from '../../app/arrivals';
import { lateVersions, reachOf } from '../../app/reach';

/** Geçerli biçimde kısa özet (43 karakter base64url). */
const ozet = (i: number) => `ozet${String(i).padStart(39, '0')}`;
const hlc = (wall: number, node: string) => `${String(wall).padStart(15, '0')}:000000:${node}`;

describe('geliş sırası: özet halkası ve eşin sırası (POSTA_VE_BULUT.md 3.8 › Ulaştığı bilinmiyor, 25 Aralık 2026)', () => {
  it('halka: hesaplanan özet o anki sayaçla girmeli, aynı özet daha küçük sayacını korumalı, en çok 64 özet kalmalı', () => {
    let log = noteDigest(emptyArrivalLog(), ozet(1), 3);
    log = noteDigest(log, ozet(2), 5);
    expect(seenAt(log, ozet(1))).toBe(3);
    expect(seenAt(log, ozet(2))).toBe(5);
    // Aynı özet sonra daha büyük sayaçla görüldü: eş o hali taşıyorsa 3'e kadarı kesin
    log = noteDigest(log, ozet(1), 9);
    expect(seenAt(log, ozet(1))).toBe(3);
    expect(log.ring[0]).toEqual([ozet(1), 3]);
    // Değişmeyen özet halkayı yeniden yazdırmaz
    expect(noteDigest(log, ozet(1), 12)).toBe(log);
    for (let i = 10; i < 10 + RING_SIZE; i++) log = noteDigest(log, ozet(i), i);
    expect(log.ring).toHaveLength(RING_SIZE);
    expect(seenAt(log, ozet(1))).toBeUndefined();
    expect(seenAt(log, ozet(99))).toBeUndefined();
  });

  it('eşin sırası yalnız ilerlemeli; özetleri en çok dört, yenisi önde; geçersiz değer yok sayılmalı', () => {
    let bilgi = mergeEvidence(undefined, { seq: 5, anchors: [[ozet(1), 5]] });
    bilgi = mergeEvidence(bilgi, { seq: 3, anchors: [[ozet(2), 3]] });
    expect(bilgi.seq).toBe(5);
    expect(bilgi.anchors).toEqual([
      [ozet(2), 3],
      [ozet(1), 5],
    ]);
    for (let i = 3; i < 10; i++) bilgi = mergeEvidence(bilgi, { anchors: [[ozet(i), i]] });
    expect(bilgi.anchors).toHaveLength(MAX_ANCHORS);
    expect(anchorAt(bilgi, ozet(9))).toBe(9);
    expect(anchorAt(bilgi, ozet(1))).toBeUndefined();
    // Bozuk değerler (önceki sürümden ya da bozulmuş depodan) hiçbir şeyi eşte saydırmaz
    for (const bozuk of [-1, 1.5, '9', Number.MAX_SAFE_INTEGER + 2, 1e300, Number.POSITIVE_INFINITY, null]) {
      expect(seqOf({ seq: bozuk as number })).toBeUndefined();
      expect(mergeEvidence({ seq: bozuk as number }, {}).seq).toBeUndefined();
      expect(anchorAt({ anchors: [[ozet(1), bozuk as number]] }, ozet(1))).toBeUndefined();
    }
    expect(mergeEvidence({ seq: 1e300 }, { seq: 4 }).seq).toBe(4);
  });

  it('bozuk ya da dev sıra hiçbir sürümü eşte göstermemeli', () => {
    const surum = { id: 'a', hlc: hlc(100, 'redmi'), n: 7 };
    const es = (seq: number | undefined) => ({
      info: { deviceId: 'samsung' },
      selfId: 'fedora',
      ...(seq !== undefined && { seq }),
      late: seq === undefined ? undefined : lateVersions([surum], seq),
      waiting: { inbox: {}, cloud: {}, outbox: {} },
    });
    // Depodaki bozuk değer okunurken düşer: eşin sırası yok, damga sınırı da yoksa ulaşmadı
    expect(reachOf(es(seqOf({ seq: 1e300 })), surum)).toBe('elsewhere');
    expect(reachOf(es(seqOf({ seq: Number.POSITIVE_INFINITY })), surum)).toBe('elsewhere');
    expect(reachOf(es(seqOf({ seq: 6 })), surum)).toBe('elsewhere');
    expect(reachOf(es(seqOf({ seq: 7 })), surum)).toBe('reached');
  });

  it('sayacın alt sınırı dışarıda kullanılmış her değeri kapsamalı', () => {
    const log = noteDigest({ ...emptyArrivalLog(), n: 4 }, ozet(1), 9);
    expect(arrivalFloor(log, [], 0)).toBe(9);
    expect(arrivalFloor(log, [{ seq: 12 }], 3)).toBe(12);
    expect(arrivalFloor(log, [{ anchors: [[ozet(2), 15]] }, undefined], 3)).toBe(15);
    expect(arrivalFloor(log, [{ seq: 1e300 }], 20)).toBe(20);
    // Geçişli sıra da (seen.ts): depo kaybolunca sayaç onun altından başlasaydı yeni sürüm geçişli "Eşitlendi" görünürdü
    // (phase 2 incelemesi, bulgu 3)
    expect(arrivalFloor(log, [{ seq: 3, seqVia: 17 }], 3)).toBe(17);
    expect(arrivalFloor(log, [{ seqVia: 1e300 }], 3)).toBe(9);
  });

  it('geçişli sıra da kanıttır: depo yokken sırasız kayıtlar sayacın bir fazlasında sayılmalı', () => {
    expect(hasArrivalEvidence([{ seqVia: 5 }])).toBe(true);
    expect(hasArrivalEvidence([{ seq: 5 }, undefined])).toBe(true);
    expect(hasArrivalEvidence([{ anchors: [[ozet(1), 2]] }])).toBe(true);
    expect(hasArrivalEvidence([{}, undefined, { seqVia: -1 }])).toBe(false);
  });

  it('depo: yoksa absent, bozuksa corrupt; bozuk halka girdisi atlanmalı', () => {
    expect(parseArrivalLog(null).status).toBe('absent');
    expect(parseArrivalLog('bozuk').status).toBe('corrupt');
    expect(parseArrivalLog(JSON.stringify({ v: 1, n: -1, ring: [] })).status).toBe('corrupt');
    expect(parseArrivalLog(JSON.stringify({ v: 1, n: 1e300, ring: [] })).status).toBe('corrupt');
    const okunan = parseArrivalLog(JSON.stringify({ v: 1, n: 4, ring: [[ozet(1), 2], ['kisa', 3], [ozet(2), 'x']], legacy: ozet(3) }));
    expect(okunan).toEqual({ status: 'ok', log: { v: 1, n: 4, ring: [[ozet(1), 2]], legacy: ozet(3) } });
  });

  it('sırasız kayıtların özeti yalnız sırasız kayıtlara bakmalı', async () => {
    const a = { id: 'a', hlc: hlc(1, 'x') };
    const b = { id: 'b', hlc: hlc(2, 'x'), n: 3 };
    expect(await legacyMark([a, b])).toBe(await legacyMark([a]));
    expect(await legacyMark([a, { ...b, n: undefined }])).not.toBe(await legacyMark([a]));
    // Önceki sürüm sıralı kaydı yeniden yazdı (sırası düştü): özet değişir
    expect(await legacyMark([a, { id: 'b', hlc: hlc(5, 'x') }])).not.toBe(await legacyMark([a, b]));
  });

  it('sırasız kayıtların sırası: ilk açılışta 0; özet tutuyorsa saklanan; önceki sürüm arada yazdıysa sayacın bir fazlası', () => {
    const log = { ...emptyArrivalLog(), n: 9, legacy: ozet(1), legacyN: 4 };
    expect(legacyArrival({ log: emptyArrivalLog(), status: 'absent' }, ozet(1), false, 0)).toBe(0);
    expect(legacyArrival({ log, status: 'ok' }, ozet(1), true, 9)).toBe(4);
    // Önceki sürüm kayıt yazdı (özet tutmuyor), depo bozuk ya da kayboldu ama eşlerin sırası var
    expect(legacyArrival({ log, status: 'ok' }, ozet(2), true, 9)).toBe(10);
    expect(legacyArrival({ log: emptyArrivalLog(), status: 'corrupt' }, ozet(1), false, 9)).toBe(10);
    expect(legacyArrival({ log: emptyArrivalLog(), status: 'absent' }, ozet(1), true, 12)).toBe(13);
    // Bozuk legacyN okunurken düşer
    expect(parseArrivalLog(JSON.stringify({ v: 1, n: 3, ring: [], legacy: ozet(1), legacyN: 1e300 })).log.legacyN).toBeUndefined();
  });
});

describe('sırasız kayıtların izi, artımlı (4960d21 incelemesi, bulgu 5: her değişiklikte bütün kayıtlar yeniden özetleniyordu)', () => {
  const hlc2 = (ms: number) => `${String(ms).padStart(15, '0')}:000000:x`;
  const kayitlar = [
    { id: 'a', hlc: hlc2(1) },
    { id: 'b', hlc: hlc2(2), n: 3 },
    { id: 'c', hlc: hlc2(3) },
  ];

  it('yalnız sırasız bir kayıt yeniden yazılınca değişir; değer legacyMark ile aynı', async () => {
    const iz = new LegacyTrace(kayitlar);
    // İlk değer hesaplanmış sayılır: değişmedikçe yeniden özetlenmez
    expect(await iz.changedMark()).toBeUndefined();
    iz.written(['b', 'yeni']);
    expect(await iz.changedMark()).toBeUndefined();
    iz.written(['a']);
    expect(await iz.changedMark()).toBe(await legacyMark([{ id: 'c', hlc: hlc2(3) }]));
    expect(await iz.changedMark()).toBeUndefined();
    iz.written(['c']);
    expect(await iz.changedMark()).toBe(await legacyMark([]));
    expect(iz.size).toBe(0);
  });
});

describe('cihaz listesi işlemlerinin geliş sırası (onarım, Z1)', () => {
  it('işlemler [kimlik, sıra, getiren] olarak saklanır; bozuk girdi atlanır, alan yoksa önceki gibi', () => {
    const raw = JSON.stringify({ v: 1, n: 9, ring: [], ops: [['op1', 4, 'b'], ['op2', 5], ['bozuk'], [3, 4], ['op3', -1]] });
    expect(parseArrivalLog(raw).log.ops).toEqual([['op1', 4, 'b'], ['op2', 5]]);
    expect(parseArrivalLog(JSON.stringify({ v: 1, n: 9, ring: [] })).log.ops).toBeUndefined();
  });

  it('noteOps: yeni işlemler sayaçla ve getirenle girer, listede olmayanlar düşer, var olanın sırası değişmez', () => {
    let log = noteOps(emptyArrivalLog(), ['op1', 'op2'], 4, 'b', new Set(['op1', 'op2']));
    expect(log.ops).toEqual([['op1', 4, 'b'], ['op2', 4, 'b']]);
    log = noteOps(log, ['op1', 'op3'], 7, undefined, new Set(['op1', 'op3']));
    expect(log.ops).toEqual([['op1', 4, 'b'], ['op3', 7]]);
  });
});
