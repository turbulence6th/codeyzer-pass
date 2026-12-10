// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { selectNewer } from '@/core/sync/merge';
import { HybridLogicalClock } from '@/core/hlc';

interface Surum {
  id: string;
  hlc: string;
  deleted: boolean;
}

const ts = (wallMs: number, nodeId = 'A', counter = 0) => HybridLogicalClock.format({ wallMs, counter, nodeId });
const surum = (id: string, hlc: string, deleted = false): Surum => ({ id, hlc, deleted });

/** Tekrarlanabilir rastgelelik için küçük tohumlu PRNG (mulberry32). */
const tohumluRastgele = (tohum: number) => () => {
  tohum = (tohum + 0x6d2b79f5) | 0;
  let t = Math.imul(tohum ^ (tohum >>> 15), 1 | tohum);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const karistir = <T>(dizi: T[], rastgele: () => number): T[] => {
  const kopya = [...dizi];
  for (let i = kopya.length - 1; i > 0; i--) {
    const j = Math.floor(rastgele() * (i + 1));
    [kopya[i], kopya[j]] = [kopya[j], kopya[i]];
  }
  return kopya;
};

const siraliDurum = (durum: Map<string, Surum>) => [...durum.values()].sort((a, b) => a.id.localeCompare(b.id));

/** selectNewer'ın seçtiklerini duruma yazar (motor da seçileni depoya böyle yazar); kabul edilenleri döner. */
const mergeInto = (durum: Map<string, Surum>, gelen: Surum[]): Surum[] => {
  const kabul = selectNewer(durum, gelen);
  for (const s of kabul) durum.set(s.id, s);
  return kabul;
};

describe('merge - Son yazan kazanır birleştirmesi', () => {
  it('daha yeni sürüm eskisinin yerine geçmeli', () => {
    // Arrange
    const durum = new Map([['k1', surum('k1', ts(1))]]);

    // Act
    const kabul = mergeInto(durum, [surum('k1', ts(2))]);

    // Assert
    expect(kabul).toHaveLength(1);
    expect(durum.get('k1')!.hlc).toBe(ts(2));
  });

  it('daha eski veya aynı sürüm yok sayılmalı', () => {
    const durum = new Map([['k1', surum('k1', ts(5))]]);

    const kabul = mergeInto(durum, [surum('k1', ts(3)), surum('k1', ts(5))]);

    expect(kabul).toEqual([]);
    expect(durum.get('k1')!.hlc).toBe(ts(5));
  });

  it('yeni kayıtlar eklenmeli', () => {
    const durum = new Map<string, Surum>();

    mergeInto(durum, [surum('k1', ts(1)), surum('k2', ts(1, 'B'))]);

    expect([...durum.keys()].sort()).toEqual(['k1', 'k2']);
  });

  it('daha yeni silme işareti canlı kaydı silmeli', () => {
    const durum = new Map([['k1', surum('k1', ts(1))]]);

    mergeInto(durum, [surum('k1', ts(2, 'B'), true)]);

    expect(durum.get('k1')!.deleted).toBe(true);
  });

  it('silmeden sonra yapılan düzenleme kaydı geri getirmeli', () => {
    const durum = new Map([['k1', surum('k1', ts(2), true)]]);

    mergeInto(durum, [surum('k1', ts(3, 'B'))]);

    expect(durum.get('k1')!.deleted).toBe(false);
  });

  it('aynı kayıt birden fazla gelirse en yenisi kalmalı', () => {
    const durum = new Map<string, Surum>();

    const kabul = mergeInto(durum, [surum('k1', ts(3)), surum('k1', ts(5)), surum('k1', ts(4))]);

    expect(kabul).toHaveLength(1);
    expect(durum.get('k1')!.hlc).toBe(ts(5));
  });

  it('selectNewer mevcut durumu değiştirmemeli', () => {
    const durum = new Map([['k1', { hlc: ts(1) }]]);

    const kabul = selectNewer(durum, [surum('k1', ts(2)), surum('k2', ts(1))]);

    expect(kabul.map((s) => s.id).sort()).toEqual(['k1', 'k2']);
    expect(durum.get('k1')!.hlc).toBe(ts(1));
    expect(durum.has('k2')).toBe(false);
  });

  it('farklı sıralarda, parçalarda ve tekrarlarla birleştirme aynı sonuca yakınsamalı', () => {
    const rastgele = tohumluRastgele(42);

    for (let tur = 0; tur < 50; tur++) {
      // 3 cihazdan gelen, 5 kayıt üzerinde rastgele olaylar (her HLC tek bir olayı temsil eder)
      const olaylar = new Map<string, Surum>();
      for (let i = 0; i < 30; i++) {
        const id = `k${Math.floor(rastgele() * 5)}`;
        const hlc = ts(Math.floor(rastgele() * 20), ['A', 'B', 'C'][Math.floor(rastgele() * 3)], Math.floor(rastgele() * 3));
        if (!olaylar.has(`${id}|${hlc}`)) olaylar.set(`${id}|${hlc}`, surum(id, hlc, rastgele() < 0.3));
      }
      const tumu = [...olaylar.values()];
      const referans = new Map<string, Surum>();
      mergeInto(referans, tumu);

      for (let deneme = 0; deneme < 5; deneme++) {
        const karisik = karistir(tumu, rastgele);
        const tekrarli = [...karisik, ...karisik.slice(0, 10)];
        const durum = new Map<string, Surum>();
        for (let i = 0; i < tekrarli.length; i += 7) {
          mergeInto(durum, tekrarli.slice(i, i + 7));
        }

        expect(siraliDurum(durum)).toEqual(siraliDurum(referans));
      }
    }
  });
});
