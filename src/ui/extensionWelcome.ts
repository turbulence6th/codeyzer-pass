import type { DesktopStatus } from '../services/desktopLink/DesktopLinkService';

/**
 * Eklentinin karşılama sekmesi (CHROME_EKLENTISI.md 6.6; 23 Aralık 2026, ilk kullanım incelemesi): Chrome yeni eklentinin
 * simgesini Uzantılar (yapboz) menüsünde saklar, eşleştirme açılır pencerede "Bağla"ya basılınca başlıyordu; kurulumdan
 * sonra ne yapılacağını kimse söylemiyordu. Eklenti ilk kurulunca arka plan çalışanı açılır pencerenin sayfasını bir sekmede
 * açar; sekme eşleştirmeyi kendisi başlatır, masaüstünün onay penceresi doğrudan çıkar. Kod sekmede görünür kalır: kullanıcı
 * iki koddan karşılaştırıp onaylar (onay penceresi öne gelince açılır pencere kapanırdı, sekme kapanmaz).
 */
const WELCOME_FLAG = 'karsilama';

/** Arka plan çalışanının açtığı sayfa: açılır pencerenin kendisi, adresinde işaretle. */
export const welcomePagePath = `index.html?${WELCOME_FLAG}=1`;

/** chrome.runtime.onInstalled'ın sebebi: sekme yalnız ilk kurulumda açılır, güncellemede açılmaz. */
export const opensWelcome = (reason: string): boolean => reason === 'install';

export const isWelcomePage = (search: string): boolean => new URLSearchParams(search).get(WELCOME_FLAG) === '1';

/**
 * Sekme eşleştirmeyi şimdi başlatsın mı: uygulama çalışıyor, tarayıcı henüz onaylı değil, sekme önde ve odakta, daha önce
 * başlatmadı. Bir kez: reddedilen ya da cevapsız kalan onaydan sonra yeniden "Bağla"ya basılır (art arda açılan
 * pencereler kullanıcıyı onaya itmesin). Uygulama henüz açılıyorsa (`hazir-degil`: kullanıcı bir şey reddetmedi) bir kez
 * daha denenir. Uygulama kapalıysa beklenir; sekme durumu yokladıkça uygulama açılınca başlar.
 *
 * Odak: Chrome eşitlemesi eklentiyi kullanıcının öbür bilgisayarlarına da kurar, sekme orada da açılır; kimsenin önünde
 * olmadığı bir bilgisayarda onay penceresi açılmasın. Sekme arkadaysa kullanıcı ona dönünce ya da "Bağla"ya basınca başlar.
 */
export function autoPairNow({
  welcome,
  status,
  tries,
  notReady,
  focused,
}: {
  welcome: boolean;
  status: DesktopStatus | undefined;
  /** Sekmenin şimdiye kadar kendiliğinden gönderdiği `eslestir` sayısı. */
  tries: number;
  /** Son deneme `hazir-degil` cevabı aldı. */
  notReady: boolean;
  focused: boolean;
}): boolean {
  const turn = tries === 0 || (tries === 1 && notReady);
  return welcome && turn && focused && status?.connected === true && !status.paired;
}

/** Sekme önde ve odakta (görünür sekme başka pencerenin arkasında olabilir: odak da istenir). */
export function tabFocused(doc: { visibilityState: string; hasFocus(): boolean }): boolean {
  return doc.visibilityState === 'visible' && doc.hasFocus();
}

/**
 * Eşleşmiş tarayıcıda sekmenin gösterdiği: sekmede açık bir site yok, kasanın listesi yerine "bağlandı" ve sonraki adım;
 * masaüstünde henüz kasa yoksa önce o söylenir. Eşleşmemişken açılır pencerenin ekranları (undefined).
 */
export function welcomeView(status: DesktopStatus): 'bagli' | 'kasa-yok' | undefined {
  if (!status.paired) return undefined;
  return status.noVault ? 'kasa-yok' : 'bagli';
}
