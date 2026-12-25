import { avatarTone, recordInitial } from '../app/recordView';
import type { MsgId } from '../i18n';
import { t } from '../i18n/locale';
import type { InlineFillReply, InlineList, InlineMode, InlineUnlockReply } from '../background/inline';
import type { SiteAccount } from '../services/desktopLink/DesktopLinkService';
import { avatarTones, colors } from '../ui/theme/tokens';
import { BASE_CSS, element, header, message, MIN_VISIBLE_MS, unlockText, waitingText, type Refusal } from './ui';
import { desktopPlace } from '../services/desktopLink/desktopPlace';

/** Uygulamanın yeri: Mac'te ya da bilgisayarda (metinleri seçer). */
const place = desktopPlace();

export { MIN_VISIBLE_MS };

/**
 * Sayfadaki giriş alanının altında açılan hesap listesi (inline.html). Tıklatma hilesine karşı hesap seçimi, kilit açma
 * ve onaylar tıklatma koruması sağlanmadan çalışmaz (ui.ts › ClickGuardState: tam görünür, yerinde ve imleç üstünde en az
 * MIN_VISIBLE_MS; klavyeyle yalnız kutudaki ↓ ile). Şifrelenmemiş sayfada güvenli sitenin hesabı (SiteAccount.unsecured)
 * önce uyarı gösterir, ayrıca onaylanınca doldurulur.
 */
export interface PanelDeps {
  send<T>(message: unknown): Promise<T | undefined>;
  pageId: string;
  /** Alanın çerçevesi: alt çerçevedeki giriş formu (Apple, Ubisoft); en üst çerçeve 0. */
  frameId?: number;
  /** Giriş alanı için hesaplar ya da doğrulama kodu alanı için kodu olan hesaplar. */
  mode: InlineMode;
  /** Şu anki tıklama neden kabul edilmez (ui.ts › createClickGuard); edilirse undefined. */
  refusal(): Refusal | undefined;
}

/** Reddedilen tıklamada listede çıkan ipucu: kullanıcı neden ve ne yapacağını görür. */
const REFUSALS: Record<Refusal, MsgId> = {
  gorunmuyor: 'Liste tam görünmüyor; tekrar tıkla.',
  yeni: 'Liste yeni açıldı ya da yer değiştirdi; tekrar tıkla.',
  klavye: 'Klavyeyle seçmek için kutuda ↓ tuşuna bas.',
};

export const PANEL_CSS = `${BASE_CSS}
  .hesaplar { display: flex; flex-direction: column; gap: 2px; max-height: 264px; overflow-y: auto; }
  .hesap { display: flex; align-items: center; gap: 10px; width: 100%; padding: 7px 8px; border: 0; border-radius: 8px;
    background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .hesap:hover, .hesap:focus-visible { background: ${colors.elevatedHover}; outline: none; }
  .hesap:disabled { opacity: 0.6; cursor: progress; }
  .avatar { display: grid; place-items: center; width: 30px; height: 30px; flex: none; border-radius: 8px; font-weight: 800; font-size: 13px; }
  .avatar img { width: 30px; height: 30px; border-radius: 8px; display: block; }
  .metin { min-width: 0; display: flex; flex-direction: column; }
  .ad { font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .kullanici { color: ${colors.muted}; font-size: 12px; line-height: 16px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .uyari { color: ${colors.warningText}; font-size: 12px; line-height: 16px; }
  .hedef { margin: 0; padding: 0 8px 8px; color: ${colors.warningText}; font-size: 12px; line-height: 16px; overflow-wrap: anywhere; }
`;

type FillFailure = Exclude<InlineFillReply, { ok: true }>['reason'];

const FILL_ERRORS: Record<InlineMode, Record<FillFailure, MsgId>> = {
  giris: {
    'form-yok': 'Bu sayfada giriş formu bulunamadı.',
    'sayfa-degisti': 'Sayfa değişti; parola yazılmadı.',
    'hesap-yok': 'Bu hesap artık bu siteye ait değil.',
    baglanti: 'Parola masaüstünden alınamadı.',
    'onay-gerekli': 'Bu sayfa şifrelenmemiş bağlantı kullanıyor; parola yazılmadı.',
    'baska-site': 'Bu form başka bir siteye gönderiyor; parola yazılmadı.',
  },
  kod: {
    'form-yok': 'Bu sayfada doğrulama kodu alanı bulunamadı.',
    'sayfa-degisti': 'Sayfa değişti; kod yazılmadı.',
    'hesap-yok': 'Bu hesabın bu sitede doğrulama kodu yok.',
    baglanti: 'Kod masaüstünden alınamadı.',
    'onay-gerekli': 'Bu sayfa şifrelenmemiş bağlantı kullanıyor; kod yazılmadı.',
    'baska-site': 'Bu form başka bir siteye gönderiyor; kod yazılmadı.',
  },
};
/**
 * Masaüstünün ilk cevabı bundan uzun sürerse liste boş kalmaz, beklendiği yazar (kısa beklemede yazı yanıp sönmesin).
 * Önceden liste cevap gelene kadar (en çok 15 sn) boş, koyu bir kutuydu (29 Kasım 2026).
 */
export const CONNECTING_DELAY_MS = 300;

const EMPTY: Record<InlineMode, [MsgId, MsgId]> = {
  giris: ['Bu sitede kayıtlı hesap yok.', 'Yeni kaydı araç çubuğundaki Codeyzer Pass simgesinden ekleyebilirsin.'],
  kod: ['Bu sitede doğrulama kodu olan hesap yok.', "Kodu uygulamada kaydın 'İki adımlı doğrulama' bölümünden ekleyebilirsin."],
};

/** Listeyi çizer ve kullanıcının seçimini arka plana iletir. */
export function createPanel(panel: HTMLElement, deps: PanelDeps) {
  const close = () => void deps.send({ type: 'satir-ici-kapat' });
  // Giriş kipi varsayılan; kod kipi isteklere eklenir
  const kind = { ...(deps.frameId ? { frameId: deps.frameId } : {}), ...(deps.mode === 'kod' ? { mode: 'kod' as const } : {}) };

  function hint(text: string): void {
    panel.querySelector('.ipucu')?.remove();
    panel.append(element('p', 'ipucu', text));
  }

  /** Tıklatma koruması sağlanmadıysa seçim çalışmaz (tıklatma hilesi); sebebi listede yazar. */
  function visibleEnough(): boolean {
    const refusal = deps.refusal();
    if (!refusal) return true;
    hint(t(REFUSALS[refusal]));
    return false;
  }

  async function fill(account: SiteAccount, button: HTMLButtonElement, allow: { unsecured?: boolean; otherSite?: boolean } = {}): Promise<void> {
    button.disabled = true;
    const reply = await deps.send<InlineFillReply>({
      type: 'satir-ici-doldur',
      pageId: deps.pageId,
      accountId: account.id,
      ...kind,
      ...(allow.unsecured && { allowUnsecured: true }),
      ...(allow.otherSite && { allowOtherSite: true }),
    });
    button.disabled = false;
    if (reply?.ok) return; // Sayfa doldurunca listeyi kendisi kapatır
    if (reply?.reason === 'sayfa-degisti') close();
    else hint(t(FILL_ERRORS[deps.mode][reply?.reason ?? 'baglanti']));
  }

  /** Onayın başlığı ve açıklaması: başka siteye gönderen form (H14) önce, şifrelenmemiş sayfa ona eklenir. */
  function warning(site: string, account: SiteAccount, otherSite?: string): [string, string] {
    if (!otherSite) {
      return [
        t('Bu sayfa şifrelenmemiş bağlantı kullanıyor'),
        deps.mode === 'kod'
          ? t('Ağdaki biri bu sayfaya yazılan doğrulama kodunu okuyabilir. Siteyi https:// ile açmayı dene.')
          : t('Ağdaki biri bu sayfaya yazılan parolayı okuyabilir. Siteyi https:// ile açmayı dene.'),
      ];
    }
    const form =
      deps.mode === 'kod'
        ? t('Bu sayfa {site}, ama form yazılanı {target} sitesine gönderiyor. Sayfaya sonradan eklenmiş bir form olabilir: doğrulama kodunu yalnız emin olduğun forma yaz.', { site, target: otherSite })
        : t('Bu sayfa {site}, ama form yazılanı {target} sitesine gönderiyor. Sayfaya sonradan eklenmiş bir form olabilir: parolayı yalnız emin olduğun forma yaz.', { site, target: otherSite });
    const unsecured = account.unsecured ? ` ${t('Sayfa şifrelenmemiş bağlantı da kullanıyor: ağdaki biri yazılanı okuyabilir.')}` : '';
    return [t('Bu form başka bir siteye gönderiyor'), `${form}${unsecured}`];
  }

  /**
   * Doldurmadan önce onay: şifrelenmemiş sayfada güvenli sitenin hesabı (ağdaki biri sayfaya yazılanı okuyabilir) ya da
   * başka siteye gönderen form (H14). Güvenli seçenek (Vazgeç) öndedir. "Yine de doldur" uyarı da en az MIN_VISIBLE_MS
   * görünür kaldıktan sonra çalışır: listeye yapılan çift tıklamanın ikincisi onaya denk gelmesin.
   */
  function renderConfirm(site: string, account: SiteAccount, otherSite: string | undefined, back: () => void): void {
    const shownAt = performance.now();
    const box = message(...warning(site, account, otherSite));
    const actions = element('div', 'eylemler');
    const cancel = element('button', 'dugme', t('Vazgeç'));
    cancel.type = 'button';
    cancel.addEventListener('click', back);
    const proceed = element('button', 'dugme ikincil', t('Yine de doldur'));
    proceed.type = 'button';
    proceed.addEventListener('click', () => {
      if (!visibleEnough()) return;
      if (performance.now() - shownAt < MIN_VISIBLE_MS) hint(t('Uyarı yeni açıldı; tekrar tıkla.'));
      else void fill(account, proceed, { unsecured: account.unsecured, otherSite: Boolean(otherSite) });
    });
    actions.append(cancel, proceed);
    box.append(actions);
    panel.replaceChildren(header(site), box);
  }

  /** otherSite: kutunun formu yazılanı başka bir siteye gönderiyor (H14): listede yazar, seçim onay ister. */
  function renderAccounts(site: string, accounts: SiteAccount[], otherSite?: string): void {
    panel.replaceChildren(header(site));
    if (otherSite) panel.append(element('p', 'hedef', t('Bu form yazılanı {target} sitesine gönderiyor.', { target: otherSite })));
    if (accounts.length === 0) {
      const [main, detail] = EMPTY[deps.mode];
      panel.append(message(t(main), t(detail)));
      return;
    }
    const list = element('div', 'hesaplar');
    for (const account of accounts) {
      const button = element('button', 'hesap');
      button.type = 'button';
      // Uygulamadaki avatarla aynı: sitenin simgesi (zemini içinde), yoksa aynı harf ve renk
      const avatar = element('span', 'avatar');
      if (account.icon && /^data:image\/(webp|jpeg|png);base64,/.test(account.icon)) {
        const image = document.createElement('img');
        image.src = account.icon;
        image.alt = '';
        avatar.append(image);
      } else {
        const tone = avatarTones[avatarTone(account.title)];
        avatar.textContent = recordInitial(account.title);
        avatar.style.background = tone.bg;
        avatar.style.color = tone.fg;
      }
      const text = element('span', 'metin');
      // Bağlı sitenin hesabı (CHROME_EKLENTISI.md 6.15) kendi sitesiyle: hangi sitenin hesabı olduğu görünür
      const detail = [account.username || t('Kullanıcı adı yok'), account.linkedSite].filter(Boolean).join(' · ');
      text.append(element('span', 'ad', account.title), element('span', 'kullanici', deps.mode === 'kod' ? t('{user} · doğrulama kodu', { user: detail }) : detail));
      if (account.unsecured) text.append(element('span', 'uyari', t('Şifrelenmemiş bağlantı')));
      button.append(avatar, text);
      button.addEventListener('click', () => {
        if (!visibleEnough()) return;
        if (account.unsecured || otherSite) renderConfirm(site, account, otherSite, () => renderAccounts(site, accounts, otherSite));
        else void fill(account, button);
      });
      list.append(button);
    }
    panel.append(list);
  }

  /**
   * Kilit açma da hesap seçimi gibi korunur (inceleme bulgusu C9): bir şey sızdırmaz, ama örtülmüş listeye yapılan
   * tıklama kullanıcının beklemediği bir Touch ID ya da Windows Hello penceresi açardı; onaylarsa kasa açılırdı.
   */
  function renderLocked(label: string, deviceName?: string): void {
    panel.replaceChildren(header());
    const box = message(
      t('Kasa kilitli'),
      deviceName
        ? t('{device} üzerindeki kasanın kilidini açınca hesaplar burada görünür.', { device: deviceName })
        : t('Masaüstündeki kasanın kilidini açınca hesaplar burada görünür.'),
    );
    const button = element('button', 'dugme', unlockText(label));
    button.type = 'button';
    button.addEventListener('click', async () => {
      if (!visibleEnough()) return;
      button.disabled = true;
      button.textContent = waitingText(label);
      const reply = await deps.send<InlineUnlockReply>({ type: 'satir-ici-kilit-ac' });
      if (reply?.ok) await load();
      else {
        button.disabled = false;
        button.textContent = unlockText(label);
        box.append(element('p', 'hata', t('Kilit açılamadı.')));
      }
    });
    box.append(button);
    panel.append(box);
  }

  async function load(): Promise<void> {
    const connecting =
      panel.childElementCount === 0
        ? setTimeout(() => {
            if (panel.childElementCount === 0) panel.replaceChildren(header(), message(t('Masaüstü uygulamasına bağlanılıyor…')));
          }, CONNECTING_DELAY_MS)
        : undefined;
    const list = await deps.send<InlineList>({ type: 'satir-ici-liste', pageId: deps.pageId, ...kind }).finally(() => clearTimeout(connecting));
    switch (list?.state) {
      case 'acik':
        renderAccounts(list.site, list.accounts, list.otherSite);
        break;
      case 'kilitli':
        renderLocked(list.unlockLabel, list.deviceName);
        break;
      case 'eslesmemis':
        panel.replaceChildren(
          header(),
          message(
            t('Bu tarayıcı bağlı değil.'),
            // Chrome yeni eklentinin simgesini araç çubuğuna koymaz, Uzantılar (yapboz) menüsünde saklar
            place.t(
              "Araç çubuğundaki Codeyzer Pass simgesine tıklayıp Mac'te onayla. Simge görünmüyorsa yapboz biçimli Uzantılar düğmesindedir.",
              'Araç çubuğundaki Codeyzer Pass simgesine tıklayıp bilgisayarda onayla. Simge görünmüyorsa yapboz biçimli Uzantılar düğmesindedir.',
            ),
          ),
        );
        break;
      case 'kasa-yok':
        // Masaüstünde henüz kasa yok: kilit açma düğmesi işe yaramazdı (CHROME_EKLENTISI.md 6.7)
        panel.replaceChildren(
          header(),
          message(
            t('Henüz kasa yok.'),
            place.t("Önce Mac'teki uygulamada kasanı oluştur ya da telefonuna bağlan.", 'Önce bilgisayardaki uygulamada kasanı oluştur ya da telefonuna bağlan.'),
          ),
        );
        break;
      case 'uyumsuz':
        panel.replaceChildren(header(), message(t('Codeyzer Pass bu isteği tanımadı.'), t('Uygulamayı ve eklentiyi güncelle.')));
        break;
      case 'buyuk':
        // Arama 20 sonuçla sınırlı: açılır pencerede çalışır
        panel.replaceChildren(
          header(),
          message(t('Bu sitede listeye sığmayacak kadar çok hesap var.'), t('Hesabı araç çubuğundaki Codeyzer Pass simgesinden ara.')),
        );
        break;
      case 'sayfa-degisti':
        close();
        break;
      default:
        panel.replaceChildren(
          header(),
          // Eklenti uygulamadan önce kurulmuş olabilir: nereden indirileceği de yazar
          message(
            place.t("Mac'teki uygulama açık değil.", 'Bilgisayardaki uygulama açık değil.'),
            place.t(
              "Codeyzer Pass'i aç; menü çubuğunda çalışır. Kurulu değilse pass.codeyzer.com'dan indir.",
              "Codeyzer Pass'i aç; bildirim alanında çalışır. Kurulu değilse pass.codeyzer.com'dan indir.",
            ),
          ),
        );
    }
  }

  return { load, close };
}
