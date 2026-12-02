import { otherSiteOf, siteOf } from '../../app/recordView';
import type { FillReply, PageInfo, PageRequest } from '../../contentScript/messages';
import { ActiveTab, BrowserTabService, FillOutcome } from './BrowserTabService';

/** Alt çerçevelerin cevabı en çok bu kadar beklenir (çerçeve donmuş ya da içerik betiği yok). */
const FRAME_TIMEOUT_MS = 400;

interface Target {
  tabId: number;
  frameId: number;
  pageId: string;
  /** Formun çerçevesinin adresi ve formun başka kökenlere giden hedefleri (H14). */
  url?: string;
  targets?: string[];
}

/**
 * Chrome: aktif sekmeye activeTab izniyle erişilir, sayfa içi işler içerik betiğine mesajla yaptırılır. Doldurma,
 * bilgisi okunan sayfanın kimliğini taşır: arada sekme başka bir siteye geçtiyse yeni sayfanın içerik betiği isteği
 * reddeder ve parola o siteye yazılmaz.
 * Giriş formu üst sayfada yoksa aynı sitenin alt çerçevelerinde aranır (Apple: account.apple.com'daki idmsa.apple.com,
 * Ubisoft: connect.ubisoft.com): doldurma sadece o çerçeveye gider. Başka sitenin çerçevesine açılır pencereden
 * doldurulmaz: liste sekmedeki sitenin hesaplarıdır, onları başka sitenin formuna yazmak parolayı o siteye verirdi
 * (orada alan içi liste o çerçevenin sitesinin hesaplarını gösterir).
 */
export class ChromeBrowserTabService implements BrowserTabService {
  private login?: Target;
  private code?: Target;

  async activeTab(): Promise<ActiveTab | null> {
    const tab = await this.current();
    if (!tab?.url || tab.id === undefined) return null;
    const tabId = tab.id;
    let info: PageInfo | undefined;
    try {
      info = await this.send<PageInfo>(tabId, 0, { type: 'GET_TAB_INFO' });
    } catch {
      // İçerik betiği yok: chrome:// sayfaları veya eklenti kurulmadan önce açılmış sekmeler
    }
    if (!info?.success) return { url: tab.url };

    const top: Target = { tabId, frameId: 0, pageId: info.pageId };
    this.login = { ...top, url: info.url, targets: info.targets };
    this.code = top;
    let form: PageInfo = info;
    let oneTimeCode = info.oneTimeCode;
    if (!info.login || !info.oneTimeCode) {
      const frames = await this.sameSiteFrames(tabId, info.url);
      // Önce parola alanı olan, sonra sadece kullanıcı adı olan çerçeve (çok adımlı girişin ilk adımı)
      const login = info.login ? undefined : (frames.find((frame) => frame.info.login === 'parola') ?? frames.find((frame) => frame.info.login));
      if (login) {
        this.login = { tabId, frameId: login.frameId, pageId: login.info.pageId, url: login.info.url, targets: login.info.targets };
        form = login.info;
      }
      const code = info.oneTimeCode ? undefined : frames.find((frame) => frame.info.oneTimeCode);
      if (code) {
        this.code = { tabId, frameId: code.frameId, pageId: code.info.pageId };
        oneTimeCode = true;
      }
    }
    // Adres ve site adı üst sayfanınki (kullanıcının gördüğü), formdaki değerler formun çerçevesinden
    return {
      url: info.url,
      serviceName: info.siteName,
      username: form.username,
      password: form.password,
      oneTimeCode,
      ...(form.targets && { formTargets: form.targets }),
    };
  }

  /**
   * Formun hedeflerinden kabul edilenler: aynı sitedekiler, kullanıcı onayladıysa hepsi (H14). İçerik betiği formun o
   * anki hedeflerinden biri bunlarda yoksa yazmaz.
   */
  private allowedTargets(target: Target | undefined, allowOtherSite: boolean): string[] {
    const targets = target?.targets ?? [];
    return allowOtherSite ? targets : targets.filter((each) => !otherSiteOf(target?.url ?? '', [each]));
  }

  fillLogin(username: string, password: string, accountId?: string, options: { allowOtherSite?: boolean } = {}): Promise<FillOutcome> {
    const target = this.login;
    const targets = this.allowedTargets(target, options.allowOtherSite === true);
    const request = (pageId: string): PageRequest => ({ type: 'FILL_LOGIN_FORM', pageId, username, password, ...(targets.length > 0 && { targets }) });
    return this.fill(target, request, async (reply) => {
      // Sadece kullanıcı adı yazıldı: parola adımını arka plan bekler (açılır pencere birazdan kapanır)
      if (!reply.usernameOnly || !accountId || !target) return;
      const { tabId, frameId, pageId } = target;
      await chrome.runtime.sendMessage({ type: 'ikinci-adim-hatirla', tabId, frameId, pageId, accountId }).catch(() => undefined);
    });
  }

  fillOneTimeCode(code: string): Promise<FillOutcome> {
    return this.fill(this.code, (pageId) => ({ type: 'FILL_ONE_TIME_CODE', pageId, code }));
  }

  /** Üst sayfayla aynı sitenin alt çerçeveleri ve sayfa bilgileri, sekmedeki sırasıyla. */
  private async sameSiteFrames(tabId: number, topUrl: string): Promise<{ frameId: number; info: PageInfo }[]> {
    const site = siteOf(topUrl);
    if (!site || !chrome.webNavigation) return [];
    const frames = (await chrome.webNavigation.getAllFrames({ tabId }).catch(() => null)) ?? [];
    const candidates = frames.filter((frame) => frame.frameId !== 0 && /^https?:\/\//.test(frame.url) && siteOf(frame.url) === site);
    const infos = await Promise.all(
      candidates.map((frame) =>
        Promise.race([
          this.send<PageInfo>(tabId, frame.frameId, { type: 'GET_TAB_INFO' }).catch(() => undefined),
          new Promise<undefined>((resolve) => setTimeout(resolve, FRAME_TIMEOUT_MS)),
        ]),
      ),
    );
    return candidates.flatMap((frame, index) => {
      const info = infos[index];
      return info?.success ? [{ frameId: frame.frameId, info }] : [];
    });
  }

  private async fill(
    target: Target | undefined,
    request: (pageId: string) => PageRequest,
    onFilled?: (reply: Extract<FillReply, { success: true }>) => Promise<void>,
  ): Promise<FillOutcome> {
    if (!target) return 'erisilemiyor';
    try {
      const reply = await this.send<FillReply>(target.tabId, target.frameId, request(target.pageId));
      if (!reply) return 'erisilemiyor';
      if (!reply.success) return reply.reason;
      await onFilled?.(reply);
      return 'dolduruldu';
    } catch {
      return 'erisilemiyor';
    }
  }

  private send<T>(tabId: number, frameId: number, request: PageRequest): Promise<T | undefined> {
    return chrome.tabs.sendMessage(tabId, request, { frameId });
  }

  private async current(): Promise<chrome.tabs.Tab | undefined> {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab;
  }
}
