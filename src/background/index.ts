import { ChromeDesktopLinkService } from '../services/desktopLink/ChromeDesktopLinkService';
import { pageIcon } from '../services/browserTab/pageIcon';
import { applyPendingTurnOff } from '../services/browserAutofill/ChromeBrowserAutofillSettingsService';
import type { UnlockMethod } from '../services/secretStore/SecretStore';
import { unlockLabel } from '../ui/format';
import type { PageInfo } from '../contentScript/messages';
import { createCaptureHandler, type KeyValueStore, type SavePromptShown } from './capture';
import { rectInTop, shownInTop } from './frames';
import { createBackgroundHandler } from './inline';
import { createSecondStep } from './secondStep';
import { opensWelcome, welcomePagePath } from '../ui/extensionWelcome';

// Arka plan çalışanı: sayfadaki alan içi doldurmanın ve kaydetme önerisinin masaüstü bağlantısı. Kimliği açılır
// pencere üretir; burada kimlik yoksa tarayıcı eşleştirilmemiş sayılır. Bağlantı boşta kalınca kapanır.
const mac = /Mac OS X|Macintosh/.test(navigator.userAgent);
const link = new ChromeDesktopLinkService({ createClient: false });
const labelOf = (method?: string) => unlockLabel((method as UnlockMethod | undefined) ?? 'none', mac ? 'macos' : 'windows');
const sendToFrame = <T>(tabId: number, frameId: number, message: unknown) => chrome.tabs.sendMessage<unknown, T>(tabId, message, { frameId });
const sendToPage = <T>(tabId: number, message: unknown) => sendToFrame<T>(tabId, 0, message);
/** Çerçevenin üstü Chrome'dan (webNavigation); en üst çerçevenin üstü -1. */
const parentOf = async (tabId: number, frameId: number) => (await chrome.webNavigation.getFrame({ tabId, frameId }))?.parentFrameId;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const CAPTURE_CLEANUP = 'codeyzer.kaydetme-temizle';

function storeOf(area: chrome.storage.StorageArea): KeyValueStore & { all(): Promise<Record<string, unknown>> } {
  return {
    get: async <T>(key: string) => (await area.get(key))[key] as T | undefined,
    set: (key, value) => area.set({ [key]: value }),
    remove: (key) => area.remove(key),
    all: () => area.get(null),
  };
}

/**
 * Kaydetme önerisini sekmedeki sayfa yüklenince göster. Gönderim çoğunlukla yeni sayfaya geçer; tek sayfalık
 * uygulamada sayfa aynı kalır ve giriş sürerken form görünür kalabilir, o yüzden aynı sayfada bir süre denenir.
 * Yeni sayfada yine giriş formu varsa giriş başarısız sayılır ve öneri gösterilmez. Form bir alt çerçevedeyse
 * (Apple, Ubisoft) o çerçeveye de bakılır: üst sayfa değişmeden giriş çerçevenin içinde sürer. false: gösterilmedi
 * (giriş başarısız, sekme kapandı, sayfa hazır olmadı); yakalanan parola o zaman beklemez. token: öneri çerçevesinin tek
 * kullanımlık işareti (inceleme bulgusu H16): içerik betiği çerçeveyi onunla açar.
 */
async function showWhenReady(tabId: number, captured: { frameId: number; pageId: string; token: string }): Promise<boolean> {
  for (let attempt = 0; attempt < 24; attempt++) {
    await sleep(500);
    const tab = await chrome.tabs.get(tabId).catch(() => undefined);
    if (!tab) return false;
    if (tab.status !== 'complete') continue;
    if (captured.frameId !== 0) {
      // Çerçeve yoksa (üst sayfa değişti) yeni sayfaya bakılır
      const frame = await sendToFrame<PageInfo>(tabId, captured.frameId, { type: 'GET_TAB_INFO' }).catch(() => undefined);
      if (frame?.login === 'parola') {
        if (frame.pageId === captured.pageId) continue; // Giriş sürüyor ya da parola yanlıştı
        return false; // Çerçeve yeniden yüklendi, yine giriş formu var: giriş başarısız
      }
    }
    const reply = await sendToPage<SavePromptShown>(tabId, { type: 'KAYDET_GOSTER', token: captured.token }).catch(() => undefined);
    if (!reply) continue; // Yeni sayfanın içerik betiği henüz yüklenmedi
    if (reply.shown || captured.frameId !== 0 || reply.pageId !== captured.pageId) return reply.shown;
  }
  return false;
}

/**
 * İkinci adım bekleyen sekmelerde yeni yüklenen belgeler. Dinleyici sadece adım beklerken kayıtlıdır: Chrome çalışırken
 * eklenen dinleyiciyi de saklar ve kaldırılana kadar her sekmedeki her sayfa yükünde arka plan çalışanını uyandırır.
 * Üst düzeyde, eşzamanlı eklenir: çalışan adım beklerken uyuduysa ve bir sayfa yükü için uyandıysa olay ancak böyle
 * ona ulaşır. Hemen ardından bekleyen adım yoksa kalkar (resume); adım tükenince ve süresi dolunca da kalkar.
 */
const NAVIGATIONS = { url: [{ schemes: ['http', 'https'] }] };
const onNavigated = (details: { tabId: number; frameId: number; url: string }) => void secondStep.navigated(details.tabId, details.frameId, details.url);
chrome.webNavigation.onCompleted.addListener(onNavigated, NAVIGATIONS);
let stopNavigations: ReturnType<typeof setTimeout> | undefined;
function watchNavigations(until: number | undefined): void {
  clearTimeout(stopNavigations);
  const remaining = until === undefined ? 0 : until - Date.now();
  if (remaining <= 0) {
    chrome.webNavigation.onCompleted.removeListener(onNavigated);
    return;
  }
  if (!chrome.webNavigation.onCompleted.hasListener(onNavigated)) chrome.webNavigation.onCompleted.addListener(onNavigated, NAVIGATIONS);
  // Süre dolunca yeniden bakılır: o ana kadar bekleyen adımların hepsi bitmiştir
  stopNavigations = setTimeout(() => void secondStep.resume(), remaining);
}

const secondStep = createSecondStep({
  link,
  session: storeOf(chrome.storage.session),
  sendToFrame,
  framesOf: async (tabId) => (await chrome.webNavigation.getAllFrames({ tabId })) ?? [],
  // Alt çerçevedeki parola kutusu: çerçevenin kendisi de üst sayfada görünür olmalı (inceleme bulgusu H15)
  frameShown: (tabId, frameId, rect) => shownInTop({ parentOf, sendToFrame }, tabId, frameId, rect),
  watchNavigations,
});
void secondStep.resume();

const inline = createBackgroundHandler({
  link,
  sendToFrame,
  rectInTop: (tabId, frameId, rect) => rectInTop({ parentOf, sendToFrame }, tabId, frameId, rect),
  onUsernameOnly: secondStep.remember,
  inlinePageUrl: chrome.runtime.getURL('inline.html'),
  unlockLabel: labelOf,
});

const capture = createCaptureHandler({
  link,
  session: storeOf(chrome.storage.session),
  local: storeOf(chrome.storage.local),
  sendToPage,
  promptPageUrl: chrome.runtime.getURL('kaydet.html'),
  unlockLabel: labelOf,
  scheduleShow: showWhenReady,
  scheduleCleanup: (at) => void chrome.alarms.create(CAPTURE_CLEANUP, { when: at }).catch(() => undefined),
  pageIcon,
});
// Yakalanan parola iki dakikadan çok kalmaz (inceleme bulgusu C5): çalışan açılınca ve ilk süre dolunca silinir.
// Alarm çalışanı uyutmaz, uyuyanı o anda uyandırır; dinleyici bu yüzden üst düzeyde, eşzamanlı eklenir.
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === CAPTURE_CLEANUP) void capture.purge().catch(() => undefined);
});
void capture.purge().catch(() => undefined);

// Kullanıcı açılır pencereden tarayıcının bir özelliğini kapatmak için izin verdi. Açılır pencere izin penceresi
// açılınca kapanabilir: istenen özelliği arka plan da kapatır.
chrome.permissions.onAdded.addListener((permissions) => {
  if (permissions.permissions?.includes('privacy')) void applyPendingTurnOff().catch(() => undefined);
});

// İlk kurulumda karşılama sekmesi: eşleştirmeyi kendisi başlatır, kodu gösterir (CHROME_EKLENTISI.md 6.6). Dinleyici üst
// düzeyde, eşzamanlı eklenir: olay çalışanı kuran yüklemede gelir.
chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (opensWelcome(reason)) void chrome.tabs.create({ url: chrome.runtime.getURL(welcomePagePath) }).catch(() => undefined);
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const reply = inline(message, sender) ?? capture(message, sender) ?? secondStep.handle(message, sender, chrome.runtime.getURL(''));
  if (!reply) return false;
  reply.then(sendResponse, () => sendResponse(undefined));
  return true;
});
