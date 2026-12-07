import { DeviceIdentity } from './DeviceIdentity';
import { isEnvelopeKemList, isEnvelopeSignatureList, kemSpecs } from './algorithms';
import {
  aesGcmDecrypt,
  aesGcmEncrypt,
  deriveSharedSecret,
  exportPublicKey,
  generateEcdhKeyPair,
  hkdfSha256,
  importAesKey,
  importEcdhPublicKey,
  sha256,
} from './primitives';
import { base64UrlToBytes, bytesToBase64Url, bytesToUtf8, canonicalJson, concatBytes, utf8ToBytes } from '../encoding';
import { DsaUnavailableError, EnvelopeError, UntrustedDeviceError } from '../errors';
import type { AlgSignature, DevicePublicInfo, KemCiphertext, SealedEnvelope } from '../types';

const CONTEXT = 'codeyzer-envelope-v1';
const VERSION = 1;
/** Zarftaki imzaların adı: imzalanan metnin ve şifreli imzanın AAD'sinin etiketi. */
const SIGNATURE = 'sg';
const IV_BYTES = 12;
const KEY_BYTES = 32;
const EMPTY_SALT = new Uint8Array(0);

/**
 * Zarfı açan cihazın, zarfın içindeki gönderen bilgisini kabul edip etmediğine karar verir.
 * Kabul ederse kendi bildiği (güvendiği) bilgiyi döner; anahtarlar iddia edilenle aynı olmalıdır.
 */
export type SenderAuthorizer = (
  claimed: DevicePublicInfo
) => DevicePublicInfo | undefined | Promise<DevicePublicInfo | undefined>;

export interface OpenedEnvelope {
  sender: DevicePublicInfo;
  plaintext: Uint8Array;
}

/** Anahtar türetmeye ve AAD'ye giren mühür parçaları. */
interface Seal {
  epk: string;
  es: Uint8Array;
  kems: HybridPart[];
}

/**
 * Karma mühürün bir KEM payı. Şifreli metin ve alıcının o algoritmadaki açık anahtarı bağlamaya SHA-256 özetleriyle girer:
 * HKDF'nin bağlam (info) alanı bazı gerçeklemelerde sınırlıdır (Node'da 1024 bayt).
 */
interface HybridPart {
  alg: string;
  /** Zarftaki kem öğesinin ct'si. */
  ciphertext: string;
  /** KEM ortak sırrı. */
  secret: Uint8Array;
  ciphertextDigest: string;
  recipientKeyDigest: string;
}

/**
 * Mesajı alıcı cihazın açık anahtarına mühürler (Noise "X" tek yönlü desenine benzer):
 *   es = ECDH(geçici, alıcı)     → gönderen bilgisini şifreler; ağı dinleyen kimin konuştuğunu göremez
 *   ss = ECDH(gönderen, alıcı)   → içerik anahtarına katılır; başka bir cihaz gönderen adına mesaj üretemez
 * Zarfta cihaz kimliği, adı veya kalıcı bir tanımlayıcı yoktur; her mesaj yeni bir geçici anahtar kullanır.
 * Sınır: alıcının özel anahtarı ele geçirilirse eski mesajlar açılabilir ve alıcıya başkası adına mesaj
 * gönderilebilir; bu durumda alıcı cihaz zaten ele geçmiş demektir.
 *
 * Karma mühür (AGENTS.md 3.14 › Algoritma çevikliği): alıcının duyurduğu KEM algoritmalarıyla göndericinin anahtarı olan KEM
 * algoritmalarının kesişiminden en yüksek sıralı tek algoritmayla (eşitse adı alfabede önce gelen) ayrıca alıcının o
 * anahtarına bir sır kapsüllenir (zarfın kem'i). KEM sırları hem gönderen bilgisinin hem içeriğin anahtarına katılır.
 * Bağlama geçici anahtar, her KEM'in adı ve şifreli metni, alıcının ECDH anahtarı ve o KEM'deki açık anahtarı girer: bugün
 * kopyalanan mektup, ileride ECDH kuantum bilgisayarla kırılsa da KEM kırılmadıkça açılmaz. Ortak KEM yoksa klasik mühür.
 *
 * Gönderenin kuantuma dayanıklı doğrulaması (3.14): gönderen anahtarı olan her imza algoritmasıyla imzalar (sg, içeriğin
 * anahtarıyla şifreli: imza göndereni ele vermesin). İmzalanan metin algoritmanın adını, zarfın açık parçalarını, iki
 * cihazı, alıcının anahtarlarını ve içeriğin SHA-256'sını bağlar (signedTranscript): imza başka zarfa, alıcıya, içeriğe ya
 * da algoritmaya taşınamaz. Alıcı, göndericinin listedeki anahtarı bilinen ve kendisinin doğrulayabildiği her imza
 * algoritması için geçerli imza ister (silinen imza düşürme sayılır); diğer imzaları yok sayar.
 */
export async function sealEnvelope(
  sender: DeviceIdentity,
  recipient: DevicePublicInfo,
  plaintext: Uint8Array
): Promise<SealedEnvelope> {
  if (!(await DeviceIdentity.verifyPublicInfo(recipient, sender.algorithms))) {
    throw new EnvelopeError('Alıcı cihaz bilgisi doğrulanamadı.');
  }
  const ephemeral = await generateEcdhKeyPair();
  const epk = bytesToBase64Url(await exportPublicKey(ephemeral.publicKey));
  const recipientKey = await importEcdhPublicKey(base64UrlToBytes(recipient.ecdhPublicKey));
  const es = await deriveSharedSecret(ephemeral.privateKey, recipientKey);
  const seal: Seal = { epk, es, kems: [] };
  const kem = chooseKem(sender, recipient);
  if (kem) {
    const recipientKem = base64UrlToBytes(kem.key);
    const sealed = await sender.encapsulateTo(kem.alg, recipientKem).catch(() => {
      throw new EnvelopeError('Alıcının KEM anahtarına mühürlenemedi.');
    });
    seal.kems.push({
      alg: kem.alg,
      ciphertext: bytesToBase64Url(sealed.ciphertext),
      secret: sealed.sharedSecret,
      ciphertextDigest: await digest(sealed.ciphertext),
      recipientKeyDigest: await digest(recipientKem),
    });
  }

  const sid = await encrypt(
    await deriveSenderKey(seal, recipient),
    utf8ToBytes(canonicalJson(sender.publicInfo)),
    additionalData(seal)
  );
  const ss = await sender.deriveSharedSecret(recipient.ecdhPublicKey);
  const payloadKey = await derivePayloadKey(seal, ss, sender.publicInfo, recipient);
  const ct = await encrypt(payloadKey, plaintext, additionalData(seal, sid));
  const kemList: KemCiphertext[] = seal.kems.map((part) => ({ alg: part.alg, ct: part.ciphertext }));
  const envelope: SealedEnvelope = { v: VERSION, epk, ...(kemList.length > 0 && { kem: kemList }), sid, ct };
  const signers = sender.signatureAlgorithms;
  if (signers.length === 0) return envelope;
  const sg: AlgSignature[] = [];
  for (const alg of signers) {
    const signature = await sender.signWith(alg, await signedTranscript(alg, seal, sender.publicInfo, recipient, plaintext));
    sg.push({ alg, sig: await encrypt(payloadKey, signature, additionalData(seal, sid, SIGNATURE, alg)) });
  }
  return { ...envelope, sg };
}

/**
 * Mühürlenecek KEM: alıcının duyurduğu, göndericinin bildiği ve anahtarı olan KEM algoritmalarından en yüksek sıralı (eşitse
 * adı alfabede önce gelen); yoksa yok (klasik mühür).
 */
function chooseKem(sender: DeviceIdentity, recipient: DevicePublicInfo): { alg: string; key: string } | undefined {
  const own = new Set(sender.kemAlgorithms);
  const candidates = kemSpecs(sender.algorithms)
    .filter((spec) => own.has(spec.id))
    .flatMap((spec) => {
      const entry = recipient.algKeys?.find((key) => key.alg === spec.id);
      return entry ? [{ rank: spec.rank, alg: spec.id, key: entry.key }] : [];
    })
    .sort((a, b) => b.rank - a.rank || (a.alg < b.alg ? -1 : a.alg > b.alg ? 1 : 0));
  return candidates[0];
}

/**
 * Zarfı açar; gönderen yetkilendirilmezse UntrustedDeviceError, biçim ya da kriptografik hata durumunda EnvelopeError
 * fırlatır. Zarfın her KEM'i için bu cihazın o algoritmada anahtarı olmalı (yoksa açılmaz). Doğrulayıcının kendi hatası
 * (DsaUnavailableError) yukarı gider: mektup atılmasın, sonra yeniden denensin.
 */
export async function openEnvelope(
  recipient: DeviceIdentity,
  authorize: SenderAuthorizer,
  envelope: SealedEnvelope
): Promise<OpenedEnvelope> {
  if (
    !envelope ||
    envelope.v !== VERSION ||
    typeof envelope.epk !== 'string' ||
    (envelope.kem !== undefined && !isEnvelopeKemList(envelope.kem)) ||
    typeof envelope.sid !== 'string' ||
    typeof envelope.ct !== 'string' ||
    (envelope.sg !== undefined && !isEnvelopeSignatureList(envelope.sg))
  ) {
    throw new EnvelopeError('Geçersiz veya desteklenmeyen zarf.');
  }
  const self = recipient.listedInfo;
  const { seal, claimed } = await openSenderSection(recipient, self, envelope);
  const sender = await authorize(claimed);
  if (!sender || !sameDevice(sender, claimed)) {
    throw new UntrustedDeviceError('Zarfın göndereni güvenilir bir cihaz değil.');
  }
  try {
    const ss = await recipient.deriveSharedSecret(sender.ecdhPublicKey);
    const payloadKey = await derivePayloadKey(seal, ss, sender, self);
    const plaintext = await decrypt(payloadKey, envelope.ct, additionalData(seal, envelope.sid));
    // Göndericinin anahtarı bilinen ve bu cihazın doğrulayabildiği her algoritmanın imzası şarttır: silinmiş, değiştirilmiş
    // ya da başka anahtarla atılmış imza düşürme denemesidir. Bilinmeyen ya da doğrulanamayan algoritmaların imzası açılmaz.
    for (const key of sender.algKeys ?? []) {
      if (!recipient.canVerify(key.alg)) continue;
      const entry = envelope.sg?.find((item) => item.alg === key.alg);
      if (!entry) throw new Error('İmza yok.');
      const signature = await decrypt(payloadKey, entry.sig, additionalData(seal, envelope.sid, SIGNATURE, key.alg));
      const transcript = await signedTranscript(key.alg, seal, sender, self, plaintext);
      if (!(await recipient.verifyWith(key.alg, key.key, signature, transcript))) throw new Error('İmza tutmuyor.');
    }
    return { sender, plaintext };
  } catch (error) {
    // Doğrulayıcının hatası geçersiz imza değildir: mektup atılmasın, sonra yeniden denensin (3.14)
    if (error instanceof DsaUnavailableError) throw error;
    throw new EnvelopeError('Zarf açılamadı veya doğrulanamadı.');
  }
}

async function openSenderSection(
  recipient: DeviceIdentity,
  self: DevicePublicInfo,
  envelope: SealedEnvelope
): Promise<{ seal: Seal; claimed: DevicePublicInfo }> {
  try {
    const es = await recipient.deriveSharedSecret(envelope.epk);
    const seal: Seal = { epk: envelope.epk, es, kems: [] };
    for (const entry of envelope.kem ?? []) {
      // Bu cihazın o algoritmada anahtarı yoksa (bilinmeyen KEM, başka adla yazılmış şifreli metin) açılmaz
      const ownKey = recipient.publicKeyOf(entry.alg);
      if (ownKey === undefined || !recipient.kemAlgorithms.includes(entry.alg)) throw new Error('KEM anahtarı yok.');
      const ciphertext = base64UrlToBytes(entry.ct);
      seal.kems.push({
        alg: entry.alg,
        ciphertext: entry.ct,
        secret: await recipient.decapsulate(entry.alg, ciphertext),
        ciphertextDigest: await digest(ciphertext),
        recipientKeyDigest: await digest(base64UrlToBytes(ownKey)),
      });
    }
    const senderKey = await deriveSenderKey(seal, self);
    const claimed = JSON.parse(bytesToUtf8(await decrypt(senderKey, envelope.sid, additionalData(seal))));
    if (!claimed || typeof claimed.deviceId !== 'string' || typeof claimed.ecdhPublicKey !== 'string') {
      throw new Error('Geçersiz gönderen bilgisi.');
    }
    return { seal, claimed };
  } catch {
    throw new EnvelopeError('Zarf açılamadı veya doğrulanamadı.');
  }
}

const sameDevice = (a: DevicePublicInfo, b: DevicePublicInfo): boolean =>
  a.deviceId === b.deviceId && a.ecdhPublicKey === b.ecdhPublicKey && a.signingPublicKey === b.signingPublicKey;

const digest = async (bytes: Uint8Array): Promise<string> => bytesToBase64Url(await sha256(bytes));

/** Mühürün açık parçaları: geçici ECDH anahtarı, karma mühürde her KEM'in adı ve şifreli metninin özeti. */
const exchanged = (seal: Seal): string[] => [seal.epk, ...seal.kems.flatMap((part) => [part.alg, part.ciphertextDigest])];

/** Alıcının bağlamaya giren anahtarları: ECDH anahtarı, karma mühürde her KEM'in adı ve alıcının o anahtarının özeti. */
const recipientKeys = (seal: Seal, recipient: DevicePublicInfo): string[] => [
  recipient.ecdhPublicKey,
  ...seal.kems.flatMap((part) => [part.alg, part.recipientKeyDigest]),
];

/** KEM ortak sırları, listedeki sırayla art arda (klasik mühürde boş). */
const kemSecrets = (seal: Seal): Uint8Array => concatBytes(...seal.kems.map((part) => part.secret));

const additionalData = (seal: Seal, ...parts: string[]): Uint8Array =>
  utf8ToBytes(canonicalJson([CONTEXT, VERSION, ...exchanged(seal), ...parts]));

/**
 * Gönderenin bir imza algoritmasıyla imzaladığı metin: [bağlam, "sg", algoritma, ...exchanged, gönderen kimliği, alıcı
 * kimliği, ...recipientKeys, içeriğin SHA-256'sı] (UTF-8 JSON, özetler base64url). Swift'teki karşılığı
 * apple/Sources/CodeyzerKasa/Posta.swift › Envelope; ortak örnekler test-verileri/ml-dsa/ornekler.json › mektup.
 */
async function signedTranscript(
  alg: string,
  seal: Seal,
  sender: DevicePublicInfo,
  recipient: DevicePublicInfo,
  plaintext: Uint8Array
): Promise<Uint8Array> {
  return utf8ToBytes(
    canonicalJson([
      CONTEXT,
      SIGNATURE,
      alg,
      ...exchanged(seal),
      sender.deviceId,
      recipient.deviceId,
      ...recipientKeys(seal, recipient),
      await digest(plaintext),
    ])
  );
}

async function deriveSenderKey(seal: Seal, recipient: DevicePublicInfo): Promise<CryptoKey> {
  const info = utf8ToBytes(canonicalJson([CONTEXT, 'sender', ...exchanged(seal), ...recipientKeys(seal, recipient)]));
  return importAesKey(await hkdfSha256(concatBytes(seal.es, kemSecrets(seal)), EMPTY_SALT, info, KEY_BYTES));
}

async function derivePayloadKey(
  seal: Seal,
  ss: Uint8Array,
  sender: DevicePublicInfo,
  recipient: DevicePublicInfo
): Promise<CryptoKey> {
  const info = utf8ToBytes(
    canonicalJson([
      CONTEXT,
      'payload',
      ...exchanged(seal),
      sender.deviceId,
      sender.ecdhPublicKey,
      recipient.deviceId,
      ...recipientKeys(seal, recipient),
    ])
  );
  return importAesKey(await hkdfSha256(concatBytes(seal.es, ss, kemSecrets(seal)), EMPTY_SALT, info, KEY_BYTES));
}

async function encrypt(key: CryptoKey, plaintext: Uint8Array, aad: Uint8Array): Promise<string> {
  const { iv, ciphertext } = await aesGcmEncrypt(key, plaintext, aad);
  return bytesToBase64Url(concatBytes(iv, ciphertext));
}

async function decrypt(key: CryptoKey, packed: string, aad: Uint8Array): Promise<Uint8Array> {
  const bytes = base64UrlToBytes(packed);
  return aesGcmDecrypt(key, { iv: bytes.subarray(0, IV_BYTES), ciphertext: bytes.subarray(IV_BYTES) }, aad);
}
