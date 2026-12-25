// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  deletedAtOf,
  deletedDisplayOf,
  deletedInfoOf,
  isExpired,
  RECENTLY_DELETED_MS,
  sortDeleted,
  StorageDeletedStore,
  type DeletedEntry,
} from '../../app/recentlyDeleted';
import { HybridLogicalClock } from '../../core';
import type { StoredRecord } from '../../core';
import { summarizeRecord } from '../../app/recordSummary';
import { MemoryStorage } from './appTestHelpers';

const GUN = 24 * 60 * 60 * 1000;
const SIMDI = Date.UTC(2026, 11, 23, 12);

/** Yazması zaman alan depo: aynı anda gelen yazmalar iç içe geçer. */
class YavasDepo extends MemoryStorage {
  override async setItem(key: string, value: string): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 5));
    await super.setItem(key, value);
  }

  override async removeItem(key: string): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 5));
    await super.removeItem(key);
  }
}

const kayit = (id: string): StoredRecord => ({ v: 1, id, hlc: `${id}-hlc`, deleted: false, iv: 'iv', ciphertext: 'sifreli' });
const girdi = (id: string, deletedAt: number): DeletedEntry => ({ v: 1, record: kayit(id), deletedAt });

describe('Son silinenler (KASA_VE_ANAHTARLAR.md 3.6)', () => {
  it('30 gün dolunca süresi geçmiş sayılmalı', () => {
    expect(RECENTLY_DELETED_MS).toBe(30 * GUN);
    expect(isExpired(girdi('a', SIMDI - 30 * GUN + 1), SIMDI)).toBe(false);
    expect(isExpired(girdi('a', SIMDI - 30 * GUN), SIMDI)).toBe(true);
    // Saat geri alınmış ya da ileri tarihli silme: süresi geçmiş sayılmaz
    expect(isExpired(girdi('a', SIMDI + GUN), SIMDI)).toBe(false);
  });

  it('başka cihazdan gelen silmenin anı silme damgasından, bu cihazın saatini geçmeden', () => {
    const damga = (wallMs: number) => HybridLogicalClock.format({ wallMs, counter: 0, nodeId: 'cihaz' });
    expect(deletedAtOf(damga(SIMDI - GUN), SIMDI)).toBe(SIMDI - GUN);
    expect(deletedAtOf(damga(SIMDI + GUN), SIMDI)).toBe(SIMDI);
    expect(deletedAtOf('bozuk', SIMDI)).toBe(SIMDI);
  });

  it('arayüzün bilgisi özetten: başlık, kullanıcı adı, silinme ve kalıcı silinme anı; gizli alan yok', () => {
    const ozet = summarizeRecord({ data: { kullaniciAdi: 'deniz', parola: 'gizli-parola' }, metadata: { serviceName: 'GitHub', url: 'https://github.com' } });

    const bilgi = deletedInfoOf(girdi('a', SIMDI - GUN), deletedDisplayOf(ozet));

    expect(bilgi).toEqual({
      id: 'a',
      title: 'GitHub',
      kullaniciAdi: 'deniz',
      url: 'https://github.com',
      deletedAt: SIMDI - GUN,
      expiresAt: SIMDI - GUN + 30 * GUN,
    });
    expect(JSON.stringify(bilgi)).not.toContain('gizli-parola');
  });

  it('liste en son silinenden eskiye sıralı', () => {
    const ozet = summarizeRecord({ data: { kullaniciAdi: '', parola: '' }, metadata: { serviceName: 'X' } });
    const liste = sortDeleted([deletedInfoOf(girdi('eski', SIMDI - 2 * GUN), deletedDisplayOf(ozet)), deletedInfoOf(girdi('yeni', SIMDI), deletedDisplayOf(ozet))]);
    expect(liste.map((bilgi) => bilgi.id)).toEqual(['yeni', 'eski']);
  });

  describe('depo (codeyzer.silinenler)', () => {
    it('kayıt kimliğiyle yazılmalı, aynı kaydın yeni silinişi eskisinin yerine geçmeli; silinmeli ve boşaltılmalı', async () => {
      const storage = new MemoryStorage();
      const store = new StorageDeletedStore(storage, 'codeyzer.silinenler');

      await store.put([girdi('a', 1), girdi('b', 2)]);
      await store.put([girdi('a', 3)]);
      expect((await new StorageDeletedStore(storage, 'codeyzer.silinenler').all()).map((g) => [g.record.id, g.deletedAt])).toEqual([
        ['a', 3],
        ['b', 2],
      ]);

      await store.remove(['a', 'yok']);
      expect((await store.all()).map((g) => g.record.id)).toEqual(['b']);
      await store.clear();
      expect(storage.items.has('codeyzer.silinenler')).toBe(false);
      expect(await store.all()).toEqual([]);
    });

    it('bozuk depo ve bozuk öğe kilidi ve eşitlemeyi durdurmamalı: boş sayılır, bozuk öğe atlanır', async () => {
      const storage = new MemoryStorage();
      storage.items.set('k', '{bozuk');
      expect(await new StorageDeletedStore(storage, 'k').all()).toEqual([]);

      storage.items.set('k', JSON.stringify([girdi('a', 1), { v: 1, deletedAt: 'dün' }, null, { v: 2, record: kayit('c'), deletedAt: 1 }]));
      const store = new StorageDeletedStore(storage, 'k');
      expect((await store.all()).map((g) => g.record.id)).toEqual(['a']);
      // Yazınca bozuk öğeler düşer
      await store.put([girdi('b', 2)]);
      expect(JSON.parse(storage.items.get('k') ?? '[]')).toHaveLength(2);
    });

    it('aynı anda gelen yazmalar birbirini ezmemeli (silme, başka cihazın silmesi, listenin temizliği)', async () => {
      const storage = new YavasDepo();
      const store = new StorageDeletedStore(storage, 'k');
      await store.put([girdi('a', 1)]);

      await Promise.all([store.put([girdi('b', 2)]), store.remove(['a']), store.put([girdi('c', 3)])]);

      expect((await store.all()).map((g) => g.record.id).sort()).toEqual(['b', 'c']);
      expect((await new StorageDeletedStore(storage, 'k').all()).map((g) => g.record.id).sort()).toEqual(['b', 'c']);
    });

    it('listelenirken eskiyen öğe bırakılınca aynı kaydın arada giren yeni silinişi kalmalı', async () => {
      const store = new StorageDeletedStore(new YavasDepo(), 'k');
      await store.put([girdi('a', 1)]);
      const [eski] = await store.all();

      await Promise.all([store.discard([eski]), store.put([{ ...girdi('a', 5), record: { ...kayit('a'), hlc: 'yeni-hlc' } }])]);

      expect((await store.all()).map((g) => [g.record.hlc, g.deletedAt])).toEqual([['yeni-hlc', 5]]);
      // Aynı hal bırakılır
      await store.discard(await store.all());
      expect(await store.all()).toEqual([]);
    });

    it('okunamayan depo sonraki çağrıda yeniden okunmalı (hata saklanmaz)', async () => {
      const storage = new MemoryStorage();
      storage.items.set('k', JSON.stringify([girdi('a', 1)]));
      const okuma = storage.getItem.bind(storage);
      let bozuk = true;
      storage.getItem = async (key) => {
        if (bozuk) throw new Error('disk meşgul');
        return okuma(key);
      };
      const store = new StorageDeletedStore(storage, 'k');
      await expect(store.all()).rejects.toThrow('disk meşgul');

      bozuk = false;
      expect((await store.all()).map((g) => g.record.id)).toEqual(['a']);
    });

    it('liste bilgisi şifreli olarak öğede durabilmeli (isteğe bağlı alan); önceki öğe de okunmalı', async () => {
      const storage = new MemoryStorage();
      const bilgi = { v: 1 as const, iv: 'iv', ciphertext: 'sifreli-bilgi' };
      storage.items.set('k', JSON.stringify([girdi('eski', 1), { ...girdi('yeni', 2), info: bilgi }, { ...girdi('bozuk', 3), info: 'duz-metin' }]));
      const store = new StorageDeletedStore(storage, 'k');

      expect((await store.all()).map((g) => [g.record.id, g.info])).toEqual([
        ['eski', undefined],
        ['yeni', bilgi],
        ['bozuk', undefined],
      ]);
    });
  });
});
