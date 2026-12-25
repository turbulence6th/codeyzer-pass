import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Button, Dialog } from '@mui/material';
import {
  CHROME_FILE_FILTER,
  chromeConflictSections,
  chromeImportEntries,
  chromeImportSummary,
  chromeOtpResult,
  type ChromeCountText,
  type ChromeImportPlan,
} from '../../app/chromeImport';
import { messageOf } from '../../app/errorMessages';
import { usePlatform, useRun, useVault } from '../AppContext';
import { GhostIconButton, Notice, ToggleSwitch } from '../components/Controls';
import { Icon } from '../components/Icon';
import { useIsDesktop } from '../hooks';
import { radius, surface, text } from '../theme/styles';
import { belowTopInset } from '../theme/theme';
import { colors, fonts } from '../theme/tokens';
import useNotifier from '../../hooks/useNotifier';
import { tCount } from '../../i18n/locale';
import { useLocale, useT } from '../i18n';
import { useExtensionClients } from '../extensionClients';
import { extensionStoreUrl } from '../links';
import { DialogSession } from '../dialogSession';
import { resetsContent, useDialogPhase } from '../dialogPhase';

/**
 * Tarayıcıdan parola aktarma (YEDEK_VE_KURTARMA.md 3.19): tarayıcının "Şifreleri dışa aktar" dosyası (CSV) sistemin
 * penceresinde seçilir, bellekte okunur; özet gösterilir (yeni, zaten kasada, farklı parolalı, tekrar eden, parolasız),
 * onaylanınca yalnız yeni kayıtlar eklenir. Kasadaki kayıtlar değişmez. Bitince dosyayı silmesi hatırlatılır: parolalar
 * dosyada şifresizdir. Dosyanın metni ve plan yalnız pencere açıkken bellektedir: yazma yarıda kalırsa plan aynı
 * metinden yeniden çıkar, yazılanlar "zaten kasada" sayılır (ikinci tıklama çift kayıt eklemez).
 */
export function ChromeImportDialog({ open, onClose }: { open: boolean; onClose(): void }) {
  const t = useT();
  const app = useVault();
  const run = useRun();
  const desktop = useIsDesktop();
  const locale = useLocale();
  const { files, device } = usePlatform();
  // Anlatılan yol cihaza göre (servisin arkasında): bilgisayarda kopyalanacak ayar adresi, telefonda menü yolu, Apple'da Safari de
  const guide = useMemo(() => device.browserExportGuide(), [device]);
  // Bağlı tarayıcı yoksa (masaüstü) sonuç ekranı Chrome'da doldurmanın yolunu da söyler (ARAYUZ_KURALLARI.md 5.14)
  const extension = useExtensionClients();
  const [plan, setPlan] = useState<ChromeImportPlan>();
  const [includeConflicts, setIncludeConflicts] = useState(false);
  const [added, setAdded] = useState<number>();
  const [otp, setOtp] = useState<ChromeCountText>();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string>();
  const fileText = useRef<string | undefined>(undefined);
  // Pencere açılınca ve kapanınca yeni oturum: bekleyen dosya seçimi ve planın sonucu kapanan pencereye yazılmaz
  const session = useRef(new DialogSession()).current;

  // Pencere kaybolunca dosyanın içeriği bellekte kalmasın; kapanırken pencere olduğu gibi kalır (boşalarak kaybolmaz),
  // bekleyen sonuç kapanır kapanmaz bırakılır (oturum)
  const { phase, onExited } = useDialogPhase(open);
  useEffect(() => session.restart(), [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!resetsContent(phase)) return;
    fileText.current = undefined;
    setPlan(undefined);
    setOtp(undefined);
    setIncludeConflicts(false);
    setAdded(undefined);
    setError(undefined);
  }, [phase]);

  const choose = async () => {
    setError(undefined);
    const token = session.token();
    const opened = await run(() => files.open(CHROME_FILE_FILTER));
    if (!opened || !session.current(token)) return;
    try {
      const next = await app.chromeImportPlan(opened.text);
      // Plan çıkarken pencere kapandıysa (busy Escape'i ve ✕'i engellemez) dosyanın metni de plan da bırakılır
      if (!session.current(token)) return;
      setPlan(next);
      fileText.current = opened.text;
    } catch (problem) {
      if (session.current(token)) setError(messageOf(problem));
    }
  };

  const entries = plan ? chromeImportEntries(plan, { includeConflicts }) : [];
  const summary = plan ? chromeImportSummary(plan, entries) : [];
  const sections = plan ? chromeConflictSections(plan) : [];

  const finish = async () => {
    setWorking(true);
    const token = session.token();
    try {
      const count = await run(() => app.importChromePasswords(entries));
      if (!session.current(token)) return;
      if (count !== undefined) {
        fileText.current = undefined;
        setPlan(undefined);
        setOtp(chromeOtpResult(entries));
        setAdded(count);
        return;
      }
      // Yarıda kaldı (hatayı run bildirdi): yazılanlar kasada olabilir, plan aynı dosyadan yeniden çıkar; çıkmazsa
      // dosya seçimine dönülür (eski planla ikinci tıklama yazılanları yeniden eklerdi)
      const text = fileText.current;
      if (text === undefined) return;
      const next = await run(() => app.chromeImportPlan(text));
      // Pencere bu arada kapandıysa plan geri gelmez
      if (!session.current(token)) return;
      setPlan(next);
      if (!next) fileText.current = undefined;
    } finally {
      setWorking(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullScreen={!desktop}
      fullWidth
      maxWidth="sm"
      aria-labelledby="chrome-aktarma-basligi"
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
          flexShrink: 0,
          boxSizing: 'border-box',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Box component="h2" id="chrome-aktarma-basligi" sx={{ ...text.title2, fontSize: 22, fontWeight: 800 }}>
            {t("Tarayıcıdan parolaları aktar")}
          </Box>
          <GhostIconButton icon="kapat" label={t('Kapat')} onClick={onClose} />
        </Box>

        {added !== undefined ? (
          <>
            <Box sx={{ ...surface.card, p: 2, display: 'flex', alignItems: 'center', gap: 1.5 }}>
              <Icon name="onay" color={colors.primaryText} strokeWidth={2} />
              <Box sx={{ fontSize: 17, fontWeight: 800 }}>{tCount(added, '{count} kayıt eklendi·tekil', '{count} kayıt eklendi')}</Box>
            </Box>
            {otp && otp.count > 0 && (
              <Notice tone="neutral" icon="kod">
                {tCount(otp.count, otp.one, otp.other)}
              </Notice>
            )}
            <Notice icon="belge">{t("Tarayıcının verdiği dosyada parolalar şifresiz duruyor. Aktarma bitti; dosyayı şimdi sil, çöp kutusunu da boşalt.")}</Notice>
            {extension.missing && (
              <Notice
                tone="neutral"
                icon="ag"
                actions={
                  <Button size="small" variant="outlined" component="a" href={extensionStoreUrl(locale)} target="_blank" rel="noopener noreferrer">
                    {t('Eklentiyi kur')}
                  </Button>
                }
              >
                {t("Chrome'da girişte doldurmak için Codeyzer Pass eklentisini kur.")}
              </Notice>
            )}
            <Box sx={{ flex: 1 }} />
            <Button variant="contained" size="large" onClick={onClose}>
              {t('Tamam')}
            </Button>
          </>
        ) : plan ? (
          <>
            <Box sx={{ ...surface.card, p: 2, display: 'flex', flexDirection: 'column', gap: 0.75 }}>
              <Box sx={{ fontSize: 17, fontWeight: 800 }}>
                {plan.add.length > 0 ? tCount(plan.add.length, '{count} yeni kayıt eklenecek·tekil', '{count} yeni kayıt eklenecek') : t('Eklenecek yeni kayıt yok')}
              </Box>
              {summary.map((line) => (
                <SummaryLine key={line.other}>{tCount(line.count, line.one, line.other)}</SummaryLine>
              ))}
            </Box>

            {sections.length > 0 && (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                {sections.map((section) => (
                  <Box key={section.description} sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                    <Box component="h3" sx={{ ...text.body, fontWeight: 700, m: 0 }}>
                      {tCount(section.heading.count, section.heading.one, section.heading.other)}
                    </Box>
                    <Box component="p" sx={{ ...text.muted, m: 0 }}>
                      {t(section.description)}
                    </Box>
                    <Box
                      component="ul"
                      sx={{ ...surface.card, m: 0, p: 0, listStyle: 'none', maxHeight: 220, overflowY: 'auto', '& > li + li': { borderTop: `1px solid ${colors.border}` } }}
                    >
                      {section.items.map((conflict, index) => (
                        <Box component="li" key={index} sx={{ px: 1.75, py: 1.25, minWidth: 0 }}>
                          <Box sx={{ fontSize: 15, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{conflict.title}</Box>
                          {conflict.username && (
                            <Box sx={{ fontSize: 13, color: colors.muted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{conflict.username}</Box>
                          )}
                        </Box>
                      ))}
                    </Box>
                  </Box>
                ))}
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, py: 0.5 }}>
                  <Box sx={{ flex: 1, fontSize: 15 }}>{t('Bunları da ayrı kayıt olarak ekle')}</Box>
                  <ToggleSwitch checked={includeConflicts} onChange={setIncludeConflicts} label={t('Bunları da ayrı kayıt olarak ekle')} />
                </Box>
              </Box>
            )}

            <Box sx={{ flex: 1 }} />
            <Box sx={{ display: 'flex', flexDirection: desktop ? 'row-reverse' : 'column', gap: 1.25 }}>
              <Button variant="contained" size="large" disabled={entries.length === 0 || working} onClick={() => void finish()} sx={{ flex: desktop ? 1 : undefined }}>
                {entries.length > 0 ? tCount(entries.length, '{count} kaydı ekle·tekil', '{count} kaydı ekle') : t('Eklenecek kayıt yok')}
              </Button>
              <Button
                variant="text"
                size="large"
                onClick={() => {
                  fileText.current = undefined;
                  setPlan(undefined);
                }}
              >
                {t('Geri')}
              </Button>
            </Box>
          </>
        ) : (
          <>
            <Box component="p" sx={{ ...text.body, m: 0 }}>
              {t('Eklenti gerekmez: parolaları tarayıcıdan bir dosya olarak alıp buradan seçersin.')}
            </Box>
            <Box component="ol" sx={{ ...text.muted, m: 0, pl: 2.5, display: 'flex', flexDirection: 'column', gap: 0.75 }}>
              <li>
                {guide.settingsAddress
                  ? t("Chrome ya da Brave'de bu adresi adres çubuğuna yapıştır ve “Şifreleri dışa aktar”la dosyayı indir (Edge'de adres: edge://settings/passwords).")
                  : t("Chrome, Brave ya da Edge'de Şifre Yöneticisi › Ayarlar › Şifreleri dışa aktar'ı seç ve dosyayı kaydet. Telefondaki tarayıcında bu seçenek yoksa bilgisayardakinden al.")}
                {guide.settingsAddress && <SettingsAddress address={guide.settingsAddress} />}
                {guide.safari && (
                  <Box component="span" sx={{ display: 'block', mt: guide.settingsAddress ? 1 : 0 }}>
                    {t('Safari ya da Parolalar uygulamasının dışa aktardığı dosyayı da seçebilirsin.')}
                  </Box>
                )}
              </li>
              <li>{t('İndirdiğin dosyayı aşağıdan seç. Dosya yalnız bu cihazda okunur, hiçbir yere gönderilmez.')}</li>
              <li>{t('Eklenecekleri görüp onaylarsın; notlar da yeni kayıtlara aktarılır, kasadaki kayıtlar değişmez.')}</li>
            </Box>
            {error && (
              <Box component="p" role="alert" sx={{ m: 0, fontSize: 14, color: colors.dangerText }}>
                {error}
              </Box>
            )}
            <Box sx={{ flex: 1 }} />
            <Button variant="contained" size="large" onClick={() => void choose()}>
              <Icon name="yukle" />
              {t('Dosyayı seç')}
            </Button>
          </>
        )}
      </Box>
    </Dialog>
  );
}

/**
 * Bilgisayarda tarayıcının parola ayarlarının adresi: sayfa bağlantıyla açılamaz (tarayıcı chrome:// adresini sayfadan açmaz),
 * kopyalanıp adres çubuğuna yapıştırılır. Gizli değil: kullanıcı adı gibi kopyalanır.
 */
function SettingsAddress({ address }: { address: string }) {
  const t = useT();
  const app = useVault();
  const run = useRun();
  const { notifySuccess } = useNotifier();
  const copy = () =>
    void run(async () => {
      await app.copy(address, 'username');
      notifySuccess(t('Bağlantı kopyalandı'));
    });
  return (
    <Box
      sx={{ mt: 1, display: 'flex', alignItems: 'center', gap: 1, bgcolor: colors.surface, border: `1px solid ${colors.border}`, borderRadius: radius('control', 12), pl: 1.5, pr: 0.5, py: 0.5 }}
    >
      <Box component="span" sx={{ flex: 1, minWidth: 0, fontFamily: fonts.mono, fontSize: 13, color: colors.text, overflowWrap: 'anywhere', userSelect: 'all' }}>
        {address}
      </Box>
      <GhostIconButton icon="kopyala" label={t('Bağlantıyı kopyala')} onClick={copy} size={40} />
    </Box>
  );
}

function SummaryLine({ children }: { children: React.ReactNode }) {
  return (
    <Box component="p" sx={{ m: 0, fontSize: 14, lineHeight: '20px', color: colors.muted }}>
      {children}
    </Box>
  );
}
