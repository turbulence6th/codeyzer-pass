import { registerPlugin } from '@capacitor/core';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';
import type { TextScaleService } from './TextScaleService';

export interface TextScalePlugin {
  get(): Promise<{ scale: number }>;
  addListener(event: 'changed', listener: (event: { scale: number }) => void): Promise<{ remove(): Promise<void> }>;
}

/**
 * iPhone ve Android: ios/App/App/Plugins/TextScalePlugin.swift (gövde yazısının Dynamic Type'taki boyutu / 17, değişince
 * bildirir) ve android/.../plugins/TextScalePlugin.kt (yazı tipi ölçeği; web görünümünün kendi yazı büyütmesi kapalı,
 * ayar değişince etkinlik yeniden kurulur).
 */
export class NativeTextScaleService implements TextScaleService {
  constructor(private readonly plugin: TextScalePlugin = registerPlugin<TextScalePlugin>('TextScale')) {}

  async current(): Promise<number> {
    try {
      return (await this.plugin.get()).scale;
    } catch (error) {
      console.warn('Sistemin yazı boyutu okunamadı', error);
      return 1;
    }
  }

  subscribe(listener: (scale: number) => void): () => void {
    let stopped = false;
    let handle: { remove(): Promise<void> } | undefined;
    this.plugin
      .addListener('changed', (event) => listener(event.scale))
      .then((registered) => {
        handle = registered;
        if (stopped) void registered.remove();
      })
      .catch((error) => console.warn('Yazı boyutu dinlenemedi', error));
    return () => {
      stopped = true;
      void handle?.remove();
    };
  }
}

/** Masaüstü, eklenti ve web: yazı boyutu tarayıcının ve sistemin kendi ayarına kalır. */
export class FixedTextScaleService implements TextScaleService {
  async current(): Promise<number> {
    return 1;
  }

  subscribe(): () => void {
    return () => {};
  }
}

export function getTextScaleService(): TextScaleService {
  const platform = getPlatformType();
  return platform === PlatformType.IOS || platform === PlatformType.ANDROID ? new NativeTextScaleService() : new FixedTextScaleService();
}
