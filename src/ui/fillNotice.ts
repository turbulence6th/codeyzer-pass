import { t } from '../i18n/locale';
import type { SiteAccount } from '../services/desktopLink/DesktopLinkService';

export interface FillNotice {
  title: string;
  message: string;
}

/**
 * Açılır pencerede "Doldur" ve "Kodu doldur"dan önce sorulacak onay; sorulmayacaksa undefined (6.4).
 *
 * - Hesap sayfanın sitesinin hesaplarından değilse (kasada aramadan seçildi) sayfa o sitenin taklidi olabilir. Oltalama
 *   sayfasında alan içi liste boş kalır, çünkü alan adı tutmaz; arama bu korumayı sessizce aşmasın (inceleme bulgusu C10).
 * - Doldurulacak form yazılanı başka bir siteye gönderiyorsa (formSite; formun hedefi, inceleme bulgusu H14) sayfaya
 *   sonradan eklenmiş bir form olabilir. Alan içi listedeki onayla aynı metin.
 * - Sitenin hesabı şifrelenmemiş sayfada ancak masaüstü işaretlediyse sorar (`unsecured`: https'te kaydedilmiş): aramanın
 *   sonucu da sitenin listesindeyse listedeki işaretle karar verilir.
 *
 * site: sayfanın sitesi (kayıt edilebilir alan adı); siteAccounts: masaüstünün o site için verdiği hesaplar; formSite:
 * formun gönderdiği başka site (doğrulama kodunda verilmez).
 */
export function fillNotice(
  account: Pick<SiteAccount, 'id' | 'title'>,
  page: { site?: string; unsecured: boolean; siteAccounts: readonly Pick<SiteAccount, 'id' | 'unsecured'>[]; formSite?: string },
  code = false,
): FillNotice | undefined {
  if (!page.site) return undefined; // Sekmede site yok: doldurulacak sayfa da yok
  const own = page.siteAccounts.find((candidate) => candidate.id === account.id);
  const unsecuredToo = t('Sayfa şifrelenmemiş bağlantı da kullanıyor: ağdaki biri yazılanı okuyabilir.');
  if (!own) {
    const phishing = code
      ? t('{name} başka bir sitenin hesabı. Bu sayfa o sitenin taklidi olabilir: doğrulama kodunu yalnız adresinden emin olduğun sayfaya yaz.', { name: account.title })
      : t('{name} başka bir sitenin hesabı. Bu sayfa o sitenin taklidi olabilir: parolayı yalnız adresinden emin olduğun sayfaya yaz.', { name: account.title });
    const parts = [phishing];
    if (page.formSite) parts.push(t('Form da yazılanı {target} sitesine gönderiyor.', { target: page.formSite }));
    if (page.unsecured) parts.push(unsecuredToo);
    return { title: t('Bu hesap {site} için kayıtlı değil', { site: page.site }), message: parts.join(' ') };
  }
  if (page.formSite) {
    const values = { site: page.site, target: page.formSite };
    const form = code
      ? t('Bu sayfa {site}, ama form yazılanı {target} sitesine gönderiyor. Sayfaya sonradan eklenmiş bir form olabilir: doğrulama kodunu yalnız emin olduğun forma yaz.', values)
      : t('Bu sayfa {site}, ama form yazılanı {target} sitesine gönderiyor. Sayfaya sonradan eklenmiş bir form olabilir: parolayı yalnız emin olduğun forma yaz.', values);
    return { title: t('Bu form başka bir siteye gönderiyor'), message: own.unsecured ? `${form} ${unsecuredToo}` : form };
  }
  if (own.unsecured) {
    return {
      title: t('Bu sayfa şifrelenmemiş bağlantı kullanıyor'),
      message: code
        ? t('Ağdaki biri bu sayfaya yazılan doğrulama kodunu okuyabilir. Siteyi https:// ile açmayı dene.')
        : t('Ağdaki biri bu sayfaya yazılan parolayı okuyabilir. Siteyi https:// ile açmayı dene.'),
    };
  }
  return undefined;
}
