import { afterEach, describe, expect, it } from 'vitest';
import { getVisibilityService } from '../../services/visibility/visibilityServiceFactory';

afterEach(() => {
  delete (window as unknown as { codeyzerDesktop?: unknown }).codeyzerDesktop;
});

/**
 * Uygulamadan çıkınca eşlere ulaşılabilir mi (VisibilityService.reachableWhenHidden; POSTA_VE_BULUT.md 3.8 › Kart): telefon
 * arka planda cevap vermez, eşlerine "ayrılıyorum" der; masaüstü küçültülünce ya da gizlenince bildirim alanından eşitlemeye
 * devam eder, demez. Fark servisin arkasındadır (AGENTS.md 4.1).
 */
describe('VisibilityService.reachableWhenHidden', () => {
  it('masaüstünde gizli pencere de ulaşılabilir', () => {
    (window as unknown as { codeyzerDesktop?: object }).codeyzerDesktop = {};
    expect(getVisibilityService().reachableWhenHidden()).toBe(true);
  });

  it('telefonda ve tarayıcıda gizlenen uygulama ulaşılamaz', () => {
    expect(getVisibilityService().reachableWhenHidden()).toBe(false);
  });
});
