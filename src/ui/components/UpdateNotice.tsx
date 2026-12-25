import React from 'react';
import { Box, Button, LinearProgress } from '@mui/material';
import { updateBannerView, type UpdateBannerView } from '../../app/updates';
import type { UpdateFailure } from '../../services/update/UpdateService';
import type { MsgId } from '../../i18n';
import { useRun, useUpdateMonitor, useUpdates } from '../AppContext';
import { percentLabel } from '../format';
import { colors } from '../theme/tokens';
import { radius } from '../theme/styles';
import { GhostIconButton } from './Controls';
import { Icon } from './Icon';
import { useT } from '../i18n';

const FAILURES: Record<UpdateFailure, MsgId> = {
  signature: 'Güncellemenin imzası doğrulanamadı: indirilen dosya silindi, güncelleme kurulmadı.',
  install: 'Güncelleme kurulamadı.',
  other: 'Güncelleme indirilemedi.',
};

/** Şeridin gösterdiği aşama (gizli olmayan). */
export type ShownUpdate = Exclude<UpdateBannerView, { kind: 'hidden' }>;

/**
 * Gösterilecek güncelleme aşaması; desteklemeyen platformda ya da gösterilecek bir şey yokken null. Ne çizileceği saf:
 * src/app/updates.ts › updateBannerView (denetim, güncel ve arka plan hatası sessiz; kapatılan aşama bir daha çizilmez,
 * sonraki aşama ve elle denetim geri getirir).
 */
export function useUpdateBanner(): ShownUpdate | null {
  const { supported, status, dismissed } = useUpdates();
  const view = updateBannerView(status, dismissed);
  return supported && view.kind !== 'hidden' ? view : null;
}

/** Başlık ve ipucu: kart da şerit de aynı metinleri kullanır. */
function useUpdateText(view: ShownUpdate): { title: string; hint?: string } {
  const t = useT();
  const { store } = useUpdates();
  const title =
    view.kind === 'available'
      ? t('Yeni sürüm: {version}', { version: view.version })
      : view.kind === 'downloading'
        ? view.percent === undefined
          ? t('Güncelleme indiriliyor…')
          : t('Güncelleme indiriliyor… {percent}', { percent: percentLabel(view.percent) })
        : view.kind === 'ready'
          ? view.version
            ? t('{version} kurulmaya hazır', { version: view.version })
            : t('Güncelleme kurulmaya hazır')
          : t(FAILURES[view.failure]);
  const hint =
    view.kind === 'available'
      ? store
        ? t('Güncelleme mağazadan kurulur.')
        : t('İndirdikten sonra yeniden başlatınca ya da uygulamadan çıkınca kurulur.')
      : view.kind === 'ready'
        ? t('Yeniden başlatınca ya da uygulamadan çıkınca kurulur.')
        : undefined;
  return { title, hint };
}

function UpdateIcon({ view }: { view: ShownUpdate }) {
  const failed = view.kind === 'failed';
  return <Icon name={failed ? 'uyari' : view.kind === 'ready' ? 'yenile' : 'indir'} color={failed ? colors.warning : colors.primaryText} strokeWidth={2} style={{ marginTop: 1, flex: 'none' }} />;
}

/** Aşamanın düğmeleri: İndir (mobilde Güncelle) ve Sürüm notları, Yeniden başlat ya da Tekrar dene. İndirirken düğme yok. */
function UpdateActions({ view }: { view: ShownUpdate }) {
  const t = useT();
  const monitor = useUpdateMonitor();
  const { store } = useUpdates();
  const run = useRun();
  if (view.kind === 'downloading') return null;
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center' }}>
      {view.kind === 'available' && (
        <Button size="small" variant="contained" onClick={() => void run(() => monitor.download())}>
          {store ? t('Güncelle') : t('İndir')}
        </Button>
      )}
      {view.kind === 'available' && view.notesUrl && (
        // Sürüm sayfası sistemin tarayıcısında açılır (ana süreç https bağlantısını tarayıcıya verir)
        <Button size="small" variant="outlined" component="a" href={view.notesUrl} target="_blank" rel="noopener noreferrer">
          {t('Sürüm notları')}
        </Button>
      )}
      {view.kind === 'ready' && (
        <Button size="small" variant="contained" onClick={() => void run(() => monitor.install())}>
          {t('Yeniden başlat')}
        </Button>
      )}
      {view.kind === 'failed' && (
        <Button size="small" variant="contained" onClick={() => void run(() => monitor.download())}>
          {t('Tekrar dene')}
        </Button>
      )}
    </Box>
  );
}

function DownloadProgress({ view, edge }: { view: ShownUpdate; edge?: boolean }) {
  const t = useT();
  if (view.kind !== 'downloading') return null;
  return (
    <LinearProgress
      variant={view.percent === undefined ? 'indeterminate' : 'determinate'}
      value={view.percent ?? 0}
      aria-label={t('Güncelleme indiriliyor…')}
      sx={
        edge
          ? { position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, bgcolor: 'transparent' }
          : { height: 4, borderRadius: 2, bgcolor: colors.elevated, mr: 1 }
      }
    />
  );
}

/**
 * Güncelleme kartı (dar düzen: telefon; masaüstü: MASAUSTU_UYGULAMASI.md 7.11; iPhone ve Android: DUYURU_BILDIRIMLERI.md 17).
 * Otomatik indirme yok: yeni sürüm bulununca sürüm, kullanıcının dilindeki özet ve "İndir"; indirilirken yüzde; indirilip
 * imzası doğrulanınca "Yeniden başlat" (çıkışta da kurulur); kullanıcının başlattığı indirme ya da kurulum düşerse sebebi ve
 * "Tekrar dene". Mobilde güncellemeyi mağaza yapar: "Güncelle" kurulumun mağazasını açar. Kasa, kilit ve Ayarlar ekranında;
 * geniş düzende bunun yerine en üstte şerit (UpdateStrip); desteklemeyen platformda hiç görünmez.
 */
export function UpdateNotice() {
  const view = useUpdateBanner();
  return view ? <UpdateCard view={view} /> : null;
}

function UpdateCard({ view }: { view: ShownUpdate }) {
  const t = useT();
  const monitor = useUpdateMonitor();
  const { title, hint } = useUpdateText(view);
  const failed = view.kind === 'failed';

  // Canlı bölge değil (5.3, inceleme bulgusu A17): indirmenin yüzdesi kendiliğinden değişir, ekran okuyucu her adımı okurdu
  return (
    <Box
      sx={{
        display: 'flex',
        gap: 1.5,
        p: '14px',
        pr: '6px',
        borderRadius: radius('card', 14),
        textAlign: 'left',
        bgcolor: failed ? colors.warningPanel : colors.surface,
        border: `1px solid ${failed ? colors.warningPanelBorder : colors.border}`,
      }}
    >
      <UpdateIcon view={view} />
      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
        <Box component="p" sx={{ m: 0, fontSize: 14, lineHeight: '20px', fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: failed ? colors.warningPanelText : colors.text }}>
          {title}
        </Box>
        {view.kind === 'available' && view.notes.length > 0 && (
          <Box component="ul" sx={{ m: 0, pl: 2.25, display: 'flex', flexDirection: 'column', gap: 0.5, fontSize: 13, lineHeight: '19px', color: colors.muted }}>
            {view.notes.map((note, index) => (
              <li key={index}>{note}</li>
            ))}
          </Box>
        )}
        {hint && (
          <Box component="p" sx={{ m: 0, fontSize: 13, lineHeight: '19px', color: colors.muted }}>
            {hint}
          </Box>
        )}
        <DownloadProgress view={view} />
        <UpdateActions view={view} />
      </Box>
      <Box sx={{ mt: '-8px' }}>
        <GhostIconButton icon="kapat" label={t('Kapat')} onClick={() => monitor.dismiss()} />
      </Box>
    </Box>
  );
}

/**
 * Geniş düzende (masaüstü, yatay tablet) içerik alanının en üstündeki şerit (kullanıcının isteği, 3 Aralık 2026: dar
 * sütundaki kart çirkin duruyordu): başlık çubuğunun altında, tam genişlikte. Başlık, altında notların özeti alt alta ve
 * kesilmeden (en çok 4 madde; iki satıra sığdırılınca sonu okunmuyordu), notu olmayan aşamada kurulumun ne zaman olacağı;
 * sağda düğmeler ve ✕; indirirken alt kenarında ilerleme çizgisi. Kasa açıkken DesktopShell, kilitliyken LockScreen
 * (Page › banner) koyar.
 */
export function UpdateStrip({ view }: { view: ShownUpdate }) {
  const t = useT();
  const monitor = useUpdateMonitor();
  const { title, hint } = useUpdateText(view);
  const failed = view.kind === 'failed';
  const notes = view.kind === 'available' ? view.notes : [];

  // Canlı bölge değil (5.3, inceleme bulgusu A17)
  return (
    <Box
      component="section"
      aria-label={t('Güncelleme')}
      sx={{
        position: 'relative',
        display: 'flex',
        alignItems: notes.length > 0 ? 'flex-start' : 'center',
        gap: 1.5,
        minHeight: 56,
        boxSizing: 'border-box',
        pl: 3,
        pr: 1.5,
        py: 1.25,
        bgcolor: failed ? colors.warningPanel : colors.surface,
        borderTop: `1px solid ${failed ? colors.warningPanelBorder : colors.border}`,
        borderBottom: `1px solid ${failed ? colors.warningPanelBorder : colors.border}`,
      }}
    >
      <UpdateIcon view={view} />
      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
        <Box component="p" sx={{ m: 0, fontSize: 14, lineHeight: '20px', fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: failed ? colors.warningPanelText : colors.text }}>
          {title}
        </Box>
        {notes.length > 0 ? (
          <Box component="ul" sx={{ m: 0, pl: 2.25, display: 'flex', flexDirection: 'column', gap: 0.25, fontSize: 13, lineHeight: '19px', color: colors.muted }}>
            {notes.map((note, index) => (
              <li key={index}>{note}</li>
            ))}
          </Box>
        ) : (
          hint && (
            <Box component="p" sx={{ m: 0, fontSize: 13, lineHeight: '19px', color: colors.muted }}>
              {hint}
            </Box>
          )
        )}
      </Box>
      <Box sx={{ flex: 'none' }}>
        <UpdateActions view={view} />
      </Box>
      <GhostIconButton icon="kapat" label={t('Kapat')} onClick={() => monitor.dismiss()} />
      <DownloadProgress view={view} edge />
    </Box>
  );
}
