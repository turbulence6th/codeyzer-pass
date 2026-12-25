import React, { useEffect, useId, useLayoutEffect, useMemo, useState } from 'react';
import { Box, ButtonBase } from '@mui/material';
import InfiniteScroll from 'react-infinite-scroll-component';
import {
  componentText,
  loadLicenseNotices,
  matchesNotice,
  type ComponentNotice,
  type ComponentPlace,
  type LicenseNotices,
  type PackageNotice,
} from '../../app/licenseNotices';
import { BackLink, Notice, SearchField } from '../components/Controls';
import { Icon } from '../components/Icon';
import { Screen } from '../components/Screen';
import { useIsDesktop } from '../hooks';
import { CONTENT_SCROLL_ID } from '../layout/DesktopShell';
import { MIN_TOUCH, radius, text } from '../theme/styles';
import { colors, fonts } from '../theme/tokens';
import type { MsgId } from '../../i18n';
import { useT } from '../i18n';
import { Group } from './SettingsScreen';

/** Paket listesi parça parça çizilir (5.4); lisans metni yalnız açılan satırda çizilir. */
const PAGE_SIZE = 40;

/** Bileşenin bulunduğu uygulama (bilesenler.mjs › where). */
const PLACE_LABELS: Record<ComponentPlace, MsgId> = {
  android: 'Android uygulamasında',
  desktop: 'Masaüstü uygulamasında',
  mobile: 'iPhone ve Android uygulamalarında',
  all: 'Bütün uygulamalarda ve eklentide',
};

type Loaded = { state: 'loading' } | { state: 'failed' } | { state: 'ready'; notices: LicenseNotices };

/**
 * Ayarlar › Genel › Üçüncü taraf lisansları (ARAYUZ_KURALLARI.md 5.10): derlemenin ürettiği bildirim (lisanslar.json,
 * paketin içinde; ağa gidilmez). Önce npm paketleri ad, sürüm ve lisansıyla, sonra npm'den gelmeyen platform bileşenleri
 * (Electron ve Chromium'un lisans dosyaları masaüstünün paketinde, Android'in kütüphaneleri, Public Suffix List). Satıra
 * dokununca tam metin açılır; birden çok satır açık kalabilir.
 */
export function LicensesScreen() {
  const t = useT();
  const desktop = useIsDesktop();
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());

  // Sayfa baştan açılır, çıkarken de başa dönülür: Ayarlar uzun listenin kaydırma konumunda açılmasın (geniş düzende
  // pencere değil içerik alanı kayar)
  useLayoutEffect(() => {
    const toTop = () => {
      window.scrollTo(0, 0);
      document.getElementById(CONTENT_SCROLL_ID)?.scrollTo(0, 0);
    };
    toTop();
    return toTop;
  }, []);

  useEffect(() => {
    let active = true;
    loadLicenseNotices().then(
      (notices) => {
        if (active) setLoaded({ state: 'ready', notices });
      },
      (error: unknown) => {
        console.warn('Lisans bildirimi okunamadı', error);
        if (active) setLoaded({ state: 'failed' });
      }
    );
    return () => {
      active = false;
    };
  }, []);

  const notices = loaded.state === 'ready' ? loaded.notices : undefined;
  const packages = useMemo(() => notices?.packages.filter((notice) => matchesNotice(notice, query)) ?? [], [notices, query]);
  const components = useMemo(() => notices?.components.filter((notice) => matchesNotice(notice, query)) ?? [], [notices, query]);
  const shown = packages.slice(0, limit);
  const more = shown.length < packages.length;
  const toggle = (key: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  return (
    <Screen gap={2}>
      <BackLink to="/ayarlar/hakkinda" label={t('Hakkında ve destek')} />
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
        <Box component="h1" sx={text.title1}>
          {t('Üçüncü taraf lisansları')}
        </Box>
        <Box component="p" sx={text.muted}>
          {t('Codeyzer Pass aşağıdaki yazılımları ve yazı tiplerini kullanır. Lisans metni için birini seç.')}
        </Box>
      </Box>

      {loaded.state === 'failed' && <Notice>{t('Lisans bildirimi okunamadı.')}</Notice>}
      {notices && (
        <>
          <SearchField
            value={query}
            onChange={(value) => {
              setQuery(value);
              setLimit(PAGE_SIZE);
            }}
            placeholder={t('Paket ya da lisans ara')}
            label={t('Lisanslarda ara')}
          />
          {packages.length === 0 && components.length === 0 && (
            <Box component="p" sx={{ ...text.muted, py: 2, textAlign: 'center' }}>
              {t('Sonuç yok.')}
            </Box>
          )}
          {packages.length > 0 && (
            // Geniş düzende pencere değil içerik alanı kayar (DesktopShell); dar düzende pencere
            <InfiniteScroll
              dataLength={shown.length}
              next={() => setLimit((current) => current + PAGE_SIZE)}
              hasMore={more}
              loader={null}
              scrollableTarget={desktop ? CONTENT_SCROLL_ID : undefined}
              style={{ overflow: 'visible' }}
            >
              <Group title={t('Paketler')}>
                {shown.map((notice) => {
                  const key = `paket:${notice.name}@${notice.version}`;
                  return <PackageRow key={key} notice={notice} open={open.has(key)} onToggle={() => toggle(key)} />;
                })}
              </Group>
            </InfiniteScroll>
          )}
          {/* Paketlerin hepsi çizilince: sonsuz kaydırma sürerken altına girip yer değiştirmesin */}
          {components.length > 0 && !more && (
            <Group title={t('Platform bileşenleri')}>
              {components.map((notice) => {
                const key = `bilesen:${notice.name}`;
                return <ComponentRow key={key} notice={notice} licenseTexts={notices.licenseTexts} open={open.has(key)} onToggle={() => toggle(key)} />;
              })}
            </Group>
          )}
        </>
      )}
    </Screen>
  );
}

function PackageRow({ notice, open, onToggle }: { notice: PackageNotice; open: boolean; onToggle(): void }) {
  const t = useT();
  const id = useId();
  return (
    <Box component="li">
      <RowButton title={notice.name} detail={`${notice.version} · ${notice.license ?? t('Bilinmiyor')}`} open={open} controls={id} onClick={onToggle} />
      {open && (
        <Box id={id} sx={{ px: '14px', pb: 1.5 }}>
          {notice.text ? (
            <LicenseText>{notice.text}</LicenseText>
          ) : (
            // Lisans dosyası olmayan paket: package.json'daki lisans ve yazar
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5, fontSize: 13, lineHeight: '19px', color: colors.muted }}>
              <Box component="p" sx={{ m: 0 }}>
                {t('Pakette lisans metni yok.')}
              </Box>
              {notice.license && (
                <Box component="p" sx={{ m: 0 }}>
                  {t('Lisans')}: {notice.license}
                </Box>
              )}
              {notice.author && (
                <Box component="p" sx={{ m: 0, overflowWrap: 'anywhere' }}>
                  {t('Yazar')}: {notice.author}
                </Box>
              )}
            </Box>
          )}
        </Box>
      )}
    </Box>
  );
}

function ComponentRow({
  notice,
  licenseTexts,
  open,
  onToggle,
}: {
  notice: ComponentNotice;
  licenseTexts: Record<string, string>;
  open: boolean;
  onToggle(): void;
}) {
  const t = useT();
  const id = useId();
  const body = componentText(notice, licenseTexts);
  return (
    <Box component="li">
      <RowButton title={notice.name} detail={`${notice.license} · ${t(PLACE_LABELS[notice.where])}`} open={open} controls={id} onClick={onToggle} />
      {open && (
        <Box id={id} sx={{ px: '14px', pb: 1.5, display: 'flex', flexDirection: 'column', gap: 1 }}>
          {notice.file && (
            <Box component="p" sx={{ m: 0, fontSize: 13, lineHeight: '19px', color: colors.muted, overflowWrap: 'anywhere' }}>
              {t('Lisans metni uygulamayla birlikte kurulur: {file}.', { file: notice.file })}
            </Box>
          )}
          {body && <LicenseText>{body}</LicenseText>}
          {notice.url && (
            // Sistemin tarayıcısında açılır (masaüstünde ana süreç https'i tarayıcıya verir, mobilde Capacitor)
            <Box
              component="a"
              href={notice.url}
              target="_blank"
              rel="noopener noreferrer"
              sx={{ alignSelf: 'flex-start', minHeight: MIN_TOUCH, display: 'inline-flex', alignItems: 'center', fontSize: 13, color: colors.primaryText, overflowWrap: 'anywhere' }}
            >
              {notice.url}
            </Box>
          )}
        </Box>
      )}
    </Box>
  );
}

/** Açılıp kapanan satır: ad ve altında soluk ayrıntı (sürüm, lisans); uzun ad satıra sığmazsa kırılır. */
function RowButton({ title, detail, open, controls, onClick }: { title: string; detail: string; open: boolean; controls: string; onClick(): void }) {
  return (
    <ButtonBase
      onClick={onClick}
      aria-expanded={open}
      aria-controls={open ? controls : undefined}
      sx={{ width: '100%', minHeight: 56, py: 1, pl: '14px', pr: '12px', gap: 1.5, justifyContent: 'flex-start', textAlign: 'left', color: colors.text }}
    >
      <Box component="span" sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
        <Box component="span" sx={{ fontSize: 15, fontWeight: 600, overflowWrap: 'anywhere' }}>
          {title}
        </Box>
        <Box component="span" sx={{ fontSize: 13, color: colors.muted, overflowWrap: 'anywhere' }}>
          {detail}
        </Box>
      </Box>
      <Icon name="ileri" size={18} color={colors.muted} style={{ transform: open ? 'rotate(90deg)' : undefined, transition: 'transform 120ms' }} />
    </ButtonBase>
  );
}

/** Lisans metni olduğu gibi: satırları ve girintisi korunur, dar ekranda uzun satır kırılır. */
function LicenseText({ children }: { children: string }) {
  return (
    <Box
      component="pre"
      sx={{
        m: 0,
        p: 1.5,
        borderRadius: radius('card', 12),
        bgcolor: colors.ground,
        border: `1px solid ${colors.border}`,
        fontFamily: fonts.mono,
        fontVariantLigatures: 'none',
        fontSize: 12,
        lineHeight: '18px',
        color: colors.muted,
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
      }}
    >
      {children}
    </Box>
  );
}
