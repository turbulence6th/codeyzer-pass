import React, { useEffect, useState } from 'react';
import { Box, Button, Dialog } from '@mui/material';
import { BACKUP_FILE_FILTER } from '../../app/backup';
import type { RestorePlan } from '../../app/backup';
import { messageOf } from '../../app/errorMessages';
import { BackupFormatError, BackupPasswordError, parseBackupFile } from '../../core';
import type { BackupContents } from '../../core';
import useNotifier from '../../hooks/useNotifier';
import type { OpenedFile } from '../../services/files/FileService';
import { useAppState, usePlatform, useRun, useVault } from '../AppContext';
import { Field, GhostIconButton } from '../components/Controls';
import { Icon } from '../components/Icon';
import { Page, StepHeader } from '../components/Page';
import { UnlockSetupNotice, useUnlockReadiness } from '../components/UnlockSetupNotice';
import { useIsDesktop } from '../hooks';
import { dateTimeLabel, platformLabel } from '../format';
import { radius, surface, text } from '../theme/styles';
import { belowTopInset } from '../theme/theme';
import { colors } from '../theme/tokens';
import { tCount } from '../../i18n/locale';
import { useT } from '../i18n';

/**
 * Yedekten geri yükleme (AGENTS.md 3.13). Dosyayı kullanıcı sistemin penceresinde seçer (USB bellek), parolayla açılır,
 * kasaya ne olacağı gösterilir; onaylanınca yazılır. Açık kasada Ayarlar'dan (RestoreDialog), bütün cihazlar kaybolduysa
 * kurulum ekranından yeni kasa olarak (RestoreVaultScreen).
 */

/** Dosya seçme ve parola adımı; yedek açılınca onOpened. Açık içerik çağırana geçer, burada tutulmaz. */
function OpenBackupStep({ onOpened, autoFocus }: { onOpened(contents: BackupContents): void; autoFocus?: boolean }) {
  const t = useT();
  const app = useVault();
  const run = useRun();
  const { files } = usePlatform();
  const [file, setFile] = useState<OpenedFile>();
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const [error, setError] = useState<string>();
  const [opening, setOpening] = useState(false);

  const pick = async () => {
    const opened = await run(() => files.open(BACKUP_FILE_FILTER));
    if (!opened) return;
    try {
      parseBackupFile(opened.text);
      setFile(opened);
      setError(undefined);
    } catch (problem) {
      setFile(undefined);
      setError(problem instanceof BackupFormatError ? messageOf(problem) : t('Dosya okunamadı.'));
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!file || !password || opening) return;
    setOpening(true);
    setError(undefined);
    try {
      const contents = await app.readBackup(file.text, password);
      setPassword('');
      onOpened(contents);
    } catch (problem) {
      setError(problem instanceof BackupPasswordError ? t('Parola yanlış ya da dosya değiştirilmiş.') : messageOf(problem));
    } finally {
      setOpening(false);
    }
  };

  return (
    <Box component="form" onSubmit={submit} sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      {file ? (
        <Box sx={{ ...surface.card, display: 'flex', alignItems: 'center', gap: 1.5, p: '12px 12px 12px 14px' }}>
          <Icon name="kalkan" color={colors.primaryText} />
          <Box component="span" sx={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 600, overflowWrap: 'anywhere' }}>
            {file.name}
          </Box>
          <Button variant="text" onClick={() => void pick()} sx={{ color: colors.primaryText, fontSize: 14 }}>
            {t('Değiştir')}
          </Button>
        </Box>
      ) : (
        <Button variant="outlined" size="large" onClick={() => void pick()} autoFocus={autoFocus}>
          <Icon name="yukle" />
          {t('Yedek dosyasını seç')}
        </Button>
      )}
      {file && (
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
      )}
      {error && (
        <Box component="p" role="alert" sx={{ m: 0, fontSize: 13, color: colors.dangerText }}>
          {error}
        </Box>
      )}
      {file && (
        <Button type="submit" variant="contained" size="large" disabled={!password || opening}>
          {t('Yedeği aç')}
        </Button>
      )}
    </Box>
  );
}

/** Yedeğin nereden geldiği ve (açık kasada) kasaya ne olacağı. */
function BackupSummary({ contents, plan }: { contents: BackupContents; plan?: RestorePlan }) {
  useT();
  const lines = plan
    ? [
        plan.add.length > 0 && tCount(plan.add.length, '{count} kayıt eklenecek·tekil', '{count} kayıt eklenecek'),
        plan.update.length > 0 && tCount(plan.update.length, '{count} kayıt yedekteki haliyle güncellenecek·tekil', '{count} kayıt yedekteki haliyle güncellenecek'),
        plan.same > 0 && tCount(plan.same, '{count} kayıt kasada zaten aynı·tekil', '{count} kayıt kasada zaten aynı'),
        plan.newerInVault > 0 &&
          tCount(plan.newerInVault, '{count} kaydın kasadaki hali daha yeni, dokunulmayacak·tekil', '{count} kaydın kasadaki hali daha yeni, dokunulmayacak'),
      ].filter((line): line is string => Boolean(line))
    : [];
  return (
    <Box sx={{ ...surface.card, display: 'flex', flexDirection: 'column', gap: 1.25, p: '14px 16px' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
        <Icon name="kalkan" color={colors.primaryText} />
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.25, minWidth: 0 }}>
          <Box component="span" sx={{ fontSize: 15, fontWeight: 700 }}>
            {tCount(contents.records.length, '{count} kayıt·tekil', '{count} kayıt')}
          </Box>
          <Box component="span" sx={{ fontSize: 13, color: colors.muted }}>
            {contents.device.name} ({platformLabel(contents.device.platform)}) · {dateTimeLabel(contents.createdAt)}
          </Box>
        </Box>
      </Box>
      {lines.length > 0 && (
        <Box component="ul" sx={{ m: 0, pl: 4.5, display: 'flex', flexDirection: 'column', gap: 0.5, fontSize: 14, color: colors.text }}>
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </Box>
      )}
    </Box>
  );
}

/** Ayarlar › Yedekleme › Yedekten geri yükle: yedek açık kasaya katılır, kasadaki daha yeni değişiklik ezilmez. */
export function RestoreDialog({ open, onClose }: { open: boolean; onClose(): void }) {
  const t = useT();
  const app = useVault();
  const run = useRun();
  const desktop = useIsDesktop();
  const { records } = useAppState();
  const { notifySuccess } = useNotifier();
  const [contents, setContents] = useState<BackupContents>();
  const [restoring, setRestoring] = useState(false);

  // Açılan yedek pencere kapanınca bellekte kalmasın
  useEffect(() => setContents(undefined), [open]);

  // Plan kasanın tam içeriğiyle karşılaştırılarak VaultApp'te kurulur (aynı içerik "zaten var" sayılır); arayüze parola gelmez
  const [plan, setPlan] = useState<RestorePlan>();
  useEffect(() => {
    setPlan(undefined);
    if (!contents) return;
    let cancelled = false;
    void run(() => app.restorePlan(contents)).then((result) => !cancelled && setPlan(result));
    return () => {
      cancelled = true;
    };
  }, [app, contents, records]); // eslint-disable-line react-hooks/exhaustive-deps
  const changes = plan ? plan.add.length + plan.update.length : 0;

  const restore = async () => {
    if (!contents) return;
    setRestoring(true);
    const result = await run(() => app.restoreBackup(contents));
    setRestoring(false);
    if (!result) return;
    notifySuccess(tCount(result.added + result.updated, '{count} kayıt geri yüklendi·tekil', '{count} kayıt geri yüklendi'));
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={restoring ? undefined : onClose}
      fullScreen={!desktop}
      fullWidth
      maxWidth="sm"
      aria-labelledby="geri-yukle-basligi"
      slotProps={{ paper: { sx: desktop ? { borderRadius: radius('dialog', 20), border: `1px solid ${colors.border}` } : undefined } }}
    >
      <Box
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
          <Box component="h2" id="geri-yukle-basligi" sx={{ ...text.title2, fontSize: 22, fontWeight: 800 }}>
            {t('Yedekten geri yükle')}
          </Box>
          <GhostIconButton icon="kapat" label={t('Kapat')} onClick={() => !restoring && onClose()} />
        </Box>

        {!contents || !plan ? (
          <>
            <Box component="p" sx={text.muted}>
              {t('Şifreli yedek dosyasını seç ve yedeği alırken verdiğin parolayı yaz. Kasada olmayan kayıtlar geri gelir; kasada yedekten sonra değişen kayıtlara dokunulmaz.')}
            </Box>
            <OpenBackupStep onOpened={setContents} autoFocus />
          </>
        ) : (
          <>
            <BackupSummary contents={contents} plan={plan} />
            {changes === 0 && (
              <Box component="p" sx={text.muted}>
                {t('Yedekteki bütün kayıtlar kasada var; geri yüklenecek bir şey yok.')}
              </Box>
            )}
            <Box sx={{ flex: 1 }} />
            <Box sx={{ display: 'flex', flexDirection: desktop ? 'row-reverse' : 'column', gap: 1.25, mt: 1 }}>
              <Button variant="contained" size="large" onClick={() => void restore()} disabled={changes === 0 || restoring} sx={{ flex: desktop ? 1 : undefined }}>
                {t('Geri yükle')}
              </Button>
              <Button variant="text" size="large" onClick={onClose} disabled={restoring}>
                {t('Vazgeç')}
              </Button>
            </Box>
          </>
        )}
      </Box>
    </Dialog>
  );
}

/** Kurulum ekranı › Yedekten geri yükle: bütün cihazlar kaybolduysa kasa yedekten yeni kurulur. */
export function RestoreVaultScreen() {
  const t = useT();
  const app = useVault();
  const run = useRun();
  const { busy } = useAppState();
  const { notifySuccess } = useNotifier();
  const [contents, setContents] = useState<BackupContents>();
  const [name, setName] = useState('');
  const readiness = useUnlockReadiness();

  useEffect(() => {
    void app.defaultDeviceName().then((suggested) => setName((current) => current || suggested));
  }, [app]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!contents) return;
    const done = await run(async () => {
      await app.createVault(name, contents);
      return true;
    });
    if (done) notifySuccess(tCount(contents.records.length, '{count} kayıt geri yüklendi·tekil', '{count} kayıt geri yüklendi'));
  };

  return (
    <Page gap={2.75}>
      <StepHeader to="/" label={t('Yedekten geri yükle')} />
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
        <Box component="h1" sx={{ ...text.title1, fontSize: 26, lineHeight: '32px' }}>
          {contents ? t('Bu cihaza bir ad ver') : t('Kasanı yedekten geri yükle')}
        </Box>
        <Box component="p" sx={text.muted}>
          {contents
            ? t("Yedekteki kayıtlarla bu cihazda yeni bir kasa oluşturulur. Diğer cihazlarını sonra Cihazlar'dan eklersin.")
            : t("Bütün cihazların kaybolduysa kasanı şifreli yedekten geri yükle. Kasası açık bir cihazın varsa ondan bağlan; yedeği sonra Ayarlar'dan da yükleyebilirsin.")}
        </Box>
      </Box>
      {contents ? (
        <Box component="form" onSubmit={submit} sx={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <BackupSummary contents={contents} />
          <Field
            label={t('Cihaz adı')}
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoFocus
            inputProps={{ maxLength: 40, autoComplete: 'off' }}
          />
          <Box sx={{ flex: 1 }} />
          <UnlockSetupNotice readiness={readiness} />
          <Button type="submit" variant="contained" size="large" disabled={!name.trim() || busy > 0 || !readiness.ready}>
            {t('Kasayı oluştur ve geri yükle')}
          </Button>
        </Box>
      ) : (
        <OpenBackupStep onOpened={setContents} />
      )}
    </Page>
  );
}
