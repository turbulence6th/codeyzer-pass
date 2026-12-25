import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Autocomplete, Box, Button, Dialog, InputBase } from '@mui/material';
import {
  authenticatorAccounts,
  authenticatorDialogStart,
  authenticatorEntries,
  choiceConflicts,
  defaultChoice,
  type AuthenticatorAccount,
  type AuthenticatorChoice,
} from '../../app/authenticatorImport';
import { recordTitle } from '../../app/recordView';
import { isOtpMigration, OtpFormatError, parseOtpMigration } from '../../core';
import type { MigrationBatch } from '../../core';
import type { RecordSummary } from '../../app/recordSummary';
import useNotifier from '../../hooks/useNotifier';
import { useAppState, usePlatform, useRun, useVault } from '../AppContext';
import { Field, GhostIconButton, Notice } from '../components/Controls';
import { Icon } from '../components/Icon';
import { OtpCode } from '../components/OtpCode';
import { QrImageButtons, QrScanBox, ScanButton, useQrImageSources, useScanSupported } from '../components/QrScan';
import { useDialogPhase } from '../dialogPhase';
import { useIsDesktop, useTotp } from '../hooks';
import { radius, surface, text } from '../theme/styles';
import { belowTopInset } from '../theme/theme';
import { colors } from '../theme/tokens';
import { messageOf } from '../../app/errorMessages';
import { t, tCount } from '../../i18n/locale';
import { useT } from '../i18n';

type Option = { kind: 'new' } | { kind: 'skip' } | { kind: 'attach'; recordId: string; title: string; username: string; hasCode: boolean };

const NEW: Option = { kind: 'new' };
const SKIP: Option = { kind: 'skip' };

/**
 * Google Authenticator'dan toplu aktarma: "Hesapları aktar" QR'ları kamerayla, ekran görüntüsünden ya da bağlantı
 * yapıştırılarak okunur; sonra her hesap için kullanıcı nereye gideceğini seçer (var olan kayıt, yeni kayıt, atla).
 * Bilgisayar kamerasızdır: QR'ı seçilen ya da panodaki görselden okur (DOGRULAMA_KODLARI.md 3.10). QR okumayan cihazda
 * aktarma yoktur: pencere telefona yönlendirir, kodlar eşitlemeyle gelir.
 * link: işletim sisteminin açtırdığı kurulum bağlantısı (Mac); okuma adımı atlanır, sitenin tek hesaplık otpauth
 * bağlantısında pencere "Doğrulama kodu ekle" olur. firstCode: kayıt formunda görselden okunan aktarma kodu; okuma
 * adımında okunmuş gelir (eksik parçalar orada söylenir). clipboardNote: o kod panodan okundu, panoyu temizleme notu açık gelir.
 */
export function AuthenticatorImportDialog({
  open,
  onClose,
  link,
  firstCode,
  clipboardNote,
}: {
  open: boolean;
  onClose(): void;
  link?: string;
  firstCode?: string;
  clipboardNote?: boolean;
}) {
  const t = useT();
  const app = useVault();
  const run = useRun();
  const desktop = useIsDesktop();
  const { records } = useAppState();
  const { notifySuccess, notifyError } = useNotifier();
  const single = link !== undefined && !isOtpMigration(link);
  const [batches, setBatches] = useState<MigrationBatch[]>([]);
  const [step, setStep] = useState<'read' | 'choose'>('read');
  const [choices, setChoices] = useState<Record<string, AuthenticatorChoice>>({});

  // Açılınca baştan kurulur, pencere kaybolunca okunan kodlar bırakılır (authenticatorDialogStart; kapanırken pencere
  // olduğu gibi kalır); seçimin sonucu (checked) da batches değişince gider
  const { phase, onExited } = useDialogPhase(open);
  useEffect(() => {
    const start = authenticatorDialogStart({ phase, link, firstCode });
    if (!start) return;
    setChoices({});
    setBatches(start.batches);
    setStep(start.step);
    if (!start.failure) return;
    if (start.failure.source === 'code') {
      notifyError(start.failure.error instanceof OtpFormatError ? messageOf(start.failure.error) : t('Aktarma kodu okunamadı.'));
      return;
    }
    notifyError(start.failure.error instanceof OtpFormatError ? messageOf(start.failure.error) : t('Kurulum bağlantısı okunamadı.'));
    onClose();
  }, [phase, link, firstCode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Okurken sayı için kasaya bakmadan; seçimde kasadaki kodlarla karşılaştırılmış hali VaultApp verir (kod anahtarları
  // arayüze gelmez). O gelene kadar liste boş, aktarma kapalı.
  const read = useMemo(() => authenticatorAccounts(batches, records), [batches, records]);
  const [checked, setChecked] = useState<AuthenticatorAccount[]>();
  useEffect(() => {
    setChecked(undefined);
    if (step !== 'choose') return;
    let cancelled = false;
    void run(() => app.authenticatorAccounts(batches)).then((result) => !cancelled && setChecked(result));
    return () => {
      cancelled = true;
    };
  }, [app, step, batches, records]); // eslint-disable-line react-hooks/exhaustive-deps
  const accounts = checked ?? [];
  const choiceOf = (account: AuthenticatorAccount) => choices[account.key] ?? defaultChoice(account);
  const conflicts = choiceConflicts(accounts.map(choiceOf));
  const importing = accounts.filter((account) => account.otp && choiceOf(account).kind !== 'skip').length;

  const finish = async () => {
    const done = await run(async () => {
      await app.importRecords(authenticatorEntries(accounts, choices, records, () => crypto.randomUUID()));
      return true;
    });
    if (done) {
      notifySuccess(single ? t('Doğrulama kodu eklendi') : tCount(importing, '{count} doğrulama kodu aktarıldı·tekil', '{count} doğrulama kodu aktarıldı'));
      onClose();
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullScreen={!desktop}
      fullWidth
      maxWidth="sm"
      aria-labelledby="ga-aktarma-basligi"
      slotProps={{ paper: { sx: desktop ? { borderRadius: radius('dialog', 20), border: `1px solid ${colors.border}` } : undefined }, transition: { onExited } }}
    >
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          gap: 2,
          px: desktop ? 4 : 2.5,
          pt: desktop ? 3.5 : belowTopInset(16),
          pb: desktop ? 3.5 : 'calc(env(safe-area-inset-bottom) + 24px)',
          minHeight: desktop ? undefined : '100%',
          // Tam ekranda içerik ekrandan uzunsa form ekran boyuna sıkışmasın: alt boşluk (ana ekran çubuğu payı) içeriğin
          // sonunda kalır, sona kaydırınca son düğme çubuğun altına girmez
          flexShrink: 0,
          boxSizing: 'border-box',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Box component="h2" id="ga-aktarma-basligi" sx={{ ...text.title2, fontSize: 22, fontWeight: 800 }}>
            {single ? t('Doğrulama kodu ekle') : t("Google Authenticator'dan aktar")}
          </Box>
          <GhostIconButton icon="kapat" label={t('Kapat')} onClick={onClose} />
        </Box>
        {step === 'read' ? (
          <ReadStep batches={batches} onBatch={(batch) => setBatches((current) => addBatch(current, batch))} onNext={() => setStep('choose')} onClose={onClose} count={read.length} clipboardNote={clipboardNote} />
        ) : (
          <>
            <Box component="p" sx={{ ...text.muted, m: 0 }}>
              {single
                ? t(
                    'Kodun nereye gideceğini seç: kasadaki bir kayda bağla ya da sadece koddan oluşan yeni kayıt yap. Site kurulumu bitirmek için satırdaki kodu ister.',
                  )
                : t(
                    "Her hesabın kodunun nereye gideceğini seç: kasadaki bir kayda bağla, sadece koddan oluşan yeni kayıt yap ya da atla. Satırdaki kodu Google Authenticator'dakiyle karşılaştırabilirsin.",
                  )}
            </Box>
            <Box component="ul" sx={{ m: 0, p: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 1.25 }}>
              {accounts.map((account) => (
                <AccountRow
                  key={account.key}
                  account={account}
                  records={records}
                  choice={choiceOf(account)}
                  conflict={(() => {
                    const choice = choiceOf(account);
                    return choice.kind === 'attach' && conflicts.has(choice.recordId);
                  })()}
                  onChoose={(choice) => setChoices((current) => ({ ...current, [account.key]: choice }))}
                />
              ))}
            </Box>
            <Box sx={{ flex: 1 }} />
            <Box sx={{ display: 'flex', flexDirection: desktop ? 'row-reverse' : 'column', gap: 1.25 }}>
              <Button variant="contained" size="large" disabled={importing === 0 || conflicts.size > 0} onClick={() => void finish()} sx={{ flex: desktop ? 1 : undefined }}>
                {single ? t('Kodu ekle') : importing > 0 ? tCount(importing, '{count} kodu aktar·tekil', '{count} kodu aktar') : t('Aktarılacak kod yok')}
              </Button>
              <Button variant="text" size="large" onClick={link === undefined ? () => setStep('read') : onClose}>
                {link === undefined ? t('Geri') : t('Vazgeç')}
              </Button>
            </Box>
          </>
        )}
      </Box>
    </Dialog>
  );
}

/** Aynı aktarmanın aynı parçası ikinci kez okunursa yenisi eklenmez. */
function addBatch(batches: MigrationBatch[], batch: MigrationBatch): MigrationBatch[] {
  const known = batches.some((each) => each.batchId === batch.batchId && each.batchIndex === batch.batchIndex);
  return known ? batches : [...batches, batch];
}

function ReadStep({
  batches,
  count,
  onBatch,
  onNext,
  onClose,
  clipboardNote,
}: {
  batches: MigrationBatch[];
  count: number;
  onBatch(batch: MigrationBatch): void;
  onNext(): void;
  onClose(): void;
  /** İlk kod panodan okundu: panoyu temizleme notu açık gelir. */
  clipboardNote?: boolean;
}) {
  const t = useT();
  const { qrScanner } = usePlatform();
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string>();
  const [link, setLink] = useState('');
  const [images, setImages] = useState(false);
  const canScan = useScanSupported();
  // Kamerasız cihaz (bilgisayar) görseli dosyadan ya da panodan verir; telefonda ekran görüntüsü aşağıdaki düğmeyle seçilir
  const imageSources = useQrImageSources();
  // QR'ı ne kamerayla ne görselden okuyan cihaz aktarmaz, telefona yönlendirir
  const readable = canScan !== false || images;
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void qrScanner.canReadImages().then(setImages, () => setImages(false));
  }, [qrScanner]);

  /** Okunan metinlerdeki aktarma kodları; hiç yoksa ya da bozuksa hata gösterilir. */
  /** Okunan aktarma kodlarını alır; kabul edildiyse true (panodan okunduysa panoyu temizleme notu çıkar). */
  const accept = (values: string[]): boolean => {
    const codes = values.flatMap((value) => value.split(/\s+/)).filter(isOtpMigration);
    if (codes.length === 0) {
      setError(t("Bu, Google Authenticator'ın aktarma kodu değil. Uygulamada Hesapları aktar › Hesapları dışa aktar'ı seç."));
      return false;
    }
    try {
      codes.forEach((code) => onBatch(parseOtpMigration(code)));
      setError(undefined);
      return true;
    } catch (failure) {
      setError(failure instanceof OtpFormatError ? messageOf(failure) : t('Aktarma kodu okunamadı.'));
      return false;
    }
  };

  const readImages = async (files: FileList | null) => {
    if (!files?.length) return;
    try {
      const values = (await Promise.all(Array.from(files, (file) => qrScanner.readImage(file)))).flat();
      if (values.length === 0) setError(t('Görüntüde QR kodu bulunamadı.'));
      else accept(values);
    } catch {
      setError(t('Görüntü okunamadı.'));
    }
  };

  // Aktarmanın bütün parçaları okundu mu (Google Authenticator çok hesabı birkaç QR'a böler)
  const transfers = new Map<number, { size: number; read: number }>();
  for (const batch of batches) {
    const entry = transfers.get(batch.batchId) ?? { size: batch.batchSize, read: 0 };
    entry.read += 1;
    transfers.set(batch.batchId, entry);
  }
  const missing = Array.from(transfers.values()).reduce((total, entry) => total + Math.max(entry.size - entry.read, 0), 0);

  if (!readable) {
    return (
      <>
        <Notice tone="neutral" icon="bilgi">
          {t("Bu cihaz QR okumuyor. Google Authenticator'dan aktarmayı telefonundaki Codeyzer Pass'te yap; kodlar eşitlemeyle buraya da gelir.")}
        </Notice>
        <Button variant="contained" size="large" onClick={onClose}>
          {t('Kapat')}
        </Button>
      </>
    );
  }

  return (
    <>
      <Box component="ol" sx={{ ...text.muted, m: 0, pl: 2.5, display: 'flex', flexDirection: 'column', gap: 0.75 }}>
        <li>{t("Google Authenticator'da menüden Hesapları aktar › Hesapları dışa aktar'ı seç ve aktarılacak hesapları işaretle.")}</li>
        <li>{t('Gösterilen QR kodunu okut. Çok hesap varsa birkaç QR olur; her birini sırayla okut.')}</li>
        {images && <li>{t("QR'ın ekran görüntüsünü de buradan seçebilirsin (Google Authenticator başka bir cihazdaysa görüntüyü bu cihaza aktar).")}</li>}
        {imageSources.tip && <li>{imageSources.tip}</li>}
      </Box>

      {batches.length > 0 && (
        <Notice tone="neutral" icon="onay">
          {tCount(count, '{count} hesap okundu·tekil', '{count} hesap okundu')}
          {missing > 0 ? ` · ${tCount(missing, '{count} QR daha var, sıradakini okut·tekil', '{count} QR daha var, sıradakini okut')}` : ''}
        </Notice>
      )}
      {error && (
        <Box component="p" role="alert" sx={{ m: 0, fontSize: 14, color: colors.dangerText }}>
          {error}
        </Box>
      )}

      {scanning ? (
        <QrScanBox
          hint={t("Google Authenticator'ın Hesapları dışa aktar ekranındaki QR kodunu çerçeveye getir.")}
          onResult={(value) => {
            setScanning(false);
            accept([value]);
          }}
          onCancel={() => setScanning(false)}
        />
      ) : (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
          <ScanButton label={batches.length > 0 ? t('Sıradaki QR kodunu okut') : t('QR kodunu kamerayla okut')} onScan={() => setScanning(true)} />
          <QrImageButtons
            sources={imageSources}
            initialClipboardNote={clipboardNote}
            onValues={(values) => {
              if (values === null) setError(t('Panoda görsel yok. Önce QR kodunun ekran görüntüsünü panoya al.'));
              else if (values.length === 0) setError(t('Görüntüde QR kodu bulunamadı.'));
              else return accept(values);
              return false;
            }}
            onFailure={setError}
          />
          {images && !imageSources.file && (
            <>
              <Button variant="outlined" size="large" onClick={() => fileInput.current?.click()}>
                <Icon name="yukle" />
                {t('Ekran görüntüsünden oku')}
              </Button>
              <input
                ref={fileInput}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={(event) => {
                  void readImages(event.target.files);
                  event.target.value = '';
                }}
              />
            </>
          )}
          <Field
            label={t('Ya da aktarma bağlantısını yapıştır')}
            value={link}
            onChange={(event: React.ChangeEvent<HTMLInputElement>) => setLink(event.target.value)}
            mono
            inputProps={{ autoComplete: 'off', spellCheck: false, autoCapitalize: 'none' }}
            trailing={
              <Button
                variant="outlined"
                disabled={!link.trim()}
                onClick={() => {
                  accept([link]);
                  setLink('');
                }}
                sx={{ px: 2, borderRadius: radius('control', 12) }}
              >
                {t('Ekle')}
              </Button>
            }
          />
        </Box>
      )}

      <Box sx={{ flex: 1 }} />
      <Button variant="contained" size="large" disabled={count === 0 || scanning} onClick={onNext}>
        {missing > 0 ? t('Okunanlarla devam et') : t('Devam')}
      </Button>
    </>
  );
}

function optionLabel(option: Option): string {
  if (option.kind === 'new') return t('Yeni kayıt (sadece kod)');
  if (option.kind === 'skip') return t('Atla');
  return option.username ? `${option.title} · ${option.username}` : option.title;
}

function AccountRow({
  account,
  records,
  choice,
  conflict,
  onChoose,
}: {
  account: AuthenticatorAccount;
  records: RecordSummary[];
  choice: AuthenticatorChoice;
  conflict: boolean;
  onChoose(choice: AuthenticatorChoice): void;
}) {
  const t = useT();
  const live = useTotp(account.otp);
  const options = useMemo((): Option[] => {
    const own = records.map((record): Option => ({
      kind: 'attach',
      recordId: record.id,
      title: recordTitle(record),
      username: record.kullaniciAdi,
      hasCode: record.otp,
    }));
    // Önerilen kayıt listenin başında
    own.sort((a, b) => Number(b.kind === 'attach' && b.recordId === account.suggestion) - Number(a.kind === 'attach' && a.recordId === account.suggestion));
    return [NEW, SKIP, ...own];
  }, [records, account.suggestion]);
  const selected =
    choice.kind === 'attach'
      ? (options.find((option) => option.kind === 'attach' && option.recordId === choice.recordId) ?? NEW)
      : choice.kind === 'new'
        ? NEW
        : SKIP;
  const title = account.issuer || account.account || t('Adsız hesap');
  const existing = account.existing ? records.find((record) => record.id === account.existing) : undefined;
  const target = selected.kind === 'attach' ? selected : undefined;

  return (
    <Box component="li" sx={{ ...surface.card, p: 1.75, display: 'flex', flexDirection: 'column', gap: 1.25, opacity: account.otp ? 1 : 0.6 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Box sx={{ fontSize: 15, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</Box>
          {account.account && account.issuer && (
            <Box sx={{ fontSize: 13, color: colors.muted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{account.account}</Box>
          )}
        </Box>
        {live && <OtpCode otp={live} />}
      </Box>
      {account.otp ? (
        <Autocomplete<Option, false, true, false>
          options={options}
          value={selected}
          disableClearable
          onChange={(_event, option) => onChoose(option.kind === 'attach' ? { kind: 'attach', recordId: option.recordId } : option)}
          getOptionLabel={optionLabel}
          groupBy={(option) => (option.kind === 'attach' ? t('Kasadaki kayıtlar') : t('Seçenekler'))}
          isOptionEqualToValue={(option, value) =>
            option.kind === value.kind && (option.kind !== 'attach' || (value.kind === 'attach' && option.recordId === value.recordId))
          }
          noOptionsText={t('Kayıt bulunamadı')}
          slotProps={{ paper: { sx: { bgcolor: colors.elevated, border: `1px solid ${colors.border}`, borderRadius: radius('dialog', 12) } } }}
          renderInput={(params) => (
            <InputBase
              ref={params.slotProps.input.ref}
              inputProps={{ ...params.slotProps.htmlInput, 'aria-label': t('{name} kodunun gideceği yer', { name: title }) }}
              endAdornment={params.slotProps.input.endAdornment}
              sx={{ ...surface.input, height: 44, width: '100%' }}
            />
          )}
        />
      ) : (
        <Box sx={{ fontSize: 13, color: colors.muted }}>{t('{reason}; aktarılamaz.', { reason: account.unsupported ? t(account.unsupported) : '' })}</Box>
      )}
      {existing && choice.kind === 'skip' && (
        <Box sx={{ fontSize: 13, color: colors.muted }}>{t('Bu kod zaten kasada: {name}', { name: recordTitle(existing) })}</Box>
      )}
      {target?.hasCode && !conflict && <Box sx={{ fontSize: 13, color: colors.warningText }}>{t('Kayıttaki doğrulama kodunun yerini alır.')}</Box>}
      {conflict && (
        <Box role="alert" sx={{ fontSize: 13, color: colors.dangerText }}>
          {t('Bu kayda başka bir hesabın kodu da bağlandı; bir kayıtta tek kod olur.')}
        </Box>
      )}
    </Box>
  );
}
