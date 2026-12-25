import React, { useCallback, useEffect, useState } from 'react';
import { Box, Button, Dialog } from '@mui/material';
import { BACKUP_RULE_PARAMS, backupPasswordProblem, generateBackupPassword } from '../../app/backup';
import { saveBackupOpener } from '../../app/backupOpener';
import useNotifier from '../../hooks/useNotifier';
import { useAppState, usePlatform, useRun, useVault } from '../AppContext';
import { Field, GhostIconButton, Notice } from '../components/Controls';
import { StrengthBars } from '../components/StrengthBars';
import { useIsDesktop } from '../hooks';
import { radius, text } from '../theme/styles';
import { belowTopInset } from '../theme/theme';
import { colors } from '../theme/tokens';
import { tCount } from '../../i18n/locale';
import { backupSavedNotice } from '../backupOpenerNotice';
import { useT } from '../i18n';

/**
 * Şifreli yedek (AGENTS.md 3.13): kullanıcının seçtiği parolayla şifreli tek dosya, cihazın dışında (USB bellek, başka bir
 * bilgisayar) saklanmak için: telefonda İndirilenler'e kaydedilen yedek telefonla birlikte kaybolurdu.
 * Kaydetmeden önce kimlik yeniden doğrulanır (VaultApp.createBackup), yeri sistemin kaydetme penceresinde kullanıcı seçer.
 * Pencere bulutu engelleyemez (iPhone'da iCloud Drive, Android'de Drive seçilebilir): parolalı dosya buluta yüklenmesin diye
 * uyarır, bulut için kurtarma anahtarlı yedeği gösterir. Kaydedilince bildirim yedek açıcıyı da kaydetmeyi önerir.
 */
export function BackupDialog({ open, onClose }: { open: boolean; onClose(): void }) {
  const t = useT();
  const app = useVault();
  const run = useRun();
  const desktop = useIsDesktop();
  const { files, ui } = usePlatform();
  const { records } = useAppState();
  // Kaydetme penceresinin ilk gösterdiği bulut: Apple'da iCloud Drive, diğerlerinde Google Drive
  const apple = ui === 'ios' || ui === 'macos';
  const { notify } = useNotifier();
  const saveOpener = useSaveBackupOpener();
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [shown, setShown] = useState(false);
  const [saving, setSaving] = useState(false);
  // Üretilen parola kutularda duruyor: kâğıda yazılması hatırlatılır (inceleme bulgusu H9)
  const [generated, setGenerated] = useState<string>();

  // Parola pencere kapanınca bellekte kalmasın
  useEffect(() => {
    setPassword('');
    setRepeat('');
    setShown(false);
    setGenerated(undefined);
  }, [open]);

  const generate = () => {
    const value = generateBackupPassword();
    setPassword(value);
    setRepeat(value);
    setShown(true);
    setGenerated(value);
  };

  const problemKey = backupPasswordProblem(password);
  const mismatch = repeat.length > 0 && repeat !== password;
  // Düğme sebepsiz pasif kalmaz: eksik ya da tutmayan kural düğmenin yanında yazılır (AGENTS.md 5.3; inceleme bulgusu A8)
  const missing = !password
    ? t('Kaydetmek için bir yedek parolası yaz.')
    : problemKey
      ? t(problemKey, BACKUP_RULE_PARAMS)
      : !repeat
        ? t('Kaydetmek için parolayı ikinci kutuya da yaz.')
        : mismatch
          ? t('Parolalar aynı değil.')
          : '';
  const canSave = !missing && !saving;

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSave) return;
    setSaving(true);
    try {
      const backup = await run(() => app.createBackup(password));
      if (!backup) return;
      const saved = await run(() => files.save({ name: backup.fileName, mimeType: 'application/json', text: backup.text }));
      if (saved) {
        // Ayarlar › Yedekleme "Son yedek" ve tek cihazlı kasanın güvence şeridi; yazılamasa da yedek kaydedildi
        void app.noteBackupSaved().catch(() => undefined);
        // Yedeği uygulamasız açan dosya yedeğin yanında dursun: tek dokunuşla (kimlik sormaz, kasa verisi taşımaz)
        const notice = backupSavedNotice(backup.count);
        notify(notice.message, 'success', { duration: notice.duration, action: { label: notice.action, onClick: () => void saveOpener() } });
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={saving ? undefined : onClose}
      fullScreen={!desktop}
      fullWidth
      maxWidth="sm"
      aria-labelledby="yedek-basligi"
      slotProps={{ paper: { sx: desktop ? { borderRadius: radius('dialog', 20), border: `1px solid ${colors.border}` } : undefined } }}
    >
      <Box
        component="form"
        onSubmit={save}
        sx={{
          display: 'flex',
          flexDirection: 'column',
          gap: 2.25,
          px: desktop ? 4 : 2.5,
          pt: desktop ? 3.5 : belowTopInset(16),
          pb: desktop ? 3.5 : 'calc(env(safe-area-inset-bottom) + 24px)',
          minHeight: desktop ? undefined : '100%',
          flexShrink: 0,
          boxSizing: 'border-box',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Box component="h2" id="yedek-basligi" sx={{ ...text.title2, fontSize: 22, fontWeight: 800 }}>
            {t('Şifreli yedek')}
          </Box>
          <GhostIconButton icon="kapat" label={t('Kapat')} onClick={() => !saving && onClose()} />
        </Box>

        <Box component="p" sx={text.muted}>
          {tCount(
            records.length,
            'Kasandaki {count} kayıt bu parolayla şifrelenip tek dosyaya yazılır. Dosyayı bu cihazın dışında sakla (USB bellek ya da başka bir bilgisayar): cihazla birlikte kaybolmasın. Parolayı unutursan yedek açılamaz, Codeyzer Pass da açamaz; cihazın duruyorken yenisini al.·tekil',
            'Kasandaki {count} kayıt bu parolayla şifrelenip tek dosyaya yazılır. Dosyayı bu cihazın dışında sakla (USB bellek ya da başka bir bilgisayar): cihazla birlikte kaybolmasın. Parolayı unutursan yedek açılamaz, Codeyzer Pass da açamaz; cihazın duruyorken yenisini al.'
          )}
        </Box>

        <Field
          label={t('Yedek parolası')}
          value={password}
          onChange={(event: React.ChangeEvent<HTMLInputElement>) => setPassword(event.target.value)}
          type={shown ? 'text' : 'password'}
          mono
          autoFocus
          inputProps={{ autoComplete: 'off', spellCheck: false, autoCapitalize: 'none' }}
          trailing={
            <GhostIconButton
              icon={shown ? 'gizle' : 'goster'}
              label={shown ? t('Parolayı gizle') : t('Parolayı göster')}
              pressed={shown}
              onClick={() => setShown((current) => !current)}
              size={48}
              bordered
            />
          }
        />
        <Button variant="outlined" onClick={generate} disabled={saving} sx={{ alignSelf: 'flex-start', mt: -0.5 }}>
          {t('Güçlü parola üret')}
        </Button>
        {generated !== undefined && generated === password && (
          <Notice>{t('Bu parolayı bir kâğıda yaz ve yedekten ayrı bir yerde sakla. Yedeği yalnız bu parola açar; unutursan Codeyzer Pass da açamaz.')}</Notice>
        )}
        {password ? (
          <StrengthBars password={password} />
        ) : (
          <Box component="p" sx={{ m: 0, fontSize: 13, color: colors.muted }}>
            {t('En az {count} karakter (güçlü bir parolada {strong} yeter). Uzun bir cümle hem güçlü hem akılda kalır.', BACKUP_RULE_PARAMS)}
          </Box>
        )}
        <Field
          label={t('Parolayı tekrar yaz')}
          value={repeat}
          onChange={(event: React.ChangeEvent<HTMLInputElement>) => setRepeat(event.target.value)}
          type={shown ? 'text' : 'password'}
          mono
          inputProps={{ autoComplete: 'off', spellCheck: false, autoCapitalize: 'none' }}
        />

        <Notice>
          {apple
            ? t('Bu dosyayı buluta (iCloud Drive gibi) yükleme, e-postayla da gönderme. Koruma parolanın gücü kadardır: dosyayı ele geçiren biri parolayı bilgisayarda deneyebilir.')
            : t('Bu dosyayı buluta (Google Drive gibi) yükleme, e-postayla da gönderme. Koruma parolanın gücü kadardır: dosyayı ele geçiren biri parolayı bilgisayarda deneyebilir.')}
        </Notice>

        {/* Telefonda düğmeler ekranın dibinde; masaüstünde boşluk yalnız bir ara daha eklerdi (800 px'te düğme taşıyordu) */}
        {!desktop && <Box sx={{ flex: 1 }} />}
        {missing && (
          <Box
            component="p"
            id="yedek-eksik"
            sx={{ m: 0, mb: -1, fontSize: 13, lineHeight: '18px', color: mismatch ? colors.dangerText : colors.muted }}
          >
            {missing}
          </Box>
        )}
        <Box sx={{ display: 'flex', flexDirection: desktop ? 'row-reverse' : 'column', gap: 1.25, mt: missing ? 0 : 1 }}>
          <Button
            type="submit"
            variant="contained"
            size="large"
            disabled={!canSave}
            aria-describedby={missing ? 'yedek-eksik' : undefined}
            sx={{ flex: desktop ? 1 : undefined }}
          >
            {t('Yedeği kaydet')}
          </Button>
          <Button variant="text" size="large" onClick={onClose} disabled={saving}>
            {t('Vazgeç')}
          </Button>
        </Box>
      </Box>
    </Dialog>
  );
}

/**
 * Yedek açıcıyı (YEDEK_VE_KURTARMA.md 3.13) sistemin kaydetme penceresiyle kaydeder: yedekten sonraki bildirimden ve
 * Ayarlar › Yedekleme'deki satırdan. Kimlik sormaz; açıcı uygulamada çalıştırılmaz, yalnız dosya olarak yazılır.
 */
export function useSaveBackupOpener(): () => Promise<void> {
  const t = useT();
  const run = useRun();
  const { files } = usePlatform();
  const { notifySuccess } = useNotifier();
  return useCallback(async () => {
    const saved = await run(() => saveBackupOpener(files));
    if (saved) notifySuccess(t('Yedek açıcı kaydedildi'));
  }, [files, notifySuccess, run, t]);
}
