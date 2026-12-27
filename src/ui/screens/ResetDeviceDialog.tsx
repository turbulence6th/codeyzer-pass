import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import useNotifier from '../../hooks/useNotifier';
import { unannouncedDevices } from '../../app/introductions';
import { useAppState, usePlatform, useRun, useVault } from '../AppContext';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { rejoinNotice, resetNotice } from '../resetNotice';
import { useT } from '../i18n';
import { BackupDialog } from './BackupDialog';

/**
 * "Bu cihazdaki kasayı sil"in onayı (KASA_VE_ANAHTARLAR.md 3.16; Ayarlar › Bu cihaz) ve Cihazlar'daki "Yeniden bağlan"
 * (rejoin): ikisi de aynı silme yolundan geçer (VaultApp.resetDevice: kimlik yeniden doğrulanır, reddedilirse bir şey olmaz).
 * Yeniden bağlanmada silmeden sonra "Diğer cihazımdan bağlan" açılır. Önerilen önce yapılacak iş pencerenin asıl düğmesidir:
 * yedek almak (kasa yalnız bu cihazdaysa, bu cihaz kasadan çıkarıldıysa ya da yalnız burada duran değişiklik varsa) ya da
 * eşitlemek (bu cihazın eklediği cihaz henüz hiçbir cihaza duyurulmadıysa: "Önce eşitle", silmek "Yine de sil").
 */
export function ResetDeviceDialog({ open, onClose, rejoin = false }: { open: boolean; onClose(): void; rejoin?: boolean }) {
  const t = useT();
  const app = useVault();
  const run = useRun();
  const navigate = useNavigate();
  const state = useAppState();
  const { files } = usePlatform();
  const { notifyInfo } = useNotifier();
  const [backingUp, setBackingUp] = useState(false);
  // Yeniden bağlanırken kalan cihazlar bu cihazı tanımaz: buluta ya da gelen kutusuna bırakılan değişikliği de açamazlar
  const notice = rejoin
    ? rejoinNotice(state.sync.unacknowledged ?? 0, files.isSupported())
    : resetNotice(
        state.devices,
        files.isSupported(),
        state.selfRemoved,
        unannouncedDevices(state.devices).map((device) => device.name)
      );
  const syncFirst = 'syncFirst' in notice && notice.syncFirst === true;

  const remove = () => {
    onClose();
    void run(async () => {
      await app.resetDevice();
      // Kurulum ekranları açıldı: "Diğer cihazımdan bağlan" (silme sonrası notu orada da görünür)
      if (rejoin) navigate('/baglan', { replace: true });
    });
  };

  const extra = syncFirst
    ? {
        label: t('Önce eşitle'),
        onClick: () => {
          onClose();
          void run(async () => {
            if (!(await app.syncNow())) notifyInfo(t('Şu an diğer cihazlarından hiçbirine ulaşılamıyor. Bu cihazla birini aynı ağda açık tut, sonra yeniden dene.'));
          });
        },
      }
    : notice.offerBackup
      ? {
          label: t('Önce şifreli yedek al'),
          onClick: () => {
            onClose();
            setBackingUp(true);
          },
        }
      : undefined;

  return (
    <>
      <ConfirmDialog
        open={open}
        title={rejoin ? t('Bu cihaz yeniden bağlansın mı?') : t('Bu cihazdaki kasa silinsin mi?')}
        message={notice.message}
        confirmLabel={rejoin ? t('Sil ve yeniden bağlan') : syncFirst ? t('Yine de sil') : t('Kasayı sil')}
        onConfirm={remove}
        onClose={onClose}
        extra={extra}
      />
      <BackupDialog open={backingUp} onClose={() => setBackingUp(false)} />
    </>
  );
}
