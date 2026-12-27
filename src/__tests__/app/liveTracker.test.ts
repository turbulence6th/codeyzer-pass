// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { announcesAway, LIVE_MS, LiveTracker, PROBE_MS } from '../../app/liveTracker';

/**
 * Kartın "Bağlı" etiketinin ölçüsü (POSTA_VE_BULUT.md 3.8 › Kart): son başarılı yerel ağ alışverişi LIVE_MS içinde mi, eş
 * "ayrılıyorum" dedi mi (27 Aralık 2026), kime yoklama gider. Yakınlık ve arayüze bildirim SyncCoordinator'da.
 */
function saat() {
  let now = Date.UTC(2026, 11, 27, 12);
  return { now: () => now, ilerle: (ms: number) => (now += ms) };
}

describe('LiveTracker: bağlı sayılan eşler', () => {
  it('alışverişten sonra LIVE_MS boyunca bağlı, sonra değil', () => {
    const { now, ilerle } = saat();
    const live = new LiveTracker(now);
    expect(live.isLive('tel')).toBe(false);
    live.live('tel');
    ilerle(LIVE_MS);
    expect(live.isLive('tel')).toBe(true);
    ilerle(1);
    expect(live.isLive('tel')).toBe(false);
  });

  it('ayrılıyorum diyen eş hemen düşer; kendisi yeniden ulaşana dek bu cihazın konuşması onu bağlı saymaz', () => {
    const { now } = saat();
    const live = new LiveTracker(now);
    live.live('tel');
    live.left('tel');
    expect(live.isLive('tel')).toBe(false);
    // Arka plandaki telefon (Android) bu cihazın isteğine bir süre daha cevap verebilir: yine de bağlı sayılmaz
    live.live('tel');
    expect(live.isLive('tel')).toBe(false);
    // Öne gelince kendisi yoklar (ya da arka plan işi ister): yine bağlı
    live.heard('tel');
    expect(live.isLive('tel')).toBe(true);
    live.live('tel');
    expect(live.isLive('tel')).toBe(true);
  });

  it('başka eşler ayrılan eşten etkilenmez', () => {
    const { now } = saat();
    const live = new LiveTracker(now);
    live.live('mac');
    live.live('tel');
    live.left('tel');
    expect(live.isLive('mac')).toBe(true);
  });
});

describe('LiveTracker: yoklama', () => {
  it('hiç konuşulmayan eş yoklanır; son alışverişten PROBE_MS/2 geçmeden yoklanmaz', () => {
    const { now, ilerle } = saat();
    const live = new LiveTracker(now);
    expect(live.probeDue('mac')).toBe(true);
    live.live('mac');
    ilerle(PROBE_MS / 2 - 1);
    expect(live.probeDue('mac')).toBe(false);
    ilerle(1);
    expect(live.probeDue('mac')).toBe(true);
  });

  it('ayrılan eş yoklanmaz (arka planda cevap verse bağlı görünürdü); kendisi ulaşınca yine yoklanır', () => {
    const { now, ilerle } = saat();
    const live = new LiveTracker(now);
    live.left('tel');
    ilerle(10 * PROBE_MS);
    expect(live.probeDue('tel')).toBe(false);
    live.heard('tel');
    ilerle(PROBE_MS / 2);
    expect(live.probeDue('tel')).toBe(true);
  });

  it('bu cihaz ayrılırken bildiği bağlantıları unutur: dönünce hepsini hemen yoklar, ayrılan eşleri yine yoklamaz', () => {
    const { now } = saat();
    const live = new LiveTracker(now);
    live.live('mac');
    live.live('pc');
    live.left('tel');
    live.forgetLive();
    expect(live.isLive('mac')).toBe(false);
    expect(live.probeDue('mac')).toBe(true);
    expect(live.probeDue('pc')).toBe(true);
    expect(live.probeDue('tel')).toBe(false);
  });

  it('unutulan eş (listeden çıktı, yakından düştü) ve temizlik her şeyi siler', () => {
    const { now } = saat();
    const live = new LiveTracker(now);
    live.left('tel');
    live.forget('tel');
    expect(live.probeDue('tel')).toBe(true);
    live.live('mac');
    live.left('pc');
    live.clear();
    expect(live.isLive('mac')).toBe(false);
    expect(live.probeDue('pc')).toBe(true);
  });

  it('listeden çıkan eşler unutulur, kalanlar durur', () => {
    const { now } = saat();
    const live = new LiveTracker(now);
    live.live('mac');
    live.live('eski');
    live.left('tel');
    live.left('cikan');
    live.keepOnly(new Set(['mac', 'tel']));
    expect(live.isLive('mac')).toBe(true);
    expect(live.isAway('tel')).toBe(true);
    expect(live.at.has('eski')).toBe(false);
    expect(live.isAway('cikan')).toBe(false);
  });
});

describe('announcesAway: uygulamadan çıkınca ayrılıyorum denir mi', () => {
  it('yalnız platform gizliyken ulaşılamaz oluyorsa (telefon); masaüstü bildirim alanından eşitlemeye devam eder', () => {
    expect(announcesAway({ reachableWhenHidden: () => false })).toBe(true);
    expect(announcesAway({ reachableWhenHidden: () => true })).toBe(false);
  });

  it('platform bildirmezse denmez (önceki davranış)', () => {
    expect(announcesAway(undefined)).toBe(false);
  });
});
