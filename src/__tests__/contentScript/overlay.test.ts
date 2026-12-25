import { afterEach, describe, expect, it } from 'vitest';
import { createOverlay, frameMoved, frameScaleHolds } from '../../contentScript/overlay';
import { overlayHosts } from './overlayHosts';

// Eklentinin çerçevelerinin izlenmesi (inceleme bulgusu H13). happy-dom'da düzen yoktur: ölçümün kendisi (sayfanın
// taşıması, zoom ve transform ile küçültmesi) tarayıcı testinde (tarayici/satirIci.test.ts), burada kurallar.
describe('eklentinin çerçeveleri (overlay)', () => {
  afterEach(() => overlayHosts().forEach((host) => host.remove()));

  it('yer ya da boy değişikliği: yarım pikselden büyük fark', () => {
    const box = { left: 100, top: 200, width: 300, height: 120 };
    expect(frameMoved(box, { ...box })).toBe(false);
    expect(frameMoved(box, { ...box, left: 100.4 })).toBe(false);
    expect(frameMoved(box, { ...box, left: 130 })).toBe(true);
    expect(frameMoved(box, { ...box, top: 199 })).toBe(true);
    expect(frameMoved(box, { ...box, width: 299 })).toBe(true);
  });

  it('listenin kendi büyümesi taşıma değildir: bir kenarı yerinde kalan boy değişikliği (kullanıcı, 25 Aralık 2026: AppGallery girişinde hesaplar gelince "Liste yeni açıldı ya da yer değiştirdi")', () => {
    const box = { left: 100, top: 200, width: 300, height: 120 };
    // Kutunun altında: üst kenar yerinde, liste aşağı uzadı (bekleme yazısından hesaplara)
    expect(frameMoved(box, { ...box, height: 180 })).toBe(false);
    // Kutunun üstünde: alt kenar yerinde, liste yukarı uzadı
    expect(frameMoved(box, { ...box, top: 140, height: 180 })).toBe(false);
    // Boy verilenden farklı çizilemez (frameScaleHolds gizler): boyu yalnız eklenti değiştirir. Sayfa taşırsa iki kenar da oynar
    expect(frameMoved(box, { ...box, top: 150, height: 180 })).toBe(true);
    expect(frameMoved(box, { ...box, top: 230 })).toBe(true);
  });

  it('çerçeve verilen boyunda çizilmiyorsa (sayfanın zoom\'u ya da transform ile küçültmesi) ölçek tutmaz', () => {
    const intended = { width: 300, height: 120 };
    expect(frameScaleHolds({ width: 300, height: 120 }, intended)).toBe(true);
    // Küsuratlı yerleşim payı
    expect(frameScaleHolds({ width: 300.8, height: 119.5 }, intended)).toBe(true);
    // zoom: 0.5 ya da transform: scale(0.5)
    expect(frameScaleHolds({ width: 150, height: 60 }, intended)).toBe(false);
    expect(frameScaleHolds({ width: 600, height: 240 }, intended)).toBe(false);
    // Boyu henüz verilmemiş çerçeve denetlenmez
    expect(frameScaleHolds({ width: 0, height: 0 }, { width: Number.NaN, height: Number.NaN })).toBe(true);
  });

  it('köke giren her çerçeve Tab sırasından çıkar: liste de kaydetme önerisi de (klavyeyle yalnız kutudaki ↓)', async () => {
    const overlay = createOverlay();
    const list = document.createElement('iframe');
    overlay.root().append(list);
    overlay.watch(list);
    expect(list.tabIndex).toBe(-1);

    // Kaydetme önerisi kendi çerçevesini kurar (savePrompt.ts): gözlemci onu da alır
    const prompt = document.createElement('iframe');
    overlay.root().append(prompt);
    await Promise.resolve();
    expect(prompt.tabIndex).toBe(-1);
  });

  describe('alanın penceresindeki kap (modal; layer.ts)', () => {
    const card = () => document.getElementById('kart') as HTMLElement;
    afterEach(() => {
      document.body.innerHTML = '';
    });

    it('pencerenin görünen kutusunun ilk çocuğu, hidden nitelikli; aynı kök yeniden kullanılır, sayfa kaldırırsa yeniden kurulur', () => {
      document.body.innerHTML = '<div id="kart"><h2>Giriş</h2><form></form></div>';
      const overlay = createOverlay();
      overlay.addStyle('.a {}');
      const root = overlay.root(card());
      const host = card().firstElementChild as HTMLElement;
      expect(overlay.isHost(host)).toBe(true);
      // Kendi stili gösterir; sayfanın "gizli olmayan kardeşler" kuralları saymaz, son çocuk sayfanınki kalır
      expect(host.hidden).toBe(true);
      expect(host.getAttribute('style')).toContain('position: fixed !important');
      expect(card().lastElementChild?.localName).toBe('form');
      expect(host.shadowRoot).toBeNull();
      expect(host.localName).toBe('div');
      expect(overlay.root(card())).toBe(root);

      // Sonradan eklenen stil bütün köklere girer; en üst katmandaki kap kök öğenin son çocuğu, hidden değil
      overlay.addStyle('.b {}');
      expect(root.querySelectorAll('style')).toHaveLength(2);
      expect(overlay.root().querySelectorAll('style')).toHaveLength(2);
      const [top] = overlayHosts();
      expect(top.hidden).toBe(false);
      expect(document.documentElement.lastElementChild).toBe(top);

      host.remove();
      expect(overlay.root(card())).not.toBe(root);
      expect(overlay.isHost(card().firstElementChild as Element)).toBe(true);
      expect(overlay.isHost(host)).toBe(false);
    });

    it('öğenin ve olayın kabı: penceredeki kaptan gelen olay da eklentinin sayılır', () => {
      document.body.innerHTML = '<div id="kart"><form></form></div>';
      const overlay = createOverlay();
      const icon = document.createElement('button');
      overlay.root(card()).append(icon);
      const other = document.createElement('button');
      overlay.root().append(other);
      expect(overlay.hostOf(icon)).toBe(card().firstElementChild);
      expect(overlay.isTop(icon)).toBe(false);
      expect(overlay.isTop(other)).toBe(true);

      let ours: boolean | undefined;
      document.addEventListener('click', (event) => (ours = overlay.contains(event)), { once: true });
      icon.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
      expect(ours).toBe(true);
      document.addEventListener('click', (event) => (ours = overlay.contains(event)), { once: true });
      card().dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
      expect(ours).toBe(false);
    });

    it('penceredeki çerçeve de izlenir; en üst katmana taşınınca boşalan kap kalkar, en üst katmandaki hiç kalkmaz', async () => {
      document.body.innerHTML = '<div id="kart"><form></form></div>';
      const overlay = createOverlay();
      const icon = document.createElement('button');
      const frame = document.createElement('iframe');
      overlay.root(card()).append(icon, frame);
      await Promise.resolve();
      expect(frame.tabIndex).toBe(-1);

      overlay.move(frame);
      expect(overlay.isTop(frame)).toBe(true);
      // Simge hâlâ penceredeki kapta
      expect(overlay.isHost(card().firstElementChild as Element)).toBe(true);
      const root = icon.getRootNode();
      icon.remove();
      overlay.release(root);
      expect(card().firstElementChild?.localName).toBe('form');

      frame.remove();
      overlay.release(overlay.root());
      expect(overlayHosts()).toHaveLength(1);
    });
  });
});
