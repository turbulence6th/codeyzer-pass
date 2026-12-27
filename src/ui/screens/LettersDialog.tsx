import React, { useEffect, useMemo, useState } from 'react';
import { Box, ButtonBase, Dialog } from '@mui/material';
import type { DeviceView, LetterDeviceView, LetterRecordView, LetterView } from '../../app/VaultApp';
import { messageOf } from '../../app/errorMessages';
import type { RecordSummary } from '../../app/recordSummary';
import { recordTitle } from '../../app/recordView';
import { recordIcon } from '../../app/siteIcons';
import { useAppState, useVault } from '../AppContext';
import { GhostIconButton, Notice } from '../components/Controls';
import { Icon, IconName } from '../components/Icon';
import { Pill, PillTone } from '../components/Pill';
import { RecordAvatar } from '../components/RecordAvatar';
import { momentLabel } from '../format';
import { useIsDesktop } from '../hooks';
import { radius, text } from '../theme/styles';
import { belowTopInset } from '../theme/theme';
import { colors } from '../theme/tokens';
import type { MsgId } from '../../i18n';
import { tCount } from '../../i18n/locale';
import { useT } from '../i18n';

/** Bir mektupta önce gösterilen kayıt sayısı: ilk eşitlemede bütün kasa tek mektupta gidebilir, fazlası istenince açılır. */
const SHOWN_RECORDS = 20;

const WHERE: Record<LetterView['where'], { label: MsgId; tone: PillTone; icon: IconName }> = {
  here: { label: 'Gönderilmeyi bekliyor', tone: 'warning', icon: 'saat' },
  icloud: { label: "iCloud'da bekliyor", tone: 'accent', icon: 'bulut' },
  drive: { label: "Google Drive'da bekliyor", tone: 'accent', icon: 'bulut' },
  inbox: { label: 'Ulaştı · kasası açılınca güncellenecek', tone: 'success', icon: 'onay' },
  taken: { label: 'Buluttan alındı', tone: 'success', icon: 'onay' },
};

/**
 * Bir eşe giden kutusundaki mektuplar, yeniden eskiye (POSTA_VE_BULUT.md 3.8 › Mektuplar): her mektubun nerede beklediği,
 * hangi kayıtların hangi halini ve hangi cihaz listesi işlemlerini taşıdığı. Zarfı yalnız alıcı açar: kayıtlar bu
 * cihazdaki hallerinden gösterilir, parola görünmez.
 */
export function LettersDialog({ device, open, onClose }: { device: DeviceView; open: boolean; onClose(): void }) {
  const t = useT();
  const app = useVault();
  const desktop = useIsDesktop();
  const { records } = useAppState();
  const byId = useMemo(() => new Map(records.map((record) => [record.id, record])), [records]);
  const [letters, setLetters] = useState<LetterView[]>();
  const [error, setError] = useState<string>();
  const deviceId = device.info.deviceId;
  // Mektup eklenince, bırakılınca ya da eş aldığını söyleyince değişir; kayıt yine değişince mektuptaki hal eskir
  const transit = JSON.stringify(device.waiting);

  useEffect(() => {
    if (!open) return;
    let current = true;
    app.lettersTo(deviceId).then(
      (list) => {
        if (!current) return;
        setLetters(list);
        setError(undefined);
      },
      (cause: unknown) => {
        if (current) setError(messageOf(cause));
      }
    );
    return () => {
      current = false;
    };
  }, [app, open, deviceId, transit, records]);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullScreen={!desktop}
      fullWidth
      maxWidth="sm"
      aria-labelledby="mektuplar-basligi"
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
          boxSizing: 'border-box',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Box component="h2" id="mektuplar-basligi" sx={{ ...text.title2, fontSize: 22, fontWeight: 800 }}>
              {t('Bekleyen değişiklikler')}
            </Box>
            <Box component="span" sx={{ fontSize: 13, color: colors.muted, overflowWrap: 'anywhere' }}>
              {device.info.name}
            </Box>
          </Box>
          <GhostIconButton icon="kapat" label={t('Kapat')} onClick={onClose} />
        </Box>
        <Box component="p" sx={{ ...text.muted, m: 0 }}>
          {t('Bunları yalnız {name} cihazı açabilir. Aşağıda kayıtların bu cihazdaki hali görünür, parolalar görünmez.', { name: device.info.name })}
        </Box>

        {error && (
          <Notice tone="neutral" icon="uyari">
            {error}
          </Notice>
        )}
        {letters?.length === 0 && <Box sx={{ ...text.muted, fontSize: 14 }}>{t('Bu cihaz için bekleyen değişiklik yok.')}</Box>}
        {letters && letters.length > 0 && (
          <Box component="ul" sx={{ m: 0, p: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 1.25 }}>
            {letters.map((letter) => (
              <Box component="li" key={letter.id}>
                <LetterCard letter={letter} records={byId} />
              </Box>
            ))}
          </Box>
        )}
      </Box>
    </Dialog>
  );
}

function LetterCard({ letter, records }: { letter: LetterView; records: ReadonlyMap<string, RecordSummary> }) {
  const t = useT();
  const [all, setAll] = useState(false);
  const where = WHERE[letter.where];
  const shown = all ? letter.records : letter.records.slice(0, SHOWN_RECORDS);
  const hidden = letter.records.length - shown.length;
  return (
    <Box sx={{ p: 1.5, borderRadius: radius('card', 16), bgcolor: colors.surface, border: `1px solid ${colors.border}`, display: 'flex', flexDirection: 'column', gap: 1 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap' }}>
        <Box component="span" sx={{ fontSize: 13, color: colors.muted }}>
          {momentLabel(letter.createdAt)}
        </Box>
        <Pill tone={where.tone} icon={where.icon} size="sm">
          {t(where.label)}
        </Pill>
      </Box>
      <Box component="ul" sx={{ m: 0, p: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 0.5 }}>
        {shown.map((record, index) => (
          <Box component="li" key={`${index}-${record.id}`}>
            <LetterRecordRow record={record} summary={records.get(record.id)} />
          </Box>
        ))}
        {letter.devices.map((op, index) => (
          <Box component="li" key={`islem-${index}`}>
            <LetterDeviceRow op={op} />
          </Box>
        ))}
      </Box>
      {hidden > 0 && (
        <ButtonBase onClick={() => setAll(true)} sx={{ alignSelf: 'flex-start', px: 1, py: 0.75, borderRadius: radius('control', 10), fontSize: 13, fontWeight: 600, color: colors.primaryLight }}>
          {tCount(hidden, '{count} kayıt daha·tekil', '{count} kayıt daha')}
        </ButtonBase>
      )}
    </Box>
  );
}

const rowSx = { width: '100%', display: 'flex', alignItems: 'center', gap: 1.25, p: 0.75, borderRadius: radius('control', 12), textAlign: 'left', color: colors.text } as const;

/** Satırın iki satırlık metni: ad tek satır, altında ne olduğu. */
function RowText({ title, detail }: { title: string; detail?: string }) {
  return (
    <Box component="span" sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
      <Box component="span" title={title} sx={{ fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {title}
      </Box>
      {detail && (
        <Box component="span" sx={{ fontSize: 13, color: colors.muted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {detail}
        </Box>
      )}
    </Box>
  );
}

/** Kaydın simgesi yerine, adı olmayan satırlarda (silme, cihaz listesi işlemi). */
function RowIcon({ icon }: { icon: IconName }) {
  return (
    <Box component="span" sx={{ width: 38, height: 38, flex: 'none', borderRadius: radius('small', 10), bgcolor: colors.elevated, color: colors.muted, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} size={18} />
    </Box>
  );
}

/**
 * Mektuptaki kayıt: bugünkü hali gidiyorsa adı ve kullanıcı adı (dokunulmaz: kayda geçip pencereyi kapatması hata sanıldı, kullanıcı 25 Aralık 2026); silmede ad yoktur (mektup yalnız
 * silindiğini taşır); kayıt sonra yine değiştiyse mektuptaki önceki hali bu cihazda yoktur. Değişikliği başka cihaz
 * yaptıysa (aktarılan değişiklik) o cihazın adı.
 */
function LetterRecordRow({ record, summary }: { record: LetterRecordView; summary?: RecordSummary }) {
  const t = useT();
  const { icons, devices, self } = useAppState();
  const writer =
    record.writer && record.writer !== self?.deviceId
      ? t('Değiştiren: {device}', { device: devices.find((device) => device.info.deviceId === record.writer)?.info.name ?? t('Listeden çıkarılmış bir cihaz') })
      : undefined;
  const join = (...parts: Array<string | undefined>) => parts.filter(Boolean).join(' · ') || undefined;

  if (record.version === 'current' && summary) {
    const title = recordTitle(summary);
    return (
      <Box sx={rowSx}>
        <RecordAvatar title={title} icon={recordIcon(icons, summary)} size="sm" />
        <RowText title={title} detail={join(summary.kullaniciAdi || t('Kullanıcı adı yok'), writer)} />
      </Box>
    );
  }
  if (record.version === 'older' && summary) {
    const title = recordTitle(summary);
    return (
      <Box sx={rowSx}>
        <RecordAvatar title={title} icon={recordIcon(icons, summary)} size="sm" />
        <RowText title={title} detail={join(t('Önceki hali; kayıt sonra yine değişti'), writer)} />
      </Box>
    );
  }
  const [icon, title, detail]: [IconName, string, string | undefined] =
    record.version === 'deleted'
      ? ['sil', t('Silinen kayıt'), t('Yalnız silindiği bilgisi gider')]
      : record.version === 'older'
        ? ['sil', t('Sonra silinen bir kaydın önceki hali'), undefined]
        : ['bilgi', t('Bu cihazda okunamayan bir kayıt'), undefined];
  return (
    <Box sx={rowSx}>
      <RowIcon icon={icon} />
      <RowText title={title} detail={join(detail, writer)} />
    </Box>
  );
}

/** Mektuptaki cihaz listesi işlemi: eklenen ya da çıkarılan cihaz; cihaz kendi adını ve anahtarlarını da duyurur. */
function LetterDeviceRow({ op }: { op: LetterDeviceView }) {
  const t = useT();
  const device = op.name ?? t('Bilinmeyen cihaz');
  const title =
    op.kind === 'add'
      ? op.own
        ? t('Cihaz bilgisi: {device}', { device })
        : t('Cihaz eklendi: {device}', { device })
      : op.own
        ? t('Cihaz listeden çıktı: {device}', { device })
        : t('Cihaz çıkarıldı: {device}', { device });
  return (
    <Box sx={rowSx}>
      <RowIcon icon="cihazlar" />
      <RowText title={title} detail={op.kind === 'add' && op.own ? t('Adı ve anahtarları') : undefined} />
    </Box>
  );
}
