import React, { useMemo, useState } from 'react';
import { Box, Button, ButtonBase } from '@mui/material';
import { matchesQuery, recordTitle } from '../../app/recordView';
import { recordIcon } from '../../app/siteIcons';
import type { RecordSummary } from '../../app/recordSummary';
import { useAppState, useCopyField } from '../AppContext';
import { SearchField } from '../components/Controls';
import { Icon } from '../components/Icon';
import { OtpCode } from '../components/OtpCode';
import { useScanSupported } from '../components/QrScan';
import { RecordAvatar } from '../components/RecordAvatar';
import { Screen } from '../components/Screen';
import { useRecordCode } from '../hooks';
import { text } from '../theme/styles';
import { colors } from '../theme/tokens';
import { AuthenticatorImportDialog } from './AuthenticatorImportDialog';
import { RecordFormDialog } from './RecordFormDialog';
import { useT } from '../i18n';

/** İki adımlı doğrulama kodları: kodu olan bütün kayıtlar, o anki kodlarıyla. Dokununca kod kopyalanır. */
export function CodesScreen() {
  const t = useT();
  const { records } = useAppState();
  const [query, setQuery] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const canScan = useScanSupported();
  const withCodes = useMemo(() => records.filter((record) => record.otp), [records]);
  const shown = withCodes.filter((record) => matchesQuery(record, query));

  return (
    <Screen gap={1.75}>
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
              ? t('Bir sitede iki adımlı doğrulamayı açarken kurulum anahtarını yapıştır. Kayıtlı bir hesaba eklemek için kaydı düzenle.')
              : t('Bir sitede iki adımlı doğrulamayı açarken QR kodunu tara ya da kurulum anahtarını yapıştır. Kayıtlı bir hesaba eklemek için kaydı düzenle.')}
          </Box>
          <Button variant="contained" onClick={() => setImportOpen(true)} sx={{ mt: 1 }}>
            <Icon name="yukle" />
            {t("Google Authenticator'dan aktar")}
          </Button>
        </Box>
      ) : (
        <>
          {withCodes.length > 5 && (
            <SearchField value={query} onChange={setQuery} placeholder={t('Site ya da hesap ara')} label={t('Kodlarda ara')} />
          )}
          {shown.length === 0 ? (
            <Box component="p" sx={{ ...text.muted, py: 4, textAlign: 'center' }}>
              {t('Sonuç yok.')}
            </Box>
          ) : (
            <Box component="ul" sx={{ m: 0, p: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 0.5 }}>
              {shown.map((record) => (
                <CodeRow key={record.id} record={record} />
              ))}
            </Box>
          )}
          <Button variant="text" onClick={() => setImportOpen(true)} sx={{ alignSelf: 'center' }}>
            <Icon name="yukle" size={18} />
            {t("Google Authenticator'dan aktar")}
          </Button>
        </>
      )}
      <RecordFormDialog open={formOpen} onClose={() => setFormOpen(false)} />
      <AuthenticatorImportDialog open={importOpen} onClose={() => setImportOpen(false)} />
    </Screen>
  );
}

/** Kodu VaultApp hesaplar (currentCode): anahtar arayüze gelmez; dokununca o anki kod kopyalanır. */
function CodeRow({ record }: { record: RecordSummary }) {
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
          gap: 1.5,
          p: '10px 14px 10px 8px',
          borderRadius: '16px',
          bgcolor: colors.surface,
          color: colors.text,
          textAlign: 'left',
          '&:hover': { bgcolor: colors.elevated },
        }}
      >
        <RecordAvatar title={title} icon={recordIcon(icons, record)} />
        <Box component="span" sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
          <Box component="span" sx={{ fontSize: 15, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {title}
          </Box>
          <Box component="span" sx={{ fontSize: 13, color: colors.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {record.kullaniciAdi || '—'}
          </Box>
        </Box>
        {live ? (
          <OtpCode otp={live} />
        ) : (
          <Box component="span" sx={{ fontSize: 13, color: colors.muted }}>
            {t('Anahtar okunamadı')}
          </Box>
        )}
      </ButtonBase>
    </Box>
  );
}
