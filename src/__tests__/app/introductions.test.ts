// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { DeviceView } from '../../app/VaultApp';
import { awaitingIntroduction, JOINED_HINT_DAYS, knowsMe, peerIntroduction, strandedStatus, unannouncedDevices } from '../../app/introductions';

/**
 * Yeni cihazın duyurulması (POSTA_VE_BULUT.md 3.8 › Yeni cihazın duyurusu; 25 Aralık 2026 olayı: Samsung'un eşleştirdiği
 * Fedora'yı Casper ve Honor hiç öğrenmedi, Samsung'un kasası silindi, hiçbir ekran nedenini söylemedi).
 */
const DAY = 24 * 60 * 60 * 1000;
const now = Date.UTC(2026, 11, 25, 12);

const cihaz = (deviceId: string, name: string, extra: Partial<DeviceView> = {}) =>
  ({ info: { deviceId, name, platform: 'android' }, isSelf: false, nearby: false, ...extra }) as unknown as DeviceView;

describe('ekleyende: yeni cihaz henüz diğer cihazlara duyurulmadı', () => {
  const samsung = cihaz('samsung', 'Samsung', { isSelf: true });

  it('eklemesi diğer cihazların hiçbirine ulaşmadıysa yeni cihaz duyurulmamış sayılır', () => {
    const devices = [samsung, cihaz('casper', 'Casper', { pendingAdds: ['fedora'] }), cihaz('honor', 'Honor', { pendingAdds: ['fedora'] }), cihaz('fedora', 'Fedora')];
    expect(unannouncedDevices(devices)).toEqual([{ deviceId: 'fedora', name: 'Fedora' }]);
    expect(awaitingIntroduction(devices[1]!, devices)).toEqual(['Fedora']);
    expect(awaitingIntroduction(devices[3]!, devices)).toEqual([]);
  });

  it('bir cihaza ulaştıysa o diğerlerine aktarır: uyarı yok, bekleyen cihazın kartı da sessiz kalır', () => {
    const devices = [samsung, cihaz('casper', 'Casper'), cihaz('honor', 'Honor', { pendingAdds: ['fedora'] }), cihaz('fedora', 'Fedora')];
    expect(unannouncedDevices(devices)).toEqual([]);
    expect(awaitingIntroduction(devices[2]!, devices)).toEqual([]);
  });

  it('kasada ekleyenle yeni cihazdan başka cihaz yoksa duyurulacak kimse yok', () => {
    expect(unannouncedDevices([samsung, cihaz('fedora', 'Fedora')])).toEqual([]);
  });

  it('birden çok yeni cihaz bekleyebilir; adlar yalnız gösterilir, eşleşme kimlikle', () => {
    const devices = [
      samsung,
      cihaz('casper', 'Casper', { pendingAdds: ['fedora', 'ikiz'] }),
      cihaz('fedora', 'Fedora', { pendingAdds: ['ikiz'] }),
      // Adı aynı, kimliği farklı iki cihaz
      cihaz('ikiz', 'Fedora', { pendingAdds: ['fedora'] }),
    ];
    expect(unannouncedDevices(devices).map((device) => device.deviceId).sort()).toEqual(['fedora', 'ikiz']);
    expect(awaitingIntroduction(devices[1]!, devices)).toEqual(['Fedora', 'Fedora']);
  });
});

describe('yeni cihazda: bir eş bu cihazı tanıyor mu (knowsMe; 2. aşama, 25 Aralık 2026)', () => {
  const fedora = cihaz('fedora', 'Fedora', { isSelf: true, addedBy: { deviceId: 'samsung', name: 'Samsung' }, addedAt: now - 60_000 });

  it('aynı ağda görüldüyse, doğrudan haber varsa ya da bu cihazın bir halini taşıdığı biliniyorsa (doğrudan ya da geçişli) tanır', () => {
    expect(knowsMe(cihaz('casper', 'Casper'), fedora)).toBe(false);
    expect(knowsMe(cihaz('casper', 'Casper', { nearby: true }), fedora)).toBe(true);
    expect(knowsMe(cihaz('casper', 'Casper', { lastSyncAt: now }), fedora)).toBe(true);
    expect(knowsMe(cihaz('casper', 'Casper', { through: '000001766664000000:000000:casper' }), fedora)).toBe(true);
    expect(knowsMe(cihaz('casper', 'Casper', { seq: 3 }), fedora)).toBe(true);
    // Hiç konuşulmadı ama başka bir cihaz söyledi: bu cihazın katıldıktan sonraki bir halini taşıyor
    expect(knowsMe(cihaz('casper', 'Casper', { transitive: { seq: 3, device: 'samsung', at: now } }), fedora)).toBe(true);
  });

  it('bu cihazdan sonra bu cihazın ya da onu ekleyenin eklediği eş tanır (geçişli bilgi yazmayan önceki sürümlü kasa için)', () => {
    const pixel = cihaz('pixel', 'Pixel', { addedBy: { deviceId: 'samsung', name: 'Samsung' }, addedAt: now - 30_000 });
    expect(knowsMe(pixel, fedora)).toBe(true);
    const onceki = cihaz('casper', 'Casper', { addedBy: { deviceId: 'samsung', name: 'Samsung' }, addedAt: now - 120_000 });
    expect(knowsMe(onceki, fedora)).toBe(false);
  });
});

describe('yeni cihazda: ekleyen onu tanıtamadan ayrıldı (strandedStatus)', () => {
  const fedora = cihaz('fedora', 'Fedora', { isSelf: true, addedBy: { deviceId: 'samsung', name: 'Samsung' }, addedAt: now - 60_000 });
  const samsung = cihaz('samsung', 'Samsung', { lastSyncAt: now - 30_000 });

  it('ekleyen hâlâ listedeyse takılma yok ("Kasaya katıldın" şeridi kaldırıldı: bunu eşin kartı söyler)', () => {
    expect(strandedStatus([fedora, samsung, cihaz('casper', 'Casper'), cihaz('honor', 'Honor')], now)).toBeUndefined();
  });

  it('ekleyen listeden çıktıysa ve kalanların hiçbiri bu cihazı tanımıyorsa yeniden bağlanmak gerekir (adlar sıralı)', () => {
    expect(strandedStatus([fedora, cihaz('honor', 'Honor'), cihaz('casper', 'Casper')], now)).toEqual({ adder: 'Samsung', devices: ['Casper', 'Honor'] });
  });

  it('ekleyen ayrılırken kalan bir eşin bu cihazı taşıdığını söylediyse takılma yok (Redmi, Fedora, Samsung)', () => {
    // Samsung'un eklediği Fedora; Samsung kasasını silerken ayrılış mektubunda "Casper seni taşıyor" dedi
    const casper = cihaz('casper', 'Casper', { transitive: { seq: 4, device: 'samsung', at: now } });
    expect(strandedStatus([fedora, casper, cihaz('honor', 'Honor')], now)).toBeUndefined();
  });

  it('ekleyen ayrılırken eklemenin bir eşin kutusunda beklediğini söylediyse takılma yok (o eş uyanınca tanır)', () => {
    const casper = cihaz('casper', 'Casper', { introduced: true });
    expect(strandedStatus([fedora, casper, cihaz('honor', 'Honor')], now)).toBeUndefined();
    expect(knowsMe(casper, fedora)).toBe(false);
  });

  it('katılma eskiyse ya da zamanı bilinmiyorsa takıldı denmez (güvenlik ağı: eşitleme bilgisi silinmiş olabilir)', () => {
    const eski = cihaz('fedora', 'Fedora', { isSelf: true, addedBy: { deviceId: 'samsung', name: 'Samsung' }, addedAt: now - 90 * DAY });
    expect(strandedStatus([eski, cihaz('casper', 'Casper')], now)).toBeUndefined();
    const sinirda = cihaz('fedora', 'Fedora', { isSelf: true, addedBy: { deviceId: 'samsung', name: 'Samsung' }, addedAt: now - JOINED_HINT_DAYS * DAY });
    expect(strandedStatus([sinirda, cihaz('casper', 'Casper')], now)).toBeUndefined();
    const yeni = cihaz('fedora', 'Fedora', { isSelf: true, addedBy: { deviceId: 'samsung', name: 'Samsung' }, addedAt: now - (JOINED_HINT_DAYS - 1) * DAY });
    expect(strandedStatus([yeni, cihaz('casper', 'Casper')], now)).toEqual({ adder: 'Samsung', devices: ['Casper'] });
    const bilinmeyen = cihaz('fedora', 'Fedora', { isSelf: true, addedBy: { deviceId: 'samsung', name: 'Samsung' } });
    expect(strandedStatus([bilinmeyen, cihaz('casper', 'Casper')], now)).toBeUndefined();
  });

  it('kalanlardan biri bu cihazı tanıyorsa sorun yok; bu cihazdan sonra eklenen tanır, önce eklenen tanımaz', () => {
    expect(strandedStatus([fedora, cihaz('casper', 'Casper', { lastSyncAt: now - DAY }), cihaz('honor', 'Honor')], now)).toBeUndefined();
    expect(strandedStatus([fedora, cihaz('casper', 'Casper', { through: '000001766664000000:000000:casper' })], now)).toBeUndefined();
    const pixel = cihaz('pixel', 'Pixel', { addedBy: { deviceId: 'samsung', name: 'Samsung' }, addedAt: now - 30_000 });
    expect(strandedStatus([fedora, pixel], now)).toBeUndefined();
    const fedoranin = cihaz('tablet', 'Tablet', { addedBy: { deviceId: 'fedora', name: 'Fedora' }, addedAt: now - 30_000 });
    expect(strandedStatus([fedora, fedoranin], now)).toBeUndefined();
    const onceki = cihaz('casper', 'Casper', { addedBy: { deviceId: 'samsung', name: 'Samsung' }, addedAt: now - 120_000 });
    expect(strandedStatus([fedora, onceki], now)).toEqual({ adder: 'Samsung', devices: ['Casper'] });
  });

  it('kasayı kuran cihazda ve kasada başka cihaz kalmadıysa yok', () => {
    expect(strandedStatus([fedora], now)).toBeUndefined();
    const kurucu = cihaz('fedora', 'Fedora', { isSelf: true });
    expect(strandedStatus([kurucu, cihaz('casper', 'Casper')], now)).toBeUndefined();
  });
});

describe('bir eşin kartı ve kenar çubuğu için duyuru bilgisi (peerIntroduction; 25 Aralık 2026: kenar çubuğu bilgiyi almıyordu)', () => {
  const redmi = cihaz('redmi', 'Redmi', { isSelf: true, addedBy: { deviceId: 'casper', name: 'Casper' }, addedAt: now - 60_000 });
  const casper = cihaz('casper', 'Casper', { lastSyncAt: now - 30_000 });
  const samsung = cihaz('samsung', 'Samsung', { waiting: { inbox: {}, cloud: {}, outbox: {}, letters: 1, lettersHere: 1 } } as Partial<DeviceView>);

  it('yeni cihazda: hiç eşitlenmemiş eş onu ekleyenden öğrenecek; ekleyenin kendisi için yok', () => {
    const devices = [redmi, casper, samsung];
    expect(peerIntroduction(samsung, devices, now, false)).toEqual({ introducing: [], stranger: false, learnsFrom: 'Casper' });
    expect(peerIntroduction(casper, devices, now, false)).toEqual({ introducing: [], stranger: false });
  });

  it('eşin bu cihazı taşıdığını başka bir cihaz söylediyse (geçişli) "Seni henüz tanımıyor" yok', () => {
    const gecisli = cihaz('samsung', 'Samsung', { transitive: { seq: 2, device: 'casper', at: now } });
    expect(peerIntroduction(gecisli, [redmi, casper, gecisli], now, false).learnsFrom).toBeUndefined();
  });

  it('başka bir eş bu cihazla eşitlendiyse de hiç eşitlenmemiş eş için geçerli; eşitlenen ya da aynı ağdaki eş için yok', () => {
    const honor = cihaz('honor', 'Honor', { lastSyncAt: now });
    expect(peerIntroduction(samsung, [redmi, casper, samsung, honor], now, false).learnsFrom).toBe('Casper');
    expect(peerIntroduction(honor, [redmi, casper, samsung, honor], now, false).learnsFrom).toBeUndefined();
    const yakin = cihaz('samsung', 'Samsung', { nearby: true });
    expect(peerIntroduction(yakin, [redmi, casper, yakin], now, false).learnsFrom).toBeUndefined();
  });

  it('bu cihazdan sonra ekleyenin eklediği eş bu cihazı zaten tanır: "Seni henüz tanımıyor" yok; önce eklenen eş için var', () => {
    // Casper Redmi'yi, sonra Honor'u ekledi: Honor kasayı Casper'dan Redmi'yle birlikte aldı (eşitlenmemiş olsa da)
    const honor = cihaz('honor', 'Honor', { addedBy: { deviceId: 'casper', name: 'Casper' }, addedAt: now - 30_000 });
    expect(peerIntroduction(honor, [redmi, casper, samsung, honor], now, false).learnsFrom).toBeUndefined();
    const tablet = cihaz('tablet', 'Tablet', { addedBy: { deviceId: 'redmi', name: 'Redmi' }, addedAt: now - 30_000 });
    expect(peerIntroduction(tablet, [redmi, casper, tablet], now, false).learnsFrom).toBeUndefined();
    const onceki = cihaz('honor', 'Honor', { addedBy: { deviceId: 'casper', name: 'Casper' }, addedAt: now - 120_000 });
    expect(peerIntroduction(onceki, [redmi, casper, onceki], now, false).learnsFrom).toBe('Casper');
  });

  it('katılmadan JOINED_HINT_DAYS gün sonra yok; kasayı kuran cihazda yok', () => {
    const eski = cihaz('redmi', 'Redmi', { isSelf: true, addedBy: { deviceId: 'casper', name: 'Casper' }, addedAt: now - JOINED_HINT_DAYS * DAY });
    expect(peerIntroduction(samsung, [eski, casper, samsung], now, false).learnsFrom).toBeUndefined();
    const kurucu = cihaz('redmi', 'Redmi', { isSelf: true });
    expect(peerIntroduction(samsung, [kurucu, casper, samsung], now, false).learnsFrom).toBeUndefined();
  });

  it('ekleyen listeden çıktıysa (takılan cihaz) eş bu cihazı tanımıyor: stranger, öğreneceği cihaz yok; kasadan çıkarılmış cihazda yok', () => {
    expect(peerIntroduction(samsung, [redmi, samsung], now, false)).toEqual({ introducing: [], stranger: true });
    expect(peerIntroduction(samsung, [redmi, samsung], now, true)).toEqual({ introducing: [], stranger: false });
  });

  it('ekleyende: duyurulmamış yeni cihazın adı onu tanımayan eşin bilgisinde', () => {
    const self = cihaz('casper', 'Casper', { isSelf: true });
    const kilitli = cihaz('samsung', 'Samsung', { pendingAdds: ['redmi'], lastSyncAt: now - DAY });
    const yeni = cihaz('redmi', 'Redmi', { lastSyncAt: now });
    expect(peerIntroduction(kilitli, [self, kilitli, yeni], now, false)).toEqual({ introducing: ['Redmi'], stranger: false });
  });
});
