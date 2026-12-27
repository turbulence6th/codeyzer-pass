import { DeviceIdentity } from '../crypto/DeviceIdentity';
import { ALGORITHMS, AlgorithmTable, byAlg, entryOf, isAlgSignatureList, signatureSpecs, specOf } from '../crypto/algorithms';
import { sha256 } from '../crypto/primitives';
import { isAppVersion } from '../appVersion';
import { base64UrlToBytes, bytesToBase64Url, canonicalJson, utf8ToBytes } from '../encoding';
import { IdentityError } from '../errors';
import { HybridLogicalClock } from '../hlc';
import type { AlgKey, AlgSignature, DevicePublicInfo, RegistryOp } from '../types';

const OP_ID_BYTES = 16;
/**
 * İlk değerlendirmeden sonra çıkarmalar değişmeyene kadar yinelenen tur sayısı (saldırı yokken bir ya da iki tur); bu
 * kadarında yakınsamazsa çıkarmalar birleştirilerek sürer (assess; inceleme bulgusu S25).
 */
const MAX_ASSESS_ROUNDS = 4;
/** Kuantuma dayanıklı imzanın bağlamı: imzalanan metin [bağlam, algoritma, gövde] (UTF-8 JSON); zarfın imzasıyla karışmaz. */
const SIGNATURE_CONTEXT = 'codeyzer-cihaz-listesi-imza-v1';
/**
 * Bir işlemin en büyük boyu (JSON'u, bilinmeyen alanlarıyla, UTF-8 bayt; inceleme bulgusu S24). Bugünkü en büyük işlem
 * ~13 KB (ML-KEM ve ML-DSA anahtarlı, imzalı duyuru); sınır gelecekteki büyük imzalara da yer bırakır (SLH-DSA-256f'in
 * imzası ~50 KB). Önceden yalnız alan sınırları vardı: ad ve bilinmeyen alanlar sınırsızdı, bir işlem megabaytlarca olabilirdi.
 */
const MAX_OP_BYTES = 256 * 1024;
/**
 * Başkasından gelen, listede olmayanın (üye olmayan) işlemlerinden saklananların toplam boyu (S24): etkisizdirler, yalnız
 * sırasız gelen mektup için tutulurlar (birkaç işlem). Fazlası alınmaz, aktarılmaz.
 */
const MAX_OUTSIDER_BYTES = 2 * 1024 * 1024;

type UnsignedOp = Omit<RegistryOp, 'opId' | 'signature' | 'algSignatures'>;

/** Bir imza algoritmasının imzasını doğrulayan işlev (DeviceIdentity.verifyWith). */
export type SignatureVerifier = (alg: string, publicKey: string, signature: Uint8Array, message: Uint8Array) => Promise<boolean>;

export interface RegistryOptions {
  /** Bu cihazın bildiği algoritmalar (cihaz bilgisinin doğrulanması ve üye görünümü); verilmezse ALGORITHMS. */
  algorithms?: AlgorithmTable;
  /**
   * Bu cihazın imza algoritmalarındaki kendi açık anahtarları (AGENTS.md 3.14): cihaz bu algoritmaların imzalarını doğrular
   * (desteklenenler; verify de verilmeli), başkasından gelen, bu cihaz adına işlemi de ancak bunların hepsiyle imzalıysa
   * alır. Boşsa ya da verilmezse liste klasik kurallarla (ECDSA) değerlendirilir: desteklemeyen çalışma ortamı.
   */
  signatureKeys?: readonly AlgKey[];
  verify?: SignatureVerifier;
}

/**
 * merge'ün sonucu: kabul edilen (saklanacak) yeni işlemler, ve daha önce kabul edilmişken artık geçersiz kalıp atılanlar
 * (opId). accepted, sakladığı kopyanın yerini alan daha iyi kopyayı da içerir (aynı opId, imzaları kesin üst küme).
 */
export interface MergeResult {
  accepted: RegistryOp[];
  removed: string[];
}

/**
 * Bir cihaz için bir imza algoritmasında sabitlenenden başka bir anahtar bildirildi (AGENTS.md 3.14): başka anahtarlı
 * kefalet ya da kanıtlı duyuru. Sabitleme değişmez; durum arayüzde görünür. Saldırı yokken olmaz: bir cihaz ele geçmiş ya
 * da kuantum bilgisayarlı biri bir cihaz adına duyuru uydurmuş olabilir.
 */
export interface KeyConflict {
  deviceId: string;
  /** Başka anahtarı bildiren cihazlar (kefil; duyuruysa cihazın kendisi), kimliğe göre sıralı. */
  reportedBy: string[];
}

/** Motorun ve arayüzün kullandığı salt okunur görünüm. */
export type RegistryView = Pick<
  DeviceRegistry,
  | 'isTrusted'
  | 'getDevice'
  | 'trustedDevices'
  | 'trustedPeers'
  | 'isSelfRemoved'
  | 'isRemoved'
  | 'addedBy'
  | 'introducer'
  | 'dependentsOf'
  | 'announcedSelf'
  | 'getOps'
  | 'getOpsByIds'
  | 'hasOp'
  | 'keyConflicts'
  | 'newerPeers'
>;

interface Evaluation {
  /** Kendisi hariç, geçerli eklemelerle ulaşılabilen (çıkarılmış olsa bile) cihazlar. */
  members: Map<string, DevicePublicInfo>;
  /** Çıkarılan cihaz → çıkarılma anı (HLC). */
  removedAt: Map<string, string>;
  addedBy: Map<string, Set<string>>;
  /** Geçerli eklemeler: yapan çıkarılmadıysa hepsi, çıkarıldıysa çıkarılma anından öncekiler. */
  validAdds: RegistryOp[];
  /** Cihaz → onu kasaya ekleyen işlem (introducer). */
  introductions: Map<string, Introduction>;
  /** En son duyurusunda bu sürümün bilmediği bir algoritmanın anahtarını veren cihazlar (newerPeers). */
  ahead: Set<string>;
}

/** Bir cihazın, bu cihazın gözüyle kasaya hangi işlemle girdiği: kabul sırasındaki yeri ve bu cihazdan uzaklığı. */
interface Membership {
  /** Üye olduğu işlemin kabul sırasındaki yeri (bu cihaz -1). */
  at: number;
  depth: number;
}

/** Cihaz → algoritma → sabitlenmiş açık anahtar. */
type Pins = Map<string, Map<string, string>>;

interface SignatureAssessment {
  pins: Pins;
  /** Cihazın eşleşmede doğrulanan anahtarlarının kaynağı (bu cihazın ya da bir kefilin eşleşme işlemi; KEM anahtarları). */
  sources: Map<string, RegistryOp>;
  invalid: Set<string>;
  /** Saklanan ama sayılmayan işlemler: sabitlenenden başka anahtarı kanıtlı duyuran. */
  disputed: Set<string>;
  conflicts: Map<string, Set<string>>;
}

interface Assessment {
  evaluation: Evaluation;
  invalid: Set<string>;
  pins: Pins;
  conflicts: Map<string, Set<string>>;
}

/** Bir cihazı kasaya hangi cihazın, ne zaman eklediği. */
export interface Introduction {
  /** Ekleyen cihaz, eklediği andaki bilgisiyle (adı sonradan değişmiş olabilir). */
  by: DevicePublicInfo;
  /** Eklemenin HLC zaman damgası (ekleyenin saatiyle). */
  hlc: string;
}

/** Üye görünümünü kurmak için: bu cihazın bildiği algoritmalar, desteklediği imza algoritmaları ve kaynaklardan anahtarlar. */
interface KeyView {
  algorithms: AlgorithmTable;
  supported: ReadonlySet<string>;
  pins: Pins;
  sources: Map<string, RegistryOp>;
}

/**
 * Güvenilir cihaz listesi. Her değişiklik (ekleme/çıkarma) yapan cihazın imzasını taşıyan bir işlemdir;
 * işlemler bir küme olarak birleşir ve aynı işlem kümesine sahip her cihaz aynı sonuca ulaşır.
 *
 * Kurallar:
 * - Cihaz kendine her zaman güvenir; QR eşleşmesinde iki taraf birbirini imzalı olarak ekler.
 * - Güven geçişlidir: güvenilen bir cihazın eklediği cihaza da güvenilir. Eklemelerin zaman sırası önemsizdir.
 * - Çıkarma kalıcıdır ve çıkarma anından (HLC) itibaren geçerlidir: çıkarılan cihazın o andan sonraki
 *   işlemleri geçersizdir, öncekiler geçerli kalır. Çıkarılan cihaz yeniden eklenemez; yeni kimlikle eşleşmelidir.
 * - Kendini çıkarma (kasasını silen cihaz, KASA_VE_ANAHTARLAR.md 3.16) olağan çıkarmadır: yapan ve hedef aynı cihaz,
 *   çıkarılma anı işlemin kendi anı (o andaki başka işlemi de geçersiz). Ayrı kural yoktur; imza kuralları aynı.
 * - Bir cihazın bilgisi onu ekleyen en son işlemden gelir (ad değişikliğini cihaz kendine ekleme işlemiyle duyurur). Üye
 *   görünümü yalnız beş temel alanı, bilinen algoritmaların etkin anahtarlarını (algKeys) ve cihazın kendi en son duyurusundaki
 *   Codeyzer Pass sürümünü (appVersion) taşır. KEM anahtarları cihazın
 *   kendi imzaladığı en son duyurudan alınır (anahtarsız duyuru geri çeker): sonraki bir ekleme onları silemez, başka bir
 *   cihaz da uyduramaz. Cihaz henüz duyurmadıysa eşleşmede doğrulanan anahtarları geçerlidir: bu cihazın kendi eşleşme
 *   işlemindeki, ya da (doğrulayan cihazda) kefilin imzalı işlemindeki (3.14).
 *
 * Bilinen sınır: zaman damgaları imzalayan cihazın beyanıdır. Ele geçirilmiş ama henüz çıkarılmamış bir cihaz
 * geriye tarihli işlem imzalayabilir; imza anahtarı elde kaldıkça çıkarıldıktan sonra da, çıkarılma anından eski
 * tarihli bir eklemeyi çıkarmayı henüz duymamış bir cihaza verebilir. Arayüz bu yüzden cihazı çıkarırken
 * dependentsOf() ile yalnız onun üzerinden tanınan cihazları gösterip birlikte çıkarılmalarını önerir (çıkarma anında
 * bilinenler). Kesin çözüm işlemleri nedensel (hash zinciri) bağlamaktır.
 *
 * Kuantuma dayanıklı imzalar (AGENTS.md 3.14 › Algoritma çevikliği), bu cihazın desteklediği her imza algoritması için ayrı
 * ayrı (RegistryOptions.signatureKeys; desteklemediği ya da bilmediği algoritmalar hiçbir şey istemez, hiçbir şey
 * sabitlemez, imzaları ve anahtarları işlemde aynen kalır): bir cihazın o algoritmadaki anahtarı ilk kaynağından
 * sabitlenir (assessSignatures): bu cihazın kendi eşleşme işlemi, ya da kabul sırasıyla, listede ve anahtarı sabitlenmiş,
 * çıkarılmamış bir kefilin, kefilin sabitlenmiş bütün anahtarlarıyla imzalı eşleşme işlemi, ya da cihazın kendi imzaladığı
 * ve o algoritmanın anahtarıyla da imzalı (sahip olduğunun kanıtı) duyurusu. Listede olmayan cihazın işlemi sabitlemeye
 * girmez; sonraki kaynak var olan sabitlemeyi değiştirmez, çelişki olarak görünür (keyConflicts). Anahtarı sabitlenen
 * cihazın her işlemi o anahtarla da imzalı olmalı; değilse ancak cihazın duyurularındaki o algoritmanın önceki işlem
 * listesindeyse (priorOps: algoritmayı almadan önce imzaladıkları) geçerlidir. Anahtarı kaldıran duyuru, imzası silinmiş ya
 * da başka anahtarla imzalı işlem, kanıtsız duyuru geçersizdir. Anahtar gelince geçersiz kalan, önceden kabul edilmiş işlem
 * atılır (merge › removed; motor depodan da siler): geçiş anında uydurulan klasik işlem duyuru gelince düşer. Başkasından
 * gelen, bu cihaz adına işlem ancak bu cihazın bütün imza algoritmalarıyla imzalıysa alınır. Listede olmayan cihazın işlemi
 * saklanır ve aktarılır ama etkisizdir: işlem kümesi her cihazda aynı kalır (aynı küme, aynı sonuç), sırasız gelen mektup
 * yeniden istenmez; cihaz üye olunca işlemi o anda gelmiş sayılır. Bilinmeyen alanlar hiçbir şey sabitlemez: işlem klasik
 * imzasıyla ve bilinen algoritmaların kurallarıyla değerlendirilir.
 *
 * Boyut (inceleme bulgusu S24): işlem en çok MAX_OP_BYTES; başkasından gelen, listede olmayanın işlemlerinden en çok
 * MAX_OUTSIDER_BYTES'lık kısmı saklanır (outsidersOverLimit). Çıkarılan cihazın çıkarılma anından sonraki işlemleri
 * sınırlanmaz: karşılıklı çıkarma ve anahtar sabitleme onlara bakar, damgasını geriye alan saldırgana karşı da işe yaramazdı.
 */
export class DeviceRegistry {
  private ops = new Map<string, RegistryOp>();
  private evaluation: Evaluation;
  /** Doğrulayan cihazda: cihaz → desteklenen algoritmalardaki sabitlenmiş açık anahtarları. */
  private pins: Pins = new Map();
  /** Doğrulayan cihazda: anahtar çelişkisi olan cihaz → başka anahtarı bildirenler (keyConflicts). */
  private conflicts = new Map<string, Set<string>>();
  /** Bu cihazın bildiği algoritmalar. */
  private readonly algorithms: AlgorithmTable;
  /** Bu cihazın desteklediği (doğrulayabildiği) imza algoritmalarındaki kendi açık anahtarları; klasik kurallarda boş. */
  private readonly ownKeys: ReadonlyMap<string, string>;
  /** Açılışta depodan okunup artık geçersiz olduğu için atılan işlemler (motor depodan da siler). */
  removedOnLoad: string[] = [];

  private constructor(
    private readonly self: DevicePublicInfo,
    private readonly options: RegistryOptions
  ) {
    this.algorithms = options.algorithms ?? ALGORITHMS;
    const known = new Set(signatureSpecs(this.algorithms).map((spec) => spec.id));
    this.ownKeys = new Map(
      options.verify ? (options.signatureKeys ?? []).filter((entry) => known.has(entry.alg)).map((entry) => [entry.alg, entry.key]) : []
    );
    this.evaluation = evaluate(self, [], this.keyView(new Map(), new Map()));
  }

  /** Depodaki işlemler: bu cihazın kendi işlemleri güvenilir sayılır (depo cihazın kendisidir). */
  static async load(self: DevicePublicInfo, ops: readonly RegistryOp[] = [], options: RegistryOptions = {}): Promise<DeviceRegistry> {
    const registry = new DeviceRegistry(self, options);
    registry.removedOnLoad = (await registry.mergeOps(ops, false)).rejected;
    return registry;
  }

  /** Kimliğin gözüyle seçenekler: tablosu, imza algoritmalarındaki anahtarları ve doğrulayıcısı. */
  static optionsFor(identity: DeviceIdentity): RegistryOptions {
    return {
      algorithms: identity.algorithms,
      signatureKeys: identity.signatureKeys,
      verify: (alg, publicKey, signature, message) => identity.verifyWith(alg, publicKey, signature, message),
    };
  }

  static async createAddOp(actor: DeviceIdentity, target: DevicePublicInfo, hlc: string): Promise<RegistryOp> {
    if (!(await DeviceIdentity.verifyPublicInfo(target, actor.algorithms))) {
      throw new IdentityError('Eklenecek cihazın bilgileri doğrulanamadı.');
    }
    return signOp(actor, { v: 1, kind: 'add', actor: actor.publicInfo, target, targetId: target.deviceId, hlc });
  }

  static createRemoveOp(actor: DeviceIdentity, targetId: string, hlc: string): Promise<RegistryOp> {
    return signOp(actor, { v: 1, kind: 'remove', actor: actor.publicInfo, targetId, hlc });
  }

  /**
   * Cihazın bu algoritmanın imzası olmadan imzaladığı işlemlerinin özetleri (imzalanan gövdenin SHA-256'sı): duyurunun o
   * algoritma için önceki işlem listesi (priorOps). Aralık 2026'dan önceki, eski alanlı işlemleri de içerir: yeni anahtarı
   * duyuran cihazın o işlemleri eşlerde geçerli kalır.
   */
  static async priorOpsOf(deviceId: string, alg: string, ops: readonly RegistryOp[]): Promise<string[]> {
    const own = ops.filter((op) => op.actor.deviceId === deviceId && entryOf(op.algSignatures, alg) === undefined);
    return Promise.all(own.map(bodyDigest));
  }

  /**
   * İmzayı, işlem kimliğini, imza listesinin biçimini ve içindeki cihaz bilgilerinin anahtarlara bağlılığını doğrular
   * (kuantuma dayanıklı imzaların kendisi değerlendirmede denetlenir). Bilinen algoritmaların anahtar boyutları verilen
   * tablodan.
   */
  static async verifyOp(op: RegistryOp, algorithms: AlgorithmTable = ALGORITHMS): Promise<boolean> {
    try {
      if (!op || op.v !== 1 || (op.kind !== 'add' && op.kind !== 'remove')) return false;
      if (opSize(op) > MAX_OP_BYTES) return false;
      if (typeof op.targetId !== 'string' || op.targetId.length === 0 || !HybridLogicalClock.isValid(op.hlc)) {
        return false;
      }
      if (op.algSignatures !== undefined && !isAlgSignatureList(op.algSignatures)) return false;
      if (!(await DeviceIdentity.verifyPublicInfo(op.actor, algorithms))) return false;
      if (op.kind === 'add') {
        if (!op.target || op.target.deviceId !== op.targetId) return false;
        if (!(await DeviceIdentity.verifyPublicInfo(op.target, algorithms))) return false;
      } else if (op.target !== undefined) {
        return false;
      }
      const body = utf8ToBytes(canonicalJson(unsignedBody(op)));
      if (op.opId !== (await computeOpId(body))) return false;
      return await DeviceIdentity.verifySignature(op.actor, base64UrlToBytes(op.signature), body);
    } catch {
      return false;
    }
  }

  /** Bu cihazın yaptığı (yerel) ya da depodan okunan işlemleri ekler; kabul edilenleri döner (merge). */
  async addOps(ops: readonly RegistryOp[]): Promise<RegistryOp[]> {
    return (await this.merge(ops)).accepted;
  }

  /**
   * Doğrulanan yeni işlemleri ekler ve güven listesini yeniden hesaplar. remote: işlemler başka cihazdan geldi; bu cihaz
   * adına olup elinde olmayan işlem ancak bu cihazın bütün imza algoritmalarıyla imzalıysa alınır (cihaz kendi işlemlerini
   * bilir: başkasından gelen, kendi adına uydurulmuş işlemi almaz). removed: anahtarı yeni sabitlenen cihazın artık geçersiz
   * kalan işlemleri.
   */
  async merge(ops: readonly RegistryOp[], { remote = false }: { remote?: boolean } = {}): Promise<MergeResult> {
    const { accepted, removed } = await this.mergeOps(ops, remote);
    return { accepted, removed };
  }

  /** Doğrulayan cihazda bu cihazın bir cihaz için o algoritmada sabitlediği anahtar; yoksa ya da desteklenmeyen algoritmada yok. */
  pinnedKey(deviceId: string, alg: string): string | undefined {
    return this.pins.get(deviceId)?.get(alg);
  }

  private async mergeOps(
    ops: readonly RegistryOp[],
    remote: boolean
  ): Promise<{ accepted: RegistryOp[]; removed: string[]; rejected: string[] }> {
    const candidates = new Map<string, RegistryOp>();
    const replacements = new Map<string, RegistryOp>();
    for (const op of ops) {
      if (!op || typeof op.opId !== 'string' || candidates.has(op.opId) || replacements.has(op.opId)) continue;
      const stored = this.ops.get(op.opId);
      if (stored) {
        // Aynı işlemin daha çok imzalı kopyası azının yerini alır: imzası silinmiş kopya önce gelse de işlem imzalı yayılır
        if (isBetterCopy(stored, op, this.self.deviceId) && (await DeviceRegistry.verifyOp(op, this.algorithms))) {
          replacements.set(op.opId, op);
        }
        continue;
      }
      if (!(await DeviceRegistry.verifyOp(op, this.algorithms))) continue;
      if (remote && op.actor.deviceId === this.self.deviceId && !(await this.ownSignatures(op))) continue;
      candidates.set(op.opId, op);
    }
    if (candidates.size === 0 && replacements.size === 0) return { accepted: [], removed: [], rejected: [] };
    // Önce yeni kümeyle değerlendirilir, sonra yerine konur: doğrulayıcı çalışmazsa (DsaUnavailableError) hiçbir şey
    // değişmez, hiçbir şey silinmez
    const next = new Map(this.ops);
    replacements.forEach((op, opId) => next.set(opId, op));
    candidates.forEach((op, opId) => next.set(opId, op));
    const assessment = await this.assess(Array.from(next.values()));
    const removed: string[] = [];
    const rejected: string[] = [];
    for (const opId of assessment.invalid) {
      next.delete(opId);
      (candidates.has(opId) ? rejected : removed).push(opId);
    }
    // Etkisiz oldukları için değerlendirme değişmez: alınmayan, üye olmayanın işlemidir
    const refused = remote ? this.outsidersOverLimit(next, candidates, assessment.evaluation) : new Set<string>();
    refused.forEach((opId) => next.delete(opId));
    this.ops = next;
    this.evaluation = assessment.evaluation;
    this.pins = assessment.pins;
    this.conflicts = assessment.conflicts;
    const accepted = [...candidates.values(), ...replacements.values()].filter(
      (op) => !assessment.invalid.has(op.opId) && !refused.has(op.opId)
    );
    return { accepted, removed, rejected };
  }

  /**
   * Başkasından gelen yeni işlemlerden, listede olmayanın (üye olmayan; çıkarılmış üye değil) olup saklanırsa onların toplamını
   * MAX_OUTSIDER_BYTES'ın üstüne çıkaracak olanlar (inceleme bulgusu S24). Üye olmayanın işlemi etkisizdir ama saklanıp
   * aktarılıyordu: ele geçmiş bir üye uydurduğu kimliklerin işlemleriyle listeyi görünmeden, sınırsız şişirebilirdi, her cihaz
   * saklar ve yeni cihaza taşırdı. Saklananlar atılmaz; alınmayan işlem, cihaz üye olunca aynı ağdaki turun özetinden istenir.
   */
  private outsidersOverLimit(next: Map<string, RegistryOp>, candidates: Map<string, RegistryOp>, evaluation: Evaluation): Set<string> {
    const outsider = (op: RegistryOp) => op.actor.deviceId !== this.self.deviceId && !evaluation.members.has(op.actor.deviceId);
    let total = 0;
    for (const op of next.values()) {
      if (!candidates.has(op.opId) && outsider(op)) total += opSize(op);
    }
    const refused = new Set<string>();
    for (const op of candidates.values()) {
      if (!next.has(op.opId) || !outsider(op)) continue;
      if (total + opSize(op) > MAX_OUTSIDER_BYTES) {
        refused.add(op.opId);
      } else {
        total += opSize(op);
      }
    }
    return refused;
  }

  /**
   * Bu cihaz adına işlem, bu cihazın bütün imza algoritmalarıyla kendi anahtarlarına karşı imzalı mı (yalnız bu cihaz
   * imzalayabilir). İmza algoritması olmayan cihaz başkasından gelen kendi adına işlemi hiç almaz.
   */
  private async ownSignatures(op: RegistryOp): Promise<boolean> {
    if (this.ownKeys.size === 0) return false;
    for (const [alg, key] of this.ownKeys) {
      if (!(await this.signed(op, alg, key))) return false;
    }
    return true;
  }

  private keyView(pins: Pins, sources: Map<string, RegistryOp>): KeyView {
    return { algorithms: this.algorithms, supported: new Set(this.ownKeys.keys()), pins, sources };
  }

  /**
   * İşlem kümesinin değerlendirmesi. Desteklenen imza algoritması yoksa klasik kurallar. Varsa geçerlilik sabitlemelere,
   * sabitlemeler üyeliğe ve çıkarmalara, onlar da geçerli işlemlere bağlıdır: geçersizler çıkarılarak, çıkarmalar
   * değişmeyene kadar yinelenir (saldırı yokken bir ya da iki tur). Her geçiş işlem sayısıyla doğrusaldır (sıralama hariç);
   * geçersiz çıkan işlem geçişi, değişen çıkarmalar turu yineler: saldırıda en kötü durumda işlem sayısının karesi kadar
   * (inceleme bulgusu S25). İmza doğrulamaları işlem, algoritma ve anahtar başına bir kez yapılır, yalnız üyelerin işlemleri
   * için.
   *
   * Yakınsamazsa (yalnız saldırıda: kefili çıkarılınca anahtarı başka kaynaktan sabitlenen cihazın çıkarması kendini geçersiz
   * kılar, çıkarma turdan tura gidip gelir) ilk değerlendirme ve MAX_ASSESS_ROUNDS yinelemeden sonra en kısıtlayıcı sonuç: çıkarmalar birleştirilir (en
   * erken an), bir turda çıkarılan cihaz çıkarılmış kalır, değerlendirme bu çıkarmalar taban olarak sürer. Küme yalnız
   * büyüdüğü için (yeni cihaz ya da daha erken an) en çok çıkarma işlemi sayısı kadar turda durur; sonuçta imzalar raporlanan
   * çıkarmalarla değerlendirilmiştir. Sonuç tabansız da sabit noktaysa (uzun ama yakınsayan zincir) geçersiz işlemler bugünkü
   * gibi silinir; değilse hiçbir işlem silinmez. Önceden dördüncü turun sonucu dönüyordu: imzaları bir önceki turun
   * çıkarmalarıyla değerlendirilmiş, beş tur isteyen bir zincirde çıkarılmış kefilin kefaleti hâlâ sabitliyordu.
   */
  private async assess(all: RegistryOp[]): Promise<Assessment> {
    if (this.ownKeys.size === 0) {
      const view = this.keyView(new Map(), ownPairings(this.self.deviceId, all));
      return { invalid: new Set(), pins: new Map(), conflicts: new Map(), evaluation: evaluate(this.self, all, view) };
    }
    let removedAt = new Map<string, string>();
    let restrictive = false;
    for (let round = 0; ; round++) {
      const excluded = new Set<string>();
      let result = await this.assessSignatures(all, removedAt);
      while (result.invalid.size > 0) {
        result.invalid.forEach((opId) => excluded.add(opId));
        result = await this.assessSignatures(
          all.filter((op) => !excluded.has(op.opId)),
          removedAt
        );
      }
      const disputed = result.disputed;
      const counted = all.filter((op) => !excluded.has(op.opId) && !disputed.has(op.opId));
      const view = this.keyView(result.pins, result.sources);
      const evaluation = evaluate(this.self, counted, view, restrictive ? removedAt : undefined);
      if (sameEntries(evaluation.removedAt, removedAt)) {
        // Taban gerektiyse (gidip gelen değerlendirme) hiçbir işlem silinmez: geçersiz sayılanlar sayılmaz ama saklanır.
        // Silinen işlem çıkarmanın gerekçesini de götürür, sonraki açılışta sonuç tersine dönerdi.
        const settled = !restrictive || sameEntries(evaluate(this.self, counted, view).removedAt, removedAt);
        return { invalid: settled ? excluded : new Set(), pins: result.pins, conflicts: result.conflicts, evaluation };
      }
      if (round >= MAX_ASSESS_ROUNDS) restrictive = true;
      removedAt = restrictive ? earliestOf(removedAt, evaluation.removedAt) : evaluation.removedAt;
    }
  }

  /**
   * İmza kuralları (AGENTS.md 3.14), verilen çıkarmalarla, desteklenen her imza algoritması için ayrı:
   * 1. Üyelik anı: her cihazın, bu cihazdan başlayan geçerli eklemelerle kabul sırasında hangi işlemle üye olduğu
   *    (membershipOrder). Üye olmayanın işlemi hiçbir şeye girmez: saklanır ama etkisizdir; cihazı üye olunca o anda gelmiş
   *    sayılır (etkin sıra). Böylece listede olmayan bir "kefil" ya da duyuru sabitlemeye karışamaz, sonradan üye olan
   *    cihazın önceden gelmiş işlemi de daha erken sayılmaz.
   * 2. Sabitleme, etkin sırayla ilk kaynaktan: önce bu cihazın kendi eşleşme işlemi (hedefin desteklenen anahtarları; işlem
   *    hedefin kaynağıdır); sonra bir üyenin eşleşme işlemi (kefil: çıkarılmamış, sabitlenmiş her anahtarıyla imzalı; kefilin
   *    hiç sabitlemesi yoksa ilk sabitlemesine kadar bekler, o an sayılır) ya da cihazın kendi duyurusundaki, o anahtarla da
   *    imzalı (kanıtlı) anahtar, hangisi önce geldiyse. Sonraki kaynak var olan sabitlemeyi değiştirmez: başka anahtar
   *    bildiren kefil ya da kanıtlı duyuru çelişki olarak kaydedilir (keyConflicts, arayüzde görünür). Çelişen kanıtlı duyuru
   *    silinmez ama sayılmaz (disputed): kefil sonradan çıkarılırsa sabitleme kalan kaynaklardan yeniden hesaplanır.
   * 3. Önceki işlemler: cihazın o anahtarla kanıtlı duyurularındaki o algoritmanın priorOps listeleri (birleşim).
   * 4. Geçerlilik: anahtarı sabitlenen üyenin her işlemi o anahtarla imzalı ya da önceki işlem listesinde olmalı; anahtarı
   *    kaldıran duyuru ancak listedeyse geçerli; anahtar iddia edip kanıtı tutmayan duyuru geçersizdir. Bir algoritma
   *    geçersiz diyorsa işlem geçersizdir; değilse biri tartışmalı diyorsa tartışmalıdır.
   * Bu cihazın kendi işlemleri denetlenmez: depodan ya da kendisinden gelir.
   */
  private async assessSignatures(ops: readonly RegistryOp[], removedAt: Map<string, string>): Promise<SignatureAssessment> {
    const selfId = this.self.deviceId;
    const supported = Array.from(this.ownKeys.keys());
    const since = membershipOrder(selfId, ops, removedAt);
    const ordered: RegistryOp[] = [];
    const keys: Array<{ at: number; depth: number; position: number }> = [];
    ops.forEach((op, position) => {
      const member = since.get(op.actor.deviceId);
      if (!member) return;
      ordered.push(op);
      keys.push({ at: Math.max(position, member.at), depth: member.depth, position });
    });
    const order = ordered.map((_, index) => index);
    order.sort((a, b) => keys[a].at - keys[b].at || keys[a].depth - keys[b].depth || keys[a].position - keys[b].position);
    const effective = order.map((index) => ordered[index]);

    const pins: Pins = new Map();
    const sources = new Map<string, RegistryOp>();
    const conflicts = new Map<string, Set<string>>();
    /** Desteklenen algoritmalarda hedefin bildirdiği anahtarlar. */
    const claims = (op: RegistryOp): Array<[string, string]> =>
      supported.flatMap((alg) => {
        const key = claimOf(op, alg);
        return key === undefined ? [] : [[alg, key] as [string, string]];
      });
    for (const op of ops) {
      if (op.actor.deviceId !== selfId || !isPairing(op) || op.targetId === selfId || sources.has(op.targetId)) continue;
      sources.set(op.targetId, op);
      const found = claims(op);
      if (found.length > 0) pins.set(op.targetId, new Map(found));
    }
    // Hiç sabitlemesi olmayan kefillerin eşleşme işlemleri: kefil sabitlenince o anda değerlendirilir
    const waiting = new Map<string, RegistryOp[]>();
    const pin = async (deviceId: string, found: Array<[string, string]>, op: RegistryOp): Promise<void> => {
      const current = pins.get(deviceId) ?? new Map<string, string>();
      const first = current.size === 0;
      for (const [alg, key] of found) {
        const pinned = current.get(alg);
        if (pinned === undefined) {
          current.set(alg, key);
        } else if (pinned !== key) {
          conflicts.set(deviceId, (conflicts.get(deviceId) ?? new Set<string>()).add(op.actor.deviceId));
        }
      }
      if (current.size === 0) return;
      pins.set(deviceId, current);
      if (!first) return;
      const queued = waiting.get(deviceId) ?? [];
      waiting.delete(deviceId);
      for (const vouch of queued) await consider(vouch);
    };
    const consider = async (op: RegistryOp): Promise<void> => {
      const actor = op.actor.deviceId;
      if (actor === selfId) return;
      if (isPairing(op)) {
        // Kefil: listede, çıkarılmamış ve anahtarları sabitlenmiş; işlem sabitlenmiş her anahtarıyla imzalı
        if (op.targetId === selfId || removedAt.has(actor)) return;
        const voucher = pins.get(actor);
        if (!voucher) {
          waiting.set(actor, [...(waiting.get(actor) ?? []), op]);
          return;
        }
        for (const [alg, key] of voucher) {
          if (!(await this.signed(op, alg, key))) return;
        }
        if (!sources.has(op.targetId)) sources.set(op.targetId, op);
        await pin(op.targetId, claims(op), op);
      } else if (isAnnouncement(op)) {
        const proven: Array<[string, string]> = [];
        for (const [alg, key] of claims(op)) {
          if (await this.signed(op, alg, key)) proven.push([alg, key]);
        }
        await pin(actor, proven, op);
      }
    };
    for (const op of effective) await consider(op);

    const prior = new Map<string, Map<string, Set<string>>>();
    for (const op of effective) {
      const actor = op.actor.deviceId;
      const pinned = pins.get(actor);
      if (actor === selfId || !pinned || !isAnnouncement(op)) continue;
      for (const [alg, key] of pinned) {
        if (claimOf(op, alg) !== key || !(await this.signed(op, alg, key))) continue;
        const byAlgorithm = prior.get(actor) ?? new Map<string, Set<string>>();
        const set = byAlgorithm.get(alg) ?? new Set<string>();
        (entryOf(op.target?.priorOps, alg)?.ops ?? []).forEach((digest) => set.add(digest));
        prior.set(actor, byAlgorithm.set(alg, set));
      }
    }
    const invalid = new Set<string>();
    const disputed = new Set<string>();
    for (const op of effective) {
      const actor = op.actor.deviceId;
      if (actor === selfId) continue;
      let verdict: 'valid' | 'disputed' | 'invalid' = 'valid';
      for (const alg of supported) {
        const result = await this.judge(op, alg, pins.get(actor)?.get(alg), prior.get(actor)?.get(alg));
        if (result === 'invalid') {
          verdict = 'invalid';
          break;
        }
        if (result === 'disputed') verdict = 'disputed';
      }
      if (verdict === 'invalid') invalid.add(op.opId);
      if (verdict === 'disputed') disputed.add(op.opId);
    }
    return { pins, sources, invalid, disputed, conflicts };
  }

  /** Bir üye işleminin bir algoritmadaki durumu: o algoritmanın sabitlenmiş anahtarına (key) ve önceki işlemlere göre. */
  private async judge(
    op: RegistryOp,
    alg: string,
    key: string | undefined,
    prior: Set<string> | undefined
  ): Promise<'valid' | 'disputed' | 'invalid'> {
    const claimed = isAnnouncement(op) ? claimOf(op, alg) : undefined;
    // Anahtar iddia eden ama kanıtı tutmayan duyuru (tutsaydı anahtar sabitlenirdi)
    if (key === undefined) return claimed === undefined ? 'valid' : 'invalid';
    const vouched = prior?.has(await bodyDigest(op)) ?? false;
    if (isAnnouncement(op) && claimed !== key) {
      // Anahtarı kaldıran duyuru; algoritmayı almadan önceki (anahtarsız, onaylı) duyurular hariç
      if (claimed === undefined) return vouched ? 'valid' : 'invalid';
      // Başka anahtarı kanıtlı duyuran işlem: sayılmaz, çelişki olarak kalır
      return (await this.signed(op, alg, claimed)) ? 'disputed' : 'invalid';
    }
    return vouched || (await this.signed(op, alg, key)) ? 'valid' : 'invalid';
  }

  /**
   * İşlemin bu algoritmadaki imzası bu anahtarla mı; sonuç işlem nesnesi, algoritma ve anahtar başına saklanır. Doğrulayıcı
   * çalışmazsa (DsaUnavailableError) sonuç saklanmaz, hata yukarı gider: geçersiz imza sayılmaz, birleştirme iptal olur.
   */
  private async signed(op: RegistryOp, alg: string, key: string): Promise<boolean> {
    const verify = this.options.verify;
    const entry = entryOf(op.algSignatures, alg);
    if (!verify || !entry) return false;
    let byKey = signatureResults.get(op);
    if (!byKey) {
      byKey = new Map();
      signatureResults.set(op, byKey);
    }
    const cacheKey = `${alg}\n${key}`;
    let result = byKey.get(cacheKey);
    if (result === undefined) {
      let signature: Uint8Array;
      try {
        signature = base64UrlToBytes(entry.sig);
      } catch {
        signature = new Uint8Array(0);
      }
      result = await verify(alg, key, signature, signatureMessage(alg, unsignedBody(op)));
      byKey.set(cacheKey, result);
    }
    return result;
  }

  /**
   * Listedeki eşlerden, en son duyurusunda bu sürümün bilmediği bir algoritmanın anahtarını verenler (kimliğe göre sıralı):
   * o cihazdaki Codeyzer Pass bu cihazınkinden yeni, bu cihaz o algoritmayı güncelleyince kullanır (KARMA_MUHUR.md 3.14 ›
   * gösterge). Yalnız "güncelle" notu içindir: güvenlik kararına girmez, yeni algoritmanın kanıtı denetlenmez.
   */
  newerPeers(): string[] {
    return Array.from(this.evaluation.ahead)
      .filter((deviceId) => this.isTrusted(deviceId))
      .sort();
  }

  /** Listedeki cihazların anahtar çelişkileri (yalnız doğrulayan cihazda; KeyConflict), cihaz kimliğine göre sıralı. */
  keyConflicts(): KeyConflict[] {
    return Array.from(this.conflicts)
      .filter(([deviceId]) => this.isTrusted(deviceId))
      .map(([deviceId, reporters]) => ({ deviceId, reportedBy: Array.from(reporters).sort() }))
      .sort((a, b) => (a.deviceId < b.deviceId ? -1 : a.deviceId > b.deviceId ? 1 : 0));
  }

  getOps(): RegistryOp[] {
    return Array.from(this.ops.values());
  }

  getOpsByIds(opIds: Iterable<string>): RegistryOp[] {
    const result: RegistryOp[] = [];
    for (const opId of opIds) {
      const op = this.ops.get(opId);
      if (op) result.push(op);
    }
    return result;
  }

  hasOp(opId: string): boolean {
    return this.ops.has(opId);
  }

  isTrusted(deviceId: string): boolean {
    if (deviceId === this.self.deviceId) return true;
    return this.evaluation.members.has(deviceId) && !this.evaluation.removedAt.has(deviceId);
  }

  getDevice(deviceId: string): DevicePublicInfo | undefined {
    if (deviceId === this.self.deviceId) return this.self;
    return this.isTrusted(deviceId) ? this.evaluation.members.get(deviceId) : undefined;
  }

  /** Kendisi dahil güvenilen cihazlar (cihaz kimliğine göre sıralı). */
  trustedDevices(): DevicePublicInfo[] {
    return [this.self, ...this.trustedPeers()].sort(byDeviceId);
  }

  /** Kendisi hariç güvenilen cihazlar (cihaz kimliğine göre sıralı). */
  trustedPeers(): DevicePublicInfo[] {
    return Array.from(this.evaluation.members.values())
      .filter((device) => !this.evaluation.removedAt.has(device.deviceId))
      .sort(byDeviceId);
  }

  isSelfRemoved(): boolean {
    return this.evaluation.removedAt.has(this.self.deviceId);
  }

  /**
   * Cihaz geçerli bir çıkarma işlemiyle listeden çıkarıldı mı. Güvenilmemek yetmez: listeye girişi henüz gelmemiş cihaz da
   * güvenilmez görünür (eşitleme kaydını silmek için bu sorulur, VaultApp).
   */
  isRemoved(deviceId: string): boolean {
    return this.evaluation.removedAt.has(deviceId);
  }

  /**
   * Bu cihazın kendine imzalayıp duyurduğu en son bilgi (ad, algKeys, priorOps; işlemdeki hedef olduğu gibi); hiç
   * duyurmadıysa yok. Aralık 2026'dan önceki duyuruda algKeys yoktur: cihaz yeni anahtarlarını duyurmamış sayılır.
   */
  announcedSelf(): DevicePublicInfo | undefined {
    let latest: RegistryOp | undefined;
    for (const op of this.ops.values()) {
      if (op.kind !== 'add' || op.actor.deviceId !== this.self.deviceId || op.targetId !== this.self.deviceId) continue;
      if (!latest || compareOps(op, latest) > 0) latest = op;
    }
    return latest?.target;
  }

  /**
   * Cihazı kasaya ekleyen cihaz ve zamanı (inceleme bulgusu H1: Cihazlar ekranı ve yeni cihaz bildirimi). Kasayı kuran
   * cihazın ekleyeni yoktur; listede olmayan cihaz için de yok.
   */
  introducer(deviceId: string): Introduction | undefined {
    return this.isTrusted(deviceId) ? this.evaluation.introductions.get(deviceId) : undefined;
  }

  /** Bir cihazın geçerli olarak eklediği cihazlar (doğrudan; kendi duyurusu sayılmaz). */
  addedBy(deviceId: string): string[] {
    return Array.from(this.evaluation.addedBy.get(deviceId) ?? []).sort();
  }

  /**
   * Bu cihazın listede yalnız verilen cihaz üzerinden tanıdığı cihazlar (kimliğe göre sıralı): o cihazın eklemeleri
   * sayılmasa listeden düşerlerdi (onun ekledikleri, onların ekledikleri...; başka bir yoldan da eklenen sayılmaz).
   * Çıkarma geriye dönük değildir, bunlar o cihaz çıkarılınca da listede kalır: arayüz cihazı çıkarırken bunları
   * gösterip birlikte çıkarılmalarını önerir (inceleme bulgusu G3; ele geçirilen telefonun eklediği yabancı cihaz).
   * Bu cihaz, listede olmayan ya da çıkarılmış cihaz için boş.
   */
  dependentsOf(deviceId: string): string[] {
    if (deviceId === this.self.deviceId || !this.isTrusted(deviceId)) return [];
    const reachable = reachableFrom(
      this.self.deviceId,
      this.evaluation.validAdds.filter((op) => op.actor.deviceId !== deviceId)
    );
    return this.trustedPeers()
      .map((device) => device.deviceId)
      .filter((id) => id !== deviceId && !reachable.has(id));
  }
}

/**
 * İşlem, yapan cihazın ECDSA imzasıyla; sahip olduğu her imza algoritmasıyla da aynı gövdenin imzası (algSignatures). Bu
 * imzalar işlem kimliğine ve ECDSA'nın gövdesine girmez: önceki sürüm işlemi bugünkü gibi doğrular, bilmediği algoritmanın
 * imzasını saklayıp aktarır.
 */
async function signOp(actor: DeviceIdentity, body: UnsignedOp): Promise<RegistryOp> {
  const bytes = utf8ToBytes(canonicalJson(body));
  const algSignatures: AlgSignature[] = [];
  for (const alg of actor.signatureAlgorithms) {
    algSignatures.push({ alg, sig: bytesToBase64Url(await actor.signWith(alg, signatureMessage(alg, body))) });
  }
  return {
    ...body,
    opId: await computeOpId(bytes),
    signature: bytesToBase64Url(await actor.sign(bytes)),
    ...(algSignatures.length > 0 && { algSignatures: algSignatures.sort(byAlg) }),
  };
}

/** İmzalanan gövde sadece bilinen alanlardan oluşur; eklenen yabancı alanlar doğrulamayı bozar. */
const unsignedBody = (op: RegistryOp): UnsignedOp => ({
  v: op.v,
  kind: op.kind,
  actor: op.actor,
  target: op.target,
  targetId: op.targetId,
  hlc: op.hlc,
});

/** Bir imza algoritmasıyla imzalanan metin: [bağlam, algoritma, gövde] (UTF-8 JSON); gövde ECDSA'nın imzaladığının aynısı. */
const signatureMessage = (alg: string, body: UnsignedOp): Uint8Array => utf8ToBytes(canonicalJson([SIGNATURE_CONTEXT, alg, body]));

/** Cihazın kendini eklemesi: duyuru (ad ve kuantuma dayanıklı anahtarlar). */
const isAnnouncement = (op: RegistryOp): boolean => op.kind === 'add' && op.actor.deviceId === op.targetId;

/** Başka bir cihazı ekleme (eşleşme): hedefin bilgisinde eşleşmede doğrulanan anahtarları olabilir (3.14). */
const isPairing = (op: RegistryOp): boolean => op.kind === 'add' && op.actor.deviceId !== op.targetId;

/** İşlemin hedefinin bu algoritmadaki anahtarı (claims); yoksa yok. */
const claimOf = (op: RegistryOp, alg: string): string | undefined => entryOf(op.target?.algKeys, alg)?.key;

/**
 * Aynı işlemin (aynı opId: gövde ve klasik imza aynı) daha iyi kopyası: gelen kopya saklananın her imzasını aynen taşıyor ve
 * en az bir imzası fazla (kesin üst küme). İmzalar işlem kimliğine girmez; imzası silinmiş kopya önce gelseydi işlem bir
 * daha imzalı yayılamazdı (doğrulamayan aktarıcı). Bu cihazın kendi işlemleri değişmez.
 */
function isBetterCopy(stored: RegistryOp, incoming: RegistryOp, selfId: string): boolean {
  if (stored.actor.deviceId === selfId || !Array.isArray(incoming.algSignatures)) return false;
  const have = stored.algSignatures ?? [];
  const carried = have.every((entry) => incoming.algSignatures?.some((other) => other.alg === entry.alg && other.sig === entry.sig));
  return carried && incoming.algSignatures.length > have.length;
}

/**
 * Bu cihazdan başlayarak geçerli eklemelerle (yapanı o an çıkarılmamış) üye olan cihazlar ve üye oldukları an: kabul
 * sırasıyla, cihazı üye yapan işlemin yeri. Yapanı henüz üye olmayan ekleme bekler, yapan üye olunca o anda sayılır.
 * Doğrusal (her işlem bir kez).
 */
function membershipOrder(selfId: string, ops: readonly RegistryOp[], removedAt: Map<string, string>): Map<string, Membership> {
  const since = new Map<string, Membership>([[selfId, { at: -1, depth: 0 }]]);
  const pending = new Map<string, RegistryOp[]>();
  const join = (deviceId: string, at: number, depth: number) => {
    const queue = [{ deviceId, depth }];
    for (let index = 0; index < queue.length; index++) {
      const next = queue[index];
      if (since.has(next.deviceId)) continue;
      since.set(next.deviceId, { at, depth: next.depth });
      for (const op of pending.get(next.deviceId) ?? []) queue.push({ deviceId: op.targetId, depth: next.depth + 1 });
      pending.delete(next.deviceId);
    }
  };
  ops.forEach((op, position) => {
    if (!isPairing(op) || !isBefore(op.hlc, removedAt.get(op.actor.deviceId))) return;
    const actor = since.get(op.actor.deviceId);
    if (actor) {
      join(op.targetId, position, actor.depth + 1);
    } else {
      pending.set(op.actor.deviceId, [...(pending.get(op.actor.deviceId) ?? []), op]);
    }
  });
  return since;
}


/** Bu cihazın kendi eşleşme işlemleri, hedef başına ilki (doğrulamayan cihazda eşleşmede öğrenilen KEM anahtarlarının kaynağı). */
function ownPairings(selfId: string, ops: Iterable<RegistryOp>): Map<string, RegistryOp> {
  const sources = new Map<string, RegistryOp>();
  for (const op of ops) {
    if (op.actor.deviceId === selfId && isPairing(op) && op.targetId !== selfId && !sources.has(op.targetId)) sources.set(op.targetId, op);
  }
  return sources;
}

/** İmza doğrulamalarının sonucu, işlem nesnesi, algoritma ve anahtar başına (açılışta ve her eklemede yeniden sorulmasın). */
const signatureResults = new WeakMap<RegistryOp, Map<string, boolean>>();
const digests = new WeakMap<RegistryOp, Promise<string>>();
const sizes = new WeakMap<RegistryOp, number>();

/** İşlemin JSON'unun UTF-8 boyu, bilinmeyen alanlarıyla (MAX_OP_BYTES, MAX_OUTSIDER_BYTES); işlem nesnesi başına bir kez. */
function opSize(op: RegistryOp): number {
  let size = sizes.get(op);
  if (size === undefined) {
    size = utf8ToBytes(JSON.stringify(op)).length;
    sizes.set(op, size);
  }
  return size;
}

/** İmzalanan gövdenin SHA-256'sı (base64url): duyurunun önceki işlem listesindeki özet. */
function bodyDigest(op: RegistryOp): Promise<string> {
  let digest = digests.get(op);
  if (!digest) {
    digest = sha256(utf8ToBytes(canonicalJson(unsignedBody(op)))).then(bytesToBase64Url);
    digests.set(op, digest);
  }
  return digest;
}

async function computeOpId(body: Uint8Array): Promise<string> {
  return bytesToBase64Url((await sha256(body)).subarray(0, OP_ID_BYTES));
}

const byDeviceId = (a: DevicePublicInfo, b: DevicePublicInfo): number =>
  a.deviceId < b.deviceId ? -1 : a.deviceId > b.deviceId ? 1 : 0;

const compareOps = (a: RegistryOp, b: RegistryOp): number =>
  HybridLogicalClock.compare(a.hlc, b.hlc) || (a.opId < b.opId ? -1 : a.opId > b.opId ? 1 : 0);

const isBefore = (hlc: string, cutoff: string | undefined): boolean =>
  cutoff === undefined || HybridLogicalClock.compare(hlc, cutoff) < 0;

/**
 * Çıkarmaların geçerliliği üyeliğe, üyelik de çıkarmalara bağlıdır; sonuç değişmeyene kadar yinelenir.
 * Yakınsamazsa (çelişkili işlemler) en kısıtlayıcı sonuç seçilir. floor: her durumda çıkarılmış sayılanlar (assess'in
 * yakınsamayan değerlendirmesi; sonucun çıkarmaları onları en erken anlarıyla içerir).
 */
function evaluate(self: DevicePublicInfo, ops: RegistryOp[], view: KeyView, floor: Map<string, string> = new Map()): Evaluation {
  const sorted = [...ops].sort(compareOps);
  const adds = sorted.filter((op) => op.kind === 'add');
  const removes = sorted.filter((op) => op.kind === 'remove');

  let removedAt = new Map(floor);
  let membership = computeMembers(self, adds, removedAt, view);
  for (let iteration = 0; iteration <= ops.length; iteration++) {
    const isMember = (id: string) => id === self.deviceId || membership.members.has(id);
    const next = earliestOf(floor, computeRemovals(removes, isMember));
    if (sameEntries(next, removedAt)) break;
    removedAt = iteration === ops.length ? earliestOf(removedAt, next) : next;
    membership = computeMembers(self, adds, removedAt, view);
  }
  return {
    members: membership.members,
    removedAt,
    addedBy: membership.addedBy,
    validAdds: membership.validAdds,
    introductions: computeIntroductions(membership.validAdds.filter((op) => membership.reachable.has(op.actor.deviceId))),
    ahead: membership.ahead,
  };
}

/**
 * Üyeler, üye görünümüyle: beş temel alan, bilinen algoritmaların etkin anahtarları (memberKeys) ve cihazın kendi en son
 * duyurusundaki sürüm (appVersion). Bilinmeyen üst alanlar ve priorOps görünüme taşınmaz (işlemde kalırlar).
 */
function computeMembers(self: DevicePublicInfo, adds: RegistryOp[], removedAt: Map<string, string>, view: KeyView) {
  const validAdds = adds.filter((op) => isBefore(op.hlc, removedAt.get(op.actor.deviceId)));
  // Kendinden başlayarak geçerli eklemeler üzerinden ulaşılabilen cihazlar üyedir
  const reachable = reachableFrom(self.deviceId, validAdds);

  // Bilgiler zaman sırasıyla doldurulur ki her cihaz aynı (en son) bilgiyi görsün
  const members = new Map<string, DevicePublicInfo>();
  const announced = new Map<string, DevicePublicInfo>();
  const addedBy = new Map<string, Set<string>>();
  // Ad ve tür cihazın kendi beyanıdır (inceleme bulgusu S9): imzaladığı en son geçerli eklemedeki kendi bilgisi (eşleşme ya
  // da duyuru; işlemin yapanı imzalı). Başka bir üye, cihazı başka adla yeniden ekleyerek onu yanlış gösteremez.
  const declared = new Map<string, Pick<DevicePublicInfo, 'name' | 'platform'>>();
  for (const op of validAdds) {
    const target = op.target;
    if (reachable.has(op.actor.deviceId)) declared.set(op.actor.deviceId, { name: op.actor.name, platform: op.actor.platform });
    if (!reachable.has(op.actor.deviceId) || op.targetId === self.deviceId || !target) continue;
    const { deviceId, name, platform, ecdhPublicKey, signingPublicKey } = target;
    members.set(op.targetId, { deviceId, name, platform, ecdhPublicKey, signingPublicKey });
    if (op.actor.deviceId === op.targetId) {
      // Cihazın kendi duyurusu (ad ve anahtarlar): eklediği cihazlardan sayılmaz
      announced.set(op.targetId, target);
      continue;
    }
    const added = addedBy.get(op.actor.deviceId) ?? new Set<string>();
    added.add(op.targetId);
    addedBy.set(op.actor.deviceId, added);
  }
  // En son duyurusunda bu sürümün bilmediği algoritma: cihazdaki Codeyzer Pass bundan yeni (newerPeers)
  const ahead = new Set<string>();
  for (const [deviceId, listed] of members) {
    // Cihazın kendi işlemi henüz gelmediyse onu ekleyen en son işlemdeki ad ve tür
    const info = { ...listed, ...declared.get(deviceId) };
    const algKeys = memberKeys(deviceId, announced.get(deviceId), view);
    // Sürüm yalnız cihazın kendi en son duyurusundan (sürümsüz duyuru sürümü bilinmez yapar)
    const appVersion = announced.get(deviceId)?.appVersion;
    members.set(deviceId, { ...info, ...(algKeys.length > 0 && { algKeys }), ...(isAppVersion(appVersion) && { appVersion }) });
    if (announced.get(deviceId)?.algKeys?.some((entry) => specOf(view.algorithms, entry.alg) === undefined)) ahead.add(deviceId);
  }
  return { members, addedBy, validAdds, reachable, ahead };
}

/**
 * Bir üyenin etkin anahtarları, bu cihazın bildiği her algoritma için:
 * - desteklenen imza algoritmasında sabitlenmiş anahtar (listedeki anahtar budur);
 * - desteklenmeyen (bu çalışma ortamının doğrulayamadığı) imza algoritmasında cihazın en son duyurusundaki: yalnız gösterim
 *   (kanıtı denetlenemez, güvenlik kararına girmez);
 * - KEM'de cihaz duyurduysa en son duyurusundaki (anahtarsız duyuru geri çeker), duyurmadıysa eşleşmede öğrenilen (kaynak
 *   işlemin hedefindeki).
 */
function memberKeys(deviceId: string, announced: DevicePublicInfo | undefined, view: KeyView): AlgKey[] {
  const keys: AlgKey[] = [];
  for (const spec of view.algorithms) {
    let key: string | undefined;
    if (spec.kind === 'sig') {
      key = view.supported.has(spec.id) ? view.pins.get(deviceId)?.get(spec.id) : entryOf(announced?.algKeys, spec.id)?.key;
    } else {
      key = entryOf((announced ?? view.sources.get(deviceId)?.target)?.algKeys, spec.id)?.key;
    }
    if (key !== undefined) keys.push({ alg: spec.id, key });
  }
  return keys.sort(byAlg);
}

/**
 * Her cihazı kasaya ekleyen işlem (sıralı geçerli eklemelerden). Eşleşmede iki taraf birbirini ekler: ekleyen, listede
 * daha önce görünen taraftır (ilk işlemi daha eski olan; kasayı kuranın kendi duyurusu da sayılır). İki taraf ilk kez
 * aynı eşleşmede görünüyorsa (duyurusuz kurucu) yeni cihazın işlemi önce imzalanmıştır, çünkü yeni cihaz QR'a güvenip
 * eşleşmeden önce ekler (joinVault), kasası açık cihaz onaydan sonra: ekleyen, sonraki işlemin sahibidir. Kasayı kuran
 * cihazın ekleyeni yoktur. Bilinen sınır: zaman damgaları imzalayanın saatidir; saati günlerce geride olan yeni cihaz
 * ekleyen gibi görünebilir (yalnız gösterim; güven bundan etkilenmez).
 */
function computeIntroductions(adds: readonly RegistryOp[]): Map<string, Introduction> {
  const since = new Map<string, string>();
  for (const op of adds) {
    if (!since.has(op.actor.deviceId)) since.set(op.actor.deviceId, op.hlc);
    if (!since.has(op.targetId)) since.set(op.targetId, op.hlc);
  }
  const introductions = new Map<string, Introduction>();
  const signed = new Set<string>();
  for (const op of adds) {
    const actorId = op.actor.deviceId;
    if (actorId !== op.targetId && !introductions.has(op.targetId)) {
      const order = HybridLogicalClock.compare(since.get(actorId) as string, since.get(op.targetId) as string);
      if (order < 0 || (order === 0 && signed.has(`${op.targetId}>${actorId}`))) {
        introductions.set(op.targetId, { by: op.actor, hlc: op.hlc });
      }
    }
    signed.add(`${actorId}>${op.targetId}`);
  }
  return introductions;
}

/** Verilen cihazdan başlayarak eklemeler üzerinden ulaşılabilen cihazlar (kendisi dahil). */
function reachableFrom(rootId: string, adds: readonly RegistryOp[]): Set<string> {
  const byActor = new Map<string, RegistryOp[]>();
  for (const op of adds) {
    byActor.set(op.actor.deviceId, [...(byActor.get(op.actor.deviceId) ?? []), op]);
  }
  const reachable = new Set<string>([rootId]);
  const queue = [rootId];
  while (queue.length > 0) {
    const actorId = queue.shift() as string;
    for (const op of byActor.get(actorId) ?? []) {
      if (!reachable.has(op.targetId)) {
        reachable.add(op.targetId);
        queue.push(op.targetId);
      }
    }
  }
  return reachable;
}

/**
 * Zaman sırasıyla işlenir: çıkarılan cihazın çıkarılma anından sonraki çıkarma işlemleri sayılmaz. Tek istisna onu çıkaran
 * cihaz: karşılıklı çıkarmada ikisi de çıkar, damgalar ne olursa olsun (inceleme bulgusu S1). Damga imzalayanın beyanıdır;
 * istisna olmasa anahtarı elde kalan çıkarılmış cihaz, kendisini çıkaranı geriye tarihli bir işlemle önce çıkarıp listede
 * kalırdı. Hangi tarafın dürüst olduğu damgadan anlaşılamaz; ikisinin de çıkması saldırganı listede bırakmaz.
 */
function computeRemovals(removes: RegistryOp[], isMember: (id: string) => boolean): Map<string, string> {
  const removedAt = new Map<string, string>();
  // Sayılan çıkarmaları yapanlar, hedefe göre; sırayla işlendiği için hepsi işlemden önce (ya da aynı anda) yapılmıştır
  const removers = new Map<string, Set<string>>();
  for (const op of removes) {
    const actor = op.actor.deviceId;
    if (!isMember(actor) || [...(removers.get(actor) ?? [])].some((by) => by !== op.targetId)) continue;
    if (!removedAt.has(op.targetId)) {
      removedAt.set(op.targetId, op.hlc);
    }
    removers.set(op.targetId, (removers.get(op.targetId) ?? new Set<string>()).add(actor));
  }
  return removedAt;
}

function sameEntries(a: Map<string, string>, b: Map<string, string>): boolean {
  if (a.size !== b.size) return false;
  for (const [key, value] of a) {
    if (b.get(key) !== value) return false;
  }
  return true;
}

function earliestOf(a: Map<string, string>, b: Map<string, string>): Map<string, string> {
  const result = new Map(a);
  for (const [key, value] of b) {
    const existing = result.get(key);
    if (existing === undefined || HybridLogicalClock.compare(value, existing) < 0) {
      result.set(key, value);
    }
  }
  return result;
}
