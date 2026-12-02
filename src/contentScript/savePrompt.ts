import type { SavePromptCommand, SavePromptShown } from '../background/capture';
import { isSaveToken } from '../inline/saveToken';
import { findLogin, type FindOptions } from './fields';
import { extensionMessage, FRAME_CSS, type Overlay } from './overlay';

const WIDTH = 340;
const MIN_HEIGHT = 80;
const MAX_HEIGHT = 260;
const MARGIN = 16;

const STYLE = `.oneri { position: fixed; display: block; ${FRAME_CSS} }`;

export interface SavePromptOptions {
  overlay: Overlay;
  pageId: string;
  /** Öneri çerçevesinin adresi (chrome.runtime.getURL('kaydet.html')). */
  frameUrl: string;
  findOptions?: FindOptions;
}

/**
 * Kaydetme önerisinin sayfa tarafı: arka plan isteyince sağ üstte eklentinin kendi çerçevesini (kaydet.html) açar.
 * Sayfada hâlâ görünür bir giriş formu varsa göstermez: giriş muhtemelen başarısız oldu, yanlış parola kaydedilmesin.
 * Çerçevenin adresinin sonu arka planın verdiği tek kullanımlık işarettir (inceleme bulgusu H16): çerçeve kapalı gölge
 * kökünde, sayfa adresini göremez. Yeni öneri yeni işaretle gelir, eski çerçevenin yerine yenisi açılır.
 */
export function createSavePrompt(options: SavePromptOptions) {
  const { overlay } = options;
  overlay.addStyle(STYLE);
  let frame: HTMLIFrameElement | undefined;
  let frameToken = '';
  let height = MIN_HEIGHT;

  function position(): void {
    if (!frame) return;
    const width = Math.min(WIDTH, innerWidth - 2 * MARGIN);
    frame.style.top = `${MARGIN}px`;
    frame.style.left = `${Math.round(innerWidth - width - MARGIN)}px`;
    frame.style.width = `${Math.round(width)}px`;
    frame.style.height = `${height}px`;
  }

  function open(token: string): void {
    if (frame?.isConnected && frameToken === token) return;
    frame?.remove();
    frame = document.createElement('iframe');
    frame.className = 'oneri';
    frame.title = extensionMessage('saveFrame');
    frame.src = `${options.frameUrl}#${token}`;
    frameToken = token;
    height = MIN_HEIGHT;
    overlay.root().append(frame);
    position();
  }

  function close(): void {
    frame?.remove();
    frame = undefined;
    frameToken = '';
  }

  addEventListener('resize', position, { passive: true });
  addEventListener('pagehide', close);

  return {
    close,
    /** Arka plandan gelen komut; tanınırsa cevabı (yoksa null) döner, tanınmazsa undefined. */
    handle(message: unknown): { reply: SavePromptShown | null } | undefined {
      const command = message as SavePromptCommand | null;
      switch (command?.type) {
        case 'KAYDET_GOSTER': {
          if (!isSaveToken(command.token)) return { reply: { shown: false, pageId: options.pageId } };
          const loginStillVisible = Boolean(findLogin(document, options.findOptions)?.password);
          if (!loginStillVisible) open(command.token);
          return { reply: { shown: !loginStillVisible, pageId: options.pageId } };
        }
        case 'KAYDET_KAPAT':
          close();
          return { reply: null };
        case 'KAYDET_BOYUT':
          if (typeof command.height !== 'number') return undefined;
          height = Math.min(Math.max(Math.ceil(command.height), MIN_HEIGHT), MAX_HEIGHT);
          position();
          return { reply: null };
        default:
          return undefined;
      }
    },
    /** Testler için. */
    state: () => ({ open: Boolean(frame?.isConnected), height, src: frame?.getAttribute('src') ?? undefined }),
  };
}
