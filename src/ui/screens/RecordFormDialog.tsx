import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Button, ButtonBase, Dialog, Popover } from '@mui/material';
import { appsSectionShown, codeFirstForm, initialSections, namesFromOtp, urlHintShown } from '../../app/recordForm';
import { hostOf } from '../../app/recordView';
import { normalizeOtpInput, OtpFormatError, OtpOneTimeCodeError } from '../../core';
import type { RecordSummary } from '../../app/recordSummary';
import { generateFromPreferences, GeneratorPreferences } from '../../utils/passwordGenerator';
import { usePlatform, useRun, useVault } from '../AppContext';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Field, GhostIconButton } from '../components/Controls';
import { FormGeneratorOptions, useGeneratorPreferences } from '../components/GeneratorOptions';
import { Icon } from '../components/Icon';
import { OtpCode } from '../components/OtpCode';
import { QrImageButtons, QrScanBox, ScanButton, useQrImageSources, useScanSupported } from '../components/QrScan';
import { readOtpQr } from '../../app/otpImage';
import { StrengthBars } from '../components/StrengthBars';
import { closeAction, CloseReason, formChanged, handoffAction, saveAction } from '../formGuard';
import { editOf, FormValues, valuesOf } from '../recordEdit';
import { formSourceAction, type FormSource } from '../recordFormSource';
import { useDialogPhase } from '../dialogPhase';
import { useIsDesktop, useTotp } from '../hooks';
import { radius, text } from '../theme/styles';
import { belowTopInset } from '../theme/theme';
import { colors } from '../theme/tokens';
import { messageOf } from '../../app/errorMessages';
import { useT } from '../i18n';

/**
 * Yeni kayıt ve düzenleme formu. Mobilde tam ekran, masaüstünde ortada pencere. Pencerenin dışına tıklamak kapatmaz;
 * Escape, kapat ve Vazgeç kaydedilmemiş giriş varsa önce sorar (formGuard.ts). İleri bölümler (iki adımlı doğrulama,
 * bağlı uygulamalar, not) yeni kayıtta kapalı başlar, yerlerinde ekleme düğmesi durur; değeri olan bölüm açık gelir
 * (recordForm.ts, ARAYUZ_KURALLARI.md 5.3).
 */
export function RecordFormDialog({
  open,
  record,
  initialName,
  otpFirst,
  onClose,
  onSaved,
  onAuthenticatorImport,
}: {
  open: boolean;
  record?: RecordSummary;
  /** Yeni kayıtta adın ilk değeri (aramada "Bu adla yeni kayıt"). */
  initialName?: string;
  /** Kodlar ekranından: iki adımlı doğrulama bölümü açık başlar. */
  otpFirst?: boolean;
  onClose(): void;
  onSaved?(id: string): void;
  /**
   * QR görselinden Google Authenticator'ın aktarma kodu okundu: aktarma penceresi açılır (Kodlar ekranı). Kaydedilmemiş
   * giriş varsa önce sorulur (formGuard › handoffAction). fromClipboard: kod panodan okundu (panoyu temizleme notu).
   */
  onAuthenticatorImport?(link: string, fromClipboard: boolean): void;
}) {
  const t = useT();
  const app = useVault();
  const run = useRun();
  const desktop = useIsDesktop();
  const { autofill } = usePlatform();
  const [values, setValues] = useState<FormValues>(() => valuesOf(undefined, initialName));
  // Formun açıldığı andaki değerler (Vazgeç'in sorması için); düzenlemede kayıt çözülene kadar undefined
  const [initial, setInitial] = useState<FormValues | undefined>(() => (record ? undefined : valuesOf(undefined, initialName)));
  const [showPassword, setShowPassword] = useState(false);
  const [otpInput, setOtpInput] = useState('');
  const [scanning, setScanning] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  // Onaylanınca form kapanmak yerine aktarmaya geçer (görselden okunan aktarma kodu)
  const [pendingHandoff, setPendingHandoff] = useState<{ link: string; fromClipboard: boolean }>();
  const [confirmGenerate, setConfirmGenerate] = useState(false);
  // "Üret"in seçenekleri (tür, uzunluk, semboller): cihazın son kullandığı ayar; açıkken taslak
  const [generatorPrefs, saveGeneratorPrefs] = useGeneratorPreferences();
  const [optionsAnchor, setOptionsAnchor] = useState<HTMLElement | null>(null);
  const [draftPrefs, setDraftPrefs] = useState(generatorPrefs);
  const generateWith = useRef<GeneratorPreferences | undefined>(undefined);
  // Açık ileri bölümler; added: kullanıcı ekleme düğmesine bastı (alana odaklanılır)
  const [sections, setSections] = useState(() => ({ ...initialSections(valuesOf(undefined, initialName), { otpFirst }), added: false }));
  const canScan = useScanSupported();
  // Kamerasız cihazda (bilgisayar) QR görselden okunur: dosya ya da pano (DOGRULAMA_KODLARI.md 3.10)
  const imageSources = useQrImageSources();
  const [imageError, setImageError] = useState<string>();

  const recordId = record?.id;
  const codeFirst = codeFirstForm({ editing: Boolean(recordId), otpFirst });
  const recordHlc = record?.hlc;
  // Formun kaynağı (pencerenin evresi, hangi kayıt): değişince ne yapılacağına recordFormSource.ts karar verir. Değerler
  // pencere kaybolunca bırakılır (kapanırken boşalmaz). Çözülen kaydın sonucu yalnız onu isteyen kuruluşa yazılır (pencere
  // bu arada kapandıysa ya da başka kayıt açıldıysa bırakılır)
  const { phase, onExited } = useDialogPhase(open);
  const previousSource = useRef<FormSource | undefined>(undefined);
  const generation = useRef(0);
  const dirtyNow = useRef(false);
  // Bileşen giderken bekleyen sonuç bırakılır; geri gelirse (StrictMode) form baştan kurulur
  useEffect(
    () => () => {
      generation.current++;
      previousSource.current = undefined;
    },
    []
  );
  useEffect(() => {
    const action = formSourceAction(previousSource.current, { phase, recordId, hlc: recordHlc, initialName, otpFirst }, dirtyNow.current);
    previousSource.current = { phase, recordId, hlc: recordHlc, initialName, otpFirst };
    if (action === 'keep') return;
    const current = ++generation.current;
    if (action === 'stop') return;
    if (action !== 'reload') {
      setShowPassword(false);
      setOtpInput('');
      setScanning(false);
      setImageError(undefined);
      setConfirmDiscard(false);
      setConfirmGenerate(false);
      setPendingHandoff(undefined);
      const blank = valuesOf(undefined, initialName);
      setValues(blank);
      setInitial(recordId ? undefined : blank);
      setSections({ ...initialSections(blank, { otpFirst: !recordId && otpFirst }), added: false });
    }
    if (action === 'clear' || !recordId) return;
    // Düzenlemede yalnız bu kayıt çözülür; okunamazsa form kapanır
    void run(() => app.revealRecord(recordId)).then((full) => {
      if (current !== generation.current) return;
      if (!full) return onClose();
      // Eşitlemeyle gelen sürüm okunurken kullanıcı yazmaya başladıysa yazdıkları kalır
      if (action === 'reload' && dirtyNow.current) return;
      const next = valuesOf(full);
      setValues(next);
      setInitial(next);
      const shown = initialSections(next);
      // Yeniden okurken kullanıcının açtığı bölümler kapanmaz
      setSections((now) =>
        action === 'reload' ? { ...now, otp: now.otp || shown.otp, apps: now.apps || shown.apps, not: now.not || shown.not } : { ...shown, added: false }
      );
    });
  }, [phase, recordId, recordHlc, initialName, otpFirst]); // eslint-disable-line react-hooks/exhaustive-deps

  // Aramadan gelen ad değişiklik sayılmaz: kullanıcı bir şey yazmadıysa Vazgeç sormaz
  const dirty = useMemo(() => (initial ? formChanged(initial, values) : false) || otpInput.trim() !== '', [initial, values, otpInput]);
  // Kaynağı izleyen etki (yukarıda) çizimden sonra çalışır: o anki değeri buradan okur
  dirtyNow.current = dirty;
  const requestClose = (reason: CloseReason) => {
    const action = closeAction(reason, dirty);
    if (action === 'close') onClose();
    else if (action === 'confirm') setConfirmDiscard(true);
  };

  const set = (name: keyof FormValues) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setValues((current) => ({ ...current, [name]: event.target.value }));
  // Kod önce gelen formda okutulan bağlantının sitesi ve hesabı boş alanlara girer: QR'dan sonra ad yazmadan kaydedilir.
  // previous: alanın önceki değeri; okutma ve resim bütün bir değer verir (boş). Elle yazarken yalnız bağlantının geçerli
  // olduğu anda doldurur (namesFromOtp).
  const acceptOtp = (input: string, previous = '') => {
    setOtpInput(input);
    if (codeFirst) setValues((current) => ({ ...current, ...namesFromOtp(input, current, previous) }));
  };

  // Yeni girilen anahtar: yalnız anahtar verildiyse site ve hesap adı kayıttan gelir
  // SMS kodu yazılınca ileti nötr renkte: kullanıcı hata yapmadı, alanı yanlış anladı (5.11); kayıt yine kaydedilmez
  const pendingOtp = useMemo((): { uri?: string; error?: string; oneTimeCode?: boolean } => {
    if (!otpInput.trim()) return {};
    try {
      return {
        uri: normalizeOtpInput(otpInput, {
          issuer: values.serviceName.trim() || hostOf(values.url) || undefined,
          account: values.kullaniciAdi.trim() || undefined,
        }),
      };
    } catch (error) {
      return {
        error: error instanceof OtpFormatError ? messageOf(error) : t('Anahtar okunamadı.'),
        oneTimeCode: error instanceof OtpOneTimeCodeError,
      };
    }
  }, [otpInput, values.serviceName, values.url, values.kullaniciAdi, t]);
  const otp = values.otp || pendingOtp.uri;

  // Sadece doğrulama kodu olan kayıt da olur (parolası başka yerde tutulan hesap)
  // Sadece geçiş anahtarı olan kayıt da parolasız kaydedilir
  const named = Boolean(values.serviceName.trim() || values.url.trim());
  const secret = Boolean(values.parola || otp || record?.passkey);
  const canSave = named && secret && !pendingOtp.error && initial !== undefined;
  // "Kaydet" pasifken sebebi (inceleme bulgusu A9); kod anahtarının hatası kutusunun altında yazar
  // Boş formda yazmaz: neyin eksik olduğu belli, satır yalnız yazmaya başlayınca çıkar (ARAYUZ_KURALLARI.md 5.18)
  const missing = initial === undefined || !dirty ? '' : !named
    ? secret
      ? t('Kaydetmek için site adı ya da web adresi gir.')
      : t('Kaydetmek için site adı ya da web adresi ve parola ya da iki adımlı doğrulama anahtarı gir.')
    : !secret
      ? t('Kaydetmek için parola ya da iki adımlı doğrulama anahtarı gir.')
      : '';

  // Adressiz kayıt giriş sayfasında önerilmez: kaydetmeyi engellemeyen not
  const urlHint = urlHintShown(values);
  // Bağlı uygulamalar: onları kullanan platformda ya da kayıtta değer varken (açılıştaki değere göre: alan
  // boşaltılınca kaybolmaz); başka platformda kayıttaki değer gösterilir ve korunur
  const appsShown = appsSectionShown({ appSuggestions: autofill.appSuggestions, android: initial?.android ?? '' });
  const addSection = (name: 'otp' | 'apps' | 'not') => setSections((current) => ({ ...current, [name]: true, added: true }));

  const generate = () => {
    const prefs = generateWith.current ?? generatorPrefs;
    generateWith.current = undefined;
    setValues((current) => ({ ...current, parola: generateFromPreferences(prefs, 'form') }));
    setShowPassword(true);
  };
  // Düzenlemede kayıtlı parolanın üstüne yazmadan önce sorar
  const requestGenerate = (prefs?: GeneratorPreferences) => {
    generateWith.current = prefs;
    if (record?.parola && values.parola) setConfirmGenerate(true);
    else generate();
  };
  const commitPrefs = (next: GeneratorPreferences) => {
    setDraftPrefs(next);
    saveGeneratorPrefs(next);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    // Değişikliksiz düzenleme yazılmaz: yeni sürüm başka cihazdaki eşitlenmemiş düzenlemeyi ezerdi
    if (saveAction({ editing: Boolean(record), dirty }) === 'close') return onClose();
    const id = await run(() => app.saveRecord(editOf(values, otp, record, initial), record?.id));
    if (id) {
      onSaved?.(id);
      onClose();
    }
  };

  // İki adımlı doğrulama bölümü: olağan formda parolanın altında, kod önce gelen formda (Kodlar › Kod ekle) en üstte,
  // QR okutmak birincil (recordForm.ts › codeFirstForm)
  // QR'dan okumak: kamerası olan cihazda tarama düğmesi, kamerasızda görselden (dosya ya da pano)
  const qrActions = (
    <>
      <ScanButton primary={codeFirst} label={t('QR kodunu okut')} onScan={() => setScanning(true)} />
      <QrImageButtons
        menu
        sources={imageSources}
        onValues={(values, source) => {
          const reading = readOtpQr(values);
          if (reading.kind === 'error') {
            setImageError(t(reading.message));
            return false;
          }
          setImageError(undefined);
          if (reading.kind === 'migration' && onAuthenticatorImport) {
            // Yazılanlar sorusuz kaybolmaz: değişiklik varsa kapatma gibi önce sorulur
            const handoff = { link: reading.link, fromClipboard: source === 'clipboard' };
            if (handoffAction(dirty) === 'handoff') onAuthenticatorImport(handoff.link, handoff.fromClipboard);
            else {
              setPendingHandoff(handoff);
              setConfirmDiscard(true);
            }
            return true;
          }
          // Kurulum bağlantısı yapıştırılmış gibi girer: aynı denetim ve önizleme (aktarma kodu, aktarma
          // penceresi yoksa normalizeOtpInput'un iletisini gösterir)
          acceptOtp(reading.link);
          return true;
        }}
        onFailure={setImageError}
      />
    </>
  );
  // İki adımlı doğrulama bölümü: olağan formda parolanın altında, kod önce gelen formda (Kodlar › Kod ekle) en üstte,
  // QR okutmak birincil (recordForm.ts › codeFirstForm)
  const otpSection = sections.otp && (
    <>
      {!codeFirst && (
        <Box component="h3" sx={{ ...text.sectionLabel, mt: 1 }}>
          {t('İki adımlı doğrulama')}
        </Box>
      )}
      {values.otp ? (
        <SavedOtp otp={values.otp} onRemove={() => setValues((current) => ({ ...current, otp: '' }))} />
      ) : scanning ? (
      <QrScanBox
        hint={t('Sitenin iki adımlı doğrulama ayarında gösterdiği QR kodunu çerçeveye getir.')}
        onResult={(value) => {
          setScanning(false);
          acceptOtp(value);
        }}
        onCancel={() => setScanning(false)}
      />
      ) : (
        <>
          {codeFirst && qrActions}
        <Field
          label={t('Kurulum anahtarı')}
          value={otpInput}
          onChange={(event: React.ChangeEvent<HTMLInputElement>) => {
            acceptOtp(event.target.value, otpInput);
            setImageError(undefined);
          }}
          placeholder={t('ör. JBSW Y3DP EHPK 3PXP')}
          mono
          autoFocus={sections.added}
          inputProps={{ autoComplete: 'off', spellCheck: false, autoCapitalize: 'characters' }}
        />
        {imageError && !otpInput.trim() ? (
          <Box component="p" role="status" sx={{ m: 0, fontSize: 13, lineHeight: '18px', color: colors.text }}>
            {imageError}
          </Box>
        ) : pendingOtp.error ? (
          <Box
            component="p"
            role={pendingOtp.oneTimeCode ? 'status' : 'alert'}
            sx={{ m: 0, fontSize: 13, lineHeight: '18px', color: pendingOtp.oneTimeCode ? colors.text : colors.dangerText }}
          >
            {pendingOtp.error}
          </Box>
        ) : pendingOtp.uri ? (
          <OtpPreview otp={pendingOtp.uri} />
        ) : (
          <Box component="p" sx={{ m: 0, fontSize: 13, lineHeight: '18px', color: colors.muted }}>
            {canScan !== false
              ? t('Sitenin iki adımlı doğrulama ayarında gösterdiği QR kodunu okut ya da kurulum anahtarını yapıştır.')
              : imageSources.file
                ? t('Sitenin iki adımlı doğrulama ayarında gösterdiği QR kodunun ekran görüntüsünü seç ya da kurulum anahtarını yapıştır.')
                : t('Sitenin iki adımlı doğrulama ayarında QR kodunun yerine verdiği kurulum anahtarını yapıştır.')}
          </Box>
        )}
          {!codeFirst && qrActions}
        </>
      )}
    </>
  );

  return (
    <Dialog
      open={open}
      onClose={(_event, reason) => requestClose(reason)}
      fullScreen={!desktop}
      fullWidth
      maxWidth="sm"
      aria-labelledby="kayit-formu-basligi"
      slotProps={{ paper: { sx: desktop ? { borderRadius: radius('dialog', 20), border: `1px solid ${colors.border}` } : undefined }, transition: { onExited } }}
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

        {codeFirst && otpSection}
        <Field label={t('Site ya da uygulama adı')} value={values.serviceName} onChange={set('serviceName')} placeholder={t('ör. Trendyol')} autoFocus={!record && !codeFirst} />
        <Field
          label={t('Web adresi')}
          value={values.url}
          onChange={set('url')}
          placeholder={t('ör. trendyol.com')}
          inputProps={{ inputMode: 'url', spellCheck: false, 'aria-describedby': urlHint ? 'kayit-formu-adres-notu' : undefined }}
        />
        {urlHint && (
          <Box component="p" id="kayit-formu-adres-notu" sx={{ m: 0, mt: -1, fontSize: 13, lineHeight: '18px', color: colors.muted }}>
            {t('Web adresini de yazarsan (ör. trendyol.com) giriş sayfasında bu hesap önerilir.')}
          </Box>
        )}
        <Field
          label={t('Kullanıcı adı')}
          value={values.kullaniciAdi}
          onChange={set('kullaniciAdi')}
          placeholder={t('ör. deniz@ornek.com')}
          inputProps={{ autoComplete: 'off', spellCheck: false, autoCapitalize: 'none' }}
        />
        <Field
          label={t('Parola')}
          value={values.parola}
          onChange={set('parola')}
          type={showPassword ? 'text' : 'password'}
          mono
          inputProps={{ autoComplete: 'new-password', spellCheck: false, autoCapitalize: 'none' }}
          // Göster kutunun içinde, Üret ve seçenekleri tek bölünmüş düğme: parola kutusu dar ekranda da geniş kalır (5.18)
          endAdornment={
            <GhostIconButton
              icon={showPassword ? 'gizle' : 'goster'}
              label={showPassword ? t('Parolayı gizle') : t('Parolayı göster')}
              pressed={showPassword}
              onClick={() => setShowPassword((shown) => !shown)}
            />
          }
          trailing={
            <Box sx={{ display: 'flex', flex: 'none', height: 48, borderRadius: radius('control', 12), border: `1px solid ${colors.border}`, bgcolor: colors.surface, overflow: 'hidden' }}>
              <ButtonBase
                onClick={() => requestGenerate()}
                sx={{ px: 2, color: colors.primaryText, fontSize: 14, fontWeight: 700, '&:hover': { bgcolor: colors.elevated }, '&.Mui-focusVisible': { bgcolor: colors.elevated } }}
              >
                {t('Üret')}
              </ButtonBase>
              <ButtonBase
                aria-label={t('Üretme seçenekleri')}
                aria-haspopup="dialog"
                aria-expanded={Boolean(optionsAnchor)}
                onClick={(event) => {
                  setDraftPrefs(generatorPrefs);
                  setOptionsAnchor(event.currentTarget.parentElement);
                }}
                // Dokunma hedefi 44 px (5.5)
                sx={{ width: 44, borderLeft: `1px solid ${colors.border}`, color: colors.muted, '&:hover': { bgcolor: colors.elevated, color: colors.text }, '&.Mui-focusVisible': { bgcolor: colors.elevated } }}
              >
                <Icon name="asagi" size={16} />
              </ButtonBase>
            </Box>
          }
        />
        {values.parola && <StrengthBars password={values.parola} />}
        <Popover
          open={Boolean(optionsAnchor)}
          anchorEl={optionsAnchor}
          onClose={() => setOptionsAnchor(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
          slotProps={{
            paper: {
              'aria-label': t('Üretme seçenekleri'),
              sx: { mt: 1, p: 2, width: 320, maxWidth: 'calc(100vw - 32px)', boxSizing: 'border-box', bgcolor: colors.elevated, backgroundImage: 'none', border: `1px solid ${colors.border}`, borderRadius: radius('dialog', 14) },
            } as object,
          }}
        >
          <FormGeneratorOptions value={draftPrefs} onChange={setDraftPrefs} onCommit={commitPrefs} />
          <Button
            variant="contained"
            fullWidth
            sx={{ mt: 2 }}
            onClick={() => {
              setOptionsAnchor(null);
              requestGenerate(draftPrefs);
            }}
          >
            {t('Üret')}
          </Button>
        </Popover>

        {!codeFirst && otpSection}

        {appsShown && sections.apps && (
          <>
            <Box component="h3" sx={{ ...text.sectionLabel, mt: 1 }}>
              {t('Bağlı uygulamalar')}
            </Box>
            <Field
              label={t('Android paket adları')}
              value={values.android}
              onChange={set('android')}
              placeholder={t('ör. com.github.android')}
              mono
              multiline
              autoFocus={sections.added}
              inputProps={{ spellCheck: false, autoCapitalize: 'none', autoCorrect: 'off' }}
            />
            <Box component="p" sx={{ m: 0, mt: -0.5, fontSize: 13, lineHeight: '18px', color: colors.muted }}>
              {t("Android'de hesabı bir uygulamada seçince kendiliğinden eklenir. Her satıra bir paket adı.")}
            </Box>
          </>
        )}

        {sections.not && (
          <>
            <Field
              label={t('Not')}
              id="kayit-formu-not"
              value={values.not}
              onChange={set('not')}
              multiline
              minRows={3}
              autoFocus={sections.added}
              inputProps={{ autoComplete: 'off', 'aria-describedby': 'kayit-formu-not-ipucu' }}
            />
            <Box component="p" id="kayit-formu-not-ipucu" sx={{ m: 0, mt: -0.5, fontSize: 13, lineHeight: '18px', color: colors.muted }}>
              {t('İki adımlı doğrulamanın kurtarma kodları, güvenlik soruları ya da müşteri numarası gibi. Not da parola gibi şifreli saklanır.')}
            </Box>
          </>
        )}

        {/*
          Kapalı ileri bölümler tek satırda: "Ekle: Doğrulama kodu · Not · Uygulama" (ARAYUZ_KURALLARI.md 5.18). Yeni kayıtta
          form ad, adres, kullanıcı adı ve paroladan ibarettir; her öğe kendi bölümünü açar.
        */}
        {(!sections.otp || (appsShown && !sections.apps) || !sections.not) && (
          <Box role="group" aria-labelledby="kayit-formu-ekle" sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: 0.25, mx: -1 }}>
            <Box component="span" id="kayit-formu-ekle" sx={{ px: 1, fontSize: 14, fontWeight: 600, color: colors.muted }}>
              {t('Ekle:')}
            </Box>
            {[
              !sections.otp && { name: 'otp' as const, label: t('Doğrulama kodu'), aria: t('İki adımlı doğrulama kodu ekle') },
              !sections.not && { name: 'not' as const, label: t('Not'), aria: t('Not ekle') },
              appsShown && !sections.apps && { name: 'apps' as const, label: t('Uygulama'), aria: t('Bağlı uygulama ekle') },
            ]
              .filter((item) => item !== false)
              .map((item, index) => (
                <React.Fragment key={item.name}>
                  {index > 0 && (
                    <Box component="span" aria-hidden="true" sx={{ color: colors.muted }}>
                      ·
                    </Box>
                  )}
                  <Button variant="text" aria-label={item.aria} onClick={() => addSection(item.name)} sx={{ px: 1, minWidth: 44, minHeight: 44, color: colors.primaryText }}>
                    {item.label}
                  </Button>
                </React.Fragment>
              ))}
          </Box>
        )}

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
          setPendingHandoff(undefined);
          if (pendingHandoff && onAuthenticatorImport) onAuthenticatorImport(pendingHandoff.link, pendingHandoff.fromClipboard);
          else onClose();
        }}
        onClose={() => {
          setConfirmDiscard(false);
          setPendingHandoff(undefined);
        }}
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
      <Button variant="outlined" color="error" onClick={onRemove} sx={{ borderRadius: radius('control', 12) }}>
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
