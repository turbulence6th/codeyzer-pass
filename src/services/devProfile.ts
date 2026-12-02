import { getPlatformType, PlatformType } from '../utils/platformUtil';

/**
 * Geliştirme ortamında aynı tarayıcıda birden çok cihaz denemek için: ?profil=2 adresi ayrı bir depo kullanır.
 * Her sekme ayrı bir cihaz gibi davranır ve sekmeler arası eşleştirme/eşitleme denenebilir.
 * Üretim derlemesinde ve gerçek platformlarda her zaman boş döner.
 */
export function devProfile(): string {
  if (!import.meta.env.DEV || getPlatformType() !== PlatformType.WEB) return '';
  const value = new URLSearchParams(window.location.search).get('profil') ?? '';
  return /^[a-z0-9-]{1,16}$/i.test(value) ? value : '';
}

export function devProfileSuffix(): string {
  const profile = devProfile();
  return profile ? `.${profile}` : '';
}
