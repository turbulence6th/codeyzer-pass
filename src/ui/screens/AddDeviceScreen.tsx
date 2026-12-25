import React, { useCallback, useEffect, useState } from 'react';
import { Box, Button, ButtonBase } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { addDeviceFlow, showsInviteQr, type NewDeviceKind } from '../../app/addDeviceFlow';
import { messageOf } from '../../app/errorMessages';
import { useAppState, useRun, useVault } from '../AppContext';
import { BackLink, GhostIconButton, Notice } from '../components/Controls';
import { Icon, IconName } from '../components/Icon';
import { Pill } from '../components/Pill';
import { QrCode } from '../components/QrCode';
import { QrScanBox, useScanSupported } from '../components/QrScan';
import { Screen } from '../components/Screen';
import { countdown, isDesktopPlatform, spacedCode } from '../format';
import { useIsDesktop, useNow } from '../hooks';
import { radius, text } from '../theme/styles';
import { accent, colors, fonts } from '../theme/tokens';
import type { MsgId } from '../../i18n';
import { useLocale, useT } from '../i18n';
import { downloadPageUrl, SITE_HOST } from '../links';
import useNotifier from '../../hooks/useNotifier';

// qr: yalnız bu cihazın QR'ı gösterilirken (bilgisayarın kodunu okurken kod bu ekranda değil)
const TIPS: Array<{ icon: IconName; text: MsgId; qr?: boolean }> = [
  { icon: 'wifi', text: 'İki cihaz aynı Wi-Fi ağında olsun.' },
  { icon: 'kilit', text: 'Kod tek kullanımlıktır; ekranı kimseye gösterme.', qr: true },
];

/**
 * Öbür cihazda Codeyzer Pass yoksa nereden kurulur (ARAYUZ_KURALLARI.md 5.13): sitenin indirme bölümü. Adrese dokununca
 * sistemin tarayıcısında açılır; kopyalama gizli değildir (kullanıcı adı gibi: iPhone'da Evrensel Pano'yla Mac'e geçer).
 * Telefondan bilgisayara, bilgisayardan telefona aynı satır: indirme bölümü her platformu gösterir.
 */
function InstallTip() {
  const t = useT();
  const app = useVault();
  const run = useRun();
  const locale = useLocale();
  const { notifySuccess } = useNotifier();
  const copy = () =>
    void run(async () => {
      await app.copy(downloadPageUrl(locale), 'username');
      notifySuccess(t('Bağlantı kopyalandı'));
    });
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, fontSize: 14, lineHeight: '20px', color: colors.muted, bgcolor: colors.surface, border: `1px solid ${colors.border}`, borderRadius: radius('card', 12), pl: 1.5, pr: 0.5, py: 0.5 }}>
      <Icon name="indir" color={colors.primaryText} style={{ flex: 'none' }} />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        {t('Diğer cihazında Codeyzer Pass yoksa buradan kur:')}{' '}
        <Box
          component="a"
          href={downloadPageUrl(locale)}
          target="_blank"
          rel="noopener noreferrer"
          sx={{ color: colors.primaryText, fontWeight: 700, textDecoration: 'none', whiteSpace: 'nowrap' }}
        >
          {SITE_HOST}
        </Box>
      </Box>
      <GhostIconButton icon="kopyala" label={t('Bağlantıyı kopyala')} onClick={copy} size={40} />
    </Box>
  );
}

const KINDS: Array<{ kind: NewDeviceKind; icon: IconName; title: MsgId; hint: MsgId }> = [
  { kind: 'computer', icon: 'dizustu', title: 'Bilgisayar', hint: 'Windows, Mac ya da Linux' },
  { kind: 'mobile', icon: 'telefon', title: 'Telefon ya da tablet', hint: 'iPhone, iPad ya da Android' },
];

/** Hangi cihaz ekleniyor: iki büyük seçenek (ARAYUZ_KURALLARI.md 5.13 › Hangi cihaz). */
function KindChoice({ onChoose }: { onChoose(kind: NewDeviceKind): void }) {
  const t = useT();
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      {KINDS.map((option) => (
        <ButtonBase
          key={option.kind}
          onClick={() => onChoose(option.kind)}
          sx={{
            justifyContent: 'flex-start',
            textAlign: 'left',
            gap: 1.75,
            p: 2,
            borderRadius: radius('card', 16),
            bgcolor: colors.surface,
            border: `1px solid ${colors.border}`,
            '&:hover': { bgcolor: colors.elevated },
            '&.Mui-focusVisible': { outline: `2px solid ${accent.ring}` },
          }}
        >
          <Box
            component="span"
            sx={{ flex: 'none', width: 48, height: 48, borderRadius: radius('small', 14), bgcolor: colors.primaryTint, color: colors.primaryText, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name={option.icon} size={26} strokeWidth={1.6} />
          </Box>
          <Box component="span" sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
            <Box component="span" sx={{ fontSize: 17, lineHeight: '24px', fontWeight: 700, color: colors.text }}>
              {t(option.title)}
            </Box>
            <Box component="span" sx={{ fontSize: 14, lineHeight: '20px', color: colors.muted }}>
              {t(option.hint)}
            </Box>
          </Box>
          <Icon name="ileri" color={colors.muted} />
        </ButtonBase>
      ))}
    </Box>
  );
}

/** Seçilen tür ve geri dönüş: akış sürerken (kod okundu, onay, eklendi) görünmez. */
function ChosenKind({ kind, onChange }: { kind: NewDeviceKind; onChange(): void }) {
  const t = useT();
  const option = KINDS.find((entry) => entry.kind === kind)!;
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, pl: 1.5, pr: 0.5, py: 0.5, borderRadius: radius('control', 12), bgcolor: colors.surface, border: `1px solid ${colors.border}` }}>
      <Icon name={option.icon} color={colors.primaryText} />
      <Box component="span" sx={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 700 }}>
        {t(option.title)}
      </Box>
      <Button variant="text" size="small" onClick={onChange}>
        {t('Değiştir')}
      </Button>
    </Box>
  );
}

/** Numaralı adımlar; kurulum satırı (5.13) ilk adımın, yani kurmanın altında durur. */
function Steps({ steps }: { steps: string[] }) {
  return (
    <Box component="ol" sx={{ m: 0, p: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      {steps.map((step, index) => (
        <Box component="li" key={index} sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'flex-start' }}>
            <Box
              component="span"
              aria-hidden
              sx={{ flex: 'none', width: 28, height: 28, borderRadius: 999, bgcolor: colors.primaryTint, color: colors.primaryText, fontSize: 14, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              {index + 1}
            </Box>
            <Box component="span" sx={{ ...text.body, pt: '3px' }}>
              {step}
            </Box>
          </Box>
          {index === 0 && <InstallTip />}
        </Box>
      ))}
    </Box>
  );
}

/**
 * Yeni cihaz ekle. Ekran önce hangi cihazın eklendiğini sorar (addDeviceFlow); seçim yalnız gösterilen akışı belirler:
 *  · Telefon ya da tablet: bu cihaz QR gösterir, yeni cihaz okur. Davet (kimlik sorusu ve kodun süresi) seçimle açılır.
 *    Yeni cihazın isteği gelince onay ekranı (PairingConfirmDialog) açılır.
 *  · Bilgisayar, bu cihaz QR okuyabiliyorsa: ters yön, yeni bilgisayarın ekranındaki kod buradan okutulur (kimlik okutunca
 *    sorulur, addDeviceFromCode); onay önce bilgisayarda verilir. Güvenlik kodu bilgisayar bu cihazı bulup selam verince
 *    çıkar (inceleme bulgusu H19).
 *  · Bilgisayar, bu cihaz QR okuyamıyorsa (bilgisayar): iki bilgisayar telefonsuz eşleşemez (AGENTS.md 1.5), yeni bilgisayar
 *    telefondan eklenir; kasada telefon yoksa önce o eklenir.
 */
export function AddDeviceScreen() {
  const t = useT();
  const app = useVault();
  const { pairing, devices } = useAppState();
  const run = useRun();
  const navigate = useNavigate();
  const now = useNow();
  const desktop = useIsDesktop();
  const canScan = useScanSupported();
  const [choice, setChoice] = useState<NewDeviceKind>();
  const [scanning, setScanning] = useState(false);
  // Davet açılamadı: kimlik doğrulanmadı ya da ağ hazır değil (inceleme bulgusu H1); sebep ve yeniden deneme gösterilir
  const [failure, setFailure] = useState<string>();
  const invite = pairing?.role === 'inviter' ? pairing : undefined;
  const hasMobilePeer = devices.some((device) => !device.isSelf && !isDesktopPlatform(device.info.platform));
  const flow = choice && canScan !== undefined ? addDeviceFlow({ choice, canScan, hasMobilePeer }) : undefined;
  const opensInvite = showsInviteQr(flow);
  // Akış sürüyor: seçim değiştirilemez, adımlar yerine aşama gösterilir
  const inProgress = invite?.stage === 'scanned' || invite?.stage === 'confirm' || invite?.stage === 'done';

  const start = useCallback(async () => {
    setFailure(undefined);
    try {
      await app.startInvite();
    } catch (error) {
      setFailure(messageOf(error));
    }
  }, [app]);

  // QR yalnız telefon ya da tablet seçilince açılır: kodun süresi seçim ekranında boşa gitmez
  useEffect(() => {
    if (!opensInvite) return;
    void start();
    return () => app.closePairing();
  }, [app, opensInvite, start]);

  // Ekrandan çıkılınca okunan bilgisayarın daveti de kapanır
  useEffect(() => () => app.closePairing(), [app]);

  const choose = (kind: NewDeviceKind | undefined) => {
    app.closePairing();
    setScanning(false);
    setFailure(undefined);
    setChoice(kind);
  };

  return (
    <Screen gap={2.75} maxWidth={440}>
      <BackLink to="/cihazlar" label={t('Cihazlar')} />
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
        <Box component="h1" sx={{ ...text.title1, fontSize: 26, lineHeight: '32px' }}>
          {t('Yeni cihaz ekle')}
        </Box>
        {!choice && (
          <Box component="p" sx={text.muted}>
            {t('Hangi cihazı ekliyorsun?')}
          </Box>
        )}
      </Box>

      {!choice && <KindChoice onChoose={choose} />}
      {choice && !inProgress && <ChosenKind kind={choice} onChange={() => choose(undefined)} />}

      {flow?.kind === 'showQr' && invite?.stage !== 'done' && (
        <>
          <Box component="p" sx={text.muted}>
            {t("Yeni cihazda Codeyzer Pass'i aç, “Diğer cihazımdan bağlan”a dokun ve bu kodu okut.")}
          </Box>
          {/* Öbür cihazda uygulama yoksa QR'dan önce gerekir: kaydırmadan görünsün */}
          <InstallTip />
        </>
      )}

      {flow?.kind === 'scanComputer' && !inProgress && !scanning && (
        <>
          <Steps
            steps={[
              t("Bilgisayarına Codeyzer Pass'i kur."),
              t('Bilgisayarda “Diğer cihazımdan bağlan”a, sonra “QR kodunu göster”e tıkla.'),
              t("Bilgisayarın ekranındaki kodu aşağıdaki düğmeyle okut: kamera uygulamasıyla değil, Codeyzer Pass'in içinden."),
            ]}
          />
          {invite?.stage === 'failed' && <Notice>{invite.message}</Notice>}
          <Button variant="contained" size="large" onClick={() => setScanning(true)}>
            <Icon name="kamera" />
            {t('Bilgisayarın ekranındaki kodu okut')}
          </Button>
        </>
      )}

      {flow?.kind === 'scanComputer' && scanning && (
        <QrScanBox
          hint={t('Yeni bilgisayarın ekranındaki kodu çerçeveye getir.')}
          onResult={(value) => {
            setScanning(false);
            void run(() => app.addDeviceFromCode(value));
          }}
          onCancel={() => setScanning(false)}
        />
      )}

      {flow?.kind === 'phoneNeeded' && (
        <>
          <Box component="p" sx={text.muted}>
            {t('Bu cihaz kod okuyamadığı için yeni bilgisayarı doğrudan ekleyemez; iki bilgisayar telefonsuz eşleşmez. Yeni bilgisayarı, bu kasaya ekli telefonundan ekle:')}
          </Box>
          <Steps
            steps={[
              t("Yeni bilgisayara Codeyzer Pass'i kur."),
              t('Orada “Diğer cihazımdan bağlan”a, sonra “QR kodunu göster”e tıkla.'),
              t("Telefonundaki Codeyzer Pass'te Cihazlar › Yeni cihaz ekle'ye dokun, “Bilgisayar”ı seç ve kodu okut."),
            ]}
          />
          {flow.addPhoneFirst && (
            <Notice
              tone="neutral"
              icon="bilgi"
              actions={
                <Button variant="outlined" size="small" onClick={() => choose('mobile')}>
                  {t('Önce telefonu ekle')}
                </Button>
              }
            >
              {t('Kasanda henüz telefon yok. Önce telefonunu ekle, sonra yeni bilgisayarı ondan eklersin.')}
            </Notice>
          )}
        </>
      )}

      {opensInvite && failure && !invite && (
        <>
          <Notice>{failure}</Notice>
          <Button variant="outlined" onClick={() => void start()}>
            <Icon name="yenile" size={18} />
            {t('Tekrar dene')}
          </Button>
        </>
      )}

      {opensInvite && invite?.stage === 'waiting' && (
        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.75 }}>
          {/* Büyük çizilir: odağı zayıf kamera da uzaktan okusun */}
          <QrCode value={invite.qr} size={desktop ? 340 : 288} label={t('Eşleştirme QR kodu')} />
          <Pill tone="neutral" icon="saat" align="center">
            {t('Kod {time} sonra geçersiz olur', { time: countdown(invite.expiresAt - now) })}
          </Pill>
        </Box>
      )}

      {invite?.stage === 'scanned' && (
        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.25, py: 2, textAlign: 'center' }}>
          <Box
            component="span"
            sx={{ width: 64, height: 64, borderRadius: radius('card', 18), bgcolor: colors.surface, border: `1px solid ${colors.border}`, color: colors.primaryText, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="dizustu" size={30} strokeWidth={1.6} />
          </Box>
          <Box component="p" sx={text.title2}>
            {invite.joiner.name}
          </Box>
          {/* Kod yeni cihazın selamıyla gelir (inceleme bulgusu H19): o zamana kadar kod yerine ne beklendiği yazar */}
          {invite.code ? (
            <>
              <Box component="p" sx={{ ...text.body, mt: 1.5 }}>
                {t('{device} ekranında da bu kodu görmelisin. Önce orada onayla, sonra bu cihaz da onay isteyecek:', { device: invite.joiner.name })}
              </Box>
              <Box sx={{ fontFamily: fonts.mono, fontVariantLigatures: 'none', fontSize: 40, fontWeight: 600, letterSpacing: '0.08em' }}>{spacedCode(invite.code)}</Box>
            </>
          ) : (
            <Box component="p" sx={{ ...text.body, mt: 1.5 }}>
              {t('Kod okundu. {device} bu cihazı aynı ağda bulunca iki ekranda da aynı güvenlik kodu çıkar.', { device: invite.joiner.name })}
            </Box>
          )}
          <Pill tone="neutral" icon="saat" align="center">
            {t('Kod {time} sonra geçersiz olur', { time: countdown(invite.expiresAt - now) })}
          </Pill>
        </Box>
      )}

      {invite?.stage === 'confirm' && (
        <Notice tone="neutral" icon="bilgi">
          {t('{device} bağlanmak istiyor. Açılan ekranda güvenlik kodunu karşılaştır.', { device: invite.joiner.name })}
        </Notice>
      )}

      {invite?.stage === 'done' && (
        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5, py: 3, textAlign: 'center' }}>
          <Box
            component="span"
            sx={{ width: 64, height: 64, borderRadius: 999, bgcolor: colors.successTint, color: colors.success, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="onay" size={32} strokeWidth={2.4} />
          </Box>
          <Box component="p" sx={text.title2}>
            {t('{device} eklendi', { device: invite.joiner.name })}
          </Box>
          <Box component="p" sx={text.muted}>
            {/* Yeni cihaz bilgisayarsa (duyurduğu tür) asıl getirisi Chrome'da doldurmak: eklentiyi orada kurmak (5.13) */}
            {isDesktopPlatform(invite.joiner.platform)
              ? t("Kasa yeni cihaza gönderildi. Bundan sonra aynı ağdayken kendiliğinden eşitlenirler. Bilgisayarda Chrome'da doldurmak için orada eklentiyi kur.")
              : t('Kasa yeni cihaza gönderildi. Bundan sonra aynı ağdayken kendiliğinden eşitlenirler.')}
          </Box>
          <Button variant="contained" onClick={() => navigate('/cihazlar')} sx={{ mt: 1 }}>
            {t('Cihazlara dön')}
          </Button>
        </Box>
      )}

      {opensInvite && invite?.stage === 'failed' && (
        <>
          <Notice>{invite.message}</Notice>
          <Button variant="outlined" onClick={() => void start()}>
            <Icon name="yenile" size={18} />
            {t('Yeni kod oluştur')}
          </Button>
        </>
      )}

      {flow && flow.kind !== 'phoneNeeded' && !scanning && invite?.stage !== 'done' && (
        <Box component="ul" sx={{ m: 0, p: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          {TIPS.filter((tip) => opensInvite || !tip.qr).map((tip) => (
            <Box component="li" key={tip.icon} sx={{ display: 'flex', gap: 1.5, fontSize: 14, lineHeight: '20px', color: colors.muted }}>
              <Icon name={tip.icon} color={colors.primaryText} />
              {t(tip.text)}
            </Box>
          ))}
        </Box>
      )}

      {((opensInvite && invite?.stage === 'waiting') || invite?.stage === 'scanned') && (
        <Box
          aria-live="polite"
          sx={{ mt: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1.25, height: 54, borderRadius: radius('control', 14), bgcolor: colors.surface, border: `1px solid ${colors.border}`, fontSize: 15, fontWeight: 700 }}
        >
          <Box
            component="span"
            sx={{
              width: 10,
              height: 10,
              borderRadius: 999,
              bgcolor: colors.primaryText,
              animation: 'nabiz 1.4s ease-in-out infinite',
              '@keyframes nabiz': { '0%, 100%': { opacity: 0.35 }, '50%': { opacity: 1 } },
              '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
            }}
          />
          {invite.stage === 'waiting'
            ? t('Yeni cihaz bekleniyor…')
            : invite.code
              ? t('{device} onayı bekleniyor…', { device: invite.joiner.name })
              : t('{device} bu cihazı arıyor…', { device: invite.joiner.name })}
        </Box>
      )}
    </Screen>
  );
}
