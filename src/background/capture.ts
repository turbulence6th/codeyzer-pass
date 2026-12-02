import { siteOf } from '../app/recordView';
import { isSaveToken, newSaveToken } from '../inline/saveToken';
import { LinkError, type DesktopLinkService } from '../services/desktopLink/DesktopLinkService';
import { pageOrigin, type CapturedCredentials, type SaveDecision } from '../services/desktopLink/protocol';

/**
 * "Bu parolayı kaydet". İçerik betiği kullanıcının kendi yazdığı giriş bilgisini gönderimde yakalar ve buraya iletir.
 * Yakalanan bilgi sadece bellekte durur (chrome.storage.session, diske yazılmaz; içerik betikleri okuyamaz) ve iki
 * dakika sonra silinir; öneri kapanınca, gösterilemeyince ya da sonuçlanınca hemen (inceleme bulgusu C5). Karşılaştırmayı
 * masaüstü yapar (kaydetme-karari): hesap yoksa kaydetme, parola farklıysa güncelleme önerilir, aynıysa hiçbir şey
 * sorulmaz; kasadaki parolalar eklentiye gelmez, öneri otomatik kilidi ertelemez (inceleme bulgusu H16). Öneri sayfanın
 * sağ üstünde eklentinin kendi çerçevesinde (kaydet.html) çıkar; çerçevenin istekleri yalnız o önerinin tek kullanımlık
 * işaretiyle kabul edilir (claim). Güncellemeden sonra birkaç dakika "Geri al" çıkar: önceki parola yalnız masaüstünün
 * belleğindedir. Giriş formu bir alt çerçevede olabilir (Apple, Ubisoft): site o çerçevenin adresinden alınır, öneri yine
 * en üst çerçevede çıkar.
 */
export type CaptureKind = 'giris' | 'kayit' | 'degistir' | 'kullanici-adi';

export interface CapturedLogin {
  /** giris: tek parola alanı; kayit: yeni parola ve tekrarı; degistir: mevcut + yeni parola; kullanici-adi: çok adımlı girişin ilk adımı. */
  kind: CaptureKind;
  username?: string;
  password?: string;
  currentPassword?: string;
  /** Sitenin kendi bildirdiği adı (og:site_name); yoksa alan adı. */
  siteName?: string;
  /** Yakalayan sayfanın kimliği: tek sayfalık uygulamada öneri aynı sayfada gösterilir. */
  pageId: string;
  /**
   * Var olan kaydı seçen değeri (girişte ve üyelikte kullanıcı adı, parola değiştirmede mevcut parola) kullanıcı yazdı ya
   * da eklenti doldurdu (contentScript/capture.ts). Yoksa öneri "Güncelle" demez (inceleme bulgusu H16).
   */
  trusted?: true;
}

/**
 * site: Chrome'un bildirdiği adresin kayıt edilebilir alan adı; öneri önce onu gösterir. name: kaydın adı; yeni kayıtta
 * sayfanın kendi bildirdiği ad (og:site_name, yoksa site), güncellemede kasadaki kaydın adı. Sayfanın adı sitenin yerine
 * gösterilmez: paypa1.com kendini "PayPal" diye tanıtınca öneri "PayPal · deniz" diyor, sahte sayfaya güven veriyordu
 * (inceleme bulgusu C12). existing: o kullanıcı adının kaydı var ama kullanıcı adını sayfa yazdı; yeni kayıt olarak
 * kaydedilir, var olan kayıt değişmez (H16).
 */
export type SaveOffer =
  | { state: 'yeni'; site: string; name: string; username: string; existing?: true }
  | { state: 'guncelle'; site: string; name: string; username: string; accountId: string }
  | { state: 'kilitli'; site: string; unlockLabel: string };

export type SaveOfferReply = SaveOffer | { state: 'yok' };
/**
 * undoMs: güncelleme bu kadar süre geri alınabilir ("Geri al"). degisti: karar gösterilenden farklı (arada başka cihazdan
 * kayıt geldi), bir şey yazılmadı; öneri yeniden gösterilir.
 */
export type SaveReply = { ok: true; undoMs?: number } | { ok: false; reason: 'yok' | 'kilitli' | 'baglanti' | 'degisti' };
/** "Geri al": sure: süre doldu; degisti: kayıt bu arada değişti; kilitli: kasa kilitlendi (önceki parola bellekten çıktı). */
export type UndoReply = { ok: true } | { ok: false; reason: 'sure' | 'degisti' | 'kilitli' | 'baglanti' };

/** Arka plandan sekmedeki içerik betiğine (sadece ana çerçeve). token: öneri çerçevesinin tek kullanımlık işareti. */
export type SavePromptCommand = { type: 'KAYDET_GOSTER'; token: string } | { type: 'KAYDET_KAPAT' } | { type: 'KAYDET_BOYUT'; height: number };
/** İçerik betiğinin KAYDET_GOSTER cevabı: sayfada hâlâ giriş formu varsa (giriş başarısız) gösterilmez. */
export interface SavePromptShown {
  shown: boolean;
  pageId: string;
}

export const PENDING_TTL_MS = 2 * 60_000;
/** Çok adımlı girişte ilk adımda yazılan kullanıcı adı bu kadar hatırlanır. */
export const USERNAME_TTL_MS = 5 * 60_000;
const MAX_TEXT = 2048;
export const NEVER_KEY = 'codeyzer.kaydetme.asla';

/** chrome.storage.session / local; testlerde bellekteki bir sözlük. */
export interface KeyValueStore {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
}

interface Pending {
  /** Bu yakalama: gösterilemeyen öneri yalnız kendi yakalamasını siler. */
  id: string;
  url: string;
  site: string;
  title: string;
  kind: Exclude<CaptureKind, 'kullanici-adi'>;
  username: string;
  password: string;
  currentPassword?: string;
  /** Kaydı seçen değer kullanıcının ya da eklentinin (CapturedLogin.trusted; çok adımlı girişte ilk adımın kullanıcı adı). */
  trusted?: true;
  pageId: string;
  at: number;
  /** Çerçevenin gösterdiği öneri: Kaydet ya da Güncelle onu onaylar, karar bu arada değiştiyse yeniden gösterilir. */
  shown?: SaveOffer;
}

interface RememberedUsername {
  site: string;
  username: string;
  at: number;
}

/**
 * Öneri çerçevesinin oturumu (H16): tek kullanımlık işaret ve onu ilk getiren çerçevenin belgesi. Sır taşımaz; yakalamanın
 * süresi dolsa da çerçeve kapanabilsin diye ondan ayrı durur. Yeni öneri, kapanış ya da gösterilemeyen öneri siler.
 */
interface PromptSession {
  token: string;
  holder?: string;
  at: number;
}

/** Güncellemeden sonra "Geri al": kayıt ve sürenin sonu. Önceki parola burada değil, masaüstünün belleğindedir. */
interface UndoEntry {
  accountId: string;
  until: number;
}

export interface CaptureDeps {
  link: DesktopLinkService;
  /**
   * Geçici, bellekte: yakalanan bilgi, çok adımlı girişin kullanıcı adı, öneri çerçevesinin işareti ve "Geri al"; all:
   * bütün kayıtlar (süresi dolanlar için).
   */
  session: KeyValueStore & { all(): Promise<Record<string, unknown>> };
  /** Kalıcı: "bu sitede sorma" listesi. */
  local: KeyValueStore;
  sendToPage<T>(tabId: number, message: SavePromptCommand): Promise<T | undefined>;
  /** Öneri çerçevesinin adresi (chrome.runtime.getURL('kaydet.html')). */
  promptPageUrl: string;
  unlockLabel(method?: string): string;
  /**
   * Öneri hazır: sekmedeki sayfa yüklenince göster. frameId ve pageId bilgiyi yakalayan çerçeve ve belge; token öneri
   * çerçevesinin işareti. false: gösterilemedi (giriş başarısız, sekme kapandı, sayfa hazır olmadı).
   */
  scheduleShow(tabId: number, capture: { frameId: number; pageId: string; token: string }): Promise<boolean>;
  /** Süresi dolanları silmek için bu anda yeniden bakılsın (çalışan uyusa da: chrome.alarms). */
  scheduleCleanup(at: number): void;
  /** Sayfanın simgesi Chrome'un önbelleğinden (services/browserTab/pageIcon.ts); yoksa undefined. */
  pageIcon(pageUrl: string): Promise<string | undefined>;
  now?(): number;
}

type Sender = Pick<chrome.runtime.MessageSender, 'tab' | 'frameId' | 'url' | 'documentId'>;

/** Öneri çerçevesinin istekleri (kaydet.html › savePanel.ts). */
const PROMPT_REQUESTS = new Set([
  'kaydetme-oneri',
  'kaydetme-onayla',
  'kaydetme-kilit-ac',
  'kaydetme-reddet',
  'kaydetme-geri-al',
  'kaydetme-kapat',
  'kaydetme-boyut',
]);

const isText = (value: unknown, required = false): value is string =>
  typeof value === 'string' && value.length <= MAX_TEXT && (!required || value.length > 0);
const sameUser = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const PENDING_PREFIX = 'kaydetme:';
const USERNAME_PREFIX = 'kullanici:';
const SESSION_PREFIX = 'oneri:';
const UNDO_PREFIX = 'geri-al:';
const pendingKey = (tabId: number) => `${PENDING_PREFIX}${tabId}`;
const usernameKey = (tabId: number) => `${USERNAME_PREFIX}${tabId}`;
const sessionKey = (tabId: number) => `${SESSION_PREFIX}${tabId}`;
const undoKey = (tabId: number) => `${UNDO_PREFIX}${tabId}`;

function isCapture(value: unknown): value is CapturedLogin {
  const capture = value as Partial<CapturedLogin> | null;
  if (!capture || !isText(capture.pageId, true) || !isText(capture.siteName ?? '') || !isText(capture.username ?? '')) return false;
  if (capture.trusted !== undefined && capture.trusted !== true) return false;
  switch (capture.kind) {
    case 'kullanici-adi':
      return isText(capture.username, true);
    case 'giris':
    case 'kayit':
      return isText(capture.password, true);
    case 'degistir':
      return isText(capture.password, true) && isText(capture.currentPassword, true);
    default:
      return false;
  }
}

function originOf(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return '';
  }
}

/** Öneri çerçevesinin kimliği: belgesi (Chrome 106 ve sonrası), yoksa çerçeve numarası. */
function holderOf(sender: Sender): string | undefined {
  if (typeof sender.documentId === 'string' && sender.documentId) return `belge:${sender.documentId}`;
  return typeof sender.frameId === 'number' && sender.frameId > 0 ? `cerceve:${sender.frameId}` : undefined;
}

/** Masaüstüne giden giriş: sayfanın yalnız kökeni (C3), parola değiştirmede mevcut parola. */
function credentialsOf(pending: Pending): CapturedCredentials {
  return {
    url: pageOrigin(pending.url),
    kind: pending.kind,
    username: pending.username,
    password: pending.password,
    ...(pending.kind === 'degistir' && pending.currentPassword !== undefined && { currentPassword: pending.currentPassword }),
    ...(pending.trusted && { trusted: true }),
  };
}

/** Kullanıcı gördüğünü mü onaylıyor: aynı karar, güncellemede aynı kayıt. */
function sameOffer(shown: SaveOffer | undefined, decided: SaveOffer): boolean {
  if (shown?.state !== decided.state) return false;
  if (shown.state === 'guncelle' && decided.state === 'guncelle') return shown.accountId === decided.accountId;
  if (shown.state === 'yeni' && decided.state === 'yeni') return Boolean(shown.existing) === Boolean(decided.existing);
  return true;
}

export function createCaptureHandler(deps: CaptureDeps) {
  const { link } = deps;
  const now = deps.now ?? Date.now;

  /**
   * Sekmenin öneri kayıtları sırayla okunup yazılır: aynı anda gelen istekler (yeni yakalama, çerçevenin istekleri,
   * temizlik) birbirinin yazdığını ezmesin, silineni geri yazmasın. Masaüstünü bekleyen işler sıranın dışındadır.
   */
  const queues = new Map<number, Promise<unknown>>();
  function serial<T>(tabId: number, work: () => Promise<T>): Promise<T> {
    const run = (queues.get(tabId) ?? Promise.resolve()).then(work);
    const tail = run.catch(() => undefined);
    queues.set(tabId, tail);
    void tail.then(() => {
      if (queues.get(tabId) === tail) queues.delete(tabId);
    });
    return run;
  }

  /** Sıranın içinde: süresi dolan yakalama okununca silinir. */
  async function pendingOf(tabId: number): Promise<Pending | undefined> {
    const pending = await deps.session.get<Pending>(pendingKey(tabId));
    if (pending && now() - pending.at <= PENDING_TTL_MS) return pending;
    if (pending) await deps.session.remove(pendingKey(tabId));
    return undefined;
  }

  /** Sıranın içinde: yakalama hâlâ bu yakalamaysa silinir (araya giren yenisine dokunulmaz). */
  async function removePending(tabId: number, id: string): Promise<void> {
    if ((await deps.session.get<Pending>(pendingKey(tabId)))?.id === id) await deps.session.remove(pendingKey(tabId));
  }

  /** Sıranın içinde. Öneri bitti (kaydedildi, reddedildi, kapandı): yakalanan parola ve hatırlanan kullanıcı adı silinir. */
  async function forgetCapture(tabId: number, id?: string): Promise<void> {
    if (id === undefined) await deps.session.remove(pendingKey(tabId));
    else await removePending(tabId, id);
    await deps.session.remove(usernameKey(tabId));
  }

  /** Sıranın içinde. Öneri kapandı: yakalama, "Geri al" ve çerçevenin işareti de. */
  async function forgetAll(tabId: number): Promise<void> {
    await forgetCapture(tabId);
    await deps.session.remove(undoKey(tabId));
    await deps.session.remove(sessionKey(tabId));
  }

  /** Kaydın son geçerli anı; bu modülün kaydı değilse undefined, bozuksa -∞ (silinir). */
  function lastValidAt(key: string, value: unknown): number | undefined {
    const field = (name: string) => (value as Record<string, unknown> | null | undefined)?.[name];
    const numberOr = (number: unknown, offset: number) => (typeof number === 'number' ? number + offset : -Infinity);
    if (key.startsWith(PENDING_PREFIX)) return numberOr(field('at'), PENDING_TTL_MS);
    if (key.startsWith(USERNAME_PREFIX)) return numberOr(field('at'), USERNAME_TTL_MS);
    if (key.startsWith(UNDO_PREFIX)) return numberOr(field('until'), -1);
    return undefined;
  }

  /**
   * Süresi dolan yakalamalar, kullanıcı adları ve "Geri al"lar silinir: çalışan açılınca, her yakalamada ve kalanların ilk
   * sona ereninde (çalışan o arada uyumuş olabilir). Sekme kapanışı dinlenmez: her kapanışta çalışanı uyandırırdı. Öneri
   * çerçevesinin işareti sır taşımaz, burada silinmez.
   */
  async function purge(): Promise<void> {
    let next = Infinity;
    for (const [key, value] of Object.entries(await deps.session.all())) {
      const last = lastValidAt(key, value);
      if (last === undefined) continue;
      if (now() <= last) {
        next = Math.min(next, last + 1);
        continue;
      }
      const tabId = Number(key.slice(key.indexOf(':') + 1));
      // Sıranın içinde yeniden bakılır: bu arada aynı sekmenin yeni kaydı yazılmış olabilir
      await serial(tabId, async () => {
        const current = lastValidAt(key, await deps.session.get(key));
        if (current !== undefined && now() <= current) next = Math.min(next, current + 1);
        else await deps.session.remove(key);
      });
    }
    if (next < Infinity) deps.scheduleCleanup(next);
  }

  async function neverSites(): Promise<string[]> {
    return (await deps.local.get<string[]>(NEVER_KEY)) ?? [];
  }

  /**
   * Önceki sürüm masaüstü kararı veremez (kaydetme-karari'yı bilmez). Parolalar karşılaştırma için eklentiye çekilmez
   * (H16): yalnız sitede o kullanıcı adının kaydı yoksa yeni kayıt önerilir. Varsa sorulmaz (aynı mı farklı mı
   * bilinemez); güncelleme önerilmez.
   */
  async function legacyDecision(pending: Pending): Promise<SaveDecision> {
    if (pending.kind === 'degistir' && !pending.username) return { state: 'yok' };
    const accounts = await link.siteAccounts(pending.url, { icons: false });
    return accounts.some((account) => sameUser(account.username, pending.username)) ? { state: 'yok' } : { state: 'yeni' };
  }

  /**
   * Ne önerileceğini masaüstü söyler; önerilecek bir şey yoksa undefined. Eşleştirilmemiş tarayıcıda ya da masaüstü
   * kapalıyken öneri gösterilmez. Parolalar karşılaştırma için eklentiye gelmez.
   */
  async function offerFor(pending: Pending): Promise<SaveOffer | undefined> {
    try {
      const status = await link.status();
      if (!status.paired) return undefined;
      if (!status.unlocked) return { state: 'kilitli', site: pending.site, unlockLabel: deps.unlockLabel(status.unlockMethod) };
      const decision = (await link.saveDecision(credentialsOf(pending))) ?? (await legacyDecision(pending));
      if (decision.state === 'yeni') {
        return { state: 'yeni', site: pending.site, name: pending.title, username: pending.username, ...(decision.existing === true && { existing: true }) };
      }
      if (decision.state === 'guncelle' && isText(decision.accountId, true) && isText(decision.title) && isText(decision.username)) {
        return { state: 'guncelle', site: pending.site, name: decision.title, username: decision.username, accountId: decision.accountId };
      }
      return undefined;
    } catch {
      return undefined;
    }
  }

  async function capture(tabId: number, frameId: number, url: string, captured: CapturedLogin): Promise<void> {
    try {
      await record(tabId, frameId, url, captured);
    } finally {
      await purge().catch(() => undefined);
    }
  }

  /** Sıranın içinde: çok adımlı girişin hatırlanan kullanıcı adı; süresi dolduysa silinir. */
  async function rememberedOf(tabId: number): Promise<RememberedUsername | undefined> {
    const remembered = await deps.session.get<RememberedUsername>(usernameKey(tabId));
    if (remembered && now() - remembered.at <= USERNAME_TTL_MS) return remembered;
    if (remembered) await deps.session.remove(usernameKey(tabId));
    return undefined;
  }

  async function record(tabId: number, frameId: number, url: string, captured: CapturedLogin): Promise<void> {
    const site = siteOf(url);
    if (!site || (await neverSites()).includes(site)) return;
    if (captured.kind === 'kullanici-adi') {
      const remembered: RememberedUsername = { site, username: captured.username?.trim() ?? '', at: now() };
      await serial(tabId, () => deps.session.set(usernameKey(tabId), remembered));
      return;
    }
    let username = captured.username?.trim() ?? '';
    let trusted = captured.trusted === true;
    // Çok adımlı giriş: kullanıcı adı önceki adımda yazılmıştı (ya da eklenti doldurmuştu; ilk adım yalnız onları
    // yakalar). Kullanılınca silinmez: parola yanlış yazıldıysa sonraki denemede de gerekir; öneri bitince ya da süresi
    // dolunca silinir. Parola adımı aynı kullanıcı adını gösteriyorsa da kaydı o seçer (değiştirmede mevcut parola seçer)
    const remembered = await serial(tabId, () => rememberedOf(tabId));
    if (remembered?.site === site) {
      if (!username) username = remembered.username;
      if (captured.kind !== 'degistir' && sameUser(username, remembered.username)) trusted = true;
    }
    const pending: Pending = {
      id: crypto.randomUUID(),
      url,
      site,
      title: captured.siteName?.trim() || site,
      kind: captured.kind,
      username,
      password: captured.password as string,
      currentPassword: captured.currentPassword,
      ...(trusted && { trusted: true }),
      pageId: captured.pageId,
      at: now(),
    };
    if (!(await offerFor(pending))) {
      await serial(tabId, () => deps.session.remove(pendingKey(tabId)));
      return;
    }
    const token = newSaveToken();
    await serial(tabId, async () => {
      // Yeni öneri öncekinin yerine geçer: eski çerçevenin işareti de "Geri al"ı da geçmez
      await deps.session.remove(undoKey(tabId));
      await deps.session.set(sessionKey(tabId), { token, at: now() } satisfies PromptSession);
      await deps.session.set(pendingKey(tabId), pending);
    });
    // Gösterilemeyen öneri (giriş başarısız, sekme kapandı) parolasını ve işaretini bırakır; arada gelen yeni yakalamaya dokunmaz
    void deps.scheduleShow(tabId, { frameId, pageId: captured.pageId, token }).then(
      async (shown) => {
        if (shown) return;
        await serial(tabId, async () => {
          await removePending(tabId, pending.id);
          if ((await deps.session.get<PromptSession>(sessionKey(tabId)))?.token === token) await deps.session.remove(sessionKey(tabId));
        });
      },
      () => undefined,
    );
  }

  /**
   * Öneri çerçevesi bu önerinin mi (H16). kaydet.html bütün sitelere açık: sayfa onu kendi çerçevesinde açabilir, eski bir
   * önerinin çerçevesi açık kalmış olabilir. Arka plan her öneri için tek kullanımlık bir işaret üretir, içerik betiği
   * çerçeveyi onunla açar. İşareti ilk getiren çerçevenin belgesi öneriye bağlanır, işaret bir daha kullanılamaz: sonraki
   * istekler yalnız o belgeden kabul edilir (boy bildirimi işaretsiz gelir). Yeni öneri yeni işaret getirir.
   */
  function claim(tabId: number, sender: Sender, token: unknown): Promise<PromptSession | undefined> {
    return serial(tabId, async () => {
      const session = await deps.session.get<PromptSession>(sessionKey(tabId));
      const holder = holderOf(sender);
      if (!session || !holder) return undefined;
      if (session.holder !== undefined) return session.holder === holder ? session : undefined;
      if (!isSaveToken(token) || token !== session.token) return undefined;
      const bound: PromptSession = { ...session, holder };
      await deps.session.set(sessionKey(tabId), bound);
      return bound;
    });
  }

  async function offer(tabId: number): Promise<SaveOfferReply> {
    const pending = await serial(tabId, () => pendingOf(tabId));
    const shown = pending && (await offerFor(pending));
    if (!pending || !shown) return { state: 'yok' };
    await serial(tabId, async () => {
      const current = await deps.session.get<Pending>(pendingKey(tabId));
      if (current?.id === pending.id) await deps.session.set(pendingKey(tabId), { ...current, shown });
    });
    return shown;
  }

  /**
   * Kaydeder ya da günceller; karar o anki kasaya göre yeniden verilir (arada başka cihazdan kaydedilmiş olabilir) ve
   * çerçevenin gösterdiğiyle aynı olmalıdır. Güncellemeyi masaüstü kararı bir kez daha vererek yapar.
   */
  async function confirm(tabId: number, session: PromptSession): Promise<SaveReply> {
    const pending = await serial(tabId, () => pendingOf(tabId));
    if (!pending) return { ok: false, reason: 'yok' };
    const decided = await offerFor(pending);
    if (!decided) {
      await serial(tabId, () => removePending(tabId, pending.id));
      return { ok: false, reason: 'yok' };
    }
    if (decided.state === 'kilitli') return { ok: false, reason: 'kilitli' };
    if (!sameOffer(pending.shown, decided)) return { ok: false, reason: 'degisti' };
    let undoMs: number | undefined;
    try {
      if (decided.state === 'yeni') {
        // Sayfanın simgesi Chrome'un önbelleğinden; Mac'in simge önbelleğine gider
        const icon = await deps.pageIcon(pending.url);
        await link.save({
          serviceName: pending.title,
          url: originOf(pending.url),
          username: pending.username,
          password: pending.password,
          ...(icon && { icon }),
        });
      } else {
        // Yalnız parola değişir; kaydın diğer alanları ve önceki parola eklentiye gelmez
        const update = await link.updatePassword(decided.accountId, credentialsOf(pending));
        if (!update.updated) return { ok: false, reason: 'degisti' };
        if (typeof update.undoMs === 'number' && update.undoMs > 0) undoMs = update.undoMs;
      }
    } catch {
      return { ok: false, reason: 'baglanti' };
    }
    const undoable = await serial(tabId, async () => {
      await forgetCapture(tabId, pending.id);
      // "Geri al" ancak bu öneri hâlâ açıksa: yeni bir öneri geldiyse bu çerçeve kapanıyordur
      const current = await deps.session.get<PromptSession>(sessionKey(tabId));
      if (!undoMs || decided.state !== 'guncelle' || current?.token !== session.token) return false;
      await deps.session.set(undoKey(tabId), { accountId: decided.accountId, until: now() + undoMs } satisfies UndoEntry);
      return true;
    });
    if (!undoMs || !undoable) return { ok: true };
    // Temizliğin zamanı bütün kayıtların ilk sona ereniyle yeniden kurulur (tek alarm: yalnız bunu kurmak başka sekmenin
    // yakalanan parolasının silinmesini geciktirirdi)
    await purge().catch(() => undefined);
    return { ok: true, undoMs };
  }

  /** "Geri al": önceki parolayı masaüstü kendi belleğinden yazar; süre dolduysa ya da kayıt bu arada değiştiyse yazmaz. */
  async function undo(tabId: number): Promise<UndoReply> {
    const entry = await serial(tabId, () => deps.session.get<UndoEntry>(undoKey(tabId)));
    if (!entry || now() >= entry.until) return { ok: false, reason: 'sure' };
    let reply: UndoReply;
    try {
      const outcome = await link.undoUpdate(entry.accountId);
      if (outcome === 'undone') reply = { ok: true };
      else if (outcome === 'changed') reply = { ok: false, reason: 'degisti' };
      else reply = { ok: false, reason: outcome === 'expired' ? 'sure' : 'baglanti' };
    } catch (error) {
      reply = { ok: false, reason: error instanceof LinkError && error.code === 'kilitli' ? 'kilitli' : 'baglanti' };
    }
    // Sonuç belliyse bir daha denenmez (masaüstü de önceki hali bir kez verir)
    if (reply.ok || reply.reason !== 'baglanti') await serial(tabId, () => deps.session.remove(undoKey(tabId)));
    return reply;
  }

  async function dismiss(tabId: number, never: boolean): Promise<{ ok: true }> {
    const pending = await serial(tabId, async () => {
      const current = await deps.session.get<Pending>(pendingKey(tabId));
      await forgetCapture(tabId);
      return current;
    });
    if (never && pending) {
      const sites = await neverSites();
      if (!sites.includes(pending.site)) await deps.local.set(NEVER_KEY, [...sites, pending.site]);
    }
    return { ok: true };
  }

  type PromptRequest = { type: string; never?: unknown; height?: unknown };

  function fromPrompt(tabId: number, request: PromptRequest, session: PromptSession): Promise<unknown> | undefined {
    switch (request.type) {
      case 'kaydetme-oneri':
        return offer(tabId);
      case 'kaydetme-onayla':
        return confirm(tabId, session);
      case 'kaydetme-kilit-ac':
        return link.unlock().then(
          () => ({ ok: true }),
          () => ({ ok: false }),
        );
      case 'kaydetme-reddet':
        return dismiss(tabId, request.never === true);
      case 'kaydetme-geri-al':
        return undo(tabId);
      case 'kaydetme-kapat':
        // Öneri kapandı (Escape, kaydedildi, reddedildi, Tamam): yakalanan parola ve "Geri al" beklemez
        return serial(tabId, () => forgetAll(tabId)).then(() => deps.sendToPage(tabId, { type: 'KAYDET_KAPAT' }).catch(() => undefined));
      case 'kaydetme-boyut':
        return typeof request.height === 'number'
          ? deps.sendToPage(tabId, { type: 'KAYDET_BOYUT', height: request.height }).catch(() => undefined)
          : undefined;
      default:
        return undefined;
    }
  }

  const handle = (message: unknown, sender: Sender): Promise<unknown> | undefined => {
    const request = message as { type?: unknown; capture?: unknown; never?: unknown; height?: unknown; token?: unknown } | null;
    if (request?.type === 'kaydetme-yakala') {
      // Herhangi bir çerçeveden: site Chrome'un bildirdiği çerçeve adresinden
      const tabId = sender.tab?.id;
      const frameId = sender.frameId;
      if (tabId === undefined || !Number.isInteger(frameId) || (frameId as number) < 0) return undefined;
      if (!/^https?:\/\//.test(sender.url ?? '') || !isCapture(request.capture)) return undefined;
      return capture(tabId, frameId as number, sender.url as string, request.capture);
    }

    // Öneri çerçevesinden gelen istekler: sadece eklentinin kaydet.html sayfası ve sadece bu önerinin işaretiyle (claim);
    // işaretsiz ya da başka önerinin çerçevesine cevap verilmez
    const url = sender.url ?? '';
    const own = url === deps.promptPageUrl || url.startsWith(`${deps.promptPageUrl}#`);
    const tabId = own ? sender.tab?.id : undefined;
    if (tabId === undefined || typeof request?.type !== 'string' || !PROMPT_REQUESTS.has(request.type)) return undefined;
    const promptRequest = request as PromptRequest;
    return claim(tabId, sender, request.token).then((session) => (session ? fromPrompt(tabId, promptRequest, session) : undefined));
  };
  return Object.assign(handle, { purge });
}
