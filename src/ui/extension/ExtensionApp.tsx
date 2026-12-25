import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, Button, ButtonBase, CircularProgress, CssBaseline, GlobalStyles } from '@mui/material';
import { ThemeProvider } from '@mui/material/styles';
import { SnackbarProvider } from 'notistack';
import { messageOf } from '../../app/errorMessages';
import { localeTag, MsgId } from '../../i18n';
import { getLocale, tCount } from '../../i18n/locale';
import { hostOf, isUnsecuredPage, otherSiteOf, siteOf } from '../../app/recordView';
import { pageIcon } from '../../services/browserTab/pageIcon';
import useNotifier from '../../hooks/useNotifier';
import type { ActiveTab, BrowserTabService, FillOutcome } from '../../services/browserTab/BrowserTabService';
import { getBrowserTabService } from '../../services/browserTab/browserTabServiceFactory';
import type { BrowserAutofillSettingsStatus, BrowserFeature, BrowserFeatureState } from '../../services/browserAutofill/BrowserAutofillSettingsService';
import { getBrowserAutofillSettingsService } from '../../services/browserAutofill/browserAutofillSettingsServiceFactory';
import { type DesktopLinkService, type DesktopStatus, LinkError, type OneTimeCode, type SiteAccount } from '../../services/desktopLink/DesktopLinkService';
import { desktopPlace } from '../../services/desktopLink/desktopPlace';
import { getDesktopLinkService } from '../../services/desktopLink/desktopLinkServiceFactory';
import type { EditableRecord } from '../../services/desktopLink/protocol';
import { DEFAULT_PASSWORD_OPTIONS, generatePassword } from '../../utils/passwordGenerator';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Field, GhostIconButton, SearchField, ToggleSwitch } from '../components/Controls';
import { type FillNotice, fillNotice } from '../fillNotice';
import { Icon, IconName } from '../components/Icon';
import { OtpCode } from '../components/OtpCode';
import { BareMark, Wordmark } from '../components/Logo';
import { Pill } from '../components/Pill';
import { RecordAvatar } from '../components/RecordAvatar';
import { StrengthBars } from '../components/StrengthBars';
import { Toast } from '../components/Toast';
import { spacedCode, unlockLabel } from '../format';
import { type LiveOtp, useNow } from '../hooks';
import { autoPairNow, isWelcomePage, tabFocused, welcomeView } from '../extensionWelcome';
import { downloadPageUrl } from '../links';
import { text } from '../theme/styles';
import { createAppTheme } from '../theme/theme';
import { useT } from '../i18n';
import { colors, fonts } from '../theme/tokens';

const POPUP = { width: 380, height: 600 };
const STATUS_POLL_MS = 3000;
/**
 * Masaüstünün ilk cevabı bundan uzun sürerse açılır pencere boş kalmaz, beklendiği yazar (kısa beklemede yanıp sönmesin).
 * Önceden başlığın altı cevap gelene kadar (en çok 15 sn) boştu (29 Kasım 2026).
 */
const CONNECTING_DELAY_MS = 300;
/** Masaüstü uygulamasının kaydettiği adres şeması (Electron: app.setAsDefaultProtocolClient). */
const DESKTOP_URL = 'codeyzer-pass://';

/**
 * Karşılama sekmesi (ilk kurulumda arka plan çalışanının açtığı aynı sayfa, CHROME_EKLENTISI.md 6.6): açılır pencerenin
 * ekranları sekmenin ortasında, aynı boyda.
 */
const WELCOME = isWelcomePage(typeof window === 'undefined' ? '' : window.location.search);
/**
 * Karşılama sekmesinin kendiliğinden gönderdiği eşleştirmeler (StrictMode'un çift çalıştırmasında da bir kez) ve sonuncusu
 * "uygulama henüz açılıyor" mu aldı (o zaman bir kez daha denenir, autoPairNow).
 */
const autoPair = { tries: 0, notReady: false };

/** Chrome eklentisi: parola saklamaz; hesapları masaüstündeki açık kasadan okur ve oraya yazar (native messaging). */
export function ExtensionApp() {
  const theme = useMemo(() => createAppTheme('chrome'), []);
  // Eklentinin dili tarayıcının dilidir (AGENTS.md 16.4)
  useEffect(() => {
    document.documentElement.lang = localeTag(getLocale());
  }, []);
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <GlobalStyles
        styles={
          WELCOME
            ? {
                'html, body': { height: '100%' },
                body: { display: 'flex', alignItems: 'center', justifyContent: 'center' },
                '#root': { width: POPUP.width, height: POPUP.height, minHeight: POPUP.height, overflow: 'hidden', borderRadius: 16, border: `1px solid ${colors.border}` },
              }
            : { 'html, body, #root': { width: POPUP.width, height: POPUP.height, minHeight: POPUP.height, overflow: 'hidden' } }
        }
      />
      {/* Açılır pencerede alt kısım düğmelerle dolu: bildirimler üstte çıkar */}
      <SnackbarProvider
        maxSnack={1}
        autoHideDuration={2000}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
        Components={{ default: Toast, success: Toast, error: Toast, warning: Toast, info: Toast }}
      >
        <Popup />
      </SnackbarProvider>
    </ThemeProvider>
  );
}

function Popup() {
  const t = useT();
  const link = useMemo(() => getDesktopLinkService(), []);
  const [status, setStatus] = useState<DesktopStatus>();
  const refresh = useCallback(() => void link.status().then(setStatus), [link]);
  // Karşılama sekmesinde eşleşince kasanın listesi yerine "bağlandı": sekmede açık bir site yok
  const welcomed = WELCOME && status ? welcomeView(status) : undefined;

  useEffect(() => {
    let active = true;
    const check = async () => {
      const next = await link.status();
      if (active) setStatus(next);
    };
    void check();
    const timer = setInterval(() => void check(), STATUS_POLL_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [link]);

  return (
    <Box sx={{ ...POPUP, display: 'flex', flexDirection: 'column', bgcolor: colors.ground }}>
      <Box
        component="header"
        sx={{ height: 60, flex: 'none', boxSizing: 'border-box', px: 2, display: 'flex', alignItems: 'center', gap: 1.25, borderBottom: `1px solid ${colors.border}` }}
      >
        <BareMark height={28} />
        <Box sx={{ flex: 1 }}>
          <Wordmark size={15} />
        </Box>
        {status &&
          (status.paired ? (
            <Pill tone="success" dot size="sm">
              {t('Masaüstüne bağlı')}
            </Pill>
          ) : status.connected ? (
            <Pill tone="warning" dot size="sm">
              {t('Onay gerekiyor')}
            </Pill>
          ) : (
            <Pill tone="neutral" dot size="sm">
              {t('Bağlı değil')}
            </Pill>
          ))}
      </Box>
      {!status && <Connecting />}
      {status && !status.connected && <NotConnected />}
      {status?.connected && !status.paired && <PairDesktop link={link} status={status} onPaired={refresh} />}
      {welcomed === 'bagli' && <WelcomeDone />}
      {(welcomed === 'kasa-yok' || (!welcomed && status?.paired && !status.unlocked && status.noVault)) && <NoVault />}
      {!welcomed && status?.paired && !status.unlocked && !status.noVault && <DesktopLocked link={link} status={status} onUnlocked={refresh} />}
      {!welcomed && status?.paired && status.unlocked && (
        <UnlockedPopup link={link} deviceName={status.deviceName} onLocked={() => setStatus({ ...status, unlocked: false })} />
      )}
    </Box>
  );
}

function Connecting() {
  const t = useT();
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), CONNECTING_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  if (!shown) return null;
  return (
    <Box
      component="main"
      role="status"
      sx={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, px: 3, textAlign: 'center' }}
    >
      <CircularProgress size={28} thickness={4} sx={{ color: colors.primaryText }} />
      <Box component="p" sx={{ m: 0, fontSize: 14, lineHeight: '21px', color: colors.muted }}>
        {t('Masaüstü uygulamasına bağlanılıyor…')}
      </Box>
    </Box>
  );
}

function openDesktop() {
  window.open(`${DESKTOP_URL}ac`, '_blank', 'noopener');
}

function CenteredState({
  icon,
  title,
  detail,
  extra,
  children,
}: {
  icon: IconName;
  title: string;
  detail: string;
  extra?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Box component="main" sx={{ flex: 1, minHeight: 0, p: '32px 24px 24px', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
      <Box
        component="span"
        sx={{ width: 72, height: 72, borderRadius: '20px', bgcolor: colors.surface, border: `1px solid ${colors.border}`, color: colors.muted, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      >
        <Icon name={icon} size={34} strokeWidth={1.6} />
      </Box>
      <Box component="h1" sx={{ m: 0, mt: 2.5, fontSize: 19, lineHeight: '26px', fontWeight: 800 }}>
        {title}
      </Box>
      <Box component="p" sx={{ m: 0, mt: 1.25, fontSize: 14, lineHeight: '21px', color: colors.muted }}>
        {detail}
      </Box>
      {extra}
      <Box sx={{ flex: 1 }} />
      {children}
    </Box>
  );
}

function NotConnected() {
  const t = useT();
  const place = desktopPlace();
  return (
    <CenteredState
      icon="dizustuYok"
      title={place.t("Mac'teki uygulama açık değil", 'Bilgisayardaki uygulama açık değil')}
      detail={place.t(
        "Eklenti parolaları Mac'teki Codeyzer Pass uygulamasından alır; kendisi parola saklamaz.",
        'Eklenti parolaları bilgisayardaki Codeyzer Pass uygulamasından alır; kendisi parola saklamaz.',
      )}
    >
      <Box sx={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 1 }}>
        <Button variant="contained" onClick={openDesktop}>
          {t('Masaüstü uygulamasını aç')}
        </Button>
        {/* Eklenti uygulamadan önce kurulmuş olabilir: adres şeması o zaman hiçbir şey açmaz (CHROME_EKLENTISI.md 6.1) */}
        <Button variant="text" href={downloadPageUrl(getLocale())} target="_blank" rel="noopener noreferrer">
          <Icon name="indir" size={18} />
          {t('Kurulu değilse indir')}
        </Button>
      </Box>
      <Box component="p" sx={{ m: 0, mt: 2, fontSize: 12, lineHeight: '18px', color: colors.muted }}>
        {/* Uygulama köprünün kaydını açılışta, penceresi öne gelince ve aralıkla yeniler: uygulamadan sonra kurulan tarayıcı
            pencere açılınca bağlanır (CHROME_EKLENTISI.md 6.3). Kapatıp açmak eski sürümler ve takılan bağlantı için kalır;
            ayarlarda bir tarayıcının bağlantısını kaldırmak yalnız onayını siler (inceleme bulgusu A11) */}
        {place.t(
          'Uygulama açık ama bağlanmıyorsa penceresini menü çubuğundaki simgesinden aç; bağlantı kendiliğinden tamamlanır. Yine olmazsa uygulamayı kapatıp yeniden aç.',
          'Uygulama açık ama bağlanmıyorsa penceresini bildirim alanındaki simgesinden aç; bağlantı kendiliğinden tamamlanır. Yine olmazsa uygulamayı kapatıp yeniden aç.',
        )}
      </Box>
    </CenteredState>
  );
}

/** Karşılama sekmesinde tarayıcı onaylanınca: eklentinin nerede çalıştığı ve simgenin nerede durduğu. */
function WelcomeDone() {
  const t = useT();
  return (
    <CenteredState
      icon="onay"
      title={t('Bu tarayıcı bağlandı')}
      detail={t('Giriş sayfalarında kullanıcı adı kutusuna tıklayınca hesapların altında çıkar. Bu sekmeyi kapatabilirsin.')}
    >
      <Box component="p" sx={{ m: 0, fontSize: 13, lineHeight: '19px', color: colors.muted }}>
        {t("Codeyzer Pass simgesini araç çubuğunda görmek için yapboz biçimli Uzantılar düğmesine tıkla ve Codeyzer Pass'i sabitle.")}
      </Box>
    </CenteredState>
  );
}

/**
 * Tarayıcı eşleşmiş ama masaüstünde henüz kasa yok (durumun isteğe bağlı noVault alanı; CHROME_EKLENTISI.md 6.7): "Kilidi aç"
 * "Bu cihazda henüz kasa yok." diye hata veriyordu. Önceki uygulama alanı göndermez, o zaman kilitli ekranı çıkar.
 */
function NoVault() {
  const t = useT();
  const place = desktopPlace();
  return (
    <CenteredState
      icon="kalkan"
      title={t('Henüz kasa yok')}
      detail={place.t("Önce Mac'teki uygulamada kasanı oluştur ya da telefonuna bağlan.", 'Önce bilgisayardaki uygulamada kasanı oluştur ya da telefonuna bağlan.')}
    >
      <Button variant="contained" fullWidth onClick={openDesktop}>
        {t('Masaüstünde aç')}
      </Button>
    </CenteredState>
  );
}

/**
 * İlk bağlantı: tarayıcı masaüstü uygulamasında bir kez onaylanır. Uygulama öne gelince Chrome açılır pencereyi kapatabilir;
 * kod istemci anahtarından türediği için pencere yeniden açılınca aynı kod görünür.
 */
function PairDesktop({ link, status, onPaired }: { link: DesktopLinkService; status: DesktopStatus; onPaired(): void }) {
  const t = useT();
  const { notifyError } = useNotifier();
  const place = desktopPlace();
  const [code, setCode] = useState('');
  const [waiting, setWaiting] = useState(false);

  useEffect(() => {
    void link.pairingCode().then(setCode);
  }, [link]);

  // Sekme önde ve odakta mı: arkadaki sekme kendiliğinden onay istemez, kullanıcı dönünce başlar (6.6)
  const [focused, setFocused] = useState(() => typeof document !== 'undefined' && tabFocused(document));
  useEffect(() => {
    if (!WELCOME) return;
    const update = () => setFocused(tabFocused(document));
    window.addEventListener('focus', update);
    window.addEventListener('blur', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.removeEventListener('focus', update);
      window.removeEventListener('blur', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);

  // Karşılama sekmesi eşleştirmeyi kendisi başlatır: masaüstünün onay penceresi doğrudan çıkar, kod burada görünür (6.6).
  // Uygulama henüz açılıyorsa bir sonraki durum yoklamasında bir kez daha dener.
  useEffect(() => {
    if (!autoPairNow({ welcome: WELCOME, status, tries: autoPair.tries, notReady: autoPair.notReady, focused })) return;
    autoPair.tries += 1;
    void pair(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, focused]);

  const pair = async (auto = false) => {
    setWaiting(true);
    try {
      await link.pair();
      onPaired();
    } catch (error) {
      const notReady = error instanceof LinkError && error.code === 'hazir-degil';
      if (auto) autoPair.notReady = notReady;
      // Kendiliğinden yeniden denenecekse ileti çıkmaz: kullanıcı bir şey yapmadı, birazdan onay penceresi açılır
      const retries = auto && notReady && autoPairNow({ welcome: WELCOME, status, tries: autoPair.tries, notReady, focused: true });
      if (!retries) notifyError(messageOf(error, t('Bağlanılamadı.')));
      setWaiting(false);
    }
  };

  return (
    <CenteredState
      icon="dizustu"
      title={place.t('Mac uygulamasına bağla', 'Masaüstü uygulamasına bağla')}
      detail={place.t(
        "Bu tarayıcının kasana erişebilmesi için Mac'te bir kez onay gerekir. Mac'te çıkan pencerede bu kodu görmelisin:",
        'Bu tarayıcının kasana erişebilmesi için bilgisayarda bir kez onay gerekir. Bilgisayarda çıkan pencerede bu kodu görmelisin:',
      )}
      extra={
        <Box sx={{ mt: 2.5, fontFamily: fonts.mono, fontVariantLigatures: 'none', fontSize: 32, fontWeight: 600, letterSpacing: '0.08em' }}>{spacedCode(code)}</Box>
      }
    >
      <Button variant="contained" fullWidth disabled={waiting || !code} onClick={() => void pair()}>
        {waiting ? place.t("Mac'te onay bekleniyor…", 'Bilgisayarda onay bekleniyor…') : t('Bağla')}
      </Button>
    </CenteredState>
  );
}

function DesktopLocked({ link, status, onUnlocked }: { link: DesktopLinkService; status: DesktopStatus; onUnlocked(): void }) {
  const t = useT();
  const { notifyError } = useNotifier();
  const [waiting, setWaiting] = useState(false);
  // Tarayıcı masaüstü uygulamasıyla aynı bilgisayarda çalışır; etiket onun işletim sistemine göre seçilir
  const method = unlockLabel(status.unlockMethod ?? 'none', desktopPlace().mac ? 'macos' : 'windows');

  const unlock = async () => {
    setWaiting(true);
    try {
      await link.unlock();
      onUnlocked();
    } catch (error) {
      notifyError(messageOf(error, t('Kasa açılamadı.')));
    } finally {
      setWaiting(false);
    }
  };

  return (
    <CenteredState
      icon="kilit"
      title={t('Kasa kilitli')}
      detail={
        status.deviceName
          ? t('{device} üzerindeki kasanın kilidini açınca hesaplar burada görünür.', { device: status.deviceName })
          : t('Masaüstündeki kasanın kilidini açınca hesaplar burada görünür.')
      }
    >
      <Box sx={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 1 }}>
        <Button variant="contained" fullWidth disabled={waiting} onClick={() => void unlock()}>
          {waiting
            ? method
              ? t('{method} bekleniyor…', { method })
              : t('Doğrulama bekleniyor…')
            : method
              ? t('{method} ile aç', { method })
              : t('Kilidi aç')}
        </Button>
        <Button variant="text" fullWidth onClick={openDesktop}>
          {t('Masaüstünde aç')}
        </Button>
      </Box>
    </CenteredState>
  );
}

type View = { kind: 'list' } | { kind: 'form'; accountId?: string; initial: EditableRecord } | { kind: 'ayarlar' };

function UnlockedPopup({ link, deviceName, onLocked }: { link: DesktopLinkService; deviceName?: string; onLocked(): void }) {
  const t = useT();
  const tabs = useMemo(() => getBrowserTabService(), []);
  const { notifyError } = useNotifier();
  const [view, setView] = useState<View>({ kind: 'list' });
  const [tab, setTab] = useState<ActiveTab | null>(null);

  useEffect(() => {
    void tabs.activeTab().then(setTab, () => setTab(null));
  }, [tabs]);

  const startNew = () => setView({ kind: 'form', initial: newRecordFrom(tab) });

  const startEdit = async (account: SiteAccount) => {
    try {
      setView({ kind: 'form', accountId: account.id, initial: await link.record(account.id) });
    } catch {
      notifyError(t('Kayıt masaüstünden alınamadı.'));
    }
  };

  if (view.kind === 'form') {
    return <RecordForm link={link} accountId={view.accountId} initial={view.initial} pageUrl={tab?.url} onDone={() => setView({ kind: 'list' })} />;
  }
  if (view.kind === 'ayarlar') return <PopupSettings onDone={() => setView({ kind: 'list' })} />;
  return (
    <AccountList
      link={link}
      tabs={tabs}
      tab={tab}
      deviceName={deviceName}
      onLocked={onLocked}
      onNew={startNew}
      onEdit={(account) => void startEdit(account)}
      onSettings={() => setView({ kind: 'ayarlar' })}
    />
  );
}

const FILL_ERRORS: Record<Exclude<FillOutcome, 'dolduruldu'>, MsgId> = {
  'form-yok': 'Bu sayfada giriş formu bulunamadı.',
  'sayfa-degisti': 'Sekmedeki sayfa değişti; parola yazılmadı. Eklentiyi yeniden açıp tekrar dene.',
  erisilemiyor: 'Bu sayfaya erişilemiyor. Sayfayı yenileyip tekrar dene.',
};
const CODE_FILL_ERRORS: Record<Exclude<FillOutcome, 'dolduruldu'>, MsgId> = {
  ...FILL_ERRORS,
  'form-yok': 'Bu sayfada doğrulama kodu alanı bulunamadı.',
  'sayfa-degisti': 'Sekmedeki sayfa değişti; kod yazılmadı. Eklentiyi yeniden açıp tekrar dene.',
};

/** Hesabın o anki doğrulama kodu: masaüstünden alınır (anahtar oradaki kasada kalır), süresi dolunca yenilenir. */
function useDesktopOtp(link: DesktopLinkService, accountId: string): LiveOtp | undefined {
  const [current, setCurrent] = useState<OneTimeCode>();
  const now = useNow(1000);
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = () =>
      link.oneTimeCode(accountId).then(
        (next) => {
          if (cancelled) return;
          setCurrent(next);
          timer = setTimeout(load, Math.max(next.expiresAt - Date.now(), 0) + 250);
        },
        () => undefined
      );
    void load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [link, accountId]);
  if (!current) return undefined;
  return { code: current.code, remaining: Math.max(0, Math.ceil((current.expiresAt - now) / 1000)), period: current.period };
}

/** Hesap satırının altında doğrulama kodu ve kopyalama. */
function AccountCode({ link, account, onCopy }: { link: DesktopLinkService; account: SiteAccount; onCopy(code: string): void }) {
  const t = useT();
  const live = useDesktopOtp(link, account.id);
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, pl: 5.5, minHeight: 36 }}>
      <Box component="span" sx={{ flex: 1, fontSize: 12, fontWeight: 600, color: colors.muted }}>
        {t('Doğrulama kodu')}
      </Box>
      {live && <OtpCode otp={live} />}
      <GhostIconButton
        icon="kopyala"
        label={t('{name} doğrulama kodunu kopyala', { name: account.title })}
        onClick={() => live && onCopy(live.code)}
        size={36}
      />
    </Box>
  );
}

/** Yeni kayıt formu aktif sekmeden doldurulur: site adı, adres ve sayfadaki giriş formuna yazılmış değerler. */
function newRecordFrom(tab: ActiveTab | null): EditableRecord {
  const web = tab && /^https?:/.test(tab.url);
  let origin = '';
  if (web) {
    try {
      origin = new URL(tab.url).origin;
    } catch {
      origin = '';
    }
  }
  return {
    serviceName: (web && (tab.serviceName || siteOf(tab.url))) || '',
    url: origin,
    username: (web && tab.username) || '',
    password: (web && tab.password) || '',
  };
}

function AccountList({
  link,
  tabs,
  tab,
  deviceName,
  onLocked,
  onNew,
  onEdit,
  onSettings,
}: {
  link: DesktopLinkService;
  tabs: BrowserTabService;
  tab: ActiveTab | null;
  deviceName?: string;
  onLocked(): void;
  onNew(): void;
  onEdit(account: SiteAccount): void;
  onSettings(): void;
}) {
  const t = useT();
  const { notifySuccess, notifyError } = useNotifier();
  const [accounts, setAccounts] = useState<SiteAccount[]>([]);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SiteAccount[]>();
  /**
   * Doldurmadan önce onay bekleyen hesap (kod: doğrulama kodu): başka sitenin hesabı ya da şifrelenmemiş sayfa. Pencere
   * kapanırken de metni durur (open: false), kapanış geçişinde boş görünmesin.
   */
  const [pendingFill, setPendingFill] = useState<{ account: SiteAccount; code: boolean; notice: FillNotice; open: boolean }>();
  const site = tab && /^https?:/.test(tab.url) ? { url: tab.url, host: hostOf(tab.url), site: siteOf(tab.url) } : undefined;
  const pageUnsecured = Boolean(tab && isUnsecuredPage(tab.url));
  /** Doldurulacak giriş formu yazılanı başka bir siteye gönderiyorsa o site (inceleme bulgusu H14): doldurmadan önce sorulur. */
  const formSite = tab ? otherSiteOf(tab.url, tab.formTargets) : undefined;
  /**
   * Sitenin hesapları (masaüstü şifrelenmemiş sayfada işaretler: SiteAccount.unsecured). Doldururken beklenir: arama
   * sonucu liste gelmeden seçilse de sitenin hesabı mı diye ona bakılır; alınamazsa her arama sonucu sorar.
   */
  const siteAccounts = useRef<Promise<SiteAccount[]>>(Promise.resolve([]));

  useEffect(() => {
    if (!site) return;
    const request = link.siteAccounts(site.url);
    siteAccounts.current = request.catch(() => []);
    void request.then(setAccounts, () => notifyError(t('Bu sitenin hesapları alınamadı.')));
  }, [link, site?.url, notifyError]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Sorulacak bir şey varsa onayı açar ve true döner (fillNotice). */
  const askFirst = async (account: SiteAccount, code: boolean): Promise<boolean> => {
    const notice = fillNotice(
      account,
      { site: site?.site, unsecured: pageUnsecured, siteAccounts: await siteAccounts.current, ...(!code && formSite && { formSite }) },
      code,
    );
    if (notice) setPendingFill({ account, code, notice, open: true });
    return notice !== undefined;
  };

  useEffect(() => {
    if (!query.trim()) {
      setResults(undefined);
      return;
    }
    const timer = setTimeout(() => {
      void link.search(query).then(setResults, () => setResults([]));
    }, 200);
    return () => clearTimeout(timer);
  }, [link, query]);

  // Açılır pencere açılınca doğrudan yazılabilsin; sonuçlar değişince liste başından görünsün.
  // Gövdeler bilerek süslü parantezli: yeni Chromium'da scrollTo Promise döndürür, React onu temizleme sanıp çağırır.
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLElement>(null);
  useEffect(() => {
    searchRef.current?.focus();
  }, []);
  useEffect(() => {
    listRef.current?.scrollTo({ top: 0 });
  }, [results]);

  const fill = async (account: SiteAccount, confirmed = false) => {
    if (!confirmed && (await askFirst(account, false))) return;
    let credential: { username: string; password: string };
    try {
      credential = await link.credential(account.id);
    } catch {
      notifyError(t('Parola masaüstünden alınamadı.'));
      return;
    }
    // Onay o an yazılan içindir: çok adımlı girişin parola adımı kendiliğinden yazılmaz. Başka siteye gönderen forma
    // ancak onaylandıysa yazılır (onay formun hedefini de söyler; H14)
    const outcome = await tabs.fillLogin(credential.username, credential.password, confirmed ? undefined : account.id, { allowOtherSite: confirmed });
    if (outcome === 'dolduruldu') window.close();
    else notifyError(t(FILL_ERRORS[outcome]));
  };

  // Kod sayfasında (iki adımlı doğrulamanın ikinci adımı) kodu olan hesabın asıl düğmesi kodu doldurur
  const fillCode = async (account: SiteAccount, confirmed = false) => {
    if (!confirmed && (await askFirst(account, true))) return;
    let code: string;
    try {
      code = (await link.oneTimeCode(account.id)).code;
    } catch {
      notifyError(t('Doğrulama kodu masaüstünden alınamadı.'));
      return;
    }
    const outcome = await tabs.fillOneTimeCode(code);
    if (outcome === 'dolduruldu') window.close();
    else notifyError(t(CODE_FILL_ERRORS[outcome]));
  };

  // Kopyalamayı masaüstü yapar (inceleme bulgusu H6): parola eklentiye gelmez, masaüstü panoyu gizli işaretler ve süresi
  // dolunca, kilitte ve çıkışta siler. Önceki sürümdeki masaüstü bu isteği bilmez: o zaman eklenti kendisi kopyalar.
  const copyCode = async (account: SiteAccount, shown: string) => {
    try {
      if (!(await link.copy(account.id, 'kod'))) await navigator.clipboard.writeText(shown);
      notifySuccess(t('Doğrulama kodu kopyalandı'));
    } catch {
      notifyError(t('Doğrulama kodu kopyalanamadı.'));
    }
  };

  const copyPassword = async (account: SiteAccount) => {
    try {
      if (!(await link.copy(account.id, 'parola'))) await navigator.clipboard.writeText((await link.credential(account.id)).password);
      notifySuccess(t('Parola kopyalandı'));
    } catch {
      notifyError(t('Parola kopyalanamadı.'));
    }
  };

  const generateAndCopy = async () => {
    try {
      if (!(await link.generateAndCopy())) await navigator.clipboard.writeText(generatePassword({ ...DEFAULT_PASSWORD_OPTIONS, length: 20 }));
      notifySuccess(t('Yeni parola üretildi ve kopyalandı'));
    } catch {
      // Panoya yazılamazsa üretilen parola hiçbir yerde kalmaz: söylenir (inceleme bulgusu A18)
      notifyError(t('Parola panoya kopyalanamadı.'));
    }
  };

  const actions: Array<{ icon: IconName; label: string; run(): void }> = [
    {
      icon: 'uret',
      label: t('Parola üret'),
      run: () => void generateAndCopy(),
    },
    { icon: 'ekle', label: t('Parola ekle'), run: onNew },
    { icon: 'dizustu', label: t('Masaüstünde aç'), run: openDesktop },
  ];

  const shown = results ?? accounts;

  return (
    <>
      {/* Arama en üstte ve sabit: yazarken yeri değişmez, sonuçlar altında açılır */}
      <Box sx={{ flex: 'none', px: 2, pt: 2, pb: 1.25 }}>
        <SearchField value={query} onChange={setQuery} placeholder={t('Tüm kasada ara')} label={t('Tüm kasada ara')} height={44} inputRef={searchRef} />
      </Box>
      <Box
        component="main"
        ref={listRef}
        sx={{ flex: 1, minHeight: 0, overflowY: 'auto', px: 2, pt: 0.5, pb: 2, display: 'flex', flexDirection: 'column', gap: 1.75 }}
      >
        {!results && <BrowserPasswordManagerCard />}
        {results ? (
          <ListHeading
            icon="ara"
            title={t('Tüm kasada')}
            detail={results.length > 0 ? tCount(results.length, '{count} sonuç·tekil', '{count} sonuç') : undefined}
          />
        ) : (
          site?.host && <ListHeading icon="ag" title={site.host} detail={tCount(accounts.length, '{count} hesap·tekil', '{count} hesap')} />
        )}
        <Box component="ul" sx={{ m: 0, p: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 1 }}>
          {shown.map((account) => (
            <Box
              component="li"
              key={account.id}
              sx={{ display: 'flex', flexDirection: 'column', p: 1, pl: 1.25, borderRadius: '14px', bgcolor: colors.surface, border: `1px solid ${colors.border}` }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <ButtonBase
                  onClick={() => onEdit(account)}
                  aria-label={t('{name} kaydını düzenle', { name: account.title })}
                  sx={{ flex: 1, minWidth: 0, justifyContent: 'flex-start', gap: 1.25, borderRadius: '10px', textAlign: 'left' }}
                >
                  <RecordAvatar title={account.title} icon={account.icon} size="sm" />
                  <Box component="span" sx={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
                    <Box component="span" sx={{ fontSize: 14, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {account.username || account.title}
                    </Box>
                    <Box component="span" sx={{ fontSize: 12, color: colors.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {/* Bağlı sitenin hesabı kendi sitesiyle (CHROME_EKLENTISI.md 6.15) */}
                      {account.linkedSite && account.linkedSite !== account.title ? `${account.title} · ${account.linkedSite}` : account.title}
                    </Box>
                    {account.unsecured && (
                      <Box component="span" sx={{ fontSize: 12, color: colors.warningText }}>
                        {t('Şifrelenmemiş bağlantı')}
                      </Box>
                    )}
                  </Box>
                </ButtonBase>
                <GhostIconButton
                  icon="kopyala"
                  label={t('{name} parolasını kopyala', { name: account.title })}
                  onClick={() => void copyPassword(account)}
                  size={36}
                />
                {account.otp && tab?.oneTimeCode ? (
                  <Button variant="contained" size="small" onClick={() => void fillCode(account)} sx={{ height: 36, px: 1.5, borderRadius: '10px', fontSize: 13 }}>
                    {t('Kodu doldur')}
                  </Button>
                ) : (
                  <Button variant="contained" size="small" onClick={() => void fill(account)} sx={{ height: 36, px: 1.5, borderRadius: '10px', fontSize: 13 }}>
                    {t('Doldur')}
                  </Button>
                )}
              </Box>
              {account.otp && <AccountCode link={link} account={account} onCopy={(code) => void copyCode(account, code)} />}
            </Box>
          ))}
        </Box>
        {shown.length === 0 && (
          <Box component="p" sx={{ ...text.muted, fontSize: 14 }}>
            {results ? t('Sonuç yok.') : site ? t('Bu site için kayıtlı hesap yok.') : t('Bu sekmede site yok; kasada arayabilirsin.')}
          </Box>
        )}
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 1 }}>
          {actions.map((action) => (
            <ButtonBase
              key={action.label}
              onClick={action.run}
              sx={{ height: 72, flexDirection: 'column', gap: 1, borderRadius: '14px', border: `1px solid ${colors.border}`, bgcolor: colors.surface, color: colors.text, fontSize: 12, fontWeight: 700 }}
            >
              <Icon name={action.icon} color={colors.primaryText} />
              {action.label}
            </ButtonBase>
          ))}
        </Box>
      </Box>
      <Box
        component="footer"
        sx={{ height: 56, flex: 'none', boxSizing: 'border-box', pl: 2, pr: 1, borderTop: `1px solid ${colors.border}`, display: 'flex', alignItems: 'center', gap: 1 }}
      >
        <Box component="span" sx={{ flex: 1, minWidth: 0, fontSize: 13, color: colors.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {deviceName ? t('Kasa açık · {device}', { device: deviceName }) : t('Kasa açık')}
        </Box>
        <GhostIconButton icon="ayarlar" label={t('Ayarlar')} onClick={onSettings} size={36} />
        <Button
          variant="text"
          size="small"
          sx={{ color: colors.text }}
          onClick={() => void link.lock().then(onLocked, () => notifyError(t('Kasa kilitlenemedi.')))}
        >
          <Icon name="kilit" size={16} />
          {t('Kilitle')}
        </Button>
      </Box>
      <ConfirmDialog
        open={pendingFill?.open === true}
        title={pendingFill?.notice.title ?? ''}
        message={pendingFill?.notice.message ?? ''}
        confirmLabel={t('Yine de doldur')}
        onConfirm={() => {
          if (!pendingFill?.open) return;
          setPendingFill({ ...pendingFill, open: false });
          void (pendingFill.code ? fillCode : fill)(pendingFill.account, true);
        }}
        onClose={() => setPendingFill((pending) => pending && { ...pending, open: false })}
      />
    </>
  );
}

/**
 * Tarayıcının kendi parola yöneticisi açıkken alan içi listenin üstüne kendi öneri listesini, girişten sonra kendi
 * kaydetme sorusunu açar. Kart onu kapatmayı önerir; kapatınca Chrome'a önceden kaydedilmiş parolaları anlatır
 * (Chrome onları önermeye devam eder). Kullanıcı kapatınca bir daha gösterilmez; ayar Ayarlar'da kalır.
 */
function BrowserPasswordManagerCard() {
  const t = useT();
  const service = useMemo(() => getBrowserAutofillSettingsService(), []);
  const { notifyError, notifyInfo } = useNotifier();
  const [status, setStatus] = useState<BrowserAutofillSettingsStatus | null>(null);

  useEffect(() => {
    void service.status().then(setStatus, () => setStatus(null));
  }, [service]);

  if (!status || status.dismissed) return null;
  const state = status.features.parolalar;

  const dismiss = () => {
    if (state !== 'kapali') notifyInfo(t("İstediğin zaman alttaki Ayarlar'dan kapatabilirsin."));
    setStatus({ ...status, dismissed: true });
    void service.dismiss();
  };
  const turnOff = () => {
    void service.turnOff('parolalar').then((next) => {
      if (next === 'kilitli') notifyError(t(LOCKED_SETTING));
      setStatus({ ...status, features: { ...status.features, parolalar: next } });
    });
  };

  const card =
    state === 'kapali'
      ? {
          title: t('Tarayıcının parola yöneticisi kapalı'),
          body: t(
            "Tarayıcı artık parola kaydetmeyi sormaz. Ona önceden kaydettiğin parolalar varsa onları önermeye devam eder: Codeyzer Pass'te olduklarını kontrol edip tarayıcıdan silebilirsin.",
          ),
          primary: { label: t('Tarayıcının parolaları'), run: () => void service.openSaved() },
          secondary: { label: t('Tamam'), run: dismiss },
        }
      : state === 'kilitli'
        ? {
            title: t('Tarayıcının parola yöneticisi açık'),
            body: t('Başka bir eklenti ya da kuruluş ilkesi onu açık tutuyor; Codeyzer Pass kapatamıyor.'),
            secondary: { label: t('Tamam'), run: dismiss },
          }
        : {
            title: t('Tarayıcı da parola öneriyor'),
            body: t(
              "Tarayıcının kendi parola listesi ve kaydetme sorusu Codeyzer Pass'inkilerle üst üste çıkıyor. Kapatırsan parolaları sadece Codeyzer Pass önerir ve kaydeder.",
            ),
            primary: { label: t('Tarayıcınınkini kapat'), run: turnOff },
            secondary: { label: t('Şimdi değil'), run: dismiss },
          };

  return (
    <Box
      component="section"
      aria-label={card.title}
      sx={{ display: 'flex', gap: 1.25, p: 1.5, borderRadius: '14px', bgcolor: colors.surface, border: `1px solid ${colors.border}` }}
    >
      <Icon name="anahtar" size={18} color={colors.primaryText} style={{ marginTop: 1, flex: 'none' }} />
      <Box sx={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.75 }}>
        <Box component="h2" sx={{ m: 0, fontSize: 14, fontWeight: 700, lineHeight: '20px' }}>
          {card.title}
        </Box>
        <Box component="p" sx={{ m: 0, fontSize: 13, lineHeight: '19px', color: colors.muted }}>
          {card.body}
        </Box>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 0.5 }}>
          {card.primary && (
            <Button variant="contained" size="small" onClick={card.primary.run} sx={{ height: 34, px: 1.5, borderRadius: '10px', fontSize: 13 }}>
              {card.primary.label}
            </Button>
          )}
          <Button variant="text" size="small" onClick={card.secondary.run} sx={{ height: 34, px: 1.25, borderRadius: '10px', fontSize: 13, color: colors.text }}>
            {card.secondary.label}
          </Button>
        </Box>
      </Box>
    </Box>
  );
}

const LOCKED_SETTING: MsgId = 'Tarayıcı bu ayarı değiştirmeye izin vermedi: başka bir eklenti ya da kuruluş ilkesi yönetiyor.';

/** Ayarlardaki anahtarların metinleri: açıkken neyin üst üste çıktığı, kapalıyken neyin kaybedildiği. */
const FEATURE_TEXT: Record<BrowserFeature, { title: MsgId; on: MsgId; off: MsgId }> = {
  parolalar: {
    title: 'Tarayıcının parola yöneticisi',
    on: "Açık: tarayıcı da parola öneriyor ve girişten sonra kaydetmeyi soruyor; Codeyzer Pass'in listesi ve sorusuyla üst üste çıkar.",
    off: 'Kapalı: tarayıcı parola kaydetmeyi sormaz, parolaları Codeyzer Pass kaydeder. Tarayıcıya önceden kaydettiğin parolaları tarayıcı önermeye devam eder.',
  },
  'form-gecmisi': {
    title: 'Tarayıcının form geçmişi ve adresleri',
    on: "Açık: tarayıcı kutulara daha önce yazdıklarını öneriyor; kullanıcı adı kutusunda Codeyzer Pass'in listesiyle üst üste çıkar.",
    off: 'Kapalı: tarayıcı daha önce yazdıklarını önermez. Bu tarayıcıda tek ayar olduğu için adres ve telefon da doldurmaz; Codeyzer Pass adres doldurmuyor.',
  },
};

/** Açılır pencerenin ayarları: tarayıcının kendi doldurma özellikleri (kart kapatılsa da buradan değişir). */
function PopupSettings({ onDone }: { onDone(): void }) {
  const t = useT();
  const service = useMemo(() => getBrowserAutofillSettingsService(), []);
  const { notifyError } = useNotifier();
  const [features, setFeatures] = useState<Record<BrowserFeature, BrowserFeatureState>>();

  useEffect(() => {
    const unknown = { parolalar: 'bilinmiyor', 'form-gecmisi': 'bilinmiyor' } as const;
    void service.status().then((status) => setFeatures(status?.features ?? unknown), () => setFeatures(unknown));
  }, [service]);

  const toggle = (feature: BrowserFeature, next: boolean) => {
    // turnOff izni ister: dokunuşun içinde, öncesinde bir şey beklemeden çağrılır
    void (next ? service.turnOn(feature) : service.turnOff(feature)).then((result) => {
      setFeatures((current) => current && { ...current, [feature]: result });
      // Açılamadıysa (kapalı kaldı) ayarı başka bir eklenti ya da kuruluş ilkesi denetliyor
      if (result === 'kilitli' || (next && result === 'kapali')) notifyError(t(LOCKED_SETTING));
    });
  };

  return (
    <Box component="main" sx={{ flex: 1, minHeight: 0, overflowY: 'auto', p: 2, display: 'flex', flexDirection: 'column', gap: 1.75 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <GhostIconButton icon="geri" label={t('Geri')} onClick={onDone} size={36} />
        <Box component="h1" sx={{ m: 0, fontSize: 17, fontWeight: 800 }}>
          {t('Ayarlar')}
        </Box>
      </Box>
      {features &&
        (Object.keys(FEATURE_TEXT) as BrowserFeature[]).map((feature) => {
          const state = features[feature];
          // İzin bilinmiyorsa tarayıcının varsayılanı: açık
          const on = state !== 'kapali';
          const feat = FEATURE_TEXT[feature];
          const text = { title: t(feat.title), on: t(feat.on), off: t(feat.off) };
          return (
            <Box
              key={feature}
              component="section"
              aria-label={text.title}
              sx={{ display: 'flex', flexDirection: 'column', gap: 1, p: 1.5, borderRadius: '14px', bgcolor: colors.surface, border: `1px solid ${colors.border}` }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <Box component="h2" sx={{ flex: 1, m: 0, fontSize: 14, fontWeight: 700, lineHeight: '20px' }}>
                  {text.title}
                </Box>
                {state !== 'kilitli' && <ToggleSwitch checked={on} onChange={(next) => toggle(feature, next)} label={text.title} />}
              </Box>
              <Box component="p" sx={{ m: 0, fontSize: 13, lineHeight: '19px', color: colors.muted }}>
                {state === 'kilitli' ? t('Başka bir eklenti ya da kuruluş ilkesi yönetiyor; Codeyzer Pass değiştiremiyor.') : on ? text.on : text.off}
              </Box>
              {feature === 'parolalar' && state === 'kapali' && (
                <Button variant="text" size="small" onClick={() => void service.openSaved()} sx={{ alignSelf: 'flex-start', height: 32, px: 1, ml: -1, borderRadius: '10px', fontSize: 13 }}>
                  {t('Tarayıcıda kayıtlı parolalar')}
                </Button>
              )}
            </Box>
          );
        })}
    </Box>
  );
}

/** Listenin başlığı: sitenin hesapları ya da kasadaki arama sonuçları. */
function ListHeading({ icon, title, detail }: { icon: IconName; title: string; detail?: string }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
      <Icon name={icon} size={18} color={colors.muted} />
      <Box component="span" sx={{ fontSize: 14, fontWeight: 700 }}>
        {title}
      </Box>
      {detail && (
        <Box component="span" sx={{ fontSize: 13, color: colors.muted }}>
          · {detail}
        </Box>
      )}
    </Box>
  );
}

/** Eklentide kayıt ekleme ve düzenleme; değişiklik masaüstündeki kasaya yazılır ve diğer cihazlara eşitlenir. */
function RecordForm({
  link,
  accountId,
  initial,
  pageUrl,
  onDone,
}: {
  link: DesktopLinkService;
  accountId?: string;
  initial: EditableRecord;
  /** Açık sekmenin adresi: kayıt aynı sitedeyse sayfanın simgesi de gider (Chrome'un önbelleğinden). */
  pageUrl?: string;
  onDone(): void;
}) {
  const t = useT();
  const { notifySuccess, notifyError } = useNotifier();
  const [values, setValues] = useState<EditableRecord>(initial);
  // Sayfadan alınan parola da baştan gizli: açılır pencere ekrana bakana göstermesin (incelemenin önerisi)
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const title = values.serviceName || hostOf(values.url) || t('Kayıt');
  const named = Boolean(values.serviceName.trim() || values.url.trim());
  // Doğrulama kodu ya da geçiş anahtarı olan kayıtta parola boş kalabilir (masaüstü bildirir; inceleme bulgusu A10)
  const secret = Boolean(values.password || initial.otherSecret);
  const canSave = named && secret && !busy;
  // "Kaydet" pasifken sebebi
  const missing = !named
    ? secret
      ? t('Kaydetmek için site adı ya da web adresi gir.')
      : t('Kaydetmek için site adı ya da web adresi ve parola gir.')
    : !secret
      ? t('Kaydetmek için parola gir.')
      : '';

  const set = (name: keyof EditableRecord) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setValues((current) => ({ ...current, [name]: event.target.value }));

  const run = useCallback(
    async (work: () => Promise<unknown>, success: string, failure: string) => {
      setBusy(true);
      try {
        await work();
        notifySuccess(success);
        onDone();
      } catch (error) {
        notifyError(messageOf(error, failure));
        setBusy(false);
      }
    },
    [notifySuccess, notifyError, onDone]
  );

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    void run(
      async () => {
        const icon = pageUrl && siteOf(pageUrl) === siteOf(values.url) ? await pageIcon(pageUrl) : undefined;
        // Gizli alan bilgisi masaüstünden gelir, geri gönderilmez
        const { otherSecret: _, ...record } = values;
        return link.save({ ...record, ...(icon && { icon }) }, accountId);
      },
      accountId ? t('Kayıt güncellendi') : t('Kayıt eklendi'),
      t('Kayıt kaydedilemedi.')
    );
  };

  return (
    <Box component="form" onSubmit={save} sx={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <Box component="main" sx={{ flex: 1, minHeight: 0, overflowY: 'auto', p: 2, display: 'flex', flexDirection: 'column', gap: 1.75 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <GhostIconButton icon="geri" label={t('Geri')} onClick={onDone} size={36} />
          <Box component="h1" sx={{ m: 0, fontSize: 17, fontWeight: 800 }}>
            {accountId ? t('Kaydı düzenle') : t('Yeni kayıt')}
          </Box>
        </Box>
        <Field label={t('Site ya da uygulama adı')} value={values.serviceName} onChange={set('serviceName')} placeholder={t('ör. Trendyol')} autoFocus={!accountId && !values.serviceName} />
        <Field label={t('Web adresi')} value={values.url} onChange={set('url')} placeholder={t('ör. trendyol.com')} inputProps={{ spellCheck: false }} />
        <Field
          label={t('Kullanıcı adı')}
          value={values.username}
          onChange={set('username')}
          placeholder={t('ör. deniz@ornek.com')}
          inputProps={{ autoComplete: 'off', spellCheck: false }}
        />
        <Field
          label={t('Parola')}
          value={values.password}
          onChange={set('password')}
          type={showPassword ? 'text' : 'password'}
          mono
          inputProps={{ autoComplete: 'new-password', spellCheck: false }}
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
                onClick={() => {
                  setValues((current) => ({ ...current, password: generatePassword({ ...DEFAULT_PASSWORD_OPTIONS, length: 20 }) }));
                  setShowPassword(true);
                }}
                sx={{ px: 1.75, borderRadius: '12px', color: colors.primaryText, fontSize: 14 }}
              >
                {t('Üret')}
              </Button>
            </>
          }
        />
        {values.password && <StrengthBars password={values.password} />}
        {initial.otherSecret && !values.password && (
          <Box component="p" sx={{ m: 0, mt: -0.5, fontSize: 13, lineHeight: '18px', color: colors.muted }}>
            {t('Bu kaydın doğrulama kodu ya da geçiş anahtarı var: parola boş kalabilir.')}
          </Box>
        )}
        {missing && (
          <Box component="p" id="eklenti-kayit-eksik" sx={{ m: 0, mt: 'auto', fontSize: 13, lineHeight: '18px', color: colors.muted }}>
            {missing}
          </Box>
        )}
      </Box>
      <Box
        component="footer"
        sx={{ flex: 'none', p: 2, pt: 1.5, borderTop: `1px solid ${colors.border}`, display: 'flex', gap: 1 }}
      >
        {accountId && (
          <Button variant="outlined" color="error" onClick={() => setConfirmDelete(true)} disabled={busy}>
            {t('Sil')}
          </Button>
        )}
        <Button
          type="submit"
          variant="contained"
          disabled={!canSave}
          aria-describedby={missing ? 'eklenti-kayit-eksik' : undefined}
          sx={{ flex: 1 }}
        >
          {t('Kaydet')}
        </Button>
      </Box>
      {accountId && (
        <ConfirmDialog
          open={confirmDelete}
          title={t('{name} silinsin mi?', { name: title })}
          message={t("Kayıt bütün cihazlarından silinir. 30 gün içinde bilgisayardaki uygulamada Son silinenler'den geri alabilirsin.")}
          confirmLabel={t('Kaydı sil')}
          onConfirm={() => {
            setConfirmDelete(false);
            void run(() => link.remove(accountId), t('Kayıt silindi'), t('Kayıt silinemedi.'));
          }}
          onClose={() => setConfirmDelete(false)}
        />
      )}
    </Box>
  );
}
