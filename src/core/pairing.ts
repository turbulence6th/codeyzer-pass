import { DeviceIdentity } from './crypto/DeviceIdentity';
import { OpenedEnvelope, openEnvelope, sealEnvelope } from './crypto/envelope';
import { compressP256Point, decompressP256Point } from './crypto/p256Point';
import {
  aesGcmDecrypt,
  aesGcmEncrypt,
  hkdfSha256,
  hmacSha256,
  hmacSha256Verify,
  importAesKey,
  randomBytes,
  sha256,
} from './crypto/primitives';
import {
  base64UrlToBytes,
  bytesToBase64Url,
  bytesToHex,
  bytesToUtf8,
  canonicalJson,
  concatBytes,
  hexToBytes,
  utf8ToBytes,
} from './encoding';
import { PairingError, PairingFaultError } from './errors';
import type { AlgKey, DevicePlatform, DevicePublicInfo, SealedEnvelope } from './types';

const CONTEXT = 'codeyzer-pair-v1';
const QR_FORMAT = 2;
/** Ters yönün QR'ı: kamerası olmayan yeni cihaz (bilgisayar) gösterir, kasası açık cihaz okur. */
const JOINER_QR_FORMAT = 3;
/** Platformun QR'daki numarası: sırası biçimin parçasıdır, değişmez. */
const QR_PLATFORMS: readonly DevicePlatform[] = ['android', 'ios', 'macos', 'windows', 'linux'];
const POINT_BYTES = 33;
/**
 * Platform baytının üst biti: QR'ın sahibi kuantuma dayanıklı anahtarlarının özetini taşıyor (KEY_DIGEST_BYTES, platform
 * baytından hemen sonra). Önceki sürüm bu QR'ı okuyamaz (platformu tanımaz, "Geçersiz eşleştirme kodu"); bitsiz QR bugünkü
 * gibi okunur.
 */
const KEY_DIGEST_FLAG = 0x80;
/** QR'daki anahtar özeti: SHA-256'nın tamamı (DeviceIdentity.keysDigest; gerekçesi AGENTS.md 3.14). */
const KEY_DIGEST_BYTES = 32;
const MAX_QR_DIGITS = 800;
const SECRET_BYTES = 32;
const TAG_BYTES = 8;
const DEFAULT_TTL_MS = 5 * 60 * 1000;
const OFFER_IV_BYTES = 12;
/** İlandaki şifreli açık bilginin TXT parçası (o0, o1, ...): bir TXT dizesi en çok 255 bayt. */
const OFFER_CHUNK = 200;
const MAX_OFFER_CHUNKS = 4;
const OFFER_CONTEXT = utf8ToBytes(canonicalJson([CONTEXT, 'offer']));
/** Ters yönün selamındaki rastgele sayı (nonce): güvenlik koduna ve isteğin kanıtına girer. */
const NONCE_BYTES = 16;
/**
 * Taahhütlü güvenlik kodunun iki rastgele değeri (yeni cihazınki taahhütle önce bağlanır, kasası açık cihazınki sonra
 * gelir, sonra yenininki açılır; AGENTS.md 3.14 › Eşleştirme): 32 bayt, taahhüt SHA-256. Grover'la bile tahmin edilemez.
 */
const COMMIT_RANDOM_BYTES = 32;

/** QR kodunun içeriği. */
export interface PairingInvitation {
  v: 1;
  device: DevicePublicInfo;
  /** Tek kullanımlık 256 bitlik sır (base64url). Sadece QR ile taşınır. */
  secret: string;
  expiresAt: number;
  /**
   * QR'daki cihazın (device) kuantuma dayanıklı açık anahtarlarının özeti (DeviceIdentity.keysDigest, base64url):
   * QR'ın sahibi destekliyorsa QR'da durur. Eşleşmede gelen anahtarları bununla doğrulanır, uymayan reddedilir (3.14).
   */
  keyDigest?: string;
  /**
   * Bu eşleşmede kuantuma dayanıklı anahtarlar değiş tokuş edilir: QR'ı kim gösterdiyse onun QR'ı özeti taşıyor. Yoksa
   * eşleşme bugünkü (klasik) yoldan yürür: önceki sürümle ve desteklemeyen cihazla.
   */
  quantum?: true;
}

/** Güvenlik kodunun bir tarafı: cihaz bilgisi; kuantuma dayanıklı anahtarlarıyla, ya da (QR'dan) yalnız onların özetiyle. */
export type PairingParty = DevicePublicInfo & { keyDigest?: string };

/**
 * Eşleşme iletilerinde taşınan kuantuma dayanıklı açık anahtarlar: cihaz bilgisindeki gibi algKeys (bilinmeyen algoritmalar
 * dahil; özete olduğu gibi girer, biçimi ve bilinen boyutlar cihaz bilgisiyle doğrulanır).
 */
interface QuantumKeys {
  algKeys?: AlgKey[];
}

export interface PairingOptions {
  now?: () => number;
  ttlMs?: number;
}

/** Yeni cihazın selamı (createPairingHello): QR sahibine mühürlü zarf ve selamın sayısı. */
export interface PairingHello {
  envelope: SealedEnvelope;
  /** Yeni cihazın teklifi seçtikten sonra ürettiği rastgele sayı (16 bayt, base64url). */
  nonce: string;
  /**
   * Anahtarlar değiş tokuş ediliyorsa (quantum) taahhüt: yeni cihazın rastgele değeri (reveal, 32 bayt; yalnız bu cihazda,
   * cevap gelince açılır) ve selamda giden taahhüdü (commit = SHA-256).
   */
  commitment?: { reveal: string; commit: string };
}

/** Selamın doğrulanmış cevabı (openPairingHelloReply): QR sahibinin ya da teklif sahibinin bu eşleşmedeki bilgisi. */
export interface PairingReply {
  inviter: DevicePublicInfo;
  /** Anahtarlar değiş tokuş ediliyorsa kasası açık cihazın rastgele değeri (32 bayt, base64url): taahhütten sonra gelir. */
  random?: string;
}

/** Oturuma gelen iletinin sonucu (PairingSession.receive). */
export type PairingReceipt =
  /**
   * Yeni cihazın selamı. Cevap (reply) yeni cihaza döner. Ters yönde klasik eşleşmede güvenlik kodu (code) artık sayıyla
   * gösterilebilir; anahtarlar değiş tokuş ediliyorsa kod henüz yok (yeni cihazın değeri açılınca: reveal).
   */
  | { type: 'hello'; joiner: DevicePublicInfo; nonce: string; reply: SealedEnvelope; code?: string }
  /** Anahtarlar değiş tokuş ediliyor, yeni cihaz taahhüt ettiği değeri açtı: güvenlik kodu gösterilebilir. */
  | { type: 'reveal'; joiner: DevicePublicInfo; code: string; reply: SealedEnvelope }
  /** Kabul edilen istek, oturum kapandı; onayda gösterilecek güvenlik kodu. */
  | { type: 'request'; joiner: DevicePublicInfo; code: string };

type PairingMessage =
  | { type: 'pair-request'; proof: Uint8Array; keys: QuantumKeys; reveal?: string }
  | { type: 'pair-hello'; nonce: string; proof: Uint8Array; keys: QuantumKeys; commit?: string }
  | { type: 'pair-reveal'; nonce: string; proof: Uint8Array; reveal: string };

/** Anahtarlar değiş tokuş edilen eşleşmede ilk kabul edilen selam: oturumda tektir, istek ona bağlıdır. */
interface CommittedHello {
  /** Yeni cihaz, selamdaki anahtarlarıyla. */
  joiner: DevicePublicInfo;
  keyDigest?: string;
  nonce: string;
  commit: string;
  /** Bu cihazın rastgele değeri: taahhüt geldikten sonra üretildi. */
  random: string;
  reply: SealedEnvelope;
  revealed?: string;
}

/**
 * QR ile eşleştirme. QR'ı gösteren cihaz bir oturum açar; QR, cihazın açık bilgisini ve tek kullanımlık bir
 * sırrı taşır. QR güvenin kaynağıdır:
 * - Yeni cihaz QR'daki açık anahtara güvenir ve QR sahibini mDNS'te sırdan türeyen etiketle bulur (IP girmeden).
 * - Eşleştirme isteği QR sahibinin anahtarına mühürlenir ve sırrı bildiğini HMAC ile kanıtlar.
 * - Oturum kısa ömürlü ve tek kullanımlıktır; başarısız denemeler oturumu tüketmez (sır tahmin edilemez).
 * - QR'ı başkası da görmüş olabilir: iki ekranda safetyCode() gösterilip kullanıcıya son onay verdirilmelidir.
 * - Ters yönde (forJoiner) yeni cihaz önce selam verir (createPairingHello): istek ancak ondan sonra, selamın sayısına
 *   bağlı kanıtla kabul edilir; güvenlik kodu o sayıyla hesaplanır (inceleme bulgusu H19).
 * - Kuantuma dayanıklı anahtarlar (algKeys; AGENTS.md 3.14): QR'ın sahibinin anahtarı varsa QR anahtarlarının
 *   özetini taşır (quantum). Öyleyse iki taraf anahtarlarını eşleşmede verir: QR sahibininki QR'daki özetle, diğerininki
 *   QR'ın sırrıyla (HMAC) doğrulanır. Bugünkü yönde yeni cihaz bunun için de selam verir: cevabı QR sahibinin anahtarlarını
 *   taşır. Eşleşme işlemi doğrulanan anahtarları taşır (SyncEngine.pairWith): ilk tur karma mühürle gider, gönderenin
 *   kuantuma dayanıklı imzaları denetlenir.
 * - Taahhütlü güvenlik kodu (quantum; Bluetooth LE Secure Connections'ın sayısal karşılaştırması gibi): yeni cihaz selamda
 *   anahtarlarını ve rastgele bir değerin taahhüdünü verir; bu cihaz ancak ondan sonra kendi rastgele değerini gönderir;
 *   yeni cihaz değerini sonra açar (ters yönde ayrı iletiyle, bugünkü yönde istekle). Kod iki tarafın anahtarlarına ve iki
 *   değere bağlıdır: QR'ı görmüş, kuantum bilgisayarlı ve araya girmiş biri bile kodu seçemez (10^-6). Oturum tek
 *   taahhüt kabul eder.
 */
export class PairingSession {
  private used = false;
  private queue: Promise<unknown> = Promise.resolve();
  private advertised?: Promise<Record<string, string>>;
  /** Ters yön, klasik: kabul edilen selamın sayısı. Oturumda tektir: başka sayıyla gelen ikinci selam reddedilir. */
  private helloNonce?: string;
  /** Anahtarlar değiş tokuş ediliyorsa kabul edilen (tek) taahhütlü selam. */
  private exchange?: CommittedHello;

  private constructor(
    private readonly identity: DeviceIdentity,
    private readonly secret: Uint8Array,
    readonly expiresAt: number,
    private readonly now: () => number,
    /** Ters yönde QR'ı okunan yeni cihaz: sadece onun isteği kabul edilir. */
    private readonly joiner?: DevicePublicInfo,
    /** Ters yönde yeni cihazın QR'ındaki anahtar özeti: selamı ve isteği bu özete uyan anahtarları taşımalı. */
    private readonly joinerKeyDigest?: string
  ) {}

  /** Kuantuma dayanıklı anahtarlar değiş tokuş edilir: bugünkü yönde bu cihazın, ters yönde yeni cihazın QR'ı özet taşıyor. */
  private get quantum(): boolean {
    return this.joiner ? this.joinerKeyDigest !== undefined : this.identity.keyDigest !== undefined;
  }

  /** Bu cihazın bu eşleşmedeki bilgisi (güvenlik kodu için): anahtarlar değiş tokuş ediliyorsa onlarla. */
  get selfInfo(): DevicePublicInfo {
    return this.quantum ? this.identity.listedInfo : this.identity.publicInfo;
  }

  static create(identity: DeviceIdentity, options: PairingOptions = {}): PairingSession {
    const now = options.now ?? Date.now;
    // QR saniyeyi taşır: iki taraf aynı son geçerlilik anını görsün
    const expiresAt = Math.floor((now() + (options.ttlMs ?? DEFAULT_TTL_MS)) / 1000) * 1000;
    return new PairingSession(identity, randomBytes(SECRET_BYTES), expiresAt, now);
  }

  /**
   * Ters yön: bu cihaz yeni cihazın QR'ını okudu (parseJoinerCode). Yeni cihaza QR'dan güvenilir, oturum QR'ın sırrını
   * ve süresini kullanır. Sadece QR'daki cihazın selamı ve isteği kabul edilir; istek gelince kullanıcıya yine sorulur
   * (inceleme bulgusu H1).
   */
  static forJoiner(identity: DeviceIdentity, code: PairingInvitation, options: PairingOptions = {}): PairingSession {
    return new PairingSession(
      identity,
      base64UrlToBytes(code.secret),
      code.expiresAt,
      options.now ?? Date.now,
      code.device,
      code.keyDigest
    );
  }

  /** QR'ın içeriği (encodeCode): bu cihazın açık bilgisi, tek kullanımlık sır ve varsa anahtarlarının özeti. */
  get qrPayload(): string {
    return encodeCode(QR_FORMAT, this.identity.publicInfo, this.secret, this.expiresAt, this.identity.keyDigest);
  }

  /**
   * Eşleştirme süresince mDNS ilanına eklenecek TXT alanları; sadece QR'ı okuyan cihaz tanıyabilir. Oturum boyunca
   * aynıdır: ağ katmanları aynı ilanı yeniden yayınlamaz (şifreli bilgi her mühürlemede başka görünürdü).
   */
  async advertisementTxt(): Promise<Record<string, string>> {
    if (!this.advertised) {
      const run = this.buildAdvertisementTxt();
      this.advertised = run;
      run.catch(() => {
        if (this.advertised === run) this.advertised = undefined;
      });
    }
    return { ...(await this.advertised) };
  }

  private async buildAdvertisementTxt(): Promise<Record<string, string>> {
    const txt: Record<string, string> = { v: '1', p: await pairingTag(this.secret) };
    // Ters yönde yeni cihaz bu cihazın anahtarını bilmez: açık bilgi ilanda sırla şifreli durur, sadece QR'ın sahibi çözer
    return this.joiner ? { ...txt, ...(await sealOffer(this.secret, this.identity.publicInfo)) } : txt;
  }

  /**
   * Yeni cihazın iletisini doğrular. İstekse yeni cihazın açık bilgisini döner ve oturumu kapatır. Ters yönde önce
   * selam gelir: sayısı saklanır, cevabı yeni cihaza döner; istek ancak ondan sonra kabul edilir. İletiler sırayla
   * işlenir: aynı anda gelen iki geçerli istekten sadece ilki kabul edilir.
   */
  receive(envelope: SealedEnvelope): Promise<PairingReceipt> {
    return this.serially(() => this.handle(envelope));
  }

  /** receive gibi, ama yalnız isteği kabul eder: yeni cihazın açık bilgisini döner ve oturumu kapatır. */
  async acceptRequest(envelope: SealedEnvelope): Promise<DevicePublicInfo> {
    return (await this.serially(() => this.handle(envelope, 'pair-request'))).joiner;
  }

  private serially<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async handle(envelope: SealedEnvelope, only?: PairingMessage['type']): Promise<PairingReceipt> {
    if (this.used) {
      throw new PairingError('Bu eşleştirme kodu zaten kullanıldı.');
    }
    if (this.now() > this.expiresAt) {
      throw new PairingError('Eşleştirme kodunun süresi doldu.');
    }
    const { sender, plaintext } = await this.openRequest(envelope);
    const message = parseMessage(plaintext);
    if (only !== undefined && message.type !== only) {
      throw new PairingFaultError('Eşleştirme isteği beklenen yapıda değil.');
    }
    // Ters yönde sadece QR'ı okunan cihaz konuşabilir: zarfın göndereni onun anahtarıyla doğrulandı
    if (sender.deviceId === this.identity.deviceId || (this.joiner && sender.deviceId !== this.joiner.deviceId)) {
      throw new PairingFaultError('Eşleştirme kanıtı geçersiz.');
    }
    if (message.type === 'pair-hello') return this.hello(envelope, sender, message.nonce, message.proof, message.keys, message.commit);
    if (message.type === 'pair-reveal') return this.reveal(envelope, sender, message.nonce, message.proof, message.reveal);
    return this.request(envelope, sender, message.proof, message.keys, message.reveal);
  }

  /**
   * Ters yönün selamı: sayı saklanır, cevap QR'daki cihaza bu cihazın anahtarıyla mühürlenir. Aynı sayıyla tekrarı
   * zararsızdır (cevap kaybolmuş olabilir); başka sayıyla ikinci selam reddedilir, gösterilen kod değişmez.
   */
  private async hello(
    envelope: SealedEnvelope,
    sender: DevicePublicInfo,
    nonce: string,
    proof: Uint8Array,
    keys: QuantumKeys,
    commit?: string
  ): Promise<PairingReceipt> {
    // Bugünkü yönde yeni cihaz QR sahibinin klasik anahtarını QR'dan bilir: selam yalnız kuantuma dayanıklı anahtarları
    // almak içindir, QR anahtar özeti taşımıyorsa yoktur
    if (!this.joiner && !this.quantum) {
      throw new PairingFaultError('Eşleştirme isteği beklenen yapıda değil.');
    }
    // Anahtarlar değiş tokuş ediliyorsa selam taahhüt taşımalı (taahhütsüz selam kodu öğütülebilir bırakırdı); klasik
    // eşleşmede taşımaz
    if (this.quantum !== (commit !== undefined)) {
      throw new PairingFaultError('Eşleştirme isteği beklenen yapıda değil.');
    }
    const digest = await keysDigest(keys);
    if (!(await hmacSha256Verify(this.secret, proof, helloData(this.identity.deviceId, sender.deviceId, nonce, digest, commit)))) {
      throw new PairingFaultError('Eşleştirme kanıtı geçersiz.');
    }
    const joiner = await this.learnedJoiner(sender, keys, digest);
    await this.requireSigned(envelope, joiner);
    if (commit !== undefined) return this.committedHello(joiner, nonce, commit, digest);
    // Sayı yalnız ters yönde güvenlik koduna ve isteğin kanıtına girer: bugünkü yönün kodu QR okununca gösterilir
    if (this.helloNonce !== undefined && this.helloNonce !== nonce) {
      throw new PairingFaultError('Bu eşleştirme zaten başladı.');
    }
    this.helloNonce = nonce;
    const reply = await sealEnvelope(this.identity, this.joiner ?? sender, utf8ToBytes(JSON.stringify({ type: 'pair-hello-reply', nonce })));
    return { type: 'hello', joiner, nonce, reply, code: await safetyCode(this.selfInfo, joiner, nonce) };
  }

  /**
   * Taahhütlü selam: ilki kabul edilir, bu cihazın rastgele değeri ancak şimdi üretilir ve cevapla gider (anahtarlar ve QR'ın
   * sırrıyla kanıtı; anahtarlar zarfın klasik doğrulamasına bırakılmaz). Aynı selamın tekrarına aynı cevap döner (cevap
   * kaybolmuş olabilir); başka taahhütle ikinci selam reddedilir: her yeni taahhüt yeni bir değer, öğütme denemesi olurdu.
   */
  private async committedHello(joiner: DevicePublicInfo, nonce: string, commit: string, digest?: Uint8Array): Promise<PairingReceipt> {
    const current = this.exchange;
    if (current) {
      if (current.joiner.deviceId !== joiner.deviceId || current.nonce !== nonce || current.commit !== commit) {
        throw new PairingFaultError('Bu eşleştirme zaten başladı.');
      }
      return { type: 'hello', joiner: current.joiner, nonce, reply: current.reply };
    }
    const random = bytesToBase64Url(randomBytes(COMMIT_RANDOM_BYTES));
    const data = helloReplyData(this.identity.deviceId, joiner.deviceId, nonce, this.identity.keyDigest, { commit, random });
    const proof = bytesToBase64Url(await hmacSha256(this.secret, data));
    const message = { type: 'pair-hello-reply', nonce, random, ...keysOf(this.identity), proof };
    const reply = await sealEnvelope(this.identity, this.joiner ?? joiner, utf8ToBytes(JSON.stringify(message)));
    this.exchange = { joiner, keyDigest: digest && bytesToBase64Url(digest), nonce, commit, random, reply };
    return { type: 'hello', joiner, nonce, reply };
  }

  /** Taahhüt edilen değerin açılması: taahhüde uymalı; güvenlik kodu artık hesaplanır. Cevap bir alındı iletisidir. */
  private async reveal(envelope: SealedEnvelope, sender: DevicePublicInfo, nonce: string, proof: Uint8Array, reveal: string): Promise<PairingReceipt> {
    const exchange = await this.openedExchange(sender, nonce, reveal, proof, revealData);
    await this.requireSigned(envelope, exchange.joiner);
    exchange.revealed = reveal;
    const reply = await sealEnvelope(this.identity, this.joiner ?? exchange.joiner, utf8ToBytes(JSON.stringify({ type: 'pair-reveal-ack', nonce })));
    return { type: 'reveal', joiner: exchange.joiner, code: await committedCode(this.selfInfo, exchange.joiner, exchange.random, reveal), reply };
  }

  private async request(envelope: SealedEnvelope, sender: DevicePublicInfo, proof: Uint8Array, keys: QuantumKeys, reveal?: string): Promise<PairingReceipt> {
    if (this.quantum) {
      // Taahhütlü eşleşmede istek selamdan sonra gelir, aynı anahtarları taşır ve taahhüt edilen değeri açar
      const exchange = this.exchange;
      if (!exchange) throw new PairingFaultError('Eşleştirme isteği beklenen sırada gelmedi.');
      const digest = await keysDigest(keys);
      if (reveal === undefined || (digest && bytesToBase64Url(digest)) !== exchange.keyDigest) {
        throw new PairingFaultError('Eşleştirme kanıtı geçersiz.');
      }
      await this.openedExchange(sender, exchange.nonce, reveal, proof, (inviter, joiner, opened) => requestData(inviter, joiner, opened, digest));
      await this.requireSigned(envelope, exchange.joiner);
      this.used = true;
      return { type: 'request', joiner: exchange.joiner, code: await committedCode(this.selfInfo, exchange.joiner, exchange.random, reveal) };
    }
    const nonce = this.helloNonce;
    // Ters yönde istek selamdan sonra gelir, kanıtı selamın sayısına bağlıdır (inceleme bulgusu H19)
    if (this.joiner && nonce === undefined) {
      throw new PairingFaultError('Eşleştirme isteği beklenen sırada gelmedi.');
    }
    const digest = await keysDigest(keys);
    if (!(await hmacSha256Verify(this.secret, proof, proofData(this.identity.deviceId, sender.deviceId, nonce, digest)))) {
      throw new PairingFaultError('Eşleştirme kanıtı geçersiz.');
    }
    const joiner = await this.learnedJoiner(sender, keys, digest);
    await this.requireSigned(envelope, joiner);
    this.used = true;
    return { type: 'request', joiner, code: await safetyCode(this.selfInfo, joiner, nonce) };
  }

  /**
   * Kabul edilen taahhütlü selam, açılan değerle: gönderen ve sayı aynı, kanıt QR'ın sırrıyla, değer taahhüde uyuyor;
   * daha önce açıldıysa aynı değer. Değilse PairingError (oturum tükenmez).
   */
  private async openedExchange(
    sender: DevicePublicInfo,
    nonce: string,
    reveal: string,
    proof: Uint8Array,
    data: (inviterId: string, joinerId: string, opened: OpenedCommitment) => Uint8Array
  ): Promise<CommittedHello> {
    const exchange = this.exchange;
    if (!exchange || !this.quantum) throw new PairingFaultError('Eşleştirme isteği beklenen sırada gelmedi.');
    if (sender.deviceId !== exchange.joiner.deviceId || nonce !== exchange.nonce) throw new PairingFaultError('Eşleştirme kanıtı geçersiz.');
    const opened = { nonce, commit: exchange.commit, random: exchange.random, reveal };
    const valid =
      (exchange.revealed === undefined || exchange.revealed === reveal) &&
      (await commitmentOf(this.identity.deviceId, sender.deviceId, nonce, exchange.keyDigest, reveal)) === exchange.commit &&
      (await hmacSha256Verify(this.secret, proof, data(this.identity.deviceId, sender.deviceId, opened)));
    if (!valid) throw new PairingFaultError('Eşleştirme kanıtı geçersiz.');
    return exchange;
  }

  /**
   * Yeni cihazın bu eşleşmede öğrenilen bilgisi. Anahtarlar değiş tokuş edilmiyorsa bugünkü gibi yalnız klasik bilgi
   * (gelen anahtar yok sayılır). Ediliyorsa kanıtı tutan iletideki anahtarlarıyla; ters yönde anahtarlar QR'daki özete
   * uymalı: özeti olan QR'ın sahibinin anahtarsız ya da başka anahtarlı iletisi düşürme denemesidir, reddedilir.
   */
  private async learnedJoiner(sender: DevicePublicInfo, keys: QuantumKeys, digest: Uint8Array | undefined): Promise<DevicePublicInfo> {
    if (!this.quantum) return sender;
    if (this.joiner && (digest === undefined || bytesToBase64Url(digest) !== this.joinerKeyDigest)) {
      throw new PairingFaultError('Eşleştirme kanıtı geçersiz.');
    }
    const joiner = withKeys(sender, keys);
    if (!(await DeviceIdentity.verifyPublicInfo(joiner, this.identity.algorithms))) {
      throw new PairingFaultError('Eşleştirme kanıtı geçersiz.');
    }
    return joiner;
  }

  /** Yeni cihazın iletisi, doğrulanan anahtarlarının imzasıyla (S23; signedBy); değilse PairingError (oturum tükenmez). */
  private async requireSigned(envelope: SealedEnvelope, joiner: DevicePublicInfo): Promise<void> {
    if (!(await signedBy(this.identity, joiner, envelope))) throw new PairingFaultError('Eşleştirme kanıtı geçersiz.');
  }

  private async openRequest(envelope: SealedEnvelope): Promise<OpenedEnvelope> {
    try {
      // Gönderen henüz güvenilir değil; kimliği isteğin içindeki kanıtla doğrulanacak
      return await openEnvelope(
        this.identity,
        async (claimed) => ((await DeviceIdentity.verifyPublicInfo(claimed, this.identity.algorithms)) ? claimed : undefined),
        envelope
      );
    } catch {
      throw new PairingFaultError('Eşleştirme isteği açılamadı.');
    }
  }
}

/**
 * Ters yönün yeni cihaz tarafı (kamerası olmayan bilgisayar): QR'ı bu cihaz gösterir, kasası açık cihaz okur ve ilanına
 * açık bilgisini sırla şifreli koyar. Yeni cihaz ilanı sırdan türeyen etiketle bulup bilgiyi çözer, teklif sahibine selam
 * verir (createPairingHello); anahtar ağdan öğrenildiği için iki ekrandaki güvenlik kodu (selamın sayısıyla) bu cihazda
 * onaylanır, istek sonra bugünkü yöndeki gibi, kanıtı sayıya bağlı gider.
 */
export class JoinerCode {
  private constructor(
    private readonly identity: DeviceIdentity,
    private readonly secret: Uint8Array,
    readonly expiresAt: number
  ) {}

  static create(identity: DeviceIdentity, options: PairingOptions = {}): JoinerCode {
    const now = options.now ?? Date.now;
    const expiresAt = Math.floor((now() + (options.ttlMs ?? DEFAULT_TTL_MS)) / 1000) * 1000;
    return new JoinerCode(identity, randomBytes(SECRET_BYTES), expiresAt);
  }

  get qrPayload(): string {
    return encodeCode(JOINER_QR_FORMAT, this.identity.publicInfo, this.secret, this.expiresAt, this.identity.keyDigest);
  }

  /** Bu cihazın bu eşleşmedeki bilgisi (güvenlik kodu için): QR anahtar özeti taşıyorsa anahtarlarıyla. */
  get selfInfo(): DevicePublicInfo {
    return this.identity.keyDigest ? this.identity.listedInfo : this.identity.publicInfo;
  }

  /** İlan bu QR'ı okuyan cihazınsa onun doğrulanmış açık bilgisiyle davetiye (istek bununla gönderilir); değilse yok. */
  async readAdvertisement(txt: Record<string, string>): Promise<PairingInvitation | undefined> {
    if (!txt || txt.v !== '1' || txt.p !== (await pairingTag(this.secret))) return undefined;
    const device = await openOffer(this.secret, txt);
    if (!device || device.deviceId === this.identity.deviceId) return undefined;
    const invitation: PairingInvitation = { v: 1, device, secret: bytesToBase64Url(this.secret), expiresAt: this.expiresAt };
    // QR bu cihazın anahtar özetini taşıyorsa anahtarlar değiş tokuş edilir; teklif sahibininkiler selamın cevabında gelir
    return this.identity.keyDigest ? { ...invitation, quantum: true } : invitation;
  }
}

/** QR içeriğini (ya da yapıştırılan kodu) ayrıştırır ve doğrular. */
export function parseInvitation(qr: string, options: { now?: () => number } = {}): Promise<PairingInvitation> {
  return parseCode(qr, QR_FORMAT, options.now ?? Date.now);
}

/** Ters yön: yeni cihazın gösterdiği QR'ı (biçim 3) ayrıştırır ve doğrular. */
export function parseJoinerCode(qr: string, options: { now?: () => number } = {}): Promise<PairingInvitation> {
  return parseCode(qr, JOINER_QR_FORMAT, options.now ?? Date.now);
}

async function parseCode(qr: string, format: number, now: () => number): Promise<PairingInvitation> {
  let decoded: { format: number; invitation: PairingInvitation };
  try {
    decoded = await decodeCode(qr);
    const { invitation } = decoded;
    if (
      !invitation ||
      invitation.v !== 1 ||
      typeof invitation.expiresAt !== 'number' ||
      base64UrlToBytes(invitation.secret).length !== SECRET_BYTES
    ) {
      throw new Error();
    }
  } catch {
    throw new PairingError('Geçersiz eşleştirme kodu.');
  }
  if (decoded.format !== format) {
    throw new PairingError(
      format === QR_FORMAT
        ? "Bu, yeni bir cihazın kodu: kasası açık cihazda Cihazlar › Yeni cihaz ekle'ye dokun, “Bilgisayar”ı seç ve orada okut."
        : "Bu, kasası açık bir cihazın kodu: yeni cihazda Diğer cihazımdan bağlan'la okut."
    );
  }
  const { invitation } = decoded;
  if (!(await DeviceIdentity.verifyPublicInfo(invitation.device))) {
    throw new PairingFaultError('Eşleştirme kodundaki cihaz bilgisi doğrulanamadı.');
  }
  if (now() > invitation.expiresAt) {
    throw new PairingError('Eşleştirme kodunun süresi doldu.');
  }
  return invitation;
}

/**
 * Yeni cihazın, QR sahibine göndereceği eşleştirme isteği. Ters yönde klasik eşleşmede kanıt selamın sayısına bağlıdır.
 * Anahtarlar değiş tokuş ediliyorsa (quantum) istek selamdan ve cevabından sonra gelir: taahhüt edilen değeri açar, kanıtı
 * taahhüde ve iki değere bağlıdır.
 */
export async function createPairingRequest(
  newDevice: DeviceIdentity,
  invitation: PairingInvitation,
  hello?: PairingHello,
  reply?: PairingReply
): Promise<SealedEnvelope> {
  const { keys, digest } = offeredKeys(newDevice, invitation);
  const secret = base64UrlToBytes(invitation.secret);
  let message: Record<string, unknown>;
  if (invitation.quantum) {
    const opened = openedOf(hello, reply);
    const proof = await hmacSha256(secret, requestData(invitation.device.deviceId, newDevice.deviceId, opened, digest));
    message = { type: 'pair-request', proof: bytesToBase64Url(proof), ...keys, reveal: opened.reveal };
  } else {
    const proof = await hmacSha256(secret, proofData(invitation.device.deviceId, newDevice.deviceId, hello?.nonce, digest));
    message = { type: 'pair-request', proof: bytesToBase64Url(proof), ...keys };
  }
  return sealEnvelope(newDevice, invitation.device, utf8ToBytes(JSON.stringify(message)));
}

/**
 * Ters yön, taahhütlü eşleşme: cevap geldi, yeni cihaz taahhüt ettiği değeri açar. Kasası açık cihaz güvenlik kodunu ancak
 * bundan sonra hesaplayıp gösterebilir; kullanıcı kodu bu cihazda onaylamadan önce iki ekranda görür.
 */
export async function createPairingReveal(
  newDevice: DeviceIdentity,
  invitation: PairingInvitation,
  hello: PairingHello,
  reply: PairingReply
): Promise<SealedEnvelope> {
  const opened = openedOf(hello, reply);
  const proof = await hmacSha256(base64UrlToBytes(invitation.secret), revealData(invitation.device.deviceId, newDevice.deviceId, opened));
  const message = { type: 'pair-reveal', nonce: opened.nonce, reveal: opened.reveal, proof: bytesToBase64Url(proof) };
  return sealEnvelope(newDevice, invitation.device, utf8ToBytes(JSON.stringify(message)));
}

/**
 * Açmanın alındısı: teklif sahibinden, aynı sayıyla gelmeli; değilse PairingError (kod gösterilmez). Teklif sahibinin
 * selamın cevabında doğrulanan anahtarlarıyla açılır: kuantuma dayanıklı imzası da denetlenir (inceleme bulgusu S23).
 */
export async function openPairingRevealAck(
  newDevice: DeviceIdentity,
  invitation: PairingInvitation,
  hello: PairingHello,
  reply: PairingReply,
  ack: SealedEnvelope | null
): Promise<void> {
  const inviter = reply.inviter.deviceId === invitation.device.deviceId ? reply.inviter : invitation.device;
  try {
    if (!ack) throw new Error('Alındı yok.');
    const { plaintext } = await openEnvelope(newDevice, (claimed) => (claimed.deviceId === inviter.deviceId ? inviter : undefined), ack);
    const message = JSON.parse(bytesToUtf8(plaintext));
    if (message?.type !== 'pair-reveal-ack' || message.nonce !== hello.nonce) throw new Error('Beklenmeyen alındı.');
  } catch {
    throw new PairingError("Kodu okutan cihaz doğrulanamadı. İki cihazda da Codeyzer Pass'in güncel olduğundan emin ol ve yeniden dene.");
  }
}

/**
 * Yeni cihazda gösterilecek güvenlik kodu. Taahhütlü eşleşmede (quantum) cevaptan sonra: iki tarafın anahtarlarına ve iki
 * rastgele değere bağlı (committedCode). Klasik eşleşmede bugünkü kod: bugünkü yönde QR okununca, ters yönde selamın
 * sayısıyla (H19).
 */
export async function joinerSafetyCode(
  identity: DeviceIdentity,
  invitation: PairingInvitation,
  hello?: PairingHello,
  reply?: PairingReply
): Promise<string> {
  const self = pairingSelfInfo(identity, invitation);
  if (invitation.quantum) {
    const opened = openedOf(hello, reply);
    return committedCode((reply as PairingReply).inviter, self, opened.random, opened.reveal);
  }
  return safetyCode(self, reply?.inviter ?? invitationParty(invitation), hello?.nonce);
}

/**
 * Ters yön, yeni cihaz: teklif seçildi (readAdvertisement), sahibine selam verilir: rastgele bir sayı ve QR'ın sırrını
 * bildiğinin kanıtı, ona mühürlü. Sayı teklif sahibinin anahtarı ilanında sabitlendikten sonra üretilir ve güvenlik
 * koduna girer: QR'ı gören biri telefonun göstereceği kodu önceden hesaplayıp ona uyan bir anahtar öğütemez (inceleme
 * bulgusu H19). Kod, cevap (openPairingHelloReply) doğrulanmadan gösterilmez.
 */
export async function createPairingHello(newDevice: DeviceIdentity, invitation: PairingInvitation): Promise<PairingHello> {
  const nonce = bytesToBase64Url(randomBytes(NONCE_BYTES));
  const { keys, digest } = offeredKeys(newDevice, invitation);
  // Anahtarlar değiş tokuş ediliyorsa rastgele değerin taahhüdü: değer, karşının değeri gelene kadar bu cihazda kalır
  let commitment: PairingHello['commitment'];
  if (invitation.quantum) {
    const reveal = bytesToBase64Url(randomBytes(COMMIT_RANDOM_BYTES));
    const digestText = digest && bytesToBase64Url(digest);
    commitment = { reveal, commit: await commitmentOf(invitation.device.deviceId, newDevice.deviceId, nonce, digestText, reveal) };
  }
  const proof = await hmacSha256(
    base64UrlToBytes(invitation.secret),
    helloData(invitation.device.deviceId, newDevice.deviceId, nonce, digest, commitment?.commit)
  );
  const message = { type: 'pair-hello', nonce, proof: bytesToBase64Url(proof), ...keys, ...(commitment && { commit: commitment.commit }) };
  const envelope = await sealEnvelope(newDevice, invitation.device, utf8ToBytes(JSON.stringify(message)));
  return commitment ? { envelope, nonce, commitment } : { envelope, nonce };
}

/**
 * Selamın cevabını doğrular: teklif sahibinin anahtarıyla mühürlenmiş olmalı ve selamın sayısını taşımalı. Cevap yoksa
 * (null) ya da doğrulanmazsa PairingError: yeni cihaz güvenlik kodunu göstermez (sayıyı almayan cihaz kodu gösteremez).
 * Anahtarlar değiş tokuş ediliyorsa (quantum) cevap teklif sahibinin anahtarlarını QR'ın sırrıyla kanıtlı taşımalı; QR
 * onun özetini taşıyorsa (bugünkü yön) anahtarlar özete uymalı: uymayan ya da eksik anahtar reddedilir. Teklif sahibinin
 * bu eşleşmedeki bilgisini döner (doğrulanan anahtarlarıyla).
 */
export async function openPairingHelloReply(
  newDevice: DeviceIdentity,
  invitation: PairingInvitation,
  hello: PairingHello,
  reply: SealedEnvelope | null
): Promise<PairingReply> {
  const inviter = invitation.device;
  let message: { type?: unknown; nonce?: unknown; proof?: unknown; random?: unknown; algKeys?: unknown } | null = null;
  try {
    if (reply) {
      const { plaintext } = await openEnvelope(
        newDevice,
        (claimed) => (claimed.deviceId === inviter.deviceId ? inviter : undefined),
        reply
      );
      message = JSON.parse(bytesToUtf8(plaintext));
    }
  } catch {
    message = null;
  }
  const unverified = () =>
    new PairingError("Kodu okutan cihaz doğrulanamadı. İki cihazda da Codeyzer Pass'in güncel olduğundan emin ol ve yeniden dene.");
  if (message?.type !== 'pair-hello-reply' || message.nonce !== hello.nonce) {
    throw unverified();
  }
  if (!invitation.quantum) return { inviter };
  let keys: QuantumKeys;
  let proof: Uint8Array;
  const random = message.random;
  try {
    keys = readKeys(message);
    if (typeof message.proof !== 'string') throw new Error('Kanıt yok.');
    proof = base64UrlToBytes(message.proof);
    // Taahhütlü eşleşme: cevap kasası açık cihazın rastgele değerini taşımalı
    if (!hello.commitment || typeof random !== 'string' || base64UrlToBytes(random).length !== COMMIT_RANDOM_BYTES) throw new Error('Değer yok.');
  } catch {
    throw unverified();
  }
  const digest = await keysDigest(keys);
  const data = helloReplyData(inviter.deviceId, newDevice.deviceId, hello.nonce, digest, { commit: hello.commitment.commit, random });
  if (!(await hmacSha256Verify(base64UrlToBytes(invitation.secret), proof, data))) {
    throw unverified();
  }
  // QR'daki özet teklif sahibinin anahtarlarını sabitler: uymayan (ya da düşürülmüş, anahtarsız) cevap reddedilir
  if (invitation.keyDigest !== undefined && (digest === undefined || bytesToBase64Url(digest) !== invitation.keyDigest)) {
    throw new PairingFaultError('Eşleştirme kodundaki cihaz bilgisi doğrulanamadı.');
  }
  const info = withKeys(inviter, keys);
  if (!(await DeviceIdentity.verifyPublicInfo(info, newDevice.algorithms))) {
    throw unverified();
  }
  // Cevap ilk açılırken anahtarlar bilinmiyordu: imzası şimdi onlarla denetlenir (S23)
  if (!reply || !(await signedBy(newDevice, info, reply))) {
    throw unverified();
  }
  return { inviter: info, random };
}

/**
 * Yeni cihazın bu eşleşmedeki bilgisi (güvenlik kodu için): anahtarlar değiş tokuş ediliyorsa (quantum) onlarla, değilse
 * klasik bilgi. Kasası açık cihazın karşılığı PairingSession.selfInfo.
 */
export function pairingSelfInfo(identity: DeviceIdentity, invitation: PairingInvitation): DevicePublicInfo {
  return invitation.quantum ? identity.listedInfo : identity.publicInfo;
}

/** QR'daki cihaz, güvenlik kodu için: QR anahtar özeti taşıyorsa onunla (anahtarların kendisi henüz bilinmeyebilir). */
export function invitationParty(invitation: PairingInvitation): PairingParty {
  return invitation.keyDigest === undefined ? invitation.device : { ...invitation.device, keyDigest: invitation.keyDigest };
}

/** mDNS'te görülen TXT kaydının, okunan QR'ın sahibine ait olup olmadığını söyler. */
export async function matchesPairingAdvertisement(
  invitation: PairingInvitation,
  txt: Record<string, string>
): Promise<boolean> {
  if (!txt || txt.v !== '1' || typeof txt.p !== 'string') return false;
  return txt.p === (await pairingTag(base64UrlToBytes(invitation.secret)));
}

/**
 * İki ekranda gösterilecek 6 haneli güvenlik kodu; iki cihaz da aynı kodu göstermelidir. Ters yönde selamın sayısı da
 * özete girer (nonce): 6 hane (20 bit) saniyeler içinde öğütülebilir, sayı ise iki anahtar da sabitlendikten sonra gelir.
 * Sayı verilmezse kod bugünkü yönün kodudur, değişmez. Kuantuma dayanıklı anahtarlar değiş tokuş edildiyse (taraflardan
 * birinin anahtarları ya da QR'daki özeti verildiyse) iki tarafın anahtar özeti de girer.
 */
export async function safetyCode(a: PairingParty, b: PairingParty, nonce?: string): Promise<string> {
  const [first, second] = [a, b].sort((x, y) => (x.deviceId < y.deviceId ? -1 : 1));
  const parts = [
    CONTEXT,
    'safety',
    first.deviceId,
    first.ecdhPublicKey,
    first.signingPublicKey,
    second.deviceId,
    second.ecdhPublicKey,
    second.signingPublicKey,
  ];
  // Kuantuma dayanıklı anahtarlar değiş tokuş edildiyse iki tarafın anahtar özeti de girer: QR'ı görmüş biri anahtarları
  // değiştirir ya da düşürürse (siler) iki ekrandaki kod ayrılır. Anahtarsız eşleşmenin kodu değişmez.
  const keys = [await partyDigest(first), await partyDigest(second)];
  const tail = keys.every((key) => key === undefined) ? [] : ['keys', ...keys.map((key) => key ?? '')];
  const all = tail.length > 0 ? [...parts, nonce ?? null, ...tail] : nonce === undefined ? parts : [...parts, nonce];
  const digest = await sha256(utf8ToBytes(canonicalJson(all)));
  const value = ((digest[0] << 16) | (digest[1] << 8) | digest[2]) % 1_000_000;
  return String(value).padStart(6, '0');
}

/**
 * QR'ın içeriği, sadece rakam: QR rakamları en sıkı kipte yazar (3 rakam 10 bit), kod seyrek olur ve odağı zayıf kameralar
 * da okur (eski JSON biçiminde 81 modüldü, bu biçimde 45–49). Bayt dizisi tek bir büyük sayıya çevrilir. Cihaz kimliği
 * anahtarlardan türediği için taşınmaz, anahtarlar sıkıştırılmış noktadır. Baytlar: biçim (2: kasası açık cihaz, 3: yeni
 * cihaz), ECDH anahtarı (33), imza anahtarı (33), sır (32), son geçerlilik (saniye, 4), platform (1; üst biti
 * KEY_DIGEST_FLAG), anahtar özeti (32, yalnız bit varsa), ad (UTF-8, kalanı).
 */
function encodeCode(format: number, device: DevicePublicInfo, secret: Uint8Array, expiresAt: number, keyDigest?: Uint8Array): string {
  const seconds = new Uint8Array(4);
  new DataView(seconds.buffer).setUint32(0, expiresAt / 1000);
  const platform = QR_PLATFORMS.indexOf(device.platform) | (keyDigest ? KEY_DIGEST_FLAG : 0);
  const bytes = concatBytes(
    Uint8Array.of(format),
    deviceBytes(device),
    secret,
    seconds,
    Uint8Array.of(platform),
    keyDigest ?? new Uint8Array(0),
    utf8ToBytes(device.name)
  );
  return BigInt('0x' + bytesToHex(bytes)).toString(10);
}

async function decodeCode(qr: string): Promise<{ format: number; invitation: PairingInvitation }> {
  if (typeof qr !== 'string') throw new Error();
  // Yapıştırılan kod satırlara bölünmüş olabilir
  const digits = qr.replace(/\s+/g, '');
  if (!/^[1-9]\d*$/.test(digits) || digits.length > MAX_QR_DIGITS) throw new Error();
  const hex = BigInt(digits).toString(16);
  const bytes = hexToBytes(hex.length % 2 ? '0' + hex : hex);
  const format = bytes[0];
  if (format !== QR_FORMAT && format !== JOINER_QR_FORMAT) throw new Error();
  let offset = 1;
  const take = (length: number): Uint8Array => {
    if (offset + length > bytes.length) throw new Error();
    return bytes.subarray(offset, (offset += length));
  };
  const keys = take(POINT_BYTES * 2);
  const secret = take(SECRET_BYTES);
  const seconds = new DataView(take(4).slice().buffer).getUint32(0);
  const platformByte = take(1)[0];
  const platform = QR_PLATFORMS[platformByte & ~KEY_DIGEST_FLAG];
  if (!platform) throw new Error();
  const keyDigest = platformByte & KEY_DIGEST_FLAG ? bytesToBase64Url(take(KEY_DIGEST_BYTES)) : undefined;
  const invitation: PairingInvitation = {
    v: 1,
    device: await deviceFromBytes(keys, platform, bytes.subarray(offset)),
    secret: bytesToBase64Url(secret),
    expiresAt: seconds * 1000,
  };
  return { format, invitation: keyDigest === undefined ? invitation : { ...invitation, keyDigest, quantum: true } };
}

/** Cihazın iki açık anahtarı, sıkıştırılmış nokta olarak (66 bayt). */
function deviceBytes(device: DevicePublicInfo): Uint8Array {
  return concatBytes(
    compressP256Point(base64UrlToBytes(device.ecdhPublicKey)),
    compressP256Point(base64UrlToBytes(device.signingPublicKey))
  );
}

async function deviceFromBytes(keys: Uint8Array, platform: DevicePlatform, name: Uint8Array): Promise<DevicePublicInfo> {
  const ecdhPublicKey = decompressP256Point(keys.subarray(0, POINT_BYTES));
  const signingPublicKey = decompressP256Point(keys.subarray(POINT_BYTES, POINT_BYTES * 2));
  return {
    deviceId: await DeviceIdentity.computeDeviceId(ecdhPublicKey, signingPublicKey),
    name: new TextDecoder('utf-8', { fatal: true }).decode(name),
    platform,
    ecdhPublicKey: bytesToBase64Url(ecdhPublicKey),
    signingPublicKey: bytesToBase64Url(signingPublicKey),
  };
}

/** Ters yön: kasası açık cihazın açık bilgisi, QR'daki sırdan türeyen anahtarla şifreli, TXT parçaları (o0, o1, ...). */
async function sealOffer(secret: Uint8Array, device: DevicePublicInfo): Promise<Record<string, string>> {
  const plaintext = concatBytes(deviceBytes(device), Uint8Array.of(QR_PLATFORMS.indexOf(device.platform)), utf8ToBytes(device.name));
  const { iv, ciphertext } = await aesGcmEncrypt(await offerKey(secret), plaintext, OFFER_CONTEXT);
  const encoded = bytesToBase64Url(concatBytes(iv, ciphertext));
  const txt: Record<string, string> = {};
  for (let index = 0; index * OFFER_CHUNK < encoded.length && index < MAX_OFFER_CHUNKS; index++) {
    txt[`o${index}`] = encoded.slice(index * OFFER_CHUNK, (index + 1) * OFFER_CHUNK);
  }
  return txt;
}

/** sealOffer'ın tersi; sır uymuyorsa, parça eksikse ya da veri değiştirildiyse yok. */
async function openOffer(secret: Uint8Array, txt: Record<string, string>): Promise<DevicePublicInfo | undefined> {
  let encoded = '';
  for (let index = 0; index < MAX_OFFER_CHUNKS && typeof txt[`o${index}`] === 'string'; index++) encoded += txt[`o${index}`];
  try {
    const bytes = base64UrlToBytes(encoded);
    const plaintext = await aesGcmDecrypt(
      await offerKey(secret),
      { iv: bytes.subarray(0, OFFER_IV_BYTES), ciphertext: bytes.subarray(OFFER_IV_BYTES) },
      OFFER_CONTEXT
    );
    const platform = QR_PLATFORMS[plaintext[POINT_BYTES * 2]];
    if (!platform) return undefined;
    const device = await deviceFromBytes(plaintext.subarray(0, POINT_BYTES * 2), platform, plaintext.subarray(POINT_BYTES * 2 + 1));
    return (await DeviceIdentity.verifyPublicInfo(device)) ? device : undefined;
  } catch {
    return undefined;
  }
}

async function offerKey(secret: Uint8Array): Promise<CryptoKey> {
  return importAesKey(await hkdfSha256(secret, new Uint8Array(0), OFFER_CONTEXT, 32));
}

async function pairingTag(secret: Uint8Array): Promise<string> {
  const mac = await hmacSha256(secret, utf8ToBytes(canonicalJson([CONTEXT, 'tag'])));
  return bytesToBase64Url(mac.subarray(0, TAG_BYTES));
}

/**
 * Taahhütlü güvenlik kodu (AGENTS.md 3.14 › Eşleştirme): iki tarafın klasik anahtarları ve kuantuma dayanıklı anahtarlarının
 * özeti (rolüyle: önce kasası açık cihaz), kasası açık cihazın rastgele değeri ve yeni cihazın taahhüt edip sonra açtığı
 * değer. 6 hane, SHA-256'nın ilk 6 baytından.
 */
export async function committedCode(inviter: PairingParty, joiner: PairingParty, inviterRandom: string, joinerRandom: string): Promise<string> {
  const party = async (device: PairingParty) => [device.deviceId, device.ecdhPublicKey, device.signingPublicKey, (await partyDigest(device)) ?? ''];
  const digest = await sha256(
    utf8ToBytes(canonicalJson([CONTEXT, 'safety-commit', ...(await party(inviter)), ...(await party(joiner)), inviterRandom, joinerRandom]))
  );
  // İlk 6 bayt (48 bit, sayı olarak tam): 10^6'ya bölümden kalanın sapması 10^-8'in altında
  const value = digest.subarray(0, 6).reduce((total, byte) => total * 256 + byte, 0);
  return String(value % 1_000_000).padStart(6, '0');
}

/** Yeni cihazın rastgele değerinin taahhüdü: SHA-256(iki cihaz, selamın sayısı, yeni cihazın anahtar özeti, değer). */
async function commitmentOf(inviterId: string, joinerId: string, nonce: string, keyDigest: string | undefined, reveal: string): Promise<string> {
  return bytesToBase64Url(await sha256(utf8ToBytes(canonicalJson([CONTEXT, 'commit', inviterId, joinerId, nonce, keyDigest ?? '', reveal]))));
}

/** Taahhütlü eşleşmenin açılmış değerleri (selamın sayısı, taahhüt, kasası açık cihazın ve yeni cihazın değeri). */
interface OpenedCommitment {
  nonce: string;
  commit: string;
  random: string;
  reveal: string;
}

function openedOf(hello: PairingHello | undefined, reply: PairingReply | undefined): OpenedCommitment {
  if (!hello?.commitment || reply?.random === undefined) throw new PairingFaultError('Eşleştirme isteği beklenen sırada gelmedi.');
  return { nonce: hello.nonce, commit: hello.commitment.commit, random: reply.random, reveal: hello.commitment.reveal };
}

/** Açmanın kanıtladığı veri. */
const revealData = (inviterId: string, joinerId: string, opened: OpenedCommitment): Uint8Array =>
  utf8ToBytes(canonicalJson([CONTEXT, 'reveal', inviterId, joinerId, opened.nonce, opened.commit, opened.random, opened.reveal]));

/** Taahhütlü eşleşmede isteğin kanıtladığı veri: anahtar özeti, taahhüt ve iki değer. */
const requestData = (inviterId: string, joinerId: string, opened: OpenedCommitment, keyDigest?: Uint8Array): Uint8Array =>
  utf8ToBytes(
    canonicalJson([
      CONTEXT,
      'proof-commit',
      inviterId,
      joinerId,
      opened.nonce,
      keyDigest ? bytesToBase64Url(keyDigest) : '',
      opened.commit,
      opened.random,
      opened.reveal,
    ])
  );

/**
 * İsteğin kanıtladığı veri; ters yönde selamın sayısıyla (bugünkü yönün kanıtı değişmez). Yeni cihaz kuantuma dayanıklı
 * anahtarlarını veriyorsa onların özetiyle: anahtarlar QR'ın sırrıyla kanıtlıdır, yolda değiştirilemez, silinemez.
 */
const proofData = (inviterId: string, joinerId: string, nonce?: string, keyDigest?: Uint8Array): Uint8Array => {
  const parts = [CONTEXT, 'proof', inviterId, joinerId];
  if (keyDigest) return utf8ToBytes(canonicalJson([...parts, nonce ?? null, 'keys', bytesToBase64Url(keyDigest)]));
  return utf8ToBytes(canonicalJson(nonce === undefined ? parts : [...parts, nonce]));
};

/**
 * Selamın kanıtladığı veri: isteğinkinden ayrı bağlam, selam istek yerine geçemez. Anahtar özeti isteğinki gibi;
 * taahhütlü selamda taahhüt de (yeni cihaz anahtarsızsa özet boş).
 */
const helloData = (inviterId: string, joinerId: string, nonce: string, keyDigest?: Uint8Array, commit?: string): Uint8Array => {
  const parts = [CONTEXT, 'hello', inviterId, joinerId, nonce];
  const digest = keyDigest ? bytesToBase64Url(keyDigest) : undefined;
  if (commit !== undefined) return utf8ToBytes(canonicalJson([...parts, 'keys', digest ?? '', 'commit', commit]));
  return utf8ToBytes(canonicalJson(digest ? [...parts, 'keys', digest] : parts));
};

/**
 * Selamın cevabının kanıtladığı veri: kasası açık cihazın anahtar özeti (anahtarı yoksa boş); taahhütlü eşleşmede taahhüt ve
 * bu cihazın rastgele değeri de.
 */
const helloReplyData = (
  inviterId: string,
  joinerId: string,
  nonce: string,
  keyDigest?: Uint8Array,
  committed?: { commit: string; random: string }
): Uint8Array => {
  const parts = [CONTEXT, 'hello-reply', inviterId, joinerId, nonce, keyDigest ? bytesToBase64Url(keyDigest) : ''];
  return utf8ToBytes(canonicalJson(committed ? [...parts, 'commit', committed.commit, committed.random] : parts));
};

/** Cihazın kuantuma dayanıklı açık anahtarları (olanlar). */
const keysOf = (identity: DeviceIdentity): QuantumKeys => (identity.algKeys ? { algKeys: identity.algKeys } : {});

/** Yeni cihazın iletilerinde verdiği anahtarlar: yalnız anahtarlar değiş tokuş ediliyorsa (quantum). */
const offeredKeys = (identity: DeviceIdentity, invitation: PairingInvitation): { keys: QuantumKeys; digest?: Uint8Array } =>
  invitation.quantum ? { keys: keysOf(identity), digest: identity.keyDigest } : { keys: {} };

const keysDigest = (keys: QuantumKeys): Promise<Uint8Array | undefined> => DeviceIdentity.keysDigest(keys.algKeys);

const withKeys = (device: DevicePublicInfo, keys: QuantumKeys): DevicePublicInfo => ({ ...device, ...keys });

/**
 * Zarf, eşleşmede doğrulanan anahtarlarla imzalı mı (inceleme bulgusu S23). Eşleştirme iletisi ilk açılırken gönderenin
 * anahtarları bilinmez (iletinin içinde gelir): zarfın imza döngüsü boş geçiyordu, iletiler imzalı ama imza korumuyordu.
 * Anahtarlar QR'daki özetle ya da QR'ın sırrıyla doğrulandıktan sonra zarf onlarla yeniden açılır: bu cihazın
 * doğrulayabildiği her algoritmanın imzası şarttır (mektuptaki kural; imzalanan metin gönderenin anahtarlarını içermez,
 * gönderen bugünkü gibi imzalar). QR'daki özetin sabitlediği anahtarın imzası, klasik anahtarı kırılmış ve QR'ı görmüş
 * birinin o cihaz adına ileti üretmesini önler. Yalnız sırla kanıtlanan anahtarı QR'ı gören kendisi seçebilir: ona karşı
 * güvenlik kodu korur. Anahtarsız (klasik) eşleşmede denetlenecek imza yoktur.
 */
async function signedBy(recipient: DeviceIdentity, sender: DevicePublicInfo, envelope: SealedEnvelope): Promise<boolean> {
  if (!sender.algKeys?.some((key) => recipient.canVerify(key.alg))) return true;
  try {
    await openEnvelope(recipient, (claimed) => (claimed.deviceId === sender.deviceId ? sender : undefined), envelope);
    return true;
  } catch {
    return false;
  }
}

/** Güvenlik koduna giren anahtar özeti: QR'dan gelen özet ya da anahtarların kendisinden; anahtarı yoksa yok. */
async function partyDigest(party: PairingParty): Promise<string | undefined> {
  if (party.keyDigest !== undefined) return party.keyDigest;
  const digest = await DeviceIdentity.keysDigest(party.algKeys);
  return digest && bytesToBase64Url(digest);
}

/** İletideki anahtarlar: yoksa ya da boşsa yok; varsa liste olmalı (biçimi ve boyutları cihaz bilgisiyle doğrulanır). */
function readKeys(message: { algKeys?: unknown }): QuantumKeys {
  const { algKeys } = message;
  if (algKeys === undefined) return {};
  if (!Array.isArray(algKeys)) throw new Error('Geçersiz anahtar.');
  return algKeys.length > 0 ? { algKeys: algKeys as AlgKey[] } : {};
}

/** İletideki taahhüt ya da değer: yoksa yok; varsa 32 baytlık base64url olmalı. */
function optionalRandom(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || base64UrlToBytes(value).length !== COMMIT_RANDOM_BYTES) throw new Error('Geçersiz değer.');
  return value;
}

function parseMessage(plaintext: Uint8Array): PairingMessage {
  try {
    const message = JSON.parse(bytesToUtf8(plaintext));
    if (typeof message?.proof !== 'string') throw new Error();
    if (message.type === 'pair-request') {
      const reveal = optionalRandom(message.reveal);
      return { type: 'pair-request', proof: base64UrlToBytes(message.proof), keys: readKeys(message), ...(reveal && { reveal }) };
    }
    if (message.type === 'pair-hello' && base64UrlToBytes(message.nonce).length === NONCE_BYTES) {
      const commit = optionalRandom(message.commit);
      return { type: 'pair-hello', nonce: message.nonce, proof: base64UrlToBytes(message.proof), keys: readKeys(message), ...(commit && { commit }) };
    }
    if (message.type === 'pair-reveal' && base64UrlToBytes(message.nonce).length === NONCE_BYTES) {
      const reveal = optionalRandom(message.reveal);
      if (reveal === undefined) throw new Error();
      return { type: 'pair-reveal', nonce: message.nonce, proof: base64UrlToBytes(message.proof), reveal };
    }
    throw new Error();
  } catch {
    throw new PairingFaultError('Eşleştirme isteği beklenen yapıda değil.');
  }
}
