import { FRAME_NOTICE, type FrameNotice } from '../inline/frameNotice';

/** Eklentinin sayfaya koyduğu çerçevelerin (hesap listesi, kaydetme önerisi) ortak görünüşü. */
export const FRAME_CSS = `margin: 0; padding: 0; border: 0; border-radius: 12px; background: #16191E; color-scheme: dark;
  pointer-events: auto; box-shadow: 0 0 0 1px #2A2F37, 0 16px 40px rgb(0 0 0 / 0.45);`;

export type Overlay = ReturnType<typeof createOverlay>;

/** Çerçevenin sayfadaki kutusu (CSS pikseli; sayfanın ölçeği ve dönüşümleri dahil). */
export interface FrameBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Bundan küçük fark yer ya da boy değişikliği sayılmaz (küsuratlı konum, yuvarlama). */
const TOLERANCE = 1;

/** Çerçeve son ölçümden bu yana yer ya da boy değiştirdi mi. */
export function frameMoved(previous: FrameBox, next: FrameBox): boolean {
  const differs = (a: number, b: number) => Math.abs(a - b) > 0.5;
  if (differs(previous.left, next.left) || differs(previous.width, next.width)) return true;
  // Boyu yalnız eklenti değiştirir (verilenden farklı çizilen çerçeve gizlenir, frameScaleHolds): liste içeriği gelince
  // uzar, kutunun altındaysa üst, üstündeyse alt kenarı yerinde kalır. Bu taşıma sayılmaz: hesaplar gelir gelmez tıklayan
  // "Liste yeni açıldı ya da yer değiştirdi"ye takılıyordu (kullanıcı, 25 Aralık 2026, AppGallery girişi). Sayfa taşırsa iki
  // kenar da oynar
  return differs(previous.top, next.top) && differs(previous.top + previous.height, next.top + next.height);
}

/**
 * Çerçeve verilen boyunda mı çiziliyor. İçerik betiği çerçevenin enini ve boyunu piksel olarak verir; sayfa kökün ya da
 * kabuğun ölçeğini (zoom) değiştirir ya da dönüşümle (transform: scale) küçültürse çizilen kutu verilenden farklıdır.
 * IntersectionObserver v2 zoom'u görmez: küçültülmüş liste görünür sayılır, fark edilmeden tıklatılabilirdi (H13).
 * Boyu verilmemiş çerçeve (henüz yerleşmedi) denetlenmez.
 */
export function frameScaleHolds(box: Pick<FrameBox, 'width' | 'height'>, intended: { width: number; height: number }): boolean {
  if (!Number.isFinite(intended.width) || !Number.isFinite(intended.height)) return true;
  return Math.abs(box.width - intended.width) <= TOLERANCE && Math.abs(box.height - intended.height) <= TOLERANCE;
}

/** Kabuğun stili: kutusuz, sabit konumlu, en üstte; sayfanın stilleri işlemez (all: initial, satır içi !important). */
const HOST_STYLE =
  'all: initial !important; display: block !important; position: fixed !important; top: 0 !important; left: 0 !important; ' +
  'width: 0 !important; height: 0 !important; z-index: 2147483647 !important; pointer-events: none !important;';

/** Bir kap: kabuk (sayfadaki div), kapalı gölge kökü ve köke giren çerçeveleri yakalayan gözlemci. */
interface Shell {
  container: Element;
  host: HTMLElement;
  root: ShadowRoot;
  /** Başvurusu tutulur: happy-dom gözlemciyi zayıf tutar (TEST_STRATEJISI.md 9.2). */
  observer: MutationObserver;
}

/**
 * Eklentinin sayfaya koyduğu her şeyin (alan içi simge, hesap listesi, kaydetme önerisi) kabı: kapalı gölge köklü
 * sıradan bir div. Sayfa betikleri kökün içine ulaşamaz, sayfanın stilleri içeriyi etkilemez.
 * Kabuk özel öğe (adında tire olan öğe; önceden <codeyzer-pass>) değildir: sayfa adı önceden tanımlarsa öğe sayfanın
 * sınıfıyla kurulur ve kapalı kök sayfaya ElementInternals'tan açılır (inceleme bulgusu C14; Chrome'da sayfa liste
 * çerçevesinin adresinden sayfa kimliğini okudu). Sıradan div'i sayfa özelleştiremez. Kabukta eklentiyi ele veren işaret
 * yoktur. Sayfa öğeyi kaldırırsa ilk ihtiyaçta yeniden kurulur.
 *
 * Kap iki yerde olabilir (Kasım 2026, Metacritic):
 * - Sayfanın en üst katmanı: kök öğenin (html) son çocuğu. Kaydetme önerisi ile pencerede olmayan alanın simgesi ve
 *   listesi burada.
 * - Alanın penceresi (layer.ts): pencerenin görünen kutusunun ilk çocuğu. Sayfa pencereyi dışarı tıklanınca, basılınca
 *   ya da odak dışarı çıkınca kapatıyorsa simgeye tıklamak ve listeye geçen odak dışarı sayılmaz; <dialog>.showModal()
 *   ile tarayıcının en üst katmanına çıkan pencerenin dışı tıklanamaz. Kabuk hidden niteliklidir (kendi stili onu
 *   gösterir): sayfanın "gizli olmayan kardeşler" kuralları onu saymaz (Tailwind 3'ün space-y'si). İlk çocuktur: son
 *   çocuk olsaydı sayfanın son öğesi :last-child'ı yitirir, aradaki boşluk değişirdi (Tailwind 4'ün space-y'si, Bulma).
 *   Pencerenin dönüşümlü (transform) bir atası sabit konumun başlangıcı olur: köke yerleşen öğeler kabuğun yerini
 *   (origin) çıkarır.
 *
 * Köke giren her çerçeve tıklatma hilesine karşı izlenir (inceleme bulgusu H13; korumanın çerçevedeki yarısı
 * src/inline/ui.ts):
 * - Tab sırasında değildir (tabIndex -1): Tab'la gelinip Boşluk ya da Enter'la seçilemez; listeye klavyeyle kutudaki ↓
 *   ile geçilir (inline.ts).
 * - Her karede kutusu ölçülür: yer ya da boy değiştiyse çerçeveye haber verilir (frameNotice.ts › tasindi), tıklama
 *   kabul etmeden önceki bekleme baştan başlar. Sayfa kökü ya da kabuğu taşısa da (transform, stil) ölçüm görür.
 * - Çizilen boy verilen boydan farklıysa (sayfanın ölçeği ya da küçültmesi) çerçeve gösterilmez; ölçek düzelince döner.
 * Ölçüm sadece çerçeve açıkken sürer.
 */
export function createOverlay() {
  /** Kaplar, durdukları öğeye göre (en üst katman: kök öğe). */
  const shells = new Map<Element, Shell>();
  const sheets: string[] = [];
  /** İzlenen çerçeveler ve son kutuları. */
  const frames = new Map<HTMLIFrameElement, FrameBox | undefined>();
  /** Ölçeği tutmadığı için gizlenen çerçeveler. */
  const unscaled = new WeakSet<HTMLIFrameElement>();
  let measuring = 0;

  const styleOf = (css: string) => {
    const style = document.createElement('style');
    style.textContent = css;
    return style;
  };

  function notify(frame: HTMLIFrameElement, notice: FrameNotice): void {
    try {
      frame.contentWindow?.postMessage(notice, new URL(frame.src).origin);
    } catch {
      // Çerçeve henüz yüklenmedi ya da adresi yok: yüklenince bekleme zaten baştan başlar
    }
  }

  /** Çerçeve verilen boyunda çizilmiyorsa gizler, çizilince gösterir; çizilen kutuyu döner. */
  function scale(frame: HTMLIFrameElement): FrameBox {
    const rect = frame.getBoundingClientRect();
    const box = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    const holds = frameScaleHolds(box, { width: parseFloat(frame.style.width), height: parseFloat(frame.style.height) });
    if (holds === unscaled.has(frame)) {
      if (holds) {
        unscaled.delete(frame);
        frame.style.removeProperty('visibility');
      } else {
        unscaled.add(frame);
        frame.style.setProperty('visibility', 'hidden', 'important');
      }
    }
    return box;
  }

  function measure(): void {
    measuring = 0;
    for (const [frame, last] of frames) {
      if (!frame.isConnected) {
        frames.delete(frame);
        continue;
      }
      const box = scale(frame);
      if (last && frameMoved(last, box)) notify(frame, { [FRAME_NOTICE]: 'tasindi' });
      frames.set(frame, box);
    }
    if (frames.size > 0) measuring = requestAnimationFrame(measure);
  }

  function watch(frame: HTMLIFrameElement): void {
    frame.tabIndex = -1;
    if (frames.has(frame)) return;
    frames.set(frame, undefined);
    if (!measuring) measuring = requestAnimationFrame(measure);
  }

  const topContainer = () => document.documentElement;

  function shellOf(node: Node): Shell | undefined {
    const root = node.getRootNode();
    for (const shell of shells.values()) if (shell.root === root) return shell;
    return undefined;
  }

  function create(container: Element): Shell {
    const host = document.createElement('div');
    host.setAttribute('style', HOST_STYLE);
    const top = container === topContainer();
    if (!top) host.hidden = true;
    const root = host.attachShadow({ mode: 'closed' });
    root.append(...sheets.map(styleOf));
    // Köke eklenen çerçeveler (liste inline.ts'ten, kaydetme önerisi savePrompt.ts'ten) izlenir
    const observer = new MutationObserver((records) => {
      for (const record of records) for (const node of record.addedNodes) if (node instanceof HTMLIFrameElement) watch(node);
    });
    observer.observe(root, { childList: true });
    if (top) container.append(host);
    else container.prepend(host);
    return { container, host, root, observer };
  }

  /** Kabın kökü. container: alanın penceresindeki yer (layer.ts › Layer.card); verilmezse sayfanın en üst katmanı. */
  function root(container: Element = topContainer()): ShadowRoot {
    let shell = shells.get(container);
    if (!shell || shell.host.parentNode !== container) {
      // Sayfanın kaldırdığı kaplar unutulur
      for (const [key, each] of shells) {
        if (key === container || !each.host.isConnected) {
          each.observer.disconnect();
          shells.delete(key);
        }
      }
      shell = create(container);
      shells.set(container, shell);
    }
    return shell.root;
  }

  /** Penceredeki kap boşaldıysa (simge ve çerçeve gitti) sayfadan kaldırılır; en üst katmandaki kalır. */
  function release(root: Node): void {
    for (const [container, shell] of shells) {
      if (shell.root !== root) continue;
      if (container === topContainer() || Array.from(shell.root.children).some((child) => child.localName !== 'style')) return;
      shell.observer.disconnect();
      shell.host.remove();
      shells.delete(container);
      return;
    }
  }

  return {
    root,
    release,
    addStyle(css: string): void {
      sheets.push(css);
      for (const shell of shells.values()) shell.root.append(styleOf(css));
    },
    /** Öğe eklentinin kabı mı: sayfadan bakınca (elementFromPoint) eklentinin öğeleri kabın kendisi görünür. */
    isHost(element: Element): boolean {
      for (const shell of shells.values()) if (shell.host === element) return true;
      return false;
    },
    /** Kökteki öğenin kabı (sayfadan bakınca öğenin yerinde görünen div); kökte değilse undefined. */
    hostOf: (node: Node): HTMLElement | undefined => shellOf(node)?.host,
    /** Kökteki öğe sayfanın en üst katmanındaki kapta mı. */
    isTop: (node: Node): boolean => shellOf(node)?.container === topContainer(),
    /**
     * Kökteki sabit konumlu öğelerin başlangıcı (ekranda, CSS pikseli). Penceredeki kapta kabuğun yeri: pencerenin
     * dönüşümlü (transform) bir atası varsa sabit konum ona göredir, kabuk da onunla kayar. En üst katmandaki kap
     * sayfanın köşesindedir (0, 0): sayfa kabuğu kaydırırsa liste de kayar, tıklatma koruması bunu yakalar (H13).
     */
    origin(node: Node): { left: number; top: number } {
      const shell = shellOf(node);
      if (!shell || shell.container === topContainer()) return { left: 0, top: 0 };
      const rect = shell.host.getBoundingClientRect();
      return { left: rect.left, top: rect.top };
    },
    /**
     * Öğeyi başka bir kaba taşır (container verilmezse en üst katmana). Çerçeve, tarayıcı destekliyorsa (moveBefore,
     * Chrome 133) durumunu korur: liste yeniden yüklenmez. Boşalan kap kaldırılır.
     */
    move(element: Element, container: Element = topContainer()): void {
      const from = element.getRootNode();
      const to = root(container);
      if (from === to) return;
      const moveBefore = (to as unknown as { moveBefore?: (node: Node, child: Node | null) => void }).moveBefore;
      try {
        if (moveBefore) moveBefore.call(to, element, null);
        else to.append(element);
      } catch {
        to.append(element);
      }
      release(from);
    },
    /** Olay eklentinin kendi öğelerinden mi geldi (kapalı kökün dışından bakınca hedef kabın kendisidir). */
    contains(event: Event): boolean {
      const path = event.composedPath();
      for (const shell of shells.values()) if (path.includes(shell.host)) return true;
      return false;
    },
    /** Kökteki öğe şu an odakta mı (klavyeyle listeye geçilmiş). Sayfadan bakınca odak kabın kendisindedir. */
    focused(element: Element): boolean {
      const shell = shellOf(element);
      if (!shell) return false;
      let active = document.activeElement;
      while (active && active !== shell.host && active.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
      return active === shell.host && shell.root.activeElement === element;
    },
    /** Çerçeveyi hemen izlemeye alır (köke eklenen her çerçeve zaten alınır; gözlemci bir an sonra görür). */
    watch,
    /** Çerçevenin ölçek kuralını hemen uygular (yerleşimin hemen ardından, her karedeki ölçümü beklemeden). */
    scale,
  };
}

/**
 * Eklentinin dil dosyasından metin (public/_locales, tarayıcının dili; AGENTS.md 16.4). İçerik betiği her sayfaya girer:
 * uygulamanın kataloğu (src/i18n) ona yüklenmez, iki metni Chrome'un kendi çevirisinden gelir. Chrome yoksa (birim
 * testleri) ürünün adı.
 */
export function extensionMessage(name: 'inlineIcon' | 'saveFrame'): string {
  return globalThis.chrome?.i18n?.getMessage?.(name) || 'Codeyzer Pass';
}
