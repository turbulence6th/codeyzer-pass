import React, { useEffect, useLayoutEffect, useState } from 'react';
import { Box, Button, ButtonBase, Popover } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { useNavigate, useParams } from 'react-router-dom';
import { HybridLogicalClock } from '../../core';
import { androidAppsOf } from '../../types/Parola';
import type { PasskeyInfo, RecordSummary } from '../../app/recordSummary';
import { peerHas, reachOf, ReachState, waitsInCloud } from '../../app/reach';
import { waitingHint } from '../components/PeerStatus';
import { changePasswordAction, hostOf, passwordWarning, recordTitle, sortRecords, warningAction } from '../../app/recordView';
import { recordIcon } from '../../app/siteIcons';
import { useAppState, useCopy, useCopyField, useRun, useVault } from '../AppContext';
import { ActionMenu, ActionMenuItem, MoreButton } from '../components/ActionMenu';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ConflictNotice } from '../components/ConflictNotice';
import { BackLink, GhostIconButton } from '../components/Controls';
import { Icon } from '../components/Icon';
import { Pill } from '../components/Pill';
import { OtpCode } from '../components/OtpCode';
import { PasswordText } from '../components/PasswordText';
import { RecordAvatar } from '../components/RecordAvatar';
import { Screen } from '../components/Screen';
import { StrengthBars } from '../components/StrengthBars';
import { isDesktopPlatform, momentLabel } from '../format';
import useNotifier from '../../hooks/useNotifier';
import { useRecordCode } from '../hooks';
import { radius, surface, text, touchArea } from '../theme/styles';
import { accent, colors, fonts } from '../theme/tokens';
import { MovePasskeyDialog } from './MovePasskeyDialog';
import { RecordFormDialog } from './RecordFormDialog';
import type { MsgId } from '../../i18n';
import { useT } from '../i18n';
import { ariaShortcut, shortcutLabel } from '../vaultKeys';

/** Mobilde /kasa/:id: tam ekran kayıt detayı. */
export function RecordScreen() {
  const { id } = useParams();
  const { records } = useAppState();
  const navigate = useNavigate();
  const record = records.find((candidate) => candidate.id === id);

  // Kayıt sayfası baştan açılır: listede aşağıdayken girilince eski kaydırma konumu taşınmasın
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [id]);

  useEffect(() => {
    // Silinen veya başka cihazdan kaldırılan kayıt ekranında kalınmaz
    if (!record) navigate('/kasa', { replace: true });
  }, [record, navigate]);

  if (!record) return null;
  return (
    <Screen gap={2.25}>
      <RecordDetail record={record} variant="page" onDeleted={() => navigate('/kasa', { replace: true })} />
    </Screen>
  );
}

/** Ayrıntı bölmesi bu genişliğin altındaysa (tablet) düğmeler başlığın altına geçer. */
const NARROW_PANE = '@container (max-width: 599.98px)';

/** Gizli parolanın yerinde duran nokta sayısı: uzunluğu ekrana bakana vermez. */
const HIDDEN_PASSWORD = '•'.repeat(12);

/**
 * Kayıt detayı: mobilde sayfa, masaüstünde sağ bölme. Liste bilgisinden çizilir; parola yalnız "Göster"e basınca çözülür
 * (gizleyince ve kayıt değişince bırakılır), kopyalamada ve kodda anahtar arayüze gelmez (VaultApp.copyField, currentCode).
 */
export function RecordDetail({ record, variant, onDeleted }: { record: RecordSummary; variant: 'page' | 'pane'; onDeleted(): void }) {
  const t = useT();
  const app = useVault();
  const { devices, icons } = useAppState();
  const run = useRun();
  const copy = useCopy();
  const copyField = useCopyField();
  const { notify } = useNotifier();
  const [password, setPassword] = useState<string>();
  const [note, setNote] = useState<string>();
  const [movingPasskey, setMovingPasskey] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const title = recordTitle(record);
  const host = hostOf(record.metadata.url);
  const meta = record.metadata;
  const apps = androidAppsOf(meta);
  const showPassword = password !== undefined;
  // Masaüstü bölmesinde kopyalama düğmelerinin ipucu klavye kısayolunu da söyler (DesktopVault, 5.15)
  const { platform } = useTheme();
  const hint = (key: string, shift = false) =>
    variant === 'pane' ? { label: shortcutLabel(platform.modKey, key, shift), aria: ariaShortcut(platform.modKey, key, shift) } : undefined;

  useEffect(() => {
    setPassword(undefined);
    setNote(undefined);
  }, [record.id, record.hlc]);

  const togglePassword = async () => {
    if (showPassword) return setPassword(undefined);
    const full = await run(() => app.revealRecord(record.id));
    if (full) setPassword(full.data.parola);
  };

  // Not de parola gibi: yalnız "Göster"e basınca o kayıttan çözülür, gizleyince ve kayıt değişince bırakılır
  const toggleNote = async () => {
    if (note !== undefined) return setNote(undefined);
    const full = await run(() => app.revealRecord(record.id));
    if (full) setNote(typeof full.data.not === 'string' ? full.data.not : '');
  };

  const remove = async () => {
    setConfirmDelete(false);
    // Önceki hali bu cihazın son silinenlerinde şifreli durur (30 gün): silme geri alınabilir
    const { id } = record;
    const removed = await run(async () => {
      await app.deleteRecord(id);
      return true;
    });
    if (!removed) return;
    onDeleted();
    notify(t("Kayıt silindi. 30 gün Son silinenler'de kalır."), 'default', {
      duration: 6000,
      action: {
        label: t('Geri al'),
        onClick: () => void run(async () => {
          await app.restoreRecord(id);
          notify(t('Silme geri alındı.'), 'success');
        }),
      },
    });
  };

  // Seyrek işler ⋯ menüsünde (ARAYUZ_KURALLARI.md 5.18): birincil iş Düzenle, silmek ve taşımak menüde
  const warning = warningAction(record);
  const moreItems: ActionMenuItem[] = [
    ...(record.passkey ? [{ label: t('Geçiş anahtarını başka kayda taşı'), icon: 'anahtar' as const, onClick: () => setMovingPasskey(true) }] : []),
    ...(warning === 'goster'
      ? [{ label: t('Uyarıyı yeniden göster'), icon: 'uyari' as const, onClick: () => void run(() => app.setWarningHidden(record.id, false)) }]
      : []),
    { label: t('Kaydı sil'), icon: 'sil', danger: true, divider: true, onClick: () => setConfirmDelete(true) },
  ];
  const actions = (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flex: 'none' }}>
      <Button variant="outlined" size="small" onClick={() => setEditing(true)} sx={variant === 'page' ? { bgcolor: colors.surface } : undefined}>
        <Icon name="duzenle" size={18} />
        {t('Düzenle')}
      </Button>
      <MoreButton items={moreItems} />
    </Box>
  );

  const header =
    variant === 'page' ? (
      <>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <BackLink to="/kasa" label={t('Kasa')} />
          {actions}
        </Box>
        <TitleBlock title={title} host={host} url={meta?.url} icon={recordIcon(icons, record)} lines={2} />
      </>
    ) : (
      // Dar bölmede (tablet) düğmeler başlığın altındadır, başlık bütün genişliği kullanır; genişte (Mac) yanındadır.
      // Başlığın uzunluğuna değil bölmenin genişliğine bakılır: kayıttan kayda düğmelerin yeri değişmez.
      <Box sx={{ containerType: 'inline-size' }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, [NARROW_PANE]: { flexWrap: 'wrap' } }}>
          <Box sx={{ flex: 1, minWidth: 0, [NARROW_PANE]: { flexBasis: '100%' } }}>
            <TitleBlock title={title} host={host} url={meta?.url} icon={recordIcon(icons, record)} />
          </Box>
          {actions}
        </Box>
      </Box>
    );

  return (
    <>
      {header}
      <ConflictNotice recordId={record.id} />

      <Box sx={{ ...surface.card, display: 'flex', flexDirection: 'column' }}>
        {/* Parolasız kayıtta (yalnız doğrulama kodu ya da geçiş anahtarı) parola satırı yok: boş "—" satırı gürültüdür */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, p: '12px 8px 12px 16px', borderBottom: record.parola ? `1px solid ${colors.border}` : 'none' }}>
          <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.5 }}>
            <Box component="span" sx={{ fontSize: 12, fontWeight: 600, color: colors.muted }}>
              {t('Kullanıcı adı')}
            </Box>
            <Box component="span" sx={{ fontSize: 16, fontWeight: 600, overflowWrap: 'anywhere' }}>
              {record.kullaniciAdi || '—'}
            </Box>
          </Box>
          {record.kullaniciAdi && (
            <GhostIconButton icon="kopyala" label={t('Kullanıcı adını kopyala')} shortcut={hint('b')} onClick={() => void copy(record.kullaniciAdi, 'username')} />
          )}
        </Box>
        {/* Parola satırı: değer ve kopyala; göstermek değerin kendisine dokunmakla (ARAYUZ_KURALLARI.md 5.18) */}
        {record.parola && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, p: '8px 8px 8px 16px' }}>
          <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
            <Box component="span" sx={{ fontSize: 12, fontWeight: 600, color: colors.muted, pt: 0.5 }}>
              {t('Parola')}
            </Box>
            <SecretToggle
                shown={showPassword}
                label={showPassword ? t('Parolayı gizle') : t('Parolayı göster')}
                onToggle={() => void togglePassword()}
                mono
              >
                {password !== undefined ? <PasswordText password={password} /> : HIDDEN_PASSWORD}
              </SecretToggle>
          </Box>
          <GhostIconButton icon="kopyala" label={t('Parolayı kopyala')} shortcut={hint('c')} onClick={() => void copyField(record.id, 'password')} />
        </Box>
        )}
        {record.parola && record.guc && (
          <Box sx={{ px: 2, pb: 2 }}>
            {/* Güç düzeyi özetten: parola çözülmez, uzunluğu da görünmez */}
            <StrengthBars level={record.guc} />
          </Box>
        )}
        <PasswordWarningRow record={record} />
        {record.otp && <OtpRow record={record} shortcut={hint('c', true)} onCopy={() => void copyField(record.id, 'otp')} />}
        {record.passkey && <PasskeyRow passkey={record.passkey} />}
      </Box>

      {record.not && (
        <NoteRow note={note} onToggle={() => void toggleNote()} onCopy={() => void copyField(record.id, 'note')} />
      )}

      {apps.length > 0 && (
        <Box sx={{ ...surface.card, p: 2, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          <Box component="span" sx={{ fontSize: 12, fontWeight: 600, color: colors.muted }}>
            {t('Bağlı uygulamalar')}
          </Box>
          {apps.map((app) => (
            <LinkedApp key={app} platform="Android" value={app} />
          ))}
        </Box>
      )}

      <ChangeInfo record={record} devices={devices} />

      <RecordFormDialog open={editing} record={record} onClose={() => setEditing(false)} />
      {record.passkey && <MovePasskeyDialog open={movingPasskey} record={record} onClose={() => setMovingPasskey(false)} />}
      <ConfirmDialog
        open={confirmDelete}
        title={t('{name} silinsin mi?', { name: title })}
        message={t("Kayıt bütün cihazlarından silinir. 30 gün içinde Son silinenler'den geri alabilirsin.")}
        confirmLabel={t('Kaydı sil')}
        onConfirm={() => void remove()}
        onClose={() => setConfirmDelete(false)}
      />
    </>
  );
}

/** lines: başlığın en çok satırı; telefonun sayfasında 2 (uzun banka adları), bölmede 1. */
function TitleBlock({ title, host, url, icon, lines = 1 }: { title: string; host?: string; url?: string; icon?: string; lines?: 1 | 2 }) {
  const href = url && (url.includes('://') ? url : `https://${url}`);
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.75, minWidth: 0 }}>
      <RecordAvatar title={title} icon={icon} size="lg" />
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.25, minWidth: 0 }}>
        {/*
          Uzun ad bölmede tek, telefonda iki satırda kalır, sığmayanı üç noktayla biter; tamamı üstüne gelince görünür
          (23 Aralık 2026, erişilebilirlik denetimi: telefonda "Garanti BBVA İ…" diye kesiliyordu)
        */}
        <Box
          component="h1"
          title={title}
          sx={{
            ...text.title1,
            fontSize: 24,
            lineHeight: '30px',
            overflow: 'hidden',
            ...(lines === 1
              ? { whiteSpace: 'nowrap', textOverflow: 'ellipsis' }
              : { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflowWrap: 'anywhere' }),
          }}
        >
          {title}
        </Box>
        {host && (
          <Box
            component="a"
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            // Görünen satır 21 px: dokunmatik düzende dokunma alanı görünmez uzantıyla 44 px (5.5); fareyle başlığa taşmaz
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 0.75,
              minWidth: 0,
              fontSize: 14,
              color: colors.muted,
              textDecoration: 'none',
              '&:hover': { color: colors.text },
              '@media (pointer: coarse)': touchArea(21),
            }}
          >
            <Icon name="ag" size={16} />
            <Box component="span" sx={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {host}
            </Box>
          </Box>
        )}
      </Box>
    </Box>
  );
}

/**
 * Zayıf ya da tekrar eden parolanın tek satırı (ARAYUZ_KURALLARI.md 5.16, 5.18): ne olduğu tek cümle; dokununca eylemleri
 * açılır: aynı parolayı kullanan hesaplar (dokununca o kayda gidilir), "Sitede değiştir" (sitenin /.well-known/change-password
 * sayfası kullanıcının tarayıcısında açılır, uygulama adrese istek göndermez) ve "Bu uyarıyı gösterme". Parolalar çözülmez:
 * tekrar eden hesaplar özetteki izden (KASA_VE_ANAHTARLAR.md 3.6).
 */
function PasswordWarningRow({ record }: { record: RecordSummary }) {
  const t = useT();
  const app = useVault();
  const run = useRun();
  const navigate = useNavigate();
  const { records } = useAppState();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const warning = passwordWarning(record);
  if (!warning) return null;
  const changeUrl = changePasswordAction(record);
  const others = warning.kind === 'tekrar' ? sortRecords(records.filter((other) => record.reusedWith?.includes(other.id))) : [];
  const items: ActionMenuItem[] = [
    {
      caption:
        warning.kind === 'tekrar'
          ? t('Her hesaba ayrı parola vermek, birinden öğrenilen parolanın diğerlerini açmasını önler.')
          : t('Kısa ya da tahmin edilebilir parola kolay bulunur. Sitede daha uzun bir parolayla değiştirebilirsin.'),
    },
    ...others.map((other) => ({ label: recordTitle(other), hint: other.kullaniciAdi || undefined, icon: 'ileri' as const, onClick: () => navigate(`/kasa/${other.id}`) })),
    ...(changeUrl
      ? [{ label: t('Sitede değiştir'), icon: 'ag' as const, href: changeUrl, divider: true, hint: t('Sitenin parola değiştirme sayfası tarayıcında açılır. Yeni parolayı orada belirleyince burada Düzenle ile kaydet.') }]
      : []),
    { label: t('Bu uyarıyı gösterme'), icon: 'gizle', divider: !changeUrl, onClick: () => void run(() => app.setWarningHidden(record.id, true)) },
  ];
  return (
    <Box sx={{ px: 1, pb: 1 }}>
      <ButtonBase
        onClick={(event) => setAnchor(event.currentTarget)}
        aria-haspopup="menu"
        aria-expanded={Boolean(anchor)}
        sx={{ width: '100%', minHeight: 44, px: 1, gap: 1, justifyContent: 'flex-start', borderRadius: radius('control', 12), textAlign: 'left', color: colors.text, '&:hover': { bgcolor: colors.elevated } }}
      >
        <Icon name="uyari" size={18} color={colors.warningText} />
        <Box component="span" sx={{ flex: 1, fontSize: 14, fontWeight: 600 }}>
          {warning.kind === 'tekrar' ? t('Bu parola {count} hesapta kullanılıyor.', { count: warning.count }) : t('Bu parolayı değiştirmen önerilir.')}
        </Box>
        <Icon name="asagi" size={16} color={colors.muted} />
      </ButtonBase>
      <ActionMenu items={items} label={t('Parola uyarısı')} anchor={anchor} onClose={() => setAnchor(null)} />
    </Box>
  );
}

/**
 * Gizli değer (parola, not): değerin kendisine dokununca gösterilir ve gizlenir; yanında küçük göz simgesi. Ayrı
 * "Göster" düğmesi yok (ARAYUZ_KURALLARI.md 5.18). Dokunma alanı en az 44 px.
 */
function SecretToggle({ shown, label, onToggle, mono, multiline, children }: { shown: boolean; label: string; onToggle(): void; mono?: boolean; multiline?: boolean; children: React.ReactNode }) {
  return (
    <ButtonBase
      onClick={onToggle}
      aria-label={label}
      aria-pressed={shown}
      sx={{
        minHeight: 44,
        ml: -1,
        px: 1,
        gap: 1,
        alignSelf: 'stretch',
        justifyContent: 'flex-start',
        alignItems: shown && multiline ? 'flex-start' : 'center',
        borderRadius: radius('control', 10),
        textAlign: 'left',
        color: colors.text,
        '&:hover': { bgcolor: 'rgba(255, 255, 255, 0.04)' },
        '&.Mui-focusVisible': { outline: `2px solid ${accent.ring}`, outlineOffset: 2 },
      }}
    >
      <Box
        component="span"
        sx={{
          minWidth: 0,
          fontSize: mono ? 16 : 15,
          fontWeight: mono ? 500 : 400,
          lineHeight: '22px',
          py: 0.5,
          ...(mono || !shown ? { fontFamily: fonts.mono, fontVariantLigatures: 'none', letterSpacing: '0.02em' } : {}),
          // Açık değer satıra bölünür; gizliyken noktalar tek satırda kalır (dar ekranda taşanı kesilir)
          ...(shown ? { overflowWrap: 'anywhere', whiteSpace: multiline ? 'pre-wrap' : undefined, userSelect: 'text' } : { whiteSpace: 'nowrap', overflow: 'hidden' }),
        }}
      >
        {children}
      </Box>
      <Box component="span" sx={{ display: 'flex', color: colors.muted, flex: 'none', mt: shown && multiline ? 0.75 : 0 }}>
        <Icon name={shown ? 'gizle' : 'goster'} size={16} />
      </Box>
    </ButtonBase>
  );
}

function LinkedApp({ platform, value }: { platform: string; value: string }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
      <Box
        component="span"
        sx={{ width: 36, height: 36, flex: 'none', borderRadius: radius('small', 10), bgcolor: colors.elevated, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      >
        <Icon name="telefon" size={18} />
      </Box>
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.25, minWidth: 0 }}>
        <Box component="span" sx={{ fontSize: 14, fontWeight: 700 }}>
          {platform}
        </Box>
        <Box component="span" sx={{ fontSize: 13, color: colors.muted, fontFamily: fonts.mono, fontVariantLigatures: 'none', overflowWrap: 'anywhere' }}>
          {value}
        </Box>
      </Box>
    </Box>
  );
}

/** "Son değişiklik: iPhone 15 · bugün 11:42" ve kaç cihaza ulaştığı; etikete dokununca cihaz cihaz durumu. */
function ChangeInfo({ record, devices }: { record: RecordSummary; devices: ReturnType<typeof useAppState>['devices'] }) {
  const t = useT();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  let changedBy = t('Bilinmeyen cihaz');
  let changedAt: number | undefined;
  try {
    const parts = HybridLogicalClock.parse(record.hlc);
    changedAt = parts.wallMs;
    changedBy = devices.find((device) => device.info.deviceId === parts.nodeId)?.info.name ?? t('Listeden çıkarılmış bir cihaz');
  } catch {
    // Bozuk damga: sadece cihaz adı gösterilmez
  }
  const peers = devices.filter((device) => !device.isSelf);
  const reached = 1 + peers.filter((peer) => peerHas(peer, record)).length;
  // Kaydın beklediği bulut: alıcı internete çıkınca alır
  const inCloud = peers.map((peer) => waitsInCloud(peer, record)).find(Boolean);
  const more = <Icon name="ileri" size={12} strokeWidth={2.6} />;

  return (
    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.5, flexWrap: 'wrap' }}>
      <Box component="span" sx={{ fontSize: 13, lineHeight: '18px', color: colors.muted }}>
        {t('Son değişiklik: {device}', { device: changedBy })}
        {changedAt !== undefined && (
          <>
            <br />
            {momentLabel(changedAt)}
          </>
        )}
      </Box>
      {peers.length > 0 && (
        <>
          <ButtonBase
            onClick={(event) => setAnchor(event.currentTarget)}
            aria-haspopup="dialog"
            aria-expanded={Boolean(anchor)}
            aria-label={t('Kaydın hangi cihazlarda olduğunu göster')}
            sx={{ ...touchArea(30), borderRadius: 999, maxWidth: '100%' }}
          >
            {reached > 1 ? (
              <Pill tone="success" icon="onay">
                {t('{count} cihazda eşitlendi', { count: reached })} {more}
              </Pill>
            ) : inCloud ? (
              <Pill tone="accent" icon="bulut">
                {inCloud === 'drive' ? t("Google Drive'da bekliyor") : t("iCloud'da bekliyor")} {more}
              </Pill>
            ) : (
              <Pill tone="warning" icon="esitle">
                {t('Henüz sadece bu cihazda')} {more}
              </Pill>
            )}
          </ButtonBase>
          <Popover
            open={Boolean(anchor)}
            anchorEl={anchor}
            onClose={() => setAnchor(null)}
            anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
            transformOrigin={{ vertical: 'top', horizontal: 'right' }}
            slotProps={{
              paper: { sx: { mt: 1, bgcolor: colors.elevated, backgroundImage: 'none', border: `1px solid ${colors.border}`, borderRadius: radius('dialog', 14) } },
            }}
          >
            <ReachList record={record} devices={devices} />
          </Popover>
        </>
      )}
    </Box>
  );
}

// Değişikliği yapan cihazda kayıt zaten vardır: kullanıcı için o da eşitlenmiştir (üstteki sayı da onu sayar)
const REACH_LABELS: Record<ReachState, MsgId> = {
  wrote: 'Eşitlendi',
  reached: 'Eşitlendi',
  inbox: 'Ulaştı · kasası açılınca güncellenecek',
  icloud: "iCloud'da bekliyor",
  drive: "Google Drive'da bekliyor",
  missing: 'Gönderilmeyi bekliyor',
  // Başka cihazın değişikliği, bu cihazın eşe mektubu yok, ulaştığı da bilinmiyor (25 Aralık 2026: "Başka cihazdan gidiyor"
  // yerine; Fedora sonradan aldığı değişikliği Samsung'da "Eşitlendi" gösteriyordu, POSTA_VE_BULUT.md 3.8)
  elsewhere: 'Ulaştığı bilinmiyor',
};

const REACH_COLORS: Record<ReachState, string> = {
  wrote: colors.successText,
  reached: colors.successText,
  inbox: colors.successText,
  icloud: colors.primaryLight,
  drive: colors.primaryLight,
  missing: colors.warningText,
  elsewhere: colors.primaryLight,
};

type Device = ReturnType<typeof useAppState>['devices'][number];

/**
 * Ulaştığı bilinmeyen sürüm: değişikliği kim yaptı, eş onu nereden alır. Değişikliği yapan cihazın adı listeden, kimliğiyle
 * (adla eşleştirilmez); listede yoksa adsız tam cümle.
 */
function unknownHint(t: ReturnType<typeof useT>, record: RecordSummary, peer: Device, devices: readonly Device[]): string {
  let writerId: string | undefined;
  try {
    writerId = HybridLogicalClock.parse(record.hlc).nodeId;
  } catch {
    writerId = undefined;
  }
  const writer = devices.find((device) => device.info.deviceId === writerId)?.info.name;
  return writer !== undefined
    ? t('Bu değişikliği {writer} yaptı. {peer} onu {writer} cihazından ya da bu cihazla aynı ağda buluşunca alır.', { writer, peer: peer.info.name })
    : t('Bu değişikliği başka bir cihaz yaptı. {peer} onu ondan ya da bu cihazla aynı ağda buluşunca alır.', { peer: peer.info.name });
}

/** Kaydın bu sürümünün her cihazdaki durumu; bu cihaz ilk sırada. */
function ReachList({ record, devices }: { record: RecordSummary; devices: ReturnType<typeof useAppState>['devices'] }) {
  const t = useT();
  const { cloudIssues } = useAppState();
  const ordered = [...devices.filter((device) => device.isSelf), ...devices.filter((device) => !device.isSelf)];
  return (
    <Box component="ul" aria-label={t('Kaydın cihazlardaki durumu')} sx={{ listStyle: 'none', m: 0, p: 1, width: 300, maxWidth: 'calc(100vw - 32px)', boxSizing: 'border-box' }}>
      {ordered.map((device) => {
        const state = device.isSelf ? undefined : reachOf(device, record);
        return (
          <Box component="li" key={device.info.deviceId} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, p: 1 }}>
            <Box
              component="span"
              sx={{ width: 34, height: 34, flex: 'none', borderRadius: radius('small', 10), bgcolor: colors.surface, display: 'flex', alignItems: 'center', justifyContent: 'center', color: colors.muted }}
            >
              <Icon name={isDesktopPlatform(device.info.platform) ? 'dizustu' : 'telefon'} size={18} />
            </Box>
            <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
              <Box component="span" sx={{ fontSize: 14, fontWeight: 700, overflowWrap: 'anywhere' }}>
                {device.info.name}
              </Box>
              <Box component="span" sx={{ fontSize: 12, fontWeight: 600, color: state ? REACH_COLORS[state] : colors.muted }}>
                {state ? t(REACH_LABELS[state]) : t('Bu cihaz')}
              </Box>
              {(state === 'missing' || state === 'icloud' || state === 'drive' || state === 'elsewhere') && (
                <Box component="span" sx={{ fontSize: 12, lineHeight: '16px', color: colors.muted }}>
                  {state === 'elsewhere' ? unknownHint(t, record, device, devices) : waitingHint(device, state === 'missing' ? 'here' : 'cloud', cloudIssues)}
                </Box>
              )}
            </Box>
          </Box>
        );
      })}
    </Box>
  );
}

/**
 * Geçiş anahtarı: sitesi ve oluşturulma zamanı. Özel anahtar gösterilmez; girişte iPhone'un otomatik doldurması kullanır.
 * Ayrı kayıt olarak geldiyse ⋯ menüsündeki "Geçiş anahtarını başka kayda taşı" ile kullanıcının kendi kaydına geçer
 * (MovePasskeyDialog).
 */
function PasskeyRow({ passkey }: { passkey: PasskeyInfo }) {
  const t = useT();
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, p: '12px 16px', borderTop: `1px solid ${colors.border}` }}>
      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.5 }}>
        <Box component="span" sx={{ fontSize: 12, fontWeight: 600, color: colors.muted }}>
          {t('Geçiş anahtarı')}
        </Box>
        <Box component="span" sx={{ fontSize: 16, fontWeight: 600, overflowWrap: 'anywhere' }}>
          {passkey.rpId}
        </Box>
        {passkey.userName && (
          <Box component="span" sx={{ fontSize: 14, color: colors.muted, overflowWrap: 'anywhere' }}>
            {passkey.userName}
          </Box>
        )}
        <Box component="span" sx={{ fontSize: 12, color: colors.muted }}>
          {t('Oluşturuldu: {time}', { time: momentLabel(passkey.createdAt) })}
        </Box>
      </Box>
      <Icon name="anahtar" size={20} color={colors.primaryLight} />
    </Box>
  );
}

/**
 * Kaydın notu (KASA_VE_ANAHTARLAR.md 3.6): özetten yalnız var olduğu bilinir; gizliyken sabit noktalar (uzunluğu ve satır
 * sayısı görünmez), "Göster"le o kayıttan çözülür. Kopyalama not arayüze gelmeden yapılır (VaultApp.copyField).
 */
function NoteRow({ note, onToggle, onCopy }: { note?: string; onToggle(): void; onCopy(): void }) {
  const t = useT();
  const shown = note !== undefined;
  return (
    <Box sx={{ ...surface.card, display: 'flex', alignItems: 'flex-start', gap: 0.5, p: '8px 8px 8px 16px' }}>
      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
        <Box component="span" sx={{ fontSize: 12, fontWeight: 600, color: colors.muted, pt: 0.5 }}>
          {t('Not')}
        </Box>
        <SecretToggle shown={shown} label={shown ? t('Notu gizle') : t('Notu göster')} onToggle={onToggle} multiline>
          {note ?? HIDDEN_PASSWORD}
        </SecretToggle>
      </Box>
      <Box sx={{ pt: 2.5 }}>
        <GhostIconButton icon="kopyala" label={t('Notu kopyala')} onClick={onCopy} />
      </Box>
    </Box>
  );
}

/** Doğrulama kodu satırı: o anki kod (VaultApp hesaplar, anahtar arayüze gelmez), kalan süre ve kopyalama. */
function OtpRow({ record, shortcut, onCopy }: { record: RecordSummary; shortcut?: { label: string; aria: string }; onCopy(): void }) {
  const t = useT();
  const live = useRecordCode(record.id, record.hlc);
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, p: '12px 8px 12px 16px', borderTop: `1px solid ${colors.border}` }}>
      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.5 }}>
        <Box component="span" sx={{ fontSize: 12, fontWeight: 600, color: colors.muted }}>
          {t('Doğrulama kodu')}
        </Box>
        {live ? (
          <OtpCode otp={live} />
        ) : (
          <Box component="span" sx={{ fontSize: 14, color: colors.muted }}>
            {t('Anahtar okunamadı')}
          </Box>
        )}
      </Box>
      {live && <GhostIconButton icon="kopyala" label={t('Doğrulama kodunu kopyala')} shortcut={shortcut} onClick={onCopy} />}
    </Box>
  );
}
