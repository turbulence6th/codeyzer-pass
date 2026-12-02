import type { SaveOffer, SaveOfferReply, SaveReply, UndoReply } from '../background/capture';
import { t, tCount } from '../i18n/locale';
import { colors } from '../ui/theme/tokens';
import { BASE_CSS, element, header, message, MIN_VISIBLE_MS, unlockText, waitingText } from './ui';

export const SAVE_CSS = `${BASE_CSS}
  .baglanti { align-self: flex-start; margin: 8px 8px 2px; padding: 0; border: 0; background: none; color: ${colors.muted};
    font: inherit; font-size: 12px; line-height: 16px; text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
  .baglanti:hover { color: ${colors.text}; }
  .basarili { color: ${colors.successText}; }
`;

export interface SavePanelDeps {
  send<T>(message: Record<string, unknown>): Promise<T | undefined>;
  /** Öneri şu an tam görünür olalı kaç milisaniye oldu; görünür değilse undefined. */
  visibleFor(): number | undefined;
}

/** Başarı iletisinden sonra öneri bu kadar açık kalır. */
const DONE_MS = 1200;

/**
 * Kaydetme önerisi (kaydet.html): sayfanın sağ üstünde, eklentinin kendi çerçevesinde. Kaydet, Güncelle, Geri al, kilit
 * açma ve "Bu sitede sorma" tıklatma hilesine karşı öneri tam görünür olmadan ve en az MIN_VISIBLE_MS görünür kalmadan
 * çalışmaz. Parola bu sayfaya hiç gelmez: kaydetmeyi arka plan yapar. Güncellemeden sonra birkaç dakika "Geri al" çıkar
 * (inceleme bulgusu H16): önceki parola yalnız masaüstünün belleğindedir, süre dolunca öneri kapanır.
 */
export function createSavePanel(panel: HTMLElement, deps: SavePanelDeps) {
  const close = () => void deps.send({ type: 'kaydetme-kapat' });
  let undoTimer: ReturnType<typeof setTimeout> | undefined;

  function hint(text: string): void {
    panel.querySelector('.ipucu')?.remove();
    panel.append(element('p', 'ipucu', text));
  }

  /** Asıl düğmeler: öneri yeterince görünür değilse çalışmaz. */
  function guarded(action: () => Promise<void>): () => void {
    return () => {
      const visibleFor = deps.visibleFor();
      if (visibleFor === undefined || visibleFor < MIN_VISIBLE_MS) hint(t('Öneri tam görünmüyor; tekrar tıkla.'));
      else void action();
    };
  }

  function button(text: string, className: string, onClick: () => void): HTMLButtonElement {
    const node = element('button', className, text);
    node.type = 'button';
    node.addEventListener('click', onClick);
    return node;
  }

  /** Önce gerçek site, sonra kullanıcı adı (C12). */
  const accountLine = (offer: { site: string; username: string }) =>
    offer.username ? `${offer.site} · ${offer.username}` : t('{site} · kullanıcı adı yok', { site: offer.site });

  /** İş bitti: yeşil ileti, öneri birazdan kapanır. */
  function finish(text: string, detail?: string): void {
    clearTimeout(undoTimer);
    const done = message(text, detail);
    done.querySelector('.ana')?.classList.add('basarili');
    panel.replaceChildren(header(), done);
    setTimeout(close, DONE_MS);
  }

  /** Olmadı ama kullanıcı ne olduğunu bilmeli: ileti, kullanıcı kapatır. */
  function notice(text: string, detail?: string): void {
    clearTimeout(undoTimer);
    const box = message(text, detail);
    const actions = element('div', 'eylemler');
    actions.append(button(t('Tamam'), 'dugme ikincil', close));
    box.append(actions);
    panel.replaceChildren(header(), box);
  }

  async function confirm(primary: HTMLButtonElement, offer: Exclude<SaveOffer, { state: 'kilitli' }>): Promise<void> {
    primary.disabled = true;
    const reply = await deps.send<SaveReply>({ type: 'kaydetme-onayla' });
    if (reply?.ok) {
      if (offer.state === 'yeni') finish(t('Kaydedildi'));
      else if (reply.undoMs) undoable(offer, reply.undoMs);
      else finish(t('Parola güncellendi'), accountLine(offer));
      return;
    }
    primary.disabled = false;
    if (reply?.reason === 'yok') close();
    // Kasa kilitlendi ya da karar bu arada değişti (başka cihazdan kayıt geldi): öneri yeniden çizilir
    else if (reply?.reason === 'kilitli' || reply?.reason === 'degisti') await load();
    else hint(t('Kaydedilemedi: masaüstüne ulaşılamadı.'));
  }

  /** Güncellendi: süre dolana kadar "Geri al". Süre dolunca öneri kapanır; masaüstü de önceki parolayı unutur. */
  function undoable(offer: { site: string; username: string }, undoMs: number): void {
    const box = message(t('Parola güncellendi'), accountLine(offer));
    box.querySelector('.ana')?.classList.add('basarili');
    const minutes = Math.max(1, Math.round(undoMs / 60_000));
    box.append(element('p', 'ayrinti', tCount(minutes, '{count} dakika içinde geri alabilirsin.·tekil', '{count} dakika içinde geri alabilirsin.')));
    const undo = button(t('Geri al'), 'dugme', () => undefined);
    undo.addEventListener('click', guarded(() => revert(undo)));
    const actions = element('div', 'eylemler');
    actions.append(undo, button(t('Tamam'), 'dugme ikincil', close));
    box.append(actions);
    panel.replaceChildren(header(), box);
    clearTimeout(undoTimer);
    undoTimer = setTimeout(close, undoMs);
  }

  async function revert(primary: HTMLButtonElement): Promise<void> {
    primary.disabled = true;
    const reply = await deps.send<UndoReply>({ type: 'kaydetme-geri-al' });
    if (reply?.ok) {
      finish(t('Eski parola geri yüklendi'));
      return;
    }
    switch (reply?.reason) {
      case 'sure':
        notice(t('Geri alma süresi doldu: yeni parola kasada kaldı.'));
        return;
      case 'degisti':
        // Masaüstü sonraki değişikliği (başka cihazdan da) ezmez
        notice(t('Kayıt bu arada değişti: eski parola geri yüklenmedi.'));
        return;
      case 'kilitli':
        notice(t('Kasa kilitlendi: güncelleme artık geri alınamaz.'));
        return;
      default:
        primary.disabled = false;
        hint(t('Geri alınamadı: masaüstüne ulaşılamadı.'));
    }
  }

  async function unlock(primary: HTMLButtonElement, label: string): Promise<void> {
    primary.disabled = true;
    primary.textContent = waitingText(label);
    const reply = await deps.send<{ ok: boolean }>({ type: 'kaydetme-kilit-ac' });
    if (reply?.ok) {
      await load();
      return;
    }
    primary.disabled = false;
    primary.textContent = unlockText(label);
    hint(t('Kilit açılamadı.'));
  }

  async function dismiss(never: boolean): Promise<void> {
    await deps.send({ type: 'kaydetme-reddet', never });
    close();
  }

  function render(offer: SaveOffer): void {
    const later = button(t('Şimdi değil'), 'dugme ikincil', () => void dismiss(false));
    const actions = element('div', 'eylemler');
    let box: HTMLElement;
    if (offer.state === 'kilitli') {
      box = message(t('Kaydetmek için kasanın kilidini aç'), offer.site);
      const primary = button(unlockText(offer.unlockLabel), 'dugme', () => undefined);
      primary.addEventListener('click', guarded(() => unlock(primary, offer.unlockLabel)));
      actions.append(primary, later);
    } else {
      const update = offer.state === 'guncelle';
      // Kullanıcı adını sayfa yazdıysa var olan kayıt güncellenmez, yeni kayıt olarak kaydedilir (H16)
      const separate = offer.state === 'yeni' && offer.existing === true;
      box = message(
        update ? t('Parola güncellensin mi?') : separate ? t('Parola yeni kayıt olarak kaydedilsin mi?') : t('Parola kaydedilsin mi?'),
        accountLine(offer),
      );
      // Önce gerçek site; kaydın adı (sayfanın kendi bildirdiği ad olabilir) ondan sonra ve ancak siteden farklıysa (C12)
      if (offer.name.toLowerCase() !== offer.site.toLowerCase()) box.append(element('p', 'ayrinti', t('Kayıt adı: {name}', { name: offer.name })));
      if (separate) {
        box.append(element('p', 'ayrinti', t('Bu kullanıcı adının kasadaki kaydı değişmez. Güncellemek için kullanıcı adını kendin yaz ya da listeden seç.')));
      }
      const primary = button(update ? t('Güncelle') : t('Kaydet'), 'dugme', () => undefined);
      primary.addEventListener('click', guarded(() => confirm(primary, offer)));
      actions.append(primary, later);
    }
    box.append(actions);
    panel.replaceChildren(header(), box);
    if (offer.state === 'yeni') panel.append(button(t('Bu sitede sorma'), 'baglanti', guarded(() => dismiss(true))));
  }

  async function load(): Promise<void> {
    const offer = await deps.send<SaveOfferReply>({ type: 'kaydetme-oneri' });
    if (!offer || offer.state === 'yok') close();
    else render(offer);
  }

  return { load, close };
}
