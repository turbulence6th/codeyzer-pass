import React, { useEffect, useMemo, useState } from 'react';
import { Box, Button, Dialog } from '@mui/material';
import { formatAndroidApps, hostOf, parseAndroidApps } from '../../app/recordView';
import { normalizeOtpInput, OtpFormatError } from '../../core';
import type { RecordPayload } from '../../core';
import type { RecordSummary } from '../../app/recordSummary';
import type { RecordEdit } from '../../app/VaultApp';
import { androidAppsOf, withAndroidApps } from '../../types/Parola';
import { DEFAULT_PASSWORD_OPTIONS, generatePassword } from '../../utils/passwordGenerator';
import { useRun, useVault } from '../AppContext';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Field, GhostIconButton } from '../components/Controls';
import { OtpCode } from '../components/OtpCode';
import { QrScanBox, ScanButton, useScanSupported } from '../components/QrScan';
import { StrengthBars } from '../components/StrengthBars';
import { closeAction, CloseReason, formChanged } from '../formGuard';
import { useIsDesktop, useTotp } from '../hooks';
import { text } from '../theme/styles';
import { belowTopInset } from '../theme/theme';
import { colors } from '../theme/tokens';
import { messageOf } from '../../app/errorMessages';
import { useT } from '../i18n';

interface FormValues {
  serviceName: string;
  url: string;
  kullaniciAdi: string;
  parola: string;
  /** Kayıtlı doğrulama kodu anahtarı (otpauth bağlantısı); yoksa boş. */
  otp: string;
  /** Bağlı Android uygulamaları, virgülle ayrılmış paket adları. */
  android: string;
}

/** Formun değerleri: düzenlemede kaydın tam içeriğinden (form açılınca yalnız o kayıt çözülür), yeni kayıtta boş. */
function valuesOf(full?: RecordPayload, initialName = ''): FormValues {
  return {
    serviceName: full?.metadata.serviceName ?? initialName,
    url: full?.metadata.url ?? '',
    kullaniciAdi: full?.data.kullaniciAdi ?? '',
    parola: full?.data.parola ?? '',
    otp: full?.data.otp ?? '',
    android: formatAndroidApps(androidAppsOf(full?.metadata)),
  };
}

/**
 * Formdaki değişiklik: kayıt VaultApp'te tam içeriğinin üzerine yazılır, formun göstermediği alanlar (geçiş anahtarı,
 * bilinmeyen gizli alanlar) korunur.
 */
function editOf(values: FormValues, otp: string | undefined, record?: RecordSummary): RecordEdit {
  const optional = (value: string) => value.trim() || undefined;
  return {
    data: { kullaniciAdi: values.kullaniciAdi.trim(), parola: values.parola, otp },
    metadata: withAndroidApps({ ...record?.metadata, serviceName: optional(values.serviceName), url: optional(values.url) }, parseAndroidApps(values.android)),
  };
}

/**
 * Yeni kayıt ve düzenleme formu. Mobilde tam ekran, masaüstünde ortada pencere. Pencerenin dışına tıklamak kapatmaz;
 * Escape, kapat ve Vazgeç kaydedilmemiş giriş varsa önce sorar (formGuard.ts).
 */
export function RecordFormDialog({
  open,
  record,
  initialName,
  onClose,
  onSaved,
}: {
  open: boolean;
  record?: RecordSummary;
  /** Yeni kayıtta adın ilk değeri (aramada "Bu adla yeni kayıt"). */
  initialName?: string;
  onClose(): void;
  onSaved?(id: string): void;
}) {
  const t = useT();
  const app = useVault();
  const run = useRun();
  const desktop = useIsDesktop();
  const [values, setValues] = useState<FormValues>(() => valuesOf(undefined, initialName));
  // Formun açıldığı andaki değerler (Vazgeç'in sorması için); düzenlemede kayıt çözülene kadar undefined
  const [initial, setInitial] = useState<FormValues | undefined>(() => (record ? undefined : valuesOf(undefined, initialName)));
  const [showPassword, setShowPassword] = useState(false);
  const [otpInput, setOtpInput] = useState('');
  const [scanning, setScanning] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [confirmGenerate, setConfirmGenerate] = useState(false);
  const canScan = useScanSupported();

  const recordId = record?.id;
  const recordHlc = record?.hlc;
  useEffect(() => {
    if (!open) return;
    setShowPassword(false);
    setOtpInput('');
    setScanning(false);
    setConfirmDiscard(false);
    setConfirmGenerate(false);
    const blank = valuesOf(undefined, initialName);
    setValues(blank);
    setInitial(recordId ? undefined : blank);
    if (!recordId) return;
    // Düzenlemede yalnız bu kayıt çözülür; okunamazsa form kapanır
    let cancelled = false;
    void run(() => app.revealRecord(recordId)).then((full) => {
      if (cancelled) return;
      if (!full) return onClose();
      setValues(valuesOf(full));
      setInitial(valuesOf(full));
    });
    return () => {
      cancelled = true;
    };
  }, [open, recordId, recordHlc, initialName]); // eslint-disable-line react-hooks/exhaustive-deps

  // Aramadan gelen ad değişiklik sayılmaz: kullanıcı bir şey yazmadıysa Vazgeç sormaz
  const dirty = useMemo(() => (initial ? formChanged(initial, values) : false) || otpInput.trim() !== '', [initial, values, otpInput]);
  const requestClose = (reason: CloseReason) => {
    const action = closeAction(reason, dirty);
    if (action === 'close') onClose();
    else if (action === 'confirm') setConfirmDiscard(true);
  };

  const set = (name: keyof FormValues) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setValues((current) => ({ ...current, [name]: event.target.value }));

  // Yeni girilen anahtar: yalnız anahtar verildiyse site ve hesap adı kayıttan gelir
  const pendingOtp = useMemo((): { uri?: string; error?: string } => {
    if (!otpInput.trim()) return {};
    try {
      return {
        uri: normalizeOtpInput(otpInput, {
          issuer: values.serviceName.trim() || hostOf(values.url) || undefined,
          account: values.kullaniciAdi.trim() || undefined,
        }),
      };
    } catch (error) {
      return { error: error instanceof OtpFormatError ? messageOf(error) : t('Anahtar okunamadı.') };
    }
  }, [otpInput, values.serviceName, values.url, values.kullaniciAdi, t]);
  const otp = values.otp || pendingOtp.uri;

  // Sadece doğrulama kodu olan kayıt da olur (parolası başka yerde tutulan hesap)
  // Sadece geçiş anahtarı olan kayıt da parolasız kaydedilir
  const named = Boolean(values.serviceName.trim() || values.url.trim());
  const secret = Boolean(values.parola || otp || record?.passkey);
  const canSave = named && secret && !pendingOtp.error && initial !== undefined;
  // "Kaydet" pasifken sebebi (inceleme bulgusu A9); kod anahtarının hatası kutusunun altında yazar
  const missing = initial === undefined ? '' : !named
    ? secret
      ? t('Kaydetmek için site adı ya da web adresi gir.')
      : t('Kaydetmek için site adı ya da web adresi ve parola ya da iki adımlı doğrulama anahtarı gir.')
    : !secret
      ? t('Kaydetmek için parola ya da iki adımlı doğrulama anahtarı gir.')
      : '';

  const generate = () => {
    setValues((current) => ({ ...current, parola: generatePassword({ ...DEFAULT_PASSWORD_OPTIONS, length: 20 }) }));
    setShowPassword(true);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const id = await run(() => app.saveRecord(editOf(values, otp, record), record?.id));
    if (id) {
      onSaved?.(id);
      onClose();
    }
  };

  return (
    <Dialog
      open={open}
      onClose={(_event, reason) => requestClose(reason)}
      fullScreen={!desktop}
      fullWidth
      maxWidth="sm"
      aria-labelledby="kayit-formu-basligi"
      slotProps={{ paper: { sx: desktop ? { borderRadius: '20px', border: `1px solid ${colors.border}` } : undefined } }}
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
          minHeight: desktop ? undefined : '100%',
          // Tam ekranda içerik ekrandan uzunsa form ekran boyuna sıkışmasın: pencere kayar, düğmeler alttaki yapışkan
          // çubukta kalır (ana ekran çubuğu payı çubuğun içindedir)
          flexShrink: 0,
          boxSizing: 'border-box',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Box component="h2" id="kayit-formu-basligi" sx={{ ...text.title2, fontSize: 22, fontWeight: 800 }}>
            {record ? t('Kaydı düzenle') : t('Yeni kayıt')}
          </Box>
          <GhostIconButton icon="kapat" label={t('Kapat')} onClick={() => requestClose('button')} />
        </Box>

        <Field label={t('Site ya da uygulama adı')} value={values.serviceName} onChange={set('serviceName')} placeholder="GitHub" autoFocus={!record} />
        <Field label={t('Web adresi')} value={values.url} onChange={set('url')} placeholder="github.com" inputProps={{ inputMode: 'url', spellCheck: false }} />
        <Field
          label={t('Kullanıcı adı')}
          value={values.kullaniciAdi}
          onChange={set('kullaniciAdi')}
          placeholder={t('deniz@ornek.com')}
          inputProps={{ autoComplete: 'off', spellCheck: false, autoCapitalize: 'none' }}
        />
        <Field
          label={t('Parola')}
          value={values.parola}
          onChange={set('parola')}
          type={showPassword ? 'text' : 'password'}
          mono
          inputProps={{ autoComplete: 'new-password', spellCheck: false, autoCapitalize: 'none' }}
          trailing={
            <>
              <GhostIconButton
                icon={showPassword ? 'gizle' : 'goster'}
                label={showPassword ? t('Parolayı gizle') : t('Parolayı göster')}
                pressed={showPassword}
                onClick={() => setShowPassword((shown) => !shown)}
                size={48}
                bordered
              />
              <Button
                variant="outlined"
                onClick={() => (record?.parola && values.parola ? setConfirmGenerate(true) : generate())}
                sx={{ px: 2, borderRadius: '12px', color: colors.primaryText, fontSize: 14 }}
              >
                {t('Üret')}
              </Button>
            </>
          }
        />
        {values.parola && <StrengthBars password={values.parola} />}

        <Box component="h3" sx={{ ...text.sectionLabel, mt: 1 }}>
          {t('İki adımlı doğrulama')}
        </Box>
        {values.otp ? (
          <SavedOtp otp={values.otp} onRemove={() => setValues((current) => ({ ...current, otp: '' }))} />
        ) : scanning ? (
          <QrScanBox
            hint={t('Sitenin iki adımlı doğrulama ayarında gösterdiği QR kodunu çerçeveye getir.')}
            onResult={(value) => {
              setScanning(false);
              setOtpInput(value);
            }}
            onCancel={() => setScanning(false)}
          />
        ) : (
          <>
            <Field
              label={t('Kurulum anahtarı ya da otpauth bağlantısı')}
              value={otpInput}
              onChange={(event: React.ChangeEvent<HTMLInputElement>) => setOtpInput(event.target.value)}
              placeholder="JBSW Y3DP EHPK 3PXP"
              mono
              inputProps={{ autoComplete: 'off', spellCheck: false, autoCapitalize: 'characters' }}
            />
            {pendingOtp.error ? (
              <Box component="p" role="alert" sx={{ m: 0, fontSize: 13, color: colors.dangerText }}>
                {pendingOtp.error}
              </Box>
            ) : pendingOtp.uri ? (
              <OtpPreview otp={pendingOtp.uri} />
            ) : (
              <Box component="p" sx={{ m: 0, fontSize: 13, lineHeight: '18px', color: colors.muted }}>
                {canScan !== false
                  ? t('Sitenin iki adımlı doğrulama ayarında gösterdiği QR kodunu tara ya da kurulum anahtarını yapıştır.')
                  : t('Sitenin iki adımlı doğrulama ayarında QR kodunun yerine verdiği kurulum anahtarını yapıştır.')}
              </Box>
            )}
            <ScanButton label={t('QR kodunu tara')} onScan={() => setScanning(true)} />
          </>
        )}

        <Box component="h3" sx={{ ...text.sectionLabel, mt: 1 }}>
          {t('Bağlı uygulamalar')}
        </Box>
        <Field
          label={t('Android paket adları')}
          value={values.android}
          onChange={set('android')}
          placeholder="com.github.android"
          mono
          multiline
          inputProps={{ spellCheck: false, autoCapitalize: 'none', autoCorrect: 'off' }}
        />
        <Box component="p" sx={{ m: 0, mt: -0.5, fontSize: 13, lineHeight: '18px', color: colors.muted }}>
          {t("Android'de hesabı bir uygulamada seçince kendiliğinden eklenir. Her satıra bir paket adı.")}
        </Box>

        <Box sx={{ flex: 1 }} />
        {/*
          Kaydet uzun formda da (doğrulama kodu, uygulamalar) görünür: düğmeler pencerenin altına yapışır, içerik altlarından
          kayar (incelemenin önerisi). Çubuk formun kenar boşluğunu kaplar.
        */}
        <Box
          sx={{
            position: 'sticky',
            bottom: 0,
            zIndex: 1,
            mx: desktop ? -4 : -2.5,
            px: desktop ? 4 : 2.5,
            pt: 1.5,
            pb: desktop ? 3.5 : 'calc(env(safe-area-inset-bottom) + 16px)',
            bgcolor: colors.ground,
            borderTop: `1px solid ${colors.border}`,
            display: 'flex',
            flexDirection: 'column',
            gap: 1,
          }}
        >
          {missing && (
            <Box component="p" id="kayit-formu-eksik" sx={{ m: 0, fontSize: 13, lineHeight: '18px', color: colors.muted }}>
              {missing}
            </Box>
          )}
          <Box sx={{ display: 'flex', flexDirection: 'row-reverse', gap: 1.25 }}>
            <Button
              type="submit"
              variant="contained"
              size="large"
              disabled={!canSave}
              aria-describedby={missing ? 'kayit-formu-eksik' : undefined}
              sx={{ flex: 1 }}
            >
              {t('Kaydet')}
            </Button>
            <Button variant="text" size="large" onClick={() => requestClose('button')}>
              {t('Vazgeç')}
            </Button>
          </Box>
        </Box>
      </Box>
      {/* Düzenlemede kayıtlı parolanın üstüne sorusuz yazılmasın: sitede değiştirilmeden kaydedilirse giriş yapılamaz */}
      <ConfirmDialog
        open={confirmGenerate}
        tone="primary"
        title={t('Parolanın yerine yenisi yazılsın mı?')}
        message={t('Yeni parolayı sitede de değiştirmen gerekir. Kaydetmeden çıkarsan kayıtlı parola değişmez.')}
        confirmLabel={t('Yeni parola üret')}
        onConfirm={() => {
          setConfirmGenerate(false);
          generate();
        }}
        onClose={() => setConfirmGenerate(false)}
      />
      <ConfirmDialog
        open={confirmDiscard}
        title={t('Kaydedilmemiş değişiklikler silinsin mi?')}
        message={t('Girdiklerin kasaya yazılmadı. Ürettiğin parolayı bir sitede kullandıysan önce kaydet.')}
        confirmLabel={t('Değişiklikleri sil')}
        onConfirm={() => {
          setConfirmDiscard(false);
          onClose();
        }}
        onClose={() => setConfirmDiscard(false)}
      />
    </Dialog>
  );
}

/** Kayıtlı doğrulama kodu: o anki kod ve kaldırma. */
function SavedOtp({ otp, onRemove }: { otp: string; onRemove(): void }) {
  const t = useT();
  const live = useTotp(otp);
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, minHeight: 48 }}>
      <Box sx={{ flex: 1 }}>
        {live ? (
          <OtpCode otp={live} />
        ) : (
          <Box component="span" sx={{ color: colors.muted }}>
            {t('Anahtar okunamadı')}
          </Box>
        )}
      </Box>
      <Button variant="outlined" color="error" onClick={onRemove} sx={{ borderRadius: '12px' }}>
        {t('Kaldır')}
      </Button>
    </Box>
  );
}

/** Girilen anahtarın o anki kodu: sitedeki kutuya yazıp anahtarın doğru olduğunu görmek için. */
function OtpPreview({ otp }: { otp: string }) {
  const t = useT();
  const live = useTotp(otp);
  if (!live) return null;
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
      <OtpCode otp={live} />
      <Box component="span" sx={{ fontSize: 13, color: colors.muted }}>
        {t('Site kurulumu bitirmek için bu kodu ister.')}
      </Box>
    </Box>
  );
}
