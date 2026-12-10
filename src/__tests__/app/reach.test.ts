// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { onlyHere, peerBehind, peerHas, reachOf, waitsInCloud } from '../../app/reach';
import type { PeerReach } from '../../app/reach';

const hlc = (wall: number, node: string) => `${String(wall).padStart(15, '0')}:000000:${node}`;
const kayit = (id: string, wall: number, node = 'bu-cihaz') => ({ id, hlc: hlc(wall, node) });
const es = (waiting: Partial<PeerReach['waiting']> = {}, through?: string): PeerReach => ({
  info: { deviceId: 'mac' },
  selfId: 'bu-cihaz',
  through,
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

    // a sınırın içinde, c'yi kendisi yazdı, d gelen kutusunda: üçü onda. e iCloud'da, b hiçbir yerde
    expect(peerBehind(mac, kayitlar)).toEqual({ cloud: 1, missing: 1 });
    expect(peerBehind(es({}, hlc(500, 'bu-cihaz')), kayitlar)).toEqual({ cloud: 0, missing: 0 });
    expect(peerBehind(es(), [])).toEqual({ cloud: 0, missing: 0 });
  });

  it('başka cihazın değişikliği, bu cihazın eşe mektubu yoksa bu cihazda bekliyor sayılmamalı: onu yapan cihaz götürür', () => {
    const baskasinin = kayit('a', 100, 'ipad');
    // Bu cihaz aktarmadı (değişikliği yapan iPad eşe kendisi ulaşıyordu): bekleyen değil, ulaştığı da bilinmiyor
    expect(reachOf(es(), baskasinin)).toBe('elsewhere');
    expect(peerHas(es(), baskasinin)).toBe(false);
    expect(waitsInCloud(es(), baskasinin)).toBeUndefined();
    expect(peerBehind(es(), [baskasinin])).toEqual({ cloud: 0, missing: 0 });
    // Bu cihaz aktarıyor (mektubu giden kutusunda): bu cihazda bekliyor
    expect(reachOf(es({ outbox: { a: baskasinin.hlc } }), baskasinin)).toBe('missing');
    expect(peerBehind(es({ outbox: { a: baskasinin.hlc } }), [baskasinin])).toEqual({ cloud: 0, missing: 1 });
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
    expect(peerBehind(es({ outbox: { a: eski.hlc } }, sinir), [eski])).toEqual({ cloud: 0, missing: 1 });
    expect(onlyHere('bu-cihaz', [es({ outbox: { b: hlc(100, 'bu-cihaz') } }, sinir)], [kayit('b', 100)])).toBe(1);
    // Mektup eşe bırakıldıysa onda; mektubu yoksa sınır geçerli
    expect(reachOf(es({ inbox: { a: eski.hlc } }, sinir), eski)).toBe('reached');
    expect(reachOf(es({}, sinir), eski)).toBe('reached');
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
