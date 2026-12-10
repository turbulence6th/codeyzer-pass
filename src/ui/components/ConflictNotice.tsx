import React, { useEffect, useState } from 'react';
import { Button } from '@mui/material';
import { useAppState } from '../AppContext';
import { ConflictDialog } from '../screens/ConflictDialog';
import { Notice } from './Controls';
import { useT } from '../i18n';

/**
 * Aynı anda düzenlemede ezilen değişiklik (inceleme bulgusu S7; KASA_VE_ANAHTARLAR.md 3.6): bu cihazda yapılan değişiklik
 * başka cihazın değişikliğiyle (ya da silmesiyle) ezildi, bu cihazdaki hali saklandı. Kullanıcı karşılaştırıp seçene kadar
 * kasada durur; recordId verilirse yalnız o kaydınki (kaydın ayrıntısında). Karşılaştırma penceresi çakışmaları sırayla,
 * birer birer gösterir. Değere ek gelmez: her durum ayrı tam cümle.
 */
export function ConflictNotice({ recordId }: { recordId?: string }) {
  const t = useT();
  const { conflicts, devices } = useAppState();
  const [open, setOpen] = useState(false);
  const shown = recordId === undefined ? conflicts : conflicts.filter((conflict) => conflict.id === recordId);
  const [first] = shown;
  // Son çakışma çözülünce pencere kapanmış sayılır: not görünmezken de yerinde durur, sonra gelen çakışma kendiliğinden açılmasın
  useEffect(() => {
    if (!first) setOpen(false);
  }, [first]);
  if (!first) return null;
  const device = devices.find((candidate) => candidate.info.deviceId === first.winner.deviceId && !candidate.isSelf)?.info.name;
  const message =
    recordId !== undefined
      ? t('Bu kayıt iki cihazda aynı anda değişti: bu cihazdaki hali saklandı.')
      : shown.length > 1
        ? t('{count} kayıt iki cihazda aynı anda değişti. Bu cihazdaki halleri saklandı.', { count: shown.length })
        : first.current
          ? device
            ? t('{name} kaydı iki cihazda aynı anda değişti: kasada {device} cihazındaki hali var, bu cihazdaki hali saklandı.', { name: first.title, device })
            : t('{name} kaydı iki cihazda aynı anda değişti: kasada başka bir cihazdaki hali var, bu cihazdaki hali saklandı.', { name: first.title })
          : device
            ? t('{name} kaydı bu cihazda değişirken {device} cihazında silindi. Bu cihazdaki hali saklandı.', { name: first.title, device })
            : t('{name} kaydı bu cihazda değişirken başka bir cihazda silindi. Bu cihazdaki hali saklandı.', { name: first.title });
  return (
    <>
      <Notice
        icon="esitle"
        actions={
          <Button size="small" variant="contained" onClick={() => setOpen(true)}>
            {t('Karşılaştır')}
          </Button>
        }
      >
        {message}
      </Notice>
      <ConflictDialog conflict={open ? first : undefined} onClose={() => setOpen(false)} />
    </>
  );
}
