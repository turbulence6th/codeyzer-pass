import React, { useId } from 'react';
import { Box, Button, Dialog } from '@mui/material';
import type { SavedLoginQuestion } from '../../app/VaultApp';
import { hostOf, recordTitle } from '../../app/recordView';
import { useAppState, useRun, useVault } from '../AppContext';
import { Icon } from '../components/Icon';
import { radius, text } from '../theme/styles';
import { colors } from '../theme/tokens';
import { useT } from '../i18n';

/**
 * Otomatik doldurmada kaydedilen parolanın nereye yazılacağı (inceleme bulgusu H11): uygulamaya bağlı kayıt yoksa ama aynı
 * kullanıcı adı ve parolalı kayıt varsa (ör. Gmail) ya da kayıt uygulamaya yalnız paket adıyla bağlıysa uygulama hiçbir
 * kayda sorusuz bağlanmaz. Kullanıcı seçer: "<kayıt> kaydına bağla" ya da "Yeni kayıt olarak kaydet". "Şimdi değil" ve
 * pencerenin kapanması parolayı kaybettirmez: kutuda mühürlü bekler, kasa bir sonraki açılışta yeniden sorar. Soruda
 * parola yoktur. Sorular sırayla, birer birer.
 */
export function SavedLoginDialog() {
  const t = useT();
  const app = useVault();
  const run = useRun();
  const id = useId();
  const { phase, savedLoginQuestions, records } = useAppState();
  const question: SavedLoginQuestion | undefined = phase === 'unlocked' ? savedLoginQuestions[0] : undefined;
  if (!question) return null;

  const candidates = question.candidates.flatMap((candidate) => {
    const record = records.find((item) => item.id === candidate);
    return record ? [{ id: record.id, name: recordTitle(record), detail: hostOf(record.metadata.url) }] : [];
  });
  const appName = question.title || question.app;
  const answer = (choice: Parameters<typeof app.answerSavedLogin>[1]) => void run(() => app.answerSavedLogin(question.id, choice));
  // Aday kayıt soru açıkken silinmiş olabilir: o zaman yalnız yeni kayıt
  const [first] = candidates;
  const message = !first
    ? t('Bu parola için kasada önerilecek kayıt kalmadı; yeni kayıt olarak kaydedebilirsin.')
    : question.kind === 'imza'
      ? t('{name} kaydı bu uygulamaya yalnız paket adıyla bağlı, imzası kayıtlı değil. Bağlarsan parolası güncellenir ve bu uygulamanın imzası kayda eklenir: aynı adla yüklenmiş başka bir uygulama bu kaydı artık almaz.', {
          name: first.name,
        })
      : candidates.length > 1
        ? t('Kasanda aynı kullanıcı adı ve parolalı kayıtlar var. Aynı hesap hangisiyse onu bağla: kayıt bundan sonra bu uygulamada da önerilir. Aynı parolayı başka yerde de kullanıyorsan ilgisiz bir kayıt olabilir; emin değilsen yeni kayıt olarak kaydet.')
        : t('Kasanda aynı kullanıcı adı ve parolalı bir kayıt var. Aynı hesapsa bağla: kayıt bundan sonra bu uygulamada da önerilir. Aynı parolayı başka yerde de kullanıyorsan ilgisiz bir kayıt olabilir; emin değilsen yeni kayıt olarak kaydet.');

  return (
    <Dialog
      open
      onClose={() => answer('sonra')}
      aria-labelledby={`${id}-baslik`}
      aria-describedby={`${id}-ileti`}
      // Bildirimlerin (notistack, zIndex.snackbar) üstünde: önceki güncellemenin "Geri al"lı bildirimi sorunun altını
      // örtmesin (emülatörde görüldü). Bildirim soru kapanınca yeniden görünür; geri alma süresi işlemeye devam eder.
      sx={{ zIndex: (theme) => theme.zIndex.snackbar + 1 }}
      slotProps={{ paper: { sx: { m: 2, p: 3, width: '100%', maxWidth: 420, borderRadius: radius('dialog', 20), bgcolor: colors.surface, border: `1px solid ${colors.border}` } } }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
        <Box
          component="span"
          sx={{
            width: 44,
            height: 44,
            flex: 'none',
            borderRadius: radius('small', 14),
            bgcolor: colors.elevated,
            color: colors.primaryText,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="anahtar" size={22} strokeWidth={1.8} />
        </Box>
        <Box component="h2" id={`${id}-baslik`} sx={{ ...text.title2, minWidth: 0, overflowWrap: 'anywhere' }}>
          {t('{app} için kaydettiğin parola', { app: appName })}
        </Box>
      </Box>
      <Box sx={{ mt: 2, px: 1.5, py: 1.25, borderRadius: radius('card', 12), bgcolor: colors.elevated, minWidth: 0 }}>
        <Box sx={{ ...text.body, overflowWrap: 'anywhere' }}>{question.user || t('Kullanıcı adı yok')}</Box>
        <Box sx={{ ...text.small, mt: 0.25, overflowWrap: 'anywhere' }}>{question.app}</Box>
      </Box>
      <Box component="p" id={`${id}-ileti`} sx={{ ...text.muted, fontSize: 14, lineHeight: '20px', mt: 2 }}>
        {message}
      </Box>
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25, mt: 2.5 }}>
        {candidates.map((candidate) => (
          // İki satır: düğme yazısı ve kaydın adresi (aynı adlı kayıtlar ayırt edilsin); uzun ad satıra sığmazsa kırılır
          <Button
            key={candidate.id}
            variant="outlined"
            onClick={() => answer({ record: candidate.id })}
            fullWidth
            sx={{ height: 'auto', minHeight: 48, py: 1.25, flexDirection: 'column', gap: 0.25, whiteSpace: 'normal', textAlign: 'center' }}
          >
            <Box component="span" sx={{ overflowWrap: 'anywhere' }}>
              {t('{name} kaydına bağla', { name: candidate.name })}
            </Box>
            {candidate.detail && (
              <Box component="span" sx={{ ...text.small, fontWeight: 500, overflowWrap: 'anywhere' }}>
                {candidate.detail}
              </Box>
            )}
          </Button>
        ))}
        <Button variant="outlined" onClick={() => answer('yeni')} fullWidth>
          {t('Yeni kayıt olarak kaydet')}
        </Button>
        <Button variant="text" onClick={() => answer('sonra')} fullWidth>
          {t('Şimdi değil')}
        </Button>
      </Box>
      <Box component="p" sx={{ m: 0, mt: 1.5, fontSize: 12, lineHeight: '17px', color: colors.muted }}>
        {t('Karar vermezsen parola bekler; kasayı bir sonraki açışında yeniden sorulur.')}
      </Box>
    </Dialog>
  );
}
