// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { revealSelection, selectionToRestore } from '../../ui/vaultSelection';

const kayitlar = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

describe('geniş düzende kasaya dönünce seçili kayıt (kullanıcı, 25 Aralık 2026: başka sekmeden dönünce ilk kayda geçiyordu)', () => {
  it('adreste geçerli kayıt varsa dokunulmaz', () => {
    expect(selectionToRestore('b', 'c', kayitlar, kayitlar)).toBeUndefined();
  });

  it('adreste kayıt yoksa (kenar çubuğundan Kasa) hatırlanan kayda dönülür', () => {
    expect(selectionToRestore(undefined, 'c', kayitlar, kayitlar)).toBe('c');
  });

  it('hatırlanan kayıt silindiyse ya da aramada görünmüyorsa listenin ilki seçilir', () => {
    expect(selectionToRestore(undefined, 'silindi', kayitlar, kayitlar)).toBe('a');
    expect(selectionToRestore(undefined, 'c', kayitlar, [{ id: 'b' }])).toBe('b');
  });

  it('adresteki kayıt silindiyse hatırlanan değil listenin ilki seçilir; liste boşsa seçim yok', () => {
    expect(selectionToRestore('silindi', 'silindi', kayitlar, kayitlar)).toBe('a');
    expect(selectionToRestore(undefined, undefined, [], [])).toBeUndefined();
  });
});

describe('seçili kayda kaydırma (kullanıcı, 25 Aralık 2026: seçmeden kaydırıp dönünce liste seçili kayda atlıyordu)', () => {
  it('bölüme dönüşte, kaydırma konumu geri yüklenirken hatırlanan seçime bir kez kaydırılmaz', () => {
    expect(revealSelection('c', 'c', false)).toBe(false);
  });

  it('o atlamadan sonra seçim değişince ya da aynı kayıt yeniden gelince kaydırılır', () => {
    expect(revealSelection('b', 'c', true)).toBe(true);
    expect(revealSelection('c', 'c', true)).toBe(true);
  });

  it('geri yüklenecek konum yoksa (ilk açılış) ya da başka kayda gelindiyse kaydırılır', () => {
    expect(revealSelection('c', undefined, false)).toBe(true);
    expect(revealSelection('b', 'c', false)).toBe(true);
  });
});
