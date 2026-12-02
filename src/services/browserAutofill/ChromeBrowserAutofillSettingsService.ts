import type { BrowserAutofillSettingsService, BrowserAutofillSettingsStatus, BrowserFeature, BrowserFeatureState } from './BrowserAutofillSettingsService';

const PRIVACY: chrome.permissions.Permissions = { permissions: ['privacy'] };
const DISMISSED_KEY = 'codeyzer.tarayici-parola-yoneticisi.kapatildi';
/** İzin istenirken hangi özelliğin kapatılacağı: izin verilince arka plan okur. */
const PENDING_KEY = 'codeyzer.tarayici-ayari.kapatilacak';
const FEATURES: BrowserFeature[] = ['parolalar', 'form-gecmisi'];
const isFeature = (value: unknown): value is BrowserFeature => FEATURES.includes(value as BrowserFeature);

/**
 * Tarayıcıda kayıtlı parolalar sayfası. Chrome, Brave ve Chromium'da parola yöneticisinin kendi sayfası
 * (chrome://settings/passwords Chrome'da oraya yönlenir, Brave'de ayarlarda kalıyordu); Edge ve Opera'nın parola
 * sayfası ayarlarındadır (Edge oradan cüzdanına yönlendirir). chrome:// adresini Brave, Edge ve Opera kendi adlarına çevirir.
 */
export function savedPasswordsUrl(userAgent: string): string {
  return /\b(Edg|OPR)\//.test(userAgent) ? 'chrome://settings/passwords' : 'chrome://password-manager/passwords';
}

/**
 * parolalar: `credentials_enable_service` (Chromium: kapalıyken kaydetmeyi sormaz, kaydedilmişleri doldurmaya devam eder).
 * form-gecmisi: `autofill.profile_enabled`; Chromium form geçmişini (IsAutocompleteEnabled) bu ayara bağlar.
 * İzin yokken chrome.privacy hiç tanımlı değildir.
 */
const settingOf = (feature: BrowserFeature) =>
  feature === 'parolalar' ? chrome.privacy.services.passwordSavingEnabled : chrome.privacy.services.autofillAddressEnabled;

const ownedByUs = (level: chrome.types.LevelOfControl) => level === 'controllable_by_this_extension' || level === 'controlled_by_this_extension';

async function read(feature: BrowserFeature): Promise<BrowserFeatureState> {
  const setting = await settingOf(feature).get({});
  if (!setting.value) return 'kapali';
  return ownedByUs(setting.levelOfControl) ? 'acik' : 'kilitli';
}

/**
 * Özelliği kapatır; ayar eklenti kurulu ve etkin kaldıkça sürer (eklenti kaldırılınca tarayıcı kullanıcının önceki
 * ayarına döner). Kullanıcı kendisi kapattıysa dokunulmaz.
 */
async function turnOffFeature(feature: BrowserFeature): Promise<void> {
  const setting = await settingOf(feature).get({});
  if (setting.value && ownedByUs(setting.levelOfControl)) await settingOf(feature).set({ value: false });
}

/** Arka plan, izin verilince: açılır pencere izin penceresi açılınca kapanmış olabilir, istenen özelliği o kapatır. */
export async function applyPendingTurnOff(): Promise<void> {
  const feature = (await chrome.storage.local.get(PENDING_KEY))[PENDING_KEY];
  if (!isFeature(feature)) return;
  await chrome.storage.local.remove(PENDING_KEY);
  await turnOffFeature(feature);
}

export class ChromeBrowserAutofillSettingsService implements BrowserAutofillSettingsService {
  async status(): Promise<BrowserAutofillSettingsStatus> {
    const dismissed = (await chrome.storage.local.get(DISMISSED_KEY))[DISMISSED_KEY] === true;
    const granted = await chrome.permissions.contains(PRIVACY);
    const stateOf = async (feature: BrowserFeature): Promise<BrowserFeatureState> => (granted ? read(feature).catch(() => 'bilinmiyor' as const) : 'bilinmiyor');
    return { features: { parolalar: await stateOf('parolalar'), 'form-gecmisi': await stateOf('form-gecmisi') }, dismissed };
  }

  turnOff(feature: BrowserFeature): Promise<BrowserFeatureState> {
    // Dokunuş sürerken, araya bekleme girmeden: önce hangi özelliğin kapatılacağı yazılır (izin verilince arka plan
    // da okur), hemen ardından izin istenir; bekleme girerse Chrome dokunuşu kaybeder ve isteği reddeder
    const pending = chrome.storage.local.set({ [PENDING_KEY]: feature });
    const granted = chrome.permissions.request(PRIVACY);
    return (async () => {
      await pending.catch(() => undefined);
      const allowed = await granted.catch(() => false);
      await chrome.storage.local.remove(PENDING_KEY);
      if (!allowed) return 'bilinmiyor';
      await turnOffFeature(feature);
      return read(feature);
    })();
  }

  /**
   * Önce eklentinin denetimi bırakılır: kullanıcının tarayıcıdaki kendi ayarı açıksa ayarı artık tarayıcı yönetir.
   * Kendi ayarı da kapalıysa (önceden tarayıcıdan kapatılmış) anahtar dediğini yapar: açık yazılır, ayarı eklenti yönetir.
   */
  async turnOn(feature: BrowserFeature): Promise<BrowserFeatureState> {
    if (!(await chrome.permissions.contains(PRIVACY))) return 'bilinmiyor';
    const setting = settingOf(feature);
    await setting.clear({});
    const own = await setting.get({});
    if (!own.value && ownedByUs(own.levelOfControl)) await setting.set({ value: true });
    return read(feature);
  }

  async dismiss(): Promise<void> {
    await chrome.storage.local.set({ [DISMISSED_KEY]: true });
  }

  async openSaved(): Promise<void> {
    await chrome.tabs.create({ url: savedPasswordsUrl(navigator.userAgent) });
  }
}
