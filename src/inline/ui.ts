import { localeTag } from '../i18n';
import { getLocale, t } from '../i18n/locale';
import { desktopPlace } from '../services/desktopLink/desktopPlace';
import { colors, fonts } from '../ui/theme/tokens';
import { BRAND_TILE } from './brandMark';
import { FRAME_NOTICE, frameNotice } from './frameNotice';

/** Uygulamanın yeri: Mac'te ya da bilgisayarda (metinleri seçer). */
const place = desktopPlace();

/**
 * Eklentinin sayfa içindeki çerçevelerinin (hesap listesi, kaydetme önerisi) ortak parçaları. İkisi de eklentinin
 * kendi sayfasıdır: sayfa içlerini okuyamaz ve içlerine tıklama üretemez. Yine de sayfa çerçeveyi saydam yapıp,
 * küçültüp ya da kullanıcının tıklayacağı yere taşıyıp tıklatmaya çalışabilir (tıklatma hilesi): asıl düğmeler
 * tıklatma koruması sağlanmadan çalışmaz (ClickGuardState; bekleme MIN_VISIBLE_MS).
 */
export const MIN_VISIBLE_MS = 400;

/**
 * Fareyle basıştan en az bu kadar önce imleç çerçevede olmalı (ms; inceleme bulgusu H13). Sayfa listeyi duran imlecin altına
 * kaydırırsa çerçeveye olay gelmez; ilk olaylar basışla gelir (tarayıcının basıştan hemen önce verdiği giriş olayları
 * basışın zaman damgasını taşır, createClickGuard damgayı kullanır). İmleci listeye götürüp tıklamak bundan uzun sürer.
 * Önceden imleç 400 ms durmadan tıklama kabul edilmiyordu: hızlı tıklayan herkes "imleci bir an listenin üstünde tut"
 * ipucuna takılıyordu (29 Kasım 2026, kullanıcının kararıyla kısaltıldı).
 */
export const POINTER_ARRIVAL_MS = 50;

// Satır yükseklikleri tam piksel: içerik boyu küsuratlı olmasın, çerçeve boyu içerikle birebir aynı olsun
export const BASE_CSS = `
  @font-face { font-family: 'Manrope Variable'; font-weight: 200 800; font-display: swap;
    src: url(fonts/manrope-latin.woff2) format('woff2');
    unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD; }
  @font-face { font-family: 'Manrope Variable'; font-weight: 200 800; font-display: swap;
    src: url(fonts/manrope-latin-ext.woff2) format('woff2');
    unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF; }
  * { box-sizing: border-box; }
  html, body { margin: 0; background: ${colors.surface}; color: ${colors.text}; font: 13px/18px ${fonts.sans};
    -webkit-font-smoothing: antialiased; overflow: hidden; user-select: none; }
  main { display: flex; flex-direction: column; padding: 6px; }
  .baslik { display: flex; align-items: center; gap: 8px; padding: 6px 8px 8px; color: ${colors.muted}; font-size: 12px; line-height: 16px; }
  .baslik svg { width: 16px; height: 16px; flex: none; }
  .marka { color: ${colors.text}; font-weight: 700; }
  .marka b { color: ${colors.primaryText}; font-weight: 800; }
  .baslik span { margin-left: auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .durum { padding: 4px 8px 8px; }
  .durum p { margin: 0; }
  .durum .ana { font-weight: 700; }
  .durum .ayrinti { color: ${colors.muted}; margin-top: 2px; overflow-wrap: anywhere; }
  .durum .hata { color: ${colors.dangerText}; margin-top: 6px; }
  .dugme { margin-top: 10px; width: 100%; padding: 8px 12px; border: 0; border-radius: 8px; background: ${colors.primary};
    color: #fff; font: inherit; font-weight: 700; cursor: pointer; }
  .dugme:hover { background: ${colors.primaryHover}; }
  .dugme:focus-visible { outline: 2px solid ${colors.primaryText}; outline-offset: 2px; }
  .dugme:disabled { opacity: 0.7; cursor: progress; }
  .eylemler { display: flex; gap: 8px; margin-top: 10px; }
  .eylemler .dugme { margin-top: 0; flex: 1; }
  .ikincil { background: ${colors.elevated}; color: ${colors.text}; }
  .ikincil:hover { background: ${colors.elevatedHover}; }
  .ipucu { margin: 0; padding: 6px 8px 2px; color: ${colors.warningText}; font-size: 12px; line-height: 16px; }
`;


export function element<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function header(site?: string): HTMLElement {
  const row = element('div', 'baslik');
  row.innerHTML = BRAND_TILE;
  // Uygulamadaki yazı: "Codeyzer" kalın, "Pass" petrol renginde
  const name = element('div', 'marka', 'Codeyzer ');
  name.append(element('b', undefined, 'Pass'));
  row.append(name);
  if (site) row.append(element('span', undefined, site));
  return row;
}

/** Kilit düğmesi: "Touch ID ile aç" ya da yöntem yoksa "Kilidi aç". */
export function unlockText(label: string): string {
  return label ? t('{method} ile aç', { method: label }) : t('Kilidi aç');
}

/** Kilit açılırken düğme: masaüstünde hangi onayın beklendiği. */
export function waitingText(label: string): string {
  return label
    ? place.t("Mac'te {method} bekleniyor…", 'Bilgisayarda {method} bekleniyor…', { method: label })
    : place.t("Mac'te onay bekleniyor…", 'Bilgisayarda onay bekleniyor…');
}

export function message(main: string, detail?: string): HTMLElement {
  const box = element('div', 'durum');
  box.append(element('p', 'ana', main));
  if (detail) box.append(element('p', 'ayrinti', detail));
  return box;
}

/** Arka plan çalışanına istek; cevap gelmezse undefined. */
export const send = <T>(request: unknown) => chrome.runtime.sendMessage<unknown, T | undefined>(request).catch(() => undefined);

/** Etkinleştirmenin yolu: fare (ya da kalem), dokunma, klavye (Enter, Boşluk). */
export type Activation = 'fare' | 'dokunma' | 'klavye';

/**
 * Tıklamanın reddedilme sebebi: liste tam görünmüyor; yeni göründü ya da yer değiştirdi; klavyeyle seçim kutudaki ↓ ile
 * başlatılmadı.
 */
export type Refusal = 'gorunmuyor' | 'yeni' | 'klavye';

/** İşaretçi olayının ekrandaki ve çerçevedeki yeri. */
export interface PointerSample {
  screenX: number;
  screenY: number;
  clientX: number;
  clientY: number;
}

/**
 * Tıklatma korumasının durumu (inceleme bulguları C9, H13). Düz girdilerle çalışır: zamanı ve olayları DOM bağlantısı
 * (createClickGuard) verir, testler doğrudan sürer. Asıl düğme ancak şunlar sağlanınca çalışır:
 * - çerçeve tam görünür ve en az MIN_VISIBLE_MS görünür kaldı;
 * - çerçeve son MIN_VISIBLE_MS içinde yer ya da boy değiştirmedi: sayfa listeyi kullanıcının tıklamak üzere olduğu yere
 *   taşıyınca bekleme baştan başlar (önceden taşıma süreyi sıfırlamıyordu);
 * - fareyle: imleç basıştan en az POINTER_ARRIVAL_MS önce çerçevedeydi; liste duran imlecin altına kaydıysa (çerçeveye
 *   olay gelmez) ilk tıklama reddedilir, ikincisi kabul edilir;
 * - klavyeyle: seçim kutudaki ↓ ile başladı (armKeyboard). Çerçeve Tab sırasında değildir (overlay.ts); sayfa çerçeveye
 *   odak verse de Enter ve Boşluk seçim yapmaz.
 * Dokunmada imleç yoktur: parmak çerçeveye bastığı an girer; görünürlük ve taşıma kuralları yine geçerlidir.
 */
export class ClickGuardState {
  private visibleSince: number | undefined;
  private movedAt = -Infinity;
  /** İmleç çerçeveye ne zaman geldi (ya da çerçeve altında kaydıktan sonraki ilk olay); çıkınca unutulur. */
  private pointerSince: number | undefined;
  /** Son basışta imleç ne zamandır çerçevedeydi (ms). */
  private pressedAfter = 0;
  private last: PointerSample | undefined;
  private keyboard = false;

  visible(visible: boolean, now: number): void {
    this.visibleSince = visible ? (this.visibleSince ?? now) : undefined;
  }

  /** Çerçeve yer ya da boy değiştirdi (sayfadaki içerik betiğinin haberi ya da işaretçinin ele verdiği). */
  moved(now: number): void {
    this.movedAt = now;
  }

  /**
   * İşaretçi çerçevede (girdi, hareket etti, bastı, bıraktı); press: basış. Çerçeve imlecin altında kayınca çerçeveye olay
   * gelmez (Chrome'da denendi): sonraki olayda imleç ekranda aynı yerde, çerçevedeki yeri farklıdır. Bu taşımadır, imleç de
   * listenin o yerine yeni gelmiş sayılır.
   */
  pointer(sample: PointerSample, now: number, press = false): void {
    const last = this.last;
    const still = last && Math.abs(last.screenX - sample.screenX) < 1 && Math.abs(last.screenY - sample.screenY) < 1;
    if (still && (Math.abs(last.clientX - sample.clientX) >= 1 || Math.abs(last.clientY - sample.clientY) >= 1)) {
      this.moved(now);
      this.pointerSince = now;
    }
    if (press) this.pressedAfter = this.pointerSince === undefined ? 0 : now - this.pointerSince;
    this.pointerSince ??= now;
    this.last = sample;
  }

  pointerLeft(): void {
    this.pointerSince = undefined;
    this.last = undefined;
  }

  /** Kullanıcı kutuda ↓'a bastı: klavyeyle seçim kabul edilir (odak çerçeveden çıkana kadar). */
  armKeyboard(): void {
    this.keyboard = true;
  }

  disarmKeyboard(): void {
    this.keyboard = false;
  }

  get keyboardArmed(): boolean {
    return this.keyboard;
  }

  /** Bu yolla etkinleştirme ne zamandır kabul edilebilir durumda (ms); hiç edilmiyorsa undefined. */
  readyFor(activation: Activation, now: number): number | undefined {
    if (this.visibleSince === undefined) return undefined;
    if (activation === 'klavye' && !this.keyboard) return undefined;
    if (activation === 'fare' && this.pressedAfter < POINTER_ARRIVAL_MS) return undefined;
    return now - Math.max(this.visibleSince, this.movedAt);
  }

  /** Etkinleştirme neden kabul edilmez; edilirse undefined. */
  refusal(activation: Activation, now: number): Refusal | undefined {
    if (activation === 'klavye' && !this.keyboard) return 'klavye';
    if (this.visibleSince === undefined) return 'gorunmuyor';
    if (now - Math.max(this.visibleSince, this.movedAt) < MIN_VISIBLE_MS) return 'yeni';
    // Liste duran imlecin altına geldi: kullanıcı için o da yeni açılmış ya da yer değiştirmiş bir listedir
    if (activation === 'fare' && this.pressedAfter < POINTER_ARRIVAL_MS) return 'yeni';
    return undefined;
  }
}

export interface ClickGuard {
  /** Şu anki tıklama (ya da klavyeyle seçim) ne zamandır kabul edilebilir (ms); edilmiyorsa undefined. */
  visibleFor(): number | undefined;
  /** Şu anki tıklama neden kabul edilmez; edilirse undefined. */
  refusal(): Refusal | undefined;
}

export interface ClickGuardOptions {
  /** Klavyeyle seçimi açan haberin anahtarı (hash.ts); yoksa klavyeyle seçim hiç kabul edilmez (kaydetme önerisi). */
  keyboardKey?: string;
  /** Kullanıcı kutuda ↓'a bastı, odak listede: ilk düğmeye geçilir. */
  onKeyboard?(): void;
}

/**
 * Tıklatma korumasını çerçevenin belgesine bağlar. Görünürlük IntersectionObserver v2'den (saydam, örtülmüş ya da
 * dönüştürülmüş çerçeve görünür sayılmaz; destek yoksa kesişme yeter), işaretçi pencerenin olaylarından (yakalama
 * evresinde, düğmelerin kendi dinleyicilerinden önce), taşıma ve klavye haberi sayfadaki içerik betiğinden
 * (frameNotice.ts). Tıklamanın yolu tıklamanın kendisinden okunur: klavyeyle etkinleştirilen düğmenin tıklamasında
 * detail 0'dır. Düğmeler korumayı kendi tıklama dinleyicilerinde, eşzamanlı sorar.
 */
export function createClickGuard(target: Element, options: ClickGuardOptions = {}): ClickGuard {
  const state = new ClickGuardState();
  const now = () => performance.now();
  /** Şu an dağıtılan tıklamanın yolu; tıklama dışında sorulursa fare sayılır. */
  let current: Activation | undefined;
  new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        state.visible((entry as IntersectionObserverEntry & { isVisible?: boolean }).isVisible ?? entry.isIntersecting, now());
      }
    },
    { threshold: [1], trackVisibility: true, delay: 100 } as IntersectionObserverInit,
  ).observe(target);
  const sample = (event: MouseEvent): PointerSample => ({ screenX: event.screenX, screenY: event.screenY, clientX: event.clientX, clientY: event.clientY });
  // İşaretçinin zamanı olayın kendi damgasıdır (performance.now ile aynı saat): tarayıcının basıştan hemen önce verdiği
  // giriş olayları basışın damgasını taşır, sayfa meşgulken geç işlense de (POINTER_ARRIVAL_MS)
  const stamp = (event: Event) => event.timeStamp || now();
  for (const type of ['pointerover', 'pointermove', 'pointerdown', 'pointerup']) {
    addEventListener(type, (event) => event.isTrusted && state.pointer(sample(event as PointerEvent), stamp(event), type === 'pointerdown'), true);
  }
  // Çerçeveden çıkan işaretçinin bir sonraki öğesi bu belgede değildir
  addEventListener('pointerout', (event) => (event as PointerEvent).relatedTarget === null && state.pointerLeft(), true);
  addEventListener(
    'click',
    (event) => {
      const click = event as PointerEvent;
      current = !event.isTrusted || click.detail === 0 ? 'klavye' : click.pointerType === 'touch' ? 'dokunma' : 'fare';
      if (current !== 'klavye') state.pointer(sample(click), stamp(click));
    },
    true,
  );
  // Düğmelerin dinleyicilerinden sonra
  addEventListener('click', () => (current = undefined));
  // Odak çerçeveden çıktı: klavyeyle seçim yeniden kutudaki ↓ ister
  addEventListener('blur', () => state.disarmKeyboard());
  addEventListener('message', (event) => {
    if (event.source !== parent) return;
    const notice = frameNotice(event.data);
    if (notice?.[FRAME_NOTICE] === 'tasindi') state.moved(now());
    else if (notice && options.keyboardKey && notice.anahtar === options.keyboardKey) {
      state.armKeyboard();
      options.onKeyboard?.();
    }
  });
  return {
    visibleFor: () => state.readyFor(current ?? 'fare', now()),
    refusal: () => state.refusal(current ?? 'fare', now()),
  };
}

/**
 * Kaydetme önerisinin (kaydet.ts) koruması: ne zamandır kabul edilebilir (ms). Listeyle aynı kurallar (createClickGuard);
 * önerinin klavye anahtarı yoktur, klavyeyle onaylanmaz.
 */
export function trackVisibility(target: Element): () => number | undefined {
  return createClickGuard(target).visibleFor;
}

/**
 * Klavyeyle gezinme (liste): kutuda ↓'a basılınca odak listeye geçer (ilk düğme); ↓ ve ↑ düğmeler arasında, Enter ya da
 * Boşluk seçer (koruma klavye yolunu ancak ↓'la açar). Tab'la listeden çıkılır: liste kapanır, odak kutuya döner.
 */
export function keyboardNavigation(panel: HTMLElement, onLeave: () => void): { focusFirst(): void } {
  const buttons = () => Array.from(panel.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
  addEventListener('keydown', (event) => {
    if (!event.isTrusted) return;
    if (event.key === 'Tab') {
      event.preventDefault();
      onLeave();
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const list = buttons();
    const index = list.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === 'ArrowDown' ? Math.min(index + 1, list.length - 1) : Math.max(index - 1, 0);
    list[next]?.focus();
  });
  return { focusFirst: () => buttons()[0]?.focus() };
}

/**
 * Sayfayı kurar: stil, yazı tipi, ilk çizim ve boy bildirimi. Yazı tipi çizimden önce yüklenir (eklentinin kendi
 * dosyası, bir anda gelir): yedek yazı tipiyle çizilen içerik farklı kırılır ve Manrope gelince boyu değişirdi.
 * Boy her değiştiğinde arka plana bildirilir; çerçeveyi sayfadaki içerik betiği boyutlandırır.
 */
export async function mount(css: string, panel: HTMLElement, render: () => Promise<void>, sizeType: string): Promise<void> {
  document.documentElement.lang = localeTag(getLocale());
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);
  await Promise.race([
    document.fonts.load('13px "Manrope Variable"', 'Codeyzer Pass ğüşıöç').catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, 300)),
  ]);
  // Boyut ilk cevaptan önce de bildirilir: cevap gecikince çıkan bekleme yazısı (panel.ts › load) çerçeveye sığar
  new ResizeObserver(() => void send({ type: sizeType, height: Math.ceil(panel.getBoundingClientRect().height) })).observe(panel);
  await render();
}
