import { lookup as dnsLookup, type LookupAddress, type LookupAllOptions } from 'node:dns';
import http, { type IncomingHttpHeaders, type IncomingMessage, type OutgoingHttpHeaders, type ServerResponse } from 'node:http';
import net, { type AddressInfo, BlockList, isIP, type LookupFunction, type Socket } from 'node:net';
import type { Duplex } from 'node:stream';
import { isPublicHttpUrl } from '../../src/services/siteIcon/SiteIconService';

/**
 * Site simgesi isteklerinin kapısı (inceleme bulgusu G7): bu süreçte, yalnız 127.0.0.1'de dinleyen küçük bir HTTP vekil
 * sunucusu. Simge oturumu (siteIcons.ts) bütün isteklerini buradan ister: Chromium https için `CONNECT site:443`, http
 * için mutlak adresli istek (`GET http://site/yol`) gönderir, adı kendisi çözmez. Ad burada çözülür, herkese açık
 * olmayan adresler atılır, bağlantı yalnız denetlenen adrese kurulur: adı yerel ağa çözülen site de, adını denetimden
 * sonra başka adrese çeviren site de (DNS yeniden bağlama) oraya istek attıramaz. Yalnız varsayılan portlar (443, 80).
 *
 * TLS ve HTTP Chromium'da kalır, tünel baytları olduğu gibi taşır. Node'un HTTP'si seçilmedi: Chrome kimliğiyle Node'un
 * TLS'i bot koruması gibi görünüyor, 40 popüler sitenin 8'i (Trendyol, Hepsiburada, n11, LinkedIn...) kök sayfayı Node'a
 * vermedi, Chromium'a verdi. Kapıyı aynı bilgisayardaki başka programlar da kullanabilir: o zaman da yalnız herkese açık
 * adreslerin 80 ve 443'üne gider, programın zaten yapabildiği bir şey.
 */

/** Herkese açık olmayan IPv4 aralıkları (IANA'nın özel amaçlı adres kaydı). */
const NOT_PUBLIC_V4: ReadonlyArray<[string, number]> = [
  ['0.0.0.0', 8], // "bu ağ"
  ['10.0.0.0', 8], // özel
  ['100.64.0.0', 10], // paylaşılan (taşıyıcı NAT'ı)
  ['127.0.0.0', 8], // geri döngü
  ['169.254.0.0', 16], // bağlantı yerel
  ['172.16.0.0', 12], // özel
  ['192.0.0.0', 24], // IETF protokol atamaları
  ['192.0.2.0', 24], // belgelendirme
  ['192.88.99.0', 24], // 6to4 aktarıcısı (kaldırıldı)
  ['192.168.0.0', 16], // özel
  ['198.18.0.0', 15], // ölçüm
  ['198.51.100.0', 24], // belgelendirme
  ['203.0.113.0', 24], // belgelendirme
  ['224.0.0.0', 4], // çoklu yayın
  ['240.0.0.0', 4], // ayrılmış ve yayın
];

/**
 * Herkese açık olmayan IPv6 aralıkları. IPv4 eşlemeli adresler (::ffff:0:0/96) burada yok: BlockList onları IPv4
 * kurallarıyla denetler (::ffff:10.0.0.1 engellenir, ::ffff:8.8.8.8 geçer), IPv4 adresini de IPv6 kurallarıyla
 * karşılaştırırken eşlemeli biçimine çevirir. O aralık buraya girseydi bütün IPv4 adreslerini engellerdi.
 */
const NOT_PUBLIC_V6: ReadonlyArray<[string, number]> = [
  ['::', 128], // belirtilmemiş
  ['::1', 128], // geri döngü
  ['64:ff9b:1::', 48], // yerel NAT64
  ['100::', 64], // atılacak
  ['2001::', 23], // IETF protokol atamaları (Teredo dahil)
  ['2001:db8::', 32], // belgelendirme
  ['2002::', 16], // 6to4
  ['fc00::', 7], // benzersiz yerel
  ['fe80::', 10], // bağlantı yerel
  ['fec0::', 10], // site yerel (kaldırıldı)
  ['ff00::', 8], // çoklu yayın
];

/** İyi bilinen NAT64 önekindeki (64:ff9b::/96) karşılığı: IPv4 adresi son 32 bitte. */
function nat64(address: string): string {
  const [a, b, c, d] = address.split('.').map(Number);
  return `64:ff9b::${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
}

const NOT_PUBLIC = new BlockList();
for (const [address, prefix] of NOT_PUBLIC_V4) {
  NOT_PUBLIC.addSubnet(address, prefix, 'ipv4');
  // Yalnız IPv6'lı ağda (NAT64) IPv4 siteleri bu önekle görünür: içindeki IPv4 adresi aynı kurala uyar
  NOT_PUBLIC.addSubnet(nat64(address), 96 + prefix, 'ipv6');
}
for (const [address, prefix] of NOT_PUBLIC_V6) NOT_PUBLIC.addSubnet(address, prefix, 'ipv6');

/** Herkese açık adres mi: geçerli bir IPv4 ya da IPv6 adresi ve özel amaçlı hiçbir aralıkta değil. */
export function isPublicAddress(address: string): boolean {
  // Bağlantı yerel adreslerin arayüz eki (fe80::1%en0) aralık denetimine girmez
  const bare = address.split('%')[0];
  const family = isIP(bare);
  if (family === 0) return false;
  try {
    return !NOT_PUBLIC.check(bare, family === 4 ? 'ipv4' : 'ipv6');
  } catch {
    return false;
  }
}

export type Resolver = (
  hostname: string,
  options: LookupAllOptions,
  callback: (error: NodeJS.ErrnoException | null, addresses: LookupAddress[]) => void
) => void;

/**
 * Adı çözer ve herkese açık olmayan adresleri atar; bağlantı yalnız kalan adreslere kurulur, hiçbiri kalmazsa kurulmaz.
 * Bağlantı kurulurken çağrılır: her bağlantı ve yönlendirmenin her adımı yeniden denetlenir.
 */
export function publicLookup(resolve: Resolver = dnsLookup): LookupFunction {
  return (hostname, options, callback) => {
    resolve(hostname, { ...options, all: true }, (error, addresses) => {
      if (error) return callback(error, '');
      const allowed = addresses.filter((entry) => isPublicAddress(entry.address));
      if (allowed.length === 0) {
        const refused: NodeJS.ErrnoException = new Error('Ad herkese açık bir adrese çözülmedi.');
        refused.code = 'ENOTPUBLIC';
        return callback(refused, '');
      }
      if (options.all) return callback(null, allowed);
      callback(null, allowed[0].address, allowed[0].family);
    });
  };
}

export interface IconGate {
  readonly port: number;
  close(): void;
}

export interface IconGateOptions {
  /** Ad çözücü (varsayılan: sistemin çözücüsü, herkese açık olmayan adresler atılarak). */
  lookup?: LookupFunction;
  /** Hedefe bağlanır (varsayılan net.connect, lookup ile); testler kendi sunucularına bağlanır. */
  connect?: (host: string, port: number, lookup: LookupFunction) => Socket;
}

/** Tünel boşta en çok bu kadar açık kalır. */
const TUNNEL_IDLE_MS = 2 * 60_000;

/** Kapıyı açar: 127.0.0.1'de, sistemin seçtiği boş bir portta. */
export async function openIconGate(options: IconGateOptions = {}): Promise<IconGate> {
  const lookup = options.lookup ?? publicLookup();
  const connect = options.connect ?? ((host: string, port: number, resolve: LookupFunction) => net.connect({ host, port, lookup: resolve }));
  const open = (host: string, port: number) => connect(host, port, lookup);
  const server = http.createServer((request, response) => forward(request, response, open));
  server.on('connect', (request: IncomingMessage, client: Duplex, head: Buffer) => tunnel(request, client, head, open));
  server.on('clientError', (_error, socket) => socket.destroy());
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });
  return { port: (server.address() as AddressInfo).port, close: () => server.close() };
}

/** https: `CONNECT site:443`. Tünel kurulunca baytlar olduğu gibi taşınır (TLS Chromium'la site arasında). */
function tunnel(request: IncomingMessage, client: Duplex, head: Buffer, open: (host: string, port: number) => Socket): void {
  client.on('error', () => client.destroy());
  const host = connectHost(request.url);
  if (!host) return refuse(client, 403);
  const upstream = open(host, 443);
  let established = false;
  upstream.setTimeout(TUNNEL_IDLE_MS, () => upstream.destroy());
  upstream.once('connect', () => {
    established = true;
    client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
    if (head.length > 0) upstream.write(head);
    upstream.pipe(client);
    client.pipe(upstream);
  });
  // Ad herkese açık bir adrese çözülmediyse bağlantı hiç kurulmaz
  upstream.on('error', () => (established ? client.destroy() : refuse(client, 502)));
  upstream.on('close', () => established && client.destroy());
  client.on('close', () => upstream.destroy());
}

/** CONNECT hedefi: yalnız `ad:443` ve herkese açık site (IP, yerel ad ya da başka port değil). */
function connectHost(authority: string | undefined): string | undefined {
  const match = /^([^\s:/?#@[\]]+):443$/.exec(authority ?? '');
  if (!match) return undefined;
  const host = match[1].toLowerCase();
  return isPublicHttpUrl(`https://${host}/`) ? host : undefined;
}

function refuse(client: Duplex, status: 403 | 502): void {
  const reason = status === 403 ? 'Forbidden' : 'Bad Gateway';
  if (client.writable) client.end(`HTTP/1.1 ${status} ${reason}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n`);
}

/** http: Chromium mutlak adresle sorar (`GET http://site/yol`); istek, adı burada denetlenen adrese iletilir. */
function forward(request: IncomingMessage, response: ServerResponse, open: (host: string, port: number) => Socket): void {
  const target = absoluteHttpUrl(request.url);
  if (!target) return answer(response, 403);
  const upstream = http.request({
    method: request.method,
    host: target.hostname,
    port: 80,
    path: `${target.pathname}${target.search}`,
    headers: withoutHopHeaders(request.headers),
    createConnection: () => open(target.hostname, 80),
  });
  upstream.on('response', (reply) => {
    response.writeHead(reply.statusCode ?? 502, reply.statusMessage, withoutHopHeaders(reply.headers));
    reply.pipe(response);
  });
  upstream.on('error', () => answer(response, 502));
  response.on('close', () => upstream.destroy());
  request.pipe(upstream);
}

/** Mutlak adresli http isteği: yalnız http, varsayılan port, herkese açık site. */
function absoluteHttpUrl(value: string | undefined): URL | undefined {
  try {
    const url = new URL(value ?? '');
    return url.protocol === 'http:' && isPublicHttpUrl(url.toString()) ? url : undefined;
  } catch {
    return undefined;
  }
}

function answer(response: ServerResponse, status: 403 | 502): void {
  if (response.headersSent) return void response.destroy();
  response.writeHead(status, { 'Content-Length': 0, Connection: 'close' });
  response.end();
}

/** Yalnız iki bağlantı arasında geçerli başlıklar (vekilin kendisine ait) iletilmez. */
const HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-connection',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

function withoutHopHeaders(headers: IncomingHttpHeaders): OutgoingHttpHeaders {
  const listed = new Set(
    String(headers.connection ?? '')
      .split(',')
      .map((name) => name.trim().toLowerCase())
  );
  const result: OutgoingHttpHeaders = {};
  for (const [name, value] of Object.entries(headers)) {
    if (value !== undefined && !HOP_HEADERS.has(name) && !listed.has(name)) result[name] = value;
  }
  return result;
}
