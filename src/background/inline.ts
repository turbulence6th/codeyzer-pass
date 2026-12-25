import { otherSiteOf, siteOf } from '../app/recordView';
import type { FillReply, PageIdentity, PageRequest } from '../contentScript/messages';
import { isTargetList } from './formTargets';
import { LinkError, type DesktopLinkService, type SiteAccount } from '../services/desktopLink/DesktopLinkService';
import { isFrameId, isFrameRect, type FrameRect } from './frames';

/**
 * Alan içi doldurmanın mesajları. Üç taraf var: sayfadaki içerik betiği (alanın içindeki simge), eklentinin
 * liste çerçevesi (inline.html, sayfanın içinde ama sayfa okuyamaz) ve bu arka plan çalışanı (masaüstü bağlantısı).
 * Site her zaman Chrome'un bildirdiği gönderen bilgisinden ya da sekmedeki içerik betiğinden alınır; çerçevenin
 * söylediği adrese güvenilmez.
 *
 * Giriş alanı bir alt çerçevede olabilir (Apple: idmsa.apple.com, Ubisoft: connect.ubisoft.com). Simge alanın kendi
 * çerçevesindedir, liste ise her zaman sekmenin en üst çerçevesinde açılır: alt çerçeve küçük olabilir (Apple'ınki
 * account.apple.com'da 150 px), liste sığmazdı. Hesaplar alanın bulunduğu çerçevenin sitesinindir ve parola o
 * çerçeveye gider: başka sitenin çerçevesine sekmedeki sitenin parolası yazılmaz.
 */
/**
 * uyumsuz: masaüstü çalışıyor ama isteği tanımadı (uygulama ile eklentinin sürümleri uyuşmuyor). buyuk: sitenin
 * hesapları Chrome'un köprü programından aldığı tek mesaja (1 MB) sığmıyor; masaüstü çalışıyor.
 */
export type InlineState = 'acik' | 'kilitli' | 'eslesmemis' | 'kapali' | 'uyumsuz' | 'buyuk';

/** Liste hangi alan için açıldı: giriş alanı (kullanıcı adı ve parola) ya da doğrulama kodu alanı. */
export type InlineMode = 'giris' | 'kod';

/**
 * İçerik betiğinden: listeyi kendiliğinden açmak için bu sitede hesap ve kodu olan hesap var mı. Hesaplar gelmez.
 * Şifrelenmemiş sayfada güvenli sitenin hesabı sayılmaz: onu kullanıcı listeyi kendisi açıp seçer. Kutunun formu
 * başka bir siteye gönderiyorsa hiçbir hesap sayılmaz (inceleme bulgusu H14): liste kendiliğinden açılmaz.
 */
export interface InlineSummary {
  state: InlineState;
  count: number;
  codes: number;
}

/**
 * Liste çerçevesinden. pageId listeyi isteyen alanın belgesinin kimliği, frameId o belgenin çerçevesi (yoksa en üst
 * çerçeve): o çerçevedeki sayfa değiştiyse istek reddedilir. allowUnsecured: kullanıcı şifrelenmemiş sayfaya doldurmayı
 * listede ayrıca onayladı (SiteAccount.unsecured). allowOtherSite: kullanıcı başka siteye gönderen forma doldurmayı
 * onayladı (InlineList › otherSite).
 */
export type InlineFrameRequest =
  | { type: 'satir-ici-liste'; pageId: string; frameId?: number; mode?: InlineMode }
  | {
      type: 'satir-ici-doldur';
      pageId: string;
      frameId?: number;
      accountId: string;
      mode?: InlineMode;
      allowUnsecured?: boolean;
      allowOtherSite?: boolean;
    }
  | { type: 'satir-ici-kilit-ac' }
  | { type: 'satir-ici-kapat' }
  | { type: 'satir-ici-boyut'; height: number };

/**
 * otherSite: listenin açıldığı kutunun formu yazılanı bu siteye gönderiyor (kayıt edilebilir alan adı; sayfanın
 * sitesinden başka): liste uyarır, seçim ayrıca onaylanır (inceleme bulgusu H14).
 */
export type InlineList =
  | { state: 'acik'; site: string; accounts: SiteAccount[]; otherSite?: string }
  | { state: 'kilitli'; deviceName?: string; unlockLabel: string }
  | { state: 'eslesmemis' | 'kapali' | 'uyumsuz' | 'buyuk' | 'sayfa-degisti' | 'kasa-yok' };

export type InlineFillReply =
  | { ok: true }
  | { ok: false; reason: 'sayfa-degisti' | 'form-yok' | 'hesap-yok' | 'baglanti' | 'onay-gerekli' | 'baska-site' };
export type InlineUnlockReply = { ok: boolean };

/** Listeyi isteyen alan: belgesinin kimliği ve çerçevesi. */
export interface ListOwner {
  frameId: number;
  pageId: string;
}

/**
 * Alt çerçevedeki içerik betiğinden: listeyi en üst çerçevede aç (alanın bu çerçevedeki yeriyle), kapat ya da klavyeyle
 * listeye geç (kutuda ↓). En üst çerçeveden: alt çerçevenin listesi kapandı (simgeye basınca yeniden açılsın; focus: odak
 * listedeydi, kutuya dönsün).
 */
export type InlineContentRequest =
  | { type: 'satir-ici-uzak-ac'; pageId: string; mode?: InlineMode; rect: FrameRect }
  | { type: 'satir-ici-uzak-kapat'; pageId: string }
  | { type: 'satir-ici-uzak-klavye'; pageId: string }
  | { type: 'satir-ici-kapandi'; owner: ListOwner; focus?: boolean };

/**
 * Arka plandan içerik betiğine. KAPAT, BOYUT, GOSTER ve KLAVYE en üst çerçeveye (liste orada); owner verilen KAPAT sadece
 * o alanın listesini kapatır, KLAVYE o alanın listesine odağı geçirir. KAPANDI alt çerçeveye: listesi kapandı.
 */
export type InlinePageCommand =
  | { type: 'SATIR_ICI_KAPAT'; owner?: ListOwner }
  | { type: 'SATIR_ICI_BOYUT'; height: number }
  | { type: 'SATIR_ICI_GOSTER'; owner: ListOwner; mode: InlineMode; rect: FrameRect }
  | { type: 'SATIR_ICI_KLAVYE'; owner: ListOwner }
  | { type: 'SATIR_ICI_KAPANDI'; pageId: string; focus?: boolean };

export interface BackgroundDeps {
  link: DesktopLinkService;
  /** Sekmenin bir çerçevesindeki içerik betiğine mesaj (chrome.tabs.sendMessage, frameId); en üst çerçeve 0. */
  sendToFrame<T>(tabId: number, frameId: number, message: PageRequest | InlinePageCommand): Promise<T | undefined>;
  /** Alt çerçevedeki dikdörtgenin en üst çerçevedeki yeri (frames.ts › rectInTop); bulunamazsa undefined. */
  rectInTop(tabId: number, frameId: number, rect: FrameRect): Promise<FrameRect | undefined>;
  /** Sayfada parola kutusu yoktu, seçilen hesabın sadece kullanıcı adı yazıldı (secondStep.ts › remember). */
  onUsernameOnly?(tabId: number, url: string, accountId: string): Promise<void>;
  /** Liste çerçevesinin adresi (chrome.runtime.getURL('inline.html')): bu adresten gelmeyen çerçeve istekleri reddedilir. */
  inlinePageUrl: string;
  /** Mac'te sorulacak doğrulamanın adı ("Touch ID"). */
  unlockLabel(method?: string): string;
}

type Sender = Pick<chrome.runtime.MessageSender, 'tab' | 'frameId' | 'url'>;

/** Sayfanın kendi içerik betiği: web sayfası, en üst çerçeve ya da bir alt çerçeve. */
function pageFrame(sender: Sender): { tabId: number; frameId: number; url: string } | undefined {
  const tabId = sender.tab?.id;
  if (tabId === undefined || !isFrameId(sender.frameId) || !/^https?:\/\//.test(sender.url ?? '')) return undefined;
  return { tabId, frameId: sender.frameId, url: sender.url as string };
}

const isMode = (value: unknown): value is InlineMode | undefined => value === undefined || value === 'giris' || value === 'kod';
const isText = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 64;

/**
 * Hesaplar alınamadı: hatanın kodundan kasa kilitli mi, tarayıcı eşleşmemiş mi, masaüstü isteği tanımadı mı ya da
 * cevap tarayıcıya sığmadı mı (son ikisinde çalışıyordur, "kapalı" denmez); kodsuz hata: ulaşılamadı. Durum ayrıca
 * sorulmaz (inceleme bulgusu C11).
 */
function failure(error: unknown): Exclude<InlineState, 'acik'> {
  const code = error instanceof LinkError ? error.code : undefined;
  if (code === 'kilitli' || code === 'eslesmemis' || code === 'buyuk') return code;
  return code === 'gecersiz' ? 'uyumsuz' : 'kapali';
}

/** Eklentinin liste çerçevesi: adresi inline.html olan ve bir sekmenin içinde açılmış çerçeve. */
function frameTab(sender: Sender, inlinePageUrl: string): number | undefined {
  const url = sender.url ?? '';
  const own = url === inlinePageUrl || url.startsWith(`${inlinePageUrl}#`) || url.startsWith(`${inlinePageUrl}?`);
  return own && sender.tab?.id !== undefined ? sender.tab.id : undefined;
}

export function createBackgroundHandler(deps: BackgroundDeps) {
  const { link } = deps;

  /** İstek hâlâ aynı belgeye mi gidiyor: hafif mesajla (form taranmaz, formdaki değerler gelmez). */
  async function currentPage(tabId: number, frameId: number, pageId: string): Promise<PageIdentity | undefined> {
    const page = await deps.sendToFrame<PageIdentity>(tabId, frameId, { type: 'GET_PAGE_ID' }).catch(() => undefined);
    return page?.success && page.pageId === pageId ? page : undefined;
  }

  /**
   * Boş alanda kullanıcının ilk eyleminde: tek ve simgesiz istek (simgeler sadece listede gerekir). Kutunun formu başka
   * siteye gönderiyorsa hesap sayılmaz: liste kendiliğinden açılmaz, kullanıcı açarsa uyarır (H14).
   */
  async function summary(url: string, targets: string[] | undefined): Promise<InlineSummary> {
    try {
      const accounts = (await link.siteAccounts(url, { icons: false })).filter((account) => !account.unsecured);
      if (otherSiteOf(url, targets)) return { state: 'acik', count: 0, codes: 0 };
      return { state: 'acik', count: accounts.length, codes: accounts.filter((account) => account.otp).length };
    } catch (error) {
      return { state: failure(error), count: 0, codes: 0 };
    }
  }

  async function list(tabId: number, frameId: number, pageId: string, mode: InlineMode): Promise<InlineList> {
    const page = await currentPage(tabId, frameId, pageId);
    if (!page) return { state: 'sayfa-degisti' };
    try {
      const accounts = await link.siteAccounts(page.url);
      const otherSite = otherSiteOf(page.url, page.targets);
      return {
        state: 'acik',
        site: siteOf(page.url) ?? '',
        accounts: mode === 'kod' ? accounts.filter((account) => account.otp) : accounts,
        ...(otherSite && { otherSite }),
      };
    } catch (error) {
      const state = failure(error);
      if (state !== 'kilitli') return { state };
      // Kilit açma düğmesinin yazısı ve cihazın adı: durum ancak kasa kilitliyken sorulur. Masaüstünde henüz kasa yoksa
      // kilit açılamaz: liste önce kasanın kurulmasını söyler (CHROME_EKLENTISI.md 6.7)
      const status = await link.status().catch(() => undefined);
      if (status?.noVault) return { state: 'kasa-yok' };
      return { state, deviceName: status?.deviceName, unlockLabel: deps.unlockLabel(status?.unlockMethod) };
    }
  }

  /**
   * Seçilen hesabı doldurur. Hesap alanın bulunduğu sayfanın sitesine ait değilse doldurulmaz: çerçeve sadece kendi
   * listelediği hesabı yollar ama arada sekme başka siteye geçmiş olabilir. Şifrelenmemiş sayfaya güvenli sitenin hesabı
   * ancak kullanıcı listede ayrıca onayladıysa gider; başka siteye gönderen forma da (H14). Doldurma sayfa kimliğiyle ve
   * sadece o çerçeveye gider; formun o anki hedefleri onaylananlardan değilse içerik betiği yazmaz.
   */
  async function fill(
    tabId: number,
    frameId: number,
    pageId: string,
    accountId: string,
    mode: InlineMode,
    allowUnsecured: boolean,
    allowOtherSite: boolean,
  ): Promise<InlineFillReply> {
    const page = await currentPage(tabId, frameId, pageId);
    if (!page) return { ok: false, reason: 'sayfa-degisti' };
    // Parola istenmeden önce: onaysız başka siteye giden forma hiçbir şey yazılmaz
    const otherSite = otherSiteOf(page.url, page.targets);
    if (otherSite && !allowOtherSite) return { ok: false, reason: 'baska-site' };
    const targets = page.targets ?? [];
    let command: PageRequest;
    let unsecured: boolean;
    try {
      const account = (await link.siteAccounts(page.url, { icons: false })).find((candidate) => candidate.id === accountId);
      if (!account || (mode === 'kod' && !account.otp)) return { ok: false, reason: 'hesap-yok' };
      unsecured = account.unsecured === true;
      if (unsecured && !allowUnsecured) return { ok: false, reason: 'onay-gerekli' };
      if (mode === 'kod') {
        // Anahtar masaüstünde kalır; sayfaya sadece o anki kod gider
        command = { type: 'FILL_ONE_TIME_CODE', pageId, code: (await link.oneTimeCode(accountId)).code, targets };
      } else {
        const credential = await link.credential(accountId);
        command = { type: 'FILL_LOGIN_FORM', pageId, username: credential.username, password: credential.password, targets };
      }
    } catch {
      return { ok: false, reason: 'baglanti' };
    }
    const reply = await deps.sendToFrame<FillReply>(tabId, frameId, command).catch(() => undefined);
    // Onay (şifrelenmemiş sayfa, başka siteye giden form) o an yazılan içindir: parola adımı kendiliğinden yazılmaz
    if (reply?.success && reply.usernameOnly && mode === 'giris' && !unsecured && !otherSite) {
      await deps.onUsernameOnly?.(tabId, page.url, accountId).catch(() => undefined);
    }
    if (reply?.success) return { ok: true };
    return { ok: false, reason: reply ? reply.reason : 'sayfa-degisti' };
  }

  /** Alt çerçevedeki alanın listesi en üst çerçevede, alanın oradaki yerinde açılır. */
  async function openForFrame(tabId: number, owner: ListOwner, mode: InlineMode, rect: FrameRect): Promise<{ ok: boolean }> {
    const inTop = await deps.rectInTop(tabId, owner.frameId, rect).catch(() => undefined);
    if (!inTop) return { ok: false };
    const shown = await deps.sendToFrame(tabId, 0, { type: 'SATIR_ICI_GOSTER', owner, mode, rect: inTop }).then(
      () => true,
      () => false,
    );
    return { ok: shown };
  }

  /**
   * İçerik betiğinin istekleri: özet her çerçeveden; listeyi açma, kapatma ve klavyeyle listeye geçme alt çerçeveden,
   * kapandı en üstten.
   */
  function fromPage(request: Record<string, unknown>, sender: Sender): Promise<unknown> | undefined {
    const page = pageFrame(sender);
    if (!page) return undefined;
    switch (request.type) {
      case 'satir-ici-ozet':
        if (request.targets !== undefined && !isTargetList(request.targets)) return undefined;
        return summary(page.url, request.targets);
      case 'satir-ici-uzak-ac':
        if (page.frameId === 0 || !isText(request.pageId) || !isMode(request.mode) || !isFrameRect(request.rect)) return undefined;
        return openForFrame(page.tabId, { frameId: page.frameId, pageId: request.pageId }, request.mode ?? 'giris', request.rect);
      case 'satir-ici-uzak-kapat':
        if (page.frameId === 0 || !isText(request.pageId)) return undefined;
        return deps.sendToFrame(page.tabId, 0, { type: 'SATIR_ICI_KAPAT', owner: { frameId: page.frameId, pageId: request.pageId } }).catch(() => undefined);
      case 'satir-ici-uzak-klavye':
        // Liste kendi alanının (bu alt çerçevenin, bu belgenin) değilse üst çerçeve odağı geçirmez
        if (page.frameId === 0 || !isText(request.pageId)) return undefined;
        return deps.sendToFrame(page.tabId, 0, { type: 'SATIR_ICI_KLAVYE', owner: { frameId: page.frameId, pageId: request.pageId } }).catch(() => undefined);
      case 'satir-ici-kapandi': {
        const owner = (request.owner ?? {}) as Partial<ListOwner>;
        if (page.frameId !== 0 || !isFrameId(owner.frameId) || owner.frameId === 0 || !isText(owner.pageId)) return undefined;
        const command: InlinePageCommand = { type: 'SATIR_ICI_KAPANDI', pageId: owner.pageId, ...(request.focus === true && { focus: true }) };
        return deps.sendToFrame(page.tabId, owner.frameId, command).catch(() => undefined);
      }
      default:
        return undefined;
    }
  }

  return (message: unknown, sender: Sender): Promise<unknown> | undefined => {
    const request = message as {
      type?: unknown;
      pageId?: unknown;
      frameId?: unknown;
      accountId?: unknown;
      height?: unknown;
      mode?: unknown;
      allowUnsecured?: unknown;
      allowOtherSite?: unknown;
    } | null;
    if (typeof request?.type !== 'string') return undefined;
    if (['satir-ici-ozet', 'satir-ici-uzak-ac', 'satir-ici-uzak-kapat', 'satir-ici-uzak-klavye', 'satir-ici-kapandi'].includes(request.type)) {
      return fromPage(request, sender);
    }

    const tabId = frameTab(sender, deps.inlinePageUrl);
    if (tabId === undefined) return undefined;
    if (!isMode(request.mode)) return undefined;
    const mode: InlineMode = request.mode ?? 'giris';
    const frameId = request.frameId === undefined ? 0 : request.frameId;
    if (!isFrameId(frameId)) return undefined;
    switch (request.type) {
      case 'satir-ici-liste':
        return typeof request.pageId === 'string' ? list(tabId, frameId, request.pageId, mode) : undefined;
      case 'satir-ici-doldur':
        return typeof request.pageId === 'string' && typeof request.accountId === 'string'
          ? fill(tabId, frameId, request.pageId, request.accountId, mode, request.allowUnsecured === true, request.allowOtherSite === true)
          : undefined;
      case 'satir-ici-kilit-ac':
        return link.unlock().then(
          (): InlineUnlockReply => ({ ok: true }),
          (): InlineUnlockReply => ({ ok: false }),
        );
      // Liste her zaman en üst çerçevededir
      case 'satir-ici-kapat':
        return deps.sendToFrame(tabId, 0, { type: 'SATIR_ICI_KAPAT' }).catch(() => undefined);
      case 'satir-ici-boyut':
        return typeof request.height === 'number'
          ? deps.sendToFrame(tabId, 0, { type: 'SATIR_ICI_BOYUT', height: request.height }).catch(() => undefined)
          : undefined;
      default:
        return undefined;
    }
  };
}
