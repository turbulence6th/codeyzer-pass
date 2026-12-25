import React from 'react';
import { Box, ButtonBase } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import type { SyncView } from '../../app/VaultApp';
import { usePermissions } from '../AppContext';
import { timeAgo } from '../format';
import { colors } from '../theme/tokens';
import { Pill } from './Pill';
import { AlonePill } from './AlonePill';
import { tCount } from '../../i18n/locale';
import { useT } from '../i18n';

/**
 * Kasa ekranındaki eşitleme durumu: "Eşitlendi" ancak bütün cihazlar güncelse; cihaz cihaz durum Cihazlar'da. Eşitlemeyi
 * durduran izin varken yeşil "Eşitlendi" yanındaki uyarıyla (PermissionNotice) çelişiyordu (incelemenin önerisi): bu
 * cihaz diğerlerinin değişikliklerini alamıyor olabilir. "Eşitleme durdu" da denmez, öbür yol çalışabilir (yerel ağ izni
 * kapalıyken iCloud): son eşitlemenin zamanı yazılır.
 */
export function SyncPill({ sync }: { sync: SyncView }) {
  const t = useT();
  const { blocking } = usePermissions();
  const last = sync.lastSync;
  if (sync.kind === 'synced' && blocking > 0 && last) {
    return (
      <Pill tone="neutral" icon="saat">
        {t('Son eşitleme · {device}, {time}', { device: last.deviceName, time: timeAgo(last.at) })}
      </Pill>
    );
  }
  switch (sync.kind) {
    case 'alone':
      // Dokununca ne demek olduğu ve iki yol: yeni cihaz, yedek
      return <AlonePill />;
    case 'syncing':
      return (
        <Pill tone="accent" icon="esitle">
          {t('Eşitleniyor…')}
        </Pill>
      );
    case 'pending':
      return (
        <Pill tone="warning" icon="esitle">
          {tCount(sync.pendingCount, '{count} değişiklik henüz sadece bu cihazda·tekil', '{count} değişiklik henüz sadece bu cihazda')}
        </Pill>
      );
    case 'synced':
      return (
        <Pill tone="success" icon="onay">
          {last ? t('Eşitlendi · {device}, {time}', { device: last.deviceName, time: timeAgo(last.at) }) : t('Eşitlendi')}
        </Pill>
      );
    case 'partial': {
      const behind = sync.behind ?? [];
      return (
        <Pill tone="neutral" icon="saat">
          {behind.length === 1 ? t('{device} henüz güncel değil', { device: behind[0] }) : t('{count} cihaz henüz güncel değil', { count: behind.length })}
        </Pill>
      );
    }
  }
}

/**
 * Eşitlemeyi durduran izin (eş varken yerel ağ izni kapalı, bulut mektupları reddediyor): bekleyen değişikliklerin
 * sebebi burada görünür, dokununca Ayarlar › İzinler açılır.
 */
export function PermissionNotice({ compact }: { compact?: boolean }) {
  const t = useT();
  const { items, blocking } = usePermissions();
  if (blocking === 0) return null;
  const first = items.find((item) => item.blocking);
  const label =
    blocking > 1
      ? t('{count} izin eşitlemeyi durduruyor', { count: blocking })
      : first?.id === 'localNetwork'
        ? t('Yerel ağ izni kapalı')
        : first?.id === 'drive'
          ? first.status === 'full'
            ? t('Google depolama alanı dolu')
            : t('Google Drive bağlantısı koptu')
          : first?.status === 'full'
            ? t('iCloud depolama alanı dolu')
            : t("iCloud'a ulaşılamıyor");
  return (
    <ButtonBase
      component={RouterLink}
      to="/ayarlar"
      aria-label={t("{problem}: Ayarlar › İzinler'e bak", { problem: label })}
      sx={{ alignSelf: 'flex-start', maxWidth: '100%', borderRadius: 999 }}
    >
      <Pill tone="warning" icon="uyari">
        {compact ? t('İzin gerekli') : label} · {t('Ayarlar')}
      </Pill>
    </ButtonBase>
  );
}

/** Ayarlar'da eşitlemeyi durduran izin var (İzinler). */
export function AttentionDot({ ring }: { ring?: string }) {
  const t = useT();
  return (
    <Box
      component="span"
      role="img"
      aria-label={t('İzin gerekli')}
      sx={{ width: 8, height: 8, flex: 'none', borderRadius: '50%', bgcolor: colors.warning, boxShadow: ring ? `0 0 0 2px ${ring}` : undefined }}
    />
  );
}
