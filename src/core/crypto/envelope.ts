import { DeviceIdentity } from './DeviceIdentity';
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
import type { DevicePublicInfo, SealedEnvelope } from '../types';

const CONTEXT = 'codeyzer-envelope-v1';
const VERSION = 1;
/** Zarftaki ML-DSA imzasının adı: imzalanan metnin ve şifreli imzanın AAD'sinin etiketi. */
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
  kem?: HybridPart;
}

/**
 * Karma mühürün ML-KEM payı. Şifreli metin (1568 bayt) ve alıcının ML-KEM açık anahtarı (1568 bayt) bağlamaya
 * SHA-256 özetleriyle girer: HKDF'nin bağlam (info) alanı bazı gerçeklemelerde sınırlıdır (Node'da 1024 bayt).
 */
interface HybridPart {
  /** Zarftaki kct. */
  ciphertext: string;
  /** kss: ML-KEM ortak sırrı. */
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
 * Karma mühür (AGENTS.md 3.14): alıcı ML-KEM-1024 anahtarını duyurduysa ve gönderen de ML-KEM kullanabiliyorsa
 * (çalışma ortamı destekliyorsa kendi anahtarı vardır) ayrıca kss = ML-KEM.Encaps(alıcı); kss hem gönderen bilgisinin
 * hem içeriğin anahtarına katılır. Bağlama iki şifreli metin (epk, kct) ve alıcının iki açık anahtarı girer: bugün
 * kopyalanan mektup, ileride ECDH kuantum bilgisayarla kırılsa da ML-KEM kırılmadıkça açılmaz.
 *
 * Gönderenin kuantuma dayanıklı doğrulaması (3.14): gönderenin ML-DSA-87 anahtarı varsa zarf ayrıca onun imzasını taşır
 * (sg, içeriğin anahtarıyla şifreli: imza göndereni ele vermesin). İmzalanan metin zarfın açık parçalarını (epk, kct), iki
 * cihazı, alıcının anahtarlarını ve içeriğin SHA-256'sını bağlar (signedTranscript): imza başka zarfa, alıcıya ya da
 * içeriğe taşınamaz. Göndericinin ML-DSA anahtarını bilen ve ML-DSA'yı doğrulayabilen alıcı imzasız ya da geçersiz imzalı
 * zarfı reddeder (silinen imza düşürme sayılır); anahtarı bilmeyen ya da doğrulayamayan alıcı ss'e (klasik) güvenir.
 */
export async function sealEnvelope(
  sender: DeviceIdentity,
  recipient: DevicePublicInfo,
  plaintext: Uint8Array
): Promise<SealedEnvelope> {
  if (!(await DeviceIdentity.verifyPublicInfo(recipient))) {
    throw new EnvelopeError('Alıcı cihaz bilgisi doğrulanamadı.');
  }
  const ephemeral = await generateEcdhKeyPair();
  const epk = bytesToBase64Url(await exportPublicKey(ephemeral.publicKey));
  const recipientKey = await importEcdhPublicKey(base64UrlToBytes(recipient.ecdhPublicKey));
  const es = await deriveSharedSecret(ephemeral.privateKey, recipientKey);
  let seal: Seal = { epk, es };
  if (recipient.kemPublicKey !== undefined && sender.kemPublicKey !== undefined) {
    const recipientKem = base64UrlToBytes(recipient.kemPublicKey);
    const kem = await sender.encapsulateTo(recipientKem).catch(() => {
      throw new EnvelopeError('Alıcının ML-KEM anahtarına mühürlenemedi.');
    });
    seal = {
      epk,
      es,
      kem: {
        ciphertext: bytesToBase64Url(kem.ciphertext),
        secret: kem.sharedSecret,
        ciphertextDigest: await digest(kem.ciphertext),
        recipientKeyDigest: await digest(recipientKem),
      },
    };
  }

  const sid = await encrypt(
    await deriveSenderKey(seal, recipient),
    utf8ToBytes(canonicalJson(sender.publicInfo)),
    additionalData(seal)
  );
  const ss = await sender.deriveSharedSecret(recipient.ecdhPublicKey);
  const payloadKey = await derivePayloadKey(seal, ss, sender.publicInfo, recipient);
  const ct = await encrypt(payloadKey, plaintext, additionalData(seal, sid));
  const envelope: SealedEnvelope = seal.kem ? { v: VERSION, epk, kct: seal.kem.ciphertext, sid, ct } : { v: VERSION, epk, sid, ct };
  if (sender.dsaPublicKey === undefined) return envelope;
  const signature = await sender.signDsa(await signedTranscript(seal, sender.publicInfo, recipient, plaintext));
  return { ...envelope, sg: await encrypt(payloadKey, signature, additionalData(seal, sid, SIGNATURE)) };
}

/** Zarfı açar; gönderen yetkilendirilmezse UntrustedDeviceError, kriptografik hata durumunda EnvelopeError fırlatır. */
export async function openEnvelope(
  recipient: DeviceIdentity,
  authorize: SenderAuthorizer,
  envelope: SealedEnvelope
): Promise<OpenedEnvelope> {
  if (
    !envelope ||
    envelope.v !== VERSION ||
    typeof envelope.epk !== 'string' ||
    (envelope.kct !== undefined && typeof envelope.kct !== 'string') ||
    typeof envelope.sid !== 'string' ||
    typeof envelope.ct !== 'string' ||
    (envelope.sg !== undefined && typeof envelope.sg !== 'string')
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
    // Göndericinin ML-DSA anahtarı biliniyorsa imza şarttır: silinmiş, değiştirilmiş ya da başka anahtarla atılmış imza
    // düşürme denemesidir. Doğrulayamayan alıcı (desteklemeyen çalışma ortamı) klasik doğrulamayla yetinir.
    if (sender.dsaPublicKey !== undefined && recipient.canVerifyDsa) {
      if (envelope.sg === undefined) throw new Error('İmza yok.');
      const signature = await decrypt(payloadKey, envelope.sg, additionalData(seal, envelope.sid, SIGNATURE));
      const transcript = await signedTranscript(seal, sender, self, plaintext);
      if (!(await recipient.verifyDsa(sender.dsaPublicKey, signature, transcript))) throw new Error('İmza tutmuyor.');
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
    const seal: Seal = { epk: envelope.epk, es };
    if (envelope.kct !== undefined) {
      // Karma mühür: bu cihazın ML-KEM anahtarı yoksa (ya da başka anahtara kapsüllenmişse) açılmaz
      const ciphertext = base64UrlToBytes(envelope.kct);
      seal.kem = {
        ciphertext: envelope.kct,
        secret: await recipient.decapsulate(ciphertext),
        ciphertextDigest: await digest(ciphertext),
        recipientKeyDigest: await digest(base64UrlToBytes(self.kemPublicKey ?? '')),
      };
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

/** Mühürün açık parçaları: geçici ECDH anahtarı, karma mühürde ayrıca ML-KEM şifreli metni (özeti). */
const exchanged = (seal: Seal): string[] => (seal.kem ? [seal.epk, seal.kem.ciphertextDigest] : [seal.epk]);

/** Karma mühürde alıcının ML-KEM açık anahtarı (özeti) da bağlama girer. */
const recipientKeys = (seal: Seal, recipient: DevicePublicInfo): string[] =>
  seal.kem ? [recipient.ecdhPublicKey, seal.kem.recipientKeyDigest] : [recipient.ecdhPublicKey];

const additionalData = (seal: Seal, ...parts: string[]): Uint8Array =>
  utf8ToBytes(canonicalJson([CONTEXT, VERSION, ...exchanged(seal), ...parts]));

/**
 * Gönderenin ML-DSA ile imzaladığı metin: [bağlam, "sg", epk, (kct özeti), gönderen kimliği, alıcı kimliği, alıcının ECDH
 * anahtarı, (alıcının ML-KEM anahtarının özeti), içeriğin SHA-256'sı] (UTF-8 JSON, özetler base64url). Swift'teki karşılığı
 * apple/Sources/CodeyzerKasa/Posta.swift › Envelope; ortak örnekler test-verileri/ml-dsa/ornekler.json › mektup.
 */
async function signedTranscript(
  seal: Seal,
  sender: DevicePublicInfo,
  recipient: DevicePublicInfo,
  plaintext: Uint8Array
): Promise<Uint8Array> {
  return utf8ToBytes(
    canonicalJson([
      CONTEXT,
      SIGNATURE,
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
  const ikm = seal.kem ? concatBytes(seal.es, seal.kem.secret) : seal.es;
  return importAesKey(await hkdfSha256(ikm, EMPTY_SALT, info, KEY_BYTES));
}

async function derivePayloadKey(
  seal: Seal,
  ss: Uint8Array,
  sender: DevicePublicInfo,
  recipient: DevicePublicInfo
): Promise<CryptoKey> {
  const keys = recipientKeys(seal, recipient);
  const info = utf8ToBytes(
    canonicalJson([
      CONTEXT,
      'payload',
      ...exchanged(seal),
      sender.deviceId,
      sender.ecdhPublicKey,
      recipient.deviceId,
      ...keys,
    ])
  );
  const ikm = seal.kem ? concatBytes(seal.es, ss, seal.kem.secret) : concatBytes(seal.es, ss);
  return importAesKey(await hkdfSha256(ikm, EMPTY_SALT, info, KEY_BYTES));
}

async function encrypt(key: CryptoKey, plaintext: Uint8Array, aad: Uint8Array): Promise<string> {
  const { iv, ciphertext } = await aesGcmEncrypt(key, plaintext, aad);
  return bytesToBase64Url(concatBytes(iv, ciphertext));
}

async function decrypt(key: CryptoKey, packed: string, aad: Uint8Array): Promise<Uint8Array> {
  const bytes = base64UrlToBytes(packed);
  return aesGcmDecrypt(key, { iv: bytes.subarray(0, IV_BYTES), ciphertext: bytes.subarray(IV_BYTES) }, aad);
}
