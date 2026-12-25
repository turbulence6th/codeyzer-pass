import type { FrameRect } from '../background/frames';
import type { InlineMode, InlinePageCommand, InlineSummary, ListOwner } from '../background/inline';
import { BRAND_TILE } from '../inline/brandMark';
import { FRAME_NOTICE, type FrameNotice } from '../inline/frameNotice';
import { listHash } from '../inline/hash';
import { formTargets, inlineFieldOf, type FindOptions, type InlineField } from './fields';
import { fillInProgress } from './fill';
import { distorted, layerOf, type Layer } from './layer';
import { extensionMessage, FRAME_CSS, type FrameBox, type Overlay } from './overlay';
import { coveredAt, topElementAt, visibleArea } from './visibility';

/** Simgenin boyu (px): kutunun yüksekliğinin ICON_RATIO'su, bu iki sınırın arasında (iconSize). */
const ICON_MIN = 20;
const ICON_MAX = 24;
const ICON_RATIO = 0.55;
/** Simgenin kutunun sağ kenarından uzaklığı (px). */
const ICON_INSET = 8;
/** Bundan dar alana simge konmaz: yazının üstüne biner. */
const MIN_FIELD_WIDTH = 80;
const FRAME_MIN_WIDTH = 300;
const FRAME_MAX_WIDTH = 380;
const FRAME_MIN_HEIGHT = 56;
const FRAME_MAX_HEIGHT = 340;
const GAP = 6;
/** Açılışta odaklı alan henüz görünmüyorsa (açılış animasyonu) bu aralıkla birkaç kez yeniden bakılır. */
const AUTOFOCUS_RETRY_MS = 400;
const AUTOFOCUS_RETRIES = 4;


type Found = InlineField;

/** Simgenin boyu kutunun yüksekliğine göre: %55'i, en az 20 en çok 24 px (32 px kutuda 20, 40'ta 22, 48 ve üstünde 24). */
export function iconSize(fieldHeight: number): number {
  return Math.min(ICON_MAX, Math.max(ICON_MIN, Math.round(fieldHeight * ICON_RATIO)));
}

// Simgenin boyu kutuya göre satır içinde verilir (position); köşesi karonunki gibi (15,5 / 64)
const STYLE = `
  .simge { position: fixed; display: none; width: ${ICON_MIN}px; height: ${ICON_MIN}px; margin: 0; padding: 0;
    border: 0; border-radius: 24.2%; background: transparent; cursor: pointer; pointer-events: auto;
    box-shadow: 0 1px 2px rgb(0 0 0 / 0.25); }
  .simge.gorunur { display: block; }
  .simge svg { display: block; width: 100%; height: 100%; }
  .liste { position: fixed; display: block; ${FRAME_CSS} }
  .liste.gizli { visibility: hidden; }
`;

/** Alt çerçevede: liste bu çerçevede değil, sekmenin en üst çerçevesinde açılır (arka plan üzerinden). */
export interface RemoteList {
  /** Alanın bu çerçevedeki yeriyle listeyi açtırır; açılamadıysa false. */
  open(rect: FrameRect, mode: InlineMode): Promise<boolean>;
  close(): void;
  /** Kullanıcı kutuda ↓'a bastı, liste açık: üst sayfadaki listeye klavyeyle geçilir. */
  keyboard(): void;
}

export interface InlineOptions {
  overlay: Overlay;
  pageId: string;
  /** Liste çerçevesinin adresi (chrome.runtime.getURL('inline.html')). */
  frameUrl: string;
  /**
   * Arka plana sorar: bu sitede hesap var mı. Hesapların kendisi içerik betiğine gelmez. targets: kutunun formunun başka
   * kökenlere giden hedefleri (formTargets); form başka siteye gönderiyorsa liste kendiliğinden açılmaz (H14).
   */
  summary(targets: string[]): Promise<InlineSummary | undefined>;
  /** false ise liste kendiliğinden açılmaz (çok adımlı girişin parolası birazdan kendiliğinden yazılacak). */
  canAutoOpen?(): boolean;
  /** Alt çerçevede verilir; en üst çerçevede liste bu belgede açılır. */
  remote?: RemoteList;
  /**
   * En üst çerçevede: bir alt çerçevenin alanı için açılan liste kapandı (alt çerçeve durumunu bilsin). focus: odak
   * listedeydi (klavyeyle geçilmişti), kutuya dönsün.
   */
  onHostedClosed?(owner: ListOwner, focus: boolean): void;
  findOptions?: FindOptions;
  /** Olay kullanıcıdan mı; testlerde happy-dom'un olayları güvenilir sayılmadığı için değiştirilir. */
  isTrusted?(event: Event): boolean;
  /** Listenin klavye anahtarı (hash.ts); testlerde sabit. */
  newKey?(): string;
  /**
   * Penceredeki liste verilen kutuda, olduğu gibi ve en üstte çiziliyor mu (listShownAt). Testlerde değiştirilir:
   * happy-dom'da sayfa düzeni yoktur.
   */
  listShown?(frame: HTMLIFrameElement, box: FrameBox): boolean;
}

/** Listenin köşe yuvarlaklığının (FRAME_CSS, 12 px) içinde kalan denetim payı. */
const PROBE_INSET = 14;

/**
 * Penceredeki liste verilen kutuda olduğu gibi ve en üstte çiziliyor mu: çizilen kutu verilenle aynı (sabit konumun
 * başlangıcı doğru hesaplandı, ölçek tutuyor), kabın atalarında saydamlık ya da süzgeç yok (layer.ts › distorted) ve
 * kutunun içinden dokuz noktada en üstteki öğe eklentinin kabı (pencerenin taşanı kesen kutusu kesmiyor, sayfanın başka
 * bir katmanı örtmüyor). Pencerenin dışında kalan noktalara bakılmaz: pencere her katmanı aynı keser. Liste bunlardan
 * birini sağlamazsa tıklamayı almaz (IntersectionObserver v2, H13): içerik betiği onu başka yere koyar.
 */
export function listShownAt(overlay: Overlay, frame: HTMLIFrameElement, intended: FrameBox): boolean {
  const box = overlay.scale(frame);
  if (
    Math.abs(box.left - intended.left) > 1 ||
    Math.abs(box.top - intended.top) > 1 ||
    Math.abs(box.width - intended.width) > 1 ||
    Math.abs(box.height - intended.height) > 1
  ) {
    return false;
  }
  const host = overlay.hostOf(frame);
  if (!host || distorted(host)) return false;
  const xs = [box.left + PROBE_INSET, box.left + box.width / 2, box.left + box.width - PROBE_INSET];
  const ys = [box.top + PROBE_INSET, box.top + box.height / 2, box.top + box.height - PROBE_INSET];
  for (const y of ys) {
    for (const x of xs) {
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
      if (topElementAt(x, y) !== host) return false;
    }
  }
  return true;
}

/** Her liste için yeni klavye anahtarı (128 bit, onaltılık). */
const randomKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');

const rectOf = (rect: DOMRect): FrameRect => ({ left: rect.left, top: rect.top, width: rect.width, height: rect.height });
const moved = (a: FrameRect, b: FrameRect) => Math.abs(a.left - b.left) > 1 || Math.abs(a.top - b.top) > 1;

/** Gölge köklerinin içine inerek odaktaki öğe. */
export function deepActiveElement(): Element | null {
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active;
}

/**
 * Alan içi doldurma, sayfa tarafı. Giriş alanına odaklanınca alanın içinde Codeyzer simgesi görünür; sitede kayıtlı
 * hesap varsa ve alan boşsa liste kullanıcı kutuya tıklayınca ya da kutuda bir tuşa basınca bir kez kendiliğinden
 * açılır, sonra simgeye tıklayınca ya da aşağı okla. Sayfanın odaklaması (focus(), autofocus) listeyi açtırmaz:
 * sitede betik çalıştırabilen sayfa listeyi açtırıp kullanıcının tıklamak üzere olduğu yere taşıyabilirdi (inceleme
 * bulgusu H13). Doğrulama kodu alanında liste kodu olan hesapları gösterir ve seçilen hesabın o anki kodunu yazar.
 * Liste eklentinin kendi sayfasıdır (inline.html) ve bir çerçevede açılır: sayfa içini okuyamaz, tıklatamaz.
 * Simge ve çerçeve eklentinin kapalı gölge kökündedir (overlay); sayfa betikleri içlerine ulaşamaz. Liste açıkken
 * kutuda ↓ odağı listeye geçirir (çerçeve Tab sırasında değildir); Escape ve Tab listeden kutuya döner.
 * Alan bir alt çerçevedeyse simge orada, liste sekmenin en üst çerçevesinde açılır (alt çerçeve küçük olabilir):
 * alanın yeri arka plan üzerinden üst çerçeveye taşınır. Üst çerçeve sayfası kaydırılınca o liste kapanır.
 * Alan bir penceredeyse (modal; layer.ts) simge ve liste pencerenin içindeki kaptadır (overlay.ts): sayfa simgeye
 * tıklamayı ve listeye geçen odağı pencerenin içinde sayar, pencere kapanmaz (Metacritic). Liste pencerede kesilmeden ve
 * örtülmeden çizilemiyorsa (listShownAt) bir üst kaba geçer: pencere tarayıcının en üst katmanında değilse sayfanın en
 * üst katmanına, bugünkü gibi.
 */
export function createInline(options: InlineOptions) {
  const { overlay } = options;
  const trusted = options.isTrusted ?? ((event: Event) => event.isTrusted);
  const newKey = options.newKey ?? randomKey;
  const listShown = options.listShown ?? ((target: HTMLIFrameElement, box: FrameBox) => listShownAt(overlay, target, box));
  overlay.addStyle(STYLE);
  let icon: HTMLButtonElement | undefined;
  /** Bu belgedeki liste çerçevesi: bu belgenin alanı ya da (en üst çerçevede) bir alt çerçevenin alanı için. */
  let frame: HTMLIFrameElement | undefined;
  /** frame'in klavye anahtarı: kutuda ↓'a basılınca listeye bununla haber verilir. */
  let frameKey: string | undefined;
  /**
   * frame bir alt çerçevenin alanı için açıldıysa: o alan, alanın bu belgedeki yeri ve alt çerçevenin bu belgede durduğu
   * pencere (çerçeve öğesi bir penceredeyse liste de oraya açılır).
   */
  let hosted: { owner: ListOwner; rect: FrameRect; layer?: Layer } | undefined;
  /** Alt çerçevede: liste en üst çerçevede açık; açıldığı andaki alanın yeri. */
  let remote: FrameRect | undefined;
  let field: HTMLInputElement | undefined;
  /** field'ın penceresi (modal); yoksa simge ve liste sayfanın en üst katmanında. */
  let layer: Layer | undefined;
  /** field'la birlikte kendiliğinden açılma hakkını kullanan kutular (her hanesi ayrı kutu olan kod alanı). */
  let group: HTMLInputElement[] = [];
  let mode: InlineMode = 'giris';
  /**
   * Alan giriş olduğu kesin olmayan tek kullanıcı adı kutusu (LoginFields.unconfirmed) ve sitede hesabı olduğu henüz
   * bilinmiyor: simge gösterilmez, liste açılmaz. Kullanıcının kutudaki eylemiyle sorulan özette hesap varsa ya da kasa
   * kilitliyse kalkar.
   */
  let withheld = false;
  /**
   * Simgesi kullanıcının eylemiyle çıkan kesin olmayan kutular: sitede hesabı olduğu özetle görüldü ya da kasa kilitliyken
   * kullanıcı kutuya bastı. Odak gidip gelince simge yine çıkar (özet kutu başına bir kez sorulur).
   */
  const confirmedByUser = new WeakSet<HTMLInputElement>();
  let frameHeight = FRAME_MIN_HEIGHT;
  let positionScheduled = false;
  const autoOpened = new WeakSet<HTMLInputElement>();
  /** Kullanıcının şu an bastığı kutu (gerçek pointerdown ya da mousedown); basışın odağı aynı görevde gelir. */
  let pressed: HTMLInputElement | undefined;

  /** Simge konacak alan ve kipi (fields.ts › inlineFieldOf). */
  function modeOf(input: HTMLInputElement): Found | undefined {
    return inlineFieldOf(input, options.findOptions);
  }

  /** Simge alanın kabında (penceredeyse pencerenin içinde); başka kaptaysa oraya geçer, boşalan kap kalkar. */
  function ensureIcon(): void {
    const root = overlay.root(layer?.card);
    if (icon?.isConnected && icon.getRootNode() === root) return;
    const previous = icon?.getRootNode();
    if (!icon) {
      icon = document.createElement('button');
      icon.type = 'button';
      icon.className = 'simge';
      icon.tabIndex = -1;
      icon.setAttribute('aria-label', extensionMessage('inlineIcon'));
      icon.innerHTML = BRAND_TILE;
      // Simgeye basınca odak alanda kalsın
      icon.addEventListener('mousedown', (event) => event.preventDefault());
      // Sayfanın betikle ürettiği tıklama listeyi açıp kapatamaz (kök sayfaya açılsa da; inceleme bulgusu C14)
      icon.addEventListener('click', (event) => {
        if (!trusted(event)) return;
        if (listOpen()) closeList();
        else openList();
      });
    }
    root.append(icon);
    if (previous && previous !== root) overlay.release(previous);
  }

  /** Penceredeki simge sayfanın ağacında boş durmasın: alan bırakılınca kaptan çıkar (kap boşalınca kalkar). */
  function dropIcon(): void {
    if (!icon) return;
    icon.classList.remove('gorunur');
    if (!icon.isConnected || overlay.isTop(icon)) return;
    const root = icon.getRootNode();
    icon.remove();
    overlay.release(root);
  }

  const listOpen = () => Boolean((frame?.isConnected && !hosted) || remote);

  /**
   * Liste alanın altında, sığmıyorsa üstünde; hangisi olduğu döner. Penceredeki liste o yerde kesilmeden ve örtülmeden
   * çizilmiyorsa (listShown) öbür yan denenir; ikisinde de çizilmiyorsa liste bir üst kaba geçer (nextContainer).
   */
  function placeFrame(rect: FrameRect, owner: Layer | undefined): 'alt' | 'ust' {
    if (!frame) return 'alt';
    const list = frame;
    // Tam piksel: ayrı süreçte çizilen çerçeve küsuratlı konumda bulanık ve dikişli görünür
    const width = Math.round(Math.min(Math.max(rect.width, FRAME_MIN_WIDTH), FRAME_MAX_WIDTH, innerWidth - 16));
    const left = Math.round(Math.max(8, Math.min(rect.left, innerWidth - width - 8)));
    const below = Math.round(rect.top + rect.height + GAP);
    const above = Math.round(rect.top - GAP - frameHeight);
    const preferred = below + frameHeight > innerHeight - 8 && above >= 8 ? 'ust' : 'alt';
    // Kökteki sabit konum kabın başlangıcına göredir (dönüşümlü pencerede sayfanın köşesi değil)
    const put = (side: 'alt' | 'ust'): FrameBox => {
      const box = { left, top: side === 'ust' ? above : below, width, height: frameHeight };
      const origin = overlay.origin(list);
      list.style.left = `${box.left - origin.left}px`;
      list.style.top = `${box.top - origin.top}px`;
      list.style.width = `${width}px`;
      list.style.height = `${frameHeight}px`;
      return box;
    };
    if (!overlay.isTop(list)) {
      // Gizlenmiş liste denetlenemez: çağıran gizliliği yerleşimden sonra yeniden belirler
      list.classList.remove('gizli');
      for (const side of preferred === 'alt' ? (['alt', 'ust'] as const) : (['ust', 'alt'] as const)) {
        if (listShown(list, put(side))) return side;
      }
      const next = nextContainer(list, owner);
      if (next !== undefined) {
        overlay.move(list, next ?? undefined);
        return placeFrame(rect, owner);
      }
    }
    put(preferred);
    return preferred;
  }

  /**
   * Penceredeki listenin çizilemediği kaptan sonra denenecek kap: pencere tarayıcının en üst katmanındaysa pencere
   * öğesinin kendisi (görünen kutusundan başkaysa; dışarısı onun altında kalır), değilse sayfanın en üst katmanı (null).
   * Denenecek kap kalmadıysa undefined.
   */
  function nextContainer(list: HTMLIFrameElement, owner: Layer | undefined): Element | null | undefined {
    if (!owner) return null;
    if (!owner.topLayer) return null;
    const container = overlay.hostOf(list)?.parentElement;
    return container === owner.card && owner.element !== owner.card ? owner.element : undefined;
  }

  /** Alanın penceresi değiştiyse (sayfa formu pencereye taşıdı, pencere kapanıp açıldı) simge yeni kaba geçer. */
  function syncLayer(input: HTMLInputElement): void {
    const current = layerOf(input);
    if (current?.card !== layer?.card) {
      if (frame && !hosted) closeList();
      layer = current;
    }
    ensureIcon();
  }

  /**
   * Alanın bu noktası kullanıcıya görünüyor mu. Simge ve liste kaplarının (sayfanın ya da pencerenin) en üstündedir:
   * alan sitenin sabit başlığının altına girince ya da kaydırılan bir kutunun dışına kayınca onların üstünde çizilmesinler.
   */
  function seen(input: HTMLInputElement, area: ReturnType<typeof visibleArea>, x: number, y: number): boolean {
    if (x < area.left || x >= area.right || y < area.top || y >= area.bottom) return false;
    return !coveredAt(input, x, y, (element) => overlay.isHost(element));
  }

  function position(): void {
    positionScheduled = false;
    if (hosted) placeFrame(hosted.rect, hosted.layer);
    if (!field) return;
    if (!field.isConnected) {
      close();
      return;
    }
    syncLayer(field);
    const rect = field.getBoundingClientRect();
    const area = visibleArea(field);
    if (icon) {
      // Boyu kutuya göre; kutunun sağında, dikeyde ortada
      const size = iconSize(rect.height);
      const left = Math.round(rect.right - size - ICON_INSET);
      const top = Math.round(rect.top + (rect.height - size) / 2);
      const fits = rect.width >= MIN_FIELD_WIDTH && rect.height >= size;
      // Simge ancak dört köşesi de görünürken: yarısı başlığın altındaki simge başlığın üstüne taşardı
      const [near, far] = [2, size - 2];
      const corners = [[left + near, top + near], [left + far, top + near], [left + near, top + far], [left + far, top + far]];
      icon.classList.toggle('gorunur', !withheld && fits && corners.every(([x, y]) => seen(field!, area, x, y)));
      // Kökteki sabit konum kabın başlangıcına göredir (dönüşümlü pencerede sayfanın köşesi değil)
      const origin = overlay.origin(icon);
      icon.style.left = `${left - origin.left}px`;
      icon.style.top = `${top - origin.top}px`;
      icon.style.width = `${size}px`;
      icon.style.height = `${size}px`;
    }
    if (frame && !hosted) {
      // Liste alanın bitiştiği kenarına bağlıdır: o kenar görünmüyorsa liste de görünmez (kapanmaz, alan dönünce döner)
      const side = placeFrame(rectOf(rect), layer);
      const edge = side === 'alt' ? rect.bottom - 2 : rect.top + 2;
      frame.classList.toggle('gizli', !seen(field, area, rect.left + rect.width / 2, edge));
    }
    // Üst çerçevedeki liste alanı izleyemez: alan kaydıysa kapanır
    if (remote && moved(rectOf(rect), remote)) closeList();
  }

  function schedulePosition(): void {
    if (!field || positionScheduled) return;
    positionScheduled = true;
    requestAnimationFrame(position);
  }

  /**
   * Simge alana (penceredeyse pencerenin içindeki kaba, position › syncLayer) bağlanır; liste ancak kullanıcının
   * kutudaki eylemiyle kendiliğinden açılır (gesture).
   */
  function attach(input: HTMLInputElement, found: Found): void {
    if (field !== input || mode !== found.mode) closeList();
    field = input;
    group = found.group;
    mode = found.mode;
    withheld = found.unconfirmed === true && !confirmedByUser.has(input);
    position();
  }

  /**
   * Kullanıcı kutuya bastı ya da kutuda bir tuşa bastı (gerçek olay): sitede hesap varsa ve alan boşsa liste bir kez
   * kendiliğinden açılır. Odak eklentinin kendi doldurmasındansa hesap zaten seçildi: özet sorulmaz (C11). Alan da
   * işaretlenmez: doldurma yazamadıysa (kilitli kutu) kullanıcının sonraki eyleminde liste yine bir kez açılabilsin.
   */
  function gesture(input: HTMLInputElement): void {
    if (field !== input || input.value || autoOpened.has(input) || fillInProgress()) return;
    // Hane kutularında liste grup başına bir kez açılır: elle yazarken her kutuda yeniden açılmasın
    group.forEach((each) => autoOpened.add(each));
    autoOpened.add(input);
    void options.summary(formTargets(input.form)).then((summary) => {
      if (field === input && withheld && summary?.state === 'acik' && summary.count > 0) {
        confirmedByUser.add(input);
        withheld = false;
        position();
      }
      // Kasa kilitli: hesap olup olmadığı bilinmez, kullanıcı kutuya bastı: simge çıkar (basınca "Kilidi aç"); liste
      // kendiliğinden açılmaz. Kutu sayfa boyunca hatırlanır: odak gidip gelince simge yine çıkar
      if (field === input && withheld && summary?.state === 'kilitli') {
        confirmedByUser.add(input);
        withheld = false;
        position();
      }
      // Bu arada kullanıcı yazmaya başladıysa liste açılmaz
      if (field !== input || withheld || listOpen() || input.value || deepActiveElement() !== input) return;
      if (options.canAutoOpen && !options.canAutoOpen()) return;
      if (summary?.state === 'acik' && (mode === 'kod' ? summary.codes : summary.count) > 0) openList();
    });
  }

  /** Listeyi açar; container: alanın penceresindeki kap (verilmezse sayfanın en üst katmanı). */
  function showFrame(owner: ListOwner, listMode: InlineMode, container: Element | undefined): void {
    frame = document.createElement('iframe');
    frame.className = 'liste';
    frame.title = 'Codeyzer Pass';
    frameKey = newKey();
    frame.src = `${options.frameUrl}#${listHash({ pageId: owner.pageId, mode: listMode, frameId: owner.frameId, key: frameKey })}`;
    frameHeight = FRAME_MIN_HEIGHT;
    overlay.root(container).append(frame);
    overlay.watch(frame);
    position();
  }

  /**
   * Alt çerçevenin alanı için açılan listenin penceresi: alanın bu belgedeki yerinde en üstteki öğe alanın çerçevesidir
   * (iframe); o çerçeve bir penceredeyse (<dialog>.showModal() içindeki giriş çerçevesi) liste de oraya açılır.
   */
  function frameLayerAt(rect: FrameRect): Layer | undefined {
    const owner = topElementAt(rect.left + rect.width / 2, rect.top + rect.height / 2, (element) => overlay.isHost(element));
    return owner?.localName === 'iframe' || owner?.localName === 'frame' ? layerOf(owner) : undefined;
  }

  /**
   * Kutuda ↓ (liste açık): odak listeye geçer, liste klavyeyle seçimi açar (anahtarlı haber; sayfa uyduramaz). Çerçeve
   * henüz yüklenmediyse haber kaybolur; kullanıcı ↓'a yeniden basar.
   */
  function enterFrame(): void {
    if (!frame || !frameKey) return;
    frame.focus({ preventScroll: true });
    const notice: FrameNotice = { [FRAME_NOTICE]: 'klavye', anahtar: frameKey };
    try {
      frame.contentWindow?.postMessage(notice, new URL(frame.src).origin);
    } catch {
      // Adresi olmayan çerçeve (testler)
    }
  }

  function openList(): void {
    if (!field || withheld || listOpen()) return;
    if (options.remote) {
      const rect = rectOf(field.getBoundingClientRect());
      remote = rect;
      void options.remote.open(rect, mode).then((opened) => {
        if (!opened && remote === rect) remote = undefined;
      });
      return;
    }
    closeList();
    showFrame({ frameId: 0, pageId: options.pageId }, mode, layer?.card);
  }

  function closeList(): void {
    if (frame) {
      // Klavyeyle listeye geçilmişse odak kutuya döner (çerçeve kalkınca odak sayfanın gövdesine düşerdi)
      const focused = overlay.focused(frame);
      const root = frame.getRootNode();
      frame.remove();
      overlay.release(root);
      frame = undefined;
      frameKey = undefined;
      const owner = hosted?.owner;
      hosted = undefined;
      if (owner) options.onHostedClosed?.(owner, focused);
      else if (focused && field?.isConnected) field.focus({ preventScroll: true });
    }
    if (remote) {
      remote = undefined;
      options.remote?.close();
    }
  }

  /** Sayfa kaydırılınca: bu belgenin alanının listesi alanı izler, alt çerçeveninki kapanır (alanın yeri bilinmez). */
  function onScroll(): void {
    if (hosted) closeList();
    schedulePosition();
  }

  function close(): void {
    closeList();
    dropIcon();
    field = undefined;
    layer = undefined;
  }

  function onFocusIn(event: FocusEvent): void {
    if (overlay.contains(event)) return;
    const target = event.composedPath()[0];
    const found = target instanceof HTMLInputElement ? modeOf(target) : undefined;
    if (!found) {
      close();
      return;
    }
    const input = target as HTMLInputElement;
    attach(input, found);
    // Odak kullanıcının bu kutuya basmasındansa (aynı görevde) liste açılabilir; sayfanın focus()'u açtırmaz. Odak
    // olayının kendisine bakılmaz: sayfanın focus() çağrısında da isTrusted olabilir.
    if (pressed === input) gesture(input);
  }

  /**
   * Gerçek basış (pointerdown, dokunmada odaktan hemen önceki mousedown): basılan kutu akılda tutulur, odağı aynı görevde
   * gelir. Zaten bağlı kutuya basmak listeyi kendiliğinden açabilir (sayfa açılırken odaklanmış kutu).
   */
  function notePress(event: Event): void {
    if (!trusted(event) || overlay.contains(event)) return;
    const target = event.composedPath()[0];
    if (!(target instanceof HTMLInputElement)) return;
    pressed = target;
    setTimeout(() => {
      if (pressed === target) pressed = undefined;
    }, 0);
    if (target === field) gesture(target);
  }

  function onPointerDown(event: PointerEvent): void {
    if (overlay.contains(event)) return;
    if (hosted) closeList();
    notePress(event);
    if (field && event.composedPath().includes(field)) return;
    // Odaktaki alana tıklamak focusin üretmez: alan sayfa açılırken odaklandıysa (Apple'ın girişi; içerik betiği
    // yüklenmeden ya da alan görünür olmadan) simge ve liste tıklamayla gelir
    const target = event.composedPath()[0];
    const found = target instanceof HTMLInputElement && target === deepActiveElement() ? modeOf(target) : undefined;
    if (!found) {
      if (field) close();
      return;
    }
    attach(target as HTMLInputElement, found);
    if (trusted(event)) gesture(target as HTMLInputElement);
  }

  /** Sayfa açılırken odaklanmış alan (autofocus): içerik betiği yüklenmeden önce odaklanmıştır, görünmesi sürebilir. */
  function attachFocused(retries: number): void {
    if (field) return;
    const active = deepActiveElement();
    if (!(active instanceof HTMLInputElement)) return;
    const found = modeOf(active);
    if (found) attach(active, found);
    else if (retries > 0) setTimeout(() => attachFocused(retries - 1), AUTOFOCUS_RETRY_MS);
  }

  /** Kullanıcı alana kendisi yazmaya başlayınca liste kapanır: elle giriyor, liste parola alanını örtmesin. */
  function onInput(event: Event): void {
    if (listOpen() && trusted(event) && event.composedPath()[0] === field) closeList();
  }

  /**
   * Kutudaki tuşlar (sayfanın ürettiği sahte tuşlar listeyi açıp kapatamaz): Escape kapatır, ↓ ve ↑ açar, açıkken ↓
   * listeye geçer (klavyeyle seçim yalnız böyle başlar). Başka bir tuş kullanıcının kutudaki eylemidir: liste
   * kendiliğinden açılabilir (yazılan harf kutuyu doldurduysa açılmaz). Tab kutudan çıkıştır.
   * Liste açıkken Escape yalnız listeyi kapatır, sayfaya gitmez: pencerenin içindeki listede pencere de kapanmasın.
   * Dinleyici pencerede, yakalama evresindedir (sayfanın belgede yakalamada dinleyen Escape'inden önce; Radix);
   * <dialog>'u Escape'le tarayıcı kapatır: tuşun varsayılanı önlenir.
   */
  function onKeyDown(event: KeyboardEvent): void {
    if (!trusted(event) || !field || event.composedPath()[0] !== field) return;
    if (event.key === 'Escape') {
      if (!listOpen()) return;
      closeList();
      event.preventDefault();
      event.stopPropagation();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!listOpen()) openList();
      else if (event.key === 'ArrowDown') {
        event.preventDefault();
        if (remote) options.remote?.keyboard();
        else if (!hosted) enterFrame();
      }
    } else if (event.key !== 'Tab') {
      gesture(field);
    }
  }

  return {
    start(): void {
      document.addEventListener('focusin', onFocusIn, true);
      document.addEventListener('pointerdown', onPointerDown, true);
      // Dokunmada odak parmak kalkınca gelen mousedown'la gelir (pointerdown çok önce biter)
      document.addEventListener('mousedown', notePress, true);
      addEventListener('keydown', onKeyDown, true);
      document.addEventListener('input', onInput, true);
      addEventListener('scroll', onScroll, { capture: true, passive: true });
      addEventListener('resize', onScroll, { passive: true });
      addEventListener('pagehide', close);
      attachFocused(AUTOFOCUS_RETRIES);
    },
    /** Dinlemeyi bırakır (testler: aynı belgede birden çok örnek birbirinin olaylarına karışmasın). */
    stop(): void {
      close();
      document.removeEventListener('focusin', onFocusIn, true);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('mousedown', notePress, true);
      removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('input', onInput, true);
      removeEventListener('scroll', onScroll, { capture: true });
      removeEventListener('resize', onScroll);
      removeEventListener('pagehide', close);
    },
    /** Doldurma bitince (açılır pencereden ya da listeden) liste kapanır. */
    close,
    /**
     * Doldurmanın kutusu (messages.ts): listenin açıldığı kutu, yoksa odaktaki kutu. Doldurma onun formuna gider
     * (inceleme bulgusu H14).
     */
    anchor(): HTMLInputElement | undefined {
      if (field?.isConnected) return field;
      const active = deepActiveElement();
      return active instanceof HTMLInputElement ? active : undefined;
    },
    /** Arka plandan gelen komut; tanınırsa true. */
    handle(message: unknown): boolean {
      const command = message as InlinePageCommand | null;
      switch (command?.type) {
        case 'SATIR_ICI_KAPAT': {
          const owner = command.owner;
          // owner verildiyse sadece o alt çerçevenin listesi: arada başka alanın listesi açılmış olabilir
          if (!owner || (hosted && hosted.owner.frameId === owner.frameId && hosted.owner.pageId === owner.pageId)) closeList();
          return true;
        }
        case 'SATIR_ICI_BOYUT':
          if (typeof command.height !== 'number') return false;
          frameHeight = Math.min(Math.max(Math.ceil(command.height), FRAME_MIN_HEIGHT), FRAME_MAX_HEIGHT);
          position();
          return true;
        case 'SATIR_ICI_GOSTER':
          // Sadece en üst çerçevede: bir alt çerçevenin alanı için, alanın bu belgedeki yerinde
          if (options.remote || (command.mode !== 'giris' && command.mode !== 'kod')) return false;
          closeList();
          hosted = { owner: command.owner, rect: command.rect, layer: frameLayerAt(command.rect) };
          showFrame(command.owner, command.mode, hosted.layer?.card);
          return true;
        case 'SATIR_ICI_KLAVYE':
          // En üst çerçevede: alt çerçevedeki kutuda ↓'a basıldı, o alanın listesine klavyeyle geçilir
          if (hosted && hosted.owner.frameId === command.owner?.frameId && hosted.owner.pageId === command.owner.pageId) enterFrame();
          return true;
        case 'SATIR_ICI_KAPANDI':
          // Alt çerçevede: üst çerçevedeki liste kapandı (dışarı tıklandı, sayfa kaydı, listeden kapatıldı); odak
          // listedeyse kutuya döner
          if (command.pageId !== options.pageId) return true;
          remote = undefined;
          if (command.focus === true && field?.isConnected) field.focus({ preventScroll: true });
          return true;
        default:
          return false;
      }
    },
    /** Testler için: hangi alana bağlı, hangi kipte, liste açık mı, çerçeve boyu. */
    state: () => ({
      field,
      mode,
      withheld,
      listOpen: listOpen(),
      frameHeight,
      frameUrl: frame?.src,
      hosted: hosted?.owner,
      remoteOpen: Boolean(remote),
    }),
  };
}
