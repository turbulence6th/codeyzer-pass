import { parentOf } from './visibility';

/**
 * Sayfanın pencere katmanları (modal). Giriş formunu bir pencerede açan siteler (Metacritic) pencereyi dışarı tıklanınca,
 * basılınca ya da odak dışarı çıkınca kapatır: "dışarı"yı olayın hedefinin (ya da odağın) pencerenin ağacında olup
 * olmadığından anlar. Eklentinin kabı sayfanın en üst katmanında, pencerenin ağacının dışında durursa simgeye tıklamak
 * pencereyi kapatır (Metacritic'te Reka UI: belgede pointerdown, hedef pencerenin dışında). <dialog>.showModal()'da kabın
 * durduğu yer pencerenin altında kalır ve tıklanamaz (dışı etkisizdir). Bu yüzden alan bir penceredeyse kap pencerenin
 * içine konur (overlay.ts); sayfa tıklamayı da odağı da içeride sayar.
 */
const DIALOG = 'dialog, [role~="dialog" i], [role~="alertdialog" i], [aria-modal="true" i]';

/** Tarayıcı seçiciyi tanımıyorsa (:popover-open, :modal; testlerin happy-dom'u) eşleşmez. */
function matches(element: Element, selector: string): boolean {
  try {
    return element.matches(selector);
  } catch {
    return false;
  }
}

export interface Layer {
  /** Pencere öğesi: <dialog>, role=dialog, role=alertdialog, aria-modal=true ya da açık popover. */
  element: Element;
  /** Eklentinin kabının konduğu yer: pencerenin görünen kutusu (cardOf). */
  card: Element;
  /**
   * Pencere tarayıcının en üst katmanında (showModal, açık popover): dışındaki her şey altında çizilir, showModal'da
   * tıklanamaz da. Liste pencerenin dışına çıkarılamaz.
   */
  topLayer: boolean;
}

/** Öğenin içinde durduğu en yakın pencere öğesi (gölge köklerini de aşarak); yoksa undefined. */
function dialogOf(element: Element): Element | undefined {
  for (let node = parentOf(element); node; node = parentOf(node)) {
    if (matches(node, DIALOG) || (node.hasAttribute('popover') && matches(node, ':popover-open'))) return node;
  }
  return undefined;
}

/** Öğe ya da üstlerinden biri tarayıcının en üst katmanında mı (showModal ile açılan pencere, açık popover). */
export function inTopLayer(element: Element): boolean {
  for (let node: Element | null = element; node; node = parentOf(node)) {
    if (matches(node, ':modal') || matches(node, ':popover-open')) return true;
  }
  return false;
}

/**
 * Kabı taşıyamayacak öğe: gölge kökü olan öğe (açık ya da kapalı; kapalıyı içerik betiği chrome.dom'dan görür; eklenen
 * çocuk ancak bir yuvaya düşerse çizilir) ve etiket (içine tıklamak etiketin kutusunu da etkinleştirir).
 */
function unfit(element: Element): boolean {
  if (element.shadowRoot || element.localName === 'label') return true;
  const dom = (globalThis as { chrome?: { dom?: { openOrClosedShadowRoot?(element: HTMLElement): ShadowRoot | null } } }).chrome?.dom;
  return Boolean(element instanceof HTMLElement && dom?.openOrClosedShadowRoot?.(element));
}

/**
 * Pencerenin görünen kutusu: pencere öğesinden alana doğru inerken kutusu ne boş ne bütün sayfa kadar olan ilk öğe.
 * Çoğu kütüphanede pencere öğesinin kendisidir (Radix'in, Reka UI'ın içeriği, MUI'nin kâğıdı, <dialog>). Headless UI'da
 * role=dialog dıştaki boyutsuz kaptadır, dışarıyı içteki panel ölçer (Dialog.Panel; aradaki ortalama kapları bütün
 * sayfa kadar): kap paneldeyse ikisinin de içindedir. Kabı taşıyamayacak öğe atlanır (unfit); kutusu olan yoksa ilk
 * aday, aday yoksa undefined.
 */
function cardOf(element: Element, dialog: Element): Element | undefined {
  const path: Element[] = [];
  for (let node = parentOf(element); node && node !== dialog; node = parentOf(node)) path.push(node);
  const candidates = [dialog, ...path.reverse()].filter((node) => !unfit(node));
  for (const node of candidates) {
    const box = node.getBoundingClientRect();
    const empty = box.width < 1 || box.height < 1;
    const page = box.width >= innerWidth - 1 && box.height >= innerHeight - 1;
    if (!empty && !page) return node;
  }
  return candidates[0];
}

/** Öğenin penceresi (yoksa undefined: kap sayfanın en üst katmanında kalır). */
export function layerOf(element: Element): Layer | undefined {
  const dialog = dialogOf(element);
  if (!dialog) return undefined;
  const card = cardOf(element, dialog);
  return card ? { element: dialog, card, topLayer: inTopLayer(card) } : undefined;
}

/** Değeri "yok" demek olan hesaplanmış stil (tarayıcının tanımadığı özellik boş gelir). */
const unset = (value: string | undefined, none: string) => !value || value === none;

/**
 * Öğe ya da üstlerinden biri altındakileri bozarak çiziyor mu: saydamlık, süzgeç, arka plan süzgeci, karışım, maske,
 * kırpma yolu. IntersectionObserver v2 böyle bir zincirdeki listeyi görünür saymaz (liste tıklamayı almaz, H13);
 * hedefin üstünde bir şey olup olmadığına bakan hit testi bunları görmez.
 */
export function distorted(element: Element): boolean {
  for (let node: Element | null = element; node; node = parentOf(node)) {
    const style = getComputedStyle(node);
    const opacity = Number.parseFloat(style.opacity);
    if (Number.isFinite(opacity) && opacity < 1) return true;
    if (!unset(style.filter, 'none') || !unset(style.backdropFilter, 'none') || !unset(style.clipPath, 'none')) return true;
    if (!unset(style.mixBlendMode, 'normal') || !unset(style.maskImage, 'none')) return true;
  }
  return false;
}
