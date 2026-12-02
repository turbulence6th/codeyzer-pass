/**
 * Codeyzer Pass'in işareti, eklentinin sayfa içi parçalarında (ARAYUZ_KURALLARI.md 5.7): alan içi simge
 * (contentScript/inline.ts) ile listenin ve kaydetme önerisinin başlığı (inline/ui.ts) aynı kaynaktan çizer, elle çizilmiş
 * kopya kalmaz (Ekim'den kalan iki şevronlu kopyalar 30 Kasım 2026'da buraya toplandı). Yollar logonun kaynağıyla aynı
 * (src/ui/components/Logo.tsx › MarkShapes, scripts/simge-isareti.mjs › MARK; ui/appIcons.test.ts denetler). İçerik
 * betiği React yüklemez: işaret düz SVG metnidir.
 */
const MARK =
  '<path d="M24 28V20.5a8 8 0 0 1 16 0V28" fill="none" stroke="#ECEEF2" stroke-width="2.8" stroke-linecap="round"/>' +
  '<rect x="17" y="28" width="30" height="24" rx="5.5" fill="#1D2127" stroke="#ECEEF2" stroke-width="2.8"/>' +
  '<path d="M24.2 37.5l2.5 2.5-2.5 2.5" fill="none" stroke="#2E6F6A" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>' +
  '<path d="M29.1 36.5l3.5 3.5-3.5 3.5" fill="none" stroke="#3DB7A8" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>' +
  '<path d="M35 35.5l4.5 4.5-4.5 4.5" fill="none" stroke="#5EEAD4" stroke-width="2.9" stroke-linecap="round" stroke-linejoin="round"/>';

/**
 * Karolu işaret, küçük boyut yöntemiyle (5.7): işaret karonun ortasında tek parça ×1,18 büyür, kilit karonun %78'i olur
 * (logonun kendisinde %67); 16–24 px'te kilit okunur kalır. Koyu karo açık alanlarda, ince çerçevesi koyu alanlarda seçilir.
 */
export const BRAND_TILE = `<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="0.5" y="0.5" width="63" height="63" rx="15.5" fill="#12151A" stroke="#2A2F37"/><g transform="translate(32 32) scale(1.18) translate(-32 -32.25)">${MARK}</g></svg>`;
