import { DeviceIdentity } from '../crypto/DeviceIdentity';
import { entryOf } from '../crypto/algorithms';
import { LocalCipher } from '../crypto/LocalCipher';
import { openEnvelope, sealEnvelope } from '../crypto/envelope';
import { randomBytes } from '../crypto/primitives';
import { bytesToBase64Url, bytesToUtf8, utf8ToBytes } from '../encoding';
import { EngineClosedError, IdentityError, SyncProtocolError, UntrustedDeviceError } from '../errors';
import { HybridLogicalClock } from '../hlc';
import type { ConflictStore, RecordStore, RegistryStore } from '../ports';
import type { DevicePublicInfo, PriorOps, RecordConflict, RecordPayload, RegistryOp, SealedEnvelope, StoredRecord, VaultRecord } from '../types';
import { DeviceRegistry, RegistryView } from './DeviceRegistry';
import { arrivalOf, counterOf, nextArrival, UNKNOWN_ARRIVAL } from './arrival';
import { isDigest, knowledgeDigest } from './knowledge';
import type { Knowledge } from './knowledge';
import { covers, historyOf, nextHistory } from './history';
import { selectNewer } from './merge';
import { isObject, isRecordConflict, isRecordId, isString, isSummaryEntry, isVaultRecord } from './validation';
import { limitSeen, listedInbox, listedSeen, parseBoxes, parseInbox, parseIntroduced, parseSeen, tableFields } from './table';
import type { InboxReport } from './table';
import type { SeenClaim } from './table';

const DEFAULT_SESSION_TIMEOUT_MS = 2 * 60 * 1000;
const DEFAULT_MAX_ENVELOPE_LENGTH = 16 * 1024 * 1024;
const DEFAULT_MAX_RECORDS_PER_MESSAGE = 500;
const MAX_PENDING_SESSIONS = 32;
/**
 * Turu açan özetin tekrarına karşı, gönderenin kendi saatiyle: o eşten alınan en yeni özetten bu kadar önce gönderilmiş
 * özet reddedilir, bu süre içindekilerin oturum değerleri hatırlanır (inceleme bulgusu G6).
 */
const SUMMARY_WINDOW_MS = 10 * 60 * 1000;
/**
 * Bir eş için hatırlanan en fazla özet. Özet yalnız kısa özetler farklıyken gider (bir eşitlemede en çok 50 tur): pencere
 * bundan çok özet tutmaz. Aşılırsa en eskisi unutulur, onunla aynı anda ya da önce gönderilmişler de reddedilir.
 */
const MAX_REMEMBERED_SUMMARIES = 256;
const NONCE_BYTES = 16;
const NONCE_PATTERN = /^[A-Za-z0-9_-]{22}$/;
/** Mektuptaki yolda listesinin sınırı: cihaz listesi bundan küçüktür, fazlası kırpılır. */
const MAX_COVERED = 256;
export { MAX_SEEN_CLAIMS } from './table';
export type { InboxReport, SeenClaim } from './table';

/**
 * Kaydın liste bilgisini (özet) üreten ve okuyan kural (uygulamanınki: app/recordSummary.ts). Özet gizli alan taşımaz;
 * her kayıtla ayrı şifreli yazılır, kasa açılınca yalnız özetler çözülür (mimari 4.2).
 */
export interface RecordSummarizer<P, S> {
  /**
   * Tam içerikten özet. Hata fırlatmamalı: bozuk içerikten de bir özet çıkar. Eşzamansız olabilir (uygulamanınki
   * parolanın yerel izini WebCrypto'yla hesaplar).
   */
  summarize(payload: P): S | Promise<S>;
  /** Diskten okunan özet bugünkü kuralla kullanılabilir mi; değilse (yok, eski kural) undefined: tam içerikten kurulur. */
  read(value: unknown): S | undefined;
}

/** Yeniden kurulan kaydın yazılışı (SyncEngine.update): yeni ya da güncellenen içerik, ya da silme. */
export type RecordWrite<P> = { id?: string; payload: P } | { id: string; deleted: true };

export interface SyncEngineOptions<P = RecordPayload, S = unknown> {
  identity: DeviceIdentity;
  /**
   * Bu cihazdaki Codeyzer Pass'in sürümü: verilirse cihaz duyurusunda (announce) yer alır (DevicePublicInfo.appVersion;
   * KASA_VE_ANAHTARLAR.md 3.1 › Codeyzer Pass sürümü). Yoksa alan yazılmaz.
   */
  appVersion?: string;
  cipher: LocalCipher;
  records: RecordStore;
  registryStore: RegistryStore;
  /** Verilirse kayıtların özetleri ayrıca şifreli yazılır ve açılışta yalnız onlar çözülür. */
  summarizer?: RecordSummarizer<P, S>;
  /**
   * Verilirse bu cihazda yapılıp başka cihazın onu görmeden yaptığı değişiklikle ezilen haller burada saklanır (inceleme
   * bulgusu S7; conflicts). Yoksa çakışma aranmaz.
   */
  conflicts?: ConflictStore;
  /**
   * Verilirse başka cihazdan gelen silme işaretinin ezeceği okunabilir kayıtlar, üstüne yazılmadan önce verilir (son
   * silinenler, KASA_VE_ANAHTARLAR.md 3.6): uygulama onları bu cihazda bir süre saklar. Hata atarsa gelen kayıtlar yazılmaz
   * (sonraki turda yeniden gelir). Eşitleme bundan etkilenmez: silme işareti yine yazılır ve aktarılır.
   */
  onRemoteRemovals?: (removed: RemoteRemoval[]) => Promise<void>;
  /**
   * Verilirse bu cihazda zaten silinmiş kaydın, arada başka cihazda geri gelip (geri yükleme, değişiklik) yeniden silindiği
   * anlaşılan kimlikleri, silme işareti yazılmadan önce verilir: gelen silme bu cihazdaki silme işaretinin üstüne kurulmuş
   * (geçmişi onu içeriyor; silinmiş kayıt yeniden silinemez, arada silinmemiş bir hal vardı) ya da geçmişi yok (önceki
   * sürüm: bilinmiyor). Uygulama bu cihazda sakladığı eski hali bırakır (son silinenler, KASA_VE_ANAHTARLAR.md 3.6). Aynı
   * içeriğin birbirini görmeden yazılan iki silmesi verilmez. Hata atarsa gelen kayıtlar yazılmaz.
   */
  onSupersededRemovals?: (ids: string[]) => Promise<void>;
  /**
   * Geliş sırasının alt sınırı (sync/arrival.ts): sayaç bundan ve diskteki kayıtların en büyük sırasından devam eder.
   * Uygulama, sayacın dışarıda kullanılmış her değerini verir (eşlerin sırası, mektuplar, özet halkası): sayaç kaybolsa da
   * bir değer iki farklı ana verilmez.
   */
  arrivalFloor?: number;
  /**
   * Sırasız saklanmış kayıtların (önceki sürüm yazdı) geliş sırası (varsayılan 0: sıradan önce). Önceki sürüm arada kayıt
   * yazdıysa uygulama yeni bir sıra verir: eşlerin bugünkü sırası onları kapsamaz. Kayıtlar bunun için yeniden yazılmaz.
   */
  legacyArrival?: number;
  /** Fiziksel saat (varsayılan Date.now). */
  now?: () => number;
  /** Gelen kayıt ve işlemlerde izin verilen en fazla ileri saat kayması (varsayılan 24 saat). */
  maxDriftMs?: number;
  /** Bir oturumda karşı tarafın cevabının beklendiği en uzun süre (varsayılan 2 dk). */
  sessionTimeoutMs?: number;
  /** Kimlik doğrulamasından önce uygulanan en büyük zarf boyutu, karakter (varsayılan 16 MB). */
  maxEnvelopeLength?: number;
  /** Bir mesajda gönderilen veya istenen en fazla kayıt; fazlası sonraki turlara kalır (varsayılan 500). */
  maxRecordsPerMessage?: number;
}

/** Kalıcı hale gelen değişiklik: yerel yazma ya da başka cihazdan gelen kayıt ve işlemler. */
export interface EngineChange<P = RecordPayload> {
  records: VaultRecord<P>[];
  ops: RegistryOp[];
  /** Karşıdan geldiyse gönderen cihaz; yerel değişiklikte yoktur. */
  from?: string;
  /**
   * Mektupla geldiyse: değişikliğin mektubu yolda olan cihazlar (gönderen ve ona kadar aktaranlar dahil), aktaran
   * bunlara yeniden göndermez. Önceki sürümün mektubunda, yerel değişiklikte ve etkileşimli turda yoktur.
   */
  covered?: string[];
  /**
   * Bir cihazın ML-DSA anahtarı sabitlenince geçersiz kalıp atılan işlemler (opId; AGENTS.md 3.14): cihaz listesi
   * değişti ama aktarılacak işlem yok.
   */
  removedOps?: string[];
  /**
   * Gelen kayıtların ezdiği, bu cihazda yapılmış değişikliklerin kayıtları (inceleme bulgusu S7): ezilen hal çakışma
   * deposunda saklandı.
   */
  conflicts?: string[];
}

/** Başka cihazdan gelen silme işaretinin ezdiği kayıt (onRemoteRemovals). */
export interface RemoteRemoval {
  /** Silinmeden önceki hal, depodaki gibi bu cihazın yerel anahtarıyla şifreli (özeti ve geçmişi dahil). */
  lost: StoredRecord;
  /** Silme işaretinin damgası (silen cihazın kimliği ve silme anı içinde). */
  by: string;
}

interface IndexEntry {
  hlc: string;
  deleted: boolean;
  /** Geliş sırası (sync/arrival.ts): sırasız saklanmış (önceki sürüm) 0, sayaç dolduysa UNKNOWN_ARRIVAL. */
  n: number;
  /** Sürümü getiren eş (StoredRecord.src); kendi yazmasında ve önceki sürümün sakladığında yok. */
  src?: string;
}

/**
 * Bir kaydın bu cihazdaki sürümü ve geliş sırası (sync/arrival.ts; sırasız saklanmış 0, bilinmeyen UNKNOWN_ARRIVAL) ve onu
 * getiren eş (src; sürüm o eşte de var).
 */
export interface RecordArrival {
  id: string;
  hlc: string;
  n: number;
  src?: string;
}

interface MessageHeader {
  /** Özet mesajında başlatanın açtığı oturum; cevaplarda karşı tarafın beklediği oturum değeri. */
  session: string;
  /**
   * Gönderenin saati. Saat farkı göstergesi bundan ölçülür (yalnız oturuma bağlı mesajda); özetin tekrarı, gönderenin
   * önceki özetlerinin saatiyle karşılaştırılarak tanınır. İki cihazın saati birbiriyle karşılaştırılmaz.
   */
  sentAt: number;
}

interface SummaryBody {
  type: 'summary';
  records: Array<[string, string]>;
  ops: string[];
}

interface DeltaBody<P> {
  type: 'delta';
  records: VaultRecord<P>[];
  ops: RegistryOp[];
  /** Sadece ilk cevapta: son mesajın getirmesi gereken yeni oturum değeri ve istenenler. */
  next?: string;
  want?: { records: string[]; ops: string[] };
  /** Mesaj sınırı yüzünden gönderilemeyen veya istenemeyen kayıt kaldı mı. */
  more?: boolean;
}

/** Tek yönlü güncelleme (mektup): oturum değeri taşımaz, karşı cihaz kilitliyken de bırakılabilir. */
interface UpdateMessage<P> {
  type: 'update';
  records: VaultRecord<P>[];
  ops: RegistryOp[];
  sentAt: number;
  /** Değişikliğin mektubu yolda olan cihazlar (isteğe bağlı; önceki sürüm yazmaz, okumaz). */
  covered?: string[];
  /** Geçişli bilgi (SeenClaim; isteğe bağlı, önceki sürüm yazmaz, okumaz). */
  seen?: SeenClaim[];
  /** Gönderenin okuduğu bulut kutuları (table.ts; isteğe bağlı, önceki sürüm yazmaz, okumaz). */
  boxes?: string[];
  /** Eşlerin gelen kutusunda bekleyen kayıtlar (table.ts InboxReport; isteğe bağlı, önceki sürüm okumaz). */
  inbox?: InboxReport;
  /**
   * Yalnız ayrılış mektubunda: alıcıyı ekleyen mektubu gelen ya da bulut kutusuna bırakılmış cihazlar (onlar alıcıyı tanıyacak;
   * table.ts parseIntroduced; isteğe bağlı, 27 Aralık 2026, önceki sürüm yazmaz, okurken atar).
   */
  introduced?: string[];
}

/**
 * Durum mektubu: gönderenin elindekilerin kısa özeti (digest). Önceki sürüm bütün kasanın [kimlik, hlc] listesini ve
 * işlem kimliklerini taşıyordu; o biçim de açılır (kısa özet yoksa liste doludur).
 */
export interface LetterStatus extends Knowledge {
  digest?: string;
}

interface StatusMessage extends LetterStatus {
  type: 'status';
  sentAt: number;
  /** Geçişli bilgi (SeenClaim; isteğe bağlı). */
  seen?: SeenClaim[];
  /** Gönderenin okuduğu bulut kutuları (table.ts; isteğe bağlı). */
  boxes?: string[];
  /** Eşlerin gelen kutusunda bekleyen kayıtlar (table.ts InboxReport; isteğe bağlı). */
  inbox?: InboxReport;
}

/**
 * Mektubun tablosu, mühürlerken: geçişli bilgi (yalnız dizi verilirse, bugünkü çağrılar) ya da geçişli bilgi ve gelen kutularında
 * bekleyenler (table.ts).
 */
export type LetterTable = SeenClaim[] | { seen?: SeenClaim[]; inbox?: InboxReport; introduced?: string[] };

function letterTable(table: LetterTable | undefined): { seen?: SeenClaim[]; inbox?: InboxReport; introduced?: string[] } {
  if (!table) return {};
  if (Array.isArray(table)) return { seen: table };
  // Mühürlerken de okurken gibi sınırlanır (en çok MAX_INBOX_RECORDS çift)
  const introduced = parseIntroduced(table.introduced);
  return { ...(table.seen && { seen: table.seen }), ...(table.inbox && { inbox: parseInbox(table.inbox) }), ...(introduced && { introduced }) };
}

type MessageBody<P> = SummaryBody | DeltaBody<P>;
type SummaryMessage = SummaryBody & MessageHeader;
type SyncMessage<P> = MessageBody<P> & MessageHeader;

interface PendingSession {
  peerId: string;
  /** initiator: özet gönderdi, cevap bekliyor. responder: cevap gönderdi, son mesajı bekliyor. */
  role: 'initiator' | 'responder';
  expiresAt: number;
}

/** Bir eşten alınan özetler, eşin saatiyle (SUMMARY_WINDOW_MS). */
interface SummaryWindow {
  /** Alınan en yeni özetin gönderilme zamanı. */
  newest: number;
  /** Bundan önce gönderilmiş özet reddedilir. */
  floor: number;
  /** Penceredeki özetlerin oturum değerleri ve gönderilme zamanları. */
  seen: Map<string, number>;
}

interface EngineState<P, S> {
  identity: DeviceIdentity;
  appVersion?: string;
  cipher: LocalCipher;
  records: RecordStore;
  registryStore: RegistryStore;
  registry: DeviceRegistry;
  clock: HybridLogicalClock;
  index: Map<string, IndexEntry>;
  /** Geliş sırası sayacı: kalıcı her değişiklikte (kayıt ya da cihaz listesi işlemi) bir artar, geri gitmez. */
  arrival: number;
  unreadable: Set<string>;
  summarizer?: RecordSummarizer<P, S>;
  conflicts?: ConflictStore;
  onRemoteRemovals?: (removed: RemoteRemoval[]) => Promise<void>;
  onSupersededRemovals?: (ids: string[]) => Promise<void>;
  /** Silinmemiş, okunabilen kayıtların özetleri (summarizer varsa). */
  summaries: Map<string, S>;
  now: () => number;
  sessionTimeoutMs: number;
  maxEnvelopeLength: number;
  maxRecordsPerMessage: number;
}

/**
 * Platformdan bağımsız eşitleme motoru.
 * - Yazmalar önce yerele gider (local-first); kayıtlar cihazın kendi yerel anahtarıyla şifreli saklanır.
 * - Mesajlar alıcı cihazın açık anahtarına mühürlenir; taşıma katmanından (yerel ağ, bulut posta kutusu) bağımsızdır.
 * - Sadece güvenilir cihaz listesindeki cihazlarla konuşur.
 * - Tekrar koruması tek kullanımlık oturum değerlerine dayanır: her cevap, karşı tarafın o oturum için ürettiği değeri
 *   taşımak zorundadır. Kullanılmış, süresi dolmuş veya yeniden başlatma sonrası bilinmeyen oturuma ait mesaj reddedilir.
 *   Turu açan özet bir oturuma bağlı olamaz: tekrarı gönderenin kendi saatiyle tanınır (aynı oturum değeri ya da o eşin
 *   en yeni özetinden 10 dakika önce gönderilmiş; inceleme bulgusu G6). Cihaz saatlerinin farklı olması eşitlemeyi
 *   engellemez.
 *
 * Bir tur (A başlatır, B cevaplar):
 *   A.startSync(B)  → özet (oturum: a)
 *   B.receive(özet) → A'nın eksikleri + B'nin istedikleri (oturum: a, sonraki: b)
 *   A.receive(...)  → birleştirir, B'nin istediklerini gönderir (oturum: b)
 *   B.receive(...)  → birleştirir, null döner
 * Fark mesaj sınırını aşarsa needsAnotherRound(B) true olur ve A yeni bir tur başlatır.
 */
export class SyncEngine<P = RecordPayload, S = unknown> {
  private queue: Promise<unknown> = Promise.resolve();
  private closed = false;
  private readonly sessions = new Map<string, PendingSession>();
  private readonly moreRounds = new Set<string>();
  private readonly clockOffsets = new Map<string, number>();
  /** Cihaza göre (damgayı atan), kayma sınırını aştığı için alınmayan girdi sayısı: o cihazın girdilerini taşıyan son mesajda. */
  private readonly clockRejections = new Map<string, number>();
  /** Başlatılan son turda eşin istedikleri: değişmediyse ve bu cihaz da bir şey almadıysa tur ilerlemiyor (S4). */
  private readonly lastWants = new Map<string, string>();
  private readonly summaryWindows = new Map<string, SummaryWindow>();
  private readonly changeListeners = new Set<(change: EngineChange<P>) => void>();
  /** Bu cihazın okuduğu bulut kutuları (setBoxes): her mektup söyler; verilmemişse alan yazılmaz. */
  private boxes?: string[];

  private constructor(private readonly state: EngineState<P, S>) {}

  /**
   * Kayıtlar açılışta doğrulanır: tam içerik AES-GCM'le doğrulanır ama okunmaz (baytlar sıfırlanır), özet (summarizer
   * varsa) çözülür. Özeti olmayan ya da eski kuralla yazılmış kayıt bir kez tam içerikten okunur, özeti motorun sırasında
   * aynı damgayla yazılır (geri doldurma): olay yayılmaz, mektup gitmez, kısa özet değişmez; kayıt arada değiştiyse
   * yazılmaz.
   */
  static async open<P = RecordPayload, S = unknown>(options: SyncEngineOptions<P, S>): Promise<SyncEngine<P, S>> {
    const [stored, ops] = await Promise.all([options.records.getAll(), options.registryStore.getAll()]);
    const registry = await loadRegistry(options.identity, ops, options.registryStore);
    const now = options.now ?? Date.now;
    const selfId = options.identity.deviceId;
    const { cipher, summarizer } = options;
    const legacyArrival = counterOf(options.legacyArrival) ?? 0;

    // Çözülemeyenler dizine alınmaz ki eşitlemede karşı taraftan yeniden gelsin
    const readable: StoredRecord[] = [];
    const unreadable = new Set<string>();
    const summaries = new Map<string, S>();
    const backfill: SummaryBackfill<S>[] = [];
    for (const record of stored) {
      if (!(await cipher.verifyRecord(record))) {
        unreadable.add(record.id);
        continue;
      }
      readable.push(record);
      if (!summarizer || record.deleted) continue;
      const summary = await cipher.decryptSummary(record).then(
        (value) => summarizer.read(value),
        () => undefined
      );
      if (summary !== undefined) {
        summaries.set(record.id, summary);
        continue;
      }
      const full = await cipher.decryptRecord<P>(record).catch(() => undefined);
      const rebuilt = full?.payload === undefined ? undefined : await summarizeSafely(summarizer, full.payload);
      if (rebuilt === undefined) {
        readable.pop();
        unreadable.add(record.id);
        continue;
      }
      summaries.set(record.id, rebuilt);
      backfill.push({ id: record.id, hlc: record.hlc, iv: record.iv, summary: rebuilt });
    }

    // Damgalar, bu cihazınkiler de, saati yalnız kayma sınırı içindeyse ilerletir: saati ileriyken yazdığı kendi damgasından
    // devam etseydi saat düzeltildikten sonra da her yazma eşlerin reddettiği ileri tarihli damga taşırdı (inceleme bulgusu
    // S4). Var olan kaydın yeni damgası yine öncekini geçer (`nowAfter`).
    const clock = new HybridLogicalClock(selfId, { now, maxDriftMs: options.maxDriftMs });
    [...readable.map((record) => record.hlc), ...ops.map((op) => op.hlc)].forEach((hlc) => clock.tryReceive(hlc));

    const engine = new SyncEngine<P, S>({
      identity: options.identity,
      appVersion: options.appVersion,
      cipher,
      records: options.records,
      registryStore: options.registryStore,
      registry,
      clock,
      index: new Map(
        readable.map((record) => [
          record.id,
          { hlc: record.hlc, deleted: record.deleted, n: arrivalOf(record.n) ?? legacyArrival, ...(isSource(record.src) && { src: record.src }) },
        ])
      ),
      // Sayaç dışarıda kullanılmış değerlerden ve diskteki sıralardan (okunamayan kayıtlarınki de) geri başlamaz
      arrival: stored.reduce((max, record) => Math.max(max, arrivalOf(record.n) ?? 0), Math.max(counterOf(options.arrivalFloor) ?? 0, legacyArrival)),
      unreadable,
      summarizer,
      conflicts: options.conflicts,
      onRemoteRemovals: options.onRemoteRemovals,
      onSupersededRemovals: options.onSupersededRemovals,
      summaries,
      now,
      sessionTimeoutMs: options.sessionTimeoutMs ?? DEFAULT_SESSION_TIMEOUT_MS,
      maxEnvelopeLength: options.maxEnvelopeLength ?? DEFAULT_MAX_ENVELOPE_LENGTH,
      maxRecordsPerMessage: options.maxRecordsPerMessage ?? DEFAULT_MAX_RECORDS_PER_MESSAGE,
    });
    // Geri doldurma açılışı bekletmez; motorun sırasındaki ilk iştir, sonraki her yazma ve okuma onu bekler
    if (backfill.length > 0) void engine.exclusive(() => engine.writeSummaries(backfill)).catch(() => undefined);
    return engine;
  }

  get deviceId(): string {
    return this.state.identity.deviceId;
  }

  get registry(): RegistryView {
    return this.state.registry;
  }

  /** Son turda mesaj sınırı yüzünden aktarılamayan kayıt kaldıysa true (başlatan taraf yeni tur açmalı). */
  needsAnotherRound(peerId: string): boolean {
    return this.moreRounds.has(peerId);
  }

  /**
   * Karşı cihazın saatinin bizimkinden farkı (ms, pozitif: karşı taraf ileride); oturuma bağlı son mesajdan ölçülür
   * (özet yeniden gönderilebilir, ölçüme girmez).
   */
  clockOffsetWith(peerId: string): number | undefined {
    return this.clockOffsets.get(peerId);
  }

  /**
   * Bu cihazın girdilerinden (kayıt ve cihaz listesi işlemi; damgası onundur, aktaran başka cihaz olsa da) saat farkı
   * yüzünden alınamayanların sayısı: damgası bu cihazın saatinden kayma sınırından (bir gün) daha ileride. O cihazın
   * girdilerini taşıyan son mesaja göredir: saatler düzelince ilk mesajla sıfırlanır. Alınamayan girdi kaybolmaz: giden
   * kutusundaki mektup yeniden bırakılır, tur yeniden verir (inceleme bulgusu S4).
   */
  clockRejectionsFrom(deviceId: string): number {
    return this.clockRejections.get(deviceId) ?? 0;
  }

  /**
   * Motoru kapatır (kasa kilitlendi; inceleme bulgusu S11): bundan sonra başlayan iş EngineClosedError'la reddedilir,
   * sürmekte olan iş biter. Sıra boşalınca çözülür: sonraki açılış bunu bekler, yeni motor eskisinin yazdıklarını görür.
   * Önceden kilitten sonra eski motor 50 tura kadar kayıt çözüp diske yazmayı sürdürebiliyordu. Mektup mühürlemek
   * (sealUpdate, sealStatus) kapanınca da sürer: diske yazılmış değişikliklerin mektupları kilitte tamamlanır.
   */
  close(): Promise<void> {
    this.closed = true;
    return this.queue.then(() => undefined);
  }

  /** Kalıcı hale gelen her değişikliği bildirir (giden kutusu buradan beslenir); dönen fonksiyon dinlemeyi bırakır. */
  onChange(listener: (change: EngineChange<P>) => void): () => void {
    this.changeListeners.add(listener);
    return () => this.changeListeners.delete(listener);
  }

  /**
   * Geliş sırası sayacı (sync/arrival.ts): son kalıcı değişikliğin sırası. Kayıtlar diske yazılıp dizine girdiği anda artar
   * (aynı adımda): okuyan, bildiklerini (knowledge) bundan sonra alırsa onların bu değerden eski hiçbir sürümü kaçırmadığını
   * bilir.
   */
  arrivalCount(): number {
    return this.state.arrival;
  }

  /** Okunabilen kayıtların bu cihazdaki sürümü ve geliş sırası (silme işaretleri dahil). Kasa çözülmez. */
  arrivals(): RecordArrival[] {
    return Array.from(this.state.index, ([id, entry]) => ({ id, hlc: entry.hlc, n: entry.n, ...(entry.src !== undefined && { src: entry.src }) }));
  }

  /** Diskte olup çözülemeyen (bozulmuş) kayıtlar; eşitlemede karşı cihazdan onarılır veya silinebilir. */
  unreadableRecordIds(): string[] {
    return Array.from(this.state.unreadable).sort();
  }

  /**
   * Bu cihazın bildikleri: okunabilen kayıtların [kimlik, hlc] listesi ve cihaz listesi işlemleri (turun özeti). Okunamayan
   * kayıt sayılmaz: kısa özet karşıdakiyle tutmaz, tur onu karşı cihazdan onarır.
   */
  knowledge(): Knowledge {
    return {
      records: Array.from(this.state.index)
        .filter(([id]) => isRecordId(id))
        .map(([id, entry]): [string, string] => [id, entry.hlc]),
      ops: this.state.registry.getOps().map((op) => op.opId),
    };
  }

  // --- Yerel işlemler ---

  /**
   * Silinmemiş, okunabilen kayıtların özetleri (liste bilgisi; summarizer verilmediyse boş). Bellekteki özetlerdir,
   * kasa çözülmez.
   */
  summaries(): Array<{ id: string; hlc: string; summary: S }> {
    return Array.from(this.state.summaries, ([id, summary]) => ({ id, hlc: this.state.index.get(id)?.hlc ?? '', summary }));
  }

  summaryOf(id: string): { hlc: string; summary: S } | undefined {
    const summary = this.state.summaries.get(id);
    const entry = this.state.index.get(id);
    return summary === undefined || !entry ? undefined : { hlc: entry.hlc, summary };
  }

  /** Silinmemiş ve okunabilen kayıtların tam içeriği: bütün kasa çözülür (yedek); liste için summaries. */
  list(): Promise<VaultRecord<P>[]> {
    return this.exclusive(async () => {
      const result: VaultRecord<P>[] = [];
      for (const stored of await this.state.records.getAll()) {
        if (stored.deleted || this.state.unreadable.has(stored.id)) continue;
        const record = await this.decrypt(stored);
        if (record) result.push(record);
      }
      return result;
    });
  }

  /**
   * Verilen kayıtların tam içeriği, silme işaretleri dahil (çözülemeyen atlanır): diske yazılıp mektubu kurulmadan kalan
   * değişikliğin mektubu yeniden kurulur (inceleme bulgusu S18).
   */
  recordsByIds(ids: readonly string[]): Promise<VaultRecord<P>[]> {
    return this.exclusive(() => this.load([...ids]));
  }

  get(id: string): Promise<VaultRecord<P> | undefined> {
    return this.exclusive(async () => {
      const stored = await this.state.records.get(id);
      if (!stored || stored.deleted || this.state.unreadable.has(id)) return undefined;
      return this.decrypt(stored);
    });
  }

  /** Yeni kayıt ekler veya id verilirse günceller. */
  async save(payload: P, id?: string): Promise<VaultRecord<P>> {
    const [record] = await this.saveMany([{ id, payload }]);
    return record;
  }

  /** Kayıtları tek yazmada ekler veya günceller (içe aktarma); bir girdi geçersizse hiçbiri yazılmaz. */
  saveMany(entries: Array<{ id?: string; payload: P }>): Promise<VaultRecord<P>[]> {
    return this.exclusive(async () => {
      for (const { id, payload } of entries) {
        if (id !== undefined && !isRecordId(id)) {
          throw new Error('Geçersiz kayıt kimliği.');
        }
        if (!isObject(payload)) {
          throw new Error('Kayıt içeriği bir nesne olmalı.');
        }
      }
      const records: VaultRecord<P>[] = [];
      for (const { id, payload } of entries) {
        const base = id === undefined ? [] : await this.baseHistory(id);
        records.push(this.localWrite(id ?? crypto.randomUUID(), base, { payload }));
      }
      await this.persist(records);
      return records;
    });
  }

  /**
   * Kayıtları motorun sırasında tam içeriklerinden yeniden kurar: build istenen kayıtların bugünkü halini (damgası ve tam
   * içeriğiyle; silinmiş, olmayan ya da okunamayan kayıt yoktur) alır ve yazılacakları döner; arada başka yazma (eşitleme dahil) giremez.
   * Var olan kayıt yalnız böyle yeniden kurulur: özetten kurulsaydı gizli alanlarını (parola, kod anahtarı, bilinmeyen
   * alanlar) kaybederdi. Bir yazma geçersizse hiçbiri yazılmaz. Dönen: yazılan kayıtlar ve değişen kayıtların önceki
   * şifreli halleri (geri almak için: açık metin tutulmaz).
   * build ikinci olarak aynı kayıtların diskteki şifreli hallerini alır: yazmadan önce saklanacaklar (son silinenler)
   * için.
   */
  update(
    ids: readonly string[],
    build: (current: ReadonlyMap<string, VaultRecord<P>>, stored: ReadonlyMap<string, StoredRecord>) => RecordWrite<P>[] | Promise<RecordWrite<P>[]>
  ): Promise<{ records: VaultRecord<P>[]; previous: Map<string, StoredRecord> }> {
    return this.exclusive(async () => {
      const current = new Map<string, VaultRecord<P>>();
      const stored = new Map<string, StoredRecord>();
      for (const id of new Set(ids)) {
        const record = await this.state.records.get(id);
        if (!record || record.deleted || this.state.unreadable.has(id)) continue;
        const open = await this.decrypt(record);
        if (open?.payload === undefined) continue;
        current.set(id, open);
        stored.set(id, record);
      }
      const writes = await build(current, stored);
      for (const write of writes) {
        if (write.id !== undefined && !isRecordId(write.id)) throw new Error('Geçersiz kayıt kimliği.');
        if ('payload' in write && !isObject(write.payload)) throw new Error('Kayıt içeriği bir nesne olmalı.');
        // Var olan kayıt ancak tam içeriği okunduysa yazılır
        const existing = write.id === undefined ? undefined : this.state.index.get(write.id);
        if (write.id !== undefined && existing && !existing.deleted && !current.has(write.id)) {
          throw new Error('Var olan kayıt tam içeriği okunmadan yazılamaz.');
        }
      }
      const records: VaultRecord<P>[] = [];
      for (const write of writes) {
        const known = write.id === undefined ? undefined : current.get(write.id);
        const base = known?.history ?? (write.id === undefined ? [] : await this.baseHistory(write.id));
        records.push(this.localWrite(write.id ?? crypto.randomUUID(), base, write));
      }
      await this.persist(records);
      const previous = new Map(records.flatMap((record) => (stored.has(record.id) ? [[record.id, stored.get(record.id) as StoredRecord] as const] : [])));
      return { records, previous };
    });
  }

  /** Kaydı silme işaretiyle siler; bozulmuş kayıtlar da silinebilir. Silinecek kayıt yoksa false döner. */
  remove(id: string): Promise<boolean> {
    return this.exclusive(async () => {
      const current = this.state.index.get(id);
      const removable = (current !== undefined && !current.deleted) || this.state.unreadable.has(id);
      if (!removable) return false;
      // Okunamayan kayıt dizinde yok: silme işareti diskteki damgayı da geçmeli
      const stored = current === undefined ? await this.state.records.get(id) : undefined;
      await this.persist([this.localWrite(id, await this.baseHistory(id), { deleted: true }, stored?.hlc)]);
      return true;
    });
  }

  // --- Aynı anda düzenleme (inceleme bulgusu S7) ---

  /**
   * Bu cihazda yapılıp başka cihazın onu görmeden yaptığı değişiklikle ezilen haller, en yeniden eskiye (biçimi bozuk olan
   * atlanır). Kullanıcı birini geri yükleyene ya da kasadakini seçene kadar saklanır.
   */
  conflicts(): Promise<RecordConflict[]> {
    return this.exclusive(async () => {
      const stored = this.state.conflicts ? await this.state.conflicts.getAll() : [];
      return stored.filter(isRecordConflict).sort((a, b) => b.at - a.at);
    });
  }

  /** Ezilen halin tam içeriği; açılmıyorsa undefined. */
  openConflict(conflict: RecordConflict): Promise<VaultRecord<P> | undefined> {
    return this.exclusive(() => this.state.cipher.decryptRecord<P>(conflict.lost).catch(() => undefined));
  }

  /** Saklanan çakışmaları siler (conflictKey): geri yüklendi ya da kasadaki hal seçildi. */
  dropConflicts(keys: readonly string[]): Promise<void> {
    return this.exclusive(async () => {
      if (keys.length > 0) await this.state.conflicts?.removeMany([...keys]);
    });
  }

  // --- Cihaz listesi ---

  /** QR ile doğrulanmış bir cihazı imzalı olarak güvenilir listeye ekler. */
  pairWith(peer: DevicePublicInfo): Promise<RegistryOp> {
    return this.exclusive(async () => {
      const op = await DeviceRegistry.createAddOp(this.state.identity, peer, this.state.clock.now());
      await this.applyOps([op]);
      return op;
    });
  }

  /**
   * Bu cihazın listedeki bilgisi değişti (ad ya da kuantuma dayanıklı anahtarları): yeni bilgi kendine imzalı bir ekleme
   * işlemiyle diğer cihazlara yayılır (listede aynı cihazın en son eklenen bilgisi geçerlidir; anahtarlar sadece cihazın
   * kendi işleminden alınır). Cihaz kimliği aynı kalır. Duyuru cihazın her imza algoritmasıyla da imzalıdır (sahip
   * olduğunun kanıtı) ve her imza algoritması için o algoritmanın imzası olmadan imzaladığı kendi işlemlerini listeler
   * (priorOps): anahtarı bilen cihaz bunlar dışında o algoritmanın imzası olmayan işlemini kabul etmez (AGENTS.md 3.14).
   */
  announce(identity: DeviceIdentity): Promise<RegistryOp> {
    return this.exclusive(async () => {
      if (identity.deviceId !== this.state.identity.deviceId) {
        throw new IdentityError('Başka bir cihazın kimliğiyle duyuru yapılamaz.');
      }
      const ops = this.state.registry.getOps();
      const priorOps: PriorOps[] = [];
      for (const alg of identity.signatureAlgorithms) {
        const digests = await DeviceRegistry.priorOpsOf(identity.deviceId, alg, ops);
        if (digests.length > 0) priorOps.push({ alg, ops: digests });
      }
      const { appVersion } = this.state;
      const target = { ...identity.listedInfo, ...(priorOps.length > 0 && { priorOps }), ...(appVersion && { appVersion }) };
      // Listede cihazın en son duyurusu geçerlidir: yeni duyuru öncekini geçmeli (saati ileriyken yapılmış olsa da; S4)
      const previous = latest(
        ops.filter((op) => op.kind === 'add' && op.actor.deviceId === identity.deviceId && op.targetId === identity.deviceId).map((op) => op.hlc)
      );
      const op = await DeviceRegistry.createAddOp(identity, target, this.state.clock.nowAfter(previous));
      this.state.identity = identity;
      this.state.registry = await loadRegistry(identity, ops, this.state.registryStore);
      await this.applyOps([op]);
      return op;
    });
  }

  /**
   * Bu cihazın, bir imza algoritmasının imzası olmadan imzaladığı ve o algoritmanın bugünkü anahtarıyla yaptığı hiçbir
   * duyuruda listelenmemiş kendi işlemi var mı: varsa cihaz duyurmalı (algoritma ilk kez geldi, ya da çalışma ortamı bir süre
   * desteklemedi). İmza algoritması olmayan cihazda hayır.
   */
  async hasUnlistedPriorOps(identity: DeviceIdentity): Promise<boolean> {
    const ops = this.state.registry.getOps();
    const announcements = ops.filter((op) => op.kind === 'add' && op.actor.deviceId === identity.deviceId && op.targetId === identity.deviceId);
    for (const { alg, key } of identity.signatureKeys) {
      const listed = new Set(
        announcements
          .filter((op) => entryOf(op.target?.algKeys, alg)?.key === key && entryOf(op.algSignatures, alg) !== undefined)
          .flatMap((op) => entryOf(op.target?.priorOps, alg)?.ops ?? [])
      );
      if ((await DeviceRegistry.priorOpsOf(identity.deviceId, alg, ops)).some((digest) => !listed.has(digest))) return true;
    }
    return false;
  }

  async removeDevice(deviceId: string): Promise<RegistryOp> {
    const [op] = await this.removeDevices([deviceId]);
    return op;
  }

  /** Cihazları listeden çıkarır; birlikte çıkarılanlar tek değişikliktir (eşlere tek mektup). */
  removeDevices(deviceIds: readonly string[]): Promise<RegistryOp[]> {
    return this.exclusive(async () => {
      const ops: RegistryOp[] = [];
      const known = this.state.registry.getOps();
      for (const deviceId of deviceIds) {
        // Çıkarma geriye dönük değildir: çıkarılan cihazın bilinen işlemlerinden sonra gelmeli (saat geride kaldıysa da; S4)
        const previous = latest(known.filter((op) => op.actor.deviceId === deviceId).map((op) => op.hlc));
        ops.push(await DeviceRegistry.createRemoveOp(this.state.identity, deviceId, this.state.clock.nowAfter(previous)));
      }
      await this.applyOps(ops);
      return ops;
    });
  }

  /**
   * Kendini çıkarma (KASA_VE_ANAHTARLAR.md 3.16, "Bu cihazdaki kasayı sil"): bu cihazı listeden çıkaran olağan çıkarma
   * işlemi (yapan ve hedef bu cihaz; klasik ve varsa ML-DSA imzalı) ve her eşe mühürlenmiş mektubu. İşlem bu cihazda
   * uygulanmaz, depoya yazılmaz, değişiklik bildirilmez: cihaz ardından kasasını siler. Uygulansaydı cihaz kendini
   * çıkarılmış sayar, eşlerine mühürleyemezdi. Mektupta "yolda" listesi yoktur: ona ulaşan her eş, işlemi gönderen
   * dışındaki eşlerine aktarır (bu cihaz hangisine ulaşacağını bilemeden silinir). Mühürlenemeyen eş (anahtarı bozuk)
   * mektupsuz kalır. Kendisi zaten çıkarılmış cihazda UntrustedDeviceError. seen: eş başına geçişli bilgi (SeenClaim; alan
   * onu ayrılıştan önce okur: takılan yeni cihaz, kalanlardan kimin onu tanıdığını böyle öğrenir; POSTA_VE_BULUT.md 3.8).
   */
  sealLeave(
    seen?: (peerId: string) => LetterTable | undefined
  ): Promise<{ op: RegistryOp; letters: Array<{ peerId: string; envelope: SealedEnvelope }> }> {
    return this.exclusive(async () => {
      if (this.state.registry.isSelfRemoved()) {
        throw new UntrustedDeviceError('Bu cihaz kasadan çıkarılmış.');
      }
      const op = await DeviceRegistry.createRemoveOp(this.state.identity, this.deviceId, this.state.clock.now());
      const sentAt = this.state.now();
      const letters: Array<{ peerId: string; envelope: SealedEnvelope }> = [];
      for (const peer of this.state.registry.trustedPeers()) {
        const table = letterTable(seen?.(peer.deviceId));
        const message: UpdateMessage<P> = {
          type: 'update',
          records: [],
          ops: [op],
          sentAt,
          ...tableFields(limitSeen(table.seen), this.boxes, table.inbox),
          ...(table.introduced && { introduced: table.introduced }),
        };
        const body = utf8ToBytes(JSON.stringify(message));
        try {
          letters.push({ peerId: peer.deviceId, envelope: await sealEnvelope(this.state.identity, peer, body) });
        } catch {
          // Bu eşe mektup gitmez: başka bir eş aktarır ya da kullanıcı onda elle çıkarır
        }
      }
      return { op, letters };
    });
  }

  // --- Eşitleme protokolü ---

  startSync(peerId: string): Promise<SealedEnvelope> {
    return this.exclusive(async () => {
      const peer = this.requirePeer(peerId);
      const session = this.openSession(peer.deviceId, 'initiator');
      return this.seal(peer, session, { type: 'summary', ...this.knowledge() });
    });
  }

  /** Gelen mesajı işler; cevap gerekiyorsa karşı tarafa gönderilecek zarfı, tur bittiyse null döner. */
  receive(envelope: SealedEnvelope): Promise<SealedEnvelope | null> {
    return this.exclusive(async () => {
      if (envelopeLength(envelope) > this.state.maxEnvelopeLength) {
        throw new SyncProtocolError('Mesaj izin verilen boyutu aşıyor.');
      }
      const { sender, plaintext } = await openEnvelope(
        this.state.identity,
        (claimed) => this.authorize(claimed),
        envelope
      );
      const message = parseMessage<P>(bytesToUtf8(plaintext));

      if (message.type === 'summary') {
        this.admitSummary(sender.deviceId, message);
        return this.respondToSummary(sender, message);
      }
      const pending = this.takeSession(message.session, sender.deviceId);
      const { next, want } = message;
      if (pending.role === 'initiator' ? next === undefined || want === undefined : next !== undefined) {
        throw new SyncProtocolError('Mesaj bu oturum adımına uymuyor.');
      }
      this.noteSessionMessage(sender.deviceId, message.sentAt);
      this.noteClockRejections(message.records, message.ops);

      const acceptedOps = await this.applyOps(message.ops, sender.deviceId);
      // Gönderen güvenini kaybettiyse veya bu cihaz kasadan çıkarıldıysa tur burada biter
      if (!this.state.registry.isTrusted(sender.deviceId) || this.state.registry.isSelfRemoved()) {
        this.moreRounds.delete(sender.deviceId);
        return null;
      }
      const acceptedRecords = await this.applyRecords(message.records, sender.deviceId);
      if (pending.role === 'responder' || next === undefined || want === undefined) {
        return null;
      }

      // Karşı tarafta kalan fark varsa ya da istenenlerin hepsini bu mesaja sığdıramıyorsak yeni tur gerekir. Tur bir şey
      // taşımadıysa açılmaz: bu cihaz hiçbir şey almadı, eşin istekleri de bir önceki turdakiyle aynı (gönderdiklerimizi
      // almadı); örneğin saat farkı yüzünden. Yoksa aynı fark her eşitlemede 50 kez gidip gelirdi (inceleme bulgusu S4).
      const wanted = JSON.stringify(want);
      const stuck = acceptedOps + acceptedRecords === 0 && this.lastWants.get(sender.deviceId) === wanted;
      this.lastWants.set(sender.deviceId, wanted);
      if (!stuck && (message.more || want.records.length > this.state.maxRecordsPerMessage)) {
        this.moreRounds.add(sender.deviceId);
      } else {
        this.moreRounds.delete(sender.deviceId);
      }
      return this.seal(sender, next, {
        type: 'delta',
        records: await this.load(want.records.slice(0, this.state.maxRecordsPerMessage)),
        ops: this.state.registry.getOpsByIds(want.ops),
      });
    });
  }

  // --- Mektuplar (tek yönlü güncelleme) ---

  /**
   * Kayıtları ve işlemleri eşe mühürler. Mektup oturum değeri taşımaz: karşı cihaz kilitliyken bırakılır ya da
   * daha sonra alınır. Tekrar gelmesi zararsızdır; kayıtlar son yazan kazanır kuralıyla birleşir, işlemler etkisizdir.
   * covered: değişikliğin mektubu yolda olan cihazlar; alan cihaz değişikliği yalnız kalanlara aktarır. seen: geçişli bilgi
   * (SeenClaim).
   */
  sealUpdate(peerId: string, records: VaultRecord<P>[], ops: RegistryOp[], covered?: string[], seen?: LetterTable): Promise<SealedEnvelope> {
    return this.exclusive(async () => {
      const peer = this.requirePeer(peerId);
      const table = letterTable(seen);
      const claims = limitSeen(table.seen);
      const message: UpdateMessage<P> = {
        type: 'update',
        records,
        ops,
        sentAt: this.state.now(),
        ...(covered && { covered: covered.slice(0, MAX_COVERED) }),
        ...tableFields(claims, this.boxes, table.inbox),
      };
      return sealEnvelope(this.state.identity, peer, utf8ToBytes(JSON.stringify(message)));
    }, { whenClosed: true });
  }

  /**
   * Bu cihazın elindekilerin kısa özetini eşe mühürler. Bulut yolunda eş, değişikliğinin buraya ulaştığını başka türlü
   * öğrenemez (yerel ağda bunu kısa yoklama söyler). Kısa özet eşinkiyle aynıysa eş, bu cihazın onun her şeyine sahip
   * olduğunu bilir; bütün kasanın listesi taşınmaz (listeler önceki sürümler için boş). seen: geçişli bilgi (SeenClaim).
   */
  sealStatus(peerId: string, seen?: LetterTable, full = false): Promise<SealedEnvelope> {
    return this.exclusive(async () => {
      const peer = this.requirePeer(peerId);
      const table = letterTable(seen);
      const claims = limitSeen(table.seen);
      const knowledge = this.knowledge();
      // Bütün liste (onarım, Z1: özetler bir gündür tutmuyor): önceki biçimdeki durum mektubu, kısa özetsiz; eş tam farkı
      // bulur. Her sürüm okur (önceki sürüm de bu biçimi yollardı)
      const message: StatusMessage = full
        ? { type: 'status', records: knowledge.records, ops: knowledge.ops, sentAt: this.state.now(), ...tableFields(claims, this.boxes, table.inbox) }
        : { type: 'status', records: [], ops: [], digest: await knowledgeDigest(knowledge), sentAt: this.state.now(), ...tableFields(claims, this.boxes, table.inbox) };
      return sealEnvelope(this.state.identity, peer, utf8ToBytes(JSON.stringify(message)));
    }, { whenClosed: true });
  }

  /**
   * Mektubu açar: güncellemeyse birleştirir, durum mektubuysa özeti döner (kasaya dokunmaz). changed: mektup kasada bir
   * şey değiştirdi (aynı değişikliğin ikinci kopyası değiştirmez). seen: mektubun geçişli bilgisi, mektup uygulandıktan
   * sonraki listeyle: bu cihaz ve listede olmayan cihazlar (mektubun çıkardığı, ayrılan gönderen dahil) çıkar; kalmayan girdi
   * düşer. Gönderen güvenilir değilse UntrustedDeviceError, bozuksa SyncProtocolError fırlatır.
   */
  /**
   * Bu cihazın o an okuduğu bulut kutuları (POSTA_VE_BULUT.md 3.12 › Okunan kutular): sonraki her mektup (güncelleme, durum,
   * ayrılış) söyler. Boş liste de bilgidir; undefined alanı yazmaz (önceki davranış).
   */
  setBoxes(boxes: readonly string[] | undefined): void {
    this.boxes = boxes === undefined ? undefined : [...boxes];
  }

  receiveLetter(
    envelope: SealedEnvelope
  ): Promise<{
    sender: string;
    status?: LetterStatus;
    changed: boolean;
    seen?: SeenClaim[];
    boxes?: string[];
    inbox?: InboxReport;
    introduced?: string[];
    sentAt?: number;
  }> {
    return this.exclusive(async () => {
      if (envelopeLength(envelope) > this.state.maxEnvelopeLength) {
        throw new SyncProtocolError('Mesaj izin verilen boyutu aşıyor.');
      }
      const { sender, plaintext } = await openEnvelope(
        this.state.identity,
        (claimed) => this.authorize(claimed),
        envelope
      );
      const message = parseLetter<P>(bytesToUtf8(plaintext));
      if (message.type === 'status') {
        const { records, ops, digest } = message;
        const seen = this.listedSeen(message.seen);
        return {
          sender: sender.deviceId,
          status: { records, ops, ...(digest !== undefined && { digest }) },
          changed: false,
          ...tableFields(seen, message.boxes, this.listedInbox(message.inbox, sender.deviceId)),
          ...(message.boxes && { sentAt: message.sentAt }),
        };
      }
      this.noteClockRejections(message.records, message.ops);
      let changed = (await this.applyOps(message.ops, sender.deviceId, message.covered)) > 0;
      if (this.state.registry.isTrusted(sender.deviceId) && !this.state.registry.isSelfRemoved()) {
        changed = (await this.applyRecords(message.records, sender.deviceId, message.covered)) > 0 || changed;
      }
      const seen = this.listedSeen(message.seen);
      // Ayrılış mektubunun introduced'ı: listedeki diğer cihazlar (bu cihaz ve gönderen çıkar)
      const introduced = this.state.registry.isSelfRemoved()
        ? undefined
        : message.introduced?.filter((id) => id !== this.deviceId && id !== sender.deviceId && this.state.registry.isTrusted(id));
      return {
        sender: sender.deviceId,
        changed,
        ...tableFields(seen, message.boxes, this.listedInbox(message.inbox, sender.deviceId)),
        ...(introduced?.length && { introduced }),
        ...(message.boxes && { sentAt: message.sentAt }),
      };
    });
  }

  // --- İç işleyiş ---

  /** Geçişli bilginin listedeki cihazları: bu cihaz ve listede olmayanlar (kaynak dahil) çıkar, boş kalan girdi düşer (receiveLetter). */
  private listedSeen(seen: SeenClaim[] | undefined): SeenClaim[] | undefined {
    if (!seen || this.state.registry.isSelfRemoved()) return undefined;
    return listedSeen(seen, this.deviceId, (id) => this.state.registry.isTrusted(id));
  }

  /**
   * Gelen kutularında bekleyenlerin listedeki cihazları: bu cihaz, gönderen ve listede olmayanlar çıkar (receiveLetter; table.ts
   * listedInbox). 26 Aralık'ın zincir alanı (inboxRelay) okunmaz.
   */
  private listedInbox(inbox: InboxReport | undefined, sender: string): InboxReport | undefined {
    if (!inbox || this.state.registry.isSelfRemoved()) return undefined;
    return listedInbox(inbox, this.deviceId, (id) => this.state.registry.isTrusted(id), sender);
  }

  /** İşler sırayla; motor kapandıysa (close) yalnız whenClosed işler (mühürleme) çalışır. */
  private exclusive<T>(task: () => Promise<T>, { whenClosed = false } = {}): Promise<T> {
    const run = this.queue.then(() => {
      if (this.closed && !whenClosed) throw new EngineClosedError();
      return task();
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  private requirePeer(peerId: string): DevicePublicInfo {
    if (this.state.registry.isSelfRemoved()) {
      throw new UntrustedDeviceError('Bu cihaz kasadan çıkarılmış.');
    }
    const peer = peerId === this.deviceId ? undefined : this.state.registry.getDevice(peerId);
    if (!peer) {
      throw new UntrustedDeviceError('Hedef cihaz güvenilir cihaz listesinde değil.');
    }
    return peer;
  }

  private authorize(claimed: DevicePublicInfo): DevicePublicInfo | undefined {
    if (this.state.registry.isSelfRemoved() || claimed.deviceId === this.deviceId) return undefined;
    return this.state.registry.getDevice(claimed.deviceId);
  }

  private seal(peer: DevicePublicInfo, session: string, body: MessageBody<P>): Promise<SealedEnvelope> {
    const message: SyncMessage<P> = { ...body, session, sentAt: this.state.now() };
    return sealEnvelope(this.state.identity, peer, utf8ToBytes(JSON.stringify(message)));
  }

  /** Tek kullanımlık oturum değeri üretir; bekleyen oturum sayısı sınırlıdır (en eskisi düşer). */
  private openSession(peerId: string, role: PendingSession['role']): string {
    const now = this.state.now();
    this.sessions.forEach((session, nonce) => {
      if (session.expiresAt < now) this.sessions.delete(nonce);
    });
    while (this.sessions.size >= MAX_PENDING_SESSIONS) {
      const oldest = this.sessions.keys().next();
      if (oldest.done) break;
      this.sessions.delete(oldest.value);
    }
    const nonce = bytesToBase64Url(randomBytes(NONCE_BYTES));
    this.sessions.set(nonce, { peerId, role, expiresAt: now + this.state.sessionTimeoutMs });
    return nonce;
  }

  /**
   * Özet oturuma bağlı değildir: aynı ağdaki biri yakaladığı özeti yeniden gönderebilir. Cihaz her seferinde 500'e kadar
   * kaydı çözüp gerçek eşe mühürler ve yeni bir oturum açardı; oturum sınırı yüzünden gerçek turların oturumları düşerdi
   * (inceleme bulgusu G6). Aynı oturum değerini taşıyan ya da o eşin en yeni özetinden SUMMARY_WINDOW_MS önce gönderilmiş
   * özet reddedilir. Karşılaştırma gönderenin kendi saatleriyle yapılır: iki cihazın saati birbirini tutmasa da özet
   * kabul edilir. Pencere bellektedir: yeniden açılan cihaz yakalanmış bir özeti bir kez daha cevaplayabilir (cevap gerçek
   * eşe mühürlüdür, oturumu bilinmez).
   */
  private admitSummary(peerId: string, summary: SummaryMessage): void {
    const window = this.summaryWindows.get(peerId) ?? { newest: summary.sentAt, floor: -Infinity, seen: new Map() };
    if (summary.sentAt < window.floor || window.seen.has(summary.session)) {
      throw new SyncProtocolError('Bu eşitleme özeti daha önce alındı ya da çok eski.');
    }
    window.seen.set(summary.session, summary.sentAt);
    window.newest = Math.max(window.newest, summary.sentAt);
    window.floor = Math.max(window.floor, window.newest - SUMMARY_WINDOW_MS);
    if (window.seen.size > MAX_REMEMBERED_SUMMARIES) {
      // En eskisi unutulur. Eşik onun hemen sonrasıdır: tam onun anında kalsaydı unutulan özet eşiği geçer, yeniden
      // kabul edilir ve yine unutulurdu (sonsuz tekrar)
      window.floor = Math.max(window.floor, Math.min(...window.seen.values()) + 1);
    }
    window.seen.forEach((sentAt, session) => {
      if (sentAt < window.floor) window.seen.delete(session);
    });
    this.summaryWindows.set(peerId, window);
  }

  /**
   * Oturuma bağlı mesaj tek kullanımlıktır, yeniden oynatılamaz: saat farkı yalnız buradan ölçülür. Eşin saati özet
   * penceresinin altında kaldıysa (saati geri alındı) pencere eşin bugünkü saatine çekilir, yoksa yeni özetleri saati eski
   * yerine gelene kadar reddedilirdi; hatırlanan oturum değerleri yine reddedilir. Bu mesajı, o eşin özetleri reddedilirken
   * bu cihazın başlattığı tur getirir (tur iki yöne de veri taşır).
   */
  private noteSessionMessage(peerId: string, sentAt: number): void {
    this.clockOffsets.set(peerId, sentAt - this.state.now());
    const window = this.summaryWindows.get(peerId);
    if (window && sentAt < window.floor) {
      window.newest = sentAt;
      window.floor = sentAt - SUMMARY_WINDOW_MS;
    }
  }

  /** Oturumu tüketir; bilinmeyen, kullanılmış, süresi dolmuş veya başka cihaza ait oturumu reddeder. */
  private takeSession(nonce: string, peerId: string): PendingSession {
    const session = this.sessions.get(nonce);
    this.sessions.delete(nonce);
    if (!session || session.peerId !== peerId || session.expiresAt < this.state.now()) {
      throw new SyncProtocolError('Eşitleme oturumu bulunamadı, kullanılmış veya süresi dolmuş.');
    }
    return session;
  }

  private async respondToSummary(sender: DevicePublicInfo, summary: SummaryMessage): Promise<SealedEnvelope> {
    const limit = this.state.maxRecordsPerMessage;
    const theirs = new Map(summary.records);
    // Eskiden yeniye sıralanır: sınır aşılırsa önce eski farklar gider, ileri tarihliler sona kalır
    const toSend = Array.from(this.state.index)
      .filter(([id, entry]) => {
        const their = theirs.get(id);
        return isRecordId(id) && (their === undefined || HybridLogicalClock.compare(entry.hlc, their) > 0);
      })
      .sort(([, a], [, b]) => HybridLogicalClock.compare(a.hlc, b.hlc))
      .map(([id]) => id);
    const wanted = summary.records
      .filter(([id, hlc]) => {
        const mine = this.state.index.get(id);
        return !mine || HybridLogicalClock.compare(hlc, mine.hlc) > 0;
      })
      .sort(([, a], [, b]) => HybridLogicalClock.compare(a, b))
      .map(([id]) => id);
    const theirOps = new Set(summary.ops);

    return this.seal(sender, summary.session, {
      type: 'delta',
      records: await this.load(toSend.slice(0, limit)),
      ops: this.state.registry.getOps().filter((op) => !theirOps.has(op.opId)),
      next: this.openSession(sender.deviceId, 'responder'),
      want: {
        records: wanted.slice(0, limit),
        ops: summary.ops.filter((opId) => !this.state.registry.hasOp(opId)),
      },
      more: toSend.length > limit || wanted.length > limit,
    });
  }

  /**
   * Başka cihazdan gelen (from) ve kayma sınırını aşan işlemler alınmaz, saati ileri atamazlar; saatler uyuşunca yeniden
   * gelir. Bu cihazın kendi işlemi her zaman saklanır: damgası saatin ilerisinde olabilir (çıkarılan cihazın işlemlerini ya
   * da önceki duyuruyu geçen damga; inceleme bulgusu S4), açılışta saati ilerletmez. from: kendi adına uydurulmuş işlem
   * alınmaz. Bir cihazın ML-DSA anahtarı sabitlenince geçersiz kalan işlemler depodan da silinir. Kabul edilen sayısını döner.
   */
  private async applyOps(ops: RegistryOp[], from?: string, covered?: string[]): Promise<number> {
    const acceptable = from === undefined ? ops : ops.filter((op) => this.state.clock.isWithinDrift(op.hlc));
    const { accepted, removed } = await this.state.registry.merge(acceptable, { remote: from !== undefined });
    if (removed.length > 0) await this.state.registryStore.removeMany(removed);
    if (accepted.length === 0 && removed.length === 0) return 0;
    accepted.forEach((op) => this.state.clock.tryReceive(op.hlc));
    if (accepted.length > 0) await this.state.registryStore.putMany(accepted);
    // Cihaz listesi değişti: sayaç da artar (eşin bu cihazın bir halini taşıdığı bilgisi işlemleri de kapsar; mektuplar)
    this.state.arrival = nextArrival(this.state.arrival) ?? this.state.arrival;
    this.emit({ records: [], ops: accepted, from, ...(covered && { covered }), ...(removed.length > 0 && { removedOps: removed }) });
    return accepted.length;
  }

  /** Sadece eldekinden yeni kayıtlar yazılır; yazılan sayısını döner. */
  private async applyRecords(records: VaultRecord<P>[], from: string, covered?: string[]): Promise<number> {
    const acceptable = records.filter((record) => this.state.clock.isWithinDrift(record.hlc));
    const accepted = selectNewer(this.state.index, acceptable).map(withCheckedHistory);
    accepted.forEach((record) => this.state.clock.tryReceive(record.hlc));
    const conflicts = await this.overwrittenEdits(accepted);
    // Ezilen hal, üstüne yazılmadan önce saklanır: arada kapanan uygulama onu kaybettirmez (yeniden gelen hal yine bulur)
    if (conflicts.length > 0) await this.state.conflicts?.putMany(conflicts);
    // Silinen kayıt da üstüne yazılmadan önce verilir (son silinenler)
    const removals = await this.remoteRemovals(accepted);
    if (removals.length > 0) await this.state.onRemoteRemovals?.(removals);
    const superseded = this.supersededRemovals(accepted);
    if (superseded.length > 0) await this.state.onSupersededRemovals?.(superseded);
    await this.persist(accepted, from, covered, conflicts.map(({ lost }) => lost.id));
    return accepted.length;
  }

  /**
   * Gelen hallerin ezeceği, bu cihazda yapılmış ve gelen halin üstüne kurulmadığı değişiklikler (inceleme bulgusu S7):
   * iki cihaz kaydı birbirini görmeden değiştirdi, son yazan kazandı. Yalnız değişikliği yapan cihaz saklar ve bildirir
   * (onu aktaran değil): bir çakışma bir kez bildirilir. Geçmişi olmayan gelen hal (önceki sürüm) bilinmiyor sayılır.
   * Ezilen silme işareti saklanmaz: kayıt geri gelir, kaybolan içerik yok.
   */
  private async overwrittenEdits(incoming: readonly VaultRecord<P>[]): Promise<RecordConflict[]> {
    if (!this.state.conflicts) return [];
    const found: RecordConflict[] = [];
    for (const record of incoming) {
      const current = this.state.index.get(record.id);
      if (!record.history || !current || current.deleted) continue;
      if (HybridLogicalClock.nodeIdOf(current.hlc) !== this.deviceId || covers(record.history, current.hlc)) continue;
      const lost = await this.state.records.get(record.id);
      if (lost && lost.hlc === current.hlc) found.push({ lost, winner: record.hlc, at: this.state.now() });
    }
    return found;
  }

  /** Gelen silme işaretlerinin ezeceği, bu cihazda silinmemiş ve okunabilen kayıtlar (onRemoteRemovals verildiyse). */
  private async remoteRemovals(incoming: readonly VaultRecord<P>[]): Promise<RemoteRemoval[]> {
    if (!this.state.onRemoteRemovals) return [];
    const found: RemoteRemoval[] = [];
    for (const record of incoming) {
      const current = this.state.index.get(record.id);
      if (!record.deleted || !current || current.deleted) continue;
      const lost = await this.state.records.get(record.id);
      if (lost && lost.hlc === current.hlc && !lost.deleted) found.push({ lost, by: record.hlc });
    }
    return found;
  }

  /** Bu cihazdaki silme işaretinin üstüne, arada geri gelen kayıttan kurulmuş gelen silmeler (onSupersededRemovals). */
  private supersededRemovals(incoming: readonly VaultRecord<P>[]): string[] {
    if (!this.state.onSupersededRemovals) return [];
    return incoming
      .filter((record) => {
        const current = this.state.index.get(record.id);
        return record.deleted && current?.deleted && (!record.history || covers(record.history, current.hlc));
      })
      .map((record) => record.id);
  }

  /**
   * Yerel yazma: kaydın bu cihazdaki damgasını geçen damga ve üstüne yazdığı halin geçmişine (base) eklenen yeni damga.
   * stored: dizinde olmayan (okunamayan) kaydın diskteki damgası.
   */
  private localWrite(id: string, base: readonly string[], write: { payload: P } | { deleted: true }, stored?: string): VaultRecord<P> {
    const hlc = this.stampFor(id, stored);
    const history = nextHistory(base, hlc);
    return 'deleted' in write ? { id, hlc, deleted: true, history } : { id, hlc, deleted: false, payload: write.payload, history };
  }

  /**
   * Yerel yazmanın üstüne yazdığı halin geçmişi, diskteki halden (silme işareti ve okunamayan kayıt dahil): geçmişi yoksa
   * ya da açılmıyorsa yalnız onun damgası (önceki sürümün yazdığı hal). Kayıt yoksa boş.
   */
  private async baseHistory(id: string): Promise<string[]> {
    const stored = await this.state.records.get(id);
    if (!stored) return [];
    const history = await this.state.cipher.decryptHistory(stored).catch(() => undefined);
    return historyOf(history, stored.hlc) ?? [stored.hlc];
  }

  /**
   * Yerel yazmanın damgası: kaydın bu cihazdaki damgasından (silme işareti dahil) büyük. Saat geride kaldıysa ya da kaydın
   * damgası ileri tarihliyse de yazma eşlerde kaybolmaz (inceleme bulgusu S4).
   */
  private stampFor(id: string, stored?: string): string {
    return this.state.clock.nowAfter(latest([this.state.index.get(id)?.hlc, stored].filter(isString)));
  }

  /** Mesajın girdileri damgayı atan cihaza göre: kayma sınırını aşan var mı (clockRejectionsFrom). */
  private noteClockRejections(records: readonly VaultRecord<P>[], ops: readonly RegistryOp[]): void {
    const counts = new Map<string, number>();
    for (const hlc of [...records.map((record) => record.hlc), ...ops.map((op) => op.hlc)]) {
      const author = HybridLogicalClock.nodeIdOf(hlc);
      if (author === undefined || author === this.deviceId) continue;
      counts.set(author, (counts.get(author) ?? 0) + (this.state.clock.isWithinDrift(hlc) ? 0 : 1));
    }
    counts.forEach((count, author) => {
      if (count > 0) this.clockRejections.set(author, count);
      else this.clockRejections.delete(author);
    });
  }

  private async persist(records: VaultRecord<P>[], from?: string, covered?: string[], conflicts: string[] = []): Promise<void> {
    if (records.length === 0) return;
    const { summarizer } = this.state;
    const summaries = await Promise.all(
      records.map((record) =>
        summarizer && !record.deleted && record.payload !== undefined ? summarizeSafely(summarizer, record.payload) : undefined
      )
    );
    // Geliş sırası kayıtla aynı yazmada (sync/arrival.ts); sayaç dolduysa sürüm sırasız yazılır, hiçbir eşte sayılmaz
    const n = nextArrival(this.state.arrival);
    const encrypted = await Promise.all(records.map((record, index) => this.state.cipher.encryptRecord(record, summaries[index])));
    // Getiren eş de (src): sürüm onda da var (POSTA_VE_BULUT.md 3.8 › Kaynak); kendi yazmasında yok
    const stored = encrypted.map((record) => ({ ...record, ...(n !== undefined && { n }), ...(from !== undefined && { src: from }) }));
    await this.state.records.putMany(stored);
    // Sayaç dizinle aynı adımda ilerler: bildiklerini sayaçtan sonra okuyan bu sürümleri de görür
    if (n !== undefined) this.state.arrival = n;
    stored.forEach((record, index) => {
      this.state.index.set(record.id, { hlc: record.hlc, deleted: record.deleted, n: n ?? UNKNOWN_ARRIVAL, ...(from !== undefined && { src: from }) });
      this.state.unreadable.delete(record.id);
      const summary = summaries[index];
      if (summary === undefined) this.state.summaries.delete(record.id);
      else this.state.summaries.set(record.id, summary);
    });
    this.emit({ records, ops: [], from, ...(covered && { covered }), ...(conflicts.length > 0 && { conflicts }) });
  }

  /** Geri doldurma (open): kayıt diskte ve dizinde hâlâ aynı damga ve şifreli içerikteyse özeti eklenir; olay yayılmaz. */
  private async writeSummaries(entries: SummaryBackfill<S>[]): Promise<void> {
    const updated: StoredRecord[] = [];
    for (const { id, hlc, iv, summary } of entries) {
      const current = await this.state.records.get(id);
      if (!current || current.deleted || current.hlc !== hlc || current.iv !== iv || this.state.index.get(id)?.hlc !== hlc) continue;
      updated.push(await this.state.cipher.withSummary(current, summary));
    }
    if (updated.length > 0) await this.state.records.putMany(updated);
  }

  private emit(change: EngineChange<P>): void {
    this.changeListeners.forEach((listener) => {
      try {
        listener(change);
      } catch {
        // Dinleyicinin hatası yazmayı bozmaz
      }
    });
  }

  /** Gönderilecek kayıtlar: halin geçmişiyle (yoksa geçmişsiz gider: alıcı bilinmiyor sayar). */
  private async load(ids: string[]): Promise<VaultRecord<P>[]> {
    const result: VaultRecord<P>[] = [];
    for (const id of ids) {
      const stored = await this.state.records.get(id);
      const record = stored && (await this.decrypt(stored));
      if (record) result.push(record);
    }
    return result;
  }

  /**
   * Çözülemeyen kayıt bozuk sayılır ve dizinden çıkarılır; böylece eşitlemede karşı taraftan yeniden istenir. Halin
   * geçmişi de çözülür; açılmayan geçmiş kaydı bozmaz, yok sayılır (hal yalnız kendi damgasıyla sayılır).
   */
  private async decrypt(stored: StoredRecord): Promise<VaultRecord<P> | undefined> {
    let record: VaultRecord<P>;
    try {
      record = await this.state.cipher.decryptRecord<P>(stored);
    } catch {
      this.state.unreadable.add(stored.id);
      this.state.index.delete(stored.id);
      this.state.summaries.delete(stored.id);
      return undefined;
    }
    const history = historyOf(await this.state.cipher.decryptHistory(stored).catch(() => undefined), stored.hlc);
    return history ? { ...record, history } : record;
  }
}

interface SummaryBackfill<S> {
  id: string;
  hlc: string;
  /** Tam içeriğin IV'si: kayıt arada yeniden yazıldıysa özet eklenmez. */
  iv: string;
  summary: S;
}

/** Gelen halin geçmişi halin damgasına göre süzülür; geçersizse düşer (hal bilinmiyor sayılır). */
function withCheckedHistory<P>(record: VaultRecord<P>): VaultRecord<P> {
  const { history: given, ...rest } = record;
  const history = historyOf(given, record.hlc);
  return history ? { ...rest, history } : rest;
}

async function summarizeSafely<P, S>(summarizer: RecordSummarizer<P, S>, payload: P): Promise<S | undefined> {
  try {
    return await summarizer.summarize(payload);
  } catch {
    return undefined;
  }
}

/**
 * Cihaz listesi bu cihazın gözüyle: kimliğin tablosu ve doğrulayabildiği imza algoritmalarıyla (AGENTS.md 3.14). Depodan
 * okunup artık geçersiz kalan işlem (çalışma ortamı destek kazandı, anahtarı bilinen cihazın onaysız klasik işlemi) depodan
 * silinir.
 */
async function loadRegistry(identity: DeviceIdentity, ops: RegistryOp[], store: RegistryStore): Promise<DeviceRegistry> {
  const registry = await DeviceRegistry.load(identity.publicInfo, ops, DeviceRegistry.optionsFor(identity));
  if (registry.removedOnLoad.length > 0) await store.removeMany(registry.removedOnLoad);
  return registry;
}

function latest(hlcs: readonly string[]): string | undefined {
  return hlcs.reduce<string | undefined>(
    (max, hlc) => (max === undefined || HybridLogicalClock.compare(hlc, max) > 0 ? hlc : max),
    undefined
  );
}

/** Zarfın boyu: açık parçaların ve listelerin (KEM şifreli metinleri, şifreli imzalar) metin uzunlukları. */
function envelopeLength(envelope: SealedEnvelope): number {
  if (!envelope || typeof envelope !== 'object') return 0;
  const text = (value: unknown): number => (typeof value === 'string' ? value.length : 0);
  const list = (value: unknown, field: string): number =>
    Array.isArray(value)
      ? value.reduce<number>((total, entry) => total + (isObject(entry) ? text(entry.alg) + text(entry[field]) : 0), 0)
      : 0;
  return text(envelope.epk) + text(envelope.sid) + text(envelope.ct) + list(envelope.kem, 'ct') + list(envelope.sg, 'sig');
}

const isNonce = (value: unknown): value is string => typeof value === 'string' && NONCE_PATTERN.test(value);

/**
 * Mesajın çerçevesini sıkı doğrular; tek tek geçersiz kayıt ve işlem girdileri ise atlanır.
 * Böylece güvenilir ama hatalı bir cihazdaki tek bir bozuk kayıt, eşitlemenin tamamını durdurmaz.
 */
function parseMessage<P>(text: string): SyncMessage<P> {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new SyncProtocolError('Mesaj çözümlenemedi.');
  }
  const invalid = new SyncProtocolError('Mesaj beklenen yapıda değil.');
  if (
    !isObject(value) ||
    !isNonce(value.session) ||
    typeof value.sentAt !== 'number' ||
    !Number.isFinite(value.sentAt) ||
    !Array.isArray(value.records) ||
    !Array.isArray(value.ops)
  ) {
    throw invalid;
  }
  const header: MessageHeader = { session: value.session, sentAt: value.sentAt };

  if (value.type === 'summary') {
    return { ...header, type: 'summary', records: value.records.filter(isSummaryEntry), ops: value.ops.filter(isString) };
  }
  if (value.type !== 'delta') {
    throw invalid;
  }
  const { next, want } = value;
  if (next !== undefined && !isNonce(next)) {
    throw invalid;
  }
  if (want !== undefined && !(isObject(want) && Array.isArray(want.records) && Array.isArray(want.ops))) {
    throw invalid;
  }
  return {
    ...header,
    type: 'delta',
    records: value.records.filter(isVaultRecord) as VaultRecord<P>[],
    ops: value.ops.filter(isObject) as unknown as RegistryOp[],
    next,
    want: want && {
      records: (want.records as unknown[]).filter(isRecordId),
      ops: (want.ops as unknown[]).filter(isString),
    },
    more: value.more === true,
  };
}

/** Mektup: güncelleme ya da durum; oturumlu mesajlar (özet, fark) burada kabul edilmez. */
function parseLetter<P>(text: string): UpdateMessage<P> | StatusMessage {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new SyncProtocolError('Mesaj çözümlenemedi.');
  }
  if (
    !isObject(value) ||
    (value.type !== 'update' && value.type !== 'status') ||
    typeof value.sentAt !== 'number' ||
    !Number.isFinite(value.sentAt) ||
    !Array.isArray(value.records) ||
    !Array.isArray(value.ops)
  ) {
    throw new SyncProtocolError('Mesaj beklenen yapıda değil.');
  }
  if (value.type === 'status') {
    return {
      type: 'status',
      records: value.records.filter(isSummaryEntry),
      ops: value.ops.filter(isString),
      ...(isDigest(value.digest) && { digest: value.digest }),
      sentAt: value.sentAt,
      ...tableFields(parseSeen(value.seen), parseBoxes(value.boxes), parseInbox(value.inbox)),
    };
  }
  const introduced = parseIntroduced(value.introduced);
  return {
    type: 'update',
    records: value.records.filter(isVaultRecord) as VaultRecord<P>[],
    ops: value.ops.filter(isObject) as unknown as RegistryOp[],
    sentAt: value.sentAt,
    // Önceki sürüm yazmaz: alan cihaz eskisi gibi herkese aktarır
    ...(Array.isArray(value.covered) && {
      covered: value.covered.filter((id): id is string => isString(id) && id.length > 0).slice(0, MAX_COVERED),
    }),
    ...tableFields(parseSeen(value.seen), parseBoxes(value.boxes), parseInbox(value.inbox)),
    ...(introduced && { introduced }),
  };
}



/** Diskten okunan kaynak (StoredRecord.src): boş olmayan, cihaz kimliği uzunluğunda metin; değilse yok sayılır. */
function isSource(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 200;
}
