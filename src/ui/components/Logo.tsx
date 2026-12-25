import React from 'react';
import { Box } from '@mui/material';
import { colors, fonts } from '../theme/tokens';

/** İşaretin şekilleri, 64'lük karede: ince açık asma kilit, büyüyerek parlayan üç şevron (simge seçeneği C). */
function MarkShapes() {
  return (
    <>
      <path d="M24 28V20.5a8 8 0 0 1 16 0V28" fill="none" stroke="#ECEEF2" strokeWidth="2.8" strokeLinecap="round" />
      <rect x="17" y="28" width="30" height="24" rx="5.5" fill="#1D2127" stroke="#ECEEF2" strokeWidth="2.8" />
      <path d="M24.2 37.5l2.5 2.5-2.5 2.5" fill="none" stroke="#2E6F6A" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M29.1 36.5l3.5 3.5-3.5 3.5" fill="none" stroke="#3DB7A8" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M35 35.5l4.5 4.5-4.5 4.5" fill="none" stroke={colors.primaryText} strokeWidth="2.9" strokeLinecap="round" strokeLinejoin="round" />
    </>
  );
}

/**
 * Karolu işaret: koyu karo, ince çerçeve (koyu arayüzün üstünde karo zeminden ayrılsın), işaret. Uygulama simgesinin kendisi
 * gibi; kilit, karşılama ve durum ekranlarında.
 */
export function LogoMark({ size = 48 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" style={{ flex: 'none' }}>
      <rect x="0.5" y="0.5" width="63" height="63" rx="15.5" fill="#12151A" stroke="#2A2F37" />
      <MarkShapes />
    </svg>
  );
}

/** İşaretin sınırı (çizgi kalınlığı dahil, 64'lük karede): sitenin `Logo.astro`'suyla aynı görünüm kutusu. */
const BARE = { x: 15.4, y: 10.9, width: 33.2, height: 42.7 };

/**
 * Karosuz işaret: yalnız kilit ve şevronlar, görünüm kutusu işarete kırpılır. Yalnız zemini sabit ve koyu başlıklarda
 * (masaüstünün kenar çubuğu, eklentinin açılır penceresi; ARAYUZ_KURALLARI.md 5.7): karonun yüksekliğinde işaret 1,5 kat
 * büyük (karoda işaret boyun ancak üçte ikisi). `height` işaretin yüksekliği, genişlik oranından.
 */
export function BareMark({ height = 30 }: { height?: number }) {
  return (
    <svg
      width={Math.round((height * BARE.width) / BARE.height)}
      height={height}
      viewBox={`${BARE.x} ${BARE.y} ${BARE.width} ${BARE.height}`}
      aria-hidden="true"
      style={{ flex: 'none' }}
    >
      <MarkShapes />
    </svg>
  );
}

/** Kelime işareti her platformda marka yazısında (Manrope): masaüstü arayüzü sistemin yazısını kullansa da (5.6). */
export function Wordmark({ size = 22 }: { size?: number }) {
  return (
    <Box component="span" sx={{ fontFamily: fonts.sans, fontSize: size, fontWeight: 700, letterSpacing: '-0.02em', whiteSpace: 'nowrap' }}>
      Codeyzer{' '}
      <Box component="span" sx={{ fontWeight: 800, color: colors.primaryText }}>
        Pass
      </Box>
    </Box>
  );
}
