// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ariaShortcut, copiesPassword, detailKeyAction, enterListIndex, isComposing, listKeyAction, menuLockAllowed, searchKeyAction, shellShortcut, shortcutLabel, vaultShortcut, type KeyInput } from '../../ui/vaultKeys';

const key = (k: string, mods: Partial<KeyInput> = {}): KeyInput => ({ key: k, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...mods });
const cmd = (k: string, mods: Partial<KeyInput> = {}) => key(k, { metaKey: true, ...mods });
const ctrl = (k: string, mods: Partial<KeyInput> = {}) => key(k, { ctrlKey: true, ...mods });

const record = { kullaniciAdi: 'oguz', parola: true, otp: true };
const base = { focus: 'other' as const, dialogOpen: false, record };

describe('masaüstü kasanın kısayolları (ARAYUZ_KURALLARI.md 5.15)', () => {
  it('⌘ ve Ctrl aynı kısayolu verir: K aramaya, N yeni kayda', () => {
    for (const mod of [cmd, ctrl]) {
      expect(vaultShortcut(mod('k'), base)).toBe('focusSearch');
      expect(vaultShortcut(mod('n'), base)).toBe('newRecord');
    }
    // Caps Lock açıkken de
    expect(vaultShortcut(cmd('K'), base)).toBe('focusSearch');
  });

  it('B kullanıcı adını, Shift+C doğrulama kodunu kopyalar; alan yoksa kısayol yoktur', () => {
    expect(vaultShortcut(cmd('b'), base)).toBe('copyUsername');
    expect(vaultShortcut(ctrl('C', { shiftKey: true }), base)).toBe('copyCode');
    expect(vaultShortcut(cmd('b'), { ...base, record: { ...record, kullaniciAdi: '' } })).toBeUndefined();
    expect(vaultShortcut(cmd('c', { shiftKey: true }), { ...base, record: { ...record, otp: false } })).toBeUndefined();
    expect(vaultShortcut(cmd('b'), { ...base, record: undefined })).toBeUndefined();
  });

  it('parola ⌘C ile keydown\'da değil kopyalama olayında kopyalanır (menünün Kopyala\'sı da oraya düşer)', () => {
    expect(vaultShortcut(cmd('c'), base)).toBeUndefined();
    expect(vaultShortcut(ctrl('c'), base)).toBeUndefined();
  });

  it('değiştiricisiz, Alt\'lı ya da fazladan Shift\'li tuş kısayol değildir', () => {
    expect(vaultShortcut(key('k'), base)).toBeUndefined();
    expect(vaultShortcut(cmd('k', { altKey: true }), base)).toBeUndefined();
    expect(vaultShortcut(cmd('N', { shiftKey: true }), base)).toBeUndefined();
    expect(vaultShortcut(cmd('B', { shiftKey: true }), base)).toBeUndefined();
  });

  it('açık pencerede (kayıt formu, onay) hiçbir kısayol çalışmaz', () => {
    for (const k of [cmd('k'), cmd('n'), cmd('b'), cmd('c', { shiftKey: true })]) {
      expect(vaultShortcut(k, { ...base, dialogOpen: true })).toBeUndefined();
    }
  });

  it('başka bir yazı alanındayken kopyalama kısayolları çalışmaz; arama kutusunda çalışır', () => {
    expect(vaultShortcut(cmd('b'), { ...base, focus: 'editable' })).toBeUndefined();
    expect(vaultShortcut(cmd('c', { shiftKey: true }), { ...base, focus: 'editable' })).toBeUndefined();
    expect(vaultShortcut(cmd('b'), { ...base, focus: 'search' })).toBe('copyUsername');
    expect(vaultShortcut(cmd('c', { shiftKey: true }), { ...base, focus: 'search' })).toBe('copyCode');
    expect(vaultShortcut(cmd('k'), { ...base, focus: 'editable' })).toBe('focusSearch');
  });

  it('kopyalama olayı parolayı yalnız seçili yazı yokken ve yazı alanında değilken kopyalar', () => {
    const ctx = { focus: 'other' as const, dialogOpen: false, textSelected: false, hasPassword: true };
    expect(copiesPassword(ctx)).toBe(true);
    expect(copiesPassword({ ...ctx, focus: 'search' })).toBe(true);
    expect(copiesPassword({ ...ctx, textSelected: true })).toBe(false);
    expect(copiesPassword({ ...ctx, focus: 'editable' })).toBe(false);
    expect(copiesPassword({ ...ctx, dialogOpen: true })).toBe(false);
    expect(copiesPassword({ ...ctx, hasPassword: false })).toBe(false);
  });
});

describe('kabuğun kısayolu: kilit', () => {
  it('⌘L ve Ctrl+L her ekranda kilitler (yazı alanında da); açık pencerede ve Shift\'le değil', () => {
    expect(shellShortcut(cmd('l'), false)).toBe('lock');
    expect(shellShortcut(ctrl('L'), false)).toBe('lock');
    expect(shellShortcut(cmd('l'), true)).toBeUndefined();
    expect(shellShortcut(cmd('L', { shiftKey: true }), false)).toBeUndefined();
    expect(shellShortcut(cmd('l', { altKey: true }), false)).toBeUndefined();
    expect(shellShortcut(key('l'), false)).toBeUndefined();
    // Kasanın kısayolu kilidi ikinci kez yapmaz
    expect(vaultShortcut(cmd('l'), base)).toBeUndefined();
  });
});

describe("Mac'in uygulama menüsündeki Kasayı kilitle (⌘L)", () => {
  it('kısayolun kuralıyla: açık pencerede (kaydedilmemiş form, onay) kilitlemez', () => {
    expect(menuLockAllowed(false)).toBe(true);
    expect(menuLockAllowed(true)).toBe(false);
  });
});

describe('kısayolun etiketi', () => {
  it('Mac\'te simgeler bitişik (⇧⌘C), diğerlerinde artıyla (Ctrl+Shift+C)', () => {
    expect(shortcutLabel('⌘', 'c')).toBe('⌘C');
    expect(shortcutLabel('⌘', 'c', true)).toBe('⇧⌘C');
    expect(shortcutLabel('Ctrl', 'b')).toBe('Ctrl+B');
    expect(shortcutLabel('Ctrl', 'c', true)).toBe('Ctrl+Shift+C');
  });

  it('aria-keyshortcuts ekran okuyucunun adlarıyla', () => {
    expect(ariaShortcut('⌘', 'c')).toBe('Meta+C');
    expect(ariaShortcut('⌘', 'c', true)).toBe('Meta+Shift+C');
    expect(ariaShortcut('Ctrl', 'n')).toBe('Control+N');
  });
});

describe('arama kutusundan listeye', () => {
  it('↓ listeye geçer, Enter seçili kaydı açar, Escape aramayı temizler', () => {
    expect(searchKeyAction(key('ArrowDown'), 'git')).toBe('list');
    expect(searchKeyAction(key('Enter'), 'git')).toBe('open');
    expect(searchKeyAction(key('Escape'), 'git')).toBe('clear');
    expect(searchKeyAction(key('Escape'), '')).toBeUndefined();
    expect(searchKeyAction(key('ArrowUp'), 'git')).toBeUndefined();
    expect(searchKeyAction(key('a'), 'git')).toBeUndefined();
  });

  it('yazı birleştirilirken (IME: Japonca, Çince, Korece) tuşlar yazıya kalır: Enter seçimi onaylar, detaya geçmez', () => {
    // Chromium birleştirmedeki tuşu isComposing ile, bazı sürümler yalnız keyCode 229 ile bildirir
    for (const composing of [{ isComposing: true }, { keyCode: 229 }]) {
      expect(searchKeyAction(key('Enter', composing), 'に')).toBeUndefined();
      expect(searchKeyAction(key('ArrowDown', composing), 'に')).toBeUndefined();
      expect(searchKeyAction(key('Escape', composing), 'に')).toBeUndefined();
      expect(isComposing(key('Tab', composing))).toBe(true);
    }
    expect(isComposing(key('Tab'))).toBe(false);
  });

  it('değiştiricili ok ve Enter yazıya kalır (Shift+↓ seçer)', () => {
    expect(searchKeyAction(key('ArrowDown', { shiftKey: true }), 'git')).toBeUndefined();
    expect(searchKeyAction(cmd('Enter'), 'git')).toBeUndefined();
  });

  it('listeye girince seçili kayıt sonuçlardaysa o kalır, değilse ilki seçilir; boş listede geçilmez', () => {
    expect(enterListIndex(3, 10)).toBe(3);
    expect(enterListIndex(-1, 10)).toBe(0);
    expect(enterListIndex(12, 10)).toBe(0);
    expect(enterListIndex(-1, 0)).toBeUndefined();
  });
});

describe('listede gezinme', () => {
  it('↑ ↓ bir satır gider, uçlarda durur; ilk satırda ↑ aramaya döner', () => {
    expect(listKeyAction(key('ArrowDown'), 2, 5)).toEqual({ kind: 'select', index: 3 });
    expect(listKeyAction(key('ArrowDown'), 4, 5)).toEqual({ kind: 'select', index: 4 });
    expect(listKeyAction(key('ArrowUp'), 2, 5)).toEqual({ kind: 'select', index: 1 });
    expect(listKeyAction(key('ArrowUp'), 0, 5)).toEqual({ kind: 'search' });
  });

  it('seçili kayıt listede değilse ↓ ve ↑ ilk satırı seçer', () => {
    expect(listKeyAction(key('ArrowDown'), -1, 5)).toEqual({ kind: 'select', index: 0 });
    expect(listKeyAction(key('ArrowUp'), -1, 5)).toEqual({ kind: 'select', index: 0 });
  });

  it('Home ve End uçlara gider (End çizilmemiş parçadaki son kayda da)', () => {
    expect(listKeyAction(key('Home'), 3, 5)).toEqual({ kind: 'select', index: 0 });
    expect(listKeyAction(key('End'), 0, 120)).toEqual({ kind: 'select', index: 119 });
  });

  it('Enter kaydın detayına geçer, Escape aramaya döner', () => {
    expect(listKeyAction(key('Enter'), 2, 5)).toEqual({ kind: 'open' });
    expect(listKeyAction(key('Escape'), 2, 5)).toEqual({ kind: 'search' });
  });

  it('boş listede, değiştiricili tuşta ve başka tuşta bir şey olmaz', () => {
    expect(listKeyAction(key('ArrowDown'), -1, 0)).toBeUndefined();
    expect(listKeyAction(key('Enter'), -1, 5)).toBeUndefined();
    expect(listKeyAction(cmd('ArrowDown'), 1, 5)).toBeUndefined();
    expect(listKeyAction(key('a'), 1, 5)).toBeUndefined();
  });
});

describe('detaydan listeye', () => {
  it('Escape listeye döner; yazı alanında ya da değiştiricili değil', () => {
    expect(detailKeyAction(key('Escape'), false)).toBe('list');
    expect(detailKeyAction(key('Escape'), true)).toBeUndefined();
    expect(detailKeyAction(key('Escape', { shiftKey: true }), false)).toBeUndefined();
    expect(detailKeyAction(key('Enter'), false)).toBeUndefined();
  });
});
