import { describe, expect, it } from 'vitest';
import type { DeviceView } from '../../app/VaultApp';
import type { DevicePlatform } from '../../core/types';
import { peerStatus, peerStatusFor, waitingHint } from '../../ui/components/PeerStatus';
import { setLocale } from '../../i18n/locale';
import { colors } from '../../ui/theme/tokens';

const es = (platform: DevicePlatform, extra: Partial<DeviceView> = {}) =>
  ({ info: { platform, name: 'Galaxy Tab' }, nearby: false, ...extra }) as unknown as DeviceView;
const sorunsuz = {} as Parameters<typeof waitingHint>[2];
const yok = { introducing: [], stranger: false };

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
    es('android', { behind: { cloud: 0, missing: 0, elsewhere: 0 }, waiting: { inbox: {}, cloud: {}, outbox: {}, ...waiting }, ...extra });

  it('bu cihazın değişikliği olmasa da giden kutusunda bekleyen gönderim varsa "bekliyor" der', () => {
    const status = peerStatus(bekleyen({ letters: 2, lettersHere: 2 }), sorunsuz, yok);
    expect(status.label).toBe('Gönderilmeyi bekliyor');
    expect(status.text).toBe('Gidecek değişiklik var');
    expect(status.hint).toBe('Galaxy Tab cihazı arka planda eşitlenince ya da uygulama açılınca gider.');
  });

  it('buluta bırakılmış gönderim bulutta bekler', () => {
    const status = peerStatus(bekleyen({ letters: 1, lettersInCloud: 1 }, { cloudRoute: 'drive' }), sorunsuz, yok);
    expect(status.label).toBe("Google Drive'da bekliyor");
    expect(status.text).toBe("Gidecek değişiklik Google Drive'da bekliyor");
  });

  it('gönderimler eşin gelen kutusuna ulaştıysa bekleyen yok', () => {
    expect(peerStatus(bekleyen({ letters: 1 }, { lastSyncAt: 1_700_000_000_000 }), sorunsuz, yok).label).toBe('Bu cihazdan gidecek değişiklik yok');
  });
});

describe('metinler düz kullanıcı için (ajan incelemesi, 25 Aralık 2026)', () => {
  it('"bu cihaz" yalnız elindeki cihazdır: başka cihazın değişikliği "gönderilmeyi bekliyor"', () => {
    const status = peerStatus(es('macos', { behind: { cloud: 0, missing: 2, elsewhere: 0 }, waiting: { inbox: {}, cloud: {}, outbox: {} } }), sorunsuz, yok);
    expect(status.label).toBe('Gönderilmeyi bekliyor');
    expect(status.text).toBe('2 değişiklik gönderilmeyi bekliyor');
  });

  it('cihaz çıkarma: hangi cihazın bilmediği adıyla söylenir', () => {
    const status = peerStatus(es('android', { behind: { cloud: 0, missing: 0, elsewhere: 0 }, waiting: { inbox: {}, cloud: {}, outbox: {}, removals: 1 } }), sorunsuz, yok);
    expect(status.text).toBe('Çıkardığın cihazı henüz bilmiyor');
    expect(status.hint).toBe('Galaxy Tab cihazı bunu öğrenene kadar çıkardığın cihaza yeni parolaları gönderebilir. Onu aç, aynı ağa getir ya da internete bağla.');
  });

  it('bulutta bekleyen: bilgisayar internete bağlanınca, telefon uygulama açılınca ya da arka planda alır', () => {
    expect(waitingHint(es('windows'), 'cloud', sorunsuz)).toBe('Galaxy Tab cihazı bir sonraki kontrolünde alır.');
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

describe('yeni cihaz (25 Aralık 2026: Samsung\'un eşleştirdiği Fedora\'yı Casper hiç öğrenmedi, kart "gidecek değişiklik yok" diyordu)', () => {
  const sessiz = (extra: Partial<DeviceView> = {}) => es('android', { behind: { cloud: 0, missing: 0, elsewhere: 0 }, waiting: { inbox: {}, cloud: {}, outbox: {} }, ...extra });

  it('bu cihazla hiç eşitlenmemiş cihaz "Henüz eşitlenmedi" der, "gidecek değişiklik yok" demez', () => {
    const status = peerStatus(sessiz(), sorunsuz, yok);
    expect(status.label).toBe('Henüz eşitlenmedi');
    expect(status.text).toBe('Henüz eşitlenmedi');
    expect(status.icon).not.toBe('onay');
  });

  it('bir kez eşitlendiyse ya da aynı ağdaysa önceki gibi', () => {
    expect(peerStatus(sessiz({ lastSyncAt: 1_700_000_000_000 }), sorunsuz, yok).label).toBe('Bu cihazdan gidecek değişiklik yok');
    // Aynı ağda ama şu an bağlı değil (yoklamaya cevap vermiyor): gri saat, an yoksa an yazılmaz
    expect(peerStatus(sessiz({ nearby: true }), sorunsuz, yok)).toMatchObject({ icon: 'saat', text: 'Gidecek değişiklik yok', label: 'Bu cihazdan gidecek değişiklik yok' });
    expect(peerStatus(sessiz({ through: '000001700000000000:000000:mac' }), sorunsuz, yok).label).toBe('Bu cihazdan gidecek değişiklik yok');
  });

  it('ekleyende: yeni cihazı henüz tanımayan cihazın kartı duyurunun beklediğini adıyla söyler', () => {
    const status = peerStatus(sessiz({ lastSyncAt: 1 }), sorunsuz, { introducing: ['Fedora'], stranger: false });
    expect(status.label).toBe('Yeni cihaz duyurusu bekliyor');
    expect(status.text).toBe('Yeni cihaz duyurusu bekliyor');
    expect(status.hint).toBe('Fedora cihazını henüz tanımıyor.');
    expect(peerStatus(sessiz({ lastSyncAt: 1 }), sorunsuz, { introducing: ['Fedora', 'Pixel'], stranger: false }).hint).toBe('Fedora ve Pixel cihazlarını henüz tanımıyor.');
  });

  it('cihaz çıkarma duyurudan önce gelir', () => {
    const status = peerStatus(sessiz({ waiting: { inbox: {}, cloud: {}, outbox: {}, removals: 1 } }), sorunsuz, { introducing: ['Fedora'], stranger: false });
    expect(status.label).toBe('Cihaz çıkarma bekliyor');
  });

  it('takılan yeni cihazda (ekleyen onu tanıtamadan ayrıldı) diğer cihazlar onu tanımıyor: aktarılan çıkarma uyarısı yerine "Seni henüz tanımıyor"', () => {
    const status = peerStatus(sessiz({ waiting: { inbox: {}, cloud: {}, outbox: {}, removals: 1, letters: 1, lettersHere: 1 } }), sorunsuz, { introducing: [], stranger: true });
    expect(status.label).toBe('Seni henüz tanımıyor');
    expect(status.hint).toBeUndefined();
  });
});

describe('yeni cihazda henüz eşitlenmemiş eş (kullanıcı, 25 Aralık 2026: Casper\'ın eklediği Redmi\'de kilitli Samsung "Gidecek değişiklik var" diyordu)', () => {
  const samsung = (extra: Partial<DeviceView> = {}) =>
    ({ info: { platform: 'android', name: 'Samsung', deviceId: 'samsung' }, nearby: false, isSelf: false, behind: { cloud: 0, missing: 1, elsewhere: 0 }, waiting: { inbox: {}, cloud: {}, outbox: {}, letters: 1, lettersHere: 1 }, ...extra }) as unknown as DeviceView;

  it('bekleyen gönderim olsa da "Seni henüz tanımıyor"; ne olunca gideceğini ekleyenin adıyla söyler', () => {
    const status = peerStatus(samsung(), sorunsuz, { introducing: [], stranger: false, learnsFrom: 'Casper' });
    expect(status.label).toBe('Seni henüz tanımıyor');
    expect(status.text).toBe('Seni henüz tanımıyor');
    expect(status.hint).toBe('Casper cihazı diğer cihazlarınla eşitlenince seni tanır.');
  });

  it('İngilizce', () => {
    setLocale('en');
    try {
      const status = peerStatus(samsung(), sorunsuz, { introducing: [], stranger: false, learnsFrom: 'Casper' });
      expect(status.text).toBe("Doesn't know you yet");
      expect(status.hint).toBe('It will know you once Casper syncs with your other devices.');
    } finally {
      setLocale('tr');
    }
  });

  it('tek giriş noktası (kart, pencere ve kenar çubuğu aynı): durumdan duyuru bilgisini kendisi kurar', () => {
    const now = Date.UTC(2026, 11, 25, 12);
    const redmi = { info: { platform: 'android', name: 'Redmi', deviceId: 'redmi' }, isSelf: true, nearby: false, addedBy: { deviceId: 'casper', name: 'Casper' }, addedAt: now - 60_000 } as unknown as DeviceView;
    const casper = samsung({ info: { platform: 'android', name: 'Casper', deviceId: 'casper' }, lastSyncAt: now - 1_000, behind: { cloud: 0, missing: 0, elsewhere: 0 }, waiting: { inbox: {}, cloud: {}, outbox: {} } } as Partial<DeviceView>);
    const state = { devices: [redmi, casper, samsung()], cloudIssues: sorunsuz, selfRemoved: false };
    expect(peerStatusFor(state, samsung(), now).text).toBe('Seni henüz tanımıyor');
    // Ekleyende (Casper): kilitli Samsung'a duyuru bekliyor
    const self = { ...casper, isSelf: true } as DeviceView;
    const kilitli = samsung({ lastSyncAt: now - 1_000, pendingAdds: ['redmi'] } as Partial<DeviceView>);
    const yeni = { ...redmi, isSelf: false, addedBy: undefined, lastSyncAt: now } as unknown as DeviceView;
    expect(peerStatusFor({ devices: [self, kilitli, yeni], cloudIssues: sorunsuz, selfRemoved: false }, kilitli, now).label).toBe('Yeni cihaz duyurusu bekliyor');
  });
});

describe('sonra gelen değişikliğin ulaştığı bilinmiyor (kullanıcı, 25 Aralık 2026: Redmi\'nin değişikliği Samsung\'un Drive kutusunda beklerken Fedora Samsung\'u eşitlenmiş gösteriyordu)', () => {
  const samsung = (extra: Partial<DeviceView> = {}) =>
    es('android', {
      info: { platform: 'android', name: 'Samsung', deviceId: 'samsung' },
      lastSyncAt: Date.now() - 5 * 60_000,
      behind: { cloud: 0, missing: 0, elsewhere: 1 },
      waiting: { inbox: {}, cloud: {}, outbox: {} },
      ...extra,
    } as Partial<DeviceView>);

  it('yeşil onay yok, gri saat ve "Gidecek değişiklik yok · an"; sayı ve açıklama yok (25 Aralık 2026, zincir kararı; "Son eşitleme" 26 Aralık 2026\'da kalktı)', () => {
    const status = peerStatus(samsung(), sorunsuz, yok);
    expect(status.icon).toBe('saat');
    expect(status.color).not.toBe(colors.warningText);
    expect(status.color).toBe(colors.muted);
    expect(status.label).toBe('Bu cihazdan gidecek değişiklik yok');
    expect(status.text).toBe('Gidecek değişiklik yok · 5 dk önce');
    expect(status.hint).toBeUndefined();
    expect(peerStatus(samsung({ behind: { cloud: 0, missing: 0, elsewhere: 3 } }), sorunsuz, yok).hint).toBeUndefined();
  });

  it('doğrudan eşitleme yoksa geçişli bilginin anı (B4): "Eşitlendi" ile "Henüz eşitlenmedi" arasında gidip gelmemeli', () => {
    const transitive = { seq: 3, device: 'fedora', deviceName: 'Fedora', at: Date.now() - 2 * 60_000 };
    const status = peerStatus(samsung({ lastSyncAt: undefined, transitive }), sorunsuz, yok);
    expect(status.text).toBe('Gidecek değişiklik yok · 2 dk önce');
    expect(status.icon).toBe('saat');
    expect(status.hint).toBeUndefined();
    // Bir şey kalmayınca nötr: gri saat, "Eşitlendi" ve onay yok; yol ve aracı yazılmaz (kullanıcı, 25 ve 26 Aralık 2026)
    const gecisli = peerStatus(samsung({ lastSyncAt: undefined, transitive, behind: { cloud: 0, missing: 0, elsewhere: 0 } }), sorunsuz, yok);
    expect(gecisli.text).toBe('Gidecek değişiklik yok · 2 dk önce');
    expect(gecisli.icon).toBe('saat');
    expect(gecisli.color).toBe(colors.muted);
    // Hiçbir bilgi yoksa
    expect(peerStatus(samsung({ lastSyncAt: undefined }), sorunsuz, yok).text).toBe('Henüz eşitlenmedi');
  });

  it('aracı listeden çıktıysa da eşitlendi (adı zaten yazılmaz)', () => {
    const transitive = { seq: 3, device: 'fedora', at: Date.now() - 2 * 60_000 };
    const status = peerStatus(samsung({ lastSyncAt: undefined, transitive, behind: { cloud: 0, missing: 0, elsewhere: 0 } }), sorunsuz, yok);
    expect(status).toMatchObject({ icon: 'saat', text: 'Gidecek değişiklik yok · 2 dk önce' });
    expect(status.hint).toBeUndefined();
  });

  it('bu cihazın değişikliği başka bir cihazda, ona henüz ulaşmadı: "Değişiklikler yolda", taşıyanın adı yazılmaz', () => {
    const status = peerStatus(samsung({ behind: { cloud: 0, missing: 2, elsewhere: 0, carried: 2 }, carrier: { deviceId: 'fedora', name: 'Fedora' } }), sorunsuz, yok);
    expect(status.text).toBe('Değişiklikler yolda');
    expect(status.label).toBe('Değişiklikler yolda');
    expect(status.hint).toBeUndefined();
    expect(status.color).not.toBe(colors.warningText);
    // Biri bile hiçbir cihazda değilse bu cihazda bekler
    expect(peerStatus(samsung({ behind: { cloud: 0, missing: 2, elsewhere: 0, carried: 1 }, carrier: { deviceId: 'fedora', name: 'Fedora' } }), sorunsuz, yok).label).toBe(
      'Gönderilmeyi bekliyor'
    );
  });

  it('eşitlenmiş uzak eş: yolu ne olursa olsun nötr "Gidecek değişiklik yok · an" (gri saat, onay ve "Eşitlendi" yok; kullanıcı, 26 Aralık 2026); eşitleme anı yoksa "Henüz eşitlenmedi" yok', () => {
    const dogrudan = peerStatus(samsung({ behind: { cloud: 0, missing: 0, elsewhere: 0 }, via: 'drive' }), sorunsuz, yok);
    expect(dogrudan).toMatchObject({ icon: 'saat', color: colors.muted, text: 'Gidecek değişiklik yok · 5 dk önce' });
    // Hem doğrudan hem geçişli: yenisi
    const ikisi = peerStatus(
      samsung({ behind: { cloud: 0, missing: 0, elsewhere: 0 }, transitive: { seq: 9, device: 'fedora', deviceName: 'Fedora', at: Date.now() - 60_000 } }),
      sorunsuz,
      yok
    );
    expect(ikisi.text).toBe('Gidecek değişiklik yok · 1 dk önce');
    // Sınırı var ama hiç eşitleme anı yok
    const sinirli = peerStatus(samsung({ lastSyncAt: undefined, through: 'x', behind: { cloud: 0, missing: 0, elsewhere: 0 } }), sorunsuz, yok);
    expect(sinirli).toMatchObject({ icon: 'saat', color: colors.muted, text: 'Gidecek değişiklik yok' });
  });

  describe('bağlı eş (kullanıcı, 26 Aralık 2026: "bağlıysa sync olduğu garanti mi saat yerine tick ikonu olabilir")', () => {
    const sessiz = { behind: { cloud: 0, missing: 0, elsewhere: 0 } };

    it('bağlı ve bu cihazdan gidecek bir şey yoksa yeşil onay ve "Eşitlendi" (an yazılmaz: şu an konuşuyorlar, iki yönlü karşılaştırıyorlar)', () => {
      expect(peerStatus(samsung({ ...sessiz, nearby: true, connected: true }), sorunsuz, yok)).toMatchObject({
        icon: 'onay',
        color: colors.successText,
        label: 'Eşitlendi',
        text: 'Eşitlendi',
      });
      // Hiç eşitleme anı yoksa da
      expect(peerStatus(samsung({ ...sessiz, lastSyncAt: undefined, nearby: true, connected: true }), sorunsuz, yok)).toMatchObject({ icon: 'onay', text: 'Eşitlendi' });
    });

    it('aynı ağda ama bağlı değil (arka plandaki telefon): uzaktaki gibi gri saat ve an', () => {
      expect(peerStatus(samsung({ ...sessiz, nearby: true, connected: false }), sorunsuz, yok)).toMatchObject({
        icon: 'saat',
        color: colors.muted,
        text: 'Gidecek değişiklik yok · 5 dk önce',
      });
      // An yoksa an yazılmaz; "Henüz eşitlenmedi" de demez (aynı ağda)
      expect(peerStatus(samsung({ ...sessiz, lastSyncAt: undefined, nearby: true, connected: false }), sorunsuz, yok)).toMatchObject({
        icon: 'saat',
        color: colors.muted,
        text: 'Gidecek değişiklik yok',
      });
    });

    it('uzaktaki eş: gri saat ve an', () => {
      expect(peerStatus(samsung({ ...sessiz, nearby: false, connected: false }), sorunsuz, yok)).toMatchObject({ icon: 'saat', color: colors.muted, text: 'Gidecek değişiklik yok · 5 dk önce' });
    });

    it('bağlıyken de gidecek bir şey varsa onay yok: diğer durumlar önce gelir, metinleri aynı', () => {
      const bagli = { nearby: true, connected: true };
      expect(peerStatus(samsung({ ...bagli, syncing: true }), sorunsuz, yok).label).toBe('Eşitleniyor');
      expect(peerStatus(samsung({ ...bagli, behind: { cloud: 0, missing: 1, elsewhere: 0 } }), sorunsuz, yok).label).toBe('Gönderilmeyi bekliyor');
      expect(peerStatus(samsung({ ...bagli, behind: { cloud: 1, missing: 0, elsewhere: 0 }, cloudRoute: 'drive' }), sorunsuz, yok).label).toBe("Google Drive'da bekliyor");
      expect(
        peerStatus(samsung({ ...bagli, behind: { cloud: 0, missing: 1, elsewhere: 0, carried: 1 }, carrier: { deviceId: 'fedora', name: 'Fedora' } }), sorunsuz, yok).text
      ).toBe('Değişiklikler yolda');
      expect(peerStatus(samsung({ ...bagli, ...sessiz, waiting: { inbox: { k: 'h' }, cloud: {}, outbox: {} } }), sorunsuz, yok).text).toBe('Ulaştı · kasası açılınca güncellenecek');
      expect(peerStatus(samsung({ ...bagli, behind: { cloud: 0, missing: 0, elsewhere: 1 } }), sorunsuz, yok)).toMatchObject({ icon: 'saat', text: 'Gidecek değişiklik yok · 5 dk önce' });
    });

    it('İngilizce', () => {
      setLocale('en');
      try {
        expect(peerStatus(samsung({ ...sessiz, nearby: true, connected: true }), sorunsuz, yok)).toMatchObject({ icon: 'onay', text: 'Synced' });
      } finally {
        setLocale('tr');
      }
    });
  });

  it('kilitli eşin gelen kutusuna bırakıldı, eş henüz açmadı: "Ulaştı · kasası açılınca güncellenecek" (gri), aynı ağda da', () => {
    const bekleyen = { inbox: { kayit1: '000001700000000000:000000:samsung' }, cloud: {}, outbox: {} };
    for (const nearby of [false, true]) {
      const status = peerStatus(samsung({ nearby, behind: { cloud: 0, missing: 0, elsewhere: 0 }, waiting: bekleyen }), sorunsuz, yok);
      expect(status).toMatchObject({ icon: 'saat', color: colors.muted, text: 'Ulaştı · kasası açılınca güncellenecek' });
    }
    // Bu cihazda gidecek ya da bulutta bekleyen varsa o önce gelir
    expect(
      peerStatus(samsung({ behind: { cloud: 0, missing: 1, elsewhere: 0 }, waiting: { ...bekleyen, letters: 1, lettersHere: 1 } }), sorunsuz, yok).label
    ).toBe('Gönderilmeyi bekliyor');
  });

  it('başka bir cihaz eşin gelen kutusuna bıraktığını bildirdi (behind.inbox): kapsanan "Son eşitleme" yerine "Ulaştı · kasası açılınca güncellenecek"; kapsanmayan varsa bugünkü gibi', () => {
    const bos = { inbox: {}, cloud: {}, outbox: {} };
    const ulasti = peerStatus(samsung({ lastSyncAt: Date.now() - 60_000, behind: { cloud: 0, missing: 0, elsewhere: 0, inbox: 2 }, waiting: bos }), sorunsuz, yok);
    expect(ulasti).toMatchObject({ icon: 'saat', color: colors.muted, text: 'Ulaştı · kasası açılınca güncellenecek' });
    // Ulaştığı bilinmeyen başka bir değişiklik de var: "Gidecek değişiklik yok · an"
    const karisik = peerStatus(samsung({ lastSyncAt: Date.now() - 60_000, behind: { cloud: 0, missing: 0, elsewhere: 1, inbox: 2 }, waiting: bos }), sorunsuz, yok);
    expect(karisik.text).toMatch(/^Gidecek değişiklik yok · /);
    // Bu cihazdan gidecek bir şey varsa o önce gelir
    expect(peerStatus(samsung({ behind: { cloud: 0, missing: 1, elsewhere: 0, inbox: 1 }, waiting: { ...bos, letters: 1, lettersHere: 1 } }), sorunsuz, yok).label).toBe('Gönderilmeyi bekliyor');
  });

  it('İngilizce', () => {
    setLocale('en');
    try {
      expect(peerStatus(samsung(), sorunsuz, yok).text).toBe('Nothing to send · 5 min ago');
      expect(peerStatus(samsung(), sorunsuz, yok).hint).toBeUndefined();
      const yolda = peerStatus(samsung({ behind: { cloud: 0, missing: 1, elsewhere: 0, carried: 1 }, carrier: { deviceId: 'fedora', name: 'Fedora' } }), sorunsuz, yok);
      expect(yolda.text).toBe('Changes on the way');
      expect(yolda.hint).toBeUndefined();
      expect(peerStatus(samsung({ behind: { cloud: 0, missing: 0, elsewhere: 0 } }), sorunsuz, yok).text).toBe('Nothing to send · 5 min ago');
    } finally {
      setLocale('tr');
    }
  });

  it('bu cihazdan bekleyen, bulutta bekleyen, eşitleme ve hiç eşitlenmemiş önce gelir; ulaştığı bilinmeyen yoksa önceki gibi', () => {
    expect(peerStatus(samsung({ behind: { cloud: 0, missing: 1, elsewhere: 1 } }), sorunsuz, yok).label).toBe('Gönderilmeyi bekliyor');
    expect(peerStatus(samsung({ behind: { cloud: 1, missing: 0, elsewhere: 1 }, cloudRoute: 'drive' }), sorunsuz, yok).label).toBe("Google Drive'da bekliyor");
    expect(peerStatus(samsung({ syncing: true }), sorunsuz, yok).label).toBe('Eşitleniyor');
    expect(peerStatus(samsung({ lastSyncAt: undefined }), sorunsuz, yok).label).toBe('Henüz eşitlenmedi');
    expect(peerStatus(samsung({ waiting: { inbox: {}, cloud: {}, outbox: {}, removals: 1 } }), sorunsuz, yok).label).toBe('Cihaz çıkarma bekliyor');
    expect(peerStatus(samsung({ behind: { cloud: 0, missing: 0, elsewhere: 0 } }), sorunsuz, yok).text).toBe('Gidecek değişiklik yok · 5 dk önce');
  });
});
