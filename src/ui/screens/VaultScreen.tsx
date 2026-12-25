import React, { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Box, Button, ButtonBase } from '@mui/material';
import InfiniteScroll from 'react-infinite-scroll-component';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { recordBadge, recordTitle } from '../../app/recordView';
import type { RecordSummary } from '../../app/recordSummary';
import { recordIcon } from '../../app/siteIcons';
import { useAppState, useCopy, useCopyField, useRun, useVault } from '../AppContext';
import { ADD_BUTTON } from '../bottomLayout';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FilterChip, GhostIconButton, Notice, SearchField } from '../components/Controls';
import { Icon } from '../components/Icon';
import { ConflictNotice } from '../components/ConflictNotice';
import { FirstSteps, FirstStepsDialogs, useFirstSteps } from '../components/FirstSteps';
import { emptyVaultLead } from '../../app/firstSteps';
import { NewDevicesNotice } from '../components/NewDevicesNotice';
import { useVaultHint, VaultHintCard } from '../components/VaultHint';
import { UpdateNotice } from '../components/UpdateNotice';
import { Pill } from '../components/Pill';
import { RecordAvatar } from '../components/RecordAvatar';
import { Screen } from '../components/Screen';
import { PermissionNotice, SyncPill } from '../components/SyncPill';
import { useVaultList, VaultFilter } from '../hooks';
import { chipScrollLeft } from '../vaultFilters';
import { radius, text } from '../theme/styles';
import { accent, colors } from '../theme/tokens';
import { RecordFormDialog } from './RecordFormDialog';
import type { MsgId } from '../../i18n';
import { useT } from '../i18n';

/** Uzun kasalarda liste parça parça çizilir (sonsuz kaydırma). */
export const PAGE_SIZE = 60;

/**
 * Kayda girip dönünce (ya da başka sekmeden gelince) liste kaldığı yerden sürer: arama, filtre, çizilen satır sayısı ve
 * kaydırma konumu; geniş düzende seçili kayıt da. Kasa açık kaldıkça yaşar (UnlockedRoutes tutar), kilitlenince sıfırlanır.
 */
export interface ListMemory {
  query: string;
  filter: VaultFilter;
  limit: number;
  scrollY: number;
  /** Geniş düzen (DesktopVault): seçili kayıt ve liste bölmesinin kaydırma konumu. */
  selectedId?: string;
  listScrollTop: number;
}

export const newListMemory = (): ListMemory => ({ query: '', filter: 'all', limit: PAGE_SIZE, scrollY: 0, listScrollTop: 0 });

export const ListMemoryContext = React.createContext<ListMemory | undefined>(undefined);

/** Mobil kasa ekranı: arama, filtreler, kayıt satırları ve yeni kayıt düğmesi. */
export function VaultScreen() {
  const t = useT();
  const app = useVault();
  const state = useAppState();
  const navigate = useNavigate();
  const provided = useContext(ListMemoryContext);
  const [memory] = useState(() => provided ?? newListMemory());
  const list = useVaultList(state.records, memory);
  const [formOpen, setFormOpen] = useState(false);
  const [formName, setFormName] = useState<string>();
  const openForm = (name?: string) => {
    setFormName(name);
    setFormOpen(true);
  };
  // Kasa ekranının ipucu şeridi (5.13, 5.14) başlığın altında; "Kayıtların yalnız bu cihazda" varken "Sadece bu cihazda"
  // etiketi tekrar olur, gizlenir
  const { hint } = useVaultHint();
  const vaultEmpty = state.records.length === 0;

  useEffect(() => {
    memory.query = list.query;
    memory.filter = list.filter;
  }, [memory, list.query, list.filter]);

  useLayoutEffect(() => {
    // Satırlar bu çizimde hazır (çizilen sayı da hatırlanır): boyamadan önce kaldığı yere kaydırılır
    if (memory.scrollY > 0) window.scrollTo(0, memory.scrollY);
    const remember = () => {
      memory.scrollY = window.scrollY;
    };
    window.addEventListener('scroll', remember, { passive: true });
    // Ekran giderken hemen bırakılır: yeni sayfa kısa olunca tarayıcının kırptığı konum hatırlanmasın
    return () => window.removeEventListener('scroll', remember);
  }, [memory]);

  return (
    <Screen gap={1.75}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Box component="h1" sx={text.title1}>
          {t('Kasa')}
        </Box>
        <GhostIconButton icon="kilit" label={t('Kasayı kilitle')} onClick={() => app.lock()} bordered />
      </Box>
      <VaultHintCard />
      {!(hint?.kind === 'pair' && state.sync.kind === 'alone') && <SyncPill sync={state.sync} />}
      <PermissionNotice />
      {state.selfRemoved && <RemovedNotice />}
      <NewDevicesNotice />
      <ConflictNotice />
      <UnreadableNotice />
      <UpdateNotice />
      {/* Boş kasada arama ve yeni kayıt düğmesi yok: tek birincil iş "Parola ekle" (ARAYUZ_KURALLARI.md 5.18) */}
      {!vaultEmpty && (
        <>
          <SearchField
            value={list.query}
            onChange={list.setQuery}
            placeholder={t('Site, uygulama ya da kullanıcı adı ara')}
            label={t('Kasada ara')}
          />
          <FilterChips filter={list.filter} onChange={list.setFilter} counts={list.counts} visible={list.visible} />
        </>
      )}
      {list.items.length === 0 && state.records.length > 0 ? (
        // Arama bir şey bulduysa (yalnız filtre boş) aranan adla yeni kayıt önerilmez
        <NoResults query={list.counts.all === 0 ? list.query : ''} onClear={() => list.setQuery('')} onAdd={openForm} />
      ) : (
        <RecordRows records={list.items} empty={state.records.length === 0} memory={memory} onAdd={() => openForm()} />
      )}
      {/* Son satır yeni kayıt düğmesinin altında kalmasın */}
      {!vaultEmpty && <Box sx={{ height: 64, flex: 'none' }} aria-hidden="true" />}

      {!vaultEmpty && (
      <ButtonBase
        aria-label={t('Parola ekle')}
        onClick={() => openForm()}
        sx={{
          position: 'fixed',
          right: 20,
          // Alt menünün üstünde; bildirimler bunun da üstünde açılır (bottomLayout.ts)
          bottom: `calc(env(safe-area-inset-bottom) + ${ADD_BUTTON.bottom}px)`,
          width: ADD_BUTTON.size,
          height: ADD_BUTTON.size,
          borderRadius: radius('control', 18),
          bgcolor: accent.fill,
          color: '#FFFFFF',
          boxShadow: '0 10px 24px rgba(0, 0, 0, 0.45)',
          zIndex: 5,
          '&:hover': { bgcolor: accent.fillHover },
        }}
      >
        <Icon name="ekle" size={26} strokeWidth={2.2} />
      </ButtonBase>
      )}
      <RecordFormDialog open={formOpen} initialName={formName} onClose={() => setFormOpen(false)} onSaved={(id) => navigate(`/kasa/${id}`)} />
      <FirstStepsDialogs />
    </Screen>
  );
}

export function RemovedNotice() {
  const t = useT();
  return (
    <Notice>
      {t('Bu cihaz kasadan çıkarıldı. Kayıtlar burada duruyor ama artık eşitlenmiyor. Burada yaptığın değişiklikler varsa önce şifreli yedek al. Yeniden eklemek için Ayarlar › Bu cihazdaki kasayı sil, sonra “Diğer cihazımdan bağlan”ı seç.')}
    </Notice>
  );
}

/**
 * Bu cihazda okunamayan kayıtlar (inceleme bulgusu S17): listede görünmezler, satır olmasa tek cihazlı kasada sessizce
 * kaybolurlardı. Başka cihazda kopyası olan kayıt eşitlemede onarılır; olmayan onarılamaz, silinebilir. Silme diğer
 * cihazlardaki kopyayı da siler: önce sorulur. Masaüstü listesi de kullanır.
 */
export function UnreadableNotice() {
  const t = useT();
  const app = useVault();
  const run = useRun();
  const { unreadable, devices } = useAppState();
  const [asking, setAsking] = useState(false);
  if (unreadable.length === 0) return null;
  const count = unreadable.length;
  const paired = devices.some((device) => !device.isSelf);
  const message = paired
    ? count === 1
      ? t('Bir kayıt bu cihazda okunamıyor: diskteki kopyası bozulmuş. Diğer cihazlarında kopyası varsa eşitlenince onarılır.')
      : t('{count} kayıt bu cihazda okunamıyor: diskteki kopyaları bozulmuş. Diğer cihazlarında kopyaları varsa eşitlenince onarılır.', { count })
    : count === 1
      ? t('Bir kayıt bu cihazda okunamıyor: diskteki kopyası bozulmuş ve başka bir cihazda kopyası yok. Silebilirsin.')
      : t('{count} kayıt bu cihazda okunamıyor: diskteki kopyaları bozulmuş ve başka bir cihazda kopyaları yok. Silebilirsin.', { count });
  const warning = paired
    ? count === 1
      ? t('Diğer cihazlarında kopyası varsa o da silinir. Onarılmasını istiyorsan önce eşitlenmesini bekle.')
      : t('Diğer cihazlarında kopyaları varsa onlar da silinir. Onarılmalarını istiyorsan önce eşitlenmelerini bekle.')
    : count === 1
      ? t('İçeriği okunamadığı için silme geri alınamaz.')
      : t('İçerikleri okunamadığı için silme geri alınamaz.');
  return (
    <>
      <Notice
        actions={
          <Button size="small" variant="outlined" onClick={() => setAsking(true)}>
            {t('Sil')}
          </Button>
        }
      >
        {message}
      </Notice>
      <ConfirmDialog
        open={asking}
        title={count === 1 ? t('Okunamayan kayıt silinsin mi?') : t('Okunamayan kayıtlar silinsin mi?')}
        message={warning}
        confirmLabel={t('Sil')}
        onConfirm={() => {
          setAsking(false);
          void run(() => app.deleteUnreadable());
        }}
        onClose={() => setAsking(false)}
      />
    </>
  );
}

/** Satırdaki parola etiketi: zayıf ya da tekrar eden (özetten; parola okunmaz). Masaüstü listesi de kullanır. */
export function RecordBadges({ record }: { record: RecordSummary }) {
  const t = useT();
  // Tek etiket: ikisi birden adı kesiyordu (recordView.recordBadge, ARAYUZ_KURALLARI.md 5.18)
  const badge = recordBadge(record);
  if (!badge) return null;
  return badge === 'zayif' ? (
    <Pill tone="danger" size="xs">
      {t('Zayıf')}
    </Pill>
  ) : (
    <Pill tone="warning" size="xs">
      {t('Tekrar eden')}
    </Pill>
  );
}

/** Çip satırının kenar payı (px: 2.5): seçilen çip kenara yapışmaz, solan kenarın altında kalmaz. */
const CHIP_ROW_PADDING = 20;

/** Kasa listesinin süzgeçleri; masaüstü listesi de kullanır. */
export function FilterChips({
  filter,
  onChange,
  counts,
  visible,
}: {
  filter: VaultFilter;
  onChange(filter: VaultFilter): void;
  counts: Record<VaultFilter, number>;
  /** Görünen çipler (vaultFilters.ts › visibleFilters): boş kasada hiçbiri, diğerleri bir kayda uyabiliyorsa. */
  visible: VaultFilter[];
}) {
  const t = useT();
  const row = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ left: false, right: false });
  // Satır boş kasada çizilmez: ilk kayıtla gelince ölçüm yeniden kurulur
  const shown = visible.length > 0;
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const measure = () => {
      const left = el.scrollLeft > 1;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
      setMore((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
    };
    // Fare tekerleği dikey kaydırır: satır taşıyorsa yatay kaydırmaya çevrilir, kenara gelince sayfa kaymaya devam eder.
    // React'in onWheel'i pasif (preventDefault çalışmaz): dinleyici elle eklenir
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const max = el.scrollWidth - el.clientWidth;
      if (max <= 0) return;
      const next = Math.min(max, Math.max(0, el.scrollLeft + e.deltaY));
      if (next === el.scrollLeft) return;
      e.preventDefault();
      el.scrollLeft = next;
    };
    measure();
    el.addEventListener('scroll', measure, { passive: true });
    el.addEventListener('wheel', wheel, { passive: false });
    const resize = new ResizeObserver(measure);
    resize.observe(el);
    return () => {
      el.removeEventListener('scroll', measure);
      el.removeEventListener('wheel', wheel);
      resize.disconnect();
    };
  }, [shown]);
  // Seçilen çip yarım görünüyorsa tamamı görünsün (klavyeyle gezerken de). Yalnız satır yatay kayar (vaultFilters.ts ›
  // chipScrollLeft): scrollIntoView sayfayı da dikey kaydırıyordu, açılışta geri getirilen liste konumu bozuluyordu
  useEffect(() => {
    const el = row.current;
    const chip = el?.querySelector('[aria-pressed="true"]');
    if (!el || !chip) return;
    const rowBox = el.getBoundingClientRect();
    const chipBox = chip.getBoundingClientRect();
    const next = chipScrollLeft({ scrollLeft: el.scrollLeft, width: el.clientWidth }, { left: chipBox.left - rowBox.left + el.scrollLeft, width: chipBox.width }, CHIP_ROW_PADDING);
    if (next !== undefined) el.scrollLeft = next;
  }, [filter]);
  const labels: Record<VaultFilter, MsgId> = { all: 'Tümü', weak: 'Zayıf', reused: 'Tekrar eden', apps: 'Uygulamalar' };
  const chips = visible.map((value) => ({ value, label: labels[value] }));
  const page = (direction: 1 | -1) => {
    const el = row.current;
    el?.scrollBy({ left: direction * Math.max(120, el.clientWidth * 0.7), behavior: 'smooth' });
  };
  if (!shown) return null;
  return (
    // Çiplerin düğmesi 44 px, görünen çip 34 px: yerleşim aynı kalsın diye satır dikeyde 5 px içeri çekilir. Kaydırma çubuğu
    // gizli (dokunuşla ve izleme yüzeyiyle kayar): çiplerin altında ince bir çizgi kalıyordu; Mac'te çubuk zaten kaydırırken
    // çıkar, devamı olduğunu söylemez. Fareyle (asıl işaretçi ince) devamı olan kenar solar ve üstünde ok düğmesi çıkar,
    // tekerlek de yatay kaydırır: masaüstünün 360 px'lik liste sütununda "Uygulamalar" kenarda kesik kalıp fareyle
    // ulaşılamıyordu (5.5). Satır alt satıra geçmez: liste aşağı inmesin (kullanıcının kararı, 22 Aralık 2026)
    <Box sx={{ position: 'relative' }}>
      <Box
        ref={row}
        sx={{
          display: 'flex',
          gap: 1,
          overflowX: 'auto',
          mx: -2.5,
          px: 2.5,
          my: '-5px',
          scrollbarWidth: 'none',
          '&::-webkit-scrollbar': { display: 'none' },
          maskImage: `linear-gradient(to right, ${more.left ? 'transparent' : '#000'}, #000 40px, #000 calc(100% - 40px), ${more.right ? 'transparent' : '#000'})`,
        }}
      >
        {chips.map((chip) => (
          <FilterChip key={chip.value} selected={filter === chip.value} onClick={() => onChange(chip.value)}>
            {t(chip.label)} · {counts[chip.value]}
          </FilterChip>
        ))}
      </Box>
      {more.left && <ScrollArrow side="left" label={t('Önceki süzgeçler')} onClick={() => page(-1)} />}
      {more.right && <ScrollArrow side="right" label={t('Sonraki süzgeçler')} onClick={() => page(1)} />}
    </Box>
  );
}

/** Çip satırının solan kenarındaki ok: yalnız fareyle (dokunmatikte satır parmakla kayar). */
function ScrollArrow({ side, label, onClick }: { side: 'left' | 'right'; label: string; onClick(): void }) {
  return (
    <ButtonBase
      aria-label={label}
      onClick={onClick}
      sx={{
        display: 'none',
        '@media (hover: hover) and (pointer: fine)': { display: 'flex' },
        position: 'absolute',
        top: '50%',
        [side]: '-6px',
        transform: 'translateY(-50%)',
        width: 30,
        height: 30,
        borderRadius: '50%',
        alignItems: 'center',
        justifyContent: 'center',
        color: colors.text,
        bgcolor: colors.elevated,
        border: `1px solid ${colors.border}`,
        boxShadow: '0 2px 8px rgba(0, 0, 0, 0.35)',
        '&:hover': { bgcolor: colors.elevatedHover },
        '&.Mui-focusVisible': { outline: `2px solid ${accent.ring}`, outlineOffset: 2 },
      }}
    >
      <Icon name={side === 'left' ? 'geri' : 'ileri'} size={16} strokeWidth={2.2} />
    </ButtonBase>
  );
}

/**
 * Boş kasa (5.12): giriş metni, "Parola ekle" ve ilk adımlar. Otomatik doldurma kapalıyken ve sistem girilen parolayı
 * kaydetmeyi öneriyorsa metin onu öne çıkarır, birincil vurgu ilk adımın "Aç"ına geçer (emptyVaultLead).
 */
function EmptyVault({ onAdd }: { onAdd(): void }) {
  const t = useT();
  const autofillLeads = emptyVaultLead(useFirstSteps()) === 'autofill';
  // Tek cihazlı kasada "cihazlarına gider" yarısı yok: gidecek cihaz yok (23 Aralık 2026, ilk kullanım denetimi)
  const paired = useAppState().devices.some((device) => !device.isSelf);
  return (
    <Box sx={{ pt: 4, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5, textAlign: 'center' }}>
      <Box component="p" sx={text.title2}>
        {t('Kasan boş')}
      </Box>
      <Box component="p" sx={text.muted}>
        {autofillLeads
          ? t('Otomatik doldurmayı açarsan Codeyzer Pass, uygulamalarda ve sitelerde giriş yaptıkça parolalarını kaydetmeyi önerir. İstersen elle de ekleyebilirsin.')
          : paired
            ? t('İlk parolanı ekle; aynı ağdaki cihazlarına kendiliğinden gider.')
            : t('İlk parolanı ekle.')}
      </Box>
      <Button variant={autofillLeads ? 'outlined' : 'contained'} onClick={onAdd} sx={{ mt: 1, mb: 3 }}>
        <Icon name="ekle" />
        {t('Parola ekle')}
      </Button>
      <FirstSteps />
    </Box>
  );
}

function RecordRows({ records, empty, memory, onAdd }: { records: RecordSummary[]; empty: boolean; memory: ListMemory; onAdd(): void }) {
  const t = useT();
  const { icons } = useAppState();
  const copy = useCopy();
  // Parola ve kod listede yoktur: kopyalarken yalnız o kayıt çözülür
  const copyField = useCopyField();
  const [limit, setLimit] = useState(memory.limit);
  const shown = records.slice(0, limit);

  if (empty) return <EmptyVault onAdd={onAdd} />;
  return (
    <InfiniteScroll
      dataLength={shown.length}
      next={() =>
        setLimit((current) => {
          memory.limit = current + PAGE_SIZE;
          return memory.limit;
        })
      }
      hasMore={shown.length < records.length}
      loader={null}
      style={{ overflow: 'visible' }}
    >
      <Box component="ul" sx={{ m: 0, p: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 0.5 }}>
        {shown.map((record) => {
          const title = recordTitle(record);
          return (
            <Box
              component="li"
              key={record.id}
              sx={{ display: 'flex', alignItems: 'center', gap: 0.5, p: '8px 4px 8px 8px', borderRadius: radius('control', 16), bgcolor: colors.surface }}
            >
              <ButtonBase
                component={RouterLink}
                to={`/kasa/${record.id}`}
                sx={{ flex: 1, minWidth: 0, justifyContent: 'flex-start', gap: 1.5, borderRadius: radius('control', 12), color: colors.text, textAlign: 'left' }}
              >
                <RecordAvatar title={title} icon={recordIcon(icons, record)} />
                <Box component="span" sx={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
                  <Box component="span" sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
                    <Box component="span" sx={{ fontSize: 15, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {title}
                    </Box>
                    <RecordBadges record={record} />
                  </Box>
                  <Box component="span" sx={{ fontSize: 13, color: colors.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {record.kullaniciAdi || '—'}
                  </Box>
                </Box>
              </ButtonBase>
              {/* Satırda tek iş: parolayı kopyala (ARAYUZ_KURALLARI.md 5.18); parolasız kayıtta o anki doğrulama kodu, o da
                  yoksa kullanıcı adı. Kullanıcı adı her kaydın ayrıntısında. Sabit yuva: düğme satırdan satıra yer
                  değiştirmez (inceleme bulgusu A14) */}
              {record.parola ? (
                <GhostIconButton icon="kopyala" label={t('{name} parolasını kopyala', { name: title })} onClick={() => void copyField(record.id, 'password')} />
              ) : record.otp ? (
                <GhostIconButton icon="kod" label={t('{name} doğrulama kodunu kopyala', { name: title })} onClick={() => void copyField(record.id, 'otp')} />
              ) : record.kullaniciAdi ? (
                <GhostIconButton
                  icon="kullanici"
                  label={t('{name} kullanıcı adını kopyala', { name: title })}
                  onClick={() => void copy(record.kullaniciAdi, 'username')}
                />
              ) : (
                <EmptySlot />
              )}
            </Box>
          );
        })}
      </Box>
    </InfiniteScroll>
  );
}

/**
 * Arama ya da filtre sonuç vermedi: aramayı temizlemek ve aranan adla yeni kayıt açmak (incelemenin önerisi). Masaüstü
 * listesi de kullanır.
 */
export function NoResults({ query, onClear, onAdd, align = 'center' }: { query: string; onClear(): void; onAdd(name: string): void; align?: 'center' | 'start' }) {
  const t = useT();
  const name = query.trim();
  return (
    <Box sx={{ py: align === 'center' ? 4 : 3, px: align === 'center' ? 0 : 1, display: 'flex', flexDirection: 'column', alignItems: align === 'center' ? 'center' : 'flex-start', gap: 1 }}>
      <Box component="p" sx={{ ...text.muted, m: 0 }}>
        {t('Sonuç yok.')}
      </Box>
      {name && (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: align === 'center' ? 'center' : 'flex-start', gap: 1 }}>
          <Button variant="outlined" size="small" onClick={() => onAdd(name)} sx={{ maxWidth: '100%' }}>
            <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {t('“{name}” adıyla yeni kayıt', { name })}
            </Box>
          </Button>
          <Button variant="text" size="small" onClick={onClear}>
            {t('Aramayı temizle')}
          </Button>
        </Box>
      )}
    </Box>
  );
}

/** Satırdaki boş düğme yuvası: düğmelerin sütunu kaymasın (GhostIconButton'un boyu). */
function EmptySlot() {
  return <Box aria-hidden="true" sx={{ width: 44, height: 44, flex: 'none' }} />;
}

