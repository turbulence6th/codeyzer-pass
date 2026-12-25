import React from 'react';
import { Box } from '@mui/material';
import { avatarTone, recordInitial } from '../../app/recordView';
import { avatarTones, colors } from '../theme/tokens';
import { radius } from '../theme/styles';

const SIZES = {
  sm: { box: 38, radius: 10, font: 16 },
  md: { box: 44, radius: 12, font: 18 },
  lg: { box: 56, radius: 16, font: 24 },
};

/**
 * Kaydın simgesi: sitenin simgesi varsa o (cihazın önbelleğinden, src/app/siteIcons.ts; zemini simgenin içinde), yoksa
 * baş harf.
 */
export function RecordAvatar({ title, icon, size = 'md' }: { title: string; icon?: string; size?: keyof typeof SIZES }) {
  const tone = avatarTones[avatarTone(title)];
  const s = SIZES[size];
  const box = {
    width: s.box,
    height: s.box,
    flex: 'none',
    borderRadius: radius('small', s.radius),
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  };
  if (icon) {
    return (
      <Box
        component="img"
        src={icon}
        alt=""
        aria-hidden="true"
        draggable={false}
        sx={{ width: s.box, height: s.box, flex: 'none', borderRadius: radius('small', s.radius), display: 'block', bgcolor: colors.elevated }}
      />
    );
  }
  return (
    <Box component="span" aria-hidden="true" sx={{ ...box, bgcolor: tone.bg, color: tone.fg, fontSize: s.font, fontWeight: 800 }}>
      {recordInitial(title)}
    </Box>
  );
}
