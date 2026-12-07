import { DeviceIdentity } from '../crypto/DeviceIdentity';
import { sha256 } from '../crypto/primitives';
import { base64UrlToBytes, bytesToBase64Url, canonicalJson, utf8ToBytes } from '../encoding';
import { IdentityError } from '../errors';
import { HybridLogicalClock } from '../hlc';
import type { DevicePublicInfo, RegistryOp } from '../types';

const OP_ID_BYTES = 16;
/** Çıkarmalar değişmeyene kadar değerlendirme turu sınırı (saldırı yokken bir ya da iki tur). */
const MAX_ASSESS_ROUNDS = 4;
/** ML-DSA imzasının bağlamı: imzalanan metin [bağlam, gövde] (UTF-8 JSON); zarfın imzasıyla karışmaz. */
const DSA_CONTEXT = 'codeyzer-cihaz-listesi-mldsa-v1';
/**
 * Yalnız Aralık 2026'dan önceki cihaz listesi işlemlerini tanımak için: o dönemin ML-KEM-768 ve ML-DSA-65 açık anahtarlarının
 * ve ML-DSA-65 imzasının boyutları (KARMA_MUHUR.md 3.14). Anahtarlar ML-KEM-1024'e ve ML-DSA-87'ye doğrudan geçti (yan yana
 * anahtar, çift imza yok); o dönemin işlemleri (duyurular, kuantum anahtarlı eşleşmeler, eski imzalılar) silinemez, işlem
 * kimliği ve klasik imzaları onları taşır. Bu yüzden klasik imzalarıyla geçerli sayılır (verifyOp), ama eski anahtar ve imza
 * yokmuş gibi okunur (readable): çelişki, geçersiz işlem ya da "anahtarı kaldıran duyuru" doğurmaz, üyelere geçmez. Cihaz
 * yeni anahtarlarını duyururken eski imzalı işlemlerini önceki işlem listesine koyar (priorOpsOf). Yeni veri katıdır:
 * işlem üretmek, eşleştirme ve zarf yalnız bugünkü boyutları kabul eder (DeviceIdentity.verifyPublicInfo).
 */
const LEGACY_KEM_PUBLIC_KEY_BYTES = 1184;
const LEGACY_DSA_PUBLIC_KEY_BYTES = 1952;
const LEGACY_DSA_SIGNATURE_BYTES = 3309;

type UnsignedOp = Omit<RegistryOp, 'opId' | 'signature' | 'dsaSignature'>;

/** ML-DSA-87 imzasını doğrulayan işlev (DeviceIdentity.verifyDsa). */
export type DsaVerifier = (publicKey: string, signature: Uint8Array, message: Uint8Array) => Promise<boolean>;

export interface RegistryOptions {
  /**
   * Bu cihaz ML-DSA'yı doğrulayabiliyorsa (AGENTS.md 3.14): anahtarını kanıtlı duyurmuş cihazın her işlemi ML-DSA ile de
   * imzalı olmalı. Verilmezse liste klasik kurallarla (ECDSA) değerlendirilir: desteklemeyen çalışma ortamı.
   */
  verifyDsa?: DsaVerifier;
  /** Bu cihazın ML-DSA açık anahtarı: başkasından gelen, bu cihaz adına işlem ancak bununla imzalıysa alınır. */
  selfDsaPublicKey?: string;
}

/**
 * merge'ün sonucu: kabul edilen (saklanacak) yeni işlemler, ve daha önce kabul edilmişken artık geçersiz kalıp atılanlar
 * (opId). accepted, sakladığı imzasız kopyanın yerini alan ML-DSA imzalı kopyayı da içerir (aynı opId).
 */
export interface MergeResult {
  accepted: RegistryOp[];
  removed: string[];
}

/**
 * Bir cihaz için sabitlenenden başka bir ML-DSA anahtarı bildirildi (AGENTS.md 3.14): başka anahtarlı kefalet ya da
 * kanıtlı duyuru. Sabitleme değişmez; durum arayüzde görünür. Saldırı yokken olmaz: bir cihaz ele geçmiş ya da kuantum
 * bilgisayarlı biri bir cihaz adına duyuru uydurmuş olabilir.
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
  | 'hasOp'
  | 'keyConflicts'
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
}

/** Bir cihazın, bu cihazın gözüyle kasaya hangi işlemle girdiği: kabul sırasındaki yeri ve bu cihazdan uzaklığı. */
interface Membership {
  /** Üye olduğu işlemin kabul sırasındaki yeri (bu cihaz -1). */
  at: number;
  depth: number;
}

interface DsaAssessment {
  pins: Map<string, string>;
  /** Anahtarı eşleşme işlemiyle (bu cihazınki ya da kefil) sabitlenen cihaz → o işlem (ML-KEM anahtarının kaynağı). */
  sources: Map<string, RegistryOp>;
  invalid: Set<string>;
  /** Saklanan ama sayılmayan işlemler: sabitlenenden başka anahtarı kanıtlı duyuran. */
  disputed: Set<string>;
  conflicts: Map<string, Set<string>>;
}

interface Assessment {
  evaluation: Evaluation;
  invalid: Set<string>;
  pins: Map<string, string>;
  pairedKem: Map<string, string>;
  conflicts: Map<string, Set<string>>;
}

/** Bir cihazı kasaya hangi cihazın, ne zaman eklediği. */
export interface Introduction {
  /** Ekleyen cihaz, eklediği andaki bilgisiyle (adı sonradan değişmiş olabilir). */
  by: DevicePublicInfo;
  /** Eklemenin HLC zaman damgası (ekleyenin saatiyle). */
  hlc: string;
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
 *   çıkarılma anı işlemin kendi anı (o andaki başka işlemi de geçersiz). Ayrı kural yoktur; imza ve ML-DSA kuralları aynı.
 * - Bir cihazın bilgisi onu ekleyen en son işlemden gelir (ad değişikliğini cihaz kendine ekleme işlemiyle duyurur).
 *   ML-KEM açık anahtarı ise cihazın kendi imzaladığı en son işlemden alınır: sonraki bir ekleme onu silemez, başka bir
 *   cihaz da ona anahtar uyduramaz. Cihaz henüz duyurmadıysa eşleşmede doğrulanan anahtarı geçerlidir: bu cihazın kendi
 *   eşleşme işlemindeki, ya da (doğrulayan cihazda) ML-DSA anahtarını sabitleyen kefilin işlemindeki (3.14).
 *
 * Bilinen sınır: zaman damgaları imzalayan cihazın beyanıdır. Ele geçirilmiş ama henüz çıkarılmamış bir cihaz
 * geriye tarihli işlem imzalayabilir; imza anahtarı elde kaldıkça çıkarıldıktan sonra da, çıkarılma anından eski
 * tarihli bir eklemeyi çıkarmayı henüz duymamış bir cihaza verebilir. Arayüz bu yüzden cihazı çıkarırken
 * dependentsOf() ile yalnız onun üzerinden tanınan cihazları gösterip birlikte çıkarılmalarını önerir (çıkarma anında
 * bilinenler). Kesin çözüm işlemleri nedensel (hash zinciri) bağlamaktır.
 *
 * ML-DSA-87 (AGENTS.md 3.14; yalnız bu cihaz doğrulayabiliyorsa, RegistryOptions.verifyDsa): bir cihazın anahtarı ilk
 * kaynağından sabitlenir (dsaAssess): bu cihazın kendi eşleşme işlemi, ya da kabul sırasıyla, listede ve anahtarı
 * sabitlenmiş, çıkarılmamış bir kefilin o anahtarla imzalı eşleşme işlemi ya da cihazın kendi imzaladığı ve anahtarla da
 * imzalı (sahip olduğunun kanıtı) duyurusu. Listede olmayan cihazın işlemi sabitlemeye girmez; sonraki kaynak var olan
 * sabitlemeyi değiştirmez, çelişki olarak görünür (keyConflicts). Anahtarı sabitlenen cihazın her işlemi o anahtarla da
 * imzalı olmalı; değilse ancak cihazın duyurularındaki önceki işlem listesindeyse (dsaPriorOps: ML-DSA'dan önce
 * imzaladıkları) geçerlidir. Anahtarı kaldıran duyuru, imzası silinmiş ya da başka anahtarla imzalı işlem, kanıtsız duyuru
 * geçersizdir. Anahtar gelince geçersiz kalan, önceden kabul edilmiş işlem atılır (merge › removed; motor depodan da siler):
 * geçiş anında uydurulan klasik işlem duyuru gelince düşer. Başkasından gelen, bu cihaz adına işlem ancak bu cihazın ML-DSA
 * imzasıyla alınır. Listede olmayan cihazın işlemi saklanır ve aktarılır ama etkisizdir: işlem kümesi her cihazda aynı
 * kalır (aynı küme, aynı sonuç), sırasız gelen mektup yeniden istenmez; cihaz üye olunca işlemi o anda gelmiş sayılır.
 */
export class DeviceRegistry {
  private ops = new Map<string, RegistryOp>();
  private evaluation: Evaluation;
  /** Doğrulayan cihazda: anahtarı sabitlenmiş cihazlar ve ML-DSA açık anahtarları. */
  private dsaPins = new Map<string, string>();
  /**
   * Henüz duyurusu gelmemiş cihazın ML-KEM anahtarı, eşleşmede öğrenilen: bu cihazın kendi eşleşme işleminden ya da
   * (doğrulayan cihazda) ML-DSA anahtarını sabitleyen kefilden. Eşleşmenin ilk turu böylece karma mühürle gider.
   */
  private pairedKem = new Map<string, string>();
  /** Doğrulayan cihazda: anahtar çelişkisi olan cihaz → başka anahtarı bildirenler (keyConflicts). */
  private conflicts = new Map<string, Set<string>>();
  /** Açılışta depodan okunup artık geçersiz olduğu için atılan işlemler (motor depodan da siler). */
  removedOnLoad: string[] = [];

  private constructor(
    private readonly self: DevicePublicInfo,
    private readonly options: RegistryOptions
  ) {
    this.evaluation = evaluate(self, []);
  }

  /** Depodaki işlemler: bu cihazın kendi işlemleri güvenilir sayılır (depo cihazın kendisidir). */
  static async load(self: DevicePublicInfo, ops: readonly RegistryOp[] = [], options: RegistryOptions = {}): Promise<DeviceRegistry> {
    const registry = new DeviceRegistry(self, options);
    registry.removedOnLoad = (await registry.mergeOps(ops, false)).rejected;
    return registry;
  }

  static async createAddOp(actor: DeviceIdentity, target: DevicePublicInfo, hlc: string): Promise<RegistryOp> {
    if (!(await DeviceIdentity.verifyPublicInfo(target))) {
      throw new IdentityError('Eklenecek cihazın bilgileri doğrulanamadı.');
    }
    return signOp(actor, { v: 1, kind: 'add', actor: actor.publicInfo, target, targetId: target.deviceId, hlc });
  }

  static createRemoveOp(actor: DeviceIdentity, targetId: string, hlc: string): Promise<RegistryOp> {
    return signOp(actor, { v: 1, kind: 'remove', actor: actor.publicInfo, targetId, hlc });
  }

  /**
   * Cihazın bugünkü ML-DSA imzası olmadan imzaladığı işlemlerinin özetleri (imzalanan gövdenin SHA-256'sı): ML-DSA
   * duyurusunun önceki işlem listesi (dsaPriorOps). ML-DSA-65 imzalı eski işlemleri de içerir (LEGACY_*): yeni anahtarı
   * duyuran cihazın o işlemleri eşlerde geçerli kalır.
   */
  static async priorOpsOf(deviceId: string, ops: readonly RegistryOp[]): Promise<string[]> {
    const own = ops.filter((op) => op.actor.deviceId === deviceId && readable(op).dsaSignature === undefined);
    return Promise.all(own.map(bodyDigest));
  }

  /**
   * İmzayı, işlem kimliğini ve içindeki cihaz bilgilerinin anahtarlara bağlılığını doğrular (ML-DSA imzası hariç). Hedefin
   * eski boyutlu kuantum anahtarları (Aralık 2026'dan önceki işlem, LEGACY_*) geçerli sayılır; liste onları yokmuş gibi okur.
   */
  static async verifyOp(op: RegistryOp): Promise<boolean> {
    try {
      if (!op || op.v !== 1 || (op.kind !== 'add' && op.kind !== 'remove')) return false;
      if (typeof op.targetId !== 'string' || op.targetId.length === 0 || !HybridLogicalClock.isValid(op.hlc)) {
        return false;
      }
      if (op.dsaSignature !== undefined && typeof op.dsaSignature !== 'string') return false;
      if (!(await DeviceIdentity.verifyPublicInfo(op.actor))) return false;
      if (op.kind === 'add') {
        if (!op.target || op.target.deviceId !== op.targetId) return false;
        if (!(await DeviceIdentity.verifyPublicInfo(readable(op).target as DevicePublicInfo))) return false;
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
   * adına olup elinde olmayan işlem ancak bu cihazın ML-DSA imzasıyla alınır (cihaz kendi işlemlerini bilir: başkasından
   * gelen, kendi adına uydurulmuş işlemi almaz). removed: anahtarı yeni sabitlenen cihazın artık geçersiz kalan işlemleri.
   */
  async merge(ops: readonly RegistryOp[], { remote = false }: { remote?: boolean } = {}): Promise<MergeResult> {
    const { accepted, removed } = await this.mergeOps(ops, remote);
    return { accepted, removed };
  }

  /** Doğrulayan cihazda bu cihazın sabitlediği ML-DSA anahtarı; yoksa ya da doğrulayamayan cihazda yok. */
  dsaKeyOf(deviceId: string): string | undefined {
    return this.dsaPins.get(deviceId);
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
        // Aynı işlemin ML-DSA imzalı kopyası imzasızın yerini alır: imzası silinmiş kopya önce gelse de işlem imzalı yayılır
        if (isBetterCopy(stored, op, this.self.deviceId) && (await DeviceRegistry.verifyOp(op))) replacements.set(op.opId, op);
        continue;
      }
      if (!(await DeviceRegistry.verifyOp(op))) continue;
      if (remote && op.actor.deviceId === this.self.deviceId && !(await this.ownSignature(op))) continue;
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
    this.ops = next;
    this.evaluation = assessment.evaluation;
    this.dsaPins = assessment.pins;
    this.pairedKem = assessment.pairedKem;
    this.conflicts = assessment.conflicts;
    const accepted = [...candidates.values(), ...replacements.values()].filter((op) => !assessment.invalid.has(op.opId));
    return { accepted, removed, rejected };
  }

  /** Bu cihaz adına işlem, bu cihazın ML-DSA anahtarıyla imzalı mı (yalnız bu cihaz imzalayabilir). */
  private async ownSignature(op: RegistryOp): Promise<boolean> {
    const key = this.options.selfDsaPublicKey;
    return key !== undefined && this.options.verifyDsa !== undefined && (await this.dsaSigned(op, key));
  }

  /**
   * İşlem kümesinin değerlendirmesi. Doğrulayamayan cihazda klasik kurallar. Doğrulayanda geçerlilik ML-DSA sabitlemelerine,
   * sabitlemeler üyeliğe ve çıkarmalara, onlar da geçerli işlemlere bağlıdır: geçersizler çıkarılarak, çıkarmalar
   * değişmeyene kadar yinelenir (saldırı yokken bir ya da iki tur). Her tur işlem sayısıyla doğrusal (sıralama hariç);
   * ML-DSA doğrulamaları işlem ve anahtar başına bir kez yapılır, yalnız üyelerin işlemleri için.
   */
  private async assess(all: RegistryOp[]): Promise<Assessment> {
    if (!this.options.verifyDsa) {
      const pairedKem = kemOfSources(ownPairings(this.self.deviceId, all));
      return { invalid: new Set(), pins: new Map(), pairedKem, conflicts: new Map(), evaluation: evaluate(this.self, all, undefined, pairedKem) };
    }
    let removedAt = new Map<string, string>();
    for (let round = 0; ; round++) {
      const excluded = new Set<string>();
      let dsa = await this.dsaAssess(all, removedAt);
      while (dsa.invalid.size > 0) {
        dsa.invalid.forEach((opId) => excluded.add(opId));
        dsa = await this.dsaAssess(
          all.filter((op) => !excluded.has(op.opId)),
          removedAt
        );
      }
      const pairedKem = kemOfSources(dsa.sources);
      const disputed = dsa.disputed;
      const counted = all.filter((op) => !excluded.has(op.opId) && !disputed.has(op.opId));
      const evaluation = evaluate(this.self, counted, dsa.pins, pairedKem);
      if (sameEntries(evaluation.removedAt, removedAt) || round >= MAX_ASSESS_ROUNDS) {
        return { invalid: excluded, pins: dsa.pins, pairedKem, conflicts: dsa.conflicts, evaluation };
      }
      removedAt = evaluation.removedAt;
    }
  }

  /**
   * ML-DSA kuralları (AGENTS.md 3.14), verilen çıkarmalarla:
   * 1. Üyelik anı: her cihazın, bu cihazdan başlayan geçerli eklemelerle kabul sırasında hangi işlemle üye olduğu
   *    (membershipOrder). Üye olmayanın işlemi hiçbir şeye girmez: saklanır ama etkisizdir; cihazı üye olunca o anda gelmiş
   *    sayılır (etkin sıra). Böylece listede olmayan bir "kefil" ya da duyuru sabitlemeye karışamaz, sonradan üye olan
   *    cihazın önceden gelmiş işlemi de daha erken sayılmaz.
   * 2. Sabitleme, etkin sırayla ilk kaynaktan: önce bu cihazın kendi eşleşme işlemi; sonra anahtarı sabitlenmiş, çıkarılmamış
   *    bir üyenin o anahtarla imzalı eşleşme işlemi (kefil; kefilin anahtarı sonra sabitlenirse o an sayılır) ya da cihazın
   *    kendi kanıtlı duyurusu, hangisi önce geldiyse. Sonraki kaynak var olan sabitlemeyi değiştirmez: başka anahtar
   *    bildiren kefil ya da kanıtlı duyuru çelişki olarak kaydedilir (keyConflicts, arayüzde görünür). Çelişen kanıtlı duyuru
   *    silinmez ama sayılmaz (disputed): kefil sonradan çıkarılırsa sabitleme kalan kaynaklardan yeniden hesaplanır.
   * 3. Geçerlilik: anahtarı sabitlenen üyenin her işlemi o anahtarla imzalı ya da duyurusunun önceki işlem listesinde
   *    olmalı; anahtar iddia edip kanıtı tutmayan duyuru geçersizdir.
   * Bu cihazın kendi işlemleri denetlenmez: depodan ya da kendisinden gelir.
   */
  private async dsaAssess(ops: readonly RegistryOp[], removedAt: Map<string, string>): Promise<DsaAssessment> {
    const selfId = this.self.deviceId;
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

    const pins = new Map<string, string>();
    const sources = new Map<string, RegistryOp>();
    const conflicts = new Map<string, Set<string>>();
    for (const op of ops) {
      const key = readable(op).target?.dsaPublicKey;
      if (op.actor.deviceId !== selfId || !isPairing(op) || op.targetId === selfId || key === undefined || pins.has(op.targetId)) continue;
      pins.set(op.targetId, key);
      sources.set(op.targetId, op);
    }
    // Anahtarı henüz sabitlenmemiş kefillerin eşleşme işlemleri: kefil sabitlenince o anda değerlendirilir
    const waiting = new Map<string, RegistryOp[]>();
    const pin = async (deviceId: string, key: string, op: RegistryOp): Promise<void> => {
      const pinned = pins.get(deviceId);
      if (pinned === undefined) {
        pins.set(deviceId, key);
        if (isPairing(op)) sources.set(deviceId, op);
        const queued = waiting.get(deviceId) ?? [];
        waiting.delete(deviceId);
        for (const vouch of queued) await consider(vouch);
      } else if (pinned !== key) {
        conflicts.set(deviceId, (conflicts.get(deviceId) ?? new Set<string>()).add(op.actor.deviceId));
      }
    };
    const consider = async (op: RegistryOp): Promise<void> => {
      const actor = op.actor.deviceId;
      const key = readable(op).target?.dsaPublicKey;
      if (actor === selfId || key === undefined) return;
      if (isPairing(op)) {
        // Kefil: listede, çıkarılmamış ve anahtarı sabitlenmiş; işlem o anahtarla imzalı
        if (op.targetId === selfId || removedAt.has(actor)) return;
        const voucher = pins.get(actor);
        if (voucher === undefined) {
          waiting.set(actor, [...(waiting.get(actor) ?? []), op]);
        } else if (await this.dsaSigned(op, voucher)) {
          await pin(op.targetId, key, op);
        }
      } else if (isAnnouncement(op) && (await this.dsaSigned(op, key))) {
        await pin(actor, key, op);
      }
    };
    for (const op of effective) await consider(op);

    const prior = new Map<string, Set<string>>();
    for (const op of effective) {
      const actor = op.actor.deviceId;
      const key = pins.get(actor);
      const target = readable(op).target;
      if (actor === selfId || key === undefined || !isAnnouncement(op) || target?.dsaPublicKey !== key || !(await this.dsaSigned(op, key))) {
        continue;
      }
      const set = prior.get(actor) ?? new Set<string>();
      (target.dsaPriorOps ?? []).forEach((digest) => set.add(digest));
      prior.set(actor, set);
    }
    const invalid = new Set<string>();
    const disputed = new Set<string>();
    for (const op of effective) {
      const actor = op.actor.deviceId;
      if (actor === selfId) continue;
      const key = pins.get(actor);
      const claimed = isAnnouncement(op) ? readable(op).target?.dsaPublicKey : undefined;
      if (key === undefined) {
        // Anahtar iddia eden ama kanıtı tutmayan duyuru (tutsaydı anahtar sabitlenirdi)
        if (claimed !== undefined) invalid.add(op.opId);
        continue;
      }
      const vouched = prior.get(actor)?.has(await bodyDigest(op)) ?? false;
      if (isAnnouncement(op) && claimed !== key) {
        if (claimed === undefined) {
          // Anahtarı kaldıran duyuru; ML-DSA'dan önceki (anahtarsız, onaylı) duyurular hariç
          if (!vouched) invalid.add(op.opId);
        } else if (await this.dsaSigned(op, claimed)) {
          // Başka anahtarı kanıtlı duyuran işlem: sayılmaz, çelişki olarak kalır
          disputed.add(op.opId);
        } else {
          invalid.add(op.opId);
        }
        continue;
      }
      if (!vouched && !(await this.dsaSigned(op, key))) invalid.add(op.opId);
    }
    return { pins, sources, invalid, disputed, conflicts };
  }

  /**
   * İşlemin ML-DSA imzası bu anahtarla mı; sonuç işlem nesnesi ve anahtar başına saklanır. Doğrulayıcı çalışmazsa
   * (DsaUnavailableError) sonuç saklanmaz, hata yukarı gider: geçersiz imza sayılmaz, birleştirme iptal olur.
   */
  private async dsaSigned(op: RegistryOp, key: string): Promise<boolean> {
    const verify = this.options.verifyDsa;
    const dsaSignature = readable(op).dsaSignature;
    if (!verify || typeof dsaSignature !== 'string') return false;
    let byKey = dsaResults.get(op);
    if (!byKey) {
      byKey = new Map();
      dsaResults.set(op, byKey);
    }
    let result = byKey.get(key);
    if (result === undefined) {
      let signature: Uint8Array;
      try {
        signature = base64UrlToBytes(dsaSignature);
      } catch {
        signature = new Uint8Array(0);
      }
      result = await verify(key, signature, dsaMessage(unsignedBody(op)));
      byKey.set(key, result);
    }
    return result;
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
   * Bu cihazın kendine imzalayıp duyurduğu en son bilgi (ad, ML-KEM açık anahtarı); hiç duyurmadıysa yok. Eski boyutlu
   * anahtarlar yokmuş gibi (LEGACY_*): yeni anahtarları olan cihaz onları duyurmamış sayılır, ilk açılışta duyurur.
   */
  announcedSelf(): DevicePublicInfo | undefined {
    let latest: RegistryOp | undefined;
    for (const op of this.ops.values()) {
      if (op.kind !== 'add' || op.actor.deviceId !== this.self.deviceId || op.targetId !== this.self.deviceId) continue;
      if (!latest || compareOps(op, latest) > 0) latest = op;
    }
    return latest && readable(latest).target;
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
 * İşlem, yapan cihazın ECDSA imzasıyla; ML-DSA anahtarı varsa aynı gövdenin ML-DSA imzasıyla da. ML-DSA imzası işlem
 * kimliğine ve ECDSA'nın gövdesine girmez: önceki sürüm işlemi bugünkü gibi doğrular, bilmediği alanı saklayıp aktarır.
 */
async function signOp(actor: DeviceIdentity, body: UnsignedOp): Promise<RegistryOp> {
  const bytes = utf8ToBytes(canonicalJson(body));
  return {
    ...body,
    opId: await computeOpId(bytes),
    signature: bytesToBase64Url(await actor.sign(bytes)),
    ...(actor.dsaPublicKey !== undefined && { dsaSignature: bytesToBase64Url(await actor.signDsa(dsaMessage(body))) }),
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

/** ML-DSA ile imzalanan metin: [bağlam, gövde] (UTF-8 JSON); gövde ECDSA'nın imzaladığının aynısı. */
const dsaMessage = (body: UnsignedOp): Uint8Array => utf8ToBytes(canonicalJson([DSA_CONTEXT, body]));

/** Cihazın kendini eklemesi: duyuru (ad, ML-KEM ve ML-DSA anahtarları). */
const isAnnouncement = (op: RegistryOp): boolean => op.kind === 'add' && op.actor.deviceId === op.targetId;

/** Başka bir cihazı ekleme (eşleşme): hedefin bilgisinde eşleşmede doğrulanan anahtarları olabilir (3.14). */
const isPairing = (op: RegistryOp): boolean => op.kind === 'add' && op.actor.deviceId !== op.targetId;

/** İşlemin listenin okuduğu hali: hedefin bilgisi ve ML-DSA imzası, eski boyutlu anahtarlar ve imza çıkarılmış. */
interface Readable {
  target?: DevicePublicInfo;
  dsaSignature?: string;
}

const readables = new WeakMap<RegistryOp, Readable>();

/**
 * İşlemin hedefi ve ML-DSA imzası, Aralık 2026'dan önceki boyutlar (LEGACY_*) yokmuş gibi; işlem nesnesi başına bir kez
 * hesaplanır. Listenin bütün hesapları (sabitleme, kefil, duyuru, önceki işlem listesi, üyeler, eşleşmede öğrenilen ML-KEM
 * anahtarı) bununla okur; işlem kimliği, klasik imza ve önceki işlem özeti (bodyDigest) işlemin kendisinden hesaplanır.
 */
function readable(op: RegistryOp): Readable {
  let result = readables.get(op);
  if (!result) {
    result = {
      target: op.target && withoutLegacyKeys(op.target),
      dsaSignature: hasBytes(op.dsaSignature, LEGACY_DSA_SIGNATURE_BYTES) ? undefined : op.dsaSignature,
    };
    readables.set(op, result);
  }
  return result;
}

/** Cihaz bilgisi, eski boyutlu ML-KEM ve ML-DSA açık anahtarı çıkarılmış; ikisi de yoksa aynı nesne. */
function withoutLegacyKeys(info: DevicePublicInfo): DevicePublicInfo {
  const legacyKem = hasBytes(info.kemPublicKey, LEGACY_KEM_PUBLIC_KEY_BYTES);
  const legacyDsa = hasBytes(info.dsaPublicKey, LEGACY_DSA_PUBLIC_KEY_BYTES);
  if (!legacyKem && !legacyDsa) return info;
  const { kemPublicKey, dsaPublicKey, ...rest } = info;
  return {
    ...rest,
    ...(!legacyKem && kemPublicKey !== undefined && { kemPublicKey }),
    ...(!legacyDsa && dsaPublicKey !== undefined && { dsaPublicKey }),
  };
}

/** Değer, base64url'den çözülünce tam bu kadar bayt mı. */
function hasBytes(value: unknown, bytes: number): boolean {
  if (typeof value !== 'string') return false;
  try {
    return base64UrlToBytes(value).length === bytes;
  } catch {
    return false;
  }
}

/**
 * Aynı işlemin (aynı opId: gövde ve klasik imza aynı) daha iyi kopyası: saklanan ML-DSA imzasızken gelen imzalı. İmza işlem
 * kimliğine girmez; imzası silinmiş kopya önce gelseydi işlem bir daha imzalı yayılamazdı (doğrulamayan aktarıcı). Bu
 * cihazın kendi işlemleri değişmez.
 */
function isBetterCopy(stored: RegistryOp, incoming: RegistryOp, selfId: string): boolean {
  return stored.actor.deviceId !== selfId && readable(stored).dsaSignature === undefined && typeof readable(incoming).dsaSignature === 'string';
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

/** Bu cihazın kendi eşleşme işlemleri, hedef başına ilki (doğrulayamayan cihazda ML-KEM anahtarının kaynağı). */
function ownPairings(selfId: string, ops: Iterable<RegistryOp>): Map<string, RegistryOp> {
  const sources = new Map<string, RegistryOp>();
  for (const op of ops) {
    if (op.actor.deviceId === selfId && isPairing(op) && op.targetId !== selfId && !sources.has(op.targetId)) sources.set(op.targetId, op);
  }
  return sources;
}

/** Eşleşmede öğrenilen ML-KEM anahtarları: kaynak işlemin hedef bilgisinden. */
function kemOfSources(sources: Map<string, RegistryOp>): Map<string, string> {
  const keys = new Map<string, string>();
  sources.forEach((op, deviceId) => {
    const key = readable(op).target?.kemPublicKey;
    if (key !== undefined) keys.set(deviceId, key);
  });
  return keys;
}

/** ML-DSA doğrulamalarının sonucu, işlem nesnesi ve anahtar başına (açılışta ve her eklemede yeniden sorulmasın). */
const dsaResults = new WeakMap<RegistryOp, Map<string, boolean>>();
const digests = new WeakMap<RegistryOp, Promise<string>>();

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
 * Yakınsamazsa (çelişkili işlemler) en kısıtlayıcı sonuç seçilir.
 */
function evaluate(
  self: DevicePublicInfo,
  ops: RegistryOp[],
  dsaPins?: Map<string, string>,
  pairedKem: Map<string, string> = new Map()
): Evaluation {
  const sorted = [...ops].sort(compareOps);
  const adds = sorted.filter((op) => op.kind === 'add');
  const removes = sorted.filter((op) => op.kind === 'remove');

  let removedAt = new Map<string, string>();
  let membership = computeMembers(self, adds, removedAt, dsaPins, pairedKem);
  for (let iteration = 0; iteration <= ops.length; iteration++) {
    const isMember = (id: string) => id === self.deviceId || membership.members.has(id);
    const next = computeRemovals(removes, isMember);
    if (sameEntries(next, removedAt)) break;
    removedAt = iteration === ops.length ? earliestOf(removedAt, next) : next;
    membership = computeMembers(self, adds, removedAt, dsaPins, pairedKem);
  }
  return {
    members: membership.members,
    removedAt,
    addedBy: membership.addedBy,
    validAdds: membership.validAdds,
    introductions: computeIntroductions(membership.validAdds.filter((op) => membership.reachable.has(op.actor.deviceId))),
  };
}

/**
 * dsaPins: doğrulayan cihazda sabitlenmiş ML-DSA anahtarları (listedeki anahtar budur). Doğrulayamayan cihazda yok: anahtar
 * cihazın kendi en son duyurusundan, yalnız gösterim için alınır (kanıtı denetlenemez, güvenlik kararına girmez).
 */
function computeMembers(
  self: DevicePublicInfo,
  adds: RegistryOp[],
  removedAt: Map<string, string>,
  dsaPins: Map<string, string> | undefined,
  pairedKem: Map<string, string>
) {
  const validAdds = adds.filter((op) => isBefore(op.hlc, removedAt.get(op.actor.deviceId)));
  // Kendinden başlayarak geçerli eklemeler üzerinden ulaşılabilen cihazlar üyedir
  const reachable = reachableFrom(self.deviceId, validAdds);

  // Bilgiler zaman sırasıyla doldurulur ki her cihaz aynı (en son) bilgiyi görsün
  const members = new Map<string, DevicePublicInfo>();
  const kemKeys = new Map<string, string | undefined>();
  const dsaKeys = new Map<string, string | undefined>();
  const addedBy = new Map<string, Set<string>>();
  for (const op of validAdds) {
    const target = readable(op).target;
    if (!reachable.has(op.actor.deviceId) || op.targetId === self.deviceId || !target) continue;
    const { kemPublicKey, dsaPublicKey, dsaPriorOps: _prior, ...info } = target;
    members.set(op.targetId, info);
    if (op.actor.deviceId === op.targetId) {
      // Cihazın kendi duyurusu (ad, ML-KEM ve ML-DSA anahtarı): eklediği cihazlardan sayılmaz
      kemKeys.set(op.targetId, kemPublicKey);
      dsaKeys.set(op.targetId, dsaPublicKey);
      continue;
    }
    const added = addedBy.get(op.actor.deviceId) ?? new Set<string>();
    added.add(op.targetId);
    addedBy.set(op.actor.deviceId, added);
  }
  for (const [deviceId, info] of members) {
    // Duyurusu varsa ML-KEM anahtarı ondan (anahtarsız duyuru geri çeker); yoksa eşleşmede öğrenilen
    const kemPublicKey = kemKeys.has(deviceId) ? kemKeys.get(deviceId) : pairedKem.get(deviceId);
    const dsaPublicKey = dsaPins ? dsaPins.get(deviceId) : dsaKeys.get(deviceId);
    members.set(deviceId, {
      ...info,
      ...(kemPublicKey !== undefined && { kemPublicKey }),
      ...(dsaPublicKey !== undefined && { dsaPublicKey }),
    });
  }
  return { members, addedBy, validAdds, reachable };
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

/** Zaman sırasıyla işlenir: çıkarılan cihazın çıkarılma anından sonraki çıkarma işlemleri sayılmaz. */
function computeRemovals(removes: RegistryOp[], isMember: (id: string) => boolean): Map<string, string> {
  const removedAt = new Map<string, string>();
  for (const op of removes) {
    if (!isMember(op.actor.deviceId) || !isBefore(op.hlc, removedAt.get(op.actor.deviceId))) continue;
    if (!removedAt.has(op.targetId)) {
      removedAt.set(op.targetId, op.hlc);
    }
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
