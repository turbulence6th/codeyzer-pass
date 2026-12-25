import React, { useRef, useState } from 'react';
import { Box, Button, ButtonBase, Dialog } from '@mui/material';
import { FEEDBACK_TEXT_MAX, feedbackDraftProblem } from '../../app/feedback';
import useNotifier from '../../hooks/useNotifier';
import { usePlatform, useRun } from '../AppContext';
import { Field, GhostIconButton, Notice } from '../components/Controls';
import { Icon } from '../components/Icon';
import { prepareScreenshot, type PreparedScreenshot } from '../feedbackImage';
import { useIsDesktop } from '../hooks';
import { privacyPolicyUrl } from '../links';
import { radius, text } from '../theme/styles';
import { belowTopInset } from '../theme/theme';
import { colors } from '../theme/tokens';
import { useLocale, useT } from '../i18n';

/**
 * Geri bildirim (Ayarlar › Destek; MASAUSTU_UYGULAMASI.md 7.12): kullanıcı ne olduğunu yazar, isterse cevap için e-posta
 * adresini ve bir ekran görüntüsü ekler: yapıştırır, sürükler ya da seçer (kullanıcının kararı: uygulama ekranı kendisi
 * çekmez). Görüntü gönderilmeden önce önizlenir ve kaldırılabilir; eklenince içinde parola olmadığına bakması söylenir.
 * Gönderilenler pencerede yazılıdır, kasadan hiçbir şey gitmez. Pencere kapanınca taslak ve görüntü bırakılır; içi doluyken
 * dışarı tıklamak kapatmaz.
 */
export function FeedbackDialog({ open, onClose }: { open: boolean; onClose(): void }) {
  const t = useT();
  const locale = useLocale();
  const desktop = useIsDesktop();
  const run = useRun();
  const { feedback } = usePlatform();
  const { notifySuccess } = useNotifier();
  const fileInput = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState('');
  const [replyTo, setReplyTo] = useState('');
  const [shot, setShot] = useState<PreparedScreenshot | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [sending, setSending] = useState(false);
  const [dragging, setDragging] = useState(false);

  const problem = feedbackDraftProblem({ text: message, replyTo });
  const canSend = !problem && !sending && !preparing;

  const reset = () => {
    setMessage('');
    setReplyTo('');
    setShot(null);
    setDragging(false);
  };

  const close = () => {
    if (sending) return;
    reset();
    onClose();
  };

  const addImage = async (file: File | null | undefined) => {
    if (!file || preparing || sending) return;
    setPreparing(true);
    try {
      const prepared = await run(() => prepareScreenshot(file));
      if (prepared) setShot(prepared);
    } finally {
      setPreparing(false);
    }
  };

  // Görüntü yapıştırılınca eklenir; metin yapıştırma olduğu gibi kutuya gider
  const onPaste = (event: React.ClipboardEvent) => {
    const item = [...event.clipboardData.items].find((entry) => entry.kind === 'file' && entry.type.startsWith('image/'));
    if (!item) return;
    event.preventDefault();
    void addImage(item.getAsFile());
  };

  const carriesFiles = (event: React.DragEvent) => [...event.dataTransfer.types].includes('Files');

  const onDragOver = (event: React.DragEvent) => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    setDragging(true);
  };

  const onDrop = (event: React.DragEvent) => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    setDragging(false);
    void addImage(event.dataTransfer.files[0]);
  };

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSend) return;
    setSending(true);
    try {
      const sent = await run(async () => {
        await feedback.send({ text: message, ...(replyTo.trim() && { replyTo }), ...(shot && { screenshot: shot.screenshot }) });
        return true;
      });
      if (sent) {
        notifySuccess(t('Geri bildirimin gönderildi. Teşekkürler!'));
        reset();
        onClose();
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={(_event, reason) => {
        if (reason === 'backdropClick' && (message.trim() || shot)) return;
        close();
      }}
      fullScreen={!desktop}
      fullWidth
      maxWidth="sm"
      aria-labelledby="geri-bildirim-basligi"
      slotProps={{ paper: { sx: desktop ? { borderRadius: radius('dialog', 20), border: `1px solid ${colors.border}` } : undefined } }}
    >
      <Box
        component="form"
        onSubmit={send}
        onPaste={onPaste}
        onDragOver={onDragOver}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        sx={{
          display: 'flex',
          flexDirection: 'column',
          gap: 2.25,
          px: desktop ? 4 : 2.5,
          pt: desktop ? 3.5 : belowTopInset(16),
          pb: desktop ? 3.5 : 'calc(env(safe-area-inset-bottom) + 24px)',
          minHeight: desktop ? undefined : '100%',
          flexShrink: 0,
          boxSizing: 'border-box',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Box component="h2" id="geri-bildirim-basligi" sx={{ ...text.title2, fontSize: 22, fontWeight: 800 }}>
            {t('Geri bildirim')}
          </Box>
          <GhostIconButton icon="kapat" label={t('Kapat')} onClick={close} />
        </Box>

        <Box component="p" sx={text.muted}>
          {t('Bir sorun mu var ya da bir önerin mi? Bize yaz.')}
        </Box>

        <Field
          label={t('Ne oldu ya da ne önerirsin?')}
          value={message}
          onChange={(event: React.ChangeEvent<HTMLTextAreaElement>) => setMessage(event.target.value)}
          multiline
          minRows={5}
          maxRows={12}
          autoFocus
          disabled={sending}
        />
        <Field
          label={t('Cevap için e-posta adresin (isteğe bağlı)')}
          value={replyTo}
          onChange={(event: React.ChangeEvent<HTMLInputElement>) => setReplyTo(event.target.value)}
          type="email"
          disabled={sending}
          inputProps={{ autoComplete: 'email', spellCheck: false, autoCapitalize: 'none' }}
        />

        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          <Box component="span" sx={text.label}>
            {t('Ekran görüntüsü (isteğe bağlı)')}
          </Box>
          {shot ? (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25, alignItems: 'flex-start' }}>
              <Box
                component="img"
                src={shot.preview}
                alt={t('Eklenen ekran görüntüsü')}
                sx={{ maxWidth: '100%', maxHeight: 240, borderRadius: radius('card', 12), border: `1px solid ${colors.border}`, objectFit: 'contain', display: 'block' }}
              />
              <Button variant="outlined" onClick={() => setShot(null)} disabled={sending} startIcon={<Icon name="sil" size={18} />}>
                {t('Görüntüyü kaldır')}
              </Button>
              <Notice tone="neutral" icon="bilgi">
                {t('Göndermeden önce görüntüde parola ya da başkalarının görmesini istemediğin bir bilgi olmadığına bak.')}
              </Notice>
            </Box>
          ) : (
            <ButtonBase
              onClick={() => fileInput.current?.click()}
              disabled={preparing || sending}
              sx={{
                minHeight: 104,
                px: 2,
                py: 2,
                display: 'flex',
                flexDirection: 'column',
                gap: 0.75,
                borderRadius: radius('card', 14),
                border: `1.5px dashed ${dragging ? colors.primaryText : colors.border}`,
                background: dragging ? colors.primaryTint : 'transparent',
                color: colors.muted,
                textAlign: 'center',
              }}
            >
              <Icon name="resim" color={dragging ? colors.primaryText : colors.muted} />
              <Box component="span" sx={{ fontSize: 15, fontWeight: 600, color: colors.text }}>
                {preparing ? t('Görüntü hazırlanıyor…') : t('Ekran görüntüsü ekle')}
              </Box>
              <Box component="span" sx={{ fontSize: 13 }}>
                {t('Görüntüyü buraya yapıştırabilir ya da sürükleyebilirsin.')}
              </Box>
            </ButtonBase>
          )}
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            hidden
            onChange={(event) => {
              void addImage(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
        </Box>

        <Box component="p" sx={{ m: 0, fontSize: 13, lineHeight: '19px', color: colors.muted }}>
          {t(
            "Gönderilenler: yazdığın metin, eklediysen e-posta adresin ve ekran görüntün; uygulamanın sürümü, dili ve işletim sisteminin sürümü. Kasandan hiçbir şey gönderilmez. Geri bildirim Codeyzer'ın sunucusunda (feedback.codeyzer.com) saklanır."
          )}{' '}
          <Box component="a" href={privacyPolicyUrl(locale)} target="_blank" rel="noopener noreferrer" sx={{ color: colors.primaryText }}>
            {t('Gizlilik politikası')}
          </Box>
        </Box>

        <Box sx={{ flex: 1 }} />
        {problem && (
          <Box
            component="p"
            id="geri-bildirim-eksik"
            sx={{ m: 0, mb: -1, fontSize: 13, lineHeight: '18px', color: message.trim() ? colors.dangerText : colors.muted }}
          >
            {t(problem, { count: FEEDBACK_TEXT_MAX })}
          </Box>
        )}
        <Box sx={{ display: 'flex', flexDirection: desktop ? 'row-reverse' : 'column', gap: 1.25, mt: problem ? 0 : 1 }}>
          <Button
            type="submit"
            variant="contained"
            size="large"
            disabled={!canSend}
            aria-describedby={problem ? 'geri-bildirim-eksik' : undefined}
            sx={{ flex: desktop ? 1 : undefined }}
          >
            {sending ? t('Gönderiliyor…') : t('Gönder')}
          </Button>
          <Button variant="text" size="large" onClick={close} disabled={sending}>
            {t('Vazgeç')}
          </Button>
        </Box>
      </Box>
    </Dialog>
  );
}
