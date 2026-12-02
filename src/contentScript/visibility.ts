/** Bunun altındaki kutular görünmez sayılır: gerçek giriş alanları birkaç pikselden büyüktür, tuzaklar 0–1 piksel. */
const MIN_SIZE = 4;

type CheckVisibility = (options?: Record<string, boolean>) => boolean;

/** Gölge kökü sınırını da geçen üst öğe: gölge ağacının en üstündeki öğenin üstü, ağacın sahibidir. */
export function parentOf(element: Element): Element | null {
  if (element.parentElement) return element.parentElement;
  const parent = element.parentNode;
  return parent instanceof ShadowRoot ? parent.host : null;
}

/**
 * Alan kullanıcıya gerçekten görünüyor mu. Görünmeyen alanlar doldurulmaz: siteler (ve kötü niyetli sayfalar)
 * gizli, saydam, sıfır boyutlu, sayfa dışına itilmiş ya da sıfır boyutlu bir kutuda kırpılmış tuzak alanlar koyar.
 * offsetParent bunların çoğunu görmez (sadece display: none'u yakalar).
 */
export function isVisible(element: HTMLElement): boolean {
  if (!element.isConnected) return false;
  if (element instanceof HTMLInputElement && element.type === 'hidden') return false;

  // display: none, visibility: hidden, content-visibility ve opacity: 0 (öğe ya da üstlerinden biri)
  const checkVisibility = (element as HTMLElement & { checkVisibility?: CheckVisibility }).checkVisibility;
  if (
    checkVisibility &&
    !checkVisibility.call(element, { opacityProperty: true, visibilityProperty: true, checkOpacity: true, checkVisibilityCSS: true })
  ) {
    return false;
  }

  const rect = element.getBoundingClientRect();
  if (rect.width < MIN_SIZE || rect.height < MIN_SIZE) return false;

  // left: -9999px gibi sayfanın soluna ya da üstüne itilmiş alanlar
  const view = element.ownerDocument.defaultView;
  if (view && (rect.right + view.scrollX <= 0 || rect.bottom + view.scrollY <= 0)) return false;

  // Taşanı kırpan sıfır boyutlu bir kutunun içindeki alan görünmez
  for (let parent = parentOf(element); parent; parent = parentOf(parent)) {
    const style = getComputedStyle(parent);
    if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
    const box = parent.getBoundingClientRect();
    if (box.width < MIN_SIZE || box.height < MIN_SIZE) return false;
  }
  return true;
}

/** Taşanı kırpan değerler (visible ve tanımsız kırpmaz). */
const CLIPPING = new Set(['hidden', 'auto', 'scroll', 'clip', 'overlay']);

export interface ScreenArea {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Öğenin ekranda görünebileceği bölge: pencere ile taşanı kırpan (kaydırılan) kutuların kesişimi. Kutunun dışına
 * kaymış alanın yeri sayfada başka bir şeydir.
 */
export function visibleArea(element: Element): ScreenArea {
  const view = element.ownerDocument.defaultView;
  const area: ScreenArea = { left: 0, top: 0, right: view?.innerWidth ?? 0, bottom: view?.innerHeight ?? 0 };
  for (let parent = parentOf(element); parent; parent = parentOf(parent)) {
    const style = getComputedStyle(parent);
    // display: contents kutusuzdur, kırpmaz
    if (style.display !== 'contents' && (CLIPPING.has(style.overflowX) || CLIPPING.has(style.overflowY))) {
      const box = parent.getBoundingClientRect();
      area.left = Math.max(area.left, box.left);
      area.top = Math.max(area.top, box.top);
      area.right = Math.min(area.right, box.right);
      area.bottom = Math.min(area.bottom, box.bottom);
    }
    // Sabit konumlu öğeyi üstlerindeki kutular kırpmaz
    if (style.position === 'fixed') break;
  }
  return area;
}

/** Noktada en üstte çizilen öğe; açık gölge köklerinin içine iner. skip: atlanacaklar (eklentinin kendi kabı). */
export function topElementAt(x: number, y: number, skip: (element: Element) => boolean = () => false): Element | undefined {
  let scope: Document | ShadowRoot = document;
  let hit: Element | undefined;
  for (let depth = 0; depth < 16; depth++) {
    const next: Element | undefined = scope.elementsFromPoint?.(x, y).find((element) => !skip(element));
    if (!next || next === hit) break;
    hit = next;
    if (!next.shadowRoot) break;
    scope = next.shadowRoot;
  }
  return hit;
}

/**
 * Hedefin bu noktası sitenin sabit katmanlarından biri (position: fixed ya da sticky: üst başlık, alt çubuk, çerez
 * uyarısı) tarafından örtülüyor mu. Noktadaki öğe hedefle aynı kutudansa (etiket, parolayı göster düğmesi) örtmüyor
 * sayılır: alanın kendi parçasıdır.
 */
export function coveredAt(target: Element, x: number, y: number, skip: (element: Element) => boolean): boolean {
  const hit = topElementAt(x, y, skip);
  if (!hit || hit === target) return false;
  const ancestors = new Set<Element>();
  for (let parent: Element | null = target; parent; parent = parentOf(parent)) ancestors.add(parent);
  for (let element: Element | null = hit; element; element = parentOf(element)) {
    if (ancestors.has(element)) return false;
    const position = getComputedStyle(element).position;
    if (position === 'fixed' || position === 'sticky') return true;
  }
  return false;
}
