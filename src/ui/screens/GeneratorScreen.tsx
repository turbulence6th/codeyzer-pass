import React, { useState } from 'react';
import { Box, Button, ButtonBase } from '@mui/material';
import { generateFromPreferences, GeneratorPreferences } from '../../utils/passwordGenerator';
import { useCopy } from '../AppContext';
import { ToggleSwitch } from '../components/Controls';
import { KindChips, LengthSlider, useGeneratorPreferences } from '../components/GeneratorOptions';
import { Icon } from '../components/Icon';
import { PasswordText } from '../components/PasswordText';
import { Screen } from '../components/Screen';
import { StrengthBars } from '../components/StrengthBars';
import { surface, text } from '../theme/styles';
import { colors, fonts } from '../theme/tokens';
import type { MsgId } from '../../i18n';
import { useT } from '../i18n';

type CharacterOption = 'uppercase' | 'lowercase' | 'numbers' | 'symbols';

const CHARACTER_OPTIONS: Array<{ key: CharacterOption; label: MsgId; sample: string }> = [
  { key: 'uppercase', label: 'Büyük harf', sample: 'A–Z' },
  { key: 'lowercase', label: 'Küçük harf', sample: 'a–z' },
  { key: 'numbers', label: 'Rakam', sample: '0–9' },
  { key: 'symbols', label: 'Sembol', sample: '!@#' },
];

export function GeneratorScreen() {
  const t = useT();
  const copy = useCopy();
  // Cihazın son kullandığı ayarlarla açılır (kayıt formunun "Üret" seçenekleriyle ortak); değişiklik bırakınca yazılır
  const [stored, save] = useGeneratorPreferences();
  const [options, setOptions] = useState<GeneratorPreferences>(stored);
  const [password, setPassword] = useState(() => generateFromPreferences(stored, 'screen'));
  // Karakter türleri seyrek değişir: kapalı başlar, satırında açık türlerin örneği yazar (ARAYUZ_KURALLARI.md 5.18)
  const [charsOpen, setCharsOpen] = useState(false);
  const pin = options.kind === 'pin';
  const lengthKey = pin ? 'pinLength' : 'length';

  const update = (patch: Partial<GeneratorPreferences>, persist = true) => {
    const next = { ...options, ...patch };
    // En az bir karakter türü açık kalır
    if (!next.uppercase && !next.lowercase && !next.numbers && !next.symbols) return;
    setOptions(next);
    setPassword(generateFromPreferences(next, 'screen'));
    if (persist) save(next);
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
          <PasswordText password={password} />
        </Box>
        <StrengthBars password={password} />
        <Box sx={{ display: 'flex', gap: 1.25 }}>
          <Button variant="contained" sx={{ flex: 1 }} onClick={() => void copy(password, 'password')}>
            <Icon name="kopyala" size={18} />
            {t('Kopyala')}
          </Button>
          <Button variant="outlined" sx={{ flex: 1 }} onClick={() => setPassword(generateFromPreferences(options, 'screen'))}>
            <Icon name="yenile" size={18} />
            {t('Yenile')}
          </Button>
        </Box>
      </Box>

      <Box sx={{ ...surface.card, p: 2.5, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <KindChips kind={options.kind} onChange={(kind) => update({ kind })} />
        {pin && (
          <Box component="p" sx={{ m: 0, mt: -1, fontSize: 13, lineHeight: '18px', color: colors.muted }}>
            {t('Yalnız rakam isteyen siteler için (ör. bankaların 6 haneli parolası).')}
          </Box>
        )}
        <LengthSlider
          id="uzunluk"
          kind={options.kind}
          value={options[lengthKey]}
          onChange={(length) => update({ [lengthKey]: length }, false)}
          onCommit={(length) => save({ ...options, [lengthKey]: length })}
        />
      </Box>

      {!pin && (
        <Box sx={{ ...surface.card, p: '4px 0' }}>
          <ButtonBase
            onClick={() => setCharsOpen((open) => !open)}
            aria-expanded={charsOpen}
            aria-controls="karakter-turleri"
            sx={{ width: '100%', minHeight: 52, px: '14px', gap: 1.5, justifyContent: 'flex-start', textAlign: 'left', color: colors.text }}
          >
            <Box component="span" sx={{ flex: 1, fontSize: 15, fontWeight: 600 }}>
              {t('Karakter türleri')}
            </Box>
            <Box component="span" sx={{ fontFamily: fonts.mono, fontVariantLigatures: 'none', fontSize: 13, color: colors.muted }}>
              {CHARACTER_OPTIONS.filter((option) => options[option.key])
                .map((option) => option.sample)
                .join(' ')}
            </Box>
            <Box component="span" sx={{ display: 'flex', color: colors.muted, transform: charsOpen ? 'rotate(180deg)' : 'none' }}>
              <Icon name="asagi" size={18} />
            </Box>
          </ButtonBase>
          {charsOpen && (
            <Box component="ul" id="karakter-turleri" sx={{ m: 0, p: 0, listStyle: 'none' }}>
              {CHARACTER_OPTIONS.map((option) => (
                <Box
                  component="li"
                  key={option.key}
                  sx={{ height: 52, display: 'flex', alignItems: 'center', gap: 1.5, px: '14px', borderTop: `1px solid ${colors.border}` }}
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
          )}
        </Box>
      )}
    </Screen>
  );
}
