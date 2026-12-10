import React, { useEffect, useLayoutEffect, useState } from 'react';
import { Box, Button, ButtonBase, Popover } from '@mui/material';
import { useNavigate, useParams } from 'react-router-dom';
import { HybridLogicalClock } from '../../core';
import { androidAppsOf } from '../../types/Parola';
import type { PasskeyInfo, RecordSummary } from '../../app/recordSummary';
import { peerHas, reachOf, ReachState, waitsInCloud } from '../../app/reach';
import { waitingHint } from '../components/PeerStatus';
import { hostOf, isReused, recordTitle, sortRecords } from '../../app/recordView';
import { recordIcon } from '../../app/siteIcons';
import { useAppState, useCopy, useCopyField, useRun, useVault } from '../AppContext';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ConflictNotice } from '../components/ConflictNotice';
import { BackLink, GhostIconButton } from '../components/Controls';
import { Icon } from '../components/Icon';
import { Pill } from '../components/Pill';
import { OtpCode } from '../components/OtpCode';
import { RecordAvatar } from '../components/RecordAvatar';
import { Screen } from '../components/Screen';
import { StrengthBars } from '../components/StrengthBars';
import { isDesktopPlatform, momentLabel } from '../format';
import useNotifier from '../../hooks/useNotifier';
import { useRecordCode } from '../hooks';
import { surface, text, touchArea } from '../theme/styles';
import { colors, fonts } from '../theme/tokens';
import { MovePasskeyDialog } from './MovePasskeyDialog';
import { RecordFormDialog } from './RecordFormDialog';
import type { MsgId } from '../../i18n';
import { useT } from '../i18n';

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
  const [movingPasskey, setMovingPasskey] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const title = recordTitle(record);
  const host = hostOf(record.metadata.url);
  const meta = record.metadata;
  const apps = androidAppsOf(meta);
  const showPassword = password !== undefined;

  useEffect(() => setPassword(undefined), [record.id, record.hlc]);

  const togglePassword = async () => {
    if (showPassword) return setPassword(undefined);
    const full = await run(() => app.revealRecord(record.id));
    if (full) setPassword(full.data.parola);
  };

  const remove = async () => {
    setConfirmDelete(false);
    // Önceki hali VaultApp'te şifreli durur (kilide kadar): silme geri alınabilir
    const { id } = record;
    const removed = await run(async () => {
      await app.deleteRecord(id);
      return true;
    });
    if (!removed) return;
    onDeleted();
    notify(t('Kayıt silindi.'), 'default', {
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

  const header =
    variant === 'page' ? (
      <>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <BackLink to="/kasa" label={t('Kasa')} />
          <Button variant="outlined" size="small" onClick={() => setEditing(true)} sx={{ bgcolor: colors.surface }}>
            <Icon name="duzenle" size={18} />
            {t('Düzenle')}
          </Button>
        </Box>
        <TitleBlock title={title} host={host} url={meta?.url} icon={recordIcon(icons, record)} />
      </>
    ) : (
      // Dar bölmede (tablet) düğmeler başlığın altındadır, başlık bütün genişliği kullanır; genişte (Mac) yanındadır.
      // Başlığın uzunluğuna değil bölmenin genişliğine bakılır: kayıttan kayda düğmelerin yeri değişmez.
      <Box sx={{ containerType: 'inline-size' }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, [NARROW_PANE]: { flexWrap: 'wrap' } }}>
          <Box sx={{ flex: 1, minWidth: 0, [NARROW_PANE]: { flexBasis: '100%' } }}>
            <TitleBlock title={title} host={host} url={meta?.url} icon={recordIcon(icons, record)} />
          </Box>
          <Box sx={{ display: 'flex', gap: 1, flex: 'none' }}>
            <Button variant="outlined" size="small" onClick={() => setEditing(true)}>
              <Icon name="duzenle" size={18} />
              {t('Düzenle')}
            </Button>
            <Button variant="outlined" color="error" size="small" onClick={() => setConfirmDelete(true)}>
              <Icon name="sil" size={18} />
              {t('Sil')}
            </Button>
          </Box>
        </Box>
      </Box>
    );

  return (
    <>
      {header}
      <ConflictNotice recordId={record.id} />

      <Box sx={{ ...surface.card, display: 'flex', flexDirection: 'column' }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, p: '12px 8px 12px 16px', borderBottom: `1px solid ${colors.border}` }}>
          <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.5 }}>
            <Box component="span" sx={{ fontSize: 12, fontWeight: 600, color: colors.muted }}>
              {t('Kullanıcı adı')}
            </Box>
            <Box component="span" sx={{ fontSize: 16, fontWeight: 600, overflowWrap: 'anywhere' }}>
              {record.kullaniciAdi || '—'}
            </Box>
          </Box>
          {record.kullaniciAdi && (
            <GhostIconButton icon="kopyala" label={t('Kullanıcı adını kopyala')} onClick={() => void copy(record.kullaniciAdi, 'username')} />
          )}
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, p: '12px 8px 12px 16px' }}>
          <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.5 }}>
            <Box component="span" sx={{ fontSize: 12, fontWeight: 600, color: colors.muted }}>
              {t('Parola')}
            </Box>
            <Box
              component="span"
              sx={{
                fontSize: 16,
                fontWeight: 500,
                fontFamily: fonts.mono,
                fontVariantLigatures: 'none',
                letterSpacing: '0.02em',
                // Açık parola satıra bölünür; gizliyken noktalar tek satırda kalır (dar ekranda taşanı kesilir)
                ...(showPassword ? { overflowWrap: 'anywhere' } : { whiteSpace: 'nowrap', overflow: 'hidden' }),
              }}
            >
              {!record.parola ? '—' : (password ?? HIDDEN_PASSWORD)}
            </Box>
          </Box>
          {record.parola && (
            <>
              <GhostIconButton
                icon={showPassword ? 'gizle' : 'goster'}
                label={showPassword ? t('Parolayı gizle') : t('Parolayı göster')}
                pressed={showPassword}
                onClick={() => void togglePassword()}
              />
              <GhostIconButton icon="kopyala" label={t('Parolayı kopyala')} onClick={() => void copyField(record.id, 'password')} />
            </>
          )}
        </Box>
        {record.parola && record.guc && (
          <Box sx={{ px: 2, pb: 2 }}>
            {/* Güç düzeyi özetten: parola çözülmez, uzunluğu da görünmez */}
            <StrengthBars level={record.guc} />
          </Box>
        )}
        {isReused(record) && <ReusedPassword record={record} />}
        {record.otp && <OtpRow record={record} onCopy={() => void copyField(record.id, 'otp')} />}
        {record.passkey && <PasskeyRow passkey={record.passkey} onMove={() => setMovingPasskey(true)} />}
      </Box>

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

      {variant === 'page' && (
        <>
          <Box sx={{ flex: 1, minHeight: 16 }} />
          <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.75 }}>
            <Button variant="outlined" color="error" fullWidth sx={{ height: 50 }} onClick={() => setConfirmDelete(true)}>
              {t('Kaydı sil')}
            </Button>
            <Box component="span" sx={{ fontSize: 12, color: colors.muted }}>
              {t('Silinen kayıt diğer cihazlarından da kalkar.')}
            </Box>
          </Box>
        </>
      )}

      <RecordFormDialog open={editing} record={record} onClose={() => setEditing(false)} />
      {record.passkey && <MovePasskeyDialog open={movingPasskey} record={record} onClose={() => setMovingPasskey(false)} />}
      <ConfirmDialog
        open={confirmDelete}
        title={t('{name} silinsin mi?', { name: title })}
        message={t('Kayıt bu cihazdan silinir; eşitlendiğinde diğer cihazlarından da kalkar.')}
        confirmLabel={t('Kaydı sil')}
        onConfirm={() => void remove()}
        onClose={() => setConfirmDelete(false)}
      />
    </>
  );
}

function TitleBlock({ title, host, url, icon }: { title: string; host?: string; url?: string; icon?: string }) {
  const href = url && (url.includes('://') ? url : `https://${url}`);
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.75, minWidth: 0 }}>
      <RecordAvatar title={title} icon={icon} size="lg" />
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.25, minWidth: 0 }}>
        {/* Uzun ad tek satırda kalır, sığmayanı üç noktayla biter; tamamı üstüne gelince görünür */}
        <Box
          component="h1"
          title={title}
          sx={{ ...text.title1, fontSize: 24, lineHeight: '30px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
        >
          {title}
        </Box>
        {host && (
          <Box
            component="a"
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0, fontSize: 14, color: colors.muted, textDecoration: 'none', '&:hover': { color: colors.text } }}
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
 * Aynı parolayı kullanan diğer hesaplar: parolaların yerel izinden (özette; parolalar çözülmez, KASA_VE_ANAHTARLAR.md 3.6).
 * Her hesaba dokununca o kayda gidilir; parolayı değiştirmek oradan "Düzenle" ile.
 */
function ReusedPassword({ record }: { record: RecordSummary }) {
  const t = useT();
  const navigate = useNavigate();
  const { records, icons } = useAppState();
  const others = sortRecords(records.filter((other) => record.reusedWith?.includes(other.id)));
  return (
    <Box sx={{ px: 2, pb: 2, display: 'flex', flexDirection: 'column', gap: 1 }}>
      <Box component="p" sx={{ m: 0, fontSize: 14, fontWeight: 600 }}>
        {t('Bu parola {count} hesapta kullanılıyor.', { count: others.length + 1 })}
      </Box>
      <Box component="p" sx={{ m: 0, fontSize: 13, color: colors.muted }}>
        {t('Her hesaba ayrı parola vermek, birinden öğrenilen parolanın diğerlerini açmasını önler.')}
      </Box>
      <Box component="ul" aria-label={t('Aynı parolayı kullanan hesaplar')} sx={{ m: 0, p: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 0.25 }}>
        {others.map((other) => {
          const title = recordTitle(other);
          return (
            <Box component="li" key={other.id}>
              <ButtonBase
                onClick={() => navigate(`/kasa/${other.id}`)}
                sx={{ width: '100%', justifyContent: 'flex-start', gap: 1.25, p: 0.75, borderRadius: '12px', textAlign: 'left', '&:hover': { bgcolor: colors.elevated } }}
              >
                <RecordAvatar title={title} icon={recordIcon(icons, other)} size="sm" />
                <Box component="span" sx={{ minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                  <Box component="span" sx={{ fontSize: 14, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {title}
                  </Box>
                  <Box component="span" sx={{ fontSize: 13, color: colors.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {other.kullaniciAdi || '—'}
                  </Box>
                </Box>
                <Box component="span" sx={{ ml: 'auto', display: 'flex', color: colors.muted }}>
                  <Icon name="ileri" size={16} />
                </Box>
              </ButtonBase>
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}

function LinkedApp({ platform, value }: { platform: string; value: string }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
      <Box
        component="span"
        sx={{ width: 36, height: 36, flex: 'none', borderRadius: '10px', bgcolor: colors.elevated, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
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
              paper: { sx: { mt: 1, bgcolor: colors.elevated, backgroundImage: 'none', border: `1px solid ${colors.border}`, borderRadius: '14px' } },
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
  inbox: 'Ulaştı · kasası açılınca işlenecek',
  icloud: "iCloud'da bekliyor",
  drive: "Google Drive'da bekliyor",
  missing: 'Bu cihazda bekliyor',
  elsewhere: 'Başka cihazdan gidiyor',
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
              sx={{ width: 34, height: 34, flex: 'none', borderRadius: '10px', bgcolor: colors.surface, display: 'flex', alignItems: 'center', justifyContent: 'center', color: colors.muted }}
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
                  {state === 'elsewhere'
                    ? t('Değişikliği başka bir cihaz götürüyor; bu cihaz ulaştığını öğrenince Eşitlendi görünür.')
                    : waitingHint(device, state === 'missing' ? 'here' : 'cloud', cloudIssues)}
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
 * Ayrı kayıt olarak geldiyse "Başka kayda taşı" ile kullanıcının kendi kaydına geçer (MovePasskeyDialog).
 */
function PasskeyRow({ passkey, onMove }: { passkey: PasskeyInfo; onMove(): void }) {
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
        <Button variant="text" size="small" onClick={onMove} sx={{ alignSelf: 'flex-start', ml: -1, mt: 0.25, px: 1, minHeight: 32 }}>
          {t('Başka kayda taşı')}
        </Button>
      </Box>
      <Icon name="anahtar" size={20} color={colors.primaryLight} />
    </Box>
  );
}

/** Doğrulama kodu satırı: o anki kod (VaultApp hesaplar, anahtar arayüze gelmez), kalan süre ve kopyalama. */
function OtpRow({ record, onCopy }: { record: RecordSummary; onCopy(): void }) {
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
      {live && <GhostIconButton icon="kopyala" label={t('Doğrulama kodunu kopyala')} onClick={onCopy} />}
    </Box>
  );
}
