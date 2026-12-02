import { describe, expect, it } from 'vitest';
import { ClickGuardState, MIN_VISIBLE_MS, POINTER_ARRIVAL_MS, type PointerSample } from '../../inline/ui';

/** İmleç ekranda (sx, sy), çerçevede (cx, cy); çerçeve kaymadıkça iki fark aynı kalır. */
const at = (screenX: number, screenY: number, clientX = screenX - 100, clientY = screenY - 100): PointerSample => ({ screenX, screenY, clientX, clientY });

/** Fareyle tıklama t anında: basış (imleç verilen yerde) ve korumanın cevabı. */
function clickAt(state: ClickGuardState, t: number, where: PointerSample = at(150, 150)) {
  state.pointer(where, t, true);
  return state.refusal('fare', t);
}

// Liste ve kaydetme önerisinin tıklatma koruması (inceleme bulguları C9, H13). Gerçek görünürlük, taşıma ve tıklama
// tarayıcı testinde (tarayici/satirIci.test.ts); burada kuralların kendisi, zaman elle verilerek.
describe('tıklatma koruması (ClickGuardState)', () => {
  /** 0'da görünür olan, imlecin 0'da girdiği çerçeve. */
  function shown(): ClickGuardState {
    const state = new ClickGuardState();
    state.visible(true, 0);
    state.pointer(at(150, 150), 0);
    return state;
  }

  it('çerçeve tam görünmüyorsa ya da yeni göründüyse tıklama kabul edilmez', () => {
    const state = new ClickGuardState();
    state.pointer(at(150, 150), 0);
    expect(clickAt(state, 1000)).toBe('gorunmuyor');
    expect(state.readyFor('fare', 1000)).toBeUndefined();

    state.visible(true, 1000);
    expect(clickAt(state, 1000 + MIN_VISIBLE_MS - 1)).toBe('yeni');
    expect(clickAt(state, 1000 + MIN_VISIBLE_MS)).toBeUndefined();
    expect(state.readyFor('fare', 1000 + MIN_VISIBLE_MS)).toBe(MIN_VISIBLE_MS);

    // Görünmez olunca süre baştan
    state.visible(false, 2000);
    state.visible(true, 2100);
    expect(clickAt(state, 2100 + MIN_VISIBLE_MS - 1)).toBe('yeni');
  });

  it('fareyle: imleç basıştan biraz önce çerçevede olmalı, beklemesi gerekmez; liste duran imlecin altına geldiyse ilk tıklama reddedilir', () => {
    const state = new ClickGuardState();
    state.visible(true, 0);

    // İmleç listeye girip hemen basar (400 ms beklemeden): kabul
    state.pointer(at(150, 150), 5000);
    expect(clickAt(state, 5000 + POINTER_ARRIVAL_MS, at(170, 160))).toBeUndefined();
    expect(state.readyFor('fare', 5000 + POINTER_ARRIVAL_MS)).toBe(5000 + POINTER_ARRIVAL_MS);

    // Liste duran imlecin altına geldi: çerçevenin ilk olayları basışla aynı damgayı taşır, reddedilir
    state.pointerLeft();
    state.pointer(at(300, 300), 6000);
    expect(clickAt(state, 6000, at(300, 300))).toBe('yeni');
    expect(state.readyFor('fare', 6000)).toBeUndefined();
    // Basışın kendisi uzun sürse de (tıklama bırakınca gelir) ölçü basış anınındır
    expect(state.refusal('fare', 6000 + 500)).toBe('yeni');
    // Kullanıcı ipucunu görüp yeniden tıklar: imleç artık çerçevede
    expect(clickAt(state, 6900, at(300, 300))).toBeUndefined();

    // İmleç hiç gelmeden basış (basıştan önce olay yok) da reddedilir
    state.pointerLeft();
    expect(clickAt(state, 8000)).toBe('yeni');
  });

  it('çerçeve yer ya da boy değiştirince bekleme baştan başlar (sayfa listeyi imlecin gideceği yere taşıdı)', () => {
    const state = shown();
    expect(clickAt(state, 1000)).toBeUndefined();
    state.moved(1000);
    expect(clickAt(state, 1000 + MIN_VISIBLE_MS - 1)).toBe('yeni');
    expect(state.readyFor('fare', 1000 + MIN_VISIBLE_MS - 1)).toBe(MIN_VISIBLE_MS - 1);
    expect(clickAt(state, 1000 + MIN_VISIBLE_MS)).toBeUndefined();
  });

  it('imleç dururken çerçeve altında kayarsa (olay gelmez) sonraki olay ele verir: taşındı, imleç de yeni geldi', () => {
    const state = shown();
    // İmleç ekranda aynı yerde, çerçevede 30 px solda: çerçeve 30 px sağa kaydı; ele veren olay basışın kendisi
    expect(clickAt(state, 1000, at(150, 150, 20, 50))).toBe('yeni');
    expect(state.refusal('fare', 1000 + MIN_VISIBLE_MS)).toBe('yeni');
    // Liste yerinde durdu, imleç orada: ikinci tıklama kabul
    expect(clickAt(state, 1000 + MIN_VISIBLE_MS, at(150, 150, 20, 50))).toBeUndefined();
    // Dokunmada da taşıma sayılır
    state.pointer(at(150, 150, 60, 50), 2000);
    expect(state.refusal('dokunma', 2100)).toBe('yeni');
  });

  it('klavyeyle: seçim ancak kutudaki ↓ ile başlarsa (Tab ya da sayfanın verdiği odakla değil); imleç aranmaz', () => {
    const state = new ClickGuardState();
    state.visible(true, 0);
    expect(state.refusal('klavye', 5000)).toBe('klavye');
    expect(state.readyFor('klavye', 5000)).toBeUndefined();

    state.armKeyboard();
    expect(state.keyboardArmed).toBe(true);
    expect(state.refusal('klavye', 5000)).toBeUndefined();
    expect(state.readyFor('klavye', 5000)).toBe(5000);
    // Görünürlük ve taşıma kuralları klavyede de geçerli
    state.moved(5000);
    expect(state.refusal('klavye', 5100)).toBe('yeni');

    // Odak çerçeveden çıktı: yeniden ↓ gerekir
    state.disarmKeyboard();
    expect(state.refusal('klavye', 9000)).toBe('klavye');
    // Klavyeyi açmak fareyi açmaz: fareyle basıştan önce imleç çerçevede olmalı
    expect(state.refusal('fare', 9000)).toBe('yeni');
  });

  it('dokunmada imleç yoktur: parmak bastığı an girer; görünürlük ve taşıma kuralları yeter', () => {
    const state = new ClickGuardState();
    state.visible(true, 0);
    expect(state.refusal('dokunma', 1000)).toBeUndefined();
    state.visible(true, 1000);
    expect(state.refusal('dokunma', 1000)).toBeUndefined();
    state.visible(false, 1500);
    state.visible(true, 1600);
    expect(state.refusal('dokunma', 1700)).toBe('yeni');
  });
});
