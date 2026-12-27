import type { RecordPayload } from '../core';
import { errorReply, errorReplyOf } from '../services/desktopLink/protocol';
import type {
  AutofillAccount,
  CapturedCredentials,
  EditableRecord,
  ExtensionReply,
  ExtensionRequest,
  ExtensionRequestHandler,
  PasswordUpdate,
  SaveDecision,
} from '../services/desktopLink/protocol';
import type { SiteAccount } from '../services/desktopLink/DesktopLinkService';
import { DEFAULT_PASSWORD_OPTIONS, generatePassword } from '../utils/passwordGenerator';
import { hostOf, matchesQuery, recordTitle, siteOf, unsecuredFill } from './recordView';
import { siteMatch } from './linkedSites';
import { iconSiteOf, isIcon, recordIcon } from './siteIcons';
import type { RecordSummary } from './recordSummary';
import { UNDO_WINDOW_MS } from './VaultApp';
import type { VaultApp } from './VaultApp';

const SEARCH_LIMIT = 20;

/**
 * Masaüstündeki açık kasanın tarayıcı eklentisine cevapları. Kasa kilitliyken sadece durum ve kilit
 * istekleri cevaplanır. Parola, kullanıcı eklentide bir hesabı doldurmak, kopyalamak veya düzenlemek
 * istediğinde verilir: listeler kayıtların özetinden kurulur, yalnız istenen kayıt çözülür. Eklentiden yapılan değişiklikler kasaya yazılır ve diğer cihazlara eşitlenir.
 */
export function createExtensionGateway(
  app: VaultApp,
  options: { refreshAutofill?: (options: { ifStale: boolean }) => void } = {},
): ExtensionRequestHandler {
  return async (request: ExtensionRequest): Promise<ExtensionReply> => {
    const state = app.getState();
    const find = (accountId: string) => state.records.find((candidate) => candidate.id === accountId);
    // Mac otomatik doldurma uzantısı: öneriler yeniden yazılır (kilitliyse kilit açılınca yazılır); liste açılınca ancak
    // son yazma başarısızsa ya da eskiyse
    if (request.type === 'oneriler-tazele') {
      options.refreshAutofill?.({ ifStale: request.ifStale === true });
      return { result: true };
    }
    if (request.type === 'durum') {
      return {
        result: {
          unlocked: state.phase === 'unlocked',
          deviceName: state.self?.name ?? '',
          unlockMethod: state.unlockMethod,
          // Bu cihazda henüz kasa yok (kurulum ekranı): eklenti "Kilidi aç" yerine önce kasanın kurulmasını söyler. İsteğe
          // bağlı alan: önceki eklenti onu bilmez, kilitli sayar; önceki uygulama göndermez (CHROME_EKLENTISI.md 6.7)
          ...(state.phase === 'setup' && { noVault: true }),
        },
      };
    }
    if (request.type === 'kilitle') {
      app.lock();
      return { result: true };
    }
    if (request.type === 'kilit-ac') {
      if (state.phase === 'unlocked') return { result: true };
      if (state.phase !== 'locked') return errorReply('Bu cihazda henüz kasa yok.');
      try {
        // Touch ID Mac'te sorulur; pencere açılmaz
        await app.unlock();
        return { result: true };
      } catch (error) {
        return errorReplyOf(error, 'Kasa açılamadı.');
      }
    }
    // Eşleştirmeyi masaüstü ana süreci yapar; buraya sadece onaylı istemcilerin istekleri gelir
    if (request.type === 'eslestir') {
      return { result: true };
    }
    // Eklentinin "Parola üret"i: kasaya dokunmaz, kilitliyken de olur; parola panoya masaüstünden yazılır (H6)
    if (request.type === 'uret-kopyala') {
      try {
        await app.copy(generatePassword({ ...DEFAULT_PASSWORD_OPTIONS, length: 20 }), 'password');
        return { result: true };
      } catch (error) {
        return errorReplyOf(error, 'Parola panoya kopyalanamadı.');
      }
    }
    if (state.phase !== 'unlocked') {
      return errorReply('Kasa kilitli.', { code: 'kilitli' });
    }
    switch (request.type) {
      case 'site-hesaplari': {
        const site = siteOf(request.url);
        if (!site) return { result: [] };
        const icons = request.simgesiz ? {} : state.icons;
        const account = (record: RecordSummary, recordIcons: Record<string, string>): SiteAccount => ({
          ...toAccount(record, recordIcons),
          ...(unsecuredFill(request.url, record.metadata.url) && { unsecured: true }),
        });
        const own = state.records.filter((record) => siteOf(record.metadata.url) === site);
        // Bağlı sitelerin hesapları (6.15) sonra gelir, kendi siteleri ve simgeleriyle; az olurlar, simge her birinde
        const linked = request.bagli
          ? state.records.flatMap((record) => {
              const recordSite = siteOf(record.metadata.url);
              return recordSite && siteMatch(record.metadata.url, request.url) === 'bagli' ? [{ ...account(record, icons), linkedSite: recordSite }] : [];
            })
          : [];
        // Sitenin kendi hesaplarının simgesi aynı: yalnız ilk hesapta gider, eklenti onlara dağıtır (C11)
        return { result: [...own.map((record, index) => account(record, index === 0 ? icons : {})), ...linked] };
      }
      case 'hesaplar': {
        // Sayfanın siteleri: Chrome eklentisinin eşleştirmesi (kayıt edilebilir alan adı); bağlı siteler adreslerle (6.15)
        const pages = request.urls ?? [];
        const sites = new Set(pages.map((url) => siteOf(url)).filter((site): site is string => Boolean(site)));
        return { result: state.records.map((record) => toAutofillAccount(record, sites, pages)) };
      }
      case 'ara':
        return {
          result: request.query.trim()
            ? state.records
                .filter((record) => matchesQuery(record, request.query))
                .slice(0, SEARCH_LIMIT)
                .map((record) => toAccount(record, state.icons))
            : [],
        };
      case 'kimlik-bilgisi': {
        const payload = find(request.accountId) && (await app.revealRecord(request.accountId).catch(() => undefined));
        if (!payload) return errorReply('Kayıt bulunamadı.');
        // Eklentide doldurmak kullanıcı etkinliğidir
        app.touch();
        return { result: { username: payload.data.kullaniciAdi, password: payload.data.parola } };
      }
      case 'kopyala': {
        // Parola ve kod eklentiye gelmez: masaüstü gizli işaretleyip yazar, süresi dolunca ve kilitte siler (H6)
        const record = find(request.accountId);
        if (!record) return errorReply('Kayıt bulunamadı.');
        const code = request.field === 'kod';
        if (code && !record.otp) return errorReply('Bu hesapta doğrulama kodu yok.');
        if (!code && !record.parola) return errorReply('Bu hesapta parola yok.');
        app.touch();
        try {
          await app.copyField(record.id, code ? 'otp' : 'password');
          return { result: true };
        } catch (error) {
          return errorReplyOf(error, code ? 'Doğrulama kodu kopyalanamadı.' : 'Parola kopyalanamadı.');
        }
      }
      case 'dogrulama-kodu': {
        if (!find(request.accountId)?.otp) return errorReply('Bu hesapta doğrulama kodu yok.');
        try {
          const result = await app.currentCode(request.accountId);
          app.touch();
          return { result };
        } catch (error) {
          return errorReplyOf(error, 'Doğrulama kodunun anahtarı okunamadı.');
        }
      }
      case 'kayit-getir': {
        const record = find(request.accountId);
        const payload = record && (await app.revealRecord(record.id).catch(() => undefined));
        if (!payload) return errorReply('Kayıt bulunamadı.');
        app.touch();
        return { result: editableOf(payload) };
      }
      case 'kaydet': {
        const { record: edit, accountId } = request;
        // Eklenti kendi kimliğiyle kayıt uyduramaz: sadece var olan kayıt güncellenir
        const existing = accountId === undefined ? undefined : find(accountId);
        if (accountId !== undefined && !existing) return errorReply('Kayıt bulunamadı.');
        // Doğrulama kodu ya da geçiş anahtarı olan kayıtta parola boş kalabilir (inceleme bulgusu A10)
        if (!(edit.serviceName.trim() || edit.url.trim()) || (!edit.password && !hasOtherSecret(existing))) {
          return errorReply('Site adı ya da adresi ve parola gerekli.');
        }
        // Eklentinin göstermediği alanlar (doğrulama kodu, geçiş anahtarı, uygulama bağlantıları) korunur: değişiklik
        // kaydın tam içeriği üzerine yazılır
        const id = await app.saveRecord(
          {
            data: { kullaniciAdi: edit.username.trim(), parola: edit.password },
            metadata: { ...existing?.metadata, serviceName: edit.serviceName.trim() || undefined, url: edit.url.trim() || undefined },
          },
          existing?.id,
          // Dışarıdan gelen kayıt: mağaza değerlendirmesinin mutlu anı değil (reviewPrompt.ts)
          { external: true }
        );
        // Chrome'un sayfa için indirdiği simge: ek istek olmadan Mac'in simge önbelleğine (site simgeleri kapalıyken
        // saveIcons yazmaz)
        const site = iconSiteOf(edit.url);
        if (site && isIcon(edit.icon) && state.icons[site] !== edit.icon) {
          await app.saveIcons({ [site]: { icon: edit.icon, checkedAt: Date.now() } });
        }
        app.touch();
        return { result: { id } };
      }
      case 'sil': {
        if (!find(request.accountId)) return errorReply('Kayıt bulunamadı.');
        await app.deleteRecord(request.accountId);
        app.touch();
        return { result: true };
      }
      case 'kaydetme-karari':
        // Öneri kendiliğinden sorar, kullanıcının eylemi değil: otomatik kilit ertelenmez (H16)
        return { result: await saveDecision(state.records, request.login, (ids) => app.revealRecords(ids)) };
      case 'parola-guncelle': {
        // Karar eklentiden alınmaz, burada yeniden verilir: hâlâ bu kaydın güncellenmesi değilse bir şey yazılmaz
        const decision = await saveDecision(state.records, request.login, (ids) => app.revealRecords(ids));
        const record = find(request.accountId);
        if (decision.state !== 'guncelle' || decision.accountId !== request.accountId || !record) {
          return { result: { updated: false } satisfies PasswordUpdate };
        }
        // Yalnız parola değişir; eski parola kasada saklanmaz, birkaç dakika bellekte durur, şifreli (kullanıcının kararı)
        const id = await app.saveRecord({ data: { parola: request.login.password } }, record.id, { undoable: true });
        app.touch();
        return { result: { updated: true, id, ...(app.canUndoUpdate(id) && { undoMs: UNDO_WINDOW_MS }) } satisfies PasswordUpdate };
      }
      case 'geri-al': {
        // Süre dolduysa ya da kayıt bu arada değiştiyse bir şey yazılmaz; eklenti kullanıcıya hangisi olduğunu söyler
        const outcome = await app.undoUpdate(request.accountId);
        app.touch();
        return { result: outcome };
      }
    }
  };
}

const sameUser = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Chrome eklentisinin kaydetme önerisinin kararı (CHROME_EKLENTISI.md 6.10; inceleme bulgusu H16): kasadaki parolalar
 * eklentiye gelmez. Adaylar sitenin (kayıt edilebilir alan adı) kayıtlarıdır; bağlı sitenin (CHROME_EKLENTISI.md 6.15) aynı
 * kullanıcı adlı kaydının parolası aynıysa sorulmaz, değilse o kayıt ne güncellenir ne aday olur (kaydın sitesi değişmez). Aynı kullanıcı adının parolası aynıysa
 * sorulmaz, farklıysa ilk kaydı güncellenir, kayıt yoksa yeni kayıt önerilir. Parola değiştirmede mevcut parolası formdaki
 * eski parola olan kayıt güncellenir (kullanıcı adı yoksa sitenin bütün kayıtlarına bakılır); eşleşme yoksa kullanıcı adı
 * varsa yeni kayıt. Var olan kaydı yalnız güvenilir değer seçer (login.trusted): kullanıcının yazdığı ya da eklentinin
 * doldurduğu kullanıcı adı, değiştirmede mevcut parola. Sayfanın betikle yazdığı kullanıcı adıyla kayıt güncellenmez, yeni
 * kayıt önerilir (existing: o kayıt değişmez). Android'in kaydetmesi (savedLogins.ts) aynı karşılaştırmayı yapar; orada
 * değeri kimin yazdığı bilinmez (H11). Karşılaştırılan kayıtların parolası (reveal) yalnız bunun için çözülür.
 */
async function saveDecision(
  records: readonly RecordSummary[],
  login: CapturedCredentials,
  reveal: (ids: string[]) => Promise<Map<string, RecordPayload>>
): Promise<SaveDecision> {
  const site = siteOf(login.url);
  if (!site) return { state: 'yok' };
  const accounts = records.filter((record) => siteOf(record.metadata.url) === site);
  const same = accounts.filter((record) => sameUser(record.kullaniciAdi, login.username));
  // Bağlı sitenin aynı kullanıcılı kaydı (6.15): parolası aynıysa zaten kayıtlı, sorulmaz; değilse ne güncellenir ne aday
  // olur (kaydın sitesi değişmez, sayfanın sitesine yeni kayıt önerilir)
  const linked = login.username
    ? records.filter((record) => siteMatch(record.metadata.url, login.url) === 'bagli' && sameUser(record.kullaniciAdi, login.username))
    : [];
  const compared = [...(login.kind === 'degistir' && !login.username ? accounts : same), ...linked];
  const passwords = compared.length > 0 ? await reveal(compared.map((record) => record.id)) : new Map<string, RecordPayload>();
  const passwordOf = (record: RecordSummary) => passwords.get(record.id)?.data.parola ?? '';
  if (linked.some((record) => passwordOf(record) === login.password)) return { state: 'yok' };
  const update = (record: RecordSummary): SaveDecision => ({
    state: 'guncelle',
    accountId: record.id,
    title: recordTitle(record),
    username: record.kullaniciAdi,
  });
  const create: SaveDecision = same.length > 0 ? { state: 'yeni', existing: true } : { state: 'yeni' };

  if (login.kind === 'degistir') {
    for (const record of login.username ? same : accounts) {
      const password = passwordOf(record);
      if (password === login.password) return { state: 'yok' };
      if (login.trusted && password === login.currentPassword) return update(record);
    }
    return login.username ? create : { state: 'yok' };
  }
  if (same.some((record) => passwordOf(record) === login.password)) return { state: 'yok' };
  return same.length > 0 && login.trusted ? update(same[0]) : create;
}

function editableOf({ data, metadata }: RecordPayload): EditableRecord {
  return {
    serviceName: metadata.serviceName ?? '',
    url: metadata.url ?? '',
    username: data.kullaniciAdi ?? '',
    password: data.parola ?? '',
    ...(hasOtherSecret({ otp: Boolean(data.otp), passkey: data.passkey }) && { otherSecret: true }),
  };
}

/** Kayıtta eklentinin göstermediği gizli alan: doğrulama kodu ya da geçiş anahtarı (anahtarın kendisi eklentiye gitmez). */
function hasOtherSecret(record: { otp?: boolean; passkey?: unknown } | undefined): boolean {
  return Boolean(record?.otp || record?.passkey);
}

/** Mac otomatik doldurma uzantısının listesi: parola ve kod anahtarı verilmez, sadece olup olmadıkları; simge yok. */
function toAutofillAccount(record: RecordSummary, sites: ReadonlySet<string>, pages: readonly string[]): AutofillAccount {
  const host = hostOf(record.metadata.url);
  const site = siteOf(record.metadata.url);
  const own = Boolean(site && sites.has(site));
  // Bağlı siteden uyan (6.15): uzantı listede kaydın kendi sitesini gösterir
  const linked = Boolean(site && !own && pages.some((page) => siteMatch(record.metadata.url, page) === 'bagli'));
  return {
    id: record.id,
    title: recordTitle(record),
    username: record.kullaniciAdi,
    ...(host && { host }),
    ...(site && { site }),
    ...(record.parola && { password: true as const }),
    ...(record.otp && { otp: true as const }),
    ...((own || linked) && { matched: true as const }),
    ...(linked && { linked: true as const }),
  };
}

/** Listelerde parola ve doğrulama kodu anahtarı yoktur; sadece kodu olduğu bilinir. */
function toAccount(record: RecordSummary, icons: Record<string, string>): SiteAccount {
  const icon = recordIcon(icons, record);
  return {
    id: record.id,
    title: recordTitle(record),
    username: record.kullaniciAdi,
    ...(record.otp && { otp: true }),
    ...(icon && { icon }),
  };
}
