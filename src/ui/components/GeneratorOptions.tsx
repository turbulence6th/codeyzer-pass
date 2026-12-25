import React, { useCallback, useMemo } from 'react';
import { Box, Slider } from '@mui/material';
import { GENERATOR_LENGTHS, GeneratorKind, GeneratorPreferences, normalizeGeneratorPreferences } from '../../utils/passwordGenerator';
import { useAppState, useRun, useVault } from '../AppContext';
import { FilterChip, ToggleSwitch } from './Controls';
import { accent, colors, fonts } from '../theme/tokens';
import { useT } from '../i18n';

/**
 * Üreticinin son kullanılan ayarları (cihaza özel, AppSettings.generator): kayıt formunun "Üret" seçenekleri ve Üretici
 * ekranı aynı ayarı okur ve yazar (ARAYUZ_KURALLARI.md 5.16).
 */
export function useGeneratorPreferences(): [GeneratorPreferences, (next: GeneratorPreferences) => void] {
  const app = useVault();
  const run = useRun();
  const { settings } = useAppState();
  const stored = useMemo(() => normalizeGeneratorPreferences(settings.generator), [settings.generator]);
  const save = useCallback((next: GeneratorPreferences) => void run(() => app.updateSettings({ generator: next })), [app, run]);
  return [stored, save];
}

/** Karışık ya da yalnız rakam (PIN). */
export function KindChips({ kind, onChange }: { kind: GeneratorKind; onChange(kind: GeneratorKind): void }) {
  const t = useT();
  return (
    <Box role="group" aria-label={t('Parola türü')} sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
      <FilterChip selected={kind === 'karisik'} onClick={() => onChange('karisik')}>
        {t('Karışık')}
      </FilterChip>
      <FilterChip selected={kind === 'pin'} onClick={() => onChange('pin')}>
        {t('Yalnız rakam (PIN)')}
      </FilterChip>
    </Box>
  );
}

/**
 * Uzunluk kaydırıcısı: türün aralığında (karışık 8–64, PIN 4–12). onChange sürüklerken, onCommit bırakınca (ayar diske
 * bırakınca yazılır).
 */
export function LengthSlider({
  id,
  kind,
  value,
  onChange,
  onCommit,
}: {
  id: string;
  kind: GeneratorKind;
  value: number;
  onChange(value: number): void;
  onCommit(value: number): void;
}) {
  const t = useT();
  const { min, max } = GENERATOR_LENGTHS[kind];
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
        <Box component="label" htmlFor={id} sx={{ fontSize: 15, fontWeight: 600 }}>
          {t('Uzunluk')}
        </Box>
        <Box component="span" sx={{ fontFamily: fonts.mono, fontVariantLigatures: 'none', fontSize: 15, color: colors.primaryText }}>
          {value}
        </Box>
      </Box>
      <Slider
        id={id}
        min={min}
        max={max}
        value={value}
        onChange={(_, next) => onChange(next as number)}
        onChangeCommitted={(_, next) => onCommit(next as number)}
        aria-label={kind === 'pin' ? t('PIN uzunluğu') : t('Parola uzunluğu')}
        sx={{ color: accent.fill, '& .MuiSlider-thumb': { bgcolor: '#FFFFFF' } }}
      />
    </Box>
  );
}

/** Kayıt formunun "Üret" seçenekleri: tür, uzunluk ve (karışıkta) semboller. Harfler ve rakamlar formda hep açıktır. */
export function FormGeneratorOptions({
  value,
  onChange,
  onCommit,
}: {
  value: GeneratorPreferences;
  onChange(next: GeneratorPreferences): void;
  onCommit(next: GeneratorPreferences): void;
}) {
  const t = useT();
  const pin = value.kind === 'pin';
  const lengthKey = pin ? 'pinLength' : 'length';
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <KindChips kind={value.kind} onChange={(kind) => onCommit({ ...value, kind })} />
      {pin && (
        <Box component="p" sx={{ m: 0, mt: -1, fontSize: 13, lineHeight: '18px', color: colors.muted }}>
          {t('Yalnız rakam isteyen siteler için (ör. bankaların 6 haneli parolası).')}
        </Box>
      )}
      <LengthSlider
        id="uret-uzunluk"
        kind={value.kind}
        value={value[lengthKey]}
        onChange={(length) => onChange({ ...value, [lengthKey]: length })}
        onCommit={(length) => onCommit({ ...value, [lengthKey]: length })}
      />
      {!pin && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Box component="span" sx={{ flex: 1, fontSize: 15, fontWeight: 600 }}>
            {t('Sembol')}
          </Box>
          <Box component="span" sx={{ fontFamily: fonts.mono, fontVariantLigatures: 'none', fontSize: 13, color: colors.muted }}>
            !@#
          </Box>
          <ToggleSwitch checked={value.symbols} onChange={(symbols) => onCommit({ ...value, symbols })} label={t('Sembol')} />
        </Box>
      )}
    </Box>
  );
}
