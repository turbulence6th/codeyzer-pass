/**
 * Sekmedeki çerçeveler. Giriş formu bir alt çerçevede olabilir: Apple'ın girişi idmsa.apple.com'un, Ubisoft'unki
 * connect.ubisoft.com'un çerçevesindedir. Çerçevenin adresi ve üstü Chrome'dan alınır (webNavigation), sayfanın
 * söylediğinden değil.
 */

/** Bir çerçevenin görünür alanındaki dikdörtgen (CSS pikseli). */
export interface FrameRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Ekranda bir bölge (CSS pikseli; sol, üst, sağ, alt kenar). */
export interface FrameArea {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Alt çerçevenin (0, 0) noktasının üst çerçevedeki yeri: iframe öğesinin içerik kutusu. visible: öğe üst çerçevede
 * görünür (contentScript/visibility.ts › isVisible: gizli, saydam, sıfır boyutlu, sayfa dışına itilmiş değil); area:
 * içerik kutusunun görünen bölgesi (pencere ve kaydırılan kutularla kırpılmış). İkisi çok adımlı girişin parola adımı
 * içindir (inceleme bulgusu H15); önceki sürümün içerik betiği göndermez.
 */
export interface FrameOffset {
  left: number;
  top: number;
  visible?: boolean;
  area?: FrameArea;
}

/** Arka plandan içerik betiğine (frameLocator.ts): alt çerçevenin üst çerçevedeki öğesini bulmak için. */
export type FrameCommand =
  | { type: 'CERCEVE_BEKLE'; token: string }
  | { type: 'CERCEVE_SELAM'; token: string }
  | { type: 'CERCEVE_KONUM'; token: string };

export interface FrameDeps {
  /** Çerçevenin üst çerçevesi (webNavigation.getFrame › parentFrameId); bilinmiyorsa undefined. */
  parentOf(tabId: number, frameId: number): Promise<number | undefined>;
  sendToFrame<T>(tabId: number, frameId: number, message: FrameCommand): Promise<T | undefined>;
  /** Tek seferlik işaret; testlerde sabit. */
  token?(): string;
}

/** İç içe çerçevelerde en çok bu kadar üste çıkılır. */
const MAX_DEPTH = 8;

const randomToken = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');

const isOffset = (value: unknown): value is FrameOffset =>
  Number.isFinite((value as FrameOffset | null)?.left) && Number.isFinite((value as FrameOffset | null)?.top);

const isArea = (value: unknown): value is FrameArea =>
  ['left', 'top', 'right', 'bottom'].every((side) => Number.isFinite((value as Record<string, unknown> | null)?.[side]));

/**
 * Alt çerçevedeki bir dikdörtgenin sekmenin en üst çerçevesindeki yeri ve orada görünüp görünmediği; yer bulunamazsa
 * undefined. Her basamakta üst çerçeve işareti beklemeye başlar, alt çerçeve işareti ona yollar, üst çerçeve öğenin yerini
 * verir (frameLocator.ts). Görünür: her basamakta çerçeve öğesi görünür ve dikdörtgenin ortası çerçevenin görünen
 * bölgesinde (H15).
 */
async function locateInTop(deps: FrameDeps, tabId: number, frameId: number, rect: FrameRect): Promise<{ rect: FrameRect; shown: boolean } | undefined> {
  let { left, top } = rect;
  let shown = true;
  let child = frameId;
  for (let depth = 0; child !== 0; depth++) {
    if (depth >= MAX_DEPTH) return undefined;
    const parent = await deps.parentOf(tabId, child).catch(() => undefined);
    if (parent === undefined || parent < 0) return undefined;
    const token = (deps.token ?? randomToken)();
    const ready = await deps.sendToFrame<{ ok?: boolean }>(tabId, parent, { type: 'CERCEVE_BEKLE', token }).catch(() => undefined);
    if (!ready?.ok) return undefined;
    await deps.sendToFrame(tabId, child, { type: 'CERCEVE_SELAM', token }).catch(() => undefined);
    const offset = await deps.sendToFrame<FrameOffset | null>(tabId, parent, { type: 'CERCEVE_KONUM', token }).catch(() => undefined);
    if (!isOffset(offset)) return undefined;
    left += offset.left;
    top += offset.top;
    const [x, y] = [left + rect.width / 2, top + rect.height / 2];
    const area = offset.area;
    if (offset.visible !== true || !isArea(area) || x < area.left || x >= area.right || y < area.top || y >= area.bottom) shown = false;
    child = parent;
  }
  return { rect: { left, top, width: rect.width, height: rect.height }, shown };
}

/** Alt çerçevedeki bir dikdörtgenin sekmenin en üst çerçevesindeki yeri; bulunamazsa undefined (alan içi liste). */
export async function rectInTop(deps: FrameDeps, tabId: number, frameId: number, rect: FrameRect): Promise<FrameRect | undefined> {
  return (await locateInTop(deps, tabId, frameId, rect))?.rect;
}

/**
 * Alt çerçevedeki dikdörtgen (parola kutusu) üst sayfada görünüyor mu (inceleme bulgusu H15): kutunun kendi belgesinde
 * görünür olması yetmez, çerçevenin kendisi de üst sayfalarda görünür olmalı (saydam, 1×1 piksel ya da sayfa dışına
 * itilmiş çerçevedeki kutuya yazılmaz). Yer bulunamazsa görünmüyor sayılır. En üst çerçevenin kutusu için true.
 */
export async function shownInTop(deps: FrameDeps, tabId: number, frameId: number, rect: FrameRect): Promise<boolean> {
  return (await locateInTop(deps, tabId, frameId, rect))?.shown === true;
}

export const isFrameRect = (value: unknown): value is FrameRect => {
  const rect = value as FrameRect | null;
  return (
    Number.isFinite(rect?.left) &&
    Number.isFinite(rect?.top) &&
    Number.isFinite(rect?.width) &&
    Number.isFinite(rect?.height) &&
    (rect as FrameRect).width >= 0 &&
    (rect as FrameRect).height >= 0
  );
};

export const isFrameId = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0;
