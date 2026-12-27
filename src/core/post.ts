import { DeviceIdentity } from './crypto/DeviceIdentity';
import { aesGcmDecrypt, aesGcmEncrypt, aesGcmPeekFirstBlock, hkdfSha256, importAesKey, randomBytes } from './crypto/primitives';
import { base64UrlToBytes, bytesToBase64Url, bytesToUtf8, canonicalJson, concatBytes, utf8ToBytes } from './encoding';
import { SyncProtocolError } from './errors';
import { isDigest } from './sync/knowledge';
import { isObject, isSealedEnvelope, isString, isSummaryEntry } from './sync/validation';
import { parseBoxes, parseInbox, parseSeen, tableFields } from './sync/table';
import type { InboxReport, SeenClaim } from './sync/table';
import type { DevicePublicInfo, SealedEnvelope } from './types';

const CONTEXT = 'codeyzer-posta-v1';
const VERSION = 1;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const ID_BYTES = 16;
const ID_PATTERN = /^[A-Za-z0-9_-]{22}$/;
/** Kimlik doğrulamasından önce uygulanan çerçeve sınırı (zarf sınırıyla aynı, karakter). */
const MAX_FRAME_LENGTH = 16 * 1024 * 1024;
const MAX_LETTERS = 500;
const MAX_HAVE = 1000;

/** Taşıma katmanında zarfın yanındaki ikinci mesaj türü; içi eşler arası posta anahtarıyla şifrelidir. */
export interface PostFrame {
  v: 1;
  posta: string;
}

/**
 * - getir: isteyenin elindeki kayıtların özeti, işlem kimlikleri ve gelen kutusunda zaten duran mektuplar (epk).
 * - birak: karşı cihaza bırakılan mektuplar.
 *
 * Kısa özet (digest, isteğe bağlı; `knowledgeDigest`): istek taşıyorsa cevap da cevaplayanın kısa özetini taşır. İki özet
 * aynıysa iki cihaz aynı şeyleri bilir, taşınacak bir şey yoktur; ikisi de giden kutusunu boşaltır. Kısa yoklama, listeleri
 * boş ve kısa özetli `getir` isteğidir: bütün kasanın özeti taşınmaz; özetler farklıysa cevaplayan, isteyenin gelen
 * kutusunda olmayan mektuplarını verir. Kısa özetli `birak` cevabı ayrıca cevaplayanın kasası açık mı (`unlocked`) ve
 * isteyene verecek mektubu var mı (`pending`) söyler. Önceki sürüm bu alanları tanımaz, yok sayar; cevabında kısa özet
 * olmayınca isteyen bugünkü yola döner.
 *
 * Cevaplayanın saati (`at`, isteğe bağlı): cevabın kurulduğu an. İsteyen saat farkını buradan ölçer (yalnız gösterim;
 * inceleme bulgusu S15): cevap isteğe bağlıdır, yeniden oynatılamaz. Önceki sürüm yazmaz, okumaz. İstek de gönderenin
 * anını taşır (26 Aralık 2026): tablonun okunan kutuları eşin mektuplarıyla onun saatine göre sıralanır (istekten önce
 * mühürlenen mektup istekle geleni ezmesin; POSTA_VE_BULUT.md 3.12 › Okunan kutular). Önceki sürüm isteğin anını okumaz.
 *
 * Bilgi tablosu (`seen`, `boxes`; isteğe bağlı, sync/table.ts; 26 Aralık 2026): istek de cevap da gönderenin eşler hakkındaki
 * geçişli iddialarını ve okuduğu bulut kutularını, isteğe bağlı olarak da eşlerin gelen kutusunda bekleyen kayıtları (`inbox`:
 * kendi bıraktıkları ve başkalarından duydukları) taşır. Aynı ağda her konuşmada değiş tokuş edilir; ayrı durum mektubu gerekmez. Çerçeve iki eşin posta anahtarıyla doğrulanır: tablo, isteği açan anahtarın eşinindir. Önceki sürüm alanları
 * tanımaz, yok sayar.
 *
 * Yoklama (probe): mektupsuz, kısa özetsiz `birak` (SyncCoordinator.probeNearby): eşi bağlı sayar. `away: true` taşıyan yoklama
 * "ayrılıyorum" bildirimidir (27 Aralık 2026; POSTA_VE_BULUT.md 3.8 › Kart): telefon arka plana geçince ve yerel arka plan işi
 * eşlerle konuşmayı bitirince gider, eş onu hemen bağlı saymaz olur. Önceki sürüm alanı tanımaz, isteği yoklama sayar.
 */
type Table = { seen?: SeenClaim[]; boxes?: string[]; inbox?: InboxReport };
export type PostRequest =
  | ({ type: 'getir'; records: Array<[string, string]>; ops: string[]; have: string[]; digest?: string; at?: number } & Table)
  | ({ type: 'birak'; letters: SealedEnvelope[]; digest?: string; at?: number; away?: true } & Table);

/** "Ayrılıyorum" bildirimi: Android (PostRequests.away) ve iPhone (PostRequests.away) birebir aynısını kurar (test-verileri/posta). */
export const AWAY_REQUEST: PostRequest = { type: 'birak', letters: [], away: true };

/** Açılan istek yoklama mı, ayrılıyorum mu; ikisi de değilse (konuşma) undefined. */
export function probeKind(request: PostRequest): 'probe' | 'away' | undefined {
  if (request.type !== 'birak' || request.letters.length > 0 || request.digest !== undefined) return undefined;
  return request.away === true ? 'away' : 'probe';
}

export type PostReply =
  | ({ type: 'getir'; letters: SealedEnvelope[]; unlocked: boolean; more: boolean; digest?: string; at?: number } & Table)
  | ({ type: 'birak'; accepted: number; digest?: string; unlocked?: boolean; pending?: boolean; at?: number } & Table);

/** Gelen isteği açmak için denenecek anahtarlar: hangisi açarsa istek o eştendir. */
export interface PostKey {
  peerId: string;
  key: Uint8Array;
}

/**
 * Eşleşmiş iki cihazın ortak posta anahtarı (keşif anahtarıyla aynı yöntem, farklı bağlam). Kasa açıkken türetilir ve
 * ağ sırlarında saklanır: kasa kilitliyken mektup alıp vermek için yeterlidir ama hiçbir mektubu açamaz.
 */
export async function derivePostKey(self: DeviceIdentity, peer: DevicePublicInfo): Promise<Uint8Array> {
  const shared = await self.deriveSharedSecret(peer.ecdhPublicKey);
  const ids = [self.deviceId, peer.deviceId].sort();
  return hkdfSha256(shared, new Uint8Array(0), utf8ToBytes(canonicalJson([CONTEXT, 'key', ...ids])), 32);
}

export const isPostFrame = (value: unknown): value is PostFrame =>
  isObject(value) && value.v === VERSION && isString(value.posta);

/** İsteği mühürler; cevabı açarken gereken istek kimliğini de döner. */
export async function sealPostRequest(
  key: Uint8Array,
  from: string,
  request: PostRequest
): Promise<{ frame: PostFrame; id: string }> {
  const id = bytesToBase64Url(randomBytes(ID_BYTES));
  const frame = await seal(key, { ...request, id, from }, requestAad());
  return { frame, id };
}

/**
 * İsteği eşlerin anahtarlarıyla açmayı dener. Açan anahtarın eşi ile istekteki gönderen aynı olmalı ve bu cihaz
 * olmamalı: aynı anahtar iki yönde de geçerli olduğu için kendi isteğimizin bize geri yansıtılması reddedilir.
 */
export async function openPostRequest(
  keys: PostKey[],
  self: string,
  frame: PostFrame
): Promise<{ peerId: string; id: string; request: PostRequest }> {
  checkLength(frame);
  const unknownSender = new SyncProtocolError('Posta isteği tanınan bir eşten gelmiyor.');
  let bytes: Uint8Array;
  try {
    bytes = base64UrlToBytes(frame.posta);
  } catch {
    throw unknownSender;
  }
  for (const { peerId, key } of keys) {
    let value: unknown;
    try {
      if (!(await mayOpen(key, bytes))) continue;
      value = await openBytes(key, bytes, requestAad());
    } catch {
      continue;
    }
    if (!isObject(value) || value.from !== peerId || value.from === self || !isString(value.id) || !ID_PATTERN.test(value.id)) {
      throw new SyncProtocolError('Posta isteği beklenen yapıda değil.');
    }
    return { peerId, id: value.id, request: parseRequest(value) };
  }
  throw unknownSender;
}

/**
 * Bu anahtar isteği açabilir mi: yalnız ilk blok etiketi denetlenmeden açılır, düz metin JSON nesnesi gibi (`{"`)
 * başlamalı. İstek kimliği doğrulanmadan önce her eşin anahtarıyla bütün çerçeve (16 milyon karaktere kadar) çözülmez,
 * 16 bayt çözülür (inceleme bulgusu G8). Yanlış anahtar bu denetimi 65536'da bir geçer; geçerse de tam çözme (etiket)
 * reddeder. İstek JS'te, Swift'te ve Kotlin'de JSON nesnesi olarak mühürlenir.
 */
async function mayOpen(key: Uint8Array, bytes: Uint8Array): Promise<boolean> {
  if (bytes.length <= IV_BYTES + TAG_BYTES) return false;
  const head = await aesGcmPeekFirstBlock(key, { iv: bytes.subarray(0, IV_BYTES), ciphertext: bytes.subarray(IV_BYTES) });
  return head[0] === 0x7b && head[1] === 0x22;
}

export function sealPostReply(key: Uint8Array, id: string, reply: PostReply): Promise<PostFrame> {
  return seal(key, reply, replyAad(id));
}

/** Cevabı açar; başka bir isteğin cevabı ya da beklenmeyen tür reddedilir. */
export async function openPostReply<T extends PostReply['type']>(
  key: Uint8Array,
  id: string,
  type: T,
  frame: unknown
): Promise<Extract<PostReply, { type: T }>> {
  if (!isPostFrame(frame)) {
    throw new SyncProtocolError('Posta cevabı beklenen yapıda değil.');
  }
  checkLength(frame);
  let value: unknown;
  try {
    value = await open(key, frame, replyAad(id));
  } catch {
    throw new SyncProtocolError('Posta cevabı açılamadı.');
  }
  const reply = parseReply(value);
  if (reply.type !== type) {
    throw new SyncProtocolError('Posta cevabı beklenen türde değil.');
  }
  return reply as Extract<PostReply, { type: T }>;
}

const requestAad = (): Uint8Array => utf8ToBytes(canonicalJson([CONTEXT, VERSION, 'istek']));

const replyAad = (id: string): Uint8Array => utf8ToBytes(canonicalJson([CONTEXT, VERSION, 'cevap', id]));

async function seal(key: Uint8Array, value: unknown, aad: Uint8Array): Promise<PostFrame> {
  const { iv, ciphertext } = await aesGcmEncrypt(await importAesKey(key), utf8ToBytes(JSON.stringify(value)), aad);
  return { v: VERSION, posta: bytesToBase64Url(concatBytes(iv, ciphertext)) };
}

function open(key: Uint8Array, frame: PostFrame, aad: Uint8Array): Promise<unknown> {
  return openBytes(key, base64UrlToBytes(frame.posta), aad);
}

async function openBytes(key: Uint8Array, bytes: Uint8Array, aad: Uint8Array): Promise<unknown> {
  const plaintext = await aesGcmDecrypt(
    await importAesKey(key),
    { iv: bytes.subarray(0, IV_BYTES), ciphertext: bytes.subarray(IV_BYTES) },
    aad
  );
  return JSON.parse(bytesToUtf8(plaintext));
}

function checkLength(frame: PostFrame): void {
  if (frame.posta.length > MAX_FRAME_LENGTH) {
    throw new SyncProtocolError('Mesaj izin verilen boyutu aşıyor.');
  }
}

/**
 * Gönderenin saatiyle an: negatif olmayan güvenli tamsayı. Üst sınırı yok (alanın saatini bilmez): ileri tarihli anı kullanan
 * sınırlar (SyncCoordinator.noteBoxes).
 */
const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

/** Geçersiz tek tek girdiler atlanır; çerçeve bozuksa istek reddedilir. */
function parseRequest(value: Record<string, unknown>): PostRequest {
  const invalid = new SyncProtocolError('Posta isteği beklenen yapıda değil.');
  if (value.type === 'getir') {
    if (!Array.isArray(value.records) || !Array.isArray(value.ops) || !Array.isArray(value.have)) throw invalid;
    return {
      type: 'getir',
      records: value.records.filter(isSummaryEntry),
      ops: value.ops.filter(isString),
      have: value.have.filter(isString).slice(0, MAX_HAVE),
      ...(isDigest(value.digest) && { digest: value.digest }),
      ...(isTime(value.at) && { at: value.at }),
      ...tableOf(value),
    };
  }
  if (value.type === 'birak') {
    if (!Array.isArray(value.letters)) throw invalid;
    return {
      type: 'birak',
      letters: value.letters.filter(isSealedEnvelope).slice(0, MAX_LETTERS),
      ...(isDigest(value.digest) && { digest: value.digest }),
      ...(isTime(value.at) && { at: value.at }),
      ...(value.away === true && { away: true as const }),
      ...tableOf(value),
    };
  }
  throw invalid;
}

/**
 * Çerçevedeki tablo: bozuk girdi atlanır, fazlası kırpılır (ilk 5 iddia, iddia başına ilk 256 kimlik, ilk 8 kutu; metin olmayan
 * öğesi olan kutu listesi bütünüyle yok sayılır), çerçeve yine açılır (sync/table.ts).
 */
const tableOf = (value: Record<string, unknown>): Table =>
  tableFields(parseSeen(value.seen), parseBoxes(value.boxes), parseInbox(value.inbox));

function parseReply(value: unknown): PostReply {
  const invalid = new SyncProtocolError('Posta cevabı beklenen yapıda değil.');
  if (!isObject(value)) throw invalid;
  if (value.type === 'getir') {
    if (!Array.isArray(value.letters) || typeof value.unlocked !== 'boolean' || typeof value.more !== 'boolean') throw invalid;
    return {
      type: 'getir',
      letters: value.letters.filter(isSealedEnvelope).slice(0, MAX_LETTERS),
      unlocked: value.unlocked,
      more: value.more,
      ...(isDigest(value.digest) && { digest: value.digest }),
      ...(isTime(value.at) && { at: value.at }),
      ...tableOf(value),
    };
  }
  if (value.type === 'birak') {
    if (typeof value.accepted !== 'number' || !Number.isFinite(value.accepted)) throw invalid;
    return {
      type: 'birak',
      accepted: value.accepted,
      ...(isDigest(value.digest) && { digest: value.digest }),
      ...(typeof value.unlocked === 'boolean' && { unlocked: value.unlocked }),
      ...(typeof value.pending === 'boolean' && { pending: value.pending }),
      ...(isTime(value.at) && { at: value.at }),
      ...tableOf(value),
    };
  }
  throw invalid;
}
