import React, { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Box, Button } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import InfiniteScroll from 'react-infinite-scroll-component';
import { useNavigate, useParams } from 'react-router-dom';
import { recordTitle } from '../../app/recordView';
import { recordIcon } from '../../app/siteIcons';
import { useAppState, useCopyField, useVault } from '../AppContext';
import { SearchField } from '../components/Controls';
import { Icon } from '../components/Icon';
import { ConflictNotice } from '../components/ConflictNotice';
import { FirstSteps, FirstStepsDialogs } from '../components/FirstSteps';
import { NewDevicesNotice } from '../components/NewDevicesNotice';
import { RecordAvatar } from '../components/RecordAvatar';
import { useVaultList } from '../hooks';
import { useContentTop } from '../layout/contentTop';
import { radius, text } from '../theme/styles';
import { accent, colors } from '../theme/tokens';
import { RecordDetail } from './RecordDetail';
import { RecordFormDialog } from './RecordFormDialog';
import { FilterChips, ListMemoryContext, newListMemory, NoResults, PAGE_SIZE, RecordBadges, RemovedNotice, UnreadableNotice } from './VaultScreen';
import { revealSelection, selectionToRestore } from '../vaultSelection';
import { useT } from '../i18n';
import { CONTENT_WIDTH } from '../components/Screen';
import { isEditable, modalOpen, textSelected } from '../keyboardFocus';
import { ariaShortcut, copiesPassword, detailKeyAction, enterListIndex, isComposing, listKeyAction, searchKeyAction, shortcutLabel, vaultShortcut, type FocusArea } from '../vaultKeys';

/** Liste ve ayrıntı genişliği paylaşır: liste 360–560 px, ayrıntının içeriği en fazla CONTENT_WIDTH (fazlası ayrıntının sağında boşluk). */
const LIST_MIN_WIDTH = 360;
const LIST_MAX_WIDTH = 560;
const DETAIL_WIDTH = CONTENT_WIDTH;
const LIST_ID = 'kayit-listesi';
const optionId = (id: string) => `kayit-${id}`;

/** Masaüstü kasa: solda aranabilir liste, sağda seçili kaydın detayı (/kasa/:id). */
export function DesktopVault() {
  const t = useT();
  const { id } = useParams();
  const state = useAppState();
  const navigate = useNavigate();
  const { platform } = useTheme();
  const app = useVault();
  const copyField = useCopyField();
  // Başka sekmeden dönünce liste kaldığı yerden sürer: arama, filtre, çizilen satırlar, kaydırma ve seçili kayıt (ListMemory)
  const provided = useContext(ListMemoryContext);
  const [memory] = useState(() => provided ?? newListMemory());
  const list = useVaultList(state.records, memory);
  const [formOpen, setFormOpen] = useState(false);
  const [formName, setFormName] = useState<string>();
  const openForm = (name?: string) => {
    setFormName(name);
    setFormOpen(true);
  };
  const [limit, setLimit] = useState(memory.limit);
  const search = useRef<HTMLInputElement>(null);
  const listbox = useRef<HTMLUListElement>(null);
  const detail = useRef<HTMLElement>(null);
  const selected = state.records.find((record) => record.id === id);
  const shown = list.items.slice(0, limit);
  const index = list.items.findIndex((record) => record.id === id);

  // Klavye (5.15): kararlar saf işlevlerde (vaultKeys.ts); pencere dinleyicileri en son durumu buradan okur
  const select = (next: number) => {
    const record = list.items[next];
    if (record && record.id !== id) navigate(`/kasa/${record.id}`, { replace: true });
  };
  const latest = useRef({ selected, openForm, copyField, select, index, count: list.items.length, query: list.query, setQuery: list.setQuery });
  latest.current = { selected, openForm, copyField, select, index, count: list.items.length, query: list.query, setQuery: list.setQuery };
  const focusArea = (): FocusArea => (document.activeElement === search.current ? 'search' : isEditable(document.activeElement) ? 'editable' : 'other');

  // ⌘K aramaya, ⌘N yeni kayda; ⌘B kullanıcı adını, ⇧⌘C doğrulama kodunu kopyalar (⌘L kabukta: DesktopShell)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const { selected: record, openForm: open, copyField: copy } = latest.current;
      const action = vaultShortcut(event, { focus: focusArea(), dialogOpen: modalOpen(), record });
      if (!action) return;
      event.preventDefault();
      if (event.repeat && action !== 'focusSearch') return;
      if (action === 'focusSearch') search.current?.focus();
      else if (action === 'newRecord') open();
      else if (record) void copy(record.id, action === 'copyUsername' ? 'username' : 'otp');
    };
    // ⌘C ve Düzen › Kopyala kopyalama olayına düşer: seçili yazı yokken seçili kaydın parolası kopyalanır
    const onCopy = (event: ClipboardEvent) => {
      const { selected: record, copyField: copy } = latest.current;
      if (!record || !copiesPassword({ focus: focusArea(), dialogOpen: modalOpen(), textSelected: textSelected(), hasPassword: record.parola })) return;
      event.preventDefault();
      void copy(record.id, 'password');
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('copy', onCopy);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('copy', onCopy);
    };
  }, []);

  // Arama kutusu: ↓ ve Tab listeye (çipler arada durmaz, Shift+Tab'la ulaşılır), Enter detaya, Escape aramayı temizler
  useEffect(() => {
    const input = search.current;
    if (!input) return;
    const onKey = (event: KeyboardEvent) => {
      // Yazı birleştirilirken (IME) tuşlar yazıya kalır
      if (isComposing(event)) return;
      const { index: current, count, query, setQuery, select: choose } = latest.current;
      const tab = event.key === 'Tab' && !event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey;
      const action = tab ? 'list' : searchKeyAction(event, query);
      if (action === 'clear') {
        event.preventDefault();
        setQuery('');
        return;
      }
      const next = action && enterListIndex(current, count);
      if (next === undefined) return;
      event.preventDefault();
      choose(next);
      (action === 'open' ? detail : listbox).current?.focus();
    };
    input.addEventListener('keydown', onKey);
    return () => input.removeEventListener('keydown', onKey);
  }, []);

  const onListKey = (event: React.KeyboardEvent) => {
    const action = listKeyAction(event, index, list.items.length);
    if (!action) return;
    event.preventDefault();
    if (action.kind === 'select') select(action.index);
    else if (action.kind === 'search') search.current?.focus();
    else detail.current?.focus();
  };

  const onDetailKey = (event: React.KeyboardEvent) => {
    // Detayın pencereleri (düzenle, sil) portalda: olayları React ağacında buraya da gelir, onlarınki sayılmaz
    if (event.defaultPrevented || !event.currentTarget.contains(event.target as Node) || modalOpen()) return;
    if (detailKeyAction(event, isEditable(event.target)) !== 'list' || !listbox.current) return;
    event.preventDefault();
    listbox.current.focus();
  };

  // Seçilen kayıt (yeni kayıt, aramadan ya da klavyeyle seçilen) listede görünür: henüz çizilmemiş parçadaysa o parça da
  // çizilir, satırı görünür alana kayar; zaten görünüyorsa liste kıpırdamaz (inceleme bulgusu A18)
  const rendered = index >= 0 && index < limit;
  useEffect(() => {
    if (index >= limit) setLimit(Math.ceil((index + 1) / PAGE_SIZE) * PAGE_SIZE);
  }, [index, limit]);
  // Bölüme dönüşte konum aynen korunur: hatırlanan seçime bir kez kaydırılmaz (vaultSelection.ts › revealSelection)
  const [restoreFor] = useState(() => (memory.listScrollTop > 0 ? memory.selectedId : undefined));
  const restoreSkipped = useRef(false);
  useEffect(() => {
    if (!rendered || !id) return;
    if (!revealSelection(id, restoreFor, restoreSkipped.current)) {
      restoreSkipped.current = true;
      return;
    }
    restoreSkipped.current = true;
    document.getElementById(LIST_ID)?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [id, rendered, restoreFor]);

  // Seçili kayıt yoksa: kenar çubuğundan dönüşte hatırlanan kayıt, ilk açılışta ya da silinince listenin ilki (vaultSelection.ts)
  useEffect(() => {
    const next = selectionToRestore(id, memory.selectedId, state.records, list.items);
    if (next) navigate(`/kasa/${next}`, { replace: true });
  }, [id, memory, state.records, list.items, navigate]);
  useEffect(() => {
    if (selected) memory.selectedId = selected.id;
  }, [memory, selected]);
  useEffect(() => {
    memory.query = list.query;
    memory.filter = list.filter;
    memory.limit = limit;
  }, [memory, list.query, list.filter, limit]);
  useLayoutEffect(() => {
    // Satırlar bu çizimde hazır (çizilen sayı hatırlanır): boyamadan önce liste kaldığı yere kaydırılır
    const pane = document.getElementById(LIST_ID);
    if (!pane) return;
    if (memory.listScrollTop > 0) pane.scrollTop = memory.listScrollTop;
    const remember = () => {
      memory.listScrollTop = pane.scrollTop;
    };
    pane.addEventListener('scroll', remember, { passive: true });
    return () => pane.removeEventListener('scroll', remember);
  }, [memory]);

  // Güncelleme şeridi (en üstte, DesktopShell) varken başlık çubuğunun payı şeridin üstünde kalır
  const top = useContentTop() + 24;

  return (
    <Box sx={{ display: 'flex', height: '100%', minHeight: 0 }}>
      <Box
        component="section"
        aria-label={t('Kayıtlar')}
        sx={{
          // Geniş pencerede liste de büyür (en fazla LIST_MAX_WIDTH), kenar çubuğu sabit; daralınca önce ayrıntı küçülür
          // (kullanıcının isteği, 24 Aralık 2026: genişletince yalnız sağdaki panel büyüyordu)
          flex: `1 0 ${LIST_MIN_WIDTH}px`,
          maxWidth: LIST_MAX_WIDTH,
          display: 'flex',
          flexDirection: 'column',
          borderRight: `1px solid ${colors.border}`,
          minHeight: 0,
        }}
      >
        <Box sx={{ px: 2.5, pt: `${top}px`, pb: 1.5, display: 'flex', flexDirection: 'column', gap: 1.75 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.5 }}>
            <Box component="h1" sx={{ ...text.title1, fontSize: 24, lineHeight: '30px' }}>
              {t('Kasa')}
            </Box>
            <Button
              variant="contained"
              size="small"
              onClick={() => openForm()}
              title={`${t('Parola ekle')} (${shortcutLabel(platform.modKey, 'n')})`}
              aria-keyshortcuts={ariaShortcut(platform.modKey, 'n')}
            >
              <Icon name="ekle" size={18} strokeWidth={2.2} />
              {t('Parola ekle')}
            </Button>
          </Box>
          {state.selfRemoved && <RemovedNotice />}
          <NewDevicesNotice />
          <ConflictNotice />
          <UnreadableNotice />
          <SearchField
            value={list.query}
            onChange={list.setQuery}
            placeholder={t('Ara')}
            label={t('Kasada ara')}
            height={42}
            shortcut={`${platform.modKey} K`}
            inputRef={search}
          />
          <FilterChips filter={list.filter} onChange={list.setFilter} counts={list.counts} visible={list.visible} />
        </Box>
        <Box id={LIST_ID} sx={{ flex: 1, overflowY: 'auto', px: 1.5, pb: 2 }}>
          {list.items.length === 0 && state.records.length === 0 ? (
            <Box component="p" sx={{ ...text.muted, px: 1, py: 3 }}>
              {t('Kasan boş. İlk parolanı eklemek için "Parola ekle"ye tıkla.')}
            </Box>
          ) : list.items.length === 0 ? (
            <NoResults query={list.counts.all === 0 ? list.query : ''} onClear={() => list.setQuery('')} onAdd={openForm} align="start" />
          ) : (
            <InfiniteScroll
              dataLength={shown.length}
              next={() => setLimit((current) => current + PAGE_SIZE)}
              hasMore={shown.length < list.items.length}
              loader={null}
              scrollableTarget={LIST_ID}
              style={{ overflow: 'visible' }}
            >
              {/* Tek sekme durağı: odak listede kalır, seçili satır aria-activedescendant'la söylenir; klavyeyle gelinince
                  seçili satırın içinde odak çizgisi (5.6) */}
              <Box
                component="ul"
                ref={listbox}
                role="listbox"
                tabIndex={0}
                aria-label={t('Kayıtlar')}
                aria-activedescendant={rendered && id ? optionId(id) : undefined}
                onKeyDown={onListKey}
                sx={{
                  m: 0,
                  p: 0,
                  listStyle: 'none',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 0.25,
                  outline: 'none',
                  '&:focus-visible [aria-selected="true"]': { outline: `2px solid ${accent.ring}`, outlineOffset: -2 },
                }}
              >
                {shown.map((record) => {
                  const title = recordTitle(record);
                  const current = record.id === id;
                  return (
                    <Box
                      component="li"
                      key={record.id}
                      id={optionId(record.id)}
                      role="option"
                      aria-selected={current}
                      onClick={() => navigate(`/kasa/${record.id}`)}
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1.5,
                        p: 1,
                        borderRadius: radius('control', 14),
                        cursor: 'pointer',
                        bgcolor: current ? colors.elevated : 'transparent',
                        '&:hover': { bgcolor: current ? colors.elevated : colors.surface },
                      }}
                    >
                      <RecordAvatar title={title} icon={recordIcon(state.icons, record)} size="sm" />
                      <Box component="span" sx={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
                        <Box component="span" sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
                          {/* Kesilen başlığın tamamı üstüne gelince görünür */}
                          <Box component="span" title={title} sx={{ fontSize: 14, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {title}
                          </Box>
                          <RecordBadges record={record} />
                        </Box>
                        <Box component="span" sx={{ fontSize: 13, color: colors.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {record.kullaniciAdi || '—'}
                        </Box>
                      </Box>
                    </Box>
                  );
                })}
              </Box>
            </InfiniteScroll>
          )}
        </Box>
      </Box>

      {/* Listede Enter buraya getirir, Escape listeye döndürür */}
      <Box
        component="section"
        ref={detail}
        tabIndex={-1}
        aria-label={t('Kayıt detayı')}
        onKeyDown={onDetailKey}
        sx={{ flex: `1 1 ${DETAIL_WIDTH}px`, minWidth: 0, overflowY: 'auto', outline: 'none', '&:focus-visible': { boxShadow: `inset 0 0 0 2px ${accent.ring}` } }}
      >
        {selected ? (
          <Box sx={{ maxWidth: DETAIL_WIDTH, px: 5, pt: `${top + 8}px`, pb: 5, display: 'flex', flexDirection: 'column', gap: 2.25 }}>
            <RecordDetail key={selected.id} record={selected} variant="pane" onDeleted={() => navigate('/kasa', { replace: true })} />
          </Box>
        ) : (
          state.records.length > 0 ? (
            <Box sx={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: colors.muted }}>
              {t('Bir kayıt seç.')}
            </Box>
          ) : (
            // Boş kasa: detay alanında ilk adımlar
            <Box sx={{ maxWidth: 560, px: 5, pt: `${top + 8}px`, pb: 5 }}>
              <FirstSteps />
            </Box>
          )
        )}
      </Box>

      <RecordFormDialog open={formOpen} initialName={formName} onClose={() => setFormOpen(false)} onSaved={(saved) => navigate(`/kasa/${saved}`)} />
      <FirstStepsDialogs />
    </Box>
  );
}
