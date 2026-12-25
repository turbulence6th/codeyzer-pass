/**
 * Masaüstü kasanın klavyesi (ARAYUZ_KURALLARI.md 5.15): hangi tuşun ne yaptığı burada, saf; `DesktopVault` yalnız odağın
 * nerede olduğunu okur ve kararı uygular. ⌘ ve Ctrl aynı kısayolu verir (⌘K gibi); etikette platformun tuşu yazar
 * (`platform.modKey`).
 */

/** Klavye olayının kararı etkileyen kısmı (KeyboardEvent de React'in olayı da uyar). */
export interface KeyInput {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  /** Yazı birleştiriliyor (IME); bazı Chromium sürümleri yalnız keyCode 229 ile bildirir. */
  isComposing?: boolean;
  keyCode?: number;
}

/** Tuş yazı birleştirmenin (IME: Japonca, Çince, Korece) parçası: yazı alanında kısayol sayılmaz, yazıya kalır. */
export function isComposing(input: KeyInput): boolean {
  return input.isComposing === true || input.keyCode === 229;
}

/** Odağın yeri: kasanın arama kutusu, başka bir yazı alanı ya da diğer her yer (liste, detay, düğmeler). */
export type FocusArea = 'search' | 'editable' | 'other';

export type VaultShortcut = 'focusSearch' | 'newRecord' | 'copyUsername' | 'copyCode';

/** Seçili kaydın kısayolların baktığı alanları (liste bilgisinden: parola ve kod anahtarı gelmez). */
export interface ShortcutRecord {
  kullaniciAdi?: string;
  parola?: boolean;
  otp?: boolean;
}

export type ListAction = { kind: 'select'; index: number } | { kind: 'search' } | { kind: 'open' };

const bare = (input: KeyInput) => !input.metaKey && !input.ctrlKey && !input.altKey && !input.shiftKey;

/**
 * ⌘/Ctrl ile kısayol. Açık pencerede (kayıt formu, onay) hiçbiri çalışmaz; kopyalama kısayolları başka bir yazı alanında
 * çalışmaz (arama kutusunda çalışır). Parolanın ⌘C'si burada değil kopyalama olayındadır (copiesPassword): menünün
 * Düzen › Kopyala'sı da oraya düşer, tek yoldan kopyalanır.
 */
export function vaultShortcut(input: KeyInput, context: { focus: FocusArea; dialogOpen: boolean; record?: ShortcutRecord }): VaultShortcut | undefined {
  if (context.dialogOpen || input.altKey || !(input.metaKey || input.ctrlKey)) return undefined;
  const key = input.key.toLocaleLowerCase('en');
  const copying = context.focus !== 'editable' && context.record !== undefined;
  if (input.shiftKey) return key === 'c' && copying && context.record?.otp ? 'copyCode' : undefined;
  switch (key) {
    case 'k':
      return 'focusSearch';
    case 'n':
      return 'newRecord';
    case 'b':
      return copying && context.record?.kullaniciAdi ? 'copyUsername' : undefined;
    default:
      return undefined;
  }
}

/** Kopyalama olayı (⌘C, Düzen › Kopyala) seçili kaydın parolasını mı kopyalar: seçili yazı varsa sistemin kopyalaması kalır. */
export function copiesPassword(context: { focus: FocusArea; dialogOpen: boolean; textSelected: boolean; hasPassword: boolean }): boolean {
  return !context.dialogOpen && context.focus !== 'editable' && !context.textSelected && context.hasPassword;
}

/** Arama kutusunda: ↓ listeye geçer, Enter seçili kaydın detayına, Escape aramayı temizler. */
export function searchKeyAction(input: KeyInput, query: string): 'list' | 'open' | 'clear' | undefined {
  // Birleştirmede Enter seçimi onaylar, ok aday seçer, Escape birleştirmeyi bırakır
  if (!bare(input) || isComposing(input)) return undefined;
  if (input.key === 'ArrowDown') return 'list';
  if (input.key === 'Enter') return 'open';
  if (input.key === 'Escape' && query) return 'clear';
  return undefined;
}

/** Listeye girince seçilecek satır: seçili kayıt sonuçlardaysa o, değilse ilki; boş listeye girilmez. */
export function enterListIndex(current: number, count: number): number | undefined {
  if (count === 0) return undefined;
  return current >= 0 && current < count ? current : 0;
}

/** Listede (seçili satır index, sonuç sayısı count): ↑ ↓ bir satır, uçlarda durur, ilk satırda ↑ aramaya döner. */
export function listKeyAction(input: KeyInput, index: number, count: number): ListAction | undefined {
  if (!bare(input) || count === 0) return undefined;
  const inList = index >= 0 && index < count;
  switch (input.key) {
    case 'ArrowDown':
      return { kind: 'select', index: inList ? Math.min(index + 1, count - 1) : 0 };
    case 'ArrowUp':
      if (!inList) return { kind: 'select', index: 0 };
      return index === 0 ? { kind: 'search' } : { kind: 'select', index: index - 1 };
    case 'Home':
      return { kind: 'select', index: 0 };
    case 'End':
      return { kind: 'select', index: count - 1 };
    case 'Enter':
      return inList ? { kind: 'open' } : undefined;
    case 'Escape':
      return { kind: 'search' };
    default:
      return undefined;
  }
}

/** Detay bölmesinde Escape listeye döner (yazı alanında değilken). */
export function detailKeyAction(input: KeyInput, editable: boolean): 'list' | undefined {
  return input.key === 'Escape' && bare(input) && !editable ? 'list' : undefined;
}

/**
 * Mac'in uygulama menüsündeki "Kasayı kilitle" (⌘L; ana süreç LockSignalService.onShortcutLock ile iletir) kısayolun
 * kuralına uyar: açık pencerede kilitlemez. Menü çubuğu simgesinin "Kasayı kilitle"si, ekran kilidi ve uyku her zaman kilitler.
 */
export function menuLockAllowed(dialogOpen: boolean): boolean {
  return !dialogOpen;
}

/**
 * Kabuğun kısayolu: ⌘L / Ctrl+L kasayı her ekranda kilitler (Mac'te menünün "Kasayı kilitle"si de aynı tuştadır; ikisi
 * birden gelirse ikinci kilit bir şey yapmaz). Açık pencerede kilitlemez: kaydedilmemiş form sorusuz gitmesin (menünün
 * öğesi de: menuLockAllowed).
 */
export function shellShortcut(input: KeyInput, dialogOpen: boolean): 'lock' | undefined {
  if (!menuLockAllowed(dialogOpen) || input.altKey || input.shiftKey || !(input.metaKey || input.ctrlKey)) return undefined;
  return input.key.toLocaleLowerCase('en') === 'l' ? 'lock' : undefined;
}

type ModKey = '⌘' | 'Ctrl';

/** İpucundaki kısayol: Mac'te simgeler bitişik ve Apple'ın sırasıyla (⇧⌘C), diğerlerinde artıyla (Ctrl+Shift+C). */
export function shortcutLabel(modKey: ModKey, key: string, shift = false): string {
  const letter = key.toLocaleUpperCase('en');
  if (modKey === '⌘') return `${shift ? '⇧' : ''}⌘${letter}`;
  return [modKey, ...(shift ? ['Shift'] : []), letter].join('+');
}

/** `aria-keyshortcuts` değeri (ekran okuyucunun tuş adlarıyla). */
export function ariaShortcut(modKey: ModKey, key: string, shift = false): string {
  return [modKey === '⌘' ? 'Meta' : 'Control', ...(shift ? ['Shift'] : []), key.toLocaleUpperCase('en')].join('+');
}
