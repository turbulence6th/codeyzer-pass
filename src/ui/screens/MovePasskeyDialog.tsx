import React, { useEffect, useMemo, useState } from 'react';
import { Box, Button, ButtonBase, Dialog } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { passkeyTargets } from '../../app/passkeys';
import type { RecordSummary } from '../../app/recordSummary';
import { hostOf, matchesQuery, recordTitle } from '../../app/recordView';
import { recordIcon } from '../../app/siteIcons';
import useNotifier from '../../hooks/useNotifier';
import { useAppState, useRun, useVault } from '../AppContext';
import { GhostIconButton, Notice, SearchField } from '../components/Controls';
import { Icon } from '../components/Icon';
import { RecordAvatar } from '../components/RecordAvatar';
import { useIsDesktop } from '../hooks';
import { radius, text } from '../theme/styles';
import { belowTopInset } from '../theme/theme';
import { accent, colors } from '../theme/tokens';
import { useT } from '../i18n';

/**
 * Geçiş anahtarını başka kayda taşıma (AGENTS.md 3.15): anahtar ayrı kayıt olarak geldiyse (sitede "deniz", anahtarda
 * "deniz@gmail.com") kullanıcı onu kendi hesabının kaydına taşır. Önce anahtarın sitesinin kayıtları listelenir, arama
 * bütün kasada. Anahtardan başka şeyi olmayan kayıt taşınınca silinir; pencere bunu önceden söyler.
 */
export function MovePasskeyDialog({ open, record, onClose }: { open: boolean; record: RecordSummary; onClose(): void }) {
  const t = useT();
  const app = useVault();
  const { records, icons } = useAppState();
  const run = useRun();
  const { notifySuccess } = useNotifier();
  const navigate = useNavigate();
  const desktop = useIsDesktop();
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string>();
  const [moving, setMoving] = useState(false);

  const targets = useMemo(() => passkeyTargets(records, record), [records, record]);
  // Önerilen kayıt (aynı sitede aynı kullanıcı adı) seçili açılır
  const chosen = picked ?? targets.find((candidate) => candidate.suggested)?.record.id;
  // Aramasız sadece anahtarın sitesinin kayıtları; arayınca bütün kasa
  const shown = query.trim() ? targets.filter(({ record: candidate }) => matchesQuery(candidate, query)) : targets.filter((target) => target.sameSite);
  const target = targets.find((candidate) => candidate.record.id === chosen)?.record;
  // Kaynağın anahtardan başka bir şeyi kalıyor mu: VaultApp iki kaydın tam içeriğine bakar, arayüze yalnız sonuç gelir
  const [removesSource, setRemovesSource] = useState<boolean>();
  useEffect(() => {
    setRemovesSource(undefined);
    if (!open || !target) return;
    let cancelled = false;
    app.movePasskeyRemovesSource(record.id, target.id).then(
      (removes) => !cancelled && setRemovesSource(removes),
      () => undefined
    );
    return () => {
      cancelled = true;
    };
  }, [app, open, record.id, record.hlc, target?.id, target?.hlc]); // eslint-disable-line react-hooks/exhaustive-deps
  const rpId = record.passkey?.rpId ?? '';

  const close = () => {
    setQuery('');
    setPicked(undefined);
    onClose();
  };

  const move = async () => {
    if (!target) return;
    setMoving(true);
    const done = await run(async () => {
      await app.movePasskey(record.id, target.id);
      return true;
    });
    setMoving(false);
    if (!done) return;
    notifySuccess(t('Geçiş anahtarı {name} kaydına taşındı', { name: recordTitle(target) }));
    close();
    navigate(`/kasa/${target.id}`, { replace: true });
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      fullScreen={!desktop}
      fullWidth
      maxWidth="sm"
      aria-labelledby="gecis-anahtari-tasi-basligi"
      slotProps={{ paper: { sx: desktop ? { borderRadius: radius('dialog', 20), border: `1px solid ${colors.border}` } : undefined } }}
    >
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          gap: 2,
          px: desktop ? 4 : 2.5,
          pt: desktop ? 3.5 : belowTopInset(16),
          pb: desktop ? 3.5 : 'calc(env(safe-area-inset-bottom) + 24px)',
          minHeight: desktop ? undefined : '100%',
          flexShrink: 0,
          boxSizing: 'border-box',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Box component="h2" id="gecis-anahtari-tasi-basligi" sx={{ ...text.title2, fontSize: 22, fontWeight: 800 }}>
            {t('Geçiş anahtarını taşı')}
          </Box>
          <GhostIconButton icon="kapat" label={t('Kapat')} onClick={close} />
        </Box>
        <Box component="p" sx={text.muted}>
          {t('{site} geçiş anahtarı seçtiğin kayda geçer; oradaki parola ve doğrulama kodu olduğu gibi kalır.', { site: rpId })}
        </Box>

        <SearchField value={query} onChange={setQuery} placeholder={t('Kasada ara')} label={t('Taşınacak kaydı ara')} />

        <Box component="ul" role="radiogroup" aria-label={t('Taşınacak kayıt')} sx={{ display: 'flex', flexDirection: 'column', gap: 1, m: 0, p: 0, listStyle: 'none' }}>
          {shown.map(({ record: candidate }) => {
            const selected = candidate.id === chosen;
            const title = recordTitle(candidate);
            return (
              <Box component="li" key={candidate.id}>
                <ButtonBase
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setPicked(candidate.id)}
                  sx={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1.5,
                    p: 1.25,
                    borderRadius: radius('control', 14),
                    textAlign: 'left',
                    bgcolor: colors.surface,
                    border: `1px solid ${selected ? accent.border : colors.border}`,
                  }}
                >
                  <RecordAvatar title={title} icon={recordIcon(icons, candidate)} size="sm" />
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Box sx={{ fontSize: 15, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</Box>
                    <Box sx={{ fontSize: 13, color: colors.muted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {[candidate.kullaniciAdi, hostOf(candidate.metadata.url)].filter(Boolean).join(' · ') || t('Kullanıcı adı yok')}
                    </Box>
                  </Box>
                  {selected && (
                    <Box component="span" sx={{ display: 'flex', color: accent.textLight }}>
                      <Icon name="onay" size={20} />
                    </Box>
                  )}
                </ButtonBase>
              </Box>
            );
          })}
        </Box>
        {shown.length === 0 && (
          <Box sx={{ ...text.muted, fontSize: 14 }}>
            {query.trim() ? t('Geçiş anahtarı olmayan kayıt bulunamadı.') : t('Kasada {site} için başka kayıt yok; başka bir kaydı aramayla bul.', { site: rpId })}
          </Box>
        )}

        {removesSource !== undefined && (
          <Notice tone="neutral" icon="bilgi">
            {removesSource
              ? t('Bu kayıtta geçiş anahtarından başka bir şey yok; taşınınca silinir.')
              : t('Bu kayıt geçiş anahtarı olmadan kalır, sadece anahtar taşınır.')}
          </Notice>
        )}

        <Box sx={{ flex: 1 }} />
        <Box sx={{ display: 'flex', flexDirection: desktop ? 'row-reverse' : 'column', gap: 1.25 }}>
          <Button variant="contained" size="large" disabled={!target || moving} onClick={() => void move()} sx={{ flex: desktop ? 1 : undefined }}>
            {t('Taşı')}
          </Button>
          <Button variant="text" size="large" onClick={close}>
            {t('Vazgeç')}
          </Button>
        </Box>
      </Box>
    </Dialog>
  );
}
