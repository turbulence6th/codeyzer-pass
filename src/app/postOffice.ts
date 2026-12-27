import { counterOf, HybridLogicalClock } from '../core';
import type { SealedEnvelope } from '../core';
import type { CloudKind } from '../services/cloudPost/CloudPostService';
import type { StorageService } from '../services/storage/StorageService';

const MAX_OUTBOX_LETTERS = 200;
const MAX_OUTBOX_CHARS = 8 * 1024 * 1024;
const MAX_INBOX_LETTERS = 500;
const MAX_INBOX_CHARS = 16 * 1024 * 1024;
const MAX_REPLY_LETTERS = 200;
const MAX_REPLY_CHARS = 4 * 1024 * 1024;
/** Gelen kutusu okunduğundan beri yerel kodca değiştiyse yeniden okunup bu kadar denenir. */
const INBOX_ATTEMPTS = 5;
/**
 * Bulut kutusundan kaybolan mektup alıcıda sayılır ama bu kadar süre içinde alıcı onu bildiğini söylemezse (durum mektubu,
 * aynı ağda kısa özet) yeniden bırakılır (inceleme bulgusu H7): kutuyu silen biri teslimi durduramasın. Cihaz çıkarma
 * ya da yeni cihazın eklenmesini taşıyan mektup daha sık.
 */
export const RETRY_TAKEN_MS = 12 * 60 * 60 * 1000;
export const RETRY_TAKEN_REMOVAL_MS = 60 * 60 * 1000;

/** Bir eşe mühürlenmiş, henüz ulaştığı bilinmeyen mektup. */
export interface OutgoingLetter {
  envelope: SealedEnvelope;
  /** Mektuptaki kayıtların [kimlik, hlc] listesi ve işlem kimlikleri: eşin özetiyle karşılaştırmak için (zaten açık). */
  records: Array<[string, string]>;
  ops: string[];
  createdAt: number;
  /** Kilitli eşin gelen kutusuna bırakıldı: bir daha bırakılmaz, eş getirmek isterse yine verilir. */
  delivered?: boolean;
  /** Eşin bulut kutusuna da bırakıldı. */
  uploaded?: boolean;
  /** Hangi buluta: iCloud ya da Google Drive (eski mektuplarda yok: iCloud). */
  cloud?: CloudKind;
  /**
   * Bulut kutusundan kayboldu, alıcıda sayıldı (delivered): bu yalnız ipucudur, alıcı onaylamazsa yeniden bırakılır
   * (retryTaken; inceleme bulgusu H7). Yerel ağdan bırakılan ve eşin gelen kutusunda gördüğü mektupta yok: o onaylıdır.
   */
  takenAt?: number;
  /**
   * Alıcı mektubu kasası kilitliyken gelen kutusuna aldı, bulut kutusunda "alındı" diye işaretledi (POSTA_VE_BULUT.md 3.12 ›
   * Alındı işareti; 27 Aralık 2026): bu cihazın gördüğü an. delivered da doğrudur (gelen kutusunda: "Ulaştı · kasası açılınca
   * eklenecek"); kutuya bakılmaya devam edilir, mektup kutudan kaybolunca (alıcı işledi) alındı sayılır (takenAt). İşaret
   * imzalı değildir, yalnız göstergedir: sahte işaretli mektubu alıcı gelen kutusunda bulamaz, yeniden alır. Yalnız giden
   * kutusunda; zarfa girmez.
   */
  heldAt?: number;
  /**
   * Mektuptaki cihaz çıkarma işlemleri (inceleme bulgusu H7): eş bildiğini söyleyene kadar arayüzde görünür (InTransit),
   * kaybolursa daha sık yeniden bırakılır, giden kutusu taşınca düşmez.
   */
  removals?: string[];
  /**
   * Mektuptaki, bu cihazın başka bir cihazı kasaya ekleyen işlemleri (POSTA_VE_BULUT.md 3.8 › Yeni cihazın duyurusu; 25 Aralık
   * 2026): yeni cihazı diğerlerine yalnız onu ekleyen tanıtabilir. Eş bildiğini söyleyene kadar arayüzde görünür (InTransit),
   * çıkarma gibi taşmada düşmez, kaybolursa erken yeniden bırakılır. Yalnız bu cihazın giden kutusunda durur; zarfa girmez.
   */
  adds?: string[];
  /**
   * Mühürlendiği andaki geliş sırası sayacı (sync/arrival.ts; POSTA_VE_BULUT.md 3.8 › Ulaştığı bilinmiyor): içindekiler bu
   * cihazda en geç bu sırada saklanmıştı. Eşin bu cihazın en az bu sıradaki bir halini taşıdığı doğrudan bilinince (kısa
   * özetler aynı, eşin bildirdiği özet bu cihazın o anki özetiydi) mektup atılır (pruneArrived). Yalnız giden kutusunda;
   * zarfa girmez. Önceki sürümün mektubunda yok: o mektup bugünkü kurallarla (eşin özeti, tur) atılır.
   */
  seq?: number;
  /**
   * Geçişli bilgiyi taşıyan durum mektubu (POSTA_VE_BULUT.md 3.8 › Geçişli bilgi; postStatus): kayıt ve işlem taşımaz, eş başına
   * tektir (yenisi eskisinin yerine). Eşin özeti, sırası ve tur onu atmaz; eşin gelen kutusuna bırakılınca ya da bulut
   * kutusundan alınınca düşer. Göstergelerde sayılmaz. Önceki sürüm onu boş bir mektup sayar, ilk budamada atar.
   */
  status?: true;
}

/**
 * Gönderenin alıcının bulut kutusuna bakışı (SyncCoordinator.checkTaken; POSTA_VE_BULUT.md 3.12 › Alındı işareti): kutuda
 * hiç olmayanlar alınmıştır (gone; işaretli olduğu görülen de: alıcı işleyip sildi), "alındı" diye işaretlenip henüz öyle
 * sayılmayanlar gelen kutusundadır (held). Bekleyen ve zaten işaretli sayılan değişmez.
 */
export function takenFrom(letters: readonly OutgoingLetter[], box: { waiting: readonly string[]; held: readonly string[] }): { gone: string[]; held: string[] } {
  const waiting = new Set(box.waiting);
  const held = new Set(box.held);
  const result = { gone: [] as string[], held: [] as string[] };
  for (const letter of letters) {
    const id = letterId(letter.envelope);
    if (waiting.has(id)) continue;
    if (!held.has(id)) result.gone.push(id);
    else if (letter.heldAt === undefined) result.held.push(id);
  }
  return result;
}

/** Eşin `getir` isteğindeki bilgisi: elindeki kayıtlar, işlemler ve gelen kutusunda bekleyen mektuplar. */
export interface PeerKnowledge {
  records: Array<[string, string]>;
  ops: string[];
  have: string[];
}

/** Eşe giden yolda duran kayıtlar (kimlik → en yeni hlc); eş henüz açtığını bildirmedi. */
export interface InTransit {
  /** Kilitli eşin gelen kutusuna bırakıldı (yerel ağda, eş aldığını söyledi): kayıt o cihazda, kasası açılınca işlenir. */
  inbox: Record<string, string>;
  /**
   * Mektubu eşin bulut kutusundan kayboldu, eş henüz bildiğini söylemedi (OutgoingLetter.takenAt; 26 Aralık 2026); yoksa alan da
   * yok. Eşin kilitli olduğu bilinmez: kasası açık eş işleyip durum mektubu yollar. Göstergede "kasası açılınca güncellenecek"
   * sayılmaz, başka cihazlara gelen kutusu diye bildirilmez (reach.ts; POSTA_VE_BULUT.md 3.8 › Gelen kutusu); bu cihazdan çıkmış
   * sayılır (onlyHere), alıcı bildiğini söylemezse yeniden bırakılır (retryTaken).
   */
  taken?: Record<string, string>;
  /** Eşin bulut kutusunda (iCloud ya da Google Drive): eş internete çıkınca alır. */
  cloud: Partial<Record<CloudKind, Record<string, string>>>;
  /** Mektubu bu cihazın giden kutusunda, henüz bir yere bırakılmadı (aktarılan değişiklik de). */
  outbox: Record<string, string>;
  /** Eşin henüz bildiğini söylemediği cihaz çıkarma işlemleri (inceleme bulgusu H7); yoksa alan da yok. */
  removals?: number;
  /**
   * Bu cihazın yaptığı, mektubu henüz bu cihazdan çıkmamış cihaz ekleme işlemleri (yeni cihazın duyurusu; işlem kimlikleri,
   * sıralı); yoksa alan da yok. Eşin gelen ya da bulut kutusuna bırakılan sayılmaz: bu cihaz silinse de ulaşır (handedOver).
   */
  adds?: string[];
  /** Giden kutusunda bu eşe duran mektuplar (bırakılanlar dahil; eş bildiğini söyleyince çıkar); yoksa alan da yok. */
  letters?: number;
  /**
   * Bunlardan henüz bir yere bırakılmayanlar ve eşin bulut kutusunda duranlar; yoksa alan da yok. Kart da pencere gibi
   * gönderimleri sayar: başka cihazın aktarılan değişikliği ve cihaz listesi işlemleri kayıt sayısına girmez (kullanıcı,
   * 25 Aralık 2026: kart "gidecek değişiklik yok", pencere "1 gönderim" diyordu).
   */
  lettersHere?: number;
  lettersInCloud?: number;
}

/**
 * Giden kutusundaki mektubun üstünde açık duranlar (POSTA_VE_BULUT.md 3.8 › Mektuplar): zarfı yalnız alıcı açar, bu
 * cihaz da açamaz. Kayıtların kimliği ve sürümü zaten açıktır (eşin özetiyle karşılaştırmak için).
 */
export interface LetterLabel {
  /** Zarfın geçici açık anahtarı: mektubun kimliği. */
  id: string;
  createdAt: number;
  /**
   * Nerede: bu cihazda (here), eşin bulut kutusunda, kilitli eşin gelen kutusunda (inbox: yerel ağdan bırakıldı) ya da
   * buluttan alındı (taken: kutudan kayboldu, alıcıda sayılır; alıcı bildiğini söylemezse yeniden bırakılır).
   */
  where: 'here' | CloudKind | 'inbox' | 'taken';
  /** Mektuptaki kayıtların [kimlik, hlc] listesi. */
  records: Array<[string, string]>;
  /** Mektuptaki cihaz listesi işlemlerinin kimlikleri. */
  ops: string[];
}

export interface InboxLetter {
  envelope: SealedEnvelope;
  from: string;
  receivedAt: number;
  /**
   * Mektubun geldiği yol (isteğe bağlı; 26 Aralık 2026): kasa açılınca onarım buna göre karar verir (POSTA_VE_BULUT.md 3.8 ›
   * Zincir). Önceki sürümün ve yerel kodun (iPhone'un alıcısı, Android'in arka plan işi) yazdığı mektupta yok: koordinatör
   * yolu eşten türetir (SyncCoordinator.inboxRoute).
   */
  via?: 'lan' | CloudKind;
}

/** Gelen kutusundaki mektubun saklı yolu; bilinmeyen ya da bozuk değer yok sayılır. */
export function inboxVia(letter: Pick<InboxLetter, 'via'>): 'lan' | CloudKind | undefined {
  return letter.via === 'lan' || letter.via === 'icloud' || letter.via === 'drive' ? letter.via : undefined;
}

/** Eşin bulut kutusunda kalan ama artık izlenmeyen mektup: gönderen buluttan siler (kutu sonsuza dek büyümesin). */
export interface ExpiredLetter {
  id: string;
  cloud: CloudKind;
}

interface OutboxData {
  v: 1;
  peers: Record<string, OutgoingLetter[]>;
  /** Giden kutusu taşınca ya da eş listeden çıkınca düşen, eşin bulut kutusunda hâlâ duran mektuplar. */
  expired?: Record<string, ExpiredLetter[]>;
  /**
   * Mektupları kurulan son kendi değişikliğinin damgası (inceleme bulgusu S18): mektuplarla aynı yazmada ilerler. Kasa
   * açılınca bundan yeni kendi değişiklikleri (diske yazıldı, mühürlenmeden uygulama kapandı) yeniden mühürlenir. Önceki
   * sürüm bu alanı yazmaz; kutuyu değiştirirken korur (bilmediği alanla olduğu gibi yazar).
   */
  sealedThrough?: string;
}

interface InboxData {
  v: 1;
  letters: InboxLetter[];
}

const letterId = (envelope: SealedEnvelope): string => envelope.epk;

/** Damga verilenin aynısı ya da ondan yeni mi (bozuk ya da olmayan damga kapsamaz). */
function covers(have: string | undefined, hlc: string): boolean {
  if (have === undefined || HybridLogicalClock.nodeIdOf(have) === undefined) return false;
  return HybridLogicalClock.compare(have, hlc) >= 0;
}
/** Eski mektuplarda bulut yazmaz: o zaman yalnızca iCloud vardı. */
const cloudOf = (letter: OutgoingLetter): CloudKind => letter.cloud ?? 'icloud';

/**
 * Giden kutusundan atılan mektuplardan bulut kutusuna bırakılmış olanlar oradan da silinmek üzere işaretlenir: taşma, eşin
 * listeden çıkması ve eşin artık bildiği mektuplar (inceleme bulgusu S13: kutusuna hiç bakmayan eşin kutusunda, ör. iCloud
 * eşitlemesini kapatmış iPhone'da, sonsuza dek kalıyordu). Kutudan alındığı görülenler (takenAt) zaten orada yok; yerel
 * ağdan da bırakılan mektubun kopyası kutuda durabilir, o da silinir.
 */
function expire(expired: NonNullable<OutboxData['expired']>, peerId: string, letters: OutgoingLetter[]): void {
  const stale = letters
    .filter((letter) => letter.uploaded && letter.takenAt === undefined)
    .map((letter) => ({ id: letterId(letter.envelope), cloud: cloudOf(letter) }));
  if (stale.length > 0) expired[peerId] = [...(expired[peerId] ?? []), ...stale];
}

/** Eşin mektuplarından `keep`'e uymayanlar atılır, bulut kopyaları silinmek üzere işaretlenir (S13). */
function dropLetters(
  peers: OutboxData['peers'],
  expired: NonNullable<OutboxData['expired']>,
  peerId: string,
  keep: (letter: OutgoingLetter) => boolean
): OutgoingLetter[] {
  const letters = peers[peerId] ?? [];
  const remaining = letters.filter(keep);
  expire(expired, peerId, letters.filter((letter) => !remaining.includes(letter)));
  if (remaining.length > 0) peers[peerId] = remaining;
  else delete peers[peerId];
  return remaining;
}
const sizeOf = (envelope: SealedEnvelope): number => JSON.stringify(envelope).length;

/** Bırakılmış ya da alınmış durum mektuplarını atar (postStatus): kayıt taşımadıkları için onay beklemezler. */
function dropHandedStatus(peers: OutboxData['peers'], expired: NonNullable<OutboxData['expired']>, peerId: string): void {
  if ((peers[peerId] ?? []).some((letter) => letter.status && letter.delivered)) {
    dropLetters(peers, expired, peerId, (letter) => !(letter.status && letter.delivered));
  }
}

/** Göstergelerde sayılan mektup: durum mektubu değil, geçişli sıranın kapsamadığı (covered; sırasız mektup kapsanmaz). */
const shown = (letter: OutgoingLetter, covered: number | undefined): boolean =>
  !letter.status && !(covered !== undefined && counterOf(letter.seq) !== undefined && (letter.seq as number) <= covered);

/**
 * Mektubun bütün kayıtları, başka bir cihazın bildirdiğine göre eşin gelen kutusunda (aynı ya da daha yeni sürümüyle) bekliyor:
 * göstergede sayılmaz (inTransit). İşlem taşıyan (cihaz listesi) ve kayıtsız mektup sayılır.
 */
function inRelayedInbox(letter: OutgoingLetter, relayed: Readonly<Record<string, string>> | undefined): boolean {
  if (!relayed || letter.records.length === 0 || letter.ops.length > 0 || letter.removals?.length || letter.adds?.length) return false;
  return letter.records.every(([id, hlc]) => {
    const have = Object.prototype.hasOwnProperty.call(relayed, id) ? relayed[id] : undefined;
    return have !== undefined && HybridLogicalClock.compare(have, hlc) >= 0;
  });
}

/** Bir eşe mühürlenen mektup (kutuya girerken). */
export type NewLetter = Pick<OutgoingLetter, 'envelope' | 'records' | 'ops' | 'removals' | 'adds' | 'seq'>;

/** Cihaz listesini değiştiren, eşe ulaşması beklenen mektup (çıkarma ya da yeni cihazın eklenmesi): taşmada düşmez, erken yeniden bırakılır. */
const carriesDevices = (letter: Pick<OutgoingLetter, 'removals' | 'adds'>): boolean => Boolean(letter.removals?.length || letter.adds?.length);

const EMPTY_OUTBOX = (): OutboxData => ({ v: 1, peers: {} });

function parseOutbox(raw: string | null): OutboxData {
  const value = parseJson<OutboxData>(raw);
  return value?.v === 1 && value.peers && typeof value.peers === 'object' ? value : EMPTY_OUTBOX();
}

function parseInbox(raw: string | null): InboxData {
  const value = parseJson<InboxData>(raw);
  return value?.v === 1 && Array.isArray(value.letters) ? value : { v: 1, letters: [] };
}

/** Bozuk kutu boş sayılır: içindekiler zaten mühürlü kopyalardır, kayıtlar etkileşimli turda yine gelir. */
function parseJson<T>(raw: string | null): T | undefined {
  if (raw === null) return undefined;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
}

/**
 * Giden ve gelen kutuları (sunucusuz mimari, bölüm 13). Mektuplar mühürlüdür: kutular kasa kilitliyken de okunup
 * yazılır, anahtar gerekmez. Her iki kutu da sınırlıdır; taşarsa en eski mektup düşer (giden kutusunda o eşle bir
 * sonraki etkileşimli tur farkı kapatır). Değişmeyen kutu yeniden yazılmaz. Kutular her bakışta depodan okunur: gelen
 * kutusunu iPhone'un ve Android'in yerel kodu da yazar (uygulama kapalıyken gelen mektuplar), giden kutusuna da yeniden
 * yüklenen sayfanın yolda kalan yazması düşebilir. Giden kutusu, depodaki metni değişmedikçe yeniden çözümlenmez. Gelen
 * kutusu karşılaştırarak yazılır (`replaceItem`): JS okuduktan sonra yerel kodun eklediği mektup ezilmez.
 */
export class PostOffice {
  private queue: Promise<unknown> = Promise.resolve();
  /** Giden kutusunun son okunan metni ve çözümlenmişi (okuyanlar değiştirmez). */
  private outbox?: { raw: string | null; data: OutboxData };
  /** Kasa bu cihazdan silindi (close): kutular bir daha yazılmaz. */
  private closed = false;

  constructor(
    private readonly storage: StorageService,
    private readonly outboxKey: string,
    private readonly inboxKey: string,
    private readonly now: () => number = Date.now
  ) {}

  /**
   * Kasa bu cihazdan siliniyor (KASA_VE_ANAHTARLAR.md 3.16): bu kutular bir daha yazılmaz. Silmeden önce başlayan ağ işi
   * (yavaş cevap veren eşle alışveriş) sonra bitse de silinen kutuyu yeniden yazamaz; gelen mektup alınmaz, gönderende kalır.
   * Sıradaki yazmalar bitene kadar beklenir: depo ondan sonra silinir.
   */
  async close(): Promise<void> {
    this.closed = true;
    await this.queue;
  }

  // --- Giden kutusu ---

  /**
   * Giden kutusu eş başına sınırlıdır; taşarsa en eski mektup düşer (o eşle bir sonraki etkileşimli tur farkı kapatır).
   * Düşen mektup eşin bulut kutusundaysa oradan da silinmek üzere işaretlenir: hiç bakmayan cihazın (kayıp telefon)
   * kutusu da sınırlı kalır.
   */
  post(peerId: string, letter: NewLetter): Promise<void> {
    return this.postMany([{ peerId, letter }]);
  }

  /** Bir değişikliğin bütün eşlere giden mektupları tek yazmayla girer. */
  /**
   * Yeni mektuplar giden kutusuna, eş başına sınırla (taşarsa en eskisi düşer). sealedThrough: mektupları kurulan kendi
   * değişikliğinin damgası (S18); mektup olmasa da (eş yok, değişiklik hepsine süzüldü) ilerler, geri gitmez.
   */
  postMany(entries: Array<{ peerId: string; letter: NewLetter }>, sealedThrough?: string): Promise<void> {
    if (entries.length === 0 && sealedThrough === undefined) return Promise.resolve();
    return this.updateOutbox((peers, expired, data) => {
      if (sealedThrough !== undefined && !covers(data.sealedThrough, sealedThrough)) data.sealedThrough = sealedThrough;
      for (const { peerId, letter } of entries) {
        const all = [...(peers[peerId] ?? []), { ...letter, createdAt: this.now() }];
        // Durum mektubu (eş başına tek, küçük) sınıra sayılmaz ve taşmada düşmez: gerçek mektubu düşürmesin, kendisi de
        // sessizce kaybolmasın (son gönderilenin izi seenKey'de: düşseydi geçişli bilgi bir sonraki değişikliğe kadar gitmezdi)
        const status = all.filter((item) => item.status);
        const letters = all.filter((item) => !item.status);
        let chars = letters.reduce((total, item) => total + sizeOf(item.envelope), 0);
        while (letters.length > MAX_OUTBOX_LETTERS || (letters.length > 1 && chars > MAX_OUTBOX_CHARS)) {
          // Cihaz çıkarma ya da yeni cihazın eklenmesini taşıyan mektup düşmez (inceleme bulgusu H7): en eski öteki düşer,
          // hepsi öyleyse en eskisi
          const index = Math.max(0, letters.findIndex((item) => !carriesDevices(item)));
          const [dropped] = letters.splice(index, 1) as [OutgoingLetter];
          chars -= sizeOf(dropped.envelope);
          expire(expired, peerId, [dropped]);
        }
        peers[peerId] = [...letters, ...status];
      }
    });
  }

  /**
   * Geçişli bilgiyi taşıyan durum mektubu (POSTA_VE_BULUT.md 3.8 › Geçişli bilgi): eşe ait önceki durum mektubunun yerine geçer
   * (bulut kutusundaki kopyası silinmek üzere işaretlenir). Yerel ağda `birak` ile, uzaktaysa bulut kutusundan gider.
   */
  postStatus(peerId: string, envelope: SealedEnvelope): Promise<void> {
    return this.updateOutbox((peers, expired) => {
      const letters = dropLetters(peers, expired, peerId, (letter) => !letter.status);
      peers[peerId] = [...letters, { envelope, records: [], ops: [], status: true, createdAt: this.now() }];
    });
  }

  /**
   * Durum mektupları atılır: bütün eşlerinki (kendini çıkarma: ayrılış mektubu geçişli bilgiyi kendisi taşır;
   * SyncCoordinator.leave) ya da verilen eşinki (aynı ağda tablo konuşuldu: bilgi tabloyla gitti). Yoksa yazılmaz.
   */
  async dropStatus(only?: string): Promise<void> {
    const { peers: current } = await this.readOutbox();
    const ids = only === undefined ? Object.keys(current) : [only];
    if (!ids.some((peerId) => current[peerId]?.some((letter) => letter.status))) return;
    return this.updateOutbox((peers, expired) => {
      for (const peerId of ids) {
        if (peers[peerId]?.some((letter) => letter.status)) dropLetters(peers, expired, peerId, (letter) => !letter.status);
      }
    });
  }

  /**
   * Eşin `getir` isteğine verilecek mektuplar (kısa özetsiz istek: telefonların arka plan alıcıları ve önceki sürüm). Eşin
   * zaten sahip olduğu kayıt ve işlemleri taşıyan mektuplar silinir; gelen kutusunda bekleyenler verilmez, bırakılmış sayılır
   * (inceleme bulgusu S12: istek eşin kendisinden, posta anahtarıyla; kısa özetli yoldaki gibi). Cevap boyutu sınırlıdır
   * (more: kalan var).
   */
  collect(peerId: string, knowledge: PeerKnowledge): Promise<{ letters: SealedEnvelope[]; more: boolean }> {
    const theirs = new Map(knowledge.records);
    const ops = new Set(knowledge.ops);
    const have = new Set(knowledge.have);
    const result = { letters: [] as SealedEnvelope[], more: false };
    return this.updateOutbox((peers, expired) => {
      const pending = dropLetters(peers, expired, peerId, (letter) => !isObsolete(letter, theirs, ops));
      let chars = 0;
      for (const letter of pending) {
        if (have.has(letterId(letter.envelope))) {
          letter.delivered = true;
          delete letter.takenAt;
          delete letter.heldAt;
          continue;
        }
        if (result.letters.length >= MAX_REPLY_LETTERS || (result.letters.length > 0 && chars + sizeOf(letter.envelope) > MAX_REPLY_CHARS)) {
          result.more = true;
          break;
        }
        chars += sizeOf(letter.envelope);
        result.letters.push(letter.envelope);
      }
      dropHandedStatus(peers, expired, peerId);
    }).then(() => result);
  }

  /**
   * Kısa yoklamaya verilecek mektuplar: eşe bırakıldığı bilinmeyen ve gelen kutusunda durmayanlar (cevap sınırlı; more: kalan
   * var). Eşin gelen kutusunda durduğunu söylediği mektuplar bırakıldı sayılır: istek eşin kendisinden (posta anahtarıyla).
   * Verilen mektup ancak eşin sonraki isteği onu gelen kutusunda gösterince bırakılmış sayılır (inceleme bulgusu H8):
   * kaydedilip yeniden gönderilen bir istek mektupları "bırakıldı" saydıramaz, onaylanmayan bir sonraki yoklamada yine verilir.
   */
  /**
   * Eşe bekleyen durum mektubu (postStatus; en çok bir), verilince atılır: kayıt taşımaz, onay beklemez (kısa özetler aynıyken
   * posta cevabıyla). Yoksa boş.
   */
  takeStatus(peerId: string): Promise<SealedEnvelope[]> {
    const taken: SealedEnvelope[] = [];
    return this.updateOutbox((peers, expired) => {
      const letters = peers[peerId] ?? [];
      if (!letters.some((letter) => letter.status && !letter.delivered)) return;
      taken.push(...letters.filter((letter) => letter.status && !letter.delivered).map((letter) => letter.envelope));
      dropLetters(peers, expired, peerId, (letter) => !letter.status);
    }).then(() => taken);
  }

  collectUndelivered(peerId: string, have: string[]): Promise<{ letters: SealedEnvelope[]; more: boolean }> {
    const held = new Set(have);
    const result = { letters: [] as SealedEnvelope[], more: false };
    return this.updateOutbox((peers, expired) => {
      let chars = 0;
      for (const letter of peers[peerId] ?? []) {
        if (held.has(letterId(letter.envelope))) {
          letter.delivered = true;
          delete letter.takenAt;
          delete letter.heldAt;
          continue;
        }
        if (letter.delivered) continue;
        if (result.letters.length >= MAX_REPLY_LETTERS || (result.letters.length > 0 && chars + sizeOf(letter.envelope) > MAX_REPLY_CHARS)) {
          result.more = true;
          continue;
        }
        chars += sizeOf(letter.envelope);
        result.letters.push(letter.envelope);
      }
      dropHandedStatus(peers, expired, peerId);
    }).then(() => result);
  }

  /**
   * Mektup bu cihazdan çıktı mı: eşin gelen kutusuna (yerel ağ) ya da bulut kutusuna bırakıldı, ya da artık giden kutusunda
   * yok (eş bildiğini söyledi). Kendini çıkarmanın beklemesi buna bakar.
   */
  async handedOver(peerId: string, id: string): Promise<boolean> {
    const { peers } = await this.readOutbox();
    const letter = (peers[peerId] ?? []).find((item) => letterId(item.envelope) === id);
    return !letter || letter.delivered === true || letter.uploaded === true;
  }

  async undelivered(peerId: string): Promise<OutgoingLetter[]> {
    const { peers } = await this.readOutbox();
    return (peers[peerId] ?? []).filter((letter) => !letter.delivered);
  }

  /**
   * Bu eşe giden mektuplardaki cihaz çıkarmaları: eş onları bildiğini söyleyene kadar giden kutusunda kalırlar. Sonraki her
   * mektup bunları yeniden taşır (inceleme bulgusu S10): bulut kutusundan çıkarma mektubu silinse de eş, sonraki mektupla
   * çıkarmayı öğrenir ve çıkarılan cihaza aktarmaz.
   */
  async pendingRemovals(peerId: string): Promise<string[]> {
    const { peers } = await this.readOutbox();
    return [...new Set((peers[peerId] ?? []).flatMap((letter) => letter.removals ?? []))];
  }

  /**
   * Eşlerin gelen ya da bulut kutusuna bırakılmış, eşin henüz bildiğini söylemediği ekleme işlemleri (eş → işlem kimlikleri): bu
   * cihaz silinse de ulaşırlar. Ayrılış mektubu bunu eklenen cihaza söyler (introduced; POSTA_VE_BULUT.md 3.8 › Yeni cihazın
   * duyurusu).
   */
  async handedAdds(): Promise<Record<string, string[]>> {
    const { peers } = await this.readOutbox();
    const result: Record<string, string[]> = {};
    for (const [peerId, letters] of Object.entries(peers)) {
      const adds = [...new Set(letters.filter((letter) => letter.delivered || letter.uploaded).flatMap((letter) => letter.adds ?? []))];
      if (adds.length > 0) result[peerId] = adds;
    }
    return result;
  }

  /** Bırakılmamış mektubu olan eşler: aynı ağdaysa beklemeden onlarla eşitlenir. */
  async waitingPeers(): Promise<string[]> {
    const { peers } = await this.readOutbox();
    return Object.entries(peers)
      .filter(([, letters]) => letters.some((letter) => !letter.delivered))
      .map(([peerId]) => peerId);
  }

  /** Bu eşe giden mektupların üstündekiler, kutudaki sırayla (eskiden yeniye); zarf verilmez. Durum mektubu yok (postStatus). */
  async lettersFor(peerId: string): Promise<LetterLabel[]> {
    const { peers } = await this.readOutbox();
    return (peers[peerId] ?? []).filter((letter) => !letter.status).map((letter) => ({
      id: letterId(letter.envelope),
      createdAt: letter.createdAt,
      where: letter.delivered ? (letter.takenAt === undefined ? 'inbox' : 'taken') : letter.uploaded ? cloudOf(letter) : 'here',
      records: letter.records.map(([id, hlc]): [string, string] => [id, hlc]),
      ops: [...letter.ops],
    }));
  }

  /** Bulut kutusuna henüz bırakılmamış mektuplar. */
  async notUploaded(peerId: string): Promise<OutgoingLetter[]> {
    const { peers } = await this.readOutbox();
    return (peers[peerId] ?? []).filter((letter) => !letter.uploaded);
  }

  /**
   * Bu bulutun kutusuna bırakılmış, alındığı henüz bilinmeyen mektuplar ve alıcının "alındı" diye işaretledikleri (heldAt:
   * kutudan kaybolunca alındı sayılırlar).
   */
  async inCloud(peerId: string, cloud: CloudKind): Promise<OutgoingLetter[]> {
    const { peers } = await this.readOutbox();
    return (peers[peerId] ?? []).filter(
      (letter) => letter.uploaded && (!letter.delivered || letter.heldAt !== undefined) && cloudOf(letter) === cloud
    );
  }

  markUploaded(peerId: string, ids: string[], cloud: CloudKind): Promise<void> {
    const uploaded = new Set(ids);
    return this.updateOutbox((peers) => {
      peers[peerId]?.forEach((letter) => {
        if (!uploaded.has(letterId(letter.envelope))) return;
        letter.uploaded = true;
        letter.cloud = cloud;
      });
    });
  }

  /** Eş mektupları gelen kutusuna aldığını söyledi (yerel ağda `birak`'ın cevabı, posta anahtarıyla doğrulanmış). */
  markDelivered(peerId: string, ids: string[]): Promise<void> {
    const delivered = new Set(ids);
    return this.updateOutbox((peers, expired) => {
      peers[peerId]?.forEach((letter) => {
        if (!delivered.has(letterId(letter.envelope))) return;
        letter.delivered = true;
        delete letter.takenAt;
        delete letter.heldAt;
      });
      dropHandedStatus(peers, expired, peerId);
    });
  }

  /**
   * Mektuplar eşin bulut kutusundan kayboldu: alıcının aldığı sayılır ama bu yalnız ipucudur (inceleme bulgusu H7). Kutuya
   * erişen biri de silebilir; alıcı bildiğini söylemezse retryTaken onları yeniden bıraktırır.
   */
  markTaken(peerId: string, ids: string[]): Promise<void> {
    const taken = new Set(ids);
    return this.updateOutbox((peers, expired) => {
      peers[peerId]?.forEach((letter) => {
        if (!taken.has(letterId(letter.envelope)) || (letter.delivered && letter.heldAt === undefined)) return;
        letter.delivered = true;
        letter.takenAt = this.now();
        delete letter.heldAt;
      });
      dropHandedStatus(peers, expired, peerId);
    });
  }

  /**
   * Alıcı mektupları kasası kilitliyken gelen kutusuna aldı, bulut kutusunda "alındı" diye işaretledi (POSTA_VE_BULUT.md 3.12 ›
   * Alındı işareti): gelen kutusunda sayılır (yerel ağdaki `have` gibi, ama kutuya bakılmaya devam edilir). Yerel ağdan alındığı
   * söylenen ve kutudan kaybolduğu görülen mektuba dokunulmaz. Yalnız bulut kutusuna bırakılmış mektup.
   */
  markHeld(peerId: string, ids: string[]): Promise<void> {
    const held = new Set(ids);
    return this.updateOutbox((peers, expired) => {
      peers[peerId]?.forEach((letter) => {
        if (!held.has(letterId(letter.envelope)) || !letter.uploaded || letter.heldAt !== undefined || letter.delivered) return;
        letter.delivered = true;
        letter.heldAt = this.now();
      });
      dropHandedStatus(peers, expired, peerId);
    });
  }

  /**
   * Kutudan kaybolduğundan beri süresi geçen ve eşin hâlâ bildiğini söylemediği mektuplar (giden kutusunda duruyor) yeniden
   * bırakılmak üzere açılır: buluta yeniden yüklenir, aynı ağda yeniden verilir. Cihaz çıkarma ya da ekleme taşıyan daha erken. Açılan
   * mektup sayısı döner.
   */
  retryTaken(): Promise<number> {
    let reopened = 0;
    return this.updateOutbox((peers) => {
      for (const letters of Object.values(peers)) {
        for (const letter of letters) {
          if (letter.takenAt === undefined) continue;
          const wait = carriesDevices(letter) ? RETRY_TAKEN_REMOVAL_MS : RETRY_TAKEN_MS;
          if (this.now() - letter.takenAt < wait) continue;
          delete letter.takenAt;
          letter.delivered = false;
          letter.uploaded = false;
          reopened++;
        }
      }
    }).then(() => reopened);
  }

  /**
   * Her eş için yolda duran kayıtlar: gelen kutusuna ya da bulut kutusuna bırakılmış mektuplardakiler (eş henüz açmamış
   * olsa da değişiklik artık sadece bu cihazda değildir) ve henüz bırakılmamış mektuplardakiler.
   */
  /** Mektupları kurulan son kendi değişikliğinin damgası (S18); yazılmadıysa (önceki sürümün kutusu) ya da bozuksa yok. */
  async sealedThrough(): Promise<string | undefined> {
    const value = (await this.readOutbox()).sealedThrough;
    return typeof value === 'string' && HybridLogicalClock.nodeIdOf(value) !== undefined ? value : undefined;
  }

  /**
   * covered: eş başına geçişli sıra (seen.ts; POSTA_VE_BULUT.md 3.8 › Geçişli bilgi): sırası onun içindeki mektuplar eşe
   * ulaşmış sayılır, mektup sayılarında yok; kayıtların yeri yine bütün mektuplardan (teslim sürer, yalnız doğrudan bilgi budar;
   * reach.ts geçişli sırayı yerden önce sayar). Eklemeler ve çıkarmalar da bütün mektuplardan: onların uyarıları (duyurulmamış
   * yeni cihaz, kasayı silmeden önceki uyarı, ulaşmamış çıkarma) yalnız geçişli sırayla kalkmaz; mektup budanınca kalkar
   * (doğrudan bilgi ya da verisi doğrudan bilinen taşıyanın iddiası, pruneRelayed). Durum mektupları hiç sayılmaz.
   * relayed: eş başına başka cihazların bildirdiği gelen kutusu (seen.ts inboxFactsOf; 26 Aralık 2026): yalnız kayıt taşıyan
   * (işlemsiz) ve bütün kayıtları orada (aynı ya da daha yeni sürümüyle) bekleyen mektup sayılarda yok; kayıtların yeri, teslim
   * ve budama aynen.
   */
  async inTransit(
    covered: Readonly<Record<string, number>> = {},
    relayed: Readonly<Record<string, Readonly<Record<string, string>>>> = {}
  ): Promise<Record<string, InTransit>> {
    const { peers } = await this.readOutbox();
    const result: Record<string, InTransit> = {};
    for (const [peerId, all] of Object.entries(peers)) {
      // Kayıtların yeri bütün mektuplardan (doğrudan bilgi isteyenler: onlyHere bulutta bekleyeni görmeli); sayılar yalnız
      // göstergede sayılanlardan
      const carrying = all.filter((letter) => !letter.status);
      if (carrying.length === 0) continue;
      const letters = carrying.filter((letter) => shown(letter, covered[peerId]) && !inRelayedInbox(letter, relayed[peerId]));
      const transit: InTransit = { inbox: {}, cloud: {}, outbox: {} };
      const removals = new Set(carrying.flatMap((letter) => letter.removals ?? []));
      if (removals.size > 0) transit.removals = removals.size;
      // Eşin gelen ya da bulut kutusuna bırakılan ekleme, bu cihaz silinse de ulaşır (kendini çıkarmanın handedOver'ı gibi)
      const adds = new Set(carrying.filter((letter) => !letter.delivered && !letter.uploaded).flatMap((letter) => letter.adds ?? []));
      if (adds.size > 0) transit.adds = [...adds].sort();
      if (letters.length > 0) transit.letters = letters.length;
      const here = letters.filter((letter) => !letter.delivered && !letter.uploaded).length;
      const inCloud = letters.filter((letter) => !letter.delivered && letter.uploaded).length;
      if (here > 0) transit.lettersHere = here;
      if (inCloud > 0) transit.lettersInCloud = inCloud;
      for (const letter of carrying) {
        // Hem buluta hem gelen kutusuna bırakılan mektup o cihazdadır; bulut kutusundan alınan ayrı (işlendiği bilinmez)
        const box = letter.delivered
          ? letter.takenAt === undefined
            ? transit.inbox
            : (transit.taken ??= {})
          : letter.uploaded
            ? (transit.cloud[cloudOf(letter)] ??= {})
            : transit.outbox;
        for (const [id, hlc] of letter.records) {
          if (box[id] === undefined || HybridLogicalClock.compare(hlc, box[id]) > 0) box[id] = hlc;
        }
      }
      result[peerId] = transit;
    }
    return result;
  }

  /** Eşin özetine (durum mektubu) göre artık gerekmeyen mektuplar atılır. */
  prune(peerId: string, knowledge: { records: Array<[string, string]>; ops: string[] }): Promise<void> {
    const theirs = new Map(knowledge.records);
    const ops = new Set(knowledge.ops);
    return this.updateOutbox((peers, expired) => {
      dropLetters(peers, expired, peerId, (letter) => !isObsolete(letter, theirs, ops));
    });
  }

  /**
   * Eş bu cihazın geliş sırası seq olan bir halini taşıyor (doğrudan bilgi: kısa özetler aynı ya da eşin bildirdiği özet bu
   * cihazın o anki özetiydi): o sıradan önce mühürlenmiş mektupların hepsi eskidi. Sırası olmayan (önceki sürümün) mektuba
   * dokunulmaz.
   */
  pruneArrived(peerId: string, seq: number): Promise<void> {
    return this.updateOutbox((peers, expired) => {
      dropLetters(peers, expired, peerId, (letter) => !(counterOf(letter.seq) !== undefined && (letter.seq as number) <= seq));
    });
  }

  /**
   * Geçişli budama (Z2; POSTA_VE_BULUT.md 3.8 › Geçişli bilgi): taşıyan (verisi doğrudan bilinen eş; VaultApp.pruneVia) eşin bu
   * cihazın seq sıralı bir halini taşıdığını söyledi: pruneArrived gibi, sırası seq'i geçmeyen mektuplar atılır (yeni cihaz
   * ekleyen de: eklemeyi taşıyan biliyor, aktarır). Sırası olmayan (önceki sürümün, sayacı dolmuş) mektup kalır; onunla kalan
   * ekleme "henüz duyurulmadı"yı açık tutar, yalnız doğrudan bilgi kapatır.
   */
  pruneRelayed(peerId: string, seq: number): Promise<void> {
    return this.pruneArrived(peerId, seq);
  }

  /** Giden kutusundaki mektupların en büyük geliş sırası (sayacın alt sınırı; sync/arrival.ts); yoksa 0. */
  async maxSeq(): Promise<number> {
    const { peers } = await this.readOutbox();
    return Object.values(peers)
      .flat()
      .reduce((max, letter) => Math.max(max, counterOf(letter.seq) ?? 0), 0);
  }

  /** Etkileşimli tur bitti: tur başlamadan önce yazılmış mektupların hepsi ulaşmıştır. */
  clear(peerId: string, createdBefore: number): Promise<void> {
    return this.updateOutbox((peers, expired) => {
      // Durum mektubu turla eskimez: geçişli bilgiyi tur taşımaz (postStatus)
      dropLetters(peers, expired, peerId, (letter) => letter.status === true || letter.createdAt >= createdBefore);
    });
  }

  /** Artık güvenilmeyen eşlerin mektupları atılır; bulut kutularına bırakılanlar oradan da silinmek üzere işaretlenir. */
  keepOnly(peerIds: string[]): Promise<void> {
    const keep = new Set(peerIds);
    return this.updateOutbox((peers, expired) => {
      Object.keys(peers).forEach((peerId) => {
        if (keep.has(peerId)) return;
        expire(expired, peerId, peers[peerId]);
        delete peers[peerId];
      });
    });
  }

  /** Bu buluttan silinecek mektuplar (eş → mektup kimlikleri). */
  async expired(cloud: CloudKind): Promise<Record<string, string[]>> {
    const { expired = {} } = await this.readOutbox();
    const result: Record<string, string[]> = {};
    for (const [peerId, letters] of Object.entries(expired)) {
      const ids = letters.filter((letter) => letter.cloud === cloud).map((letter) => letter.id);
      if (ids.length > 0) result[peerId] = ids;
    }
    return result;
  }

  /**
   * Bu cihaz bulutla bağını kesti (Google Drive'ın bağlantısı): o buluttan silinecekler unutulur, belirteç olmadan
   * silinemezler (inceleme bulgusu S13). Kutularındaki mektupları eşler kendileri alıp siler; Drive'ı bırakan eş kendi
   * kutusunu siler.
   */
  forgetCloud(cloud: CloudKind): Promise<void> {
    return this.updateOutbox((_peers, expired) => {
      for (const [peerId, letters] of Object.entries(expired)) {
        const remaining = letters.filter((letter) => letter.cloud !== cloud);
        if (remaining.length > 0) expired[peerId] = remaining;
        else delete expired[peerId];
      }
    });
  }

  /** Buluttan silindi: işaret kalkar. */
  forgetExpired(peerId: string, ids: string[]): Promise<void> {
    const removed = new Set(ids);
    return this.updateOutbox((_peers, expired) => {
      const remaining = (expired[peerId] ?? []).filter((letter) => !removed.has(letter.id));
      if (remaining.length > 0) expired[peerId] = remaining;
      else delete expired[peerId];
    });
  }

  // --- Gelen kutusu ---

  /**
   * Kasa kilitliyken gelen mektuplar gelen kutusuna, sırayla. Kutu doluysa (500 mektup ya da 16 MB) mektup alınmaz, eskisi
   * de atılmaz (inceleme bulgusu H7): sahte zarflarla doldurulan kutu gerçek mektupları düşürmesin. Alınmayan mektup bulutta
   * ya da gönderenin giden kutusunda kalır, kasa açılıp kutu boşalınca gelir. Dönen: sırayla alınan mektup sayısı (zaten
   * kutuda olan da alınmış sayılır): ilk N alındı, gerisi alınmadı.
   */
  receive(envelopes: SealedEnvelope[], from: string, via?: 'lan' | CloudKind): Promise<number> {
    let taken = 0;
    return this.updateInbox((letters) => {
      // Kutu arada değiştiyse yeniden okunup baştan sayılır
      taken = 0;
      const known = new Set(letters.map((letter) => letterId(letter.envelope)));
      let chars = letters.reduce((total, letter) => total + sizeOf(letter.envelope), 0);
      for (const envelope of envelopes) {
        if (known.has(letterId(envelope))) {
          taken++;
          continue;
        }
        const size = sizeOf(envelope);
        if (letters.length >= MAX_INBOX_LETTERS || chars + size > MAX_INBOX_CHARS) break;
        known.add(letterId(envelope));
        letters.push({ envelope, from, receivedAt: this.now(), ...(via && { via }) });
        chars += size;
        taken++;
      }
    }).then(() => taken);
  }

  async inbox(): Promise<InboxLetter[]> {
    return (await this.readInbox()).letters;
  }

  async inboxIds(): Promise<string[]> {
    return (await this.inbox()).map((letter) => letterId(letter.envelope));
  }

  removeFromInbox(ids: string[]): Promise<void> {
    const removed = new Set(ids);
    return this.updateInbox((letters) => {
      const remaining = letters.filter((letter) => !removed.has(letterId(letter.envelope)));
      letters.splice(0, letters.length, ...remaining);
    });
  }

  // --- Depo ---

  private async loadOutbox(): Promise<{ raw: string | null; data: OutboxData }> {
    const raw = await this.storage.getItem(this.outboxKey);
    if (this.outbox?.raw !== raw) this.outbox = { raw, data: parseOutbox(raw) };
    return this.outbox;
  }

  private async readOutbox(): Promise<OutboxData> {
    return (await this.loadOutbox()).data;
  }

  private async readInbox(): Promise<InboxData> {
    return parseInbox(await this.storage.getItem(this.inboxKey));
  }

  /** Değişiklik okunmuşun bir kopyasında yapılır: yazma düşerse bellekteki hal depodakiyle aynı kalır. */
  /** Giden kutusu bu nesneden her yazılışta artar: bir işin kutuyu değiştirip değiştirmediği (ör. budama) buradan anlaşılır. */
  outboxRevision = 0;

  private updateOutbox(
    change: (peers: OutboxData['peers'], expired: NonNullable<OutboxData['expired']>, data: OutboxData) => void
  ): Promise<void> {
    return this.exclusive(async () => {
      if (this.closed) return;
      const current = await this.loadOutbox();
      const data = parseOutbox(current.raw);
      const expired = data.expired ?? {};
      change(data.peers, expired, data);
      if (Object.keys(expired).length > 0) data.expired = expired;
      else delete data.expired;
      const raw = JSON.stringify(data);
      const empty = Object.keys(data.peers).length === 0 && !data.expired && data.sealedThrough === undefined;
      if (raw === current.raw || (current.raw === null && empty)) return;
      await this.storage.setItem(this.outboxKey, raw);
      this.outbox = { raw, data };
      this.outboxRevision++;
    });
  }

  /**
   * Okunan kutu değiştirilip yazılır. Kutuyu yerel kod da yazar (iPhone'da otomatik doldurma uzantısı, iCloud bildirimi ve
   * arka plan yenilemesi; Android'de arka plan işi): okunduğundan beri değiştiyse yazılmaz, yeniden okunup denenir. Boş
   * kutu silinir.
   */
  private updateInbox(change: (letters: InboxLetter[]) => void): Promise<void> {
    return this.exclusive(async () => {
      if (this.closed) return;
      for (let attempt = 1; ; attempt++) {
        const raw = await this.storage.getItem(this.inboxKey);
        const data = parseInbox(raw);
        change(data.letters);
        const next = data.letters.length === 0 ? null : JSON.stringify(data);
        if (next === raw || (await this.writeInbox(next, raw))) return;
        if (attempt === INBOX_ATTEMPTS) throw new Error('Gelen kutusu yazılamadı: başka bir yazma sürüyor.');
      }
    });
  }

  /** Karşılaştırarak yazma; depoda yoksa (masaüstü, web) kutuyu yalnız bu sayfa yazar. */
  private async writeInbox(next: string | null, expected: string | null): Promise<boolean> {
    if (this.storage.replaceItem) return this.storage.replaceItem(this.inboxKey, next, expected);
    if (next === null) await this.storage.removeItem(this.inboxKey);
    else await this.storage.setItem(this.inboxKey, next);
    return true;
  }

  private exclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task);
    this.queue = run.catch(() => undefined);
    return run;
  }
}

/** Mektuptaki her kayıt eşte aynı ya da daha yeni sürümüyle, her işlem de eşte varsa mektup eskimiştir. Durum mektubu eskimez (postStatus). */
function isObsolete(letter: OutgoingLetter, theirs: Map<string, string>, ops: Set<string>): boolean {
  if (letter.status) return false;
  return (
    letter.records.every(([id, hlc]) => {
      const their = theirs.get(id);
      return their !== undefined && HybridLogicalClock.compare(their, hlc) >= 0;
    }) && letter.ops.every((opId) => ops.has(opId))
  );
}
