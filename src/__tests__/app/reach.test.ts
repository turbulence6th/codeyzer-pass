// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { lateVersions, onlyHere, peerBehind, peerHas, reachOf, unacknowledged, waitsInCloud } from '../../app/reach';
import type { PeerReach } from '../../app/reach';

const hlc = (wall: number, node: string) => `${String(wall).padStart(15, '0')}:000000:${node}`;
const kayit = (id: string, wall: number, node = 'bu-cihaz') => ({ id, hlc: hlc(wall, node) });
const es = (waiting: Partial<PeerReach['waiting']> = {}, through?: string, sira?: { seq: number; late?: PeerReach['late'] }): PeerReach => ({
  info: { deviceId: 'mac' },
  selfId: 'bu-cihaz',
  through,
  ...(sira && { seq: sira.seq }),
  ...(sira?.late && { late: sira.late }),
  waiting: { inbox: {}, cloud: {}, outbox: {}, ...waiting },
});

describe('kaydın eşlere ulaşması', () => {
  it('kaydı yazan eşte sayılmalı (kayıt ondan geldi)', () => {
    expect(peerHas(es(), kayit('a', 100, 'mac'))).toBe(true);
    expect(peerHas(es(), kayit('a', 100))).toBe(false);
  });

  it('ulaştığı bilinen sınırın içindeki sürüm eşte sayılmalı', () => {
    expect(peerHas(es({}, hlc(100, 'bu-cihaz')), kayit('a', 100))).toBe(true);
    expect(peerHas(es({}, hlc(99, 'bu-cihaz')), kayit('a', 100))).toBe(false);
  });

  it('eşin gelen kutusundaki sürüm eşte, iCloud kutusundaki iCloud\'da bekliyor sayılmalı', () => {
    const surum = kayit('a', 100);
    expect(peerHas(es({ inbox: { a: surum.hlc } }), surum)).toBe(true);
    expect(waitsInCloud(es({ inbox: { a: surum.hlc } }), surum)).toBeUndefined();
    expect(peerHas(es({ cloud: { icloud: { a: surum.hlc } } }), surum)).toBe(false);
    expect(waitsInCloud(es({ cloud: { icloud: { a: surum.hlc } } }), surum)).toBe('icloud');
    expect(waitsInCloud(es({ cloud: { drive: { a: surum.hlc } } }), surum)).toBe('drive');
  });

  it('kayıt ekranında her cihazın durumu ayrı görünmeli: yazan, ulaştı, gelen kutusunda, bulutta, ulaşmadı', () => {
    const surum = kayit('a', 100);
    expect(reachOf(es(), kayit('a', 100, 'mac'))).toBe('wrote');
    expect(reachOf(es({ inbox: { a: surum.hlc } }, surum.hlc), surum)).toBe('reached');
    expect(reachOf(es({ inbox: { a: surum.hlc } }), surum)).toBe('inbox');
    expect(reachOf(es({ cloud: { drive: { a: surum.hlc } } }), surum)).toBe('drive');
    expect(reachOf(es(), surum)).toBe('missing');
  });

  it('yolda duran eski sürüm yeni değişikliği kapsamamalı', () => {
    const yeni = kayit('a', 200);
    expect(peerHas(es({ inbox: { a: hlc(100, 'bu-cihaz') } }), yeni)).toBe(false);
    expect(waitsInCloud(es({ cloud: { icloud: { a: hlc(100, 'bu-cihaz') } } }), yeni)).toBeUndefined();
  });

  it('cihaz listesinde eşin geride kaldığı sayılmalı: bulutta bekleyen ayrı, hiçbir yere gitmeyen ayrı', () => {
    const kayitlar = [kayit('a', 100), kayit('b', 200), kayit('c', 300, 'mac'), kayit('d', 400), kayit('e', 500)];
    const mac = es({ inbox: { d: hlc(400, 'bu-cihaz') }, cloud: { icloud: { e: hlc(500, 'bu-cihaz') } } }, hlc(150, 'bu-cihaz'));

    // a sınırın içinde, c'yi kendisi yazdı, d gelen kutusunda: üçü onda (gelen kutusundaki ayrıca sayılır). e iCloud'da, b hiçbir yerde
    expect(peerBehind(mac, kayitlar)).toEqual({ cloud: 1, missing: 1, elsewhere: 0, inbox: 1 });
    expect(peerBehind(es({}, hlc(500, 'bu-cihaz')), kayitlar)).toEqual({ cloud: 0, missing: 0, elsewhere: 0 });
    expect(peerBehind(es(), [])).toEqual({ cloud: 0, missing: 0, elsewhere: 0 });
  });

  it('başka cihazın değişikliği, bu cihazın eşe mektubu yoksa bu cihazda bekliyor sayılmamalı: onu yapan cihaz götürür', () => {
    const baskasinin = kayit('a', 100, 'ipad');
    // Bu cihaz aktarmadı (değişikliği yapan iPad eşe kendisi ulaşıyordu): bekleyen değil, ulaştığı da bilinmiyor
    expect(reachOf(es(), baskasinin)).toBe('elsewhere');
    expect(peerHas(es(), baskasinin)).toBe(false);
    expect(waitsInCloud(es(), baskasinin)).toBeUndefined();
    // Bekleyen değil ama ulaştığı da bilinmiyor: kart onu ayrıca sayar ("Sonra gelen 1 değişikliğin…")
    expect(peerBehind(es(), [baskasinin])).toEqual({ cloud: 0, missing: 0, elsewhere: 1 });
    // Bu cihaz aktarıyor (mektubu giden kutusunda): bu cihazda bekliyor
    expect(reachOf(es({ outbox: { a: baskasinin.hlc } }), baskasinin)).toBe('missing');
    expect(peerBehind(es({ outbox: { a: baskasinin.hlc } }), [baskasinin])).toEqual({ cloud: 0, missing: 1, elsewhere: 0 });
    // Giden kutusundaki eski sürüm yeni değişikliği kapsamaz
    expect(reachOf(es({ outbox: { a: hlc(50, 'ipad') } }), baskasinin)).toBe('elsewhere');
    // Ulaştığı öğrenilince ulaştı; aktarılan mektup bulutta ya da gelen kutusundaysa orada
    expect(reachOf(es({}, baskasinin.hlc), baskasinin)).toBe('reached');
    expect(reachOf(es({ cloud: { icloud: { a: baskasinin.hlc } } }), baskasinin)).toBe('icloud');
    // Kendi değişikliği mektubu olmasa da (ör. giden kutusu taştı) bu cihazda bekler
    expect(reachOf(es(), kayit('b', 100))).toBe('missing');
  });

  it('sınırın içindeki eski damgalı kayıt, mektubu bulutta ya da giden kutusundaysa ulaştı sayılmamalı (inceleme bulgusu S15)', () => {
    // Sınır ölçüldükten sonra bu cihaza gelen eski damgalı kayıt (iPad çevrimdışıyken yazmıştı): eşe aktaran mektup yolda
    const eski = kayit('a', 100, 'ipad');
    const sinir = hlc(200, 'bu-cihaz');
    expect(reachOf(es({ outbox: { a: eski.hlc } }, sinir), eski)).toBe('missing');
    expect(reachOf(es({ cloud: { icloud: { a: eski.hlc } } }, sinir), eski)).toBe('icloud');
    expect(peerBehind(es({ outbox: { a: eski.hlc } }, sinir), [eski])).toEqual({ cloud: 0, missing: 1, elsewhere: 0 });
    expect(onlyHere('bu-cihaz', [es({ outbox: { b: hlc(100, 'bu-cihaz') } }, sinir)], [kayit('b', 100)])).toBe(1);
    // Mektup eşe bırakıldıysa onda; mektubu yoksa sınır geçerli
    expect(reachOf(es({ inbox: { a: eski.hlc } }, sinir), eski)).toBe('reached');
    expect(reachOf(es({}, sinir), eski)).toBe('reached');
  });

  it('eşle eşitlendikten sonra gelen eski damgalı başka cihaz değişikliği ulaştı sayılmamalı (Redmi, Fedora, Samsung; 25 Aralık 2026)', () => {
    // Redmi değişikliği Samsung'un Drive kutusuna bıraktı; Fedora onu Samsung'la son eşitlemesinden sonra aldı. Damgası
    // Fedora'nın Samsung için ölçtüğü sınırın içinde, ama geliş sırası (6) Samsung'un sırasından (5) büyük
    const redminin = { ...kayit('a', 100, 'redmi'), n: 6 };
    const sinir = hlc(200, 'bu-cihaz');
    const samsung = es({}, sinir, { seq: 5, late: lateVersions([redminin], 5) });
    expect(reachOf(samsung, redminin)).toBe('elsewhere');
    expect(peerHas(samsung, redminin)).toBe(false);
    expect(peerBehind(samsung, [redminin])).toEqual({ cloud: 0, missing: 0, elsewhere: 1 });
    // Sıradan önce gelen ve sırasız saklanmış (önceki sürüm, sayılmaz: 0) sürüm onda: damgası ne olursa olsun
    expect(reachOf(es({}, sinir, { seq: 6 }), redminin)).toBe('reached');
    expect(reachOf(es({}, undefined, { seq: 0 }), kayit('b', 900, 'redmi'))).toBe('reached');
    expect(lateVersions([{ ...kayit('b', 900, 'redmi'), n: 0 }], 0)).toBeUndefined();
    // Eşin sırası yoksa (önceki sürümün eşitleme bilgisi) damga sınırı geçerli: bugünkü gibi
    expect(reachOf(es({}, sinir), redminin)).toBe('reached');
    // Kaydın geç gelen başka bir sürümü varsa bu sürüm de kapsanmaz (eski özet, yeni dizin)
    expect(reachOf(es({}, sinir, { seq: 5, late: { a: hlc(300, 'redmi') } }), redminin)).toBe('elsewhere');
    // Yolda olan (bulut, gelen kutusu) yine yerini söyler; sıranın kapsadığı yolda olsa da ulaştı
    expect(reachOf(es({ inbox: { a: redminin.hlc } }, sinir, { seq: 5, late: { a: redminin.hlc } }), redminin)).toBe('inbox');
    expect(reachOf(es({ cloud: { drive: { a: redminin.hlc } } }, sinir, { seq: 5, late: { a: redminin.hlc } }), redminin)).toBe('drive');
    expect(reachOf(es({ cloud: { drive: { a: redminin.hlc } }, outbox: { a: redminin.hlc } }, sinir, { seq: 6 }), redminin)).toBe('reached');
    // Kayıt eşin kendi değişikliğiyse onda zaten var
    expect(reachOf(es({}, sinir, { seq: 0, late: { b: hlc(100, 'mac') } }), kayit('b', 100, 'mac'))).toBe('wrote');
    // Bu cihazın kendi değişikliği geç kaldıysa bu cihazda bekler; damga sınırının içindeyse ulaştı (kendi değişikliği sınırdan
    // önce yazıldı: sıra deposu bozulup sırasız kayıt geç sayıldı; 4960d21 incelemesi, bulgu 1)
    expect(reachOf(es({}, sinir, { seq: 5, late: { c: hlc(250, 'bu-cihaz') } }), kayit('c', 250))).toBe('missing');
    expect(reachOf(es({}, sinir, { seq: 5, late: { c: hlc(150, 'bu-cihaz') } }), kayit('c', 150))).toBe('reached');
  });

  it('saatler kaysa, mektuplar sırasız gelse, saat geri alınsa da yalnız geliş sırası karar vermeli', () => {
    // Saati iki gün ileri telefonun değişikliği (damgası çok büyük) eşin sırasından önce geldi: onda. Saati geride
    // tabletin değişikliği (damgası çok küçük) sonra geldi: ulaştığı bilinmez (önceden damga sınırının içinde "ulaştı")
    const ileri = { ...kayit('ileri', 9_000_000, 'telefon'), n: 3 };
    const geri = { ...kayit('geri', 10, 'tablet'), n: 7 };
    // Saati sıfırlanan (S4) cihazın yeni sürümü eski damgalı ama yeni sırayla
    const sifirlanan = { ...kayit('sifir', 5, 'telefon'), n: 8 };
    const surumler = [ileri, geri, sifirlanan];
    const mac = es({}, hlc(9_000_000, 'telefon'), { seq: 4, late: lateVersions(surumler, 4) });
    expect(reachOf(mac, ileri)).toBe('reached');
    expect(reachOf(mac, geri)).toBe('elsewhere');
    expect(reachOf(mac, sifirlanan)).toBe('elsewhere');
    // Mektuplar ters sırayla geldi: sonra gelen (küçük sıra) önce saklandı; sıra hangisinin eşte olduğunu yine doğru söyler
    expect(lateVersions(surumler, 7)).toEqual({ sifir: sifirlanan.hlc });
    expect(lateVersions(surumler, 8)).toBeUndefined();
    // Sırası bilinmeyen sürüm (sayaç doldu) hiçbir sıranın içinde değil
    expect(lateVersions([{ ...kayit('x', 1, 'tablet'), n: Number.POSITIVE_INFINITY }], Number.MAX_SAFE_INTEGER)).toEqual({ x: hlc(1, 'tablet') });
  });

  it('eşin sırası kendi değişikliğinin ulaştığını da söylemeli (takılan yeni cihaz)', () => {
    const kendi = { ...kayit('a', 100), n: 2 };
    expect(unacknowledged('bu-cihaz', [es({}, undefined, { seq: 2 })], [kendi])).toBe(0);
    expect(unacknowledged('bu-cihaz', [es({}, hlc(50, 'bu-cihaz'), { seq: 1, late: lateVersions([kendi], 1) })], [kendi])).toBe(1);
    // Damga sınırı kendi değişikliğini kapsıyorsa sıra geç dese de ulaştı (bulgu 1)
    expect(unacknowledged('bu-cihaz', [es({}, hlc(500, 'bu-cihaz'), { seq: 1, late: lateVersions([kendi], 1) })], [kendi])).toBe(0);
  });

  it('eşten gelen sürüm o eşte sayılmalı (kaynak, Z5): sırasından sonra gelse de; başka eşte sayılmamalı', () => {
    // Samsung'un değişikliği Fedora'dan geldi (n: 9), Fedora'nın sırası 5: Fedora'nın kartı "Ulaştığı bilinmiyor" dememeli
    const aktarilan = { ...kayit('a', 100, 'samsung'), n: 9, src: 'mac' };
    expect(lateVersions([aktarilan], 5, 'mac')).toBeUndefined();
    expect(lateVersions([aktarilan], 5, 'ipad')).toEqual({ a: aktarilan.hlc });
    expect(lateVersions([aktarilan], 5)).toEqual({ a: aktarilan.hlc });
    // Eşin sırası yoksa da (önceki sürümün eşitleme bilgisi) kaynak yeter
    expect(reachOf(es(), aktarilan)).toBe('reached');
    expect(peerBehind(es(), [aktarilan])).toEqual({ cloud: 0, missing: 0, elsewhere: 0 });
    expect(reachOf({ ...es(), info: { deviceId: 'ipad' } }, aktarilan)).toBe('elsewhere');
  });

  it('bozuk damga hata vermemeli', () => {
    expect(peerHas(es(), { id: 'a', hlc: 'bozuk' })).toBe(false);
  });

  it('sadece bu cihazda duran: bu cihazın kendi değişikliği hiçbir eşe ulaşmadı, gelen kutusuna ya da buluta bırakılmadı', () => {
    const ipad: PeerReach = { ...es(), info: { deviceId: 'ipad' } };
    const kayitlar = [kayit('a', 100), kayit('b', 200), kayit('c', 300), kayit('d', 400), kayit('e', 500, 'mac'), kayit('f', 600)];
    const mac = es({ inbox: { b: hlc(200, 'bu-cihaz') }, cloud: { drive: { c: hlc(300, 'bu-cihaz') } }, outbox: { f: hlc(600, 'bu-cihaz') } }, hlc(100, 'bu-cihaz'));
    const ipadde = { ...ipad, waiting: { inbox: { d: hlc(400, 'bu-cihaz') }, cloud: {}, outbox: { f: hlc(600, 'bu-cihaz') } } };

    // a Mac'e ulaştı, b Mac'in gelen kutusunda, c Mac'in Drive kutusunda, d iPad'in gelen kutusunda, e'yi Mac yazdı:
    // bu cihaz kaybolsa da kaybolmazlar. f'nin mektupları giden kutusunda: sadece bu cihazda
    expect(onlyHere('bu-cihaz', [mac, ipadde], kayitlar)).toBe(1);
    expect(onlyHere('bu-cihaz', [mac], kayitlar)).toBe(2);
    // Eş yoksa bu cihazın bütün değişiklikleri sadece bu cihazdadır
    expect(onlyHere('bu-cihaz', [], kayitlar)).toBe(5);
    // Başka cihazın değişikliğini bu cihaz aktarıyor olsa da (giden kutusunda) onu yapan cihazda da vardır
    expect(onlyHere('bu-cihaz', [es({ outbox: { g: hlc(700, 'ipad') } })], [kayit('g', 700, 'ipad')])).toBe(0);
  });
});

describe('bu cihazı tanımayan eşler (takılan yeni cihaz, POSTA_VE_BULUT.md 3.8 › Yeni cihazın duyurusu)', () => {
  it('eşin ulaşıldığını söylediği sınırın dışındaki kendi değişiklikleri sayılmalı: bulut ve gelen kutusuna bırakılanlar da', () => {
    // Eş bu cihazı tanımıyor: bulut kutusuna ya da gelen kutusuna bırakılan mektubu hiç açamaz, buluttan alınan da aynı
    const kayitlar = [kayit('a', 100), kayit('b', 200), kayit('c', 300), kayit('d', 400, 'mac')];
    const mac = es({ cloud: { icloud: { a: hlc(100, 'bu-cihaz') } }, inbox: { b: hlc(200, 'bu-cihaz') } });
    expect(onlyHere('bu-cihaz', [mac], kayitlar)).toBe(1);
    expect(unacknowledged('bu-cihaz', [mac], kayitlar)).toBe(3);
  });

  it('bir eşin sınırı kapsıyorsa o kayıt ondadır; başka cihazın değişikliği sayılmaz', () => {
    const kayitlar = [kayit('a', 100), kayit('b', 200), kayit('c', 300, 'ipad')];
    const ipad: PeerReach = { ...es({}, hlc(150, 'bu-cihaz')), info: { deviceId: 'ipad' } };
    expect(unacknowledged('bu-cihaz', [es(), ipad], kayitlar)).toBe(1);
    expect(unacknowledged('bu-cihaz', [], kayitlar)).toBe(2);
  });
});

describe('geçişli bilgiyle ulaşma (POSTA_VE_BULUT.md 3.8 › Geçişli bilgi; 2. aşama)', () => {
  // Fedora'da: Redmi'nin değişikliği (sıra 8) Fedora'ya geldi; Samsung'un doğrudan sırası 5, Redmi'nin mektubu Samsung'un
  // Samsung'un Drive kutusunda. Redmi'nin Fedora'ya yazdığına göre Samsung onun 9. sıradaki halini taşıyor (geçişli)
  const redmi = kayit('a', 100, 'redmi');
  const gecisli = (waiting: Partial<PeerReach['waiting']> = {}): PeerReach => ({
    ...es(waiting, undefined, { seq: 5, late: { a: redmi.hlc } }),
    transitive: { seq: 9 },
  });

  it('göstergeler geçişli sırayla eşitlendi demeli: kaydın satırı, sayı, kart', () => {
    expect(reachOf(gecisli(), redmi)).toBe('reached');
    expect(peerHas(gecisli(), redmi)).toBe(true);
    expect(peerBehind(gecisli(), [redmi])).toEqual({ cloud: 0, missing: 0, elsewhere: 0 });
    // Mektubu bulutta olsa da (teslim sürer) gösterge eşitlendi der
    expect(reachOf(gecisli({ cloud: { drive: { a: redmi.hlc } } }), redmi)).toBe('reached');
  });

  it('doğrudan bilgi isteyenler geçişliyi saymamalı: sadece bu cihazda, bulutta bekleyen', () => {
    const benim = kayit('b', 100);
    const es2: PeerReach = { ...es({ cloud: { drive: { b: benim.hlc } } }, undefined, { seq: 5, late: { b: benim.hlc } }), transitive: { seq: 9 } };
    expect(reachOf(es2, benim, true)).toBe('drive');
    expect(peerHas(es2, benim, true)).toBe(false);
    expect(waitsInCloud(es2, benim, true)).toBe('drive');
    expect(waitsInCloud(es2, benim)).toBeUndefined();
    const hicbirYerde: PeerReach = { ...es({}, undefined, { seq: 5, late: { b: benim.hlc } }), transitive: { seq: 9 } };
    expect(onlyHere('bu-cihaz', [hicbirYerde], [benim])).toBe(1);
    expect(unacknowledged('bu-cihaz', [hicbirYerde], [benim])).toBe(1);
  });

  it('geçişli sıradan sonra gelen sürüm ulaşmış sayılmamalı', () => {
    const sonra: PeerReach = { ...es({}, undefined, { seq: 5, late: { a: redmi.hlc } }), transitive: { seq: 9, late: { a: redmi.hlc } } };
    expect(reachOf(sonra, redmi)).toBe('elsewhere');
  });

  it('doğrudan sırası olmayan eşte (hiç konuşulmadı) geçişli sıra yeter', () => {
    const hic: PeerReach = { ...es(), transitive: { seq: 9 } };
    expect(reachOf(hic, redmi)).toBe('reached');
    expect(reachOf(hic, kayit('b', 100), true)).toBe('missing');
  });
});

describe('sıra deposu bozulunca kendi değişiklikleri (4960d21 incelemesi, bulgu 1)', () => {
  // Önceki sürüm yazdı ya da depo kayboldu: sırasız kendi kayıtları eşin sırasından büyük bir sıra aldı (legacyN), hepsi geç
  const benim = [kayit('a', 100), kayit('b', 200)];
  const es2 = (): PeerReach => ({
    ...es({}, hlc(300, 'bu-cihaz'), { seq: 5, late: { a: benim[0]!.hlc, b: benim[1]!.hlc } }),
  });

  it('damga sınırının içindeki kendi değişikliği ulaşmış sayılmalı: en kötü durum "ulaştığı bilinmiyor", "sadece bu cihazda" değil', () => {
    expect(reachOf(es2(), benim[0]!)).toBe('reached');
    expect(onlyHere('bu-cihaz', [es2()], benim)).toBe(0);
    expect(unacknowledged('bu-cihaz', [es2()], benim)).toBe(0);
    // Sınırdan sonraki kendi değişikliği yine gitmemiş sayılır
    const sonra = kayit('c', 400);
    expect(reachOf({ ...es2(), late: { ...es2().late, c: sonra.hlc } }, sonra)).toBe('missing');
  });

  it('başka cihazın değişikliğinde sınır yine sayılmaz (S15: aktarılmamış olabilir)', () => {
    const baskasi = kayit('d', 100, 'mac2');
    expect(reachOf({ ...es2(), late: { d: baskasi.hlc } }, baskasi)).toBe('elsewhere');
  });
});

describe('bulut yolunun kanıtı (Z4, 25 Aralık 2026)', () => {
  const surum = kayit('a', 100);
  it('eşin okuduğu kanıtlanmayan kutuda bekleyen değişiklik "başka yerde güvende" sayılmamalı', () => {
    const icloudda: PeerReach = { ...es({ cloud: { icloud: { a: surum.hlc } } }), readsBoxes: [] };
    expect(onlyHere('bu-cihaz', [icloudda], [surum])).toBe(1);
    // Kanıtlı kutu sayılır
    expect(onlyHere('bu-cihaz', [{ ...icloudda, readsBoxes: ['icloud'] }], [surum])).toBe(0);
    // Başka kutunun kanıtı bu kutuyu kanıtlamaz
    expect(onlyHere('bu-cihaz', [{ ...icloudda, readsBoxes: ['drive'] }], [surum])).toBe(1);
    // Bilgi yoksa (önceki kurallar) sayılır
    expect(onlyHere('bu-cihaz', [es({ cloud: { icloud: { a: surum.hlc } } })], [surum])).toBe(0);
  });

  it('kanıt yalnız güvende sayılmayı değiştirir: kart yine kutuda bekliyor der', () => {
    const icloudda: PeerReach = { ...es({ cloud: { icloud: { a: surum.hlc } } }), readsBoxes: [] };
    expect(waitsInCloud(icloudda, surum)).toBe('icloud');
  });
});

describe('başka bir cihazın bildirdiği gelen kutusu (relayedInbox; POSTA_VE_BULUT.md 3.8 › Geçişli bilgi, 26 Aralık 2026)', () => {
  // A'da: B, C'nin (kilitli) gelen kutusuna bıraktı; C henüz açmadı. A ile C hiç konuşmuyor
  const bdeki = kayit('a', 100, 'b');
  const benim = kayit('b', 100);
  const bildirilen = (waiting: Partial<PeerReach['waiting']> = {}, relayedInbox: Record<string, string> = { a: bdeki.hlc, b: benim.hlc }): PeerReach => ({
    ...es(waiting, undefined, { seq: 5, late: { a: bdeki.hlc, b: benim.hlc } }),
    relayedInbox,
  });

  it('göstergeler "gelen kutusunda" demeli: başka cihazın ve bu cihazın değişikliği, bu cihazın mektubu giden kutusunda ya da bulutta dursa da', () => {
    expect(reachOf(bildirilen(), bdeki)).toBe('inbox');
    expect(reachOf(bildirilen(), benim)).toBe('inbox');
    expect(reachOf(bildirilen({ outbox: { b: benim.hlc } }), benim)).toBe('inbox');
    expect(reachOf(bildirilen({ cloud: { drive: { b: benim.hlc } } }), benim)).toBe('inbox');
    expect(peerHas(bildirilen(), bdeki)).toBe(true);
    expect(peerBehind(bildirilen({ outbox: { b: benim.hlc } }), [bdeki, benim])).toEqual({ cloud: 0, missing: 0, elsewhere: 0, inbox: 2 });
  });

  it('bildirilenden yeni sürüm kapsanmaz; doğrudan bilgi her zaman önce', () => {
    const yeni = kayit('a', 200, 'b');
    expect(reachOf(bildirilen(), yeni)).toBe('elsewhere');
    // Eşin sırası kapsıyorsa ulaştı (bayat bildirim önemsiz)
    expect(reachOf({ ...es({}, undefined, { seq: 5 }), relayedInbox: { a: bdeki.hlc } }, bdeki)).toBe('reached');
  });

  it('doğrudan bilgi isteyenler saymamalı: "sadece bu cihazda", bulutta bekleyen, onaylanmamış', () => {
    expect(reachOf(bildirilen({ outbox: { b: benim.hlc } }), benim, true)).toBe('missing');
    expect(peerHas(bildirilen(), benim, true)).toBe(false);
    expect(waitsInCloud(bildirilen({ cloud: { drive: { b: benim.hlc } } }), benim, true)).toBe('drive');
    expect(onlyHere('bu-cihaz', [bildirilen({ outbox: { b: benim.hlc } })], [benim])).toBe(1);
    expect(unacknowledged('bu-cihaz', [bildirilen()], [benim])).toBe(1);
  });

  it('doğrudan gelen kutusu da sayıya girer', () => {
    expect(peerBehind(es({ inbox: { b: benim.hlc } }), [benim])).toEqual({ cloud: 0, missing: 0, elsewhere: 0, inbox: 1 });
  });
});
