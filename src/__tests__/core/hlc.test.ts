// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { HybridLogicalClock } from '@/core/hlc';
import { ClockDriftError } from '@/core/errors';

const damga = (wallMs: number, counter: number, nodeId: string) =>
  HybridLogicalClock.format({ wallMs, counter, nodeId });

describe('HybridLogicalClock - Hibrit mantıksal saat', () => {
  it('saat ilerlemese bile her damga bir öncekinden büyük olmalı', () => {
    // Arrange
    const hlc = new HybridLogicalClock('cihazA', { now: () => 1_000 });

    // Act
    const a = hlc.now();
    const b = hlc.now();
    const c = hlc.now();

    // Assert
    expect(HybridLogicalClock.compare(a, b)).toBeLessThan(0);
    expect(HybridLogicalClock.compare(b, c)).toBeLessThan(0);
  });

  it('duvar saati ilerleyince sayaç sıfırlanmalı', () => {
    let simdi = 1_000;
    const hlc = new HybridLogicalClock('cihazA', { now: () => simdi });
    hlc.now();
    hlc.now();

    simdi = 2_000;
    const sonraki = HybridLogicalClock.parse(hlc.now());

    expect(sonraki.wallMs).toBe(2_000);
    expect(sonraki.counter).toBe(0);
  });

  it('cihaz saati geri gitse bile damgalar artmaya devam etmeli', () => {
    let simdi = 5_000;
    const hlc = new HybridLogicalClock('cihazA', { now: () => simdi });
    const once = hlc.now();

    simdi = 1_000;
    const sonra = hlc.now();

    expect(HybridLogicalClock.compare(sonra, once)).toBeGreaterThan(0);
  });

  it('uzak damgayı gördükten sonra üretilen damga ondan büyük olmalı', () => {
    const yerel = new HybridLogicalClock('cihazA', { now: () => 1_000 });
    const uzak = damga(5_000, 7, 'cihazB');

    yerel.receive(uzak);

    expect(HybridLogicalClock.compare(yerel.now(), uzak)).toBeGreaterThan(0);
  });

  it('izin verilen kaymadan ileri tarihli damgayı reddetmeli ve durumu değiştirmemeli', () => {
    const yerel = new HybridLogicalClock('cihazA', { now: () => 1_000, maxDriftMs: 60_000 });
    const once = yerel.now();

    expect(() => yerel.receive(damga(1_000 + 120_000, 0, 'cihazB'))).toThrow(ClockDriftError);

    const sonra = HybridLogicalClock.parse(yerel.now());
    expect(sonra.wallMs).toBe(HybridLogicalClock.parse(once).wallMs);
  });

  it('uzaktan gelen sayaç üst sınırdaysa hata vermeden bir sonraki milisaniyeye geçmeli', () => {
    // Arrange: güvenilir ama hatalı bir eş, sayacı tavanda bir damga gönderiyor
    const yerel = new HybridLogicalClock('cihazA', { now: () => 1_000 });
    const uzak = damga(5_000, 999_999, 'cihazB');

    // Act
    yerel.receive(uzak);
    const sonraki = yerel.now();

    // Assert
    expect(HybridLogicalClock.compare(sonraki, uzak)).toBeGreaterThan(0);
    expect(HybridLogicalClock.parse(sonraki)).toMatchObject({ wallMs: 5_001, counter: 0 });
  });

  it('tryReceive kaymayı aşan damgada false dönmeli ve durumu değiştirmemeli', () => {
    const yerel = new HybridLogicalClock('cihazA', { now: () => 1_000, maxDriftMs: 60_000 });

    expect(yerel.tryReceive(damga(1_000 + 120_000, 0, 'cihazB'))).toBe(false);
    expect(yerel.tryReceive('bozuk')).toBe(false);
    expect(yerel.tryReceive(damga(2_000, 0, 'cihazB'))).toBe(true);
    expect(HybridLogicalClock.parse(yerel.now()).wallMs).toBe(2_000);
  });

  it('karşılaştırma önce duvar saatine, sonra sayaca, sonra cihaz kimliğine bakmalı', () => {
    const sirali = [damga(2, 0, 'a'), damga(1, 5, 'z'), damga(1, 5, 'b'), damga(1, 0, 'z')].sort(
      HybridLogicalClock.compare
    );

    expect(sirali).toEqual([damga(1, 0, 'z'), damga(1, 5, 'b'), damga(1, 5, 'z'), damga(2, 0, 'a')]);
  });

  it('format ve parse birbirinin tersi olmalı', () => {
    const parcalar = { wallMs: 1_700_000_000_123, counter: 42, nodeId: 'Ab-_9' };

    expect(HybridLogicalClock.parse(HybridLogicalClock.format(parcalar))).toEqual(parcalar);
  });

  it('geçersiz damgayı reddetmeli', () => {
    expect(() => HybridLogicalClock.parse('abc')).toThrow();
    expect(() => HybridLogicalClock.parse('000000000001000:000000:')).toThrow();
  });

  it('son damgadan başlatılınca yeniden başlatma sonrası da artmaya devam etmeli', () => {
    const ilk = new HybridLogicalClock('cihazA', { now: () => 5_000 });
    const sonDamga = ilk.now();

    const yeniden = new HybridLogicalClock('cihazA', { now: () => 4_000, last: sonDamga });

    expect(HybridLogicalClock.compare(yeniden.now(), sonDamga)).toBeGreaterThan(0);
  });

  it('saat kayma sınırından ileride kaldıysa fiziksel saatten yeniden başlamalı: ileriyken yazılan damgadan devam etmemeli (inceleme bulgusu S4)', () => {
    const GUN = 24 * 60 * 60 * 1000;
    let simdi = 10 * GUN;
    const hlc = new HybridLogicalClock('cihazA', { now: () => simdi });
    const ileri = hlc.now();
    hlc.now();

    // Saat iki gün ileriydi, düzeltildi
    simdi = 8 * GUN;
    const sonra = HybridLogicalClock.parse(hlc.now());

    expect(sonra.wallMs).toBe(8 * GUN);
    expect(sonra.counter).toBe(0);
    expect(HybridLogicalClock.compare(hlc.now(), ileri)).toBeLessThan(0);
    // Bir günden az geri gitse saat damgalardan devam eder (olağan HLC)
    simdi = 8 * GUN - 60_000;
    expect(HybridLogicalClock.parse(hlc.now()).wallMs).toBe(8 * GUN);
  });

  it('nowAfter önceki damgayı geçmeli ama saati ona çekmemeli; önceki küçükse olağan damga dönmeli', () => {
    const hlc = new HybridLogicalClock('cihazA', { now: () => 1_000, maxDriftMs: 60_000 });
    const ileri = damga(500_000, 7, 'cihazB');

    const sonraki = hlc.nowAfter(ileri);

    expect(HybridLogicalClock.parse(sonraki)).toEqual({ wallMs: 500_000, counter: 8, nodeId: 'cihazA' });
    expect(HybridLogicalClock.parse(hlc.now()).wallMs).toBe(1_000);
    expect(HybridLogicalClock.parse(hlc.nowAfter(damga(500_000, 999_999, 'cihazB')))).toEqual({ wallMs: 500_001, counter: 0, nodeId: 'cihazA' });
    expect(HybridLogicalClock.parse(hlc.nowAfter(damga(10, 0, 'cihazB'))).wallMs).toBe(1_000);
    expect(HybridLogicalClock.parse(hlc.nowAfter()).wallMs).toBe(1_000);
  });

  it('on beş haneyi aşan duvar saati biçimlenmemeli: metin sıralaması bozulurdu', () => {
    expect(() => damga(10 ** 15, 0, 'cihazA')).toThrow();
    expect(() => damga(10 ** 15 - 1, 0, 'cihazA')).not.toThrow();
  });

  it('geçersiz cihaz kimliğini reddetmeli', () => {
    expect(() => new HybridLogicalClock('a:b')).toThrow();
    expect(() => new HybridLogicalClock('')).toThrow();
  });
});
