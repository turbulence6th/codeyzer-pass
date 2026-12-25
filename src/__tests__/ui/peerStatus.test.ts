import { describe, expect, it } from 'vitest';
import type { DeviceView } from '../../app/VaultApp';
import type { DevicePlatform } from '../../core/types';
import { peerStatus, waitingHint } from '../../ui/components/PeerStatus';

const es = (platform: DevicePlatform, extra: Partial<DeviceView> = {}) =>
  ({ info: { platform, name: 'Galaxy Tab' }, nearby: false, ...extra }) as unknown as DeviceView;
const sorunsuz = {} as Parameters<typeof waitingHint>[2];

describe('bekleyen değişiklik ne olunca gider (kullanıcı, 25 Aralık 2026: tablet aynı ağdayken "aynı ağda olunca gider" yazıyordu)', () => {
  it('masaüstü arka planda da dinler: aynı ağa gelince gider', () => {
    expect(waitingHint(es('macos'), 'here', sorunsuz)).toBe('Aynı ağda olunca gider.');
  });

  it('telefon ve tablet arka planda dinlemez: adıyla, o cihazda uygulama açılınca gider', () => {
    expect(waitingHint(es('android'), 'here', sorunsuz)).toBe('Galaxy Tab cihazı arka planda eşitlenince ya da uygulama açılınca gider.');
    expect(waitingHint(es('ios'), 'here', sorunsuz)).toBe('Galaxy Tab cihazı arka planda eşitlenince ya da uygulama açılınca gider.');
  });

  it('bulut yolunu açacak ayar telefon ve tablette de söylenir', () => {
    expect(waitingHint(es('android', { cloudFix: 'drive-there' }), 'here', sorunsuz)).toBe(
      "Galaxy Tab cihazı arka planda eşitlenince ya da uygulama açılınca gider. Uzaktayken de gitmesi için Galaxy Tab cihazında da Google Drive'ı aç."
    );
  });
});

describe('kart pencereyle aynı şeyi söyler (kullanıcı, 25 Aralık 2026: kart "gidecek değişiklik yok", pencere "1 gönderim" diyordu)', () => {
  const bekleyen = (waiting: Partial<DeviceView['waiting']>, extra: Partial<DeviceView> = {}) =>
    es('android', { behind: { cloud: 0, missing: 0 }, waiting: { inbox: {}, cloud: {}, outbox: {}, ...waiting }, ...extra });

  it('bu cihazın değişikliği olmasa da giden kutusunda bekleyen gönderim varsa "bekliyor" der', () => {
    const status = peerStatus(bekleyen({ letters: 2, lettersHere: 2 }), sorunsuz);
    expect(status.label).toBe('Gönderilmeyi bekliyor');
    expect(status.text).toBe('Gidecek değişiklik var');
    expect(status.hint).toBe('Galaxy Tab cihazı arka planda eşitlenince ya da uygulama açılınca gider.');
  });

  it('buluta bırakılmış gönderim bulutta bekler', () => {
    const status = peerStatus(bekleyen({ letters: 1, lettersInCloud: 1 }, { cloudRoute: 'drive' }), sorunsuz);
    expect(status.label).toBe("Google Drive'da bekliyor");
    expect(status.text).toBe("Gidecek değişiklik Google Drive'da bekliyor");
  });

  it('gönderimler eşin gelen kutusuna ulaştıysa bekleyen yok', () => {
    expect(peerStatus(bekleyen({ letters: 1 }), sorunsuz).label).toBe('Bu cihazdan gidecek değişiklik yok');
  });
});

describe('metinler düz kullanıcı için (ajan incelemesi, 25 Aralık 2026)', () => {
  it('"bu cihaz" yalnız elindeki cihazdır: başka cihazın değişikliği "gönderilmeyi bekliyor"', () => {
    const status = peerStatus(es('macos', { behind: { cloud: 0, missing: 2 }, waiting: { inbox: {}, cloud: {}, outbox: {} } }), sorunsuz);
    expect(status.label).toBe('Gönderilmeyi bekliyor');
    expect(status.text).toBe('2 değişiklik gönderilmeyi bekliyor');
  });

  it('cihaz çıkarma: hangi cihazın bilmediği adıyla söylenir', () => {
    const status = peerStatus(es('android', { behind: { cloud: 0, missing: 0 }, waiting: { inbox: {}, cloud: {}, outbox: {}, removals: 1 } }), sorunsuz);
    expect(status.text).toBe('Çıkardığın cihazı henüz bilmiyor');
    expect(status.hint).toBe('Galaxy Tab cihazı bunu öğrenene kadar çıkardığın cihaza yeni parolaları gönderebilir. Onu aç, aynı ağa getir ya da internete bağla.');
  });

  it('bulutta bekleyen: bilgisayar internete bağlanınca, telefon uygulama açılınca ya da arka planda alır', () => {
    expect(waitingHint(es('windows'), 'cloud', sorunsuz)).toBe('Galaxy Tab cihazı internete bağlanınca alır.');
    expect(waitingHint(es('android'), 'cloud', sorunsuz)).toBe('Galaxy Tab cihazı uygulama açılınca ya da arka planda eşitlenince alır.');
  });

  it('buluta "gönderilir"; Drive\'ı açacak cihaz adıyla ve yeriyle söylenir', () => {
    expect(waitingHint(es('android', { cloudRoute: 'drive' }), 'here', sorunsuz)).toBe("Birazdan Google Drive'a gönderilir.");
    expect(waitingHint(es('ios', { cloudRoute: 'icloud' }), 'here', sorunsuz)).toBe("Birazdan iCloud'a gönderilir.");
    expect(waitingHint(es('macos', { cloudFix: 'drive-here' }), 'here', sorunsuz)).toBe(
      "Aynı ağda olunca gider. Uzaktayken de gitmesi için Ayarlar › Eşitleme'de Google Drive'ı aç; Galaxy Tab cihazında da açık olmalı."
    );
  });
});
