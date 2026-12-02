export interface LoginItemStatus {
  /** Paketlenmemiş geliştirme sürümünde ve masaüstü dışında desteklenmez. */
  supported: boolean;
  enabled: boolean;
}

/** Bilgisayar açılınca uygulamanın arka planda (menü çubuğunda) başlaması. */
export interface LoginItemService {
  status(): Promise<LoginItemStatus>;
  setEnabled(enabled: boolean): Promise<void>;
}
