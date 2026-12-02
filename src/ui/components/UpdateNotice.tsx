import React from 'react';
import { Box, Button, LinearProgress } from '@mui/material';
import { updateBannerView } from '../../app/updates';
import type { UpdateFailure } from '../../services/update/UpdateService';
import type { MsgId } from '../../i18n';
import { useRun, useUpdateMonitor, useUpdates } from '../AppContext';
import { percentLabel } from '../format';
import { colors } from '../theme/tokens';
import { GhostIconButton } from './Controls';
import { Icon } from './Icon';
import { useT } from '../i18n';

const FAILURES: Record<UpdateFailure, MsgId> = {
  signature: 'Güncellemenin imzası doğrulanamadı: indirilen dosya silindi, güncelleme kurulmadı.',
  install: 'Güncelleme kurulamadı.',
  other: 'Güncelleme indirilemedi.',
};

/**
 * Güncelleme şeridi (masaüstü: MASAUSTU_UYGULAMASI.md 7.11; iPhone ve Android: DUYURU_BILDIRIMLERI.md 17). Otomatik indirme yok:
 * yeni sürüm bulununca sürüm, kullanıcının dilindeki özet ve "İndir"; indirilirken yüzde; indirilip imzası doğrulanınca
 * "Yeniden başlat" (çıkışta da kurulur); kullanıcının başlattığı indirme ya da kurulum düşerse sebebi ve "Tekrar dene".
 * Mobilde güncellemeyi mağaza yapar: "Güncelle" kurulumun mağazasını açar. Ne çizileceği saf: src/app/updates.ts ›
 * updateBannerView (denetim, güncel ve arka plan hatası sessiz; kapatılan aşama bir daha çizilmez, sonraki aşama ve elle
 * denetim geri getirir). Kasa, kilit ve Ayarlar ekranında; desteklemeyen platformda hiç görünmez.
 */
export function UpdateNotice() {
  const t = useT();
  const monitor = useUpdateMonitor();
  const { supported, status, dismissed, store } = useUpdates();
  const run = useRun();
  const view = updateBannerView(status, dismissed);
  if (!supported || view.kind === 'hidden') return null;

  const failed = view.kind === 'failed';
  const title =
    view.kind === 'available'
      ? t('Yeni sürüm: {version}', { version: view.version })
      : view.kind === 'downloading'
        ? view.percent === undefined
          ? t('Güncelleme indiriliyor…')
          : t('Güncelleme indiriliyor… {percent}', { percent: percentLabel(view.percent) })
        : view.kind === 'ready'
          ? view.version
            ? t('{version} kurulmaya hazır', { version: view.version })
            : t('Güncelleme kurulmaya hazır')
          : t(FAILURES[view.failure]);
  const hint =
    view.kind === 'available'
      ? store
        ? t('Güncelleme mağazadan kurulur.')
        : t('İndirdikten sonra yeniden başlatınca ya da uygulamadan çıkınca kurulur.')
      : view.kind === 'ready'
        ? t('Yeniden başlatınca ya da uygulamadan çıkınca kurulur.')
        : undefined;

  // Canlı bölge değil (5.3, inceleme bulgusu A17): indirmenin yüzdesi kendiliğinden değişir, ekran okuyucu her adımı okurdu
  return (
    <Box
      sx={{
        display: 'flex',
        gap: 1.5,
        p: '14px',
        pr: '6px',
        borderRadius: '14px',
        textAlign: 'left',
        bgcolor: failed ? colors.warningPanel : colors.surface,
        border: `1px solid ${failed ? colors.warningPanelBorder : colors.border}`,
      }}
    >
      <Icon name={failed ? 'uyari' : view.kind === 'ready' ? 'yenile' : 'indir'} color={failed ? colors.warning : colors.primaryText} strokeWidth={2} style={{ marginTop: 1 }} />
      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
        <Box component="p" sx={{ m: 0, fontSize: 14, lineHeight: '20px', fontWeight: 700, color: failed ? colors.warningPanelText : colors.text }}>
          {title}
        </Box>
        {view.kind === 'available' && view.notes.length > 0 && (
          <Box component="ul" sx={{ m: 0, pl: 2.25, display: 'flex', flexDirection: 'column', gap: 0.5, fontSize: 13, lineHeight: '19px', color: colors.muted }}>
            {view.notes.map((note, index) => (
              <li key={index}>{note}</li>
            ))}
          </Box>
        )}
        {hint && (
          <Box component="p" sx={{ m: 0, fontSize: 13, lineHeight: '19px', color: colors.muted }}>
            {hint}
          </Box>
        )}
        {view.kind === 'downloading' && (
          <LinearProgress
            variant={view.percent === undefined ? 'indeterminate' : 'determinate'}
            value={view.percent ?? 0}
            aria-label={t('Güncelleme indiriliyor…')}
            sx={{ height: 4, borderRadius: 2, bgcolor: colors.elevated, mr: 1 }}
          />
        )}
        {view.kind !== 'downloading' && (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
            {view.kind === 'available' && (
              <Button size="small" variant="contained" onClick={() => void run(() => monitor.download())}>
                {store ? t('Güncelle') : t('İndir')}
              </Button>
            )}
            {view.kind === 'available' && view.notesUrl && (
              // Sürüm sayfası sistemin tarayıcısında açılır (ana süreç https bağlantısını tarayıcıya verir)
              <Button size="small" variant="outlined" component="a" href={view.notesUrl} target="_blank" rel="noopener noreferrer">
                {t('Sürüm notları')}
              </Button>
            )}
            {view.kind === 'ready' && (
              <Button size="small" variant="contained" onClick={() => void run(() => monitor.install())}>
                {t('Yeniden başlat')}
              </Button>
            )}
            {failed && (
              <Button size="small" variant="contained" onClick={() => void run(() => monitor.download())}>
                {t('Tekrar dene')}
              </Button>
            )}
          </Box>
        )}
      </Box>
      <Box sx={{ mt: '-8px' }}>
        <GhostIconButton icon="kapat" label={t('Kapat')} onClick={() => monitor.dismiss()} />
      </Box>
    </Box>
  );
}
