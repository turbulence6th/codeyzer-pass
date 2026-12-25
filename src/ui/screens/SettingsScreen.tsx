import React, { useEffect, useId, useState } from 'react';
import { Box, Button, ButtonBase, Menu, MenuItem } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import type { PermissionId, PermissionItem, PermissionItemStatus } from '../../app/permissions';
import { backgroundNotice } from '../backgroundNotice';
import { AUTO_LOCK_CHOICES, autoLockChoice, autoLockUpdate, CLIPBOARD_CLEAR_OPTIONS } from '../../app/settings';
import type { ExtensionConnection } from '../../services/extensionLink/ExtensionLinkService';
import type { LoginItemStatus } from '../../services/loginItem/LoginItemService';
import type { UiPlatform } from '../../services/uiPlatform';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';
import { manualCheckNotice } from '../../app/updates';
import type { UpdateStatus } from '../../services/update/UpdateService';
import type { RuntimeUpdate } from '../../services/deviceInfo/DeviceInfoService';
import { useAppState, usePermissionMonitor, usePermissions, usePlatform, useRun, useUpdateMonitor, useUpdates, useVault } from '../AppContext';
import useNotifier from '../../hooks/useNotifier';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { BackLink, ToggleSwitch } from '../components/Controls';
import { Icon, IconName } from '../components/Icon';
import { Screen } from '../components/Screen';
import { UpdateNotice } from '../components/UpdateNotice';
import { useIsDesktop } from '../hooks';
import { lastBackupLabel, minutesLabel, momentLabel, percentLabel, platformLabel, secondsLabel, unlockIcon, unlockLabel } from '../format';
import { quantumNotice } from '../quantumNotice';
import { resetNotice } from '../resetNotice';
import { radius, text } from '../theme/styles';
import { colors } from '../theme/tokens';
import { extensionStoreUrl, privacyPolicyUrl, supportPageUrl } from '../links';
import { browserConnectionRows } from '../../app/browserConnections';
import { useExtensionClients } from '../extensionClients';
import { SUPPORT_EMAIL, SupportMailContext, supportMailUrl } from '../../app/supportMail';
import type { FeedbackService } from '../../services/feedback/FeedbackService';
import { AuthenticatorImportDialog } from './AuthenticatorImportDialog';
import { BackupDialog, useSaveBackupOpener } from './BackupDialog';
import { ChromeImportDialog } from './ChromeImportDialog';
import { FeedbackDialog } from './FeedbackDialog';
import { backupRows } from '../backupOpenerNotice';
import { RestoreDialog } from './RestoreBackup';
import { LanguageMode, LANGUAGE_NAMES, LOCALES, MsgId } from '../../i18n';
import { t, tCount } from '../../i18n/locale';
import { useLocale, useT } from '../i18n';

/**
 * Ayarlar (ARAYUZ_KURALLARI.md 5.18): üst düzeyde sık değişen ayarlar ve sorun gösteren izinler; yedekleme, aktarma ve son
 * silinenler "Yedekleme" sayfasında, sürüm, destek ve yasal bağlantılar "Hakkında" sayfasında. Hiçbir ayar iki dokunuştan
 * uzak değil.
 */
export function SettingsScreen() {
  const t = useT();
  const app = useVault();
  const state = useAppState();
  const { ui, cloudPost, files, screenCapture } = usePlatform();
  const run = useRun();
  const desktop = useIsDesktop();
  const updates = useUpdates();
  const [confirmReset, setConfirmReset] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const { settings } = state;
  const method = unlockLabel(state.unlockMethod, ui);
  const reset = resetNotice(state.devices, files.isSupported(), state.selfRemoved);

  return (
    <Screen gap={2}>
      <Box component="h1" sx={text.title1}>
        {t('Ayarlar')}
      </Box>
      {/* Dar düzende yeni sürüm şeridi burada (geniş düzende en üstteki şeritte, DesktopShell) */}
      {!desktop && updates.supported && <UpdateNotice />}

      <Group title={t('Güvenlik')}>
        <ValueRow
          icon={unlockIcon(state.unlockMethod)}
          title={t('Kilit açma')}
          value={method || (state.unlockMethod === 'none' ? t('Doğrulama yok') : t('Cihazın kilidi'))}
        />
        <ChoiceRow
          icon="saat"
          title={t('Otomatik kilit')}
          value={autoLockChoice(settings)}
          options={AUTO_LOCK_CHOICES}
          format={(choice) => (choice === 'leave' ? t('Uygulamadan çıkınca') : minutesLabel(choice))}
          onChange={(choice) => void run(() => app.updateSettings(autoLockUpdate(choice)))}
        />
        <ChoiceRow
          icon="kopyala"
          title={t('Panoyu temizle')}
          value={settings.clipboardClearSeconds}
          options={CLIPBOARD_CLEAR_OPTIONS}
          format={secondsLabel}
          onChange={(clipboardClearSeconds) => void run(() => app.updateSettings({ clipboardClearSeconds }))}
        />
        {/* Android: uygulama ekran görüntüsüne ve kaydına kapalı açılır (inceleme bulgusu H21); satır yalnız orada */}
        {screenCapture.isSupported() && (
          <SwitchRow
            icon="goster"
            title={t('Ekran görüntüsüne izin ver')}
            hint={t(
              "Kapalıyken Codeyzer Pass'in ekranı ekran görüntüsünde, ekran kaydında ve ekran paylaşımında boş görünür. Açarsan ekrandaki parolalar ve kodlar görüntüye ve kayda girebilir."
            )}
            checked={settings.allowScreenCapture}
            onChange={(allowScreenCapture) => void run(() => app.updateSettings({ allowScreenCapture }))}
          />
        )}
      </Group>

      <Group title={t('Eşitleme')}>
        <ToggleRow
          icon="wifi"
          title={t('Aynı ağda otomatik eşitle')}
          checked={settings.autoSync}
          onChange={(autoSync) => void run(() => app.updateSettings({ autoSync }))}
        />
        {cloudPost.isSupported() && (
          <ToggleRow
            icon="bulut"
            title={t('iCloud ile her yerden eşitle')}
            checked={settings.icloudSync}
            onChange={(icloudSync) => void run(() => app.updateSettings({ icloudSync }))}
          />
        )}
        {state.driveSupported && <DriveRow />}
        <QuantumRow />
      </Group>

      <PermissionsGroup />

      <Group title={t('Veriler')}>
        {/* Tek satır: son yedeğin yaşı ikinci satırda; yedek, geri yükleme, aktarma ve son silinenler içeride (5.18) */}
        <PageRow
          icon="indir"
          title={t('Yedekleme ve aktarma')}
          hint={files.isSupported() ? lastBackupLabel(settings.lastBackupAt) : undefined}
          to="/ayarlar/yedekleme"
        />
      </Group>

      <Group title={t('Genel')}>
        <ChoiceRow
          icon="ag"
          title={t('Dil')}
          value={settings.language}
          options={LANGUAGE_OPTIONS}
          format={(mode) => (mode === 'system' ? t('Sistem dili') : LANGUAGE_NAMES[mode])}
          onChange={(language) => void run(() => app.updateSettings({ language }))}
        />
        {/* Simgeler sitelerin kendisinden alınır (SITE_SIMGELERI.md 3.11); kapalıyken siteye istek gitmez, önbellek silinir */}
        <SwitchRow
          icon="resim"
          title={t('Site simgelerini göster')}
          hint={t('Simgeler her sitenin kendisinden alınır; simgeyi alırken site internet adresini (IP) görür. Kapalıyken hiçbir siteye bağlanılmaz.')}
          checked={settings.siteIcons}
          onChange={(siteIcons) => void run(() => app.updateSettings({ siteIcons }))}
        />
        {getPlatformType() === PlatformType.DESKTOP && <LoginItemRow />}
      </Group>

      {getPlatformType() === PlatformType.DESKTOP && <BrowserConnectionsGroup />}

      <Group title={t('Bu cihaz')}>
        <ValueRow icon="cihazlar" title={state.self?.name ?? t('Bu cihaz')} value={state.self ? platformLabel(state.self.platform) : ''} />
        <Box component="li">
          <ButtonBase
            onClick={() => setConfirmReset(true)}
            sx={{ width: '100%', minHeight: 48, py: 0.75, justifyContent: 'flex-start', gap: 1.5, px: '14px', color: colors.danger, fontSize: 15, fontWeight: 600 }}
          >
            <Icon name="sil" />
            {t('Bu cihazdaki kasayı sil')}
          </ButtonBase>
        </Box>
      </Group>

      <Group title={t('Hakkında')}>
        {/* Sürüm, güncellemeler, destek, gizlilik politikası ve lisanslar (AppGallery kural 7.5: politika uygulamanın içinde) */}
        <PageRow
          icon="bilgi"
          title={t('Hakkında ve destek')}
          value={updates.supported ? updates.currentVersion : undefined}
          to="/ayarlar/hakkinda"
        />
      </Group>

      <ConfirmDialog
        open={confirmReset}
        title={t('Bu cihazdaki kasa silinsin mi?')}
        message={reset.message}
        confirmLabel={t('Kasayı sil')}
        onConfirm={() => {
          setConfirmReset(false);
          void run(() => app.resetDevice());
        }}
        onClose={() => setConfirmReset(false)}
        extra={
          reset.offerBackup
            ? {
                label: t('Önce şifreli yedek al'),
                onClick: () => {
                  setConfirmReset(false);
                  setBackingUp(true);
                },
              }
            : undefined
        }
      />
      <BackupDialog open={backingUp} onClose={() => setBackingUp(false)} />
    </Screen>
  );
}

/**
 * Ayarlar › Yedekleme ve aktarma (ARAYUZ_KURALLARI.md 5.18): şifreli yedek (son yedeğin yaşıyla), geri yükleme ve yedek
 * açıcı; Google Authenticator ve tarayıcıdan aktarma; son silinenler (5.17). Dosya seçilemeyen yerde (eklenti) yalnız
 * Google Authenticator ve son silinenler.
 */
export function BackupSettingsScreen() {
  const t = useT();
  const state = useAppState();
  const { files } = usePlatform();
  const [importingCodes, setImportingCodes] = useState(false);
  const [importingChrome, setImportingChrome] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const saveOpener = useSaveBackupOpener();
  const rows = backupRows(files.isSupported());
  // Sık olandan seyreğe: yedek al, geri yükle, yedek açıcı
  const backup = (['backup', 'restore', 'opener'] as const).filter((row) => rows.includes(row));
  const imports = (['authenticator', 'chrome'] as const).filter((row) => rows.includes(row));

  const rowOf = (row: (typeof rows)[number]) => {
    switch (row) {
      case 'authenticator':
        return <ActionRow key={row} icon="kod" title={t("Google Authenticator'dan aktar")} onClick={() => setImportingCodes(true)} />;
      case 'chrome':
        // Chrome'un parola dosyası (YEDEK_VE_KURTARMA.md 3.19); dosya seçilemeyen yerde (eklenti) satır yok
        return <ActionRow key={row} icon="anahtar" title={t('Tarayıcıdan parolaları aktar')} onClick={() => setImportingChrome(true)} />;
      case 'backup':
        // Son yedeğin yaşı bu cihazda tutulur (AppSettings.lastBackupAt)
        return <ActionRow key={row} icon="indir" title={t('Şifreli yedek oluştur')} hint={lastBackupLabel(state.settings.lastBackupAt)} onClick={() => setBackingUp(true)} />;
      case 'opener':
        // Yedeği uygulamasız açan dosya istendiği an da kaydedilir (YEDEK_VE_KURTARMA.md 3.13); kimlik sormaz
        return (
          <ActionRow
            key={row}
            icon="belge"
            title={t('Yedek açıcıyı kaydet')}
            hint={t('Şifreli yedeği Codeyzer Pass olmadan, tarayıcıda açan tek dosya. Yedeğinin yanına kaydet.')}
            onClick={() => void saveOpener()}
          />
        );
      case 'restore':
        return <ActionRow key={row} icon="yukle" title={t('Yedekten geri yükle')} onClick={() => setRestoring(true)} />;
    }
  };

  return (
    <Screen gap={2}>
      <BackLink to="/ayarlar" label={t('Ayarlar')} />
      <Box component="h1" sx={text.title1}>
        {t('Yedekleme ve aktarma')}
      </Box>
      {backup.length > 0 && <Group title={t('Yedek')}>{backup.map(rowOf)}</Group>}
      <Group title={t('Aktar')}>{imports.map(rowOf)}</Group>
      <Group title={t('Silinenler')}>
        {/* Silinen kayıtlar bu cihazda 30 gün (KASA_VE_ANAHTARLAR.md 3.6 › Son silinenler, ARAYUZ_KURALLARI.md 5.17) */}
        <PageRow icon="sil" title={t('Son silinenler')} value={String(state.deleted.length)} to="/ayarlar/silinenler" />
      </Group>
      <AuthenticatorImportDialog open={importingCodes} onClose={() => setImportingCodes(false)} />
      <ChromeImportDialog open={importingChrome} onClose={() => setImportingChrome(false)} />
      <BackupDialog open={backingUp} onClose={() => setBackingUp(false)} />
      <RestoreDialog open={restoring} onClose={() => setRestoring(false)} />
    </Screen>
  );
}

/** Ayarlar › Hakkında ve destek (ARAYUZ_KURALLARI.md 5.18): sürüm ve güncellemeler, destek, gizlilik politikası, lisanslar. */
export function AboutSettingsScreen() {
  const t = useT();
  const locale = useLocale();
  return (
    <Screen gap={2}>
      <BackLink to="/ayarlar" label={t('Ayarlar')} />
      <Box component="h1" sx={text.title1}>
        {t('Hakkında ve destek')}
      </Box>
      <AboutGroup />
      <SupportGroup />
      <Group title={t('Yasal')}>
        {/* Uygulamanın içinde kalıcı bağlantı (AppGallery kural 7.5) */}
        <LinkRow icon="kalkan" title={t('Gizlilik politikası')} href={privacyPolicyUrl(locale)} />
        {/* Kullanılan kütüphanelerin ve yazı tiplerinin lisans bildirimi (ARAYUZ_KURALLARI.md 5.10) */}
        <PageRow icon="belge" title={t('Üçüncü taraf lisansları')} to="/ayarlar/lisanslar" />
      </Group>
    </Screen>
  );
}

/**
 * Destek (MASAUSTU_UYGULAMASI.md 7.12) ve sitenin destek sayfası. Masaüstünde geri bildirim penceresi: uygulama geri bildirim
 * sunucusuna yalnız kullanıcı pencerede Gönder'e basınca bağlanır. Telefonlarda e-posta: satır e-posta uygulamasını açar,
 * postayı kullanıcı gönderir, uygulama bir şey göndermez. E-posta uygulaması olmayan telefonda (Google hizmetsiz bir Huawei'de
 * görüldü, 9 Aralık 2026) dokunuş sessizce boşa düşer: Capacitor hatayı yutar; adres bu yüzden açıklamada yazılı. Eklentide ve
 * tarayıcıda bölüm görünmez.
 */
function SupportGroup() {
  const t = useT();
  const locale = useLocale();
  const { feedback } = usePlatform();
  const [writing, setWriting] = useState(false);
  const mailUrl = useSupportMailUrl(feedback);
  if (feedback.isSupported()) {
    return (
      <>
        <Group title={t('Destek')}>
          <ActionRow icon="mesaj" title={t('Geri bildirim gönder')} hint={t('Bir sorunu ya da önerini yaz; istersen ekran görüntüsü ekle.')} onClick={() => setWriting(true)} />
          <LinkRow icon="bilgi" title={t('Destek sayfası')} href={supportPageUrl(locale)} />
        </Group>
        <FeedbackDialog open={writing} onClose={() => setWriting(false)} />
      </>
    );
  }
  if (!feedback.supportsMail()) return null;
  return (
    <Group title={t('Destek')}>
      <LinkRow icon="mesaj" title={t('Bize e-posta yaz')} hint={t('E-posta uygulaman açılır ({address}); istersen ekran görüntüsü ekleyebilirsin.', { address: SUPPORT_EMAIL })} href={mailUrl} />
      <LinkRow icon="bilgi" title={t('Destek sayfası')} href={supportPageUrl(locale)} />
    </Group>
  );
}

/** Telefonun destek e-postasının bağlantısı: sürüm gelene kadar sürümsüz (dokunuş beklemez); konu o anki dilde. */
function useSupportMailUrl(feedback: FeedbackService): string {
  const [context, setContext] = useState<SupportMailContext>({ version: '', system: '' });
  useEffect(() => {
    if (!feedback.supportsMail()) return;
    let live = true;
    feedback.mailContext().then(
      (value) => {
        if (live) setContext(value);
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [feedback]);
  return supportMailUrl(context);
}

/**
 * Hakkında (yalnız kendini güncelleyebilen platformda, masaüstü; MASAUSTU_UYGULAMASI.md 7.11): kurulu sürüm, elle denetim
 * ve kendiliğinden denetim anahtarı. Anahtar kapalıyken uygulama GitHub'a kendiliğinden bağlanmaz, elle denetim yine çalışır.
 * Elle denetimin sonucu: yeni sürüm şeritte (grubun üstünde), güncel ya da denetlenemedi bildirimle.
 */
function AboutGroup() {
  const t = useT();
  const app = useVault();
  const run = useRun();
  const monitor = useUpdateMonitor();
  const { supported, currentVersion, status, store } = useUpdates();
  const { settings } = useAppState();
  const { notifySuccess, notifyError } = useNotifier();
  const [checking, setChecking] = useState(false);
  if (!supported) return null;

  const check = async () => {
    if (checking) return;
    setChecking(true);
    try {
      const notice = manualCheckNotice(await monitor.check());
      if (notice === 'upToDate') notifySuccess(t('Codeyzer Pass güncel.'));
      if (notice === 'failed') notifyError(t('Güncellemeler kontrol edilemedi. İnternet bağlantını kontrol edip yeniden dene.'));
    } catch {
      notifyError(t('Güncellemeler kontrol edilemedi. İnternet bağlantını kontrol edip yeniden dene.'));
    } finally {
      setChecking(false);
    }
  };

  return (
    <>
      <Group title={t('Sürüm')}>
        <ValueRow icon="bilgi" title={t('Sürüm')} value={currentVersion} />
        <ActionRow icon="yenile" title={t('Güncellemeleri kontrol et')} value={checking ? t('Kontrol ediliyor…') : updateRowValue(status)} onClick={() => void check()} />
        <SwitchRow
          icon="saat"
          title={t('Güncellemeleri kendiliğinden kontrol et')}
          hint={
            store
              ? t(
                  "Açılışta ve uygulamaya döndüğünde, en çok 12 saatte bir GitHub'daki sürüm dosyasına bakıp mağazada yeni sürüm var mı diye kontrol eder; yalnız sürüm bilgisi alınır, kasandan hiçbir şey gönderilmez. Kapalıyken yalnız sen kontrol edince bakar."
                )
              : t(
                  "Açılışta ve 6 saatte bir GitHub'a bağlanıp yeni sürüm var mı diye bakar; yalnız sürüm bilgisi alınır, kasandan hiçbir şey gönderilmez. Kapalıyken yalnız sen kontrol edince bağlanır."
                )
          }
          checked={settings.autoUpdateCheck}
          onChange={(autoUpdateCheck) => void run(() => app.updateSettings({ autoUpdateCheck }))}
        />
      </Group>
    </>
  );
}

/** 'Güncellemeleri kontrol et' satırının değeri: son denetimin sonucu. */
function updateRowValue(status: UpdateStatus | null): string | undefined {
  switch (status?.status) {
    case 'checking':
      return t('Kontrol ediliyor…');
    case 'none':
      return t('Güncel');
    case 'available':
      return t('Yeni sürüm var');
    case 'downloading':
      return status.percent === undefined ? t('İndiriliyor…') : percentLabel(status.percent);
    case 'ready':
      return t('Kurulmaya hazır');
    case 'error':
      return status.during === 'check' ? t('Kontrol edilemedi') : t('Tamamlanamadı');
    default:
      return undefined;
  }
}

/** Ayarlar › Dil: sistemin dili ya da arayüzün dillerinden biri (AGENTS.md 16.3). */
const LANGUAGE_OPTIONS: readonly LanguageMode[] = ['system', ...LOCALES];

/** Masaüstü: girişte başlatma (menü çubuğunda arka planda çalışma); geliştirme sürümünde anahtar yok. */
function LoginItemRow() {
  const t = useT();
  const { loginItem } = usePlatform();
  const run = useRun();
  const [login, setLogin] = useState<LoginItemStatus>();
  const toggleId = useId();

  useEffect(() => {
    void loginItem.status().then(setLogin, () => undefined);
  }, [loginItem]);

  return (
    <Row icon="dizustu" title={t('Girişte başlat')} toggleId={login?.supported ? toggleId : undefined}>
      {login?.supported ? (
        <ToggleSwitch
          id={toggleId}
          checked={login.enabled}
          label={t('Girişte başlat')}
          onChange={(enabled) =>
            void run(async () => {
              await loginItem.setEnabled(enabled);
              setLogin(await loginItem.status());
            })
          }
        />
      ) : (
        <Box component="span" sx={{ fontSize: 14, fontWeight: 600, color: colors.muted, whiteSpace: 'nowrap' }}>
          {t('Paketlenmiş sürümde')}
        </Box>
      )}
    </Row>
  );
}

/**
 * Masaüstü: tarayıcı eklentisi bağlantıları. Bağlı tarayıcılar tek tek görünür ve tek tek kaldırılır (CHROME_EKLENTISI.md
 * 6.6): toplu sıfırlama, kullanılan tarayıcıyı da gereksiz yere yeniden eşleştirirdi. Bağlı tarayıcı yokken satır eklentinin
 * Web Store sayfasını açar (ARAYUZ_KURALLARI.md 5.14).
 */
function BrowserConnectionsGroup() {
  const t = useT();
  const locale = useLocale();
  const { extensionLink } = usePlatform();
  const run = useRun();
  const { clients, refresh: refreshClients } = useExtensionClients();
  const rows = browserConnectionRows(clients);
  /** Bağlantısı kaldırılacak tarayıcı (onay penceresi açık). */
  const [removing, setRemoving] = useState<ExtensionConnection>();

  return (
    <Group title={t('Tarayıcı bağlantıları')}>
        {rows.kind === 'loading' ? (
          <Box component="li" aria-busy="true" sx={{ minHeight: 48 }} />
        ) : rows.kind === 'install' ? (
          <LinkRow
            icon="ag"
            title={t('Eklentiyi kur')}
            hint={t("Chrome, Edge, Brave ve Opera'da giriş sayfalarında parolanı doldurur.")}
            href={extensionStoreUrl(locale)}
          />
        ) : (
          rows.clients.map((client) => (
            <ActionRow
              key={client.id}
              icon="ag"
              title={client.name}
              hint={t('{when} bağlandı', { when: momentLabel(client.approvedAt) })}
              value={t('Kaldır')}
              onClick={() => setRemoving(client)}
            />
          ))
        )}
        <ConfirmDialog
          open={removing !== undefined}
          title={t('{browser} bağlantısı kaldırılsın mı?', { browser: removing?.name ?? '' })}
          message={t('Bu tarayıcıdaki eklenti kasaya erişemez; yeniden bağlanmak için bu bilgisayarda tekrar onay ister. Diğer tarayıcılar etkilenmez.')}
          confirmLabel={t('Bağlantıyı kaldır')}
          onConfirm={() => {
            const client = removing;
            setRemoving(undefined);
            if (client)
              void run(async () => {
                await extensionLink.removeClient(client.id);
                await refreshClients();
              });
          }}
          onClose={() => setRemoving(undefined)}
        />
    </Group>
  );
}

/** Ayar grubu: küçük başlık ve kart içinde satırlar (lisanslar ekranı da kullanır). */
export function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Box component="section" sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
      <Box component="h2" sx={text.sectionLabel}>
        {title}
      </Box>
      <Box
        component="ul"
        sx={{
          m: 0,
          p: '4px 0',
          listStyle: 'none',
          borderRadius: radius('card', 16),
          bgcolor: colors.surface,
          border: `1px solid ${colors.border}`,
          '& > li + li': { borderTop: `1px solid ${colors.border}` },
        }}
      >
        {children}
      </Box>
    </Box>
  );
}

/**
 * Google Drive ile her yerden eşitle (isteğe bağlı, varsayılan kapalı): açarken önce ne olacağı anlatılır, sonra
 * Google'ın hesap ve izin ekranı açılır. Bağlıyken hesabın e-postası görünür: bütün cihazlar aynı hesapla bağlanmalı.
 */
function DriveRow() {
  const t = useT();
  const app = useVault();
  const run = useRun();
  const { settings, driveAccount } = useAppState();
  const { notifySuccess } = useNotifier();
  const [dialog, setDialog] = useState<'connect' | 'disconnect'>();
  const toggleId = useId();

  const connect = async () => {
    setDialog(undefined);
    const connected = await run(async () => {
      await app.connectDrive();
      return true;
    });
    if (connected) notifySuccess(t('Google Drive bağlandı'));
  };

  const disconnect = async () => {
    setDialog(undefined);
    await run(() => app.disconnectDrive());
  };

  return (
    <>
      <RowFrame toggleId={toggleId} sx={{ minHeight: 48, boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 1.5, py: 1, pl: '14px', pr: '12px' }}>
        <Icon name="bulut" color={colors.muted} />
        <Box component="span" sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
          <Box component="span" sx={{ fontSize: 15, fontWeight: 600 }}>
            {t('Google Drive ile her yerden eşitle')}
          </Box>
          {settings.driveSync && driveAccount && (
            <Box component="span" sx={{ fontSize: 13, color: colors.muted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {driveAccount}
            </Box>
          )}
        </Box>
        <ToggleSwitch
          id={toggleId}
          checked={settings.driveSync}
          onChange={(on) => setDialog(on ? 'connect' : 'disconnect')}
          label={t('Google Drive ile her yerden eşitle')}
        />
      </RowFrame>
      <ConfirmDialog
        open={dialog === 'connect'}
        tone="primary"
        title={t('Google Drive ile eşitlensin mi?')}
        message={t(
          "Evden uzaktayken değişiklikler Google Drive'ındaki gizli bir uygulama klasöründen geçer. Buluta gitmeden cihazında şifrelenirler; Google da biz de okuyamayız. Codeyzer Pass Drive'daki dosyalarını göremez, yalnızca kendi klasörünü kullanır. Diğer cihazlarında da aynı Google hesabıyla aç."
        )}
        confirmLabel={t("Google'a bağlan")}
        onConfirm={() => void connect()}
        onClose={() => setDialog(undefined)}
      />
      <ConfirmDialog
        open={dialog === 'disconnect'}
        title={t('Google Drive bağlantısı kesilsin mi?')}
        message={t('Bu cihaz evden uzaktayken eşitlenmez; aynı ağda eşitleme sürer. İzin Google hesabından da kaldırılır.')}
        confirmLabel={t('Bağlantıyı kes')}
        onConfirm={() => void disconnect()}
        onClose={() => setDialog(undefined)}
      />
    </>
  );
}

/**
 * Açıklamalı anahtar satırı: ne yaptığı başlığın altında yazar (ekran görüntüsü izni gibi bir güvenlik ödünü). `warning`:
 * açıklamanın yerine uyarı rengiyle (ör. bildirim izni kapalı), `extra`: altında düğme. Anahtar yoksa (`checked` verilmez)
 * satır yalnız bilgi verir.
 */
function SwitchRow({
  icon,
  title,
  hint,
  checked,
  onChange,
  warning,
  extra,
}: {
  icon: IconName;
  title: string;
  hint: string;
  checked?: boolean;
  onChange?(checked: boolean): void;
  warning?: boolean;
  extra?: React.ReactNode;
}) {
  const id = useId();
  const toggle = checked !== undefined && onChange !== undefined;
  return (
    <RowFrame
      toggleId={toggle ? id : undefined}
      sx={{ minHeight: 48, boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 1.5, py: 1.25, pl: '14px', pr: '12px' }}
    >
      <Icon name={icon} color={colors.muted} />
      <Box component="span" sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
        <Box component="span" sx={{ fontSize: 15, fontWeight: 600 }}>
          {title}
        </Box>
        <Box component="span" sx={{ fontSize: 13, lineHeight: 1.35, color: warning ? colors.warning : colors.muted }}>
          {hint}
        </Box>
        {extra}
      </Box>
      {toggle && <ToggleSwitch id={id} checked={checked} onChange={onChange} label={title} />}
    </RowFrame>
  );
}

/**
 * Bu cihaz kuantuma dayanıklı eşitlemeyi desteklemiyorsa (çalışma ortamından) ya da uygulaması eşlerinden eskiyse (eşi bu
 * sürümün bilmediği bir algoritmayı duyurdu; KARMA_MUHUR.md 3.14 › gösterge): ne olduğu ve ne yapılacağı, sade dille. Destekliyorsa satır yok (korumalar normal kullanımda görünmez, ARAYUZ_KURALLARI.md 5.11).
 */
function QuantumRow() {
  useT();
  const self = useAppState().devices.find((device) => device.isSelf);
  const runtime = useRuntimeUpdate(self !== undefined && self.quantum !== 'ready');
  const notice = self ? quantumNotice(self.quantum, self.info.platform, runtime) : undefined;
  if (!notice) return null;
  return (
    <Box component="li" sx={{ minHeight: 48, boxSizing: 'border-box', display: 'flex', alignItems: 'flex-start', gap: 1.5, py: 1.25, pl: '14px', pr: '12px' }}>
      <Icon name="kalkan" color={colors.muted} style={{ marginTop: 1 }} />
      <Box component="span" sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
        <Box component="span" sx={{ fontSize: 15, fontWeight: 600 }}>
          {notice.title}
        </Box>
        <Box component="span" sx={{ fontSize: 13, lineHeight: 1.35, color: colors.muted }}>
          {notice.detail} {notice.fix}
        </Box>
      </Box>
    </Box>
  );
}

/** Web görünümünün güncellenme yolu (Android; quantumNotice): yalnız not gösterilecekse bir kez sorulur. */
function useRuntimeUpdate(needed: boolean): RuntimeUpdate | undefined {
  const { device } = usePlatform();
  const [runtime, setRuntime] = useState<RuntimeUpdate>();
  useEffect(() => {
    if (!needed || !device.runtimeUpdate) return;
    let live = true;
    void device.runtimeUpdate().then((value) => live && setRuntime(value));
    return () => {
      live = false;
    };
  }, [needed, device]);
  return runtime;
}

/**
 * Ayar satırının çerçevesi. toggleId verilince bütün satır anahtarın etiketidir (`<label for>`): metne ya da boşluğa dokunmak
 * anahtarı çevirir (23 Aralık 2026, erişilebilirlik denetimi: yalnız 48 × 28'lik anahtar dokunuşu alıyordu). Denetim tek
 * kalır: odak ve ekran okuyucunun adı anahtarın kendisinde (aria-label), satırdaki başka düğme (extra) kendi işini yapar.
 */
function RowFrame({ toggleId, sx, children }: { toggleId?: string; sx: object; children: React.ReactNode }) {
  if (!toggleId) {
    return (
      <Box component="li" sx={sx}>
        {children}
      </Box>
    );
  }
  return (
    <Box component="li" sx={{ display: 'flex' }}>
      <Box component="label" htmlFor={toggleId} sx={{ ...sx, flex: 1, minWidth: 0, cursor: 'pointer', WebkitTapHighlightColor: 'transparent' }}>
        {children}
      </Box>
    </Box>
  );
}

/** Açıklamasız anahtar satırı: bütün satır anahtarı çevirir (RowFrame). */
function ToggleRow({ icon, title, checked, onChange }: { icon: IconName; title: string; checked: boolean; onChange(checked: boolean): void }) {
  const id = useId();
  return (
    <Row icon={icon} title={title} toggleId={id}>
      <ToggleSwitch id={id} checked={checked} onChange={onChange} label={title} />
    </Row>
  );
}

/** Ayar satırı: en az 48 px; başlık iki satıra kadar kırılır (320 px'te "Aynı ağda otomatik e…" kesiliyordu, inceleme bulgusu A15). */
function Row({ icon, title, children, toggleId }: { icon: IconName; title: string; children?: React.ReactNode; toggleId?: string }) {
  return (
    <RowFrame toggleId={toggleId} sx={{ minHeight: 48, py: 0.75, boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 1.5, pl: '14px', pr: '12px' }}>
      <Icon name={icon} color={colors.muted} />
      <Box
        component="span"
        sx={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 600, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}
      >
        {title}
      </Box>
      {children}
    </RowFrame>
  );
}

/**
 * Sistem izinleri ve iCloud (src/app/permissions.ts): kapalı olan kullanıcının bulması zor bir ayardır, satır ne
 * olduğunu söyler ve ilgili sayfayı açar. Ayarlar açılınca ve pencereye dönülünce (Sistem Ayarları'ndan) yeniden sorulur.
 */
function PermissionsGroup() {
  const t = useT();
  const monitor = usePermissionMonitor();
  const { items } = usePermissions();
  const { ui, autofill } = usePlatform();
  const run = useRun();
  /** Güveni geri alınacak tarayıcı (onay penceresi açık). */
  const [revoking, setRevoking] = useState<PermissionItem>();

  useEffect(() => {
    void monitor.refresh();
    // Masaüstünde pencere zaten görünürken Sistem Ayarları'ndan geri dönülür: görünürlük değişmez, odak gelir
    const onFocus = () => void monitor.refresh();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [monitor]);

  const comingSoon = !autofill.supported && (ui === 'ios' || ui === 'android');
  if (items.length === 0 && !comingSoon) return null;
  return (
    <Group title={t('İzinler')}>
      {items.map((item) => (
        <PermissionRow
          key={`${item.id}:${item.target ?? ''}`}
          item={item}
          ui={ui}
          // Güveni geri almak önce sorulur: yanlışlıkla dokunulunca tarayıcı yeniden onay ister
          onOpen={() => (item.id === 'trustedBrowser' ? setRevoking(item) : void run(() => monitor.open(item.id, item.target)))}
        />
      ))}
      {comingSoon && <ValueRow icon="kalkan" title={t('Otomatik doldurma')} value={t('Yakında')} />}
      <ConfirmDialog
        open={revoking !== undefined}
        tone="primary"
        title={t('Bu tarayıcıya güven geri alınsın mı?')}
        message={t(
          'Codeyzer Pass, {browser} adlı tarayıcının gösterdiği site adresine artık güvenmez: otomatik doldurmada sitenin hesapları önerilmez, doldurmadan önce yeniden sorulur.',
          { browser: revoking?.detail ?? '' }
        )}
        confirmLabel={t('Güveni geri al')}
        onConfirm={() => {
          const item = revoking;
          setRevoking(undefined);
          if (item) void run(() => monitor.open(item.id, item.target));
        }}
        onClose={() => setRevoking(undefined)}
      />
    </Group>
  );
}

const PERMISSION_ICONS: Record<PermissionId, IconName> = {
  localNetwork: 'wifi',
  firewall: 'duvar',
  icloud: 'bulut',
  drive: 'bulut',
  camera: 'kamera',
  biometry: 'yuz',
  backgroundRefresh: 'yenile',
  autostart: 'esitle',
  autofill: 'kalkan',
  browserAutofill: 'ag',
  trustedBrowser: 'ag',
};

const STATUS_LABELS: Record<PermissionItemStatus, MsgId | undefined> = {
  granted: 'Açık',
  denied: 'Kapalı',
  notDetermined: 'Sorulmadı',
  restricted: 'Kısıtlı',
  notSetUp: 'Kurulmamış',
  unavailable: 'Kullanılamıyor',
  full: 'Depolama dolu',
  noAccount: 'Giriş yapılmamış',
  off: 'Kullanılmıyor',
  unknown: undefined,
};

/**
 * Google Drive bir bağlantıdır, izin değil: "Bağlı" ya da "Bağlı değil". Güvenlik duvarı bir engeldir: "Açık" duvarın kendisi
 * sanılırdı; bilinmeyen durum açıkça yazar (izin verilmiş sayılmaz).
 */
function statusLabel(item: PermissionItem): string {
  if (item.id === 'drive' && item.status === 'granted') return t('Bağlı');
  if (item.id === 'drive' && item.status === 'noAccount') return t('Bağlı değil');
  if (item.id === 'firewall' && item.status === 'granted') return t('İzin veriyor');
  if (item.id === 'firewall' && item.status === 'denied') return t('Engelliyor');
  if (item.id === 'firewall' && item.status === 'unknown') return t('Bilinmiyor');
  if (item.id === 'trustedBrowser') return t('Güveniliyor');
  if (item.id === 'backgroundRefresh') {
    const notice = backgroundNotice(item);
    if (notice) return notice.label;
  }
  const label = STATUS_LABELS[item.status];
  return label ? t(label) : '';
}

function permissionTitle(item: PermissionItem, ui: UiPlatform): string {
  switch (item.id) {
    case 'localNetwork':
      return t('Yerel ağ');
    case 'firewall':
      return t('Güvenlik duvarı');
    case 'icloud':
      return 'iCloud';
    case 'drive':
      return 'Google Drive';
    case 'camera':
      return t('Kamera');
    case 'biometry':
      return item.biometry === 'touch' ? 'Touch ID' : 'Face ID';
    case 'backgroundRefresh':
      return ui === 'android' ? t('Arka planda eşitleme') : t('Arka Planda Uygulama Yenileme');
    case 'autostart':
      return t('Otomatik başlatma');
    case 'browserAutofill':
    case 'trustedBrowser':
      return item.detail ?? t('Tarayıcı');
    default:
      return t('Otomatik doldurma');
  }
}

/**
 * Kapalı iznin ne kaybettirdiği ve nereden açılacağı, sistemdeki adıyla: İngilizcede sistemin kendi İngilizce adları
 * (çeviri değil eşleşme; AGENTS.md 16.5). macOS'ta yerel ağ izni iki satırdır: tarama ağ yardımcısının (Codeyzer Pass Sync),
 * eşe bağlantı onu başlatan uygulamanın ("Codeyzer Pass") iznine sayılır. Yardımcı Kasım 2026'da "Codeyzer Pass Ag"dan
 * "Codeyzer Pass Sync"e döndü: yerel ağ izni paket kimliğine bağlı olduğu için korunur, ama liste ilk kayıttaki adı tutar
 * (Codeyzer Screen'de ölçüldü), metin iki adı da söyler. Güvenlik duvarının kuralı ise yola bağlı: yeni yol yeni bir satır
 * açar, orada yeni ad yeter.
 */
function permissionHint(item: PermissionItem, ui: UiPlatform): string | undefined {
  const mac = ui === 'macos';
  if (item.id === 'firewall') return firewallHint(item, mac);
  // Açılacak sayfası bilinen arka planda eşitleme (Android): metin o sayfanın adlarıyla (src/ui/backgroundNotice.ts)
  if (item.id === 'backgroundRefresh' && ui === 'android') return backgroundNotice(item)?.hint;
  // Android, Xiaomi: otomatik başlatma Güvenlik uygulamasının listesinden (HyperOS 3'te uygulama bilgisinde anahtar yok),
  // liste açılamayan cihazda uygulama bilgisinden değişir; metin açılacak sayfayı anlatır
  if (ui === 'android' && item.id === 'autostart' && item.opens === 'autostartList') {
    switch (item.status) {
      case 'denied':
        return t("Uygulama kapalıyken eşitlenmez. Dokun, açılan Arka planda otomatik başlatma listesinde Codeyzer Pass'i aç.");
      case 'unknown':
        return t("Uygulama kapalıyken eşitlenmesi için otomatik başlatma açık olmalı. Dokun, açılan listede Codeyzer Pass'e bak.");
    }
  }
  if (ui === 'android') {
    switch (`${item.id}:${item.status}`) {
      case 'autostart:denied':
        return t("Uygulama kapalıyken eşitlenmez. Dokunup uygulama bilgisinde Otomatik başlatma'yı aç.");
      case 'autostart:unknown':
        return t('Uygulama kapalıyken eşitlenmesi için Otomatik başlatma açık olmalı. Dokunup uygulama bilgisinden bak.');
    }
  }
  switch (`${item.id}:${item.status}`) {
    case 'localNetwork:denied':
      return mac
        ? t(
            "Aynı ağdaki cihazlarınla eşitlenemiyor. Sistem Ayarları › Gizlilik ve Güvenlik › Yerel Ağ'da hem Codeyzer Pass'i hem Codeyzer Pass Sync'i aç. Codeyzer Pass Sync listede eski adıyla, Codeyzer Pass Ag olarak da görünebilir."
          )
        : t("Aynı ağdaki cihazlarınla eşitlenemiyor. Ayarlar › Codeyzer Pass'te Yerel Ağ'ı aç.");
    // Codeyzer Pass'in mektupları birkaç KB'dır: yeri başka hizmetler doldurur, kapatmak da yer açmaz (AGENTS.md 3.9)
    case 'icloud:full':
      return mac
        ? t(
            "iCloud depolama alanın dolu: evden uzaktayken değişiklikler gidemiyor. Yeri genelde Fotoğraflar ya da yedekler doldurur; Sistem Ayarları › Apple Hesabı › iCloud › Yönet'ten bakıp sil."
          )
        : t(
            "iCloud depolama alanın dolu: evden uzaktayken değişiklikler gidemiyor. Yeri genelde Fotoğraflar ya da yedekler doldurur; Ayarlar › adın › iCloud › Hesap Depolamasını Yönet'ten bakıp sil."
          );
    case 'icloud:noAccount':
      return mac ? t("iCloud'a giriş yapınca evden uzaktayken de eşitlenir.") : t("Ayarlar'da iCloud'a giriş yapınca evden uzaktayken de eşitlenir.");
    case 'icloud:restricted':
      return t('Bu cihazda iCloud kısıtlanmış (yönetilen cihaz ya da Ekran Süresi).');
    case 'drive:granted':
      return item.detail && t('{account} ile bağlı', { account: item.detail });
    case 'drive:full':
      return t(
        "Google depolama alanın dolu: evden uzaktayken değişiklikler gidemiyor. Yeri genelde Gmail ya da Google Fotoğraflar doldurur; one.google.com/storage'dan bakıp sil."
      );
    case 'drive:noAccount':
      return t('Google Drive bağlantısı koptu (izin Google hesabından kaldırılmış olabilir). Dokunup yeniden bağlan.');
    case 'icloud:unavailable':
      return mac
        ? t("iCloud hesabın doğrulama bekliyor: Sistem Ayarları'nda Apple hesabına bak.")
        : t("iCloud hesabın doğrulama bekliyor: Ayarlar'da adına dokun.");
    case 'camera:denied':
      // Kamera yalnız telefonda sorulur (bilgisayarda kamera yok)
      return t("QR kodları okunamaz: yeni cihaz eklenemez, doğrulama kodu QR'la eklenemez. Ayarlar › Codeyzer Pass'ten kameraya izin ver.");
    case 'camera:restricted':
      return t('Kamera bu cihazda kısıtlanmış.');
    case 'biometry:denied':
      return item.biometry === 'touch'
        ? t("Kasa cihaz parolasıyla açılıyor. Ayarlar › Codeyzer Pass'ten Touch ID'yi aç.")
        : t("Kasa cihaz parolasıyla açılıyor. Ayarlar › Codeyzer Pass'ten Face ID'yi aç.");
    case 'biometry:notSetUp':
      return item.biometry === 'touch'
        ? t("Ayarlar › Touch ID ve Parola'dan kurunca kasa Touch ID ile açılır.")
        : t("Ayarlar › Face ID ve Parola'dan kurunca kasa Face ID ile açılır.");
    case 'backgroundRefresh:denied':
      return t("Yeni parolalar uygulamayı açınca ya da otomatik doldururken gelir. Arka planda da gelmesi için Ayarlar › Codeyzer Pass'te Arka Planda Uygulama Yenileme'yi aç.");
    case 'backgroundRefresh:restricted':
      return t('Arka Planda Uygulama Yenileme bu cihazda kısıtlanmış (Düşük Güç Modu ya da Ekran Süresi).');
    case 'autofill:denied':
      return ui === 'android'
        ? t("Uygulamalarda ve tarayıcıda parola önerilmez. Dokununca sistem Codeyzer Pass'i otomatik doldurma hizmeti olarak seçtirir.")
        : t("Safari'de ve uygulamalarda parola önerilmez.");
    // Chrome'un kendi metinleri (Otomatik doldurma hizmetleri sayfası): satır o sayfayı açar
    case 'browserAutofill:denied':
      return t(
        '{browser} kendi parola yöneticisini kullanıyor, Codeyzer Pass\'in önerileri çıkmaz. Dokunup "Başka bir hizmet kullanarak otomatik doldur"u seç.',
        { browser: permissionTitle(item, ui) }
      );
    case 'browserAutofill:granted':
      return t("Otomatik doldurmayı Android'in hizmetine bırakıyor.");
    case 'browserAutofill:unknown':
      return t(
        'Codeyzer Pass\'in önerileri için tarayıcının otomatik doldurma ayarında "Başka bir hizmet kullanarak otomatik doldur" seçili olmalı. Dokununca ayar açılır.'
      );
    // Otomatik doldurma ekranında "Bu tarayıcıya güven" denen kararlı olmayan ya da az bilinen tarayıcı (H22)
    case 'trustedBrowser:granted':
      return t('Kararlı olmayan ya da az bilinen bir tarayıcı: gösterdiği site adresine güveniyorsun. Dokunup güveni geri alabilirsin.');
    default:
      return undefined;
  }
}

/**
 * Güvenlik duvarı: aynı ağdaki cihazların bu bilgisayara bağlanması. Yollar sistemlerin etiketleriyle: macOS'ta
 * Ağ › Güvenlik Duvarı › Seçenekler… ("Gelen tüm bağlantıları engelle"; uygulama başına "Gelen bağlantılara izin ver").
 * Windows'ta satır kuralı kendisi yazar (yönetici onayıyla) ya da Windows Güvenliği'ni açar. Mac ve Windows için ayrı
 * cümleler: "bu Mac'e" ve "bu bilgisayara" ek almış sözcüktür, cümleye yerleştirilmez (AGENTS.md 16.5).
 */
function firewallHint(item: PermissionItem, mac: boolean): string | undefined {
  const reason = item.firewall?.reason;
  switch (item.status) {
    case 'denied':
      if (reason === 'blockAll') {
        return mac
          ? t(
              'Gelen tüm bağlantılar engelli: aynı ağdaki cihazların bu Mac\'e bağlanamıyor. Sistem Ayarları › Ağ › Güvenlik Duvarı › Seçenekler…\'de "Gelen tüm bağlantıları engelle"yi kapat.'
            )
          : t(
              "Windows güvenlik duvarı gelen tüm bağlantıları engelliyor: aynı ağdaki cihazların bu bilgisayara bağlanamıyor. Dokunup Windows Güvenliği'nde bu engeli kaldır."
            );
      }
      return mac
        ? t(
            'Aynı ağdaki cihazların bu Mac\'e bağlanamıyor. Sistem Ayarları › Ağ › Güvenlik Duvarı › Seçenekler…\'de Codeyzer Pass Sync için "Gelen bağlantılara izin ver"i seç.'
          )
        : t('Windows güvenlik duvarı aynı ağdaki cihazlarının bu bilgisayara bağlanmasını engelliyor. Dokunup izin ver; Windows yönetici onayı ister.');
    case 'restricted':
      return mac
        ? t("Güvenlik duvarını kurum politikası yönetiyor: aynı ağdaki cihazlarının bu Mac'e bağlanabilmesi için BT yöneticine başvur.")
        : t('Güvenlik duvarını kurum politikası yönetiyor: aynı ağdaki cihazlarının bu bilgisayara bağlanabilmesi için BT yöneticine başvur.');
    case 'unknown':
      if (reason === 'thirdParty') {
        const product = item.firewall?.product ?? t('başka bir program');
        return mac
          ? t("Güvenlik duvarını {product} yönetiyor: aynı ağdaki cihazlarının bu Mac'e bağlanabilmesi için onun ayarlarından Codeyzer Pass'e izin ver.", { product })
          : t("Güvenlik duvarını {product} yönetiyor: aynı ağdaki cihazlarının bu bilgisayara bağlanabilmesi için onun ayarlarından Codeyzer Pass'e izin ver.", { product });
      }
      return mac
        ? t("Güvenlik duvarının durumu okunamadı. Dokunup Sistem Ayarları'nda bakabilirsin.")
        : t("Güvenlik duvarının durumu okunamadı. Dokunup Windows Güvenliği'nde bakabilirsin.");
    default:
      return undefined;
  }
}

function PermissionRow({ item, ui, onOpen }: { item: PermissionItem; ui: UiPlatform; onOpen(): void }) {
  useT();
  const hint = permissionHint(item, ui);
  // Bilgi olan durum (varsayılan pil optimizasyonu) uyarı rengi almaz
  const problem = item.tone !== 'info' && item.status !== 'granted' && item.status !== 'off' && item.status !== 'unknown' && item.status !== 'notDetermined';
  const content = (
    <>
      <Icon
        name={item.id === 'biometry' && item.biometry === 'touch' ? 'parmakIzi' : PERMISSION_ICONS[item.id]}
        color={item.blocking ? colors.warning : colors.muted}
      />
      <Box component="span" sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
        <Box component="span" sx={{ fontSize: 15, fontWeight: 600 }}>
          {permissionTitle(item, ui)}
        </Box>
        {hint && (
          <Box component="span" sx={{ fontSize: 13, lineHeight: 1.35, color: colors.muted }}>
            {hint}
          </Box>
        )}
      </Box>
      <Box component="span" sx={{ fontSize: 14, fontWeight: 600, color: problem ? colors.warningText : colors.muted, whiteSpace: 'nowrap' }}>
        {statusLabel(item)}
      </Box>
      {item.action && <Icon name="ileri" size={18} color={colors.muted} />}
    </>
  );
  const sx = { width: '100%', minHeight: 48, boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 1.5, py: hint ? 1.25 : 0, pl: '14px', pr: '12px', color: colors.text, textAlign: 'left' } as const;
  return (
    <Box component="li">
      {item.action ? (
        <ButtonBase onClick={onOpen} sx={{ ...sx, justifyContent: 'flex-start' }}>
          {content}
        </ButtonBase>
      ) : (
        <Box sx={sx}>{content}</Box>
      )}
    </Box>
  );
}

function ActionRow({ icon, title, hint, value, onClick }: { icon: IconName; title: string; hint?: string; value?: string; onClick(): void }) {
  return (
    <Box component="li">
      <ButtonBase
        onClick={onClick}
        sx={{ width: '100%', minHeight: 48, py: hint ? 1.25 : 0.75, justifyContent: 'flex-start', gap: 1.5, pl: '14px', pr: '12px', color: colors.text, textAlign: 'left' }}
      >
        <Icon name={icon} color={colors.muted} />
        {hint ? (
          <Box component="span" sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
            <Box component="span" sx={{ fontSize: 15, fontWeight: 600 }}>
              {title}
            </Box>
            <Box component="span" sx={{ fontSize: 13, lineHeight: 1.35, color: colors.muted }}>
              {hint}
            </Box>
          </Box>
        ) : (
          <Box component="span" sx={{ flex: 1, fontSize: 15, fontWeight: 600 }}>
            {title}
          </Box>
        )}
        {value && (
          <Box component="span" sx={{ fontSize: 14, fontWeight: 600, color: colors.muted, whiteSpace: 'nowrap' }}>
            {value}
          </Box>
        )}
        <Icon name="ileri" size={18} color={colors.muted} />
      </ButtonBase>
    </Box>
  );
}

/** Ayarların alt sayfasına giden satır (uygulamanın içinde; Üçüncü taraf lisansları, Son silinenler). */
function PageRow({ icon, title, hint, value, to }: { icon: IconName; title: string; hint?: string; value?: string; to: string }) {
  return (
    <Box component="li">
      <ButtonBase
        component={RouterLink}
        to={to}
        sx={{ width: '100%', minHeight: 48, py: hint ? 1.25 : 0.75, justifyContent: 'flex-start', gap: 1.5, pl: '14px', pr: '12px', color: colors.text, textAlign: 'left', textDecoration: 'none' }}
      >
        <Icon name={icon} color={colors.muted} />
        <Box component="span" sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
          <Box component="span" sx={{ fontSize: 15, fontWeight: 600 }}>
            {title}
          </Box>
          {hint && (
            <Box component="span" sx={{ fontSize: 13, lineHeight: 1.35, color: colors.muted }}>
              {hint}
            </Box>
          )}
        </Box>
        {value && (
          <Box component="span" sx={{ fontSize: 14, fontWeight: 600, color: colors.muted, whiteSpace: 'nowrap' }}>
            {value}
          </Box>
        )}
        <Icon name="ileri" size={18} color={colors.muted} />
      </ButtonBase>
    </Box>
  );
}

/**
 * Dış bağlantı satırı: sistemin tarayıcısında açılır (masaüstünde ana süreç https'i tarayıcıya verir, mobilde Capacitor).
 * `mailto:` aynı pencerede verilir: telefonda Capacitor onu e-posta uygulamasına geçirir.
 */
function LinkRow({ icon, title, hint, href }: { icon: IconName; title: string; hint?: string; href: string }) {
  const newWindow = href.startsWith('mailto:') ? {} : { target: '_blank', rel: 'noopener noreferrer' };
  return (
    <Box component="li">
      <ButtonBase
        component="a"
        href={href}
        {...newWindow}
        sx={{ width: '100%', minHeight: 48, py: hint ? 1.25 : 0.75, justifyContent: 'flex-start', gap: 1.5, pl: '14px', pr: '12px', color: colors.text, textAlign: 'left', textDecoration: 'none' }}
      >
        <Icon name={icon} color={colors.muted} />
        {hint ? (
          <Box component="span" sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
            <Box component="span" sx={{ fontSize: 15, fontWeight: 600 }}>
              {title}
            </Box>
            <Box component="span" sx={{ fontSize: 13, lineHeight: 1.35, color: colors.muted }}>
              {hint}
            </Box>
          </Box>
        ) : (
          <Box component="span" sx={{ flex: 1, fontSize: 15, fontWeight: 600 }}>
            {title}
          </Box>
        )}
        <Icon name="ileri" size={18} color={colors.muted} />
      </ButtonBase>
    </Box>
  );
}

function ValueRow({ icon, title, value }: { icon: IconName; title: string; value: string }) {
  return (
    <Row icon={icon} title={title}>
      <Box component="span" sx={{ fontSize: 14, fontWeight: 600, color: colors.muted, whiteSpace: 'nowrap' }}>
        {value}
      </Box>
    </Row>
  );
}

function ChoiceRow<T extends string | number>({
  icon,
  title,
  value,
  options,
  format,
  onChange,
}: {
  icon: IconName;
  title: string;
  value: T;
  options: readonly T[];
  format(value: T): string;
  onChange(value: T): void;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <Box component="li">
      <ButtonBase
        onClick={(event) => setAnchor(event.currentTarget)}
        aria-haspopup="menu"
        sx={{ width: '100%', minHeight: 48, py: 0.75, justifyContent: 'flex-start', gap: 1.5, pl: '14px', pr: '12px', color: colors.text, textAlign: 'left' }}
      >
        <Icon name={icon} color={colors.muted} />
        <Box component="span" sx={{ flex: 1, fontSize: 15, fontWeight: 600 }}>
          {title}
        </Box>
        <Box component="span" sx={{ fontSize: 14, fontWeight: 600, color: colors.muted, whiteSpace: 'nowrap' }}>
          {format(value)}
        </Box>
        <Icon name="ileri" size={18} color={colors.muted} />
      </ButtonBase>
      {/* Menü değerin (sağda) altında açılır: satırın solunda açılıyordu */}
      <Menu
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        {options.map((option) => (
          <MenuItem
            key={option}
            selected={option === value}
            onClick={() => {
              setAnchor(null);
              onChange(option);
            }}
          >
            {format(option)}
          </MenuItem>
        ))}
      </Menu>
    </Box>
  );
}
