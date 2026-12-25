import React, { useEffect, useId, useState } from 'react';
import { Box, Button, Dialog } from '@mui/material';
import type { ConflictField, ConflictSide, RecordConflictInfo } from '../../app/recordConflicts';
import { UNDO_WINDOW_MS } from '../../app/VaultApp';
import useNotifier from '../../hooks/useNotifier';
import { useAppState, useRun, useVault } from '../AppContext';
import { GhostIconButton } from '../components/Controls';
import { Icon } from '../components/Icon';
import { momentLabel } from '../format';
import { radius, text } from '../theme/styles';
import { colors, fonts } from '../theme/tokens';
import { useT } from '../i18n';
import type { MsgId } from '../../i18n';

/** Satırların etiketi, gösterim sırasıyla ("other" satır değil, altta not). */
const LABELS: Array<[Exclude<ConflictField, 'other'>, MsgId]> = [
  ['serviceName', 'Site ya da uygulama adı'],
  ['url', 'Web adresi'],
  ['kullaniciAdi', 'Kullanıcı adı'],
  ['parola', 'Parola'],
  ['otp', 'Doğrulama kodu'],
  ['passkey', 'Geçiş anahtarı'],
  ['apps', 'Bağlı uygulamalar'],
];

const HIDDEN_PASSWORD = '•'.repeat(10);

/**
 * Aynı anda düzenlemede ezilen değişiklik (inceleme bulgusu S7; KASA_VE_ANAHTARLAR.md 3.6): kasadaki hal ile bu cihazdaki
 * (saklanan) hal yan yana, yalnız farklı alanlar. Kullanıcı birini seçer: bu cihazdakini geri yükler (yeni bir değişiklik
 * olur, her cihaza eşitlenir; birkaç dakika geri alınabilir) ya da kasadakini korur (saklanan hal silinir). Kapatmak bir
 * şey seçmez: uyarı kasada kalır. Parolalar yalnız "Parolaları göster"e basınca çözülür, gizleyince bırakılır.
 */
export function ConflictDialog({ conflict, onClose }: { conflict?: RecordConflictInfo; onClose(): void }) {
  const t = useT();
  const app = useVault();
  const run = useRun();
  const id = useId();
  const { devices } = useAppState();
  const { notify, notifySuccess, notifyWarning } = useNotifier();
  const [passwords, setPasswords] = useState<{ lost?: string; current?: string }>();
  const key = conflict?.key;

  // Başka çakışmaya geçince ya da pencere kapanınca parolalar bırakılır
  useEffect(() => setPasswords(undefined), [key]);

  if (!conflict) return null;
  const { current, lost } = conflict;
  const device = devices.find((candidate) => candidate.info.deviceId === conflict.winner.deviceId && !candidate.isSelf)?.info.name;
  const times = { lost: momentLabel(conflict.lostAt), winner: momentLabel(conflict.winner.at) };
  const title = current ? t('{name} iki cihazda aynı anda değişti', { name: conflict.title }) : t('{name} başka bir cihazda silindi', { name: conflict.title });
  const message = current
    ? device
      ? t('Bu cihazdaki değişiklik ({lost}) ile {device} cihazındaki değişiklik ({winner}) birbirini görmeden yapıldı. Kasada {device} cihazındaki hali var; bu cihazdaki hali saklandı.', { ...times, device })
      : t('Bu cihazdaki değişiklik ({lost}) ile başka bir cihazdaki değişiklik ({winner}) birbirini görmeden yapıldı. Kasada diğer cihazdaki hali var; bu cihazdaki hali saklandı.', times)
    : device
      ? t('Kayıt bu cihazda değişirken ({lost}) {device} cihazında silindi ({winner}). Bu cihazdaki hali saklandı; istersen geri getirebilirsin.', { ...times, device })
      : t('Kayıt bu cihazda değişirken ({lost}) başka bir cihazda silindi ({winner}). Bu cihazdaki hali saklandı; istersen geri getirebilirsin.', times);
  // Silinmiş kayıtta bu cihazdakinin dolu alanları; yoksa iki halin farklı alanları
  const rows = LABELS.filter(([field]) => (current ? conflict.differs.includes(field) : filled(lost, field)));
  const passwordShown = passwords !== undefined;

  const togglePasswords = async () => {
    if (passwordShown) return setPasswords(undefined);
    const revealed = await run(() => app.conflictPasswords(conflict.key));
    if (revealed) setPasswords(revealed);
  };

  const keep = () => void run(() => app.keepCurrent(conflict.key));

  // Geri yükleme kasadaki hali ezer: birkaç dakika geri alınabilir (VaultApp.undoUpdate)
  const undo = (recordId: string) =>
    void run(async () => {
      const result = await app.undoUpdate(recordId);
      if (result === 'undone') notifySuccess(t('Değişiklik geri alındı.'));
      else if (result === 'changed') notifyWarning(t('Kayıt bu arada değiştiği için geri alınmadı.'));
      else notifyWarning(t('Geri almak için süre doldu.'));
    });

  const restore = () =>
    void run(async () => {
      await app.restoreConflict(conflict.key);
      if (!current) return notifySuccess(t('Kayıt geri getirildi.'));
      notify(t('Bu cihazdaki hali geri yüklendi.'), 'success', { duration: UNDO_WINDOW_MS, action: { label: t('Geri al'), onClick: () => undo(conflict.id) } });
    });

  const value = (side: ConflictSide, field: Exclude<ConflictField, 'other'>, password?: string): string => {
    switch (field) {
      case 'parola':
        return !side.parola ? '—' : passwordShown ? (password ?? '—') : HIDDEN_PASSWORD;
      case 'otp':
        // İki halde de kod var ama anahtarları farklı
        return !side.otp ? t('Yok') : current?.otp && lost.otp ? t('Başka bir anahtar') : t('Var');
      case 'passkey':
        return side.passkey ?? t('Yok');
      case 'apps':
        return side.apps.join(', ') || t('Yok');
      default:
        return side[field] || '—';
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      aria-labelledby={`${id}-baslik`}
      aria-describedby={`${id}-ileti`}
      slotProps={{ paper: { sx: { m: 2, p: 3, width: '100%', maxWidth: 520, borderRadius: radius('dialog', 20), bgcolor: colors.surface, border: `1px solid ${colors.border}` } } }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
        <Box
          component="span"
          sx={{ width: 44, height: 44, flex: 'none', borderRadius: radius('small', 14), bgcolor: colors.elevated, color: colors.primaryText, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="esitle" size={22} strokeWidth={1.8} />
        </Box>
        <Box component="h2" id={`${id}-baslik`} sx={{ ...text.title2, flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
          {title}
        </Box>
        <GhostIconButton icon="kapat" label={t('Kapat')} onClick={onClose} />
      </Box>
      <Box component="p" id={`${id}-ileti`} sx={{ ...text.muted, mt: 1.5, fontSize: 14, lineHeight: '20px' }}>
        {message}
      </Box>

      {rows.length > 0 && (
        <Box
          role="table"
          aria-label={t('İki halin farkları')}
          sx={{ mt: 2, borderRadius: radius('card', 14), border: `1px solid ${colors.border}`, overflow: 'hidden' }}
        >
          <Box role="row" sx={{ display: 'grid', gridTemplateColumns: current ? '1fr 1fr' : '1fr', gap: 1.5, px: 1.75, py: 1, bgcolor: colors.elevated }}>
            {current && (
              <Box role="columnheader" sx={text.label}>
                {t('Kasadaki')}
              </Box>
            )}
            <Box role="columnheader" sx={text.label}>
              {t('Bu cihazdaki')}
            </Box>
          </Box>
          {rows.map(([field, label]) => (
            <Box key={field} role="rowgroup" sx={{ px: 1.75, py: 1.25, borderTop: `1px solid ${colors.border}` }}>
              <Box sx={{ ...text.label, fontSize: 12, mb: 0.5 }}>{t(label)}</Box>
              <Box role="row" sx={{ display: 'grid', gridTemplateColumns: current ? '1fr 1fr' : '1fr', gap: 1.5 }}>
                {current && <Cell field={field} value={value(current, field, passwords?.current)} />}
                <Cell field={field} value={value(lost, field, passwords?.lost)} />
              </Box>
            </Box>
          ))}
        </Box>
      )}
      {conflict.differs.includes('other') && (
        <Box component="p" sx={{ ...text.small, mt: 1.25, fontWeight: 500 }}>
          {t('Görünmeyen ayrıntılar da farklı (örneğin bağlı uygulamanın imzası).')}
        </Box>
      )}
      {rows.some(([field]) => field === 'parola') && (
        <Button size="small" variant="text" onClick={() => void togglePasswords()} sx={{ mt: 1, alignSelf: 'flex-start' }}>
          <Icon name={passwordShown ? 'gizle' : 'goster'} size={18} />
          {current
            ? passwordShown
              ? t('Parolaları gizle')
              : t('Parolaları göster')
            : passwordShown
              ? t('Parolayı gizle')
              : t('Parolayı göster')}
        </Button>
      )}

      <Box sx={{ mt: 2.5, display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 1 }}>
        <Button variant="outlined" onClick={keep}>
          {current ? t('Kasadakini koru') : t('Silinmiş kalsın')}
        </Button>
        <Button variant="contained" onClick={restore}>
          {current ? t('Bu cihazdakini geri yükle') : t('Geri getir')}
        </Button>
      </Box>
    </Dialog>
  );
}

function Cell({ field, value }: { field: ConflictField; value: string }) {
  return (
    <Box
      role="cell"
      sx={{
        minWidth: 0,
        fontSize: 15,
        fontWeight: 600,
        overflowWrap: 'anywhere',
        ...(field === 'parola' && { fontFamily: fonts.mono, fontVariantLigatures: 'none', fontWeight: 500 }),
      }}
    >
      {value}
    </Box>
  );
}

function filled(side: ConflictSide, field: Exclude<ConflictField, 'other'>): boolean {
  const value = side[field];
  return Array.isArray(value) ? value.length > 0 : Boolean(value);
}
