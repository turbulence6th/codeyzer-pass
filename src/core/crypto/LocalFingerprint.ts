import { deriveHmacKey, hmacSign } from './primitives';
import { bytesToBase64Url, canonicalJson, utf8ToBytes } from '../encoding';

const CONTEXT = 'codeyzer-local-fingerprint-v1';
const VAULT_KEY_BYTES = 32;
/** İzin uzunluğu: 16 bayt (128 bit), base64url 22 karakter; eşitliği söylemeye yeter, çakışma olası değil. */
const FINGERPRINT_BYTES = 16;

/**
 * Bu cihazda bir değerin yerel izi: iki kaydın aynı gizli değeri (parola) taşıdığını, değerleri çözmeden söyler
 * (KASA_VE_ANAHTARLAR.md 3.6, mimari 4.2). İz = HMAC-SHA256(anahtar, UTF-8 değer)'in ilk 16 baytı, base64url; anahtar =
 * HKDF-SHA256(kasa anahtarı, tuz boş, bağlam = UTF-8 JSON ["codeyzer-local-fingerprint-v1", amaç]). Anahtar dışa
 * aktarılamaz, kasa anahtarıyla aynı yerde ve korumadadır; kilitte bırakılır. Kasa anahtarını bilmeyen izden değeri
 * deneyerek bulamaz (tuzsuz özetin aksine, sözlükle denenemez). Her cihazın kasa anahtarı ayrıdır: iz yalnız bu cihazda
 * anlamlıdır, eşitlenmez. Ortak örnek: test-verileri/yerel-kasa/ornekler.json › özetlerin "iz" alanı.
 */
export class LocalFingerprint {
  private constructor(private readonly key: CryptoKey) {}

  static async fromVaultKey(vaultKey: Uint8Array, purpose: string): Promise<LocalFingerprint> {
    if (vaultKey.length !== VAULT_KEY_BYTES) throw new Error('Kasa anahtarı 32 bayt olmalı.');
    return new LocalFingerprint(await deriveHmacKey(vaultKey, new Uint8Array(0), utf8ToBytes(canonicalJson([CONTEXT, purpose]))));
  }

  /** Değerin izi; değerin baytları hesaptan sonra sıfırlanır. */
  async of(value: string): Promise<string> {
    const bytes = utf8ToBytes(value);
    try {
      return bytesToBase64Url((await hmacSign(this.key, bytes)).slice(0, FINGERPRINT_BYTES));
    } finally {
      bytes.fill(0);
    }
  }
}
