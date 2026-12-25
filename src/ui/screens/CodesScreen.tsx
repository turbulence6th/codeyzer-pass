import React, { useMemo, useState } from 'react';
import { Box, Button, ButtonBase } from '@mui/material';
import { matchesQuery, recordTitle } from '../../app/recordView';
import { recordIcon } from '../../app/siteIcons';
import type { RecordSummary } from '../../app/recordSummary';
import { useAppState, useCopyField } from '../AppContext';
import { SearchField } from '../components/Controls';
import { Icon } from '../components/Icon';
import { OtpCode } from '../components/OtpCode';
import { useQrImageSources, useScanSupported } from '../components/QrScan';
import { RecordAvatar } from '../components/RecordAvatar';
import { Screen } from '../components/Screen';
import { useIsDesktop, useRecordCode } from '../hooks';
import { radius, text } from '../theme/styles';
import { colors } from '../theme/tokens';
import { AuthenticatorImportDialog } from './AuthenticatorImportDialog';
import { RecordFormDialog } from './RecordFormDialog';
import { useT } from '../i18n';

/**
 * Uzun etiketli düğme dar ekranda ve büyük yazıda alt satıra geçer, ekranı yana kaydırmaz (5.5; 23 Aralık 2026, erişilebilirlik
 * denetimi: 320 px'te 1,4 ölçekte "Google Authenticator'dan aktar" ekrandan taşıyordu).
 */
/**
 * Geniş düzende kodlar kart ızgarasıdır (ARAYUZ_KURALLARI.md 5.5; 24 Aralık 2026 duyarlı arayüz incelemesi): birbirinin aynısı,
 * tek işi olan öğeler dar sütunda kod satırın en sağında, adından uzak kalıyordu. Sütun sayısı genişlikten çıkar (1024 px'te 2,
 * 1280'de 3, 1920'de 4), kırılma noktası yoktur; mobilde liste kalır.
 */
const GRID_WIDTH = 1400;
const CARD_MIN = 280;

const wrappingButton = { height: 'auto', minHeight: 48, py: 1, maxWidth: '100%', whiteSpace: 'normal', textAlign: 'center', lineHeight: 1.3 } as const;

/** İki adımlı doğrulama kodları: kodu olan bütün kayıtlar, o anki kodlarıyla. Dokununca kod kopyalanır. */
export function CodesScreen() {
  const t = useT();
  const { records } = useAppState();
  const [query, setQuery] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  // Kod ekle'de görselden Google Authenticator'ın aktarma kodu okunursa aktarma onunla açılır
  const [importCode, setImportCode] = useState<string>();
  const [importFromClipboard, setImportFromClipboard] = useState(false);
  const canScan = useScanSupported();
  const imageSources = useQrImageSources();
  const withCodes = useMemo(() => records.filter((record) => record.otp), [records]);
  const shown = withCodes.filter((record) => matchesQuery(record, query));
  const grid = useIsDesktop() && withCodes.length > 0;

  return (
    <Screen gap={1.75} maxWidth={grid ? GRID_WIDTH : undefined}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Box component="h1" sx={text.title1}>
          {t('Kodlar')}
        </Box>
        <Button variant="outlined" size="small" onClick={() => setFormOpen(true)} sx={{ bgcolor: colors.surface }}>
          <Icon name="ekle" size={18} />
          {t('Kod ekle')}
        </Button>
      </Box>
      {withCodes.length === 0 ? (
        <Box sx={{ py: 6, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5, textAlign: 'center' }}>
          <Box component="p" sx={text.title2}>
            {t('Henüz doğrulama kodu yok')}
          </Box>
          <Box component="p" sx={{ ...text.muted, maxWidth: 420 }}>
            {canScan === false
              ? imageSources.file
                ? t('Bir sitede iki adımlı doğrulamayı açarken QR kodunun ekran görüntüsünü seç ya da kurulum anahtarını yapıştır. Kayıtlı bir hesaba eklemek için kaydı düzenle.')
                : t('Bir sitede iki adımlı doğrulamayı açarken kurulum anahtarını yapıştır. Kayıtlı bir hesaba eklemek için kaydı düzenle.')
              : t('Bir sitede iki adımlı doğrulamayı açarken QR kodunu okut ya da kurulum anahtarını yapıştır. Kayıtlı bir hesaba eklemek için kaydı düzenle.')}
          </Box>
          <Button variant="contained" onClick={() => setImportOpen(true)} sx={{ mt: 1, ...wrappingButton }}>
            <Icon name="yukle" />
            {t("Google Authenticator'dan aktar")}
          </Button>
        </Box>
      ) : (
        <>
          {withCodes.length > 5 && (
            <Box sx={{ maxWidth: grid ? 560 : undefined }}>
              <SearchField value={query} onChange={setQuery} placeholder={t('Site ya da hesap ara')} label={t('Kodlarda ara')} />
            </Box>
          )}
          {shown.length === 0 ? (
            <Box component="p" sx={{ ...text.muted, py: 4, textAlign: 'center' }}>
              {t('Sonuç yok.')}
            </Box>
          ) : (
            <Box
              component="ul"
              sx={{
                m: 0,
                p: 0,
                listStyle: 'none',
                ...(grid
                  ? { display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${CARD_MIN}px, 1fr))`, gap: 1.25 }
                  : { display: 'flex', flexDirection: 'column', gap: 0.5 }),
              }}
            >
              {shown.map((record) => (
                <CodeRow key={record.id} record={record} card={grid} />
              ))}
            </Box>
          )}
          <Button variant="text" onClick={() => setImportOpen(true)} sx={{ alignSelf: grid ? 'flex-start' : 'center', ...wrappingButton }}>
            <Icon name="yukle" size={18} />
            {t("Google Authenticator'dan aktar")}
          </Button>
        </>
      )}
      <RecordFormDialog
        open={formOpen}
        otpFirst
        onClose={() => setFormOpen(false)}
        onAuthenticatorImport={(code, fromClipboard) => {
          setFormOpen(false);
          setImportCode(code);
          setImportFromClipboard(fromClipboard);
          setImportOpen(true);
        }}
      />
      <AuthenticatorImportDialog
        open={importOpen}
        firstCode={importCode}
        clipboardNote={importFromClipboard}
        onClose={() => {
          setImportOpen(false);
          setImportCode(undefined);
          setImportFromClipboard(false);
        }}
      />
    </Screen>
  );
}

/** Kodu VaultApp hesaplar (currentCode): anahtar arayüze gelmez; dokununca o anki kod kopyalanır. */
function CodeRow({ record, card = false }: { record: RecordSummary; card?: boolean }) {
  const t = useT();
  const { icons } = useAppState();
  const copyField = useCopyField();
  const live = useRecordCode(record.id, record.hlc);
  const title = recordTitle(record);
  return (
    <Box component="li">
      <ButtonBase
        disabled={!live}
        onClick={() => live && void copyField(record.id, 'otp')}
        aria-label={t('{name} doğrulama kodunu kopyala', { name: title })}
        sx={{
          width: '100%',
          justifyContent: 'flex-start',
          // Büyük yazı boyutunda (5.6) ad sığmazsa kod alt satıra geçer, ad iki harfe inmez
          flexWrap: 'wrap',
          gap: 1.5,
          // Kartta kod adın altında, kendi satırında
          ...(card ? { height: '100%', p: '14px 16px 12px 12px', rowGap: 1.25, alignContent: 'space-between' } : { p: '10px 14px 10px 8px' }),
          borderRadius: radius('card', 16),
          bgcolor: colors.surface,
          color: colors.text,
          textAlign: 'left',
          '&:hover': { bgcolor: colors.elevated },
        }}
      >
        <RecordAvatar title={title} icon={recordIcon(icons, record)} />
        <Box component="span" sx={{ flex: 1, minWidth: 64, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
          <Box component="span" sx={{ fontSize: 15, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {title}
          </Box>
          <Box component="span" sx={{ fontSize: 13, color: colors.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {record.kullaniciAdi || '—'}
          </Box>
        </Box>
        {live ? (
          <Box component="span" sx={card ? { flexBasis: '100%', pl: 0.5 } : { ml: 'auto' }}>
            <OtpCode otp={live} />
          </Box>
        ) : (
          <Box component="span" sx={{ fontSize: 13, color: colors.muted, ...(card && { flexBasis: '100%', pl: 0.5 }) }}>
            {t('Anahtar okunamadı')}
          </Box>
        )}
      </ButtonBase>
    </Box>
  );
}
