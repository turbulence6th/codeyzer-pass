import { createElement, Fragment, ReactNode, useCallback, useSyncExternalStore } from 'react';
import { I18nParams, Locale, MsgId, translate } from '../i18n';
import { getLocale, subscribeLocale } from '../i18n/locale';

/**
 * Arayüzün dil kancaları (AGENTS.md 16.3): bileşen o anki dili izler, Ayarlar › Dil değişince yeniden çizilir.
 * `const t = useT(); t('Kasa kilitli')`. Bileşen dışındaki kod (biçimlendirme, hata iletileri) `src/i18n/locale.ts` › `t`
 * kullanır; onu çağıran bileşen useT'yle zaten yeniden çizilir.
 */
export function useLocale(): Locale {
  return useSyncExternalStore(subscribeLocale, getLocale);
}

export function useT(): (id: MsgId, params?: I18nParams) => string {
  const locale = useLocale();
  return useCallback((id: MsgId, params?: I18nParams) => translate(locale, id, params), [locale]);
}

/**
 * Cümle içinde vurgu: `**kalın**` işaretli metin `<strong>` olur (cümle tek anahtar kalır, parçalara bölünmez).
 * `const tx = useTx(); tx('Kasası açık cihazda **Cihaz ekle**ye dokun')`.
 */
export function useTx(): (id: MsgId, params?: I18nParams) => ReactNode {
  const locale = useLocale();
  return useCallback((id: MsgId, params?: I18nParams) => emphasize(translate(locale, id, params)), [locale]);
}

export function emphasize(text: string): ReactNode {
  return text.split('**').map((part, index) => (index % 2 === 1 ? createElement('strong', { key: index }, part) : createElement(Fragment, { key: index }, part)));
}
