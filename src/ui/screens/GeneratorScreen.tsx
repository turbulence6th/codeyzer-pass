import React, { useState } from 'react';
import { Box, Button, Slider } from '@mui/material';
import { DEFAULT_PASSWORD_OPTIONS, generatePassword, PasswordGeneratorOptions } from '../../utils/passwordGenerator';
import { useCopy } from '../AppContext';
import { ToggleSwitch } from '../components/Controls';
import { Icon } from '../components/Icon';
import { Screen } from '../components/Screen';
import { StrengthBars } from '../components/StrengthBars';
import { surface, text } from '../theme/styles';
import { colors, fonts } from '../theme/tokens';
import type { MsgId } from '../../i18n';
import { useT } from '../i18n';

type CharacterOption = 'includeUppercase' | 'includeLowercase' | 'includeNumbers' | 'includeSymbols';

const CHARACTER_OPTIONS: Array<{ key: CharacterOption; label: MsgId; sample: string }> = [
  { key: 'includeUppercase', label: 'Büyük harf', sample: 'A–Z' },
  { key: 'includeLowercase', label: 'Küçük harf', sample: 'a–z' },
  { key: 'includeNumbers', label: 'Rakam', sample: '0–9' },
  { key: 'includeSymbols', label: 'Sembol', sample: '!@#' },
];

export function GeneratorScreen() {
  const t = useT();
  const copy = useCopy();
  const [options, setOptions] = useState<PasswordGeneratorOptions>({ ...DEFAULT_PASSWORD_OPTIONS, length: 20 });
  const [password, setPassword] = useState(() => generatePassword({ ...DEFAULT_PASSWORD_OPTIONS, length: 20 }));

  const update = (patch: Partial<PasswordGeneratorOptions>) => {
    const next = { ...options, ...patch };
    // En az bir karakter türü açık kalır
    if (!next.includeUppercase && !next.includeLowercase && !next.includeNumbers && !next.includeSymbols) return;
    setOptions(next);
    setPassword(generatePassword(next));
  };

  return (
    <Screen gap={2}>
      <Box component="h1" sx={text.title1}>
        {t('Üretici')}
      </Box>

      <Box sx={{ ...surface.card, p: 2.5, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <Box
          component="output"
          aria-live="polite"
          sx={{ fontFamily: fonts.mono, fontVariantLigatures: 'none', fontSize: 22, lineHeight: '32px', fontWeight: 500, overflowWrap: 'anywhere', minHeight: 64 }}
        >
          {password}
        </Box>
        <StrengthBars password={password} />
        <Box sx={{ display: 'flex', gap: 1.25 }}>
          <Button variant="contained" sx={{ flex: 1 }} onClick={() => void copy(password, 'password')}>
            <Icon name="kopyala" size={18} />
            {t('Kopyala')}
          </Button>
          <Button variant="outlined" sx={{ flex: 1 }} onClick={() => setPassword(generatePassword(options))}>
            <Icon name="yenile" size={18} />
            {t('Yenile')}
          </Button>
        </Box>
      </Box>

      <Box sx={{ ...surface.card, p: 2.5, display: 'flex', flexDirection: 'column', gap: 1 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
          <Box component="label" htmlFor="uzunluk" sx={{ fontSize: 15, fontWeight: 600 }}>
            {t('Uzunluk')}
          </Box>
          <Box component="span" sx={{ fontFamily: fonts.mono, fontVariantLigatures: 'none', fontSize: 15, color: colors.primaryText }}>
            {options.length}
          </Box>
        </Box>
        <Slider
          id="uzunluk"
          min={8}
          max={64}
          value={options.length}
          onChange={(_, value) => update({ length: value as number })}
          aria-label={t('Parola uzunluğu')}
          sx={{ color: colors.primary, '& .MuiSlider-thumb': { bgcolor: '#FFFFFF' } }}
        />
      </Box>

      <Box component="ul" sx={{ ...surface.card, m: 0, p: '4px 0', listStyle: 'none' }}>
        {CHARACTER_OPTIONS.map((option, index) => (
          <Box
            component="li"
            key={option.key}
            sx={{
              height: 52,
              display: 'flex',
              alignItems: 'center',
              gap: 1.5,
              px: '14px',
              borderTop: index === 0 ? 'none' : `1px solid ${colors.border}`,
            }}
          >
            <Box component="span" sx={{ flex: 1, fontSize: 15, fontWeight: 600 }}>
              {t(option.label)}
            </Box>
            <Box component="span" sx={{ fontFamily: fonts.mono, fontVariantLigatures: 'none', fontSize: 13, color: colors.muted }}>
              {option.sample}
            </Box>
            <ToggleSwitch checked={options[option.key]} onChange={(checked) => update({ [option.key]: checked })} label={t(option.label)} />
          </Box>
        ))}
      </Box>
    </Screen>
  );
}
