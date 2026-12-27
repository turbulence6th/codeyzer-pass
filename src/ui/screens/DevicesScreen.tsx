import React, { useEffect, useState } from 'react';
import { Box, Button, ButtonBase, Dialog } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import type { DeviceView } from '../../app/VaultApp';
import { strandedStatus, unannouncedDevices } from '../../app/introductions';
import { useAppState, useRun, useVault } from '../AppContext';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Field, GhostIconButton, Notice } from '../components/Controls';
import { Icon } from '../components/Icon';
import { NewDevicesNotice } from '../components/NewDevicesNotice';
import { Pill } from '../components/Pill';
import { PeerStatusIcon, peerStatusFor } from '../components/PeerStatus';
import { Screen } from '../components/Screen';
import { clockOffsetAmount, clockOffsetLabel, dateTimeLabel, isDesktopPlatform, momentLabel, platformLabel } from '../format';
import { clockNotice } from '../clockNotice';
import { keyConflictNotice, peerProtected, quantumNotice } from '../quantumNotice';
import { LettersDialog } from './LettersDialog';
import { mobileOnlyNotice } from '../mobileOnlyNotice';
import { removeDeviceNotice } from '../removeDeviceNotice';
import { strandedNotice, unannouncedNotice } from '../introductionNotice';
import { ResetDeviceDialog } from './ResetDeviceDialog';
import { radius, text, touchArea } from '../theme/styles';
import { accent, colors } from '../theme/tokens';
import { t, tCount } from '../../i18n/locale';
import { useT } from '../i18n';

export function DevicesScreen() {
  const t = useT();
  const state = useAppState();
  const [selected, setSelected] = useState<string>();
  const peer = state.devices.find((device) => device.info.deviceId === selected && !device.isSelf);
  const self = state.devices.find((device) => device.info.deviceId === selected && device.isSelf);
  // Bu cihazı ekleyen onu kimseye tanıtamadan ayrıldı (POSTA_VE_BULUT.md 3.8 › Yeni cihazın duyurusu): tek iş yeniden bağlanmak
  const stranded = state.selfRemoved ? undefined : strandedStatus(state.devices, Date.now());
  const [rejoining, setRejoining] = useState(false);

  return (
    <Screen gap={2.25}>
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
        <Box component="h1" sx={text.title1}>
          {t('Cihazlar')}
        </Box>
        <Box component="p" sx={{ m: 0, fontSize: 14, lineHeight: '20px', color: colors.muted }}>
          {t('Bu kasayı açabilen cihazlar. Yeni parolalar sadece bu listedeki cihazlara gider.')}
        </Box>
      </Box>

      <NewDevicesNotice devicesLink={false} />

      {stranded && (
        <Notice
          tone="neutral"
          icon="bilgi"
          actions={
            <Button variant="contained" size="small" onClick={() => setRejoining(true)}>
              {t('Yeniden bağlan')}
            </Button>
          }
        >
          {strandedNotice(stranded.adder, stranded.devices)}
        </Notice>
      )}

      <Box component="ul" sx={{ m: 0, p: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 1.25 }}>
        {state.devices.map((device) => (
          <Box component="li" key={device.info.deviceId}>
            {device.isSelf ? (
              <DeviceCard
                device={device}
                detail={`${platformLabel(device.info.platform)} · ${tCount(state.recordCount, '{count} kayıt·tekil', '{count} kayıt')}`}
                onOpen={() => setSelected(device.info.deviceId)}
              />
            ) : (
              <DeviceCard device={device} onOpen={() => setSelected(device.info.deviceId)} />
            )}
          </Box>
        ))}
      </Box>

      {/* Yalnız telefon ve tabletlerden oluşan kasada: kapalıyken birbirine eşitlenmezler (mobileOnlyNotice) */}
      {(() => {
        const notice = mobileOnlyNotice(state.devices, state.settings);
        return notice ? (
          <Box component="p" sx={{ m: 0, mt: -1, fontSize: 13, lineHeight: '18px', color: colors.muted }}>
            {notice}
          </Box>
        ) : null;
      })()}

      {state.networkSupported ? (
        <Button component={RouterLink} to="/cihazlar/ekle" variant="outlined" size="large">
          <Icon name="qr" />
          {t('Yeni cihaz ekle')}
        </Button>
      ) : (
        <Notice tone="neutral" icon="bilgi">
          {t('Bu platformda cihazlar arası bağlantı henüz hazır değil; kasa şimdilik sadece bu cihazda.')}
        </Notice>
      )}

      <Notice tone="neutral" icon="uyari">
        {t('Kaybolan bir cihazı listeden çıkardığında ona artık yeni parola gitmez. O cihazın gördüğü parolaları sitelerde değiştirmeni öneririz.')}
      </Notice>

      <DeviceDialog device={peer} onClose={() => setSelected(undefined)} />
      <SelfDialog device={self} onClose={() => setSelected(undefined)} />
      <ResetDeviceDialog open={rejoining} onClose={() => setRejoining(false)} rejoin />
    </Screen>
  );
}

function DeviceIcon({ device }: { device: DeviceView }) {
  return (
    <Box
      component="span"
      sx={{
        width: 46,
        height: 46,
        flex: 'none',
        borderRadius: radius('small', 12),
        bgcolor: device.isSelf ? colors.primaryTint : colors.elevated,
        color: device.isSelf ? colors.primaryLight : colors.text,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon name={isDesktopPlatform(device.info.platform) ? 'dizustu' : 'telefon'} size={22} />
    </Box>
  );
}

function kindLabel(device: DeviceView): string {
  return isDesktopPlatform(device.info.platform)
    ? t('{platform} · masaüstü ve Chrome eklentisi', { platform: platformLabel(device.info.platform) })
    : platformLabel(device.info.platform);
}

/**
 * Cihazdaki Codeyzer Pass'in sürümü, türünün altında soluk bir satır (KASA_VE_ANAHTARLAR.md 3.1 › Codeyzer Pass sürümü): bu cihazda
 * kendisinden, eşte duyurusundan. Bilinmiyorsa (önceki sürüm, tarayıcı) satır yok.
 */
function AppVersionLine({ device }: { device: DeviceView }) {
  const t = useT();
  if (!device.info.appVersion) return null;
  return (
    <Box component="span" sx={{ display: 'block', fontSize: 13, color: colors.muted }}>
      {t('Codeyzer Pass {version}', { version: device.info.appVersion })}
    </Box>
  );
}

/** Bulutların adı (marka, çevrilmez). */
const ROUTE_LABELS = { icloud: 'iCloud', drive: 'Google Drive' } as const;

/** Şu an hangi yoldan ulaşılır: aynı ağ ya da bulut kutusu (iki Apple cihazı arasında iCloud, Drive'dan okuyana Drive). */
function connectionLabel(device: DeviceView): string {
  if (device.nearby) return t('Aynı ağda');
  if (device.cloudRoute) return t('{route} üzerinden', { route: ROUTE_LABELS[device.cloudRoute] });
  return t('Şu an ulaşılamıyor');
}

/**
 * Ekleyende, eş kendisi henüz hiçbir cihaza duyurulmadıysa kartındaki not (POSTA_VE_BULUT.md 3.8 › Yeni cihazın duyurusu).
 * Durumdaki duyuru bilgisi peerStatusFor'da (kenar çubuğuyla aynı). Normal kullanımda yok.
 */
function useUnannounced(device: DeviceView | undefined): string | undefined {
  const { devices } = useAppState();
  if (!device || device.isSelf) return undefined;
  const self = devices.find((other) => other.isSelf);
  return self && unannouncedDevices(devices).some((other) => other.deviceId === device.info.deviceId) ? unannouncedNotice(device.info.name, self.info.name) : undefined;
}

function DeviceCard({ device, detail, onOpen }: { device: DeviceView; detail?: string; onOpen?(): void }) {
  const t = useT();
  const state = useAppState();
  const unannounced = useUnannounced(device);
  const offset = clockOffsetLabel(device.clockOffsetMs);
  const status = device.isSelf ? undefined : peerStatusFor(state, device, Date.now());
  const clock = clockNotice(device);
  // Kuantuma dayanıklı eşitlemeye hazır olmayan eş (3.14; desteklemiyor ya da uygulaması eski): sakin bir not ve ne
  // yapılacağı; bu cihazınki Ayarlar'da. Anahtar çelişkisi varsa önce o
  const quantum = device.isSelf ? undefined : (keyConflictNotice(device.keyConflict) ?? quantumNotice(device.quantum, device.info.platform));
  const content = (
    <>
      <DeviceIcon device={device} />
      <Box component="span" sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.5 }}>
        <Box component="span" sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Box component="span" sx={{ fontSize: 16, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {device.info.name}
          </Box>
          {device.isSelf && (
            // Uzun adda ad kısalır, etiket kısalmaz
            <Box component="span" sx={{ flex: 'none', display: 'inline-flex' }}>
              <Pill tone="accent" size="sm">
                {t('Bu cihaz')}
              </Pill>
            </Box>
          )}
        </Box>
        <Box component="span" sx={{ fontSize: 13, color: colors.muted }}>
          {detail ?? kindLabel(device)}
        </Box>
        {status && (
          <Box
            component="span"
            sx={{ display: 'flex', alignItems: 'center', gap: 0.75, fontSize: 13, fontWeight: 600, color: status.color }}
          >
            <PeerStatusIcon status={status} size={15} />
            {status.text}
          </Box>
        )}
        {status?.hint && (
          // Bekleyen değişiklik ne olunca gider; bulut yolu yoksa onu açacak ayar
          <Box component="span" sx={{ fontSize: 12, lineHeight: '17px', color: colors.muted }}>
            {status.hint}
          </Box>
        )}
        {offset && (
          <Pill tone="warning" icon="uyari" size="sm">
            {offset}
          </Pill>
        )}
        {clock && (
          // Saat farkı eşitlemeyi durdurdu: ne olduğu ve ne yapılacağı (ayrıntıda açıklamasıyla)
          <Box component="span" sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.75, fontSize: 12, lineHeight: '17px', color: colors.muted }}>
            <Icon name="uyari" size={14} style={{ marginTop: 1.5 }} />
            <Box component="span" sx={{ display: 'flex', flexDirection: 'column' }}>
              <span>{clock.title}</span>
              <span>{clock.fix}</span>
            </Box>
          </Box>
        )}
        {unannounced && (
          // Ekleyende: bu yeni cihazı diğerlerine yalnız bu cihaz tanıtabilir, henüz tanıtamadı
          <Box component="span" sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.75, fontSize: 12, lineHeight: '17px', color: colors.muted }}>
            <Icon name="bilgi" size={14} style={{ marginTop: 1.5, flex: 'none' }} />
            <span>{unannounced}</span>
          </Box>
        )}
        {quantum && (
          <Box component="span" sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.75, fontSize: 12, lineHeight: '17px', color: colors.muted }}>
            <Icon name="kalkan" size={14} style={{ marginTop: 1.5 }} />
            <Box component="span" sx={{ display: 'flex', flexDirection: 'column' }}>
              <span>{quantum.title}</span>
              <span>{quantum.fix}</span>
            </Box>
          </Box>
        )}
      </Box>
      {onOpen && <Icon name="ileri" color={colors.muted} />}
    </>
  );
  const cardSx = {
    width: '100%',
    display: 'flex',
    alignItems: 'center',
    gap: 1.75,
    p: '14px',
    borderRadius: radius('card', 18),
    bgcolor: colors.surface,
    border: `1px solid ${colors.border}`,
    boxSizing: 'border-box',
    color: colors.text,
    textAlign: 'left',
  } as const;
  return onOpen ? (
    <ButtonBase onClick={onOpen} sx={{ ...cardSx, justifyContent: 'flex-start', '&:hover': { bgcolor: colors.elevated } }}>
      {content}
    </ButtonBase>
  ) : (
    <Box sx={cardSx}>{content}</Box>
  );
}

const dialogPaper = { m: 2, p: 3, borderRadius: radius('dialog', 20), bgcolor: colors.surface, border: `1px solid ${colors.border}` };

/** Bu cihaz: adı değiştirilebilir (ad kimlik değildir); yeni ad eşitlemeyle diğer cihazlara gider. */
function SelfDialog({ device, onClose }: { device?: DeviceView; onClose(): void }) {
  const t = useT();
  const app = useVault();
  const run = useRun();
  const [name, setName] = useState('');
  useEffect(() => {
    if (device) setName(device.info.name);
  }, [device]);
  const trimmed = name.trim().replace(/\s+/g, ' ');

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const saved = await run(async () => {
      await app.renameDevice(trimmed);
      return true;
    });
    if (saved) onClose();
  };

  return (
    <Dialog open={Boolean(device)} onClose={onClose} fullWidth maxWidth="xs" aria-labelledby="bu-cihaz-basligi" slotProps={{ paper: { sx: dialogPaper } }}>
      {device && (
        <Box component="form" onSubmit={save} sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.75 }}>
            <DeviceIcon device={device} />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Box component="h2" id="bu-cihaz-basligi" sx={text.title2}>
                {t('Bu cihaz')}
              </Box>
              <Box component="span" sx={{ fontSize: 13, color: colors.muted }}>
                {kindLabel(device)}
              </Box>
              <AppVersionLine device={device} />
            </Box>
            <GhostIconButton icon="kapat" label={t('Kapat')} onClick={onClose} />
          </Box>
          <Field
            label={t('Cihaz adı')}
            value={name}
            onChange={(event) => setName(event.target.value)}
            inputProps={{ maxLength: 40, autoComplete: 'off', spellCheck: false }}
          />
          <Box component="p" sx={{ m: 0, fontSize: 13, lineHeight: '18px', color: colors.muted }}>
            {t('Diğer cihazların bu cihazı bu adla görür; yeni ad eşitlemeyle onlara da gider.')}
          </Box>
          <Button type="submit" variant="contained" disabled={!trimmed || trimmed === device.info.name}>
            {t('Kaydet')}
          </Button>
        </Box>
      )}
    </Dialog>
  );
}

/** Eş cihazın ayrıntısı: eşitleme bilgisi, elle eşitleme, listeden çıkarma. */
function DeviceDialog({ device, onClose }: { device?: DeviceView; onClose(): void }) {
  const t = useT();
  const app = useVault();
  const run = useRun();
  const state = useAppState();
  const { devices } = state;
  const [confirm, setConfirm] = useState(false);
  const [letters, setLetters] = useState(false);
  useEffect(() => setLetters(false), [device?.info.deviceId]);
  // Onunla birlikte çıkarılacaklar: yalnız onun üzerinden tanınan cihazlardan seçilenler (inceleme bulgusu G3)
  const [together, setTogether] = useState<ReadonlySet<string>>(new Set());
  const unannounced = useUnannounced(device);
  const notice = device ? removeDeviceNotice(device, devices) : undefined;
  const quantum = device ? (keyConflictNotice(device.keyConflict) ?? quantumNotice(device.quantum, device.info.platform)) : undefined;
  const clock = device ? clockNotice(device) : undefined;
  const chosen = notice?.dependents.filter((dependent) => together.has(dependent.deviceId)).map((dependent) => dependent.deviceId) ?? [];

  const toggle = (deviceId: string) =>
    setTogether((current) => {
      const next = new Set(current);
      if (!next.delete(deviceId)) next.add(deviceId);
      return next;
    });

  const remove = async () => {
    if (!device) return;
    setConfirm(false);
    const removed = await run(async () => {
      await app.removeDevice(device.info.deviceId, chosen);
      return true;
    });
    if (removed) onClose();
  };

  return (
    <Dialog
      open={Boolean(device)}
      onClose={onClose}
      fullWidth
      maxWidth="xs"
      aria-labelledby="cihaz-basligi"
      slotProps={{ paper: { sx: dialogPaper } }}
    >
      {device && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.75 }}>
            <DeviceIcon device={device} />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Box component="h2" id="cihaz-basligi" sx={{ ...text.title2, overflowWrap: 'anywhere' }}>
                {device.info.name}
              </Box>
              <Box component="span" sx={{ fontSize: 13, color: colors.muted }}>
                {kindLabel(device)}
              </Box>
              <AppVersionLine device={device} />
            </Box>
            <GhostIconButton icon="kapat" label={t('Kapat')} onClick={onClose} />
          </Box>
          <Box component="dl" sx={{ m: 0, display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '8px 16px', fontSize: 14 }}>
            {/* Kartta görünen bekleyen değişiklik penceride de (incelemenin önerisi): kaç değişiklik, ne olunca gider */}
            {(() => {
              const status = peerStatusFor(state, device, Date.now());
              return (
                <>
                  <Box component="dt" sx={{ color: colors.muted }}>
                    {t('Durum')}
                  </Box>
                  <Box component="dd" sx={{ m: 0, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
                    <Box component="span" sx={{ color: status.icon === 'onay' ? colors.text : status.color, fontWeight: status.icon === 'onay' ? 400 : 600 }}>
                      {status.icon === 'onay' ? status.label : status.text}
                    </Box>
                    {status.hint && (
                      <Box component="span" sx={{ fontSize: 13, lineHeight: '18px', color: colors.muted }}>
                        {status.hint}
                      </Box>
                    )}
                  </Box>
                </>
              );
            })()}
            {/* Bu cihaza giden mektuplar: nerede bekliyorlar, hangi kayıtların hangi hali (POSTA_VE_BULUT.md 3.8 › Mektuplar). Yalnız
                bir şey beklerken: "Durum" zaten söyler, boşken "Bekleyen değişiklik yok" onu tekrarlıyordu; sayı da kartınkiyle
                (kayıt başına) çelişiyordu (ajan incelemesi, 25 Aralık 2026) */}
            {(device.waiting.letters ?? 0) > 0 && (
              <>
                <Box component="dt" sx={{ color: colors.muted }}>
                  {t('Bekleyen değişiklikler')}
                </Box>
                <Box component="dd" sx={{ m: 0 }}>
                  <ButtonBase
                    onClick={() => setLetters(true)}
                    aria-haspopup="dialog"
                    sx={{ ...touchArea(20), gap: 0.5, borderRadius: radius('control', 8), fontSize: 14, fontWeight: 600, color: colors.primaryLight }}
                  >
                    {t('Göster')}
                    <Icon name="ileri" size={14} />
                  </ButtonBase>
                </Box>
              </>
            )}
            <Box component="dt" sx={{ color: colors.muted }}>
              {t('Son eşitleme')}
            </Box>
            <Box component="dd" sx={{ m: 0 }}>
              {device.lastSyncAt ? `${momentLabel(device.lastSyncAt)}${device.via && device.via !== 'lan' ? ` · ${ROUTE_LABELS[device.via]}` : ''}` : t('Henüz yok')}
            </Box>
            <Box component="dt" sx={{ color: colors.muted }}>
              {t('Bağlantı')}
            </Box>
            <Box component="dd" sx={{ m: 0 }}>
              {connectionLabel(device)}
            </Box>
            {/* Kasaya kimin, ne zaman eklediği (inceleme bulgusu H1); kasayı kuran cihazda yok */}
            {device.addedBy && (
              <>
                <Box component="dt" sx={{ color: colors.muted }}>
                  {t('Ekleyen')}
                </Box>
                <Box component="dd" sx={{ m: 0, overflowWrap: 'anywhere' }}>
                  {device.addedBy.deviceId === devices.find((other) => other.isSelf)?.info.deviceId ? t('Bu cihaz') : device.addedBy.name}
                </Box>
              </>
            )}
            {device.addedAt !== undefined && (
              <>
                <Box component="dt" sx={{ color: colors.muted }}>
                  {t('Eklenme')}
                </Box>
                <Box component="dd" sx={{ m: 0 }}>
                  {dateTimeLabel(device.addedAt)}
                </Box>
              </>
            )}
            <Box component="dt" sx={{ color: colors.muted }}>
              {t('Saat')}
            </Box>
            <Box component="dd" sx={{ m: 0 }}>
              {/* "Saat · Saati 7 dk ileri" tekrar ediyor ve sonucu söylemiyordu (incelemenin önerisi) */}
              {(() => {
                const amount = clockOffsetAmount(device.clockOffsetMs);
                return amount ? t('{amount} · doğrulama kodları tutmayabilir', { amount }) : t('Uyumlu');
              })()}
            </Box>
          </Box>
          {clock && (
            <Notice>
              <Box component="strong" sx={{ display: 'block', color: colors.text, fontWeight: 600 }}>
                {clock.title}
              </Box>
              {clock.detail} {clock.fix}
            </Notice>
          )}
          {unannounced && (
            <Notice tone="neutral" icon="bilgi">
              {unannounced}
            </Notice>
          )}
          {quantum && (
            <Notice tone="neutral" icon="kalkan">
              <Box component="strong" sx={{ display: 'block', color: colors.text, fontWeight: 600 }}>
                {quantum.title}
              </Box>
              {quantum.detail} {quantum.fix}
            </Notice>
          )}
          {/* Hazır ve çelişkisiz eşte kısa, sakin bir satır (KARMA_MUHUR.md 3.14 › gösterge; 26 Aralık 2026): kartta yok, normal
              kullanımda listede görünmez (ARAYUZ_KURALLARI.md 5.11); not varsa onun yerine not */}
          {!quantum && peerProtected(device) && (
            <Box component="p" sx={{ m: 0, display: 'flex', alignItems: 'center', gap: 1, fontSize: 13, lineHeight: '18px', color: colors.muted }}>
              <Icon name="kalkan" size={16} color={colors.muted} />
              {t('Kuantuma karşı korunuyor')}
            </Box>
          )}
          {device.nearby && (
            <Button variant="outlined" onClick={() => void run(() => app.syncNow())} disabled={device.syncing}>
              <Icon name="esitle" size={18} />
              {t('Şimdi eşitle')}
            </Button>
          )}
          <Button
            variant="outlined"
            color="error"
            onClick={() => {
              setTogether(new Set());
              setConfirm(true);
            }}
          >
            {t('Listeden çıkar')}
          </Button>
          <LettersDialog device={device} open={letters} onClose={() => setLetters(false)} />
        </Box>
      )}
      <ConfirmDialog
        open={confirm}
        title={notice?.title ?? t('Cihaz çıkarılsın mı?')}
        message={notice?.message ?? ''}
        confirmLabel={notice?.confirmLabel(chosen.length) ?? t('Listeden çıkar')}
        onConfirm={() => void remove()}
        onClose={() => setConfirm(false)}
      >
        {notice?.note && (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
            <Notice>{notice.note}</Notice>
            <Box component="ul" aria-label={t('Birlikte çıkarılacak cihazlar')} sx={{ m: 0, p: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 1 }}>
              {notice.dependents.map((dependent) => {
                const checked = together.has(dependent.deviceId);
                return (
                  <Box component="li" key={dependent.deviceId}>
                    <ButtonBase
                      role="checkbox"
                      aria-checked={checked}
                      onClick={() => toggle(dependent.deviceId)}
                      sx={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1.5,
                        p: 1.25,
                        borderRadius: radius('control', 14),
                        textAlign: 'left',
                        bgcolor: colors.elevated,
                        border: `1px solid ${checked ? colors.danger : colors.border}`,
                        '&.Mui-focusVisible': { outline: `2px solid ${accent.ring}`, outlineOffset: 2 },
                      }}
                    >
                      <Box
                        component="span"
                        sx={{
                          width: 22,
                          height: 22,
                          flex: 'none',
                          borderRadius: radius('small', 7),
                          boxSizing: 'border-box',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          bgcolor: checked ? colors.danger : 'transparent',
                          border: `1.5px solid ${checked ? colors.danger : colors.muted}`,
                        }}
                      >
                        {checked && <Icon name="onay" size={16} color="#FFFFFF" strokeWidth={2.5} />}
                      </Box>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Box sx={{ fontSize: 15, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {dependent.name}
                        </Box>
                        <Box sx={{ fontSize: 13, color: colors.muted }}>{dependent.detail}</Box>
                      </Box>
                    </ButtonBase>
                  </Box>
                );
              })}
            </Box>
          </Box>
        )}
      </ConfirmDialog>
    </Dialog>
  );
}
