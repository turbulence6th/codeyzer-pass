import React, { useEffect, useRef, useState } from 'react';
import { Box, Button, ButtonBase } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import InfiniteScroll from 'react-infinite-scroll-component';
import { useNavigate, useParams } from 'react-router-dom';
import { recordTitle } from '../../app/recordView';
import { recordIcon } from '../../app/siteIcons';
import { useAppState } from '../AppContext';
import { SearchField } from '../components/Controls';
import { Icon } from '../components/Icon';
import { ConflictNotice } from '../components/ConflictNotice';
import { NewDevicesNotice } from '../components/NewDevicesNotice';
import { RecordAvatar } from '../components/RecordAvatar';
import { useVaultList } from '../hooks';
import { useContentTop } from '../layout/contentTop';
import { text } from '../theme/styles';
import { colors } from '../theme/tokens';
import { RecordDetail } from './RecordDetail';
import { RecordFormDialog } from './RecordFormDialog';
import { FilterChips, NoResults, PAGE_SIZE, RecordBadges, RemovedNotice, UnreadableNotice } from './VaultScreen';
import { useT } from '../i18n';

const LIST_ID = 'kayit-listesi';

/** Masaüstü kasa: solda aranabilir liste, sağda seçili kaydın detayı (/kasa/:id). */
export function DesktopVault() {
  const t = useT();
  const { id } = useParams();
  const state = useAppState();
  const navigate = useNavigate();
  const { platform } = useTheme();
  const list = useVaultList(state.records);
  const [formOpen, setFormOpen] = useState(false);
  const [formName, setFormName] = useState<string>();
  const openForm = (name?: string) => {
    setFormName(name);
    setFormOpen(true);
  };
  const [limit, setLimit] = useState(PAGE_SIZE);
  const search = useRef<HTMLInputElement>(null);
  const selected = state.records.find((record) => record.id === id);
  const shown = list.items.slice(0, limit);

  // ⌘K / Ctrl+K aramaya odaklanır
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLocaleLowerCase('en') === 'k') {
        event.preventDefault();
        search.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Seçilen kayıt (yeni kayıt, aramadan seçilen) listede görünür: henüz çizilmemiş parçadaysa o parça da çizilir, satırı
  // görünür alana kayar; zaten görünüyorsa liste kıpırdamaz (inceleme bulgusu A18)
  const index = list.items.findIndex((record) => record.id === id);
  const rendered = index >= 0 && index < limit;
  useEffect(() => {
    if (index >= limit) setLimit(Math.ceil((index + 1) / PAGE_SIZE) * PAGE_SIZE);
  }, [index, limit]);
  useEffect(() => {
    if (rendered) document.getElementById(LIST_ID)?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [id, rendered]);

  // Seçili kayıt yoksa (ilk açılış, silinme) listenin ilkine geçilir
  useEffect(() => {
    if (!selected && list.items.length > 0) {
      navigate(`/kasa/${list.items[0].id}`, { replace: true });
    }
  }, [selected, list.items, navigate]);

  // Güncelleme şeridi (en üstte, DesktopShell) varken başlık çubuğunun payı şeridin üstünde kalır
  const top = useContentTop() + 24;

  return (
    <Box sx={{ display: 'flex', height: '100%', minHeight: 0 }}>
      <Box
        component="section"
        aria-label={t('Kayıtlar')}
        sx={{
          width: 360,
          flex: 'none',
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
            <Button variant="contained" size="small" onClick={() => openForm()}>
              <Icon name="ekle" size={18} strokeWidth={2.2} />
              {t('Yeni kayıt')}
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
          <FilterChips filter={list.filter} onChange={list.setFilter} counts={list.counts} />
        </Box>
        <Box id={LIST_ID} sx={{ flex: 1, overflowY: 'auto', px: 1.5, pb: 2 }}>
          {list.items.length === 0 && state.records.length === 0 ? (
            <Box component="p" sx={{ ...text.muted, px: 1, py: 3 }}>
              {t('Kasan boş. İlk kaydını "Yeni kayıt" ile ekle.')}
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
              <Box component="ul" sx={{ m: 0, p: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 0.25 }}>
                {shown.map((record) => {
                  const title = recordTitle(record);
                  const current = record.id === id;
                  return (
                    <Box component="li" key={record.id}>
                      <ButtonBase
                        aria-current={current ? 'true' : undefined}
                        onClick={() => navigate(`/kasa/${record.id}`)}
                        sx={{
                          width: '100%',
                          justifyContent: 'flex-start',
                          gap: 1.5,
                          p: 1,
                          borderRadius: '14px',
                          textAlign: 'left',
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
                      </ButtonBase>
                    </Box>
                  );
                })}
              </Box>
            </InfiniteScroll>
          )}
        </Box>
      </Box>

      <Box component="section" aria-label={t('Kayıt detayı')} sx={{ flex: 1, minWidth: 0, overflowY: 'auto' }}>
        {selected ? (
          <Box sx={{ maxWidth: 680, px: 5, pt: `${top + 8}px`, pb: 5, display: 'flex', flexDirection: 'column', gap: 2.25 }}>
            <RecordDetail key={selected.id} record={selected} variant="pane" onDeleted={() => navigate('/kasa', { replace: true })} />
          </Box>
        ) : (
          <Box sx={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: colors.muted }}>
            {state.records.length > 0 ? t('Bir kayıt seç.') : ''}
          </Box>
        )}
      </Box>

      <RecordFormDialog open={formOpen} initialName={formName} onClose={() => setFormOpen(false)} onSaved={(saved) => navigate(`/kasa/${saved}`)} />
    </Box>
  );
}
