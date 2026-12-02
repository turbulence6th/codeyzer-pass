/** Eklentide aktif sekmeden okunanlar; yeni kayıt formu bunlarla doldurulur. */
export interface ActiveTab {
  url: string;
  /** Sitenin kendi bildirdiği adı (og:site_name, application-name); yoksa alan adı kullanılır. */
  serviceName?: string;
  /** Sayfadaki giriş formuna o an yazılmış değerler. */
  username?: string;
  password?: string;
  /** Sayfada doğrulama kodu alanı var (iki adımlı doğrulamanın ikinci adımı). */
  oneTimeCode?: boolean;
  /**
   * Doldurulacak giriş formunun başka kökenlere giden hedefleri (formun gönderileceği yerler). Biri başka sitedeyse
   * doldurmadan önce sorulur (inceleme bulgusu H14).
   */
  formTargets?: string[];
}

/**
 * Doldurmanın sonucu. sayfa-degisti: hesaplar gösterildikten sonra sekme başka sayfaya geçti, parola yazılmadı.
 * erisilemiyor: sayfada içerik betiği yok (chrome:// sayfaları, eklenti kurulmadan önce açılmış sekmeler).
 */
export type FillOutcome = 'dolduruldu' | 'form-yok' | 'sayfa-degisti' | 'erisilemiyor';

/**
 * Tarayıcı eklentisinde aktif sekme: sayfa bilgisini okur ve giriş formunu doldurur.
 * Sayfayla konuşmayı içerik betiği yapar; eklenti sayfaya doğrudan dokunmaz.
 */
export interface BrowserTabService {
  /** Aktif sekme; içerik betiği çalışmıyorsa sadece adres döner. */
  activeTab(): Promise<ActiveTab | null>;
  /**
   * Bilgisi en son okunan sayfadaki giriş formunu doldurur; sekme o sayfada değilse doldurmaz. Sayfada sadece kullanıcı
   * adı kutusu varsa (çok adımlı giriş) accountId'nin parolası parola kutusu çıkınca yazılır (background/secondStep.ts).
   * Form başka siteye gönderiyorsa (formTargets) ancak allowOtherSite ile yazılır: kullanıcı onayladı.
   */
  fillLogin(username: string, password: string, accountId?: string, options?: { allowOtherSite?: boolean }): Promise<FillOutcome>;
  /** Aynı sayfadaki doğrulama kodu alanına kodu yazar. */
  fillOneTimeCode(code: string): Promise<FillOutcome>;
}
