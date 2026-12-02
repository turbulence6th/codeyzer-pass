import { setLanguage } from '../i18n/locale';

/**
 * Her test dosyasından önce: arayüzün dili Türkçe (kaynak dil, AGENTS.md 16). Node'un ve happy-dom'un navigator.language'ı
 * en-US'tir; kasa açılırken ayarın dili ("sistemin dili") uygulanır ve testler metinleri kaynak dilde karşılaştırır: sistemin
 * dili de Türkçe yapılır. İngilizceyi deneyen test dili kendisi değiştirir ve geri alır.
 */
if (typeof navigator !== 'undefined') Object.defineProperty(navigator, 'language', { value: 'tr-TR', configurable: true });
setLanguage('tr');
