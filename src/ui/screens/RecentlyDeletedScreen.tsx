import React, { useState } from 'react';
import { Box, Button } from '@mui/material';
import type { DeletedRecordInfo } from '../../app/recentlyDeleted';
import { recordIcon } from '../../app/siteIcons';
import useNotifier from '../../hooks/useNotifier';
import { useAppState, useRun, useVault } from '../AppContext';
import { MoreButton } from '../components/ActionMenu';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { BackLink, Notice } from '../components/Controls';
import { RecordAvatar } from '../components/RecordAvatar';
import { Screen } from '../components/Screen';
import { dateTimeLabel } from '../format';
import { useT } from '../i18n';
import { text } from '../theme/styles';
import { colors } from '../theme/tokens';
import { Group } from './SettingsScreen';

/**
 * Ayarlar › Son silinenler (ARAYUZ_KURALLARI.md 5.17; KASA_VE_ANAHTARLAR.md 3.6 › Son silinenler): bu cihazda 30 gün
 * saklanan silinmiş kayıtlar. Liste VaultApp durumundan (yalnız özet); geri yükleme kaydı kasaya yeni bir değişiklik olarak
 * yazar, kalıcı silme ve boşaltma önce sorar.
 */
export function RecentlyDeletedScreen() {
  const t = useT();
  const app = useVault();
  const { deleted, icons } = useAppState();
  const run = useRun();
  const { notifySuccess } = useNotifier();
  const [purging, setPurging] = useState<DeletedRecordInfo>();
  const [emptying, setEmptying] = useState(false);

  const restore = async (item: DeletedRecordInfo) => {
    const done = await run(async () => {
      await app.restoreRecord(item.id);
      return true;
    });
    if (done) notifySuccess(t('{name} geri yüklendi.', { name: item.title }));
  };

  return (
    <Screen gap={2}>
      <BackLink to="/ayarlar/yedekleme" label={t('Yedekleme ve aktarma')} />
      <Box component="h1" sx={text.title1}>
        {t('Son silinenler')}
      </Box>
      <Notice tone="neutral" icon="sil">
        {t(
          'Silinen kayıtlar bu cihazda 30 gün kalır, sonra kalıcı olarak silinir. Başka cihazlarında silinenler de burada görünür. Geri yüklenen kayıt bütün cihazlarına yeniden eşitlenir.'
        )}
      </Notice>

      {deleted.length === 0 ? (
        <Box component="p" sx={{ ...text.muted, textAlign: 'center', py: 4 }}>
          {t('Son silinen kayıt yok.')}
        </Box>
      ) : (
        <>
          <Group title={t('Kayıtlar')}>
            {deleted.map((item) => (
              <Box component="li" key={item.id} sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.5, px: '14px', py: 1.25 }}>
                <RecordAvatar title={item.title} icon={recordIcon(icons, { metadata: { url: item.url } })} size="sm" />
                <Box sx={{ flex: '1 1 160px', minWidth: 0 }}>
                  <Box sx={{ fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={item.title}>
                    {item.title}
                  </Box>
                  {item.kullaniciAdi && (
                    <Box sx={{ fontSize: 13, color: colors.muted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.kullaniciAdi}</Box>
                  )}
                  <Box sx={{ fontSize: 12, color: colors.muted }}>{t('Silindi: {date}', { date: dateTimeLabel(item.deletedAt) })}</Box>
                </Box>
                {/* Satırda tek iş Geri yükle; kalıcı silme ⋯ menüsünde (ARAYUZ_KURALLARI.md 5.18) */}
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, ml: 'auto' }}>
                  <Button variant="outlined" size="small" onClick={() => void restore(item)}>
                    {t('Geri yükle')}
                  </Button>
                  <MoreButton
                    label={t('{name} için diğer işlemler', { name: item.title })}
                    items={[{ label: t('Kalıcı olarak sil'), icon: 'sil', danger: true, onClick: () => setPurging(item) }]}
                  />
                </Box>
              </Box>
            ))}
          </Group>
          <Button variant="text" color="error" onClick={() => setEmptying(true)} sx={{ alignSelf: 'flex-start' }}>
            {t('Hepsini boşalt')}
          </Button>
        </>
      )}

      <ConfirmDialog
        open={purging !== undefined}
        title={t('{name} kalıcı olarak silinsin mi?', { name: purging?.title ?? '' })}
        message={t('Bu cihazdaki kopyası silinir ve geri yüklenemez. Başka cihazlarının son silinenlerinde kopyası varsa orada kalır.')}
        confirmLabel={t('Kalıcı olarak sil')}
        onConfirm={() => {
          const item = purging;
          setPurging(undefined);
          if (item) void run(() => app.purgeDeleted(item.id));
        }}
        onClose={() => setPurging(undefined)}
      />
      <ConfirmDialog
        open={emptying}
        title={t('Son silinenler boşaltılsın mı?')}
        message={t('Buradaki bütün kayıtlar bu cihazdan kalıcı olarak silinir ve geri yüklenemez. Başka cihazlarının son silinenlerinde kopyası varsa orada kalır.')}
        confirmLabel={t('Hepsini boşalt')}
        onConfirm={() => {
          setEmptying(false);
          void run(() => app.emptyDeleted());
        }}
        onClose={() => setEmptying(false)}
      />
    </Screen>
  );
}
