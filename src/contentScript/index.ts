import type { CapturedLogin } from '../background/capture';
import type { FrameRect } from '../background/frames';
import type { InlineMode, InlineSummary, ListOwner } from '../background/inline';
import { createCapture } from './capture';
import { createFrameLocator } from './frameLocator';
import { createInline } from './inline';
import { MAX_FORM_TARGETS } from '../background/formTargets';
import { createPageHandler, newPageId } from './messages';
import { createOverlay } from './overlay';
import { createSavePrompt } from './savePrompt';
import { createSecondStep, type SecondStepReply } from './secondStep';

// Eklenti parola saklamaz. Sayfa içi betik açılır pencerenin isteklerini karşılar (sayfa bilgisi, doldurma), giriş
// alanlarında Codeyzer simgesini gösterir ve kullanıcının yazdığı giriş bilgisini gönderimde kaydetme önerisi için
// arka plana iletir. Hesap listesi ve kaydetme önerisi eklentinin kendi çerçevelerinde açılır. Bütün çerçevelerde
// çalışır: giriş formu bir alt çerçevede olabilir (Apple: idmsa.apple.com, Ubisoft: connect.ubisoft.com). Liste ve
// kaydetme önerisi her zaman en üst çerçevede açılır. Kullanıcı bir hesap seçmeden sayfaya hiçbir şey yazmaz.
const pageId = newPageId();
const overlay = createOverlay();
const top = window === window.top;
const send = <T>(message: unknown) => chrome.runtime.sendMessage<unknown, T | undefined>(message).catch(() => undefined);
// Çok adımlı giriş: ilk adımda seçilen hesabın parolası, parola kutusu çıkınca
const secondStep = createSecondStep({ ask: (request) => send<SecondStepReply>({ type: 'ikinci-adim', pageId, ...request }) });

const inline = createInline({
  overlay,
  pageId,
  frameUrl: chrome.runtime.getURL('inline.html'),
  summary: (targets: string[]) => send<InlineSummary>({ type: 'satir-ici-ozet', ...(targets.length > 0 && { targets: targets.slice(0, MAX_FORM_TARGETS) }) }),
  canAutoOpen: () => !secondStep.active(),
  // Alt çerçevede liste en üst çerçevede açılır: alt çerçeve küçük olabilir
  remote: top
    ? undefined
    : {
        open: async (rect: FrameRect, mode: InlineMode) => (await send<{ ok?: boolean }>({ type: 'satir-ici-uzak-ac', pageId, mode, rect }))?.ok === true,
        close: () => void send({ type: 'satir-ici-uzak-kapat', pageId }),
        keyboard: () => void send({ type: 'satir-ici-uzak-klavye', pageId }),
      },
  onHostedClosed: (owner: ListOwner, focus: boolean) => void send({ type: 'satir-ici-kapandi', owner, ...(focus && { focus: true }) }),
});
const prompt = top ? createSavePrompt({ overlay, pageId, frameUrl: chrome.runtime.getURL('kaydet.html') }) : undefined;
const capture = createCapture({
  pageId,
  send: (captured: CapturedLogin) => void send({ type: 'kaydetme-yakala', capture: captured }),
});
const locator = createFrameLocator();
// Doldurma listenin açıldığı ya da odaktaki kutunun formuna gider (inceleme bulgusu H14)
const handle = createPageHandler(pageId, { onFilled: () => inline.close(), anchor: () => inline.anchor() });

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (inline.handle(message)) return false;
  const watching = secondStep.handle(message);
  if (watching) {
    sendResponse(watching);
    return false;
  }
  const promptReply = prompt?.handle(message);
  if (promptReply) {
    if (promptReply.reply) sendResponse(promptReply.reply);
    return false;
  }
  const reply = locator.handle(message) ?? handle(message);
  if (reply instanceof Promise) {
    // Doldurma ve çerçeve konumu cevabı iş bitince gider: kanal açık kalsın
    void reply.then(sendResponse);
    return true;
  }
  if (reply) sendResponse(reply);
  return false;
});

inline.start();
capture.start();
