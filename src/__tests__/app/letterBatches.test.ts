// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { HybridLogicalClock } from '@/core';
import type { RegistryOp, SealedEnvelope } from '@/core';
import { changeFor, cloudBatches, envelopeChars, splitChange } from '@/app/letterBatches';
import { CLOUD_SEND_LIMITS } from '@/services/cloudPost/CloudPostService';

const kayit = (id: string, boyut: number) => ({ id, hlc: '0', payload: 'x'.repeat(boyut) });
const islem = (opId: string) => ({ opId, kind: 'add' }) as unknown as RegistryOp;
const zarf = (ad: string, boyut: number) => ({ envelope: { epk: ad, ct: 'x'.repeat(boyut) } as unknown as SealedEnvelope });

describe('letterBatches: büyük değişiklik ve bulut partileri (inceleme bulguları S5, S14)', () => {
  it('değişiklik sınırı aşmayan parçalara bölünmeli: önce işlemler, sonra kayıtlar, sıra korunarak', () => {
    const kayitlar = Array.from({ length: 10 }, (_, i) => kayit(`k${i}`, 300));
    const parcalar = splitChange(kayitlar, [islem('op1')], 1000);

    expect(parcalar.length).toBeGreaterThan(1);
    expect(parcalar[0]?.ops.map((op) => op.opId)).toEqual(['op1']);
    expect(parcalar.flatMap((parca) => parca.records)).toEqual(kayitlar);
    for (const parca of parcalar) {
      expect(JSON.stringify([...parca.ops, ...parca.records]).length).toBeLessThanOrEqual(1000 + 10);
    }
  });

  it('küçük ya da boş değişiklik tek parça; sınırdan büyük tek kayıt kendi parçasında', () => {
    expect(splitChange([kayit('a', 10)], [])).toHaveLength(1);
    expect(splitChange([], [])).toEqual([{ records: [], ops: [] }]);
    const parcalar = splitChange([kayit('a', 10), kayit('dev', 5000), kayit('b', 10)], [], 1000);
    expect(parcalar.map((parca) => parca.records.map((record) => record.id))).toEqual([['a'], ['dev'], ['b']]);
  });

  it('bulut partileri: sayı ve toplam boyutla bölünmeli; bulutun tek mektup sınırını aşan atlanmalı, ötekileri tıkamamalı', () => {
    const sinir = { letterChars: 1000, batchChars: 2000, batchLetters: 3 };
    const mektuplar = [zarf('a', 100), zarf('dev', 5000), zarf('b', 950), zarf('c', 950), zarf('d', 100), zarf('e', 100)];

    const partiler = cloudBatches(mektuplar, sinir).map((parti) => parti.map((mektup) => mektup.envelope.epk));
    expect(partiler).toEqual([['a', 'b'], ['c', 'd', 'e']]);
    for (const parti of cloudBatches(mektuplar, sinir)) {
      expect(parti.reduce((toplam, mektup) => toplam + envelopeChars(mektup.envelope), 0)).toBeLessThanOrEqual(2000);
    }
    expect(cloudBatches([zarf('dev', 5000)], sinir)).toEqual([]);
  });

  it('bulutların sınırları: iCloud\'un kaydına sığmayan mektup Drive\'a gidebilir; parti sayısı sınırlı', () => {
    const buyuk = zarf('buyuk', 2 * 1024 * 1024);
    expect(cloudBatches([buyuk], CLOUD_SEND_LIMITS.icloud)).toEqual([]);
    expect(cloudBatches([buyuk], CLOUD_SEND_LIMITS.drive)).toEqual([[buyuk]]);
    const kucukler = Array.from({ length: 60 }, (_, i) => zarf(`k${i}`, 10));
    expect(cloudBatches(kucukler, CLOUD_SEND_LIMITS.icloud).map((parti) => parti.length)).toEqual([50, 10]);
    expect(cloudBatches(kucukler, CLOUD_SEND_LIMITS.drive).map((parti) => parti.length)).toEqual([20, 20, 20]);
  });
});

describe('changeFor: değişiklik onu yazan cihaza geri gitmez (inceleme bulgusu S6)', () => {
  const damga = (nodeId: string, wallMs = 1_000) => HybridLogicalClock.format({ wallMs, counter: 0, nodeId });
  const yapan = (deviceId: string, opId: string) => ({ opId, kind: 'add', actor: { deviceId } }) as unknown as RegistryOp;

  it('eşin yazdığı kayıtlar ve yaptığı işlemler ona gitmemeli; başkalarınınki ve ona yapılan işlemler gitmeli', () => {
    const kayitlar = [
      { id: 'a', hlc: damga('iphone') },
      { id: 'b', hlc: damga('mac') },
      { id: 'c', hlc: damga('tablet') },
    ];
    const islemler = [yapan('iphone', 'duyuru'), { ...yapan('mac', 'cikarma'), kind: 'remove', targetId: 'iphone' } as RegistryOp];

    const telefona = changeFor('iphone', kayitlar, islemler);

    expect(telefona.records.map((kayit) => kayit.id)).toEqual(['b', 'c']);
    expect(telefona.ops.map((op) => op.opId)).toEqual(['cikarma']);
    expect(changeFor('windows', kayitlar, islemler)).toEqual({ records: kayitlar, ops: islemler });
  });
});
