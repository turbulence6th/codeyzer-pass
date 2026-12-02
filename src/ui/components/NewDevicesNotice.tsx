import React from 'react';
import { Button } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { useAppState, useRun, useVault } from '../AppContext';
import { Notice } from './Controls';
import { useT } from '../i18n';

/**
 * Listeye yeni giren cihazlar (inceleme bulgusu H1): ekleyen dahil her cihazda, "Tamam" denene kadar kasa ve Cihazlar
 * ekranında durur. Kasası açık cihaza kısa süre erişen biri kendi cihazını eklerse diğer cihazlarda görünür; tanınmayan
 * cihaz Cihazlar'dan çıkarılır. Değere ek gelmez: her durum ayrı tam cümle.
 */
export function NewDevicesNotice({ devicesLink = true }: { devicesLink?: boolean }) {
  const t = useT();
  const app = useVault();
  const run = useRun();
  const { devices, newDevices } = useAppState();
  const shown = devices.filter((device) => newDevices.includes(device.info.deviceId));
  if (shown.length === 0) return null;
  const selfId = devices.find((device) => device.isSelf)?.info.deviceId;
  const [first] = shown;
  const message =
    shown.length > 1
      ? t("Kasana {count} yeni cihaz eklendi: {devices}. Tanımadığın varsa Cihazlar'dan çıkar.", {
          count: shown.length,
          devices: shown.map((device) => device.info.name).join(', '),
        })
      : !first.addedBy
        ? t("Kasana yeni bir cihaz eklendi: {device}. Tanımıyorsan Cihazlar'dan çıkar.", { device: first.info.name })
        : first.addedBy.deviceId === selfId
          ? t("Kasana bu cihazdan yeni bir cihaz eklendi: {device}. Tanımıyorsan Cihazlar'dan çıkar.", { device: first.info.name })
          : t("Kasana yeni bir cihaz eklendi: {device}. Ekleyen: {adder}. Tanımıyorsan Cihazlar'dan çıkar.", {
              device: first.info.name,
              adder: first.addedBy.name,
            });
  return (
    <Notice
      icon="cihazlar"
      actions={
        <>
          <Button size="small" variant="contained" onClick={() => void run(() => app.acknowledgeNewDevices(shown.map((device) => device.info.deviceId)))}>
            {t('Tamam')}
          </Button>
          {devicesLink && (
            <Button size="small" variant="outlined" component={RouterLink} to="/cihazlar">
              {t('Cihazlar')}
            </Button>
          )}
        </>
      }
    >
      {message}
    </Notice>
  );
}
