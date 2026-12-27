// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import type { QuantumStatus } from '../../app/quantum';
import type { DeviceView } from '../../app/VaultApp';
import type { DevicePlatform } from '../../core/types';
import { setLanguage } from '../../i18n/locale';
import { peerProtected, quantumNotice, quantumOverview, quantumRowNotice } from '../../ui/quantumNotice';

// Ayarlar › Eşitleme'nin kuantum satırı bütün kasaya göre (KARMA_MUHUR.md 3.14 › gösterge; kullanıcının kararı, 26 Aralık
// 2026: kasa en zayıf cihazı kadar korunur): bu cihaz desteklemiyorsa bugünkü not; hepsi hazırsa sakin "açık"; bir ya da
// birkaç eş desteklemiyorsa "eksik" ve adları. Anahtar çelişkisi olan eş, durumu hazırsa eksik sayılmaz: eşitleme ilk
// doğrulanan anahtarla kuantuma karşı korunmaya devam eder, çelişkinin notu Cihazlar'dadır.

interface Cihaz {
  name: string;
  quantum: QuantumStatus;
  isSelf?: boolean;
  platform?: DevicePlatform;
  keyConflict?: { reportedBy: string[] };
}

const cihaz = ({ name, quantum, isSelf = false, platform = 'macos', keyConflict }: Cihaz) =>
  ({ info: { deviceId: name, name, platform }, isSelf, quantum, ...(keyConflict && { keyConflict }) }) as unknown as DeviceView;

const bu = (quantum: QuantumStatus = 'ready', platform: DevicePlatform = 'macos') => cihaz({ name: 'Mac', quantum, isSelf: true, platform });

describe('kuantum satırı: bütün kasaya göre', () => {
  afterEach(() => setLanguage('tr'));

  it('liste henüz yoksa (bu cihaz bilinmiyor) satır yok', () => {
    expect(quantumOverview([])).toBeUndefined();
  });

  it('bu cihaz ve bütün eşler hazır: açık', () => {
    const overview = quantumOverview([bu(), cihaz({ name: 'iPhone', quantum: 'ready', platform: 'ios' }), cihaz({ name: 'Pixel', quantum: 'ready', platform: 'android' })]);
    expect(overview).toEqual({ kind: 'on' });
    expect(quantumRowNotice(overview!, 'macos')).toEqual({
      tone: 'on',
      title: 'Kuantuma karşı ek koruma açık',
      detail: 'Bütün cihazlarının arasındaki eşitleme, ileride çıkabilecek kuantum bilgisayarlara karşı da şifreli.',
    });
  });

  it('tek cihazlı kasada satır yok: eşitleme yok, "bütün cihazlarının arasında" demek yersiz', () => {
    expect(quantumOverview([bu()])).toBeUndefined();
  });

  it('tek cihazlı kasada bu cihaz desteklemiyorsa bugünkü not yine çıkar', () => {
    expect(quantumOverview([bu('update-system')])).toEqual({ kind: 'self', status: 'update-system' });
  });

  it('sistemi desteklemeyen eş (sürümünü duyurmuş; 27 Aralık 2026) de eksiktir', () => {
    expect(quantumOverview([bu(), cihaz({ name: 'Eski iPad', quantum: 'update-system', platform: 'ios' })])).toEqual({ kind: 'missing', names: ['Eski iPad'] });
  });

  it('bir eş desteklemiyor: eksik, adıyla', () => {
    const overview = quantumOverview([bu(), cihaz({ name: 'iPhone', quantum: 'ready', platform: 'ios' }), cihaz({ name: 'Eski iPad', quantum: 'update-device', platform: 'ios' })]);
    expect(overview).toEqual({ kind: 'missing', names: ['Eski iPad'] });
    expect(quantumRowNotice(overview!, 'macos')).toEqual({
      tone: 'missing',
      title: 'Kuantuma karşı ek koruma eksik',
      detail: 'Eski iPad bunu desteklemiyor; onunla eşitleme bugünkü şifrelemeyle korunuyor. Ne yapacağın Cihazlar ekranında yazıyor.',
    });
  });

  it('birden çok eş desteklemiyor: sayısı ve dilin bağlacıyla adları', () => {
    const devices = [
      bu(),
      cihaz({ name: 'Casper', quantum: 'update-device', platform: 'android' }),
      cihaz({ name: 'Honor', quantum: 'update-app', platform: 'windows' }),
      cihaz({ name: 'iPhone', quantum: 'ready', platform: 'ios' }),
      cihaz({ name: 'Pixel', quantum: 'update-device', platform: 'android' }),
    ];
    const overview = quantumOverview(devices);
    expect(overview).toEqual({ kind: 'missing', names: ['Casper', 'Honor', 'Pixel'] });
    expect(quantumRowNotice(overview!, 'macos')).toEqual({
      tone: 'missing',
      title: 'Kuantuma karşı ek koruma eksik',
      detail: '3 cihazın bunu desteklemiyor: Casper, Honor ve Pixel. Onlarla eşitleme bugünkü şifrelemeyle korunuyor. Ne yapacağın Cihazlar ekranında yazıyor.',
    });
    setLanguage('en');
    expect(quantumRowNotice(overview!, 'macos')).toEqual({
      tone: 'missing',
      title: 'Extra protection against quantum computers is incomplete',
      detail: "3 of your devices don't support it: Casper, Honor and Pixel. Syncing with them is protected by today's encryption. The Devices screen says what to do.",
    });
    expect(quantumRowNotice(quantumOverview([bu(), devices[1]])!, 'macos').detail).toBe(
      "Casper doesn't support it; syncing with it is protected by today's encryption. The Devices screen says what to do."
    );
    expect(quantumRowNotice({ kind: 'on' }, 'macos')).toEqual({
      tone: 'on',
      title: 'Extra protection against quantum computers is on',
      detail: 'Syncing between all your devices is also encrypted against future quantum computers.',
    });
  });

  it('bu cihaz desteklemiyor: eşlerden bağımsız bugünkü not', () => {
    for (const status of ['update-system', 'outdated', 'lost'] as const) {
      const overview = quantumOverview([bu(status, 'android'), cihaz({ name: 'Casper', quantum: 'update-device', platform: 'android' })]);
      expect(overview).toEqual({ kind: 'self', status });
      const notice = quantumNotice(status, 'android')!;
      expect(quantumRowNotice(overview!, 'android')).toEqual({ tone: 'self', title: notice.title, detail: `${notice.detail} ${notice.fix}` });
    }
  });

  it('anahtar çelişkisi olan eş hazırsa eksik sayılmaz; durumu hazır değilse sayılır', () => {
    const cakisan = cihaz({ name: 'Honor', quantum: 'ready', platform: 'windows', keyConflict: { reportedBy: ['iPhone'] } });
    expect(quantumOverview([bu(), cakisan])).toEqual({ kind: 'on' });
    const duyurmamis = cihaz({ name: 'Honor', quantum: 'update-device', platform: 'windows', keyConflict: { reportedBy: ['iPhone'] } });
    expect(quantumOverview([bu(), duyurmamis])).toEqual({ kind: 'missing', names: ['Honor'] });
  });
});

describe('cihaz ayrıntısında "Kuantuma karşı korunuyor"', () => {
  it('yalnız hazır ve çelişkisiz eşte', () => {
    expect(peerProtected(cihaz({ name: 'iPhone', quantum: 'ready', platform: 'ios' }))).toBe(true);
    expect(peerProtected(cihaz({ name: 'iPhone', quantum: 'update-app', platform: 'ios' }))).toBe(false);
    expect(peerProtected(cihaz({ name: 'iPhone', quantum: 'ready', platform: 'ios', keyConflict: { reportedBy: [] } }))).toBe(false);
  });
});
