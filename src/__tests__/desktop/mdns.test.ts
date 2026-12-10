// @vitest-environment node
/// <reference path="../../../desktop/src/dns-packet.d.ts" />
import { createRequire } from 'node:module';
import os from 'node:os';
import type { RemoteInfo } from 'node:dgram';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Mdns, MdnsFound, MdnsLan, MdnsSocket } from '../../../desktop/src/mdns';

// dns-packet masaüstü paketinin bağımlılığıdır, kökte kurulu değil
const dns = createRequire(new URL('../../../desktop/package.json', import.meta.url))('dns-packet') as typeof import('dns-packet');

const GRUP = '224.0.0.251';
const TUR = '_codeyzer._tcp';

/**
 * Sahte yerel ağlar: her ağ bir alt ağdır, çok noktaya paket aynı ağdaki ve aynı porttaki bütün soketlere gider
 * (gönderen dahil, sistemlerdeki gibi). Paketin çıktığı ağı soketin çok noktaya arayüzü belirler.
 */
class SahteAg {
  readonly soketler = new Set<SahteSoket>();
  readonly agi = new Map<string, string>();

  tanit(adres: string, ag: string): void {
    this.agi.set(adres, ag);
  }

  ilet(kimden: SahteSoket, mesaj: Buffer, port: number, adres: string): void {
    const kaynak = kimden.cikis ?? kimden.adres;
    const ag = this.agi.get(kaynak);
    const gelen: RemoteInfo = { address: kaynak, port: kimden.port, family: 'IPv4', size: mesaj.length };
    for (const soket of [...this.soketler]) {
      const ulasir = adres === GRUP ? soket.uyelik !== undefined && this.agi.get(soket.uyelik) === ag : soket.makine.has(adres);
      if (ulasir && soket.port === port) queueMicrotask(() => soket.dinleyici?.(mesaj, gelen));
    }
  }
}

class SahteSoket implements MdnsSocket {
  port = 0;
  uyelik?: string;
  cikis?: string;
  dinleyici?: (message: Buffer, remote: RemoteInfo) => void;

  constructor(private readonly ag: SahteAg, readonly makine: Set<string>, readonly adres: string) {
    ag.soketler.add(this);
  }

  on(event: 'message' | 'error', listener: ((message: Buffer, remote: RemoteInfo) => void) | ((error: Error) => void)): this {
    if (event === 'message') this.dinleyici = listener as (message: Buffer, remote: RemoteInfo) => void;
    return this;
  }
  bind(options: { port: number }, callback: () => void): void {
    this.port = options.port;
    queueMicrotask(callback);
  }
  addMembership(_group: string, iface: string): void {
    this.uyelik = iface;
  }
  setMulticastInterface(iface: string): void {
    this.cikis = iface;
  }
  setMulticastTTL(): void {}
  setTTL(): void {}
  setMulticastLoopback(): void {}
  send(message: Buffer, port: number, address: string, callback: (error: Error | null) => void): void {
    this.ag.ilet(this, message, port, address);
    callback(null);
  }
  close(): void {
    this.ag.soketler.delete(this);
  }
}

const ag = new SahteAg();
ag.tanit('192.168.1.13', 'ev');
ag.tanit('192.168.1.17', 'ev');
ag.tanit('192.168.1.30', 'ev');
ag.tanit('172.19.48.1', 'sanal');
ag.tanit('172.19.48.5', 'sanal');

const ev = (address: string): MdnsLan => ({ name: 'Ethernet', address, netmask: '255.255.255.0' });
const sanal = (address: string): MdnsLan => ({ name: 'vEthernet (Default Switch)', address, netmask: '255.255.240.0' });

const acik: Mdns[] = [];

function cihaz(arayuzler: () => MdnsLan[]) {
  const bulunan: MdnsFound[] = [];
  const kaybolan: MdnsFound[] = [];
  const mdns = new Mdns({
    type: TUR,
    onUp: (found) => bulunan.push(found),
    onDown: (found) => kaybolan.push(found),
    lans: arayuzler,
    socket: () => {
      const lans = arayuzler();
      return new SahteSoket(ag, new Set(lans.map((lan) => lan.address)), lans[0]?.address ?? '');
    },
  });
  acik.push(mdns);
  return { mdns, bulunan, kaybolan };
}

/** Ham soket: Android'in arka plan sorgusu ya da başka bir yanıtlayıcı yerine. */
function hamSoket(adres: string, port: number) {
  const soket = new SahteSoket(ag, new Set([adres]), adres);
  soket.port = port;
  soket.cikis = adres;
  if (port === 5353) soket.uyelik = adres;
  const gelen: { paket: import('dns-packet').Packet; kimden: RemoteInfo; an: number }[] = [];
  soket.dinleyici = (mesaj, kimden) => gelen.push({ paket: dns.decode(mesaj), kimden, an: Date.now() });
  return { soket, gelen, gonder: (paket: import('dns-packet').Packet, hedef = GRUP, hedefPort = 5353) => soket.send(dns.encode(paket), hedefPort, hedef, () => {}) };
}

const ilan = { name: 'cFYzIgFCed3O', port: 54223, txt: { v: '1', t0: 'abcdefghijk' } };

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(async () => {
  const kapanis = acik.splice(0).map((mdns) => mdns.close());
  await vi.advanceTimersByTimeAsync(1_000);
  await Promise.all(kapanis);
  ag.soketler.clear();
  vi.useRealTimers();
});

describe('Masaüstü mDNS (Windows, Linux)', () => {
  it('her arayüzden kendi adresiyle ilan verir: ev ağındaki Mac sanal anahtarın adresini görmez', async () => {
    const windows = cihaz(() => [ev('192.168.1.13'), sanal('172.19.48.1')]);
    const mac = cihaz(() => [ev('192.168.1.17')]);
    const sanalMakine = cihaz(() => [sanal('172.19.48.5')]);
    windows.mdns.publish(ilan);
    mac.mdns.startBrowsing();
    sanalMakine.mdns.startBrowsing();
    await vi.advanceTimersByTimeAsync(2_000);

    expect(mac.bulunan).toEqual([{ ...ilan, host: '192.168.1.13' }]);
    expect(sanalMakine.bulunan).toEqual([{ ...ilan, host: '172.19.48.1' }]);
    expect(mac.mdns.found()).toEqual([{ ...ilan, host: '192.168.1.13' }]);
  });

  it('ilan cihazın adını taşımaz; kayıtlar Apple ve Android çözücülerinin beklediği biçimde', async () => {
    const dinleyici = hamSoket('192.168.1.30', 5353);
    const windows = cihaz(() => [ev('192.168.1.13')]);
    windows.mdns.publish(ilan);
    await vi.advanceTimersByTimeAsync(1_500);

    const duyurular = dinleyici.gelen.filter(({ paket }) => paket.type === 'response');
    // RFC 6762 8.3: en az iki duyuru, bir saniye arayla; kaynak port 5353
    expect(duyurular.length).toBe(2);
    // Wi-Fi'de kaybolan paketlere karşı aralık iki katına çıkarak tekrarlanır: 0, 1, 3, 7, 15. saniye
    await vi.advanceTimersByTimeAsync(14_000);
    expect(dinleyici.gelen.filter(({ paket }) => paket.type === 'response')).toHaveLength(5);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(dinleyici.gelen.filter(({ paket }) => paket.type === 'response')).toHaveLength(5);
    expect(duyurular.every(({ kimden }) => kimden.port === 5353 && kimden.address === '192.168.1.13')).toBe(true);
    const kayitlar = duyurular[0].paket.answers ?? [];
    const srv = kayitlar.find((kayit) => kayit.type === 'SRV');
    const hedef = (srv?.data as { target: string; port: number }).target;
    expect(hedef).toMatch(/^[0-9a-f]{16}\.local$/);
    expect(hedef).not.toContain(os.hostname());
    expect(kayitlar.map((kayit) => [kayit.type, kayit.name, kayit.flush])).toEqual([
      ['PTR', `${TUR}.local`, false],
      ['SRV', `${ilan.name}.${TUR}.local`, true],
      ['TXT', `${ilan.name}.${TUR}.local`, true],
      ['A', hedef, true],
    ]);
    expect(kayitlar.find((kayit) => kayit.type === 'A')?.data).toBe('192.168.1.13');
  });

  it("Android'in 5353 dışındaki porttan sorusuna doğrudan, kimliğiyle ve kısa ömürle cevap verir (RFC 6762 6.7)", async () => {
    const windows = cihaz(() => [ev('192.168.1.13'), sanal('172.19.48.1')]);
    windows.mdns.publish(ilan);
    await vi.advanceTimersByTimeAsync(10);
    const android = hamSoket('192.168.1.30', 40_000);
    android.gonder({ type: 'query', id: 0x1234, questions: [{ name: `${TUR}.local`, type: 'PTR' }] });
    await vi.advanceTimersByTimeAsync(10);

    expect(android.gelen).toHaveLength(1);
    const { paket, kimden } = android.gelen[0];
    expect(kimden).toMatchObject({ address: '192.168.1.13', port: 5353 });
    expect(paket.id).toBe(0x1234);
    expect(paket.questions).toEqual([{ name: `${TUR}.local`, type: 'PTR', class: 'IN' }]);
    const hepsi = [...(paket.answers ?? []), ...(paket.additionals ?? [])];
    expect(hepsi.map((kayit) => kayit.type).sort()).toEqual(['A', 'PTR', 'SRV', 'TXT']);
    expect(hepsi.every((kayit) => kayit.ttl === 10 && !kayit.flush)).toBe(true);
    expect(hepsi.find((kayit) => kayit.type === 'A')?.data).toBe('192.168.1.13');
    expect((hepsi.find((kayit) => kayit.type === 'SRV')?.data as { port: number }).port).toBe(ilan.port);
  });

  it('tek noktaya cevap isteyen (QU) soruyu ve makine adının sorusunu cevaplar', async () => {
    const windows = cihaz(() => [ev('192.168.1.13')]);
    windows.mdns.publish(ilan);
    await vi.advanceTimersByTimeAsync(1_500);
    const mac = hamSoket('192.168.1.17', 5353);
    const soru = dns.encode({ type: 'query', questions: [{ name: `${TUR}.local`, type: 'PTR' }] });
    soru.writeUInt16BE(0x8001, soru.length - 2);
    mac.soket.send(soru, 5353, GRUP, () => {});
    await vi.advanceTimersByTimeAsync(10);
    const cevap = mac.gelen.find(({ paket }) => paket.type === 'response' && paket.answers?.some((kayit) => kayit.type === 'PTR'));
    const hedef = (cevap?.paket.additionals?.find((kayit) => kayit.type === 'SRV')?.data as { target: string }).target;

    mac.gelen.length = 0;
    mac.gonder({ type: 'query', questions: [{ name: hedef, type: 'A' }] });
    await vi.advanceTimersByTimeAsync(10);
    expect(mac.gelen.flatMap(({ paket }) => paket.answers ?? []).filter((kayit) => kayit.type === 'A')).toEqual([
      expect.objectContaining({ name: hedef, data: '192.168.1.13', ttl: 120 }),
    ]);
  });

  it('ilan bilen soruya tekrarlanmaz (bilinen cevap)', async () => {
    const windows = cihaz(() => [ev('192.168.1.13')]);
    windows.mdns.publish(ilan);
    await vi.advanceTimersByTimeAsync(1_500);
    const mac = hamSoket('192.168.1.17', 5353);
    mac.gonder({
      type: 'query',
      questions: [{ name: `${TUR}.local`, type: 'PTR' }],
      answers: [{ name: `${TUR}.local`, type: 'PTR', ttl: 100, data: `${ilan.name}.${TUR}.local` }],
    });
    await vi.advanceTimersByTimeAsync(10);
    expect(mac.gelen.filter(({ paket }) => paket.type === 'response')).toEqual([]);
  });

  it("Mac'in tek paketteki cevabını okur (A kaydı SRV'den önce, NSEC ve AAAA da var)", async () => {
    const windows = cihaz(() => [ev('192.168.1.13')]);
    windows.mdns.startBrowsing();
    const mac = hamSoket('192.168.1.17', 5353);
    await vi.advanceTimersByTimeAsync(10);
    const ad = `2hbAvaKOmEEU.${TUR}.local`;
    mac.gonder({
      type: 'response',
      flags: dns.AUTHORITATIVE_ANSWER,
      answers: [{ name: `${TUR}.local`, type: 'PTR', ttl: 4500, data: ad }],
      additionals: [
        { name: 'Deniz-MacBook-Air.local', type: 'A', ttl: 120, flush: true, data: '192.168.1.17' },
        { name: 'Deniz-MacBook-Air.local', type: 'AAAA', ttl: 120, flush: true, data: 'fe80::1' },
        { name: ad, type: 'TXT', ttl: 4500, flush: true, data: ['v=1', 't0=xyz'] },
        { name: ad, type: 'SRV', ttl: 120, flush: true, data: { target: 'Deniz-MacBook-Air.local', port: 53653, priority: 0, weight: 0 } },
        { name: ad, type: 'NSEC', ttl: 4500, flush: true, data: { nextDomain: ad, rrtypes: ['TXT', 'SRV'] } },
      ],
    });
    await vi.advanceTimersByTimeAsync(10);
    expect(windows.bulunan).toEqual([{ name: '2hbAvaKOmEEU', host: '192.168.1.17', port: 53653, txt: { v: '1', t0: 'xyz' } }]);
  });

  it('cevabına SRV, TXT ve adres eklemeyen yanıtlayıcıya eksikleri sorar', async () => {
    const windows = cihaz(() => [ev('192.168.1.13')]);
    windows.mdns.startBrowsing();
    const eski = hamSoket('192.168.1.30', 5353);
    await vi.advanceTimersByTimeAsync(10);
    const ad = `eskiCihaz.${TUR}.local`;
    const cevapla = () => {
      for (const { paket } of eski.gelen.splice(0)) {
        for (const soru of paket.type === 'query' ? paket.questions ?? [] : []) {
          const kayit =
            soru.type === 'PTR' ? { name: soru.name, type: 'PTR', ttl: 120, data: ad }
            : soru.type === 'SRV' ? { name: ad, type: 'SRV', ttl: 120, data: { target: 'eski.local', port: 8000, priority: 0, weight: 0 } }
            : soru.type === 'TXT' ? { name: ad, type: 'TXT', ttl: 120, data: ['v=1'] }
            : soru.type === 'A' ? { name: 'eski.local', type: 'A', ttl: 120, data: '192.168.1.30' }
            : undefined;
          if (kayit) eski.gonder({ type: 'response', answers: [kayit] });
        }
      }
    };
    for (let tur = 0; tur < 4 && windows.bulunan.length === 0; tur++) {
      await vi.advanceTimersByTimeAsync(1_100);
      cevapla();
      await vi.advanceTimersByTimeAsync(10);
    }
    expect(windows.bulunan).toEqual([{ name: 'eskiCihaz', host: '192.168.1.30', port: 8000, txt: { v: '1' } }]);
  });

  it('sahte ilan seli: bir arayüzden en çok 256 ilan öğrenilir; öğrenilmiş ilan güncellenmeye devam eder (inceleme bulgusu G8)', async () => {
    const windows = cihaz(() => [ev('192.168.1.13')]);
    windows.mdns.startBrowsing();
    const saldirgan = hamSoket('192.168.1.30', 5353);
    await vi.advanceTimersByTimeAsync(10);
    const kayitlar = (i: number, txt = 'v=1') => {
      const ad = `sahte${i}.${TUR}.local`;
      return [
        { name: `${TUR}.local`, type: 'PTR' as const, ttl: 120, data: ad },
        { name: ad, type: 'SRV' as const, ttl: 120, data: { target: `h${i}.local`, port: 8000, priority: 0, weight: 0 } },
        { name: ad, type: 'TXT' as const, ttl: 120, data: [txt] },
        { name: `h${i}.local`, type: 'A' as const, ttl: 120, data: '192.168.1.30' },
      ];
    };
    for (let ilk = 0; ilk < 300; ilk += 20) {
      saldirgan.gonder({ type: 'response', answers: Array.from({ length: 20 }, (_, j) => kayitlar(ilk + j)).flat() });
      await vi.advanceTimersByTimeAsync(10);
    }
    expect(new Set(windows.bulunan.map((bulunan) => bulunan.name)).size).toBe(256);

    // Öğrenilmiş ilanın yeni TXT'si bildirilir, yeni ilan alınmaz
    saldirgan.gonder({ type: 'response', answers: [...kayitlar(5, 'v=2'), ...kayitlar(400)] });
    await vi.advanceTimersByTimeAsync(10);
    expect(windows.bulunan.at(-1)).toMatchObject({ name: 'sahte5', txt: { v: '2' } });
    expect(windows.bulunan.some((bulunan) => bulunan.name === 'sahte400')).toBe(false);
  });

  it('sahte ilanlar ağa soru yağdıramaz: eksik kayıt soruları arayüz başına saniyede en çok on paket (inceleme bulgusu G8)', async () => {
    const windows = cihaz(() => [ev('192.168.1.13')]);
    windows.mdns.startBrowsing();
    const saldirgan = hamSoket('192.168.1.30', 5353);
    // Taramanın ilk soruları geçsin
    await vi.advanceTimersByTimeAsync(5_000);
    saldirgan.gelen.splice(0);

    saldirgan.gonder({
      type: 'response',
      answers: Array.from({ length: 100 }, (_, i) => ({ name: `${TUR}.local`, type: 'PTR' as const, ttl: 120, data: `eksik${i}.${TUR}.local` })),
    });
    await vi.advanceTimersByTimeAsync(900);

    const sorular = saldirgan.gelen.filter(({ paket }) => paket.type === 'query' && (paket.questions ?? []).some((soru) => soru.type === 'SRV'));
    expect(sorular.length).toBeGreaterThan(0);
    expect(sorular.length).toBeLessThanOrEqual(10);
  });

  it('ilan yenilenince eskisi kaybolur, kapanınca son ilan da geri çekilir', async () => {
    const windows = cihaz(() => [ev('192.168.1.13')]);
    const mac = cihaz(() => [ev('192.168.1.17')]);
    mac.mdns.startBrowsing();
    windows.mdns.publish(ilan);
    await vi.advanceTimersByTimeAsync(1_500);
    windows.mdns.publish({ ...ilan, name: 'yeniDonemAdi' });
    await vi.advanceTimersByTimeAsync(1_500);
    expect(mac.kaybolan.map((each) => each.name)).toEqual([ilan.name]);
    expect(mac.bulunan.map((each) => each.name)).toEqual([ilan.name, 'yeniDonemAdi']);

    // Aynı adla etiketler değişince sadece yeni hâli bildirilir
    windows.mdns.publish({ ...ilan, name: 'yeniDonemAdi', txt: { v: '1', t0: 'yeni' } });
    await vi.advanceTimersByTimeAsync(1_500);
    expect(mac.kaybolan).toHaveLength(1);
    expect(mac.bulunan.at(-1)).toEqual({ name: 'yeniDonemAdi', host: '192.168.1.13', port: ilan.port, txt: { v: '1', t0: 'yeni' } });

    const kapanis = windows.mdns.close();
    await vi.advanceTimersByTimeAsync(300);
    await kapanis;
    expect(mac.kaybolan.map((each) => each.name)).toEqual([ilan.name, 'yeniDonemAdi']);
  });

  it('art arda güncellenen ilanda eski TXT geri çekilir (önbellek temizleme biti bir saniyeden yeniyi silmez)', async () => {
    const dinleyici = hamSoket('192.168.1.30', 5353);
    const windows = cihaz(() => [ev('192.168.1.13')]);
    windows.mdns.publish(ilan);
    await vi.advanceTimersByTimeAsync(1_500);
    dinleyici.gelen.length = 0;
    windows.mdns.publish({ ...ilan, txt: { v: '1', t0: 'birinci' } });
    await vi.advanceTimersByTimeAsync(80);
    windows.mdns.publish({ ...ilan, txt: { v: '1', t0: 'ikinci' } });
    await vi.advanceTimersByTimeAsync(10);

    const txtler = dinleyici.gelen.map(({ paket }) =>
      (paket.answers ?? []).filter((kayit) => kayit.type === 'TXT').map((kayit) => [String((kayit.data as Buffer[])[1]), kayit.ttl])
    );
    expect(txtler).toEqual([
      [
        ['t0=abcdefghijk', 0],
        ['t0=birinci', 120],
      ],
      [
        ['t0=birinci', 0],
        ['t0=ikinci', 120],
      ],
    ]);

    // Yeni ilan eskisinin duyuru sırasını keser; etiketleri değişmeyen yeniden ilan geri çekme göndermez
    dinleyici.gelen.length = 0;
    windows.mdns.publish({ ...ilan, txt: { v: '1', t0: 'ikinci' } });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(dinleyici.gelen).toHaveLength(5);
    expect(dinleyici.gelen.flatMap(({ paket }) => paket.answers ?? []).filter((kayit) => kayit.ttl === 0)).toEqual([]);
  });

  it('adresi değişen cihazın yeni adresi bildirilir', async () => {
    let adres = '192.168.1.13';
    ag.tanit('192.168.1.14', 'ev');
    const windows = cihaz(() => [ev(adres)]);
    const mac = cihaz(() => [ev('192.168.1.17')]);
    mac.mdns.startBrowsing();
    windows.mdns.publish(ilan);
    await vi.advanceTimersByTimeAsync(1_500);
    adres = '192.168.1.14';
    await vi.advanceTimersByTimeAsync(11_000);
    expect(mac.bulunan.map((each) => each.host)).toEqual(['192.168.1.13', '192.168.1.14']);
    expect(mac.kaybolan.map((each) => each.host)).toEqual(['192.168.1.13']);
  });

  it('uykudan uyanınca soketler yeniden açılır: uykuda düşen çok noktaya yayın üyeliği yenilenir, ilan yeniden duyulur (inceleme bulgusu S3)', async () => {
    const windows = cihaz(() => [ev('192.168.1.13')]);
    const mac = cihaz(() => [ev('192.168.1.17')]);
    mac.mdns.startBrowsing();
    windows.mdns.publish(ilan);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(mac.bulunan).toHaveLength(1);

    // Windows uyudu: sistem çok noktaya yayın üyeliğini düşürdü, adres aynı kaldığı için arayüz yeniden açılmaz
    const soket = [...ag.soketler].find((each) => each.adres === '192.168.1.13');
    if (!soket) throw new Error('Soket yok');
    soket.uyelik = undefined;
    await vi.advanceTimersByTimeAsync(200_000);
    expect(mac.kaybolan).toHaveLength(1);

    windows.mdns.wake();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(mac.bulunan).toHaveLength(2);
    expect(mac.mdns.found()).toEqual([{ ...ilan, host: '192.168.1.13' }]);
  });

  it('sorgulara cevap vermeyen ilan kaybolur, cevap veren kalır', async () => {
    const windows = cihaz(() => [ev('192.168.1.13')]);
    const mac = cihaz(() => [ev('192.168.1.17')]);
    windows.mdns.startBrowsing();
    mac.mdns.publish(ilan);
    const habersiz = hamSoket('192.168.1.30', 5353);
    await vi.advanceTimersByTimeAsync(10);
    const ad = `kapanan.${TUR}.local`;
    habersiz.gonder({
      type: 'response',
      answers: [{ name: `${TUR}.local`, type: 'PTR', ttl: 4500, data: ad }],
      additionals: [
        { name: ad, type: 'SRV', ttl: 120, data: { target: 'kapanan.local', port: 9000, priority: 0, weight: 0 } },
        { name: ad, type: 'TXT', ttl: 4500, data: ['v=1'] },
        { name: 'kapanan.local', type: 'A', ttl: 120, data: '192.168.1.30' },
      ],
    });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(windows.bulunan.map((each) => each.name).sort()).toEqual([ilan.name, 'kapanan']);

    // Wi-Fi'si kapanan cihaz geri çekilme göndermez: ömrünün sonundaki dört soruya cevap vermez, ömrü (en çok iki dakika;
    // PTR'si 75 dakika dese de) dolunca kaybolur
    await vi.advanceTimersByTimeAsync(125_000);
    expect(windows.kaybolan.map((each) => each.name)).toEqual(['kapanan']);
    expect(windows.mdns.found().map((each) => each.name)).toEqual([ilan.name]);
  });

  it('sorgu aralığı her seferinde en az iki katına çıkmalı, bir saati geçmemeli (RFC 6762 5.2; inceleme bulgusu S31)', async () => {
    const windows = cihaz(() => [ev('192.168.1.13')]);
    const dinleyen = hamSoket('192.168.1.30', 5353);
    windows.mdns.startBrowsing();

    await vi.advanceTimersByTimeAsync(6 * 60 * 60_000);

    const anlar = dinleyen.gelen.filter(({ paket, kimden }) => paket.type === 'query' && kimden.address === '192.168.1.13').map(({ an }) => an);
    const araliklar = anlar.slice(1).map((an, i) => an - anlar[i]);
    // Önceden 30 sn'de bir: altı saatte 720 soru
    expect(anlar.length).toBeLessThan(20);
    expect(araliklar.slice(0, 2)).toEqual([1_000, 2_000]);
    araliklar.slice(2).forEach((aralik, i) => expect(aralik).toBeGreaterThanOrEqual(Math.min(2 * araliklar[i + 1], 60 * 60_000)));
    expect(Math.max(...araliklar)).toBeLessThanOrEqual(60 * 60_000 + 5_000);
  });

  it('bilinen ilan ömrünün sonuna doğru sorulmalı: cevap veren listede kalmalı, soru eskisinin yarısından az olmalı (inceleme bulgusu S31)', async () => {
    const windows = cihaz(() => [ev('192.168.1.13')]);
    const mac = cihaz(() => [ev('192.168.1.17')]);
    const dinleyen = hamSoket('192.168.1.30', 5353);
    windows.mdns.startBrowsing();
    mac.mdns.publish(ilan);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(windows.bulunan.map((each) => each.name)).toEqual([ilan.name]);
    dinleyen.gelen.splice(0);

    await vi.advanceTimersByTimeAsync(60 * 60_000);

    const sorular = dinleyen.gelen.filter(({ paket, kimden }) => paket.type === 'query' && kimden.address === '192.168.1.13');
    expect(windows.kaybolan).toEqual([]);
    expect(windows.mdns.found().map((each) => each.name)).toEqual([ilan.name]);
    // Ömrün %80'inde (yaklaşık 100 sn'de bir) bakım sorusu; önceden 30 sn'de bir, saatte 120
    expect(sorular.length).toBeGreaterThan(25);
    expect(sorular.length).toBeLessThan(60);
    expect(sorular.some(({ paket }) => (paket.questions ?? []).some((soru) => soru.type === 'SRV' && soru.name === `${ilan.name}.${TUR}.local`))).toBe(true);
  });

  it('alt ağ dışından gelen paketi yok sayar', async () => {
    ag.tanit('10.0.0.5', 'ev');
    const windows = cihaz(() => [ev('192.168.1.13')]);
    windows.mdns.startBrowsing();
    windows.mdns.publish(ilan);
    const yabanci = hamSoket('10.0.0.5', 5353);
    await vi.advanceTimersByTimeAsync(1_500);
    yabanci.gelen.length = 0;
    const ad = `yabanci.${TUR}.local`;
    yabanci.gonder({
      type: 'response',
      answers: [{ name: `${TUR}.local`, type: 'PTR', ttl: 120, data: ad }],
      additionals: [
        { name: ad, type: 'SRV', ttl: 120, data: { target: 'yabanci.local', port: 9000, priority: 0, weight: 0 } },
        { name: ad, type: 'TXT', ttl: 120, data: ['v=1'] },
        { name: 'yabanci.local', type: 'A', ttl: 120, data: '10.0.0.5' },
      ],
    });
    yabanci.gonder({ type: 'query', questions: [{ name: `${TUR}.local`, type: 'PTR' }] });
    await vi.advanceTimersByTimeAsync(10);
    expect(windows.bulunan.map((each) => each.name)).toEqual([ilan.name]);
    expect(yabanci.gelen.filter(({ paket, kimden }) => paket.type === 'response' && kimden.address === '192.168.1.13')).toEqual([]);
  });

  it('tarama durunca önbellek bırakılır, yeniden başlayınca cevap veren ilan yeniden bildirilir', async () => {
    const windows = cihaz(() => [ev('192.168.1.13')]);
    const mac = cihaz(() => [ev('192.168.1.17')]);
    windows.mdns.publish(ilan);
    mac.mdns.startBrowsing();
    await vi.advanceTimersByTimeAsync(1_500);
    mac.mdns.stopBrowsing();
    expect(mac.mdns.found()).toEqual([]);
    mac.mdns.startBrowsing();
    await vi.advanceTimersByTimeAsync(100);
    expect(mac.mdns.found()).toEqual([{ ...ilan, host: '192.168.1.13' }]);
    expect(mac.kaybolan).toEqual([]);
  });
});
