/// <reference path="./dns-packet.d.ts" />
import { AUTHORITATIVE_ANSWER, Answer, decode, encode, Packet, Question } from 'dns-packet';
import { randomBytes } from 'node:crypto';
import { createSocket, RemoteInfo } from 'node:dgram';
import { networkInterfaces } from 'node:os';

const GROUP = '224.0.0.251';
const PORT = 5353;
/** Kayıtlarımızın ömrü: kapanmadan çöken uygulamanın ilanı eşlerin önbelleğinde en çok iki dakika kalır. */
const TTL = 120;
/** RFC 6762 6.7: 5353 dışındaki porttan sorana (Android'in arka plan sorgusu) en çok 10 sn. */
const LEGACY_TTL = 10;
const SCAN_MS = 10_000;
const SWEEP_MS = 5_000;
const REQUERY_MS = 30_000;
const QUERY_BURST_MS = [0, 1_000, 3_000];
/** RFC 6762 8.3: aralık her seferinde iki katına çıkar. Apple'ın yanıtlayıcısı sekiz kez duyurur; Wi-Fi'de çok noktaya
 * paket kaybolur, iki duyurunun ikisi de kaybolunca Mac yeni TXT'yi ancak önbelleği tazelerken öğreniyordu. */
const ANNOUNCE_AT_MS = [0, 1_000, 3_000, 7_000, 15_000];
/** Tarama sürerken bu kadar sorgumuza cevap vermeyen ilan kaybolmuş sayılır (ağdan habersiz çıkan cihaz). */
const UNSEEN_MS = 150_000;
const RETRY_LINK_MS = 60_000;
const ASK_MS = 1_000;
/**
 * Bir arayüzden öğrenilen en fazla ilan (inceleme bulgusu G8): aynı ağdaki biri sınırsız sahte ilanla belleği ve her
 * paketteki dolaşmayı şişiremesin. Önbellekteki ilanlar güncellenmeye devam eder; dolunca yeni ilan, eskiler görülmeyip
 * düşene kadar (UNSEEN_MS) alınmaz. Bir evde ya da iş yerinde bu kadar cihaz olmaz.
 */
const MAX_INSTANCES = 256;
/** Eksik kayıt soruları (complete): arayüz başına saniyede en çok bu kadar paket; sahte ilanlar ağa soru yağdırmasın. */
const MAX_ASKS_PER_SECOND = 10;
const CLOSE_WAIT_MS = 250;
const SERVICES = '_services._dns-sd._udp.local';

/** Bir IPv4 ağ arayüzü. */
export interface MdnsLan {
  name: string;
  address: string;
  netmask: string;
}

export interface MdnsService {
  /** Örnek adı (her keşif döneminde değişir). */
  name: string;
  port: number;
  txt: Record<string, string>;
}

/** Taramada bulunan ilan; `host` bağlanılacak IPv4 adresidir. */
export interface MdnsFound extends MdnsService {
  host: string;
}

/** dgram soketinin kullandığımız kısmı (testler sahtesini verir). */
export interface MdnsSocket {
  on(event: 'message', listener: (message: Buffer, remote: RemoteInfo) => void): unknown;
  on(event: 'error', listener: (error: Error) => void): unknown;
  bind(options: { port: number }, callback: () => void): unknown;
  addMembership(group: string, iface: string): void;
  setMulticastInterface(iface: string): void;
  setMulticastTTL(ttl: number): unknown;
  setTTL(ttl: number): unknown;
  setMulticastLoopback(on: boolean): unknown;
  send(message: Buffer, port: number, address: string, callback: (error: Error | null) => void): void;
  close(): unknown;
}

export interface MdnsOptions {
  /** "_codeyzer._tcp" */
  type: string;
  onUp(found: MdnsFound): void;
  onDown(found: MdnsFound): void;
  onError?(error: Error): void;
  lans?: () => MdnsLan[];
  socket?: () => MdnsSocket;
}

interface Cached {
  /** Örnek adı ve tam ad, ilandaki yazımıyla */
  name: string;
  fullName: string;
  srv?: { target: string; port: number };
  txt?: Record<string, string>;
  expires: number;
  seen: number;
  asked?: number;
}

/** Bir arayüzün soketi ve o arayüzden öğrenilen kayıtlar (RFC 6762'deki gibi önbellek arayüz başınadır). */
class Link {
  ready = false;
  /** Küçük harfli tam örnek adı → kayıtlar */
  readonly instances = new Map<string, Cached>();
  /** Küçük harfli makine adı → bu arayüzün alt ağındaki adresi */
  readonly hosts = new Map<string, string>();
  private readonly mask: number;
  private readonly network: number;
  private askWindow = 0;
  private asks = 0;

  constructor(readonly lan: MdnsLan, readonly socket: MdnsSocket) {
    this.mask = ipv4(lan.netmask) ?? 0xffffffff;
    this.network = ((ipv4(lan.address) ?? 0) & this.mask) >>> 0;
  }

  /** Eksik kayıt sorusu sorulabilir mi: saniyede en çok MAX_ASKS_PER_SECOND paket. */
  mayAsk(now: number): boolean {
    if (now - this.askWindow >= 1000) {
      this.askWindow = now;
      this.asks = 0;
    }
    if (this.asks >= MAX_ASKS_PER_SECOND) return false;
    this.asks++;
    return true;
  }

  /** Gönderen bu arayüzün alt ağında mı (Linux'ta her soket bütün arayüzlerin çok noktaya paketlerini alır). */
  contains(address: string): boolean {
    const value = ipv4(address);
    return value !== undefined && ((value & this.mask) >>> 0) === this.network;
  }
}

/**
 * Masaüstünün mDNS'i (Windows ve Linux; macOS'ta ağ yardımcısı Apple'ın Bonjour'unu kullanır): tek servis türünün
 * ilanı ve taraması, RFC 6762 ve 6763'ün gereken kısmı. Her IPv4 arayüzüne ayrı soket açılır: paket o arayüzden çıkar,
 * cevaptaki adres o arayüzün adresidir. Tek soketle paketin çıkacağı arayüzü sistem seçiyordu: Windows'ta Hyper-V'nin
 * sanal anahtarı (172.x) seçilince Mac ve iPhone ilanı hiç duymuyordu. Makine adı yerine her ilana rastgele bir ad
 * verilir: ilan cihazın adını taşımaz, sistemin kendi mDNS'iyle de çakışmaz.
 */
export class Mdns {
  private readonly typeName: string;
  private readonly links = new Map<string, Link>();
  private readonly retryAt = new Map<string, number>();
  /** Küçük harfli tam örnek adı → bildirilen ilan ve onu bildiren arayüz */
  private readonly endpoints = new Map<string, { found: MdnsFound; link: Link }>();
  private readonly pending = new Set<NodeJS.Timeout>();
  private announcing: NodeJS.Timeout[] = [];
  private service?: MdnsService & { host: string };
  private browsing = false;
  private closed = false;
  private scanTimer?: NodeJS.Timeout;
  private requeryTimer?: NodeJS.Timeout;
  private sweepTimer?: NodeJS.Timeout;

  constructor(private readonly options: MdnsOptions) {
    this.typeName = `${options.type}.local`.toLowerCase();
  }

  /** İlanı koyar ya da değiştirir; ad değiştiyse eskisi geri çekilir. */
  publish(service: MdnsService | undefined): void {
    if (this.closed) return;
    const previous = this.service;
    if (previous && previous.name !== service?.name) this.links.forEach((link) => link.ready && this.goodbye(link, previous));
    const next = service && {
      ...service,
      host: previous?.name === service.name ? previous.host : `${randomBytes(8).toString('hex')}.local`,
    };
    // Aynı adla yeni TXT: önbellek temizleme biti bir saniyeden yeni kaydı silmez (RFC 6762 10.2), art arda iki
    // güncellemede eşin önbelleğinde iki TXT kalırdı; eskisi ayrıca geri çekilir
    const stale = previous && next && previous.name === next.name && !sameTxt(previous.txt, next.txt) ? previous : undefined;
    this.service = next;
    this.start();
    this.announcing.forEach((timer) => this.cancel(timer));
    this.announcing = [];
    if (!next) return;
    this.links.forEach((link) => link.ready && this.announce(link, stale));
    this.announcing = ANNOUNCE_AT_MS.slice(1).map((delay) => this.later(delay, () => this.links.forEach((link) => link.ready && this.announce(link))));
  }

  startBrowsing(): void {
    if (this.closed || this.browsing) return;
    this.browsing = true;
    this.start();
    QUERY_BURST_MS.forEach((delay) => this.later(delay, () => this.links.forEach((link) => this.query(link))));
    this.requeryTimer = setInterval(() => this.links.forEach((link) => this.query(link)), REQUERY_MS);
    this.sweepTimer = setInterval(() => this.sweep(), SWEEP_MS);
  }

  /** Tarama durunca önbellek bırakılır: yeniden başlayınca sadece cevap veren ilanlar bildirilir. */
  stopBrowsing(): void {
    if (!this.browsing) return;
    this.browsing = false;
    clearInterval(this.requeryTimer);
    clearInterval(this.sweepTimer);
    this.endpoints.clear();
    this.links.forEach((link) => {
      link.instances.clear();
      link.hosts.clear();
    });
  }

  /** Şu an bilinen ilanlar (yeni başlayan taramaya bildirilir). */
  found(): MdnsFound[] {
    return [...this.endpoints.values()].map((each) => each.found);
  }

  async close(): Promise<void> {
    if (this.closed) return;
    const service = this.service;
    this.stopBrowsing();
    this.closed = true;
    this.service = undefined;
    clearInterval(this.scanTimer);
    this.pending.forEach((timer) => clearTimeout(timer));
    this.pending.clear();
    const sent = service ? [...this.links.values()].filter((link) => link.ready).map((link) => this.goodbye(link, service)) : [];
    await Promise.race([Promise.all(sent), new Promise((resolve) => setTimeout(resolve, CLOSE_WAIT_MS))]);
    this.links.forEach((link) => closeQuietly(link));
    this.links.clear();
  }

  private start(): void {
    if (this.scanTimer || this.closed) return;
    this.scan();
    // Arayüzler değişir: Wi-Fi'ye bağlanıldı, kablo takıldı, adres yenilendi
    this.scanTimer = setInterval(() => this.scan(), SCAN_MS);
  }

  private scan(): void {
    const now = Date.now();
    const lans = (this.options.lans ?? lanInterfaces)();
    const keys = new Set(lans.map(lanKey));
    this.links.forEach((link, key) => {
      if (!keys.has(key)) this.drop(key, link);
    });
    lans.forEach((lan) => {
      const key = lanKey(lan);
      if (!this.links.has(key) && (this.retryAt.get(key) ?? 0) <= now) this.open(key, lan);
    });
  }

  private open(key: string, lan: MdnsLan): void {
    const socket = (this.options.socket ?? udpSocket)();
    const link = new Link(lan, socket);
    this.links.set(key, link);
    socket.on('error', (error) => this.fail(key, link, error));
    socket.on('message', (message, remote) => this.receive(link, message, remote));
    socket.bind({ port: PORT }, () => {
      if (this.links.get(key) !== link) return;
      try {
        socket.addMembership(GROUP, lan.address);
        socket.setMulticastInterface(lan.address);
        socket.setMulticastTTL(255);
        socket.setTTL(255);
        socket.setMulticastLoopback(true);
      } catch (error) {
        this.fail(key, link, error as Error);
        return;
      }
      link.ready = true;
      if (this.service) this.announce(link);
      this.query(link);
    });
  }

  private fail(key: string, link: Link, error: Error): void {
    if (this.links.get(key) !== link) return;
    this.drop(key, link);
    this.retryAt.set(key, Date.now() + RETRY_LINK_MS);
    this.options.onError?.(new Error(`${link.lan.name} (${link.lan.address}): ${error.message}`));
  }

  private drop(key: string, link: Link): void {
    this.links.delete(key);
    link.ready = false;
    closeQuietly(link);
    const instances = [...link.instances.keys()];
    link.instances.clear();
    link.hosts.clear();
    instances.forEach((instance) => this.refresh(instance));
  }

  private receive(link: Link, message: Buffer, remote: RemoteInfo): void {
    if (!link.ready || !link.contains(remote.address)) return;
    let packet: Packet;
    try {
      packet = decode(message);
    } catch {
      return;
    }
    if (packet.type === 'response') {
      if (this.browsing) this.learn(link, packet);
    } else {
      this.answer(link, packet, remote);
    }
  }

  /** İlanın kayıtları; A kaydı bu arayüzün adresidir. */
  private recordsOf(service: MdnsService & { host: string }, link: Link, ttl: number) {
    const instance = `${service.name}.${this.typeName}`;
    const txt = Object.entries(service.txt).map(([key, value]) => `${key}=${value}`);
    return {
      ptr: { name: this.typeName, type: 'PTR', ttl, data: instance },
      srv: { name: instance, type: 'SRV', ttl, flush: true, data: { target: service.host, port: service.port, priority: 0, weight: 0 } },
      txt: { name: instance, type: 'TXT', ttl, flush: true, data: txt.length ? txt : [''] },
      a: { name: service.host, type: 'A', ttl, flush: true, data: link.lan.address },
    } satisfies Record<string, Answer>;
  }

  private announce(link: Link, stale?: MdnsService & { host: string }): void {
    const service = this.service;
    if (!service) return;
    const own = this.recordsOf(service, link, TTL);
    const withdrawn: Answer[] = stale ? [{ ...this.recordsOf(stale, link, 0).txt, flush: false }] : [];
    void this.send(link, { type: 'response', flags: AUTHORITATIVE_ANSWER, answers: [...withdrawn, own.ptr, own.srv, own.txt, own.a] });
  }

  private goodbye(link: Link, service: MdnsService & { host: string }): Promise<void> {
    const own = this.recordsOf(service, link, 0);
    return this.send(link, { type: 'response', flags: AUTHORITATIVE_ANSWER, answers: [own.ptr, own.srv, own.txt, own.a] });
  }

  private query(link: Link): void {
    if (!this.browsing || !link.ready) return;
    void this.send(link, { type: 'query', questions: [{ name: this.typeName, type: 'PTR' }] });
  }

  private answer(link: Link, query: Packet, remote: RemoteInfo): void {
    const service = this.service;
    if (!service) return;
    const own = this.recordsOf(service, link, TTL);
    const instance = own.srv.name.toLowerCase();
    const host = service.host.toLowerCase();
    const answers: Answer[] = [];
    const additionals: Answer[] = [];
    const add = (list: Answer[], record: Answer) => {
      if (!list.includes(record)) list.push(record);
    };
    // dns-packet tek noktaya cevap isteyen sorunun (QU) sınıfını okuyamaz: sınıfa bakılmaz
    for (const question of query.questions ?? []) {
      const name = question.name.toLowerCase();
      const wants = (type: string) => question.type === type || question.type === 'ANY';
      if (name === this.typeName && wants('PTR')) {
        // Bilinen cevap (RFC 6762 7.1): soran ilanı zaten biliyorsa tekrarlanmaz
        if (known(query, own.ptr)) continue;
        add(answers, own.ptr);
        [own.srv, own.txt, own.a].forEach((record) => add(additionals, record));
      } else if (name === SERVICES && wants('PTR')) {
        add(answers, { name: SERVICES, type: 'PTR', ttl: TTL, data: this.typeName });
      } else if (name === instance) {
        if (wants('SRV')) {
          add(answers, own.srv);
          add(additionals, own.a);
        }
        if (wants('TXT')) add(answers, own.txt);
      } else if (name === host && wants('A')) {
        add(answers, own.a);
      }
    }
    if (answers.length === 0) return;
    const extra = additionals.filter((record) => !answers.includes(record));
    if (remote.port === PORT) {
      void this.send(link, { type: 'response', flags: AUTHORITATIVE_ANSWER, answers, additionals: extra });
      return;
    }
    // Eski usul tek noktaya soru (RFC 6762 6.7): cevap soranın portuna, sorunun kimliği ve sorusuyla, kısa ömürle
    const brief = (record: Answer): Answer => ({ ...record, ttl: LEGACY_TTL, flush: false });
    const questions: Question[] = (query.questions ?? []).map((question) => ({ name: question.name, type: question.type, class: 'IN' }));
    void this.send(
      link,
      { id: query.id, type: 'response', flags: AUTHORITATIVE_ANSWER, questions, answers: answers.map(brief), additionals: extra.map(brief) },
      remote.port,
      remote.address
    );
  }

  private learn(link: Link, response: Packet): void {
    const now = Date.now();
    const records = [...(response.answers ?? []), ...(response.additionals ?? [])];
    const touched = new Set<string>();
    for (const record of records) {
      if (record.type !== 'PTR' || record.name.toLowerCase() !== this.typeName || typeof record.data !== 'string') continue;
      const instance = record.data.toLowerCase();
      if (!instance.endsWith(`.${this.typeName}`)) continue;
      if (!record.ttl) {
        // Geri çekilen ilan
        touched.add(instance);
        link.instances.delete(instance);
        continue;
      }
      const known = link.instances.get(instance);
      if (!known && link.instances.size >= MAX_INSTANCES) continue;
      touched.add(instance);
      const name = record.data.slice(0, record.data.length - this.typeName.length - 1);
      const cached = known ?? { name, fullName: record.data, expires: 0, seen: 0 };
      cached.expires = now + record.ttl * 1000;
      cached.seen = now;
      link.instances.set(instance, cached);
    }
    for (const record of records) {
      const instance = record.name.toLowerCase();
      const cached = link.instances.get(instance);
      if (!cached || (record.type !== 'SRV' && record.type !== 'TXT')) continue;
      if (record.type === 'TXT') {
        cached.txt = textRecord(record.data);
      } else {
        const data = record.data as { target?: unknown; port?: unknown } | undefined;
        if (!record.ttl) cached.srv = undefined;
        else if (typeof data?.target === 'string' && typeof data.port === 'number' && data.port > 0) cached.srv = { target: data.target, port: data.port };
      }
      cached.seen = now;
      touched.add(instance);
    }
    // Makinenin bu arayüzdeki adresleri; seçili adres hâlâ aralarındaysa değişmez (iki adresli eş gidip gelmesin)
    const targets = new Set([...link.instances.values()].flatMap((each) => (each.srv ? [each.srv.target.toLowerCase()] : [])));
    const addresses = new Map<string, string[]>();
    for (const record of records) {
      const name = record.name.toLowerCase();
      if (record.type !== 'A' || !record.ttl || !targets.has(name) || typeof record.data !== 'string') continue;
      addresses.set(name, [...(addresses.get(name) ?? []), record.data]);
    }
    addresses.forEach((list, name) => {
      const current = link.hosts.get(name);
      link.hosts.set(name, current && list.includes(current) ? current : list.find((each) => link.contains(each)) ?? list[0]);
      link.instances.forEach((cached, instance) => {
        if (cached.srv?.target.toLowerCase() === name) touched.add(instance);
      });
    });
    touched.forEach((instance) => {
      this.refresh(instance);
      this.complete(link, instance);
    });
  }

  /** Eksik kalan kayıtları (SRV, TXT, makinenin adresi) sorar; cevabına eklemeyen yanıtlayıcılar için. */
  private complete(link: Link, instance: string): void {
    const cached = link.instances.get(instance);
    if (!cached) return;
    const questions: Question[] = [];
    if (!cached.srv) questions.push({ name: cached.fullName, type: 'SRV' });
    if (!cached.txt) questions.push({ name: cached.fullName, type: 'TXT' });
    if (cached.srv && !link.hosts.has(cached.srv.target.toLowerCase())) questions.push({ name: cached.srv.target, type: 'A' });
    const now = Date.now();
    if (questions.length === 0 || (cached.asked && now - cached.asked < ASK_MS) || !link.mayAsk(now)) return;
    cached.asked = now;
    void this.send(link, { type: 'query', questions });
  }

  /** İlanın bildirilen hâlini günceller: önce onu bildiren arayüz, kaybolduysa başka bir arayüz. */
  private refresh(instance: string): void {
    const current = this.endpoints.get(instance);
    const viewOf = (link: Link): MdnsFound | undefined => {
      const cached = link.instances.get(instance);
      const host = cached?.srv && link.hosts.get(cached.srv.target.toLowerCase());
      return cached?.srv && cached.txt && host ? { name: cached.name, host, port: cached.srv.port, txt: cached.txt } : undefined;
    };
    const links = current ? [current.link, ...this.links.values()] : [...this.links.values()];
    const link = links.find((each) => viewOf(each));
    const found = link && viewOf(link);
    if (!link || !found) {
      if (current) {
        this.endpoints.delete(instance);
        this.options.onDown(current.found);
      }
      return;
    }
    this.endpoints.set(instance, { found, link });
    if (current && sameFound(current.found, found)) return;
    if (current && (current.found.host !== found.host || current.found.port !== found.port)) this.options.onDown(current.found);
    this.options.onUp(found);
  }

  private sweep(): void {
    const now = Date.now();
    this.links.forEach((link) => {
      link.instances.forEach((cached, instance) => {
        if (cached.expires > now && now - cached.seen <= UNSEEN_MS) return;
        link.instances.delete(instance);
        this.refresh(instance);
      });
    });
  }

  private send(link: Link, packet: Packet, port = PORT, address = GROUP): Promise<void> {
    let message: Buffer;
    try {
      message = encode(packet);
    } catch (error) {
      this.options.onError?.(error as Error);
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      try {
        link.socket.send(message, port, address, (error) => {
          if (error) this.options.onError?.(error);
          resolve();
        });
      } catch (error) {
        this.options.onError?.(error as Error);
        resolve();
      }
    });
  }

  private later(delay: number, run: () => void): NodeJS.Timeout {
    const timer = setTimeout(() => {
      this.pending.delete(timer);
      if (!this.closed) run();
    }, delay);
    this.pending.add(timer);
    return timer;
  }

  private cancel(timer: NodeJS.Timeout): void {
    clearTimeout(timer);
    this.pending.delete(timer);
  }
}

/** Yerel ağa açılan IPv4 arayüzleri; kendinden atanmış adresler (169.254, bağlı olmayan bağdaştırıcı) dışarıda. */
export function lanInterfaces(): MdnsLan[] {
  return Object.entries(networkInterfaces()).flatMap(([name, addresses]) => {
    const lan = addresses?.find((each) => each.family === 'IPv4' && !each.internal && !each.address.startsWith('169.254.'));
    return lan ? [{ name, address: lan.address, netmask: lan.netmask }] : [];
  });
}

function udpSocket(): MdnsSocket {
  return createSocket({ type: 'udp4', reuseAddr: true });
}

function closeQuietly(link: Link): void {
  try {
    link.socket.close();
  } catch {
    // Zaten kapanmış
  }
}

function lanKey(lan: MdnsLan): string {
  return `${lan.name}|${lan.address}|${lan.netmask}`;
}

function ipv4(address: string): number | undefined {
  const parts = address.split('.');
  if (parts.length !== 4) return undefined;
  let value = 0;
  for (const part of parts) {
    const byte = Number(part);
    if (!/^\d{1,3}$/.test(part) || byte > 255) return undefined;
    value = value * 256 + byte;
  }
  return value;
}

function known(query: Packet, record: Answer): boolean {
  return (query.answers ?? []).some(
    (each) =>
      each.type === record.type &&
      each.name.toLowerCase() === record.name.toLowerCase() &&
      typeof each.data === 'string' &&
      each.data.toLowerCase() === String(record.data).toLowerCase() &&
      (each.ttl ?? 0) > TTL / 2
  );
}

/** TXT: "anahtar=değer" dizeleri; değersiz girdi atlanır. */
function textRecord(data: unknown): Record<string, string> {
  const record: Record<string, string> = {};
  for (const entry of Array.isArray(data) ? data : [data]) {
    const text = Buffer.isBuffer(entry) ? entry.toString('utf8') : typeof entry === 'string' ? entry : '';
    const split = text.indexOf('=');
    if (split > 0) record[text.slice(0, split)] = text.slice(split + 1);
  }
  return record;
}

function sameTxt(a: Record<string, string>, b: Record<string, string>): boolean {
  const entries = (txt: Record<string, string>) => JSON.stringify(Object.entries(txt).sort(([x], [y]) => x.localeCompare(y)));
  return entries(a) === entries(b);
}

function sameFound(a: MdnsFound, b: MdnsFound): boolean {
  return a.name === b.name && a.host === b.host && a.port === b.port && sameTxt(a.txt, b.txt);
}
