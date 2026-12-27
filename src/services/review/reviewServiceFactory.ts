import { App } from '@capacitor/app';
import { registerPlugin } from '@capacitor/core';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';
import type { ReviewService } from './ReviewService';

/**
 * Yerel eklenti `StoreReview`: iPhone'da ios/App/App/Plugins/StoreReviewPlugin.swift (StoreKit, AppStore.requestReview),
 * Android'de android/.../plugins/StoreReviewPlugin.kt (kurulum kaynağına göre Google Play'in In-App Review'u ya da
 * AppGallery'nin uygulama içi yorum penceresi; kararlar degerlendirme/StoreReviews.kt).
 */
export interface StoreReviewPlugin {
  /** requested: istek mağazaya gitti; false: bu kurulumda istenemedi (elle kurulan Android, mağazasız cihaz). */
  request(): Promise<{ requested: boolean }>;
}

export class NativeReviewService implements ReviewService {
  constructor(
    private readonly plugin: StoreReviewPlugin = registerPlugin<StoreReviewPlugin>('StoreReview'),
    private readonly appVersion: () => Promise<string> = async () => (await App.getInfo()).version
  ) {}

  isSupported(): boolean {
    return true;
  }

  async request(): Promise<boolean> {
    try {
      return (await this.plugin.request()).requested === true;
    } catch (error) {
      // Kullanıcıya hiçbir şey gösterilmez: pencere zaten çıkmayabilirdi (kota)
      console.warn('Mağaza değerlendirmesi istenemedi', error);
      return false;
    }
  }

  async version(): Promise<string> {
    try {
      return await this.appVersion();
    } catch {
      return '';
    }
  }
}

/** Masaüstü (Mac, Windows, Linux), Chrome eklentisi ve web: mağaza penceresi yok, hiçbir şey sayılmaz. */
export class UnsupportedReviewService implements ReviewService {
  isSupported(): boolean {
    return false;
  }

  async request(): Promise<boolean> {
    return false;
  }

  async version(): Promise<string> {
    return '';
  }
}

export function getReviewService(): ReviewService {
  const platform = getPlatformType();
  return platform === PlatformType.IOS || platform === PlatformType.ANDROID ? new NativeReviewService() : new UnsupportedReviewService();
}
