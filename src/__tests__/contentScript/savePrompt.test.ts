import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createOverlay } from '../../contentScript/overlay';
import { createSavePrompt } from '../../contentScript/savePrompt';
import { overlayHosts } from './overlayHosts';
import { testVisible } from './testVisible';

const TOKEN = 'a1'.repeat(16);

describe('kaydetme önerisi (sayfa tarafı)', () => {
  let prompt: ReturnType<typeof createSavePrompt>;

  beforeEach(() => {
    prompt = createSavePrompt({ overlay: createOverlay(), pageId: 'sayfa-2', frameUrl: 'about:blank', findOptions: { isVisible: testVisible } });
  });

  afterEach(() => {
    prompt.close();
    overlayHosts().forEach((host) => host.remove());
    document.body.innerHTML = '';
  });

  it('girişten sonraki sayfada öneriyi arka planın işaretiyle açar', () => {
    document.body.innerHTML = '<h1>Hoş geldin</h1>';
    expect(prompt.handle({ type: 'KAYDET_GOSTER', token: TOKEN })).toEqual({ reply: { shown: true, pageId: 'sayfa-2' } });
    expect(prompt.state()).toMatchObject({ open: true, src: `about:blank#${TOKEN}` });
    // Çerçeve kapalı gölge kökünde: sayfa göremez, adresindeki işareti de
    expect(document.querySelector('iframe')).toBeNull();
    expect(document.documentElement.outerHTML).not.toContain(TOKEN);
  });

  it('işaretsiz ya da biçimi tutmayan istekle açmaz (inceleme bulgusu H16)', () => {
    document.body.innerHTML = '<h1>Hoş geldin</h1>';
    expect(prompt.handle({ type: 'KAYDET_GOSTER' })).toEqual({ reply: { shown: false, pageId: 'sayfa-2' } });
    expect(prompt.handle({ type: 'KAYDET_GOSTER', token: 'x"><img src=x>' })).toEqual({ reply: { shown: false, pageId: 'sayfa-2' } });
    expect(prompt.state().open).toBe(false);
  });

  it('aynı işaret çerçeveyi yeniden açmaz; yeni öneri eski çerçevenin yerine yenisini açar', () => {
    document.body.innerHTML = '<h1>Hoş geldin</h1>';
    prompt.handle({ type: 'KAYDET_GOSTER', token: TOKEN });
    prompt.handle({ type: 'KAYDET_BOYUT', height: 200 });
    prompt.handle({ type: 'KAYDET_GOSTER', token: TOKEN });
    expect(prompt.state()).toMatchObject({ open: true, height: 200, src: `about:blank#${TOKEN}` });
    const fresh = 'b'.repeat(32);
    prompt.handle({ type: 'KAYDET_GOSTER', token: fresh });
    expect(prompt.state()).toMatchObject({ open: true, height: 80, src: `about:blank#${fresh}` });
  });

  it('sayfada hâlâ giriş formu varsa (giriş başarısız) açmaz', () => {
    document.body.innerHTML = '<form><input name="login"><input type="password" name="password"></form><p>Şifre yanlış</p>';
    expect(prompt.handle({ type: 'KAYDET_GOSTER', token: TOKEN })).toEqual({ reply: { shown: false, pageId: 'sayfa-2' } });
    expect(prompt.state().open).toBe(false);
  });

  it('boy sınırlanır, kapat kapatır; başka mesajlar tanınmaz', () => {
    prompt.handle({ type: 'KAYDET_GOSTER', token: TOKEN });
    prompt.handle({ type: 'KAYDET_BOYUT', height: 1000 });
    expect(prompt.state().height).toBe(260);
    prompt.handle({ type: 'KAYDET_BOYUT', height: 5 });
    expect(prompt.state().height).toBe(80);
    expect(prompt.handle({ type: 'KAYDET_KAPAT' })).toEqual({ reply: null });
    expect(prompt.state().open).toBe(false);
    expect(prompt.handle({ type: 'SATIR_ICI_KAPAT' })).toBeUndefined();
  });
});
