import React, { useContext, useEffect, useLayoutEffect, useState } from 'react';
import { Box, Button, ButtonBase } from '@mui/material';
import InfiniteScroll from 'react-infinite-scroll-component';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { isReused, isWeak, recordTitle } from '../../app/recordView';
import type { RecordSummary } from '../../app/recordSummary';
import { recordIcon } from '../../app/siteIcons';
import { useAppState, useCopy, useCopyField, useRun, useVault } from '../AppContext';
import { ADD_BUTTON } from '../bottomLayout';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FilterChip, GhostIconButton, Notice, SearchField } from '../components/Controls';
import { Icon } from '../components/Icon';
import { ConflictNotice } from '../components/ConflictNotice';
import { NewDevicesNotice } from '../components/NewDevicesNotice';
import { UpdateNotice } from '../components/UpdateNotice';
import { Pill } from '../components/Pill';
import { RecordAvatar } from '../components/RecordAvatar';
import { Screen } from '../components/Screen';
import { PermissionNotice, SyncPill } from '../components/SyncPill';
import { useVaultList, VaultFilter } from '../hooks';
import { text } from '../theme/styles';
import { colors } from '../theme/tokens';
import { RecordFormDialog } from './RecordFormDialog';
import type { MsgId } from '../../i18n';
import { useT } from '../i18n';

/** Uzun kasalarda liste parça parça çizilir (sonsuz kaydırma). */
export const PAGE_SIZE = 60;

/**
 * Kayda girip dönünce (ya da başka sekmeden gelince) liste kaldığı yerden sürer: arama, filtre, çizilen satır sayısı ve
 * kaydırma konumu. Kasa açık kaldıkça yaşar (UnlockedRoutes tutar), kilitlenince sıfırlanır.
 */
export interface ListMemory {
  query: string;
  filter: VaultFilter;
  limit: number;
  scrollY: number;
}

export const newListMemory = (): ListMemory => ({ query: '', filter: 'all', limit: PAGE_SIZE, scrollY: 0 });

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
      <SyncPill sync={state.sync} />
      <PermissionNotice />
      {state.selfRemoved && <RemovedNotice />}
      <NewDevicesNotice />
      <ConflictNotice />
      <UnreadableNotice />
      <UpdateNotice />
      <SearchField
        value={list.query}
        onChange={list.setQuery}
        placeholder={t('Site, uygulama ya da kullanıcı adı ara')}
        label={t('Kasada ara')}
      />
      <FilterChips filter={list.filter} onChange={list.setFilter} counts={list.counts} />
      {list.items.length === 0 && state.records.length > 0 ? (
        // Arama bir şey bulduysa (yalnız filtre boş) aranan adla yeni kayıt önerilmez
        <NoResults query={list.counts.all === 0 ? list.query : ''} onClear={() => list.setQuery('')} onAdd={openForm} />
      ) : (
        <RecordRows records={list.items} empty={state.records.length === 0} memory={memory} onAdd={() => openForm()} />
      )}
      {/* Son satır yeni kayıt düğmesinin altında kalmasın */}
      <Box sx={{ height: 64, flex: 'none' }} aria-hidden="true" />

      <ButtonBase
        aria-label={t('Yeni parola ekle')}
        onClick={() => openForm()}
        sx={{
          position: 'fixed',
          right: 20,
          // Alt menünün üstünde; bildirimler bunun da üstünde açılır (bottomLayout.ts)
          bottom: `calc(env(safe-area-inset-bottom) + ${ADD_BUTTON.bottom}px)`,
          width: ADD_BUTTON.size,
          height: ADD_BUTTON.size,
          borderRadius: '18px',
          bgcolor: colors.primary,
          color: '#FFFFFF',
          boxShadow: '0 10px 24px rgba(0, 0, 0, 0.45)',
          zIndex: 5,
          '&:hover': { bgcolor: colors.primaryHover },
        }}
      >
        <Icon name="ekle" size={26} strokeWidth={2.2} />
      </ButtonBase>
      <RecordFormDialog open={formOpen} initialName={formName} onClose={() => setFormOpen(false)} onSaved={(id) => navigate(`/kasa/${id}`)} />
    </Screen>
  );
}

export function RemovedNotice() {
  const t = useT();
  return (
    <Notice>
      {t('Bu cihaz başka bir cihazdan kasadan çıkarıldı. Buradaki kayıtlar duruyor ama artık diğer cihazlarla eşitlenmiyor.')}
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

/** Satırdaki parola etiketleri: zayıf ve tekrar eden (özetten; parola okunmaz). Masaüstü listesi de kullanır. */
export function RecordBadges({ record }: { record: RecordSummary }) {
  const t = useT();
  return (
    <>
      {isWeak(record) && (
        <Pill tone="danger" size="xs">
          {t('Zayıf')}
        </Pill>
      )}
      {isReused(record) && (
        <Pill tone="warning" size="xs">
          {t('Tekrar eden')}
        </Pill>
      )}
    </>
  );
}

/** Kasa listesinin süzgeçleri; masaüstü listesi de kullanır. */
export function FilterChips({
  filter,
  onChange,
  counts,
}: {
  filter: VaultFilter;
  onChange(filter: VaultFilter): void;
  counts: Record<VaultFilter, number>;
}) {
  const t = useT();
  const chips: Array<{ value: VaultFilter; label: MsgId }> = [
    { value: 'all', label: 'Tümü' },
    { value: 'weak', label: 'Zayıf' },
    { value: 'reused', label: 'Tekrar eden' },
    { value: 'apps', label: 'Uygulamalar' },
  ];
  return (
    // Çiplerin düğmesi 44 px, görünen çip 34 px: yerleşim aynı kalsın diye satır dikeyde 5 px içeri çekilir. Kaydırma çubuğu
    // gizli (dokunuşla ve izleme yüzeyiyle kayar): çiplerin altında ince bir çizgi kalıyordu
    <Box
      sx={{
        display: 'flex',
        gap: 1,
        overflowX: 'auto',
        mx: -2.5,
        px: 2.5,
        my: '-5px',
        scrollbarWidth: 'none',
        '&::-webkit-scrollbar': { display: 'none' },
      }}
    >
      {chips.map((chip) => (
        <FilterChip key={chip.value} selected={filter === chip.value} onClick={() => onChange(chip.value)}>
          {t(chip.label)} · {counts[chip.value]}
        </FilterChip>
      ))}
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

  if (empty) {
    return (
      <Box sx={{ py: 6, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5, textAlign: 'center' }}>
        <Box component="p" sx={text.title2}>
          {t('Kasan boş')}
        </Box>
        <Box component="p" sx={text.muted}>
          {t('İlk parolanı ekle; aynı ağdaki cihazlarına kendiliğinden gider.')}
        </Box>
        <Button variant="contained" onClick={onAdd} sx={{ mt: 1 }}>
          <Icon name="ekle" />
          {t('Parola ekle')}
        </Button>
      </Box>
    );
  }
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
              sx={{ display: 'flex', alignItems: 'center', gap: 0.5, p: '8px 4px 8px 8px', borderRadius: '16px', bgcolor: colors.surface }}
            >
              <ButtonBase
                component={RouterLink}
                to={`/kasa/${record.id}`}
                sx={{ flex: 1, minWidth: 0, justifyContent: 'flex-start', gap: 1.5, borderRadius: '12px', color: colors.text, textAlign: 'left' }}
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
              {/* Sabit yuvalar: düğmeler satırdan satıra yer değiştirmez (inceleme bulgusu A14); parolasız kayıtta ikinci yuvada
                  o anki doğrulama kodu */}
              {record.kullaniciAdi ? (
                <GhostIconButton
                  icon="kullanici"
                  label={t('{name} kullanıcı adını kopyala', { name: title })}
                  onClick={() => void copy(record.kullaniciAdi, 'username')}
                />
              ) : (
                <EmptySlot />
              )}
              {record.parola ? (
                <GhostIconButton icon="kopyala" label={t('{name} parolasını kopyala', { name: title })} onClick={() => void copyField(record.id, 'password')} />
              ) : record.otp ? (
                <GhostIconButton icon="kod" label={t('{name} doğrulama kodunu kopyala', { name: title })} onClick={() => void copyField(record.id, 'otp')} />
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

