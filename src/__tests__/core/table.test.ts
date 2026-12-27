// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { listedInbox, tableFields } from '../../core/sync/table';

describe('tablonun gelen kutusu alanı (table.ts)', () => {
  const guvenilir = (id: string) => id !== 'yabanci';

  it('alanın gözüyle: bu cihaz, gönderenin kendisi ve listede olmayanlar çıkar; kalmazsa undefined', () => {
    const inbox = { ben: [['k1', 'h']], gonderen: [['k2', 'h']], yabanci: [['k3', 'h']], c: [['k4', 'h']] } as Record<string, Array<[string, string]>>;
    expect(listedInbox(inbox, 'ben', guvenilir, 'gonderen')).toEqual({ c: [['k4', 'h']] });
    expect(listedInbox({ gonderen: [['k2', 'h']] }, 'ben', guvenilir, 'gonderen')).toBeUndefined();
    expect(listedInbox({}, 'ben', guvenilir)).toBeUndefined();
    expect(listedInbox(undefined, 'ben', guvenilir)).toBeUndefined();
  });

  it('tablo üç alanlı: eski zincir alanı yazılmaz, olmayan alan yazılmaz', () => {
    expect(tableFields(undefined, undefined)).toEqual({});
    expect(tableFields(undefined, undefined, { c: [['k', 'h']] })).toEqual({ inbox: { c: [['k', 'h']] } });
    expect(Object.keys(tableFields([], ['icloud'], { c: [] }))).toEqual(['seen', 'boxes', 'inbox']);
  });
});
