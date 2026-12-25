import { useEffect } from 'react';
import { getTextScaleService } from '../../services/textScale/textScaleServiceFactory';
import { rootTextScale, TEXT_SCALE_VAR } from './textScale';

/**
 * Sistemin yazı boyutunu sayfanın köküne ölçek değişkeni olarak koyar (textScale.ts; ARAYUZ_KURALLARI.md 5.6): iPhone'da
 * Dynamic Type, Android'de yazı tipi boyutu. Uygulama açıkken değişirse (iPhone) hemen uygulanır.
 */
export function useSystemTextScale(): void {
  useEffect(() => {
    const service = getTextScaleService();
    const apply = (system: number) => document.documentElement.style.setProperty(TEXT_SCALE_VAR, String(rootTextScale(system)));
    let live = true;
    void service.current().then((system) => live && apply(system));
    const stop = service.subscribe(apply);
    return () => {
      live = false;
      stop();
    };
  }, []);
}
