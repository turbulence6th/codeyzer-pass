import type { FrameCommand, FrameOffset } from '../background/frames';
import { isVisible, visibleArea } from './visibility';

/** Alt çerçevenin işareti en çok bu kadar beklenir. */
const WAIT_MS = 1000;
/** İşaretin sayfanın kendi mesajlarından ayrıldığı alan. */
const MARK = 'codeyzerPassCerceve';

/**
 * Alt çerçevedeki alanın yerini üst çerçeveye taşımak için: üst çerçevenin içerik betiği alt çerçevenin hangi iframe
 * öğesi olduğunu bilmez (Chrome çerçeve numarasını öğeyle eşleştirmez, alt çerçeve başka kökenden olabilir). Arka plan
 * tek seferlik bir işaret üretir; alt çerçeve onu üst çerçeveye postMessage ile yollar, üst çerçeve mesajın geldiği
 * pencereden (event.source) öğeyi bulur ve içerik kutusunun yerini verir.
 * İşareti sayfa da görür ama işe yaramaz: sadece listenin yerini belirler; liste ve doldurma istekleri çerçeve
 * numarası ve sayfa kimliğiyle gider, tıklatma koruması listenin kendisindedir.
 */
export function createFrameLocator() {
  const waiting = new Map<string, Promise<MessageEventSource | null>>();
  const resolvers = new Map<string, (source: MessageEventSource | null) => void>();

  /**
   * Dinleyici sadece bir işaret beklenirken kayıtlıdır (inceleme bulgusu C13): mesajın verisi içerik betiğinin dünyasında
   * okununca orada ayrıca çözülür. Önceden her çerçevede kalıcıydı; sayfanın her postMessage'ı (oynatıcılar, reklamlar,
   * analitik; büyük veriler de) iki kez çözülüyordu.
   */
  function onMessage(event: MessageEvent): void {
    const token = (event.data as Record<string, unknown> | null)?.[MARK];
    if (typeof token === 'string') settle(token, event.source);
  }

  function settle(token: string, source: MessageEventSource | null): void {
    const resolve = resolvers.get(token);
    if (!resolve) return;
    resolvers.delete(token);
    if (resolvers.size === 0) removeEventListener('message', onMessage, true);
    resolve(source);
  }

  function expect(token: string): void {
    if (waiting.has(token)) return;
    waiting.set(
      token,
      new Promise((resolve) => {
        if (resolvers.size === 0) addEventListener('message', onMessage, true);
        resolvers.set(token, resolve);
        setTimeout(() => settle(token, null), WAIT_MS);
      }),
    );
    setTimeout(() => waiting.delete(token), WAIT_MS * 2);
  }

  async function locate(token: string): Promise<FrameOffset | null> {
    const source = await waiting.get(token);
    waiting.delete(token);
    if (!source) return null;
    const element = frameElementOf(source);
    if (!element) return null;
    // İçerik kutusu: alt çerçevenin (0, 0) noktası öğenin kenarlığının ve iç boşluğunun içindedir
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const left = rect.left + (parseFloat(style.borderLeftWidth) || 0) + (parseFloat(style.paddingLeft) || 0);
    const top = rect.top + (parseFloat(style.borderTopWidth) || 0) + (parseFloat(style.paddingTop) || 0);
    const right = rect.right - (parseFloat(style.borderRightWidth) || 0) - (parseFloat(style.paddingRight) || 0);
    const bottom = rect.bottom - (parseFloat(style.borderBottomWidth) || 0) - (parseFloat(style.paddingBottom) || 0);
    // Çok adımlı girişin parola adımı: çerçevenin kendisi görünür mü, içeriğinin hangi bölgesi görünüyor (H15)
    const area = visibleArea(element);
    return {
      left,
      top,
      visible: isVisible(element),
      area: { left: Math.max(area.left, left), top: Math.max(area.top, top), right: Math.min(area.right, right), bottom: Math.min(area.bottom, bottom) },
    };
  }

  return {
    /** Arka plandan gelen çerçeve komutu; tanınırsa cevabı (ya da cevabın sözü), tanınmazsa undefined. */
    handle(message: unknown): { ok: boolean } | Promise<FrameOffset | null> | undefined {
      const command = message as FrameCommand | null;
      if (typeof command?.token !== 'string') return undefined;
      switch (command.type) {
        case 'CERCEVE_BEKLE':
          expect(command.token);
          return { ok: true };
        case 'CERCEVE_SELAM':
          if (window.parent === window) return { ok: false };
          window.parent.postMessage({ [MARK]: command.token }, '*');
          return { ok: true };
        case 'CERCEVE_KONUM':
          return locate(command.token);
        default:
          return undefined;
      }
    },
  };
}

/** Penceresi verilen çerçeve öğesi; açık gölge köklerinin içine de bakılır. */
function frameElementOf(source: MessageEventSource): HTMLIFrameElement | HTMLFrameElement | undefined {
  const roots: (Document | ShadowRoot)[] = [document];
  while (roots.length > 0) {
    const root = roots.shift() as Document | ShadowRoot;
    for (const frame of root.querySelectorAll<HTMLIFrameElement | HTMLFrameElement>('iframe, frame')) {
      if (frame.contentWindow === source) return frame;
    }
    for (const element of root.querySelectorAll('*')) {
      if (element.shadowRoot) roots.push(element.shadowRoot);
    }
  }
  return undefined;
}
