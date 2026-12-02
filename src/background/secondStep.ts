import { otherSiteOf } from '../app/recordView';
import type { FillReply, PageIdentity, PageRequest } from '../contentScript/messages';
import { isTargetList } from './formTargets';
import type { SecondStepCommand } from '../contentScript/secondStep';
import type { DesktopLinkService } from '../services/desktopLink/DesktopLinkService';
import type { KeyValueStore } from './capture';
import { isFrameId, isFrameRect, type FrameRect } from './frames';

/**
 * Çok adımlı girişin parola adımı (Trendyol: önce e-posta, "Devam et"ten sonra parola). Kullanıcı bir hesap seçtiğinde
 * sayfada sadece kullanıcı adı kutusu vardıysa parola yazılamaz; önceden kullanıcı aynı hesabı ikinci adımda yeniden
 * seçiyordu. Şimdi seçim sekme için kısa bir süre hatırlanır ve parola kutusu çıkınca (aynı belgede ya da gelen yeni
 * sayfada, alt çerçevede de) aynı hesabın parolası bir kez, kendiliğinden yazılır.
 *
 * Sınırlar: sadece aynı sekmede, kullanıcı adının yazıldığı kökende (şema, alan adı, kapı; kayıt edilebilir alan adı
 * değil: aynı sitenin kullanıcı içeriği barındıran ya da ele geçirilmiş başka bir alt alan adı adımı alamaz; inceleme
 * bulgusu H15), sekmenin üst sayfası aynı kökendeyken, iki dakika içinde ve bir kez; hesap o sitenin hesabı olmalı
 * (masaüstüne yeniden sorulur), parola kutusu görünür ve boş olmalı (tuzak alanlar ve kullanıcının yazdığı parola
 * atlanır), kutu alt çerçevedeyse çerçeve de üst sayfada görünür olmalı. Form gönderilmez. Parola beklerken hiçbir yerde
 * durmaz: yazılacağı an masaüstünden alınır; hatırlanan sadece köken ve hesabın kimliğidir (chrome.storage.session:
 * bellekte, içerik betikleri okuyamaz).
 */
export const SECOND_STEP_MS = 2 * 60_000;

/**
 * origin: kullanıcı adının yazıldığı çerçevenin kökeni; topOrigin: o an sekmenin üst sayfasının kökeni (üst sayfa başka
 * kökene geçince adım silinir). Önceki sürümün kaydı (site) geçersiz sayılır: bellekteki iki dakikalık bir durumdur.
 */
interface PendingStep {
  origin: string;
  topOrigin: string;
  accountId: string;
  until: number;
}

export interface SecondStepDeps {
  link: Pick<DesktopLinkService, 'siteAccounts' | 'credential'>;
  /** chrome.storage.session; all: bütün kayıtlar (bekleyen adımları saymak için). */
  session: KeyValueStore & { all(): Promise<Record<string, unknown>> };
  sendToFrame<T>(tabId: number, frameId: number, message: SecondStepCommand | PageRequest): Promise<T | undefined>;
  /**
   * Sekmenin çerçeveleri ve adresleri (webNavigation.getAllFrames): komutlar sadece bekleyen kökenin çerçevelerine gider;
   * üst sayfanın (0) kökeni buradan.
   */
  framesOf(tabId: number): Promise<Array<{ frameId: number; url: string }>>;
  /**
   * Alt çerçevedeki kutu (çerçevenin kendi görünümündeki yeri) üst sayfada görünüyor mu: çerçevenin kendisi de görünür
   * olmalı (frames.ts › shownInTop; H15). En üst çerçeve için sorulmaz.
   */
  frameShown(tabId: number, frameId: number, rect: FrameRect): Promise<boolean>;
  /**
   * Bu zamana kadar sekmelerde yüklenen yeni belgeler bildirilsin (navigated); yeni sayfaya geçen girişler için.
   * undefined: bekleyen adım kalmadı, dinleyici kalksın (kalırsa her sayfa yükü arka plan çalışanını uyandırır).
   */
  watchNavigations(until: number | undefined): void;
  now?(): number;
  sleep?(ms: number): Promise<void>;
}

type Sender = Pick<chrome.runtime.MessageSender, 'tab' | 'frameId' | 'url'>;

const KEY_PREFIX = 'codeyzer.ikinci-adim.';
const keyOf = (tabId: number) => `${KEY_PREFIX}${tabId}`;

/** Adresin kökeni (http ve https); değilse undefined. */
function originOf(url: string | undefined): string | undefined {
  try {
    const parsed = new URL(url ?? '');
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.origin : undefined;
  } catch {
    return undefined;
  }
}

const topOf = (frames: Array<{ frameId: number; url: string }>) => originOf(frames.find((frame) => frame.frameId === 0)?.url);
const isText = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 128;

const STOP: SecondStepCommand = { type: 'IKINCI_ADIM_DUR' };

/** Yeni belgenin içerik betiği yüklenene kadar izle komutu bu kadar denenir. */
const NAVIGATION_ATTEMPTS = 10;
const NAVIGATION_RETRY_MS = 200;

export function createSecondStep(deps: SecondStepDeps) {
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  async function pendingFor(tabId: number): Promise<PendingStep | undefined> {
    const pending = await deps.session.get<Partial<PendingStep>>(keyOf(tabId));
    if (!pending) return undefined;
    if (typeof pending.until === 'number' && pending.until >= now() && pending.origin && pending.topOrigin && pending.accountId) return pending as PendingStep;
    await deps.session.remove(keyOf(tabId));
    return undefined;
  }

  /** Adım tükendi ya da düştü: silinir, sayfa yüklerinin izlenmesi yeniden ayarlanır. */
  async function forget(tabId: number): Promise<void> {
    await deps.session.remove(keyOf(tabId));
    await rewatch();
  }

  /**
   * Sayfa yüklerini izleme bekleyen adımlara göre: en geç biten adımın süresine kadar, adım yoksa hiç. Süresi dolan adımlar
   * silinir. Sırayla çalışır: arka arkaya gelen istekler birbirinin sonucunu ezmez, sonuncusu depodaki son durumu görür.
   */
  let watching: Promise<void> = Promise.resolve();
  function rewatch(): Promise<void> {
    watching = watching.then(async () => {
      let latest: number | undefined;
      const entries = await deps.session.all().catch(() => ({}) as Record<string, unknown>);
      for (const [key, value] of Object.entries(entries)) {
        if (!key.startsWith(KEY_PREFIX)) continue;
        const until = (value as Partial<PendingStep> | undefined)?.until;
        if (typeof until === 'number' && until >= now()) latest = Math.max(latest ?? 0, until);
        else await deps.session.remove(key).catch(() => undefined);
      }
      deps.watchNavigations(latest);
    });
    return watching;
  }

  /**
   * Sekmenin çerçevelerine kökenlerine göre komut (inceleme bulguları C7, H15): başka kökenlerin çerçeveleri (reklam, aynı
   * sitenin başka alt alan adı) parola kutusunu hiç aramaz. Çerçeveler alınamazsa (sekme kapandı) komut gitmez.
   */
  async function tell(
    frames: Array<{ frameId: number; url: string }>,
    tabId: number,
    commandFor: (origin: string | undefined, frameId: number) => SecondStepCommand | undefined,
  ): Promise<void> {
    await Promise.all(
      frames.map(({ frameId, url }) => {
        const command = commandFor(originOf(url), frameId);
        return command && deps.sendToFrame(tabId, frameId, command).catch(() => undefined);
      }),
    );
  }

  const framesOf = (tabId: number) => deps.framesOf(tabId).catch(() => [] as Array<{ frameId: number; url: string }>);

  /**
   * Seçilen hesabın sadece kullanıcı adı yazıldı (url: yazılan çerçevenin adresi). Aynı kökenin çerçeveleri parola
   * kutusunu bekler; aynı sekmede önceki adım başka kökendeyse onun çerçeveleri beklemeyi bırakır. Sekmenin üst sayfası
   * bilinmezse (sekme kapandı) adım hatırlanmaz.
   */
  async function remember(tabId: number, url: string, accountId: string): Promise<void> {
    const origin = originOf(url);
    const frames = await framesOf(tabId);
    const topOrigin = topOf(frames);
    if (!origin || !topOrigin) return;
    const previous = await pendingFor(tabId);
    const until = now() + SECOND_STEP_MS;
    await deps.session.set(keyOf(tabId), { origin, topOrigin, accountId, until } satisfies PendingStep);
    await rewatch();
    await tell(frames, tabId, (frameOrigin) => {
      if (frameOrigin === origin) return { type: 'IKINCI_ADIM_IZLE', until };
      return previous && frameOrigin === previous.origin ? STOP : undefined;
    });
  }

  /**
   * Sekmede yeni bir belge yüklendi. Üst sayfa başka kökene geçtiyse adım silinir (H15): kullanıcı başka bir yere gitti.
   * İkinci adım bekleniyorsa ve belge aynı kökendeyse o belge de parola kutusunu beklesin. Başka kökenin belgesine
   * (reklam çerçevesi, başka yerdeki parola adımı) sorulmaz: orada zaten yazılmaz.
   */
  async function navigated(tabId: number, frameId: number, url: string): Promise<void> {
    const pending = await pendingFor(tabId);
    if (!pending) return;
    if (frameId === 0 && originOf(url) !== pending.topOrigin) {
      await forget(tabId);
      return;
    }
    if (originOf(url) !== pending.origin) return;
    for (let attempt = 0; attempt < NAVIGATION_ATTEMPTS; attempt++) {
      const reply = await deps.sendToFrame<{ ok?: boolean }>(tabId, frameId, { type: 'IKINCI_ADIM_IZLE', until: pending.until }).catch(() => undefined);
      if (reply?.ok) return;
      await sleep(NAVIGATION_RETRY_MS); // İçerik betiği henüz yüklenmedi
    }
  }

  /**
   * Parola kutusu çıktı: köken aynıysa aynı hesabın parolası o çerçeveye. Şifrelenmemiş sayfaya güvenli sitenin hesabı
   * kendiliğinden yazılmaz (SiteAccount.unsecured): kullanıcı listeden onaylayarak seçer. Kutunun formu başka bir siteye
   * gönderiyorsa da yazılmaz (targets, inceleme bulgusu H14).
   * Başka kökenin çerçevesi adımı tüketemez. Üst sayfa başka kökene geçtiyse adım düşer. Kutu alt çerçevedeyse ve çerçeve
   * üst sayfada görünmüyorsa (saydam, 1×1 piksel, sayfa dışında) adım tükenmez, çerçeve beklemeyi sürdürür (again):
   * görünmez bir çerçeve asıl parola adımını harcayamaz, açılış animasyonuyla gelen çerçeve görünür olunca yine sorar (H15).
   */
  async function fill(
    tabId: number,
    frameId: number,
    url: string,
    pageId: string,
    cancel: boolean,
    targets: string[] = [],
    rect?: FrameRect,
  ): Promise<{ ok: boolean; again?: true }> {
    const pending = await pendingFor(tabId);
    if (!pending || originOf(url) !== pending.origin) return { ok: false };
    const frames = await framesOf(tabId);
    if (topOf(frames) !== pending.topOrigin) {
      await forget(tabId);
      return { ok: false };
    }
    if (!cancel && frameId !== 0 && !(rect && (await deps.frameShown(tabId, frameId, rect).catch(() => false)))) return { ok: false, again: true };
    await forget(tabId);
    // Adım tükendi: aynı kökenin diğer çerçeveleri beklemeyi bırakır (soran çerçeve kendisi bıraktı)
    await tell(frames, tabId, (frameOrigin, other) => (frameOrigin === pending.origin && other !== frameId ? STOP : undefined));
    if (cancel || otherSiteOf(url, targets)) return { ok: false };
    let command: PageRequest;
    try {
      const accounts = await deps.link.siteAccounts(url, { icons: false });
      if (!accounts.some((account) => account.id === pending.accountId && !account.unsecured)) return { ok: false };
      const credential = await deps.link.credential(pending.accountId);
      command = { type: 'FILL_LOGIN_FORM', pageId, username: credential.username, password: credential.password, secondStep: true, targets };
    } catch {
      return { ok: false }; // Kasa bu arada kilitlendi ya da masaüstü kapandı
    }
    const reply = await deps.sendToFrame<FillReply>(tabId, frameId, command).catch(() => undefined);
    return { ok: reply?.success === true };
  }

  /**
   * İstekler: içerik betiğinden 'ikinci-adim' (parola kutusu çıktı), açılır pencereden 'ikinci-adim-hatirla' (hesap
   * açılır pencereden seçildi). Açılır pencerenin söylediği çerçeveye sorulur, sayfa kimliği tutmalı; adres oradan.
   */
  return {
    remember,
    navigated,
    /** Arka plan çalışanı açıldı: bekleyen adım yoksa sayfa yüklerinin izlenmesi hemen biter. */
    resume: rewatch,
    handle(message: unknown, sender: Sender, extensionOrigin: string): Promise<unknown> | undefined {
      const request = message as Record<string, unknown> | null;
      if (request?.type === 'ikinci-adim') {
        const tabId = sender.tab?.id;
        if (tabId === undefined || !isFrameId(sender.frameId) || !/^https?:\/\//.test(sender.url ?? '') || !isText(request.pageId)) return undefined;
        if (request.targets !== undefined && !isTargetList(request.targets)) return undefined;
        if (request.rect !== undefined && !isFrameRect(request.rect)) return undefined;
        return fill(tabId, sender.frameId, sender.url as string, request.pageId, request.cancel === true, request.targets, request.rect);
      }
      if (request?.type === 'ikinci-adim-hatirla') {
        // Sadece eklentinin kendi en üst sayfası (açılır pencere): içerik betiklerinin adresi sayfanınkidir, web
        // sayfalarına gömülü liste ve öneri çerçevelerinin (inline.html, kaydet.html) çerçeve numarası 0 değildir
        if (!(sender.url ?? '').startsWith(extensionOrigin) || (sender.tab && sender.frameId !== 0)) return undefined;
        const { tabId, frameId, pageId, accountId } = request;
        if (!isFrameId(tabId) || !isFrameId(frameId) || !isText(pageId) || !isText(accountId)) return undefined;
        return (async () => {
          const page = await deps.sendToFrame<PageIdentity>(tabId, frameId, { type: 'GET_PAGE_ID' }).catch(() => undefined);
          if (!page?.success || page.pageId !== pageId) return { ok: false };
          await remember(tabId, page.url, accountId);
          return { ok: true };
        })();
      }
      return undefined;
    },
  };
}
