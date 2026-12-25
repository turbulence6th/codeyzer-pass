import React from 'react';
import { Box } from '@mui/material';
import type { LiveOtp } from '../hooks';
import { colors, fonts } from '../theme/tokens';
import { useT } from '../i18n';
import { otpSecondsLeft } from '../format';

/** 6 haneli kod üçer, 8 haneli dörder gruplanır: okurken ve yazarken kolay. */
export function groupedOtp(code: string): string {
  const half = code.length === 8 ? 4 : 3;
  return `${code.slice(0, half)} ${code.slice(half)}`;
}

/** Kalan süre halkası: son beş saniyede uyarı rengi. Yanında kalan saniye yazıyla (OtpCode). */
export function OtpTimer({ otp, size = 22 }: { otp: LiveOtp; size?: number }) {
  const t = useT();
  const radius = size / 2 - 2.5;
  const circumference = 2 * Math.PI * radius;
  const ending = otp.remaining <= 5;
  return (
    <Box
      component="svg"
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={t('{seconds} saniye kaldı', { seconds: otp.remaining })}
      sx={{ flexShrink: 0, transform: 'rotate(-90deg)' }}
    >
      <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={colors.border} strokeWidth={3} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke={ending ? colors.warning : colors.primary}
        strokeWidth={3}
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - otp.remaining / otp.period)}
        style={{ transition: 'stroke-dashoffset 1s linear' }}
      />
    </Box>
  );
}

/**
 * Doğrulama kodu ve kalan süresi. Kod değişince ekran okuyucuya duyurulmaz: istenince okunur (Kodlar ekranında her kod
 * aria-live'dı, ekran okuyucu 30 sn'de bir bütün kodları okuyordu; inceleme bulgusu A17).
 */
export function OtpCode({ otp, size = 'md' }: { otp: LiveOtp; size?: 'md' | 'lg' }) {
  const ending = otp.remaining <= 5;
  return (
    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 1.25 }}>
      <Box
        component="span"
        sx={{
          fontFamily: fonts.mono,
          fontVariantLigatures: 'none',
          fontSize: size === 'lg' ? 28 : 20,
          fontWeight: 600,
          letterSpacing: '0.04em',
          color: ending ? colors.warningText : colors.text,
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {groupedOtp(otp.code)}
      </Box>
      <OtpTimer otp={otp} size={size === 'lg' ? 26 : 22} />
      {/* Halka tek başına okunmuyordu (UX denetimi): kalan saniye yazıyla da. Ekran okuyucu halkanın etiketini okur, bu
          yazı ikinci kez okunmaz; genişlik sabit, 10'dan 9'a inince kod kaymaz */}
      <Box
        component="span"
        aria-hidden="true"
        sx={{
          ml: -0.5,
          minWidth: '2.8em',
          fontSize: 12,
          fontWeight: 700,
          fontVariantNumeric: 'tabular-nums',
          whiteSpace: 'nowrap',
          color: ending ? colors.warningText : colors.muted,
        }}
      >
        {otpSecondsLeft(otp.remaining)}
      </Box>
    </Box>
  );
}
