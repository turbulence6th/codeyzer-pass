// @vitest-environment node
import http from 'node:http';
import net, { type AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import {
  isPublicAddress,
  openIconGate,
  publicLookup,
  type IconGateOptions,
  type Resolver,
} from '../../../desktop/src/siteIconGate';

const kapanacak: Array<() => void> = [];

afterEach(() => {
  kapanacak.splice(0).forEach((kapat) => kapat());
});

/** Sahte ad çözücü: adlar verilen adreslere çözülür, sorulan adlar kaydedilir. */
function cozucu(adresler: Record<string, string[]>, sorulan: string[] = []): Resolver {
  return (hostname, _options, callback) => {
    sorulan.push(hostname);
    const liste = adresler[hostname];
    if (!liste) return callback(Object.assign(new Error('bulunamadı'), { code: 'ENOTFOUND' }), []);
    callback(null, liste.map((address) => ({ address, family: net.isIP(address) })));
  };
}

async function dinle(server: net.Server): Promise<number> {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  kapanacak.push(() => server.close());
  return (server.address() as AddressInfo).port;
}

async function kapiAc(options: IconGateOptions): Promise<number> {
  const kapi = await openIconGate(options);
  kapanacak.push(() => kapi.close());
  return kapi.port;
}

/** Bağlantılar adına bakılmadan bu test sunucusuna gider; istenen hedefler kaydedilir. */
function sunucuyaBaglan(port: number, istenen: string[]): IconGateOptions['connect'] {
  return (host, hedefPort) => {
    istenen.push(`${host}:${hedefPort}`);
    return net.connect(port, '127.0.0.1');
  };
}

/** Kapıya CONNECT gönderir; kapının cevap kodu ve (kurulduysa) tünel. */
function tunelIste(port: number, hedef: string): Promise<{ status: number; socket: net.Socket }> {
  return new Promise((resolve, reject) => {
    const socket: net.Socket = net.connect(port, '127.0.0.1', () => socket.write(`CONNECT ${hedef} HTTP/1.1\r\nHost: ${hedef}\r\n\r\n`));
    kapanacak.push(() => socket.destroy());
    let baslik = '';
    const oku = (parca: Buffer) => {
      baslik += parca.toString('latin1');
      if (!baslik.includes('\r\n\r\n')) return;
      socket.off('data', oku);
      resolve({ status: Number(baslik.split(' ')[1]), socket });
    };
    socket.on('data', oku);
    socket.on('error', reject);
    socket.on('end', () => reject(new Error(`cevapsız kapandı: ${baslik}`)));
  });
}

/** Kapıya mutlak adresli (vekil biçiminde) http isteği gönderir. */
function vekildenIste(port: number, adres: string, headers: Record<string, string> = {}): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const istek = http.request({ host: '127.0.0.1', port, path: adres, headers: { Host: new URL(adres, 'http://x').host, ...headers } });
    istek.on('response', (cevap) => {
      let body = '';
      cevap.on('data', (parca) => (body += parca));
      cevap.on('end', () => resolve({ status: cevap.statusCode ?? 0, body }));
    });
    istek.on('error', reject);
    istek.end();
  });
}

describe('Masaüstü simge kapısı: herkese açık adresler (inceleme bulgusu G7)', () => {
  it('herkese açık IPv4 ve IPv6 adresleri geçer; yerel ağ, geri döngü, bağlantı yerel ve özel amaçlı aralıklar geçmez', () => {
    for (const adres of ['8.8.8.8', '1.1.1.1', '140.82.121.3', '172.15.255.255', '172.32.0.1', '100.63.255.255', '100.128.0.1', '2606:4700:4700::1111', '2a00:1450:4001:82a::200e', '::ffff:8.8.8.8', '64:ff9b::808:808']) {
      expect(isPublicAddress(adres), adres).toBe(true);
    }
    for (const adres of [
      '10.1.2.3',
      '172.16.0.1',
      '172.31.255.255',
      '192.168.1.1',
      '127.0.0.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '224.0.0.251',
      '255.255.255.255',
      '192.0.2.1',
      '198.18.0.1',
      '::',
      '::1',
      'fe80::1',
      'fe80::1%en0',
      'fc00::1',
      'fd12:3456::1',
      '::ffff:192.168.1.1',
      '::ffff:127.0.0.1',
      '64:ff9b::a00:1',
      '64:ff9b::c0a8:101',
      '2001:db8::1',
      'ff02::fb',
      'router.lan',
      '',
    ]) {
      expect(isPublicAddress(adres), adres).toBe(false);
    }
  });

  it('çözücü herkese açık olmayan adresleri atar; hiçbiri kalmazsa bağlantı kurulmaz', async () => {
    const lookup = publicLookup(
      cozucu({
        'karisik.example.com': ['10.0.0.1', '93.184.216.34', 'fd00::1', '2606:2800:220:1::1'],
        'yerel.example.com': ['192.168.1.1', '::1'],
      })
    );
    const coz = (ad: string, all: boolean) =>
      new Promise<{ error: NodeJS.ErrnoException | null; address: unknown; family?: number }>((resolve) =>
        lookup(ad, { all }, (error, address, family) => resolve({ error, address, family }))
      );

    expect((await coz('karisik.example.com', true)).address).toEqual([
      { address: '93.184.216.34', family: 4 },
      { address: '2606:2800:220:1::1', family: 6 },
    ]);
    expect(await coz('karisik.example.com', false)).toEqual({ error: null, address: '93.184.216.34', family: 4 });
    expect((await coz('yerel.example.com', true)).error?.code).toBe('ENOTPUBLIC');
    expect((await coz('olmayan.example.com', false)).error?.code).toBe('ENOTFOUND');
  });
});

describe('Masaüstü simge kapısı: https tüneli (CONNECT)', () => {
  it('izinli ad: tünel kurulur, baytlar olduğu gibi taşınır; bağlantı adın kendisine ve 443e istenir', async () => {
    const yanki = await dinle(net.createServer((socket) => socket.pipe(socket)));
    const istenen: string[] = [];
    const port = await kapiAc({ connect: sunucuyaBaglan(yanki, istenen) });

    const { status, socket } = await tunelIste(port, 'simge.example.com:443');
    expect(status).toBe(200);
    const geri = new Promise<string>((resolve) => socket.once('data', (parca) => resolve(parca.toString())));
    socket.write('TLS el sıkışması gibi');
    expect(await geri).toBe('TLS el sıkışması gibi');
    expect(istenen).toEqual(['simge.example.com:443']);
  });

  it('IP, yerel ad, başka port ve bozuk hedef reddedilir; hiç bağlanılmaz', async () => {
    const istenen: string[] = [];
    const port = await kapiAc({ connect: sunucuyaBaglan(1, istenen) });

    for (const hedef of [
      '10.0.0.1:443',
      '93.184.216.34:443',
      'router.lan:443',
      'nas.local:443',
      'localhost:443',
      'simge.example.com:8443',
      'simge.example.com:22',
      'simge.example.com',
      '[::1]:443',
      'kullanici@simge.example.com:443',
    ]) {
      expect((await tunelIste(port, hedef)).status, hedef).toBe(403);
    }
    expect(istenen).toEqual([]);
  });

  it('adı herkese açık olmayan adrese çözülen siteye bağlantı kurulmaz: ad bağlanırken kapının çözücüsüyle çözülür', async () => {
    const sorulan: string[] = [];
    const port = await kapiAc({
      lookup: publicLookup(cozucu({ 'yerel.example.com': ['192.168.1.1'], 'karisik.example.com': ['10.0.0.1', 'fd00::1'] }, sorulan)),
    });

    expect((await tunelIste(port, 'yerel.example.com:443')).status).toBe(502);
    expect((await tunelIste(port, 'karisik.example.com:443')).status).toBe(502);
    expect(sorulan).toEqual(['yerel.example.com', 'karisik.example.com']);
  });
});

describe('Masaüstü simge kapısı: http (mutlak adresli istek)', () => {
  it('izinli istek adın kendisine, 80e ve yolu sorgusuyla iletilir; vekile ait başlıklar iletilmez', async () => {
    const gelen: Array<{ url?: string; headers: http.IncomingHttpHeaders }> = [];
    const site = await dinle(
      http.createServer((istek, cevap) => {
        gelen.push({ url: istek.url, headers: istek.headers });
        cevap.writeHead(200, { 'Content-Type': 'image/x-icon' });
        cevap.end('simge');
      })
    );
    const istenen: string[] = [];
    const port = await kapiAc({ connect: sunucuyaBaglan(site, istenen) });

    const cevap = await vekildenIste(port, 'http://simge.example.com/favicon.ico?v=2', {
      'Proxy-Connection': 'keep-alive',
      'X-Deneme': '1',
    });

    expect(cevap).toEqual({ status: 200, body: 'simge' });
    expect(istenen).toEqual(['simge.example.com:80']);
    expect(gelen).toHaveLength(1);
    expect(gelen[0].url).toBe('/favicon.ico?v=2');
    expect(gelen[0].headers.host).toBe('simge.example.com');
    expect(gelen[0].headers['x-deneme']).toBe('1');
    expect(gelen[0].headers['proxy-connection']).toBeUndefined();
  });

  it('başka port, IP, yerel ad, https ve yalnız yol reddedilir; siteye hiçbir şey gitmez', async () => {
    const istenen: string[] = [];
    const port = await kapiAc({ connect: sunucuyaBaglan(1, istenen) });

    for (const adres of [
      'http://simge.example.com:8080/',
      'http://192.168.1.1/',
      'http://router.lan/',
      'https://simge.example.com/',
      '/yalniz-yol',
    ]) {
      expect((await vekildenIste(port, adres)).status, adres).toBe(403);
    }
    expect(istenen).toEqual([]);
  });

  it('adı yerel ağa çözülen siteye istek iletilmez', async () => {
    const port = await kapiAc({ lookup: publicLookup(cozucu({ 'yerel.example.com': ['192.168.1.1'] })) });

    expect((await vekildenIste(port, 'http://yerel.example.com/favicon.ico')).status).toBe(502);
  });
});
