import { aesGcmDecrypt, aesGcmEncrypt, importAesKey, randomBytes } from './primitives';
import { base64UrlToBytes, bytesToBase64Url, bytesToUtf8, canonicalJson, utf8ToBytes } from '../encoding';
import { DecryptionError } from '../errors';
import type { StoredRecord, VaultRecord } from '../types';

const LOCAL_CONTEXT = 'codeyzer-local-v1';
const SUMMARY_CONTEXT = 'codeyzer-local-summary-v1';
const HISTORY_CONTEXT = 'codeyzer-local-history-v1';
const BLOB_CONTEXT = 'codeyzer-local-blob-v1';
const KEY_BYTES = 32;

/** Kasa dışında, cihaza özel şifreli veri (simge önbelleği gibi); eşitlenmez. */
export interface StoredBlob {
  v: 1;
  iv: string;
  ciphertext: string;
}

/**
 * Cihazın kendi kasasını diskte şifreleyen yerel anahtar (AES-256-GCM).
 * id, hlc ve deleted eşitleme özeti için açık durur ama AAD ile şifreli içeriğe bağlıdır; bu alanlar
 * değiştirilirse deşifre başarısız olur. Silme işaretleri de şifrelenir ve doğrulanır. Kaydın liste bilgisi (özet) tam
 * içerikten ayrı şifrelenir: kasa açılınca yalnız özetler çözülür, gizli alanlar kullanılacakları an (mimari 4.2). Halin
 * geçmişi de (VaultRecord.history) ayrı şifrelenir: önceki sürüm tam içeriği bugünkü gibi okur.
 * Ham anahtar platform katmanında işletim sistemi anahtar deposuyla sarılarak saklanır.
 */
export class LocalCipher {
  private constructor(private readonly key: CryptoKey) {}

  static async create(): Promise<{ cipher: LocalCipher; rawKey: Uint8Array }> {
    const rawKey = randomBytes(KEY_BYTES);
    return { cipher: await LocalCipher.fromRawKey(rawKey), rawKey };
  }

  static async fromRawKey(rawKey: Uint8Array): Promise<LocalCipher> {
    return new LocalCipher(await importAesKey(rawKey));
  }

  /**
   * summary: kaydın liste bilgisi (özet; gizli alan taşımaz). Verilirse tam içerikten ayrı şifrelenir (summaryIv,
   * summary). Silme işaretinin özeti yoktur. Halin geçmişi varsa o da ayrı şifrelenir (historyIv, history).
   */
  async encryptRecord<P>(record: VaultRecord<P>, summary?: unknown): Promise<StoredRecord> {
    if (!record.deleted && record.payload === undefined) {
      throw new Error('Silinmemiş kaydın içeriği olmalı.');
    }
    const plaintext = utf8ToBytes(JSON.stringify(record.deleted ? null : record.payload));
    let sealed;
    try {
      sealed = await aesGcmEncrypt(this.key, plaintext, recordAad(record));
    } finally {
      plaintext.fill(0);
    }
    const sealedRecord: StoredRecord = {
      v: 1,
      id: record.id,
      hlc: record.hlc,
      deleted: record.deleted,
      iv: bytesToBase64Url(sealed.iv),
      ciphertext: bytesToBase64Url(sealed.ciphertext),
    };
    const stored = record.history && record.history.length > 0 ? await this.withHistory(sealedRecord, record.history) : sealedRecord;
    return summary === undefined || record.deleted ? stored : this.withSummary(stored, summary);
  }

  /**
   * Kaydın tam içeriği. Çözülen baytlar JSON okunduktan sonra sıfırlanır; okunan dizgiler JavaScript'te sıfırlanamaz,
   * çağıran onları kısa süre tutar.
   */
  async decryptRecord<P>(stored: StoredRecord): Promise<VaultRecord<P>> {
    let payload: P | null;
    try {
      if (stored.v !== 1) {
        throw new Error('Desteklenmeyen kayıt sürümü.');
      }
      const plaintext = await this.openRecord(stored);
      try {
        payload = JSON.parse(bytesToUtf8(plaintext));
      } finally {
        plaintext.fill(0);
      }
    } catch {
      throw new DecryptionError(`Kayıt çözülemedi (anahtar yanlış veya veri değiştirilmiş): ${stored.id}`);
    }
    if (stored.deleted) {
      return { id: stored.id, hlc: stored.hlc, deleted: true };
    }
    return { id: stored.id, hlc: stored.hlc, deleted: false, payload: payload as P };
  }

  /** Kaydın tam içeriği doğrulanır ama okunmaz: çözülen baytlar dizgiye çevrilmeden sıfırlanır. */
  async verifyRecord(stored: StoredRecord): Promise<boolean> {
    try {
      if (stored.v !== 1) return false;
      (await this.openRecord(stored)).fill(0);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Kaydın özeti (liste bilgisi); kayıtta özet yoksa undefined. AAD kaydın kimliğine, damgasına, silme işaretine ve tam
   * içeriğin IV'sine bağlıdır: başka kayda, başka damgaya ya da başka şifreli içeriğe taşınan özet açılmaz (DecryptionError).
   */
  async decryptSummary(stored: StoredRecord): Promise<unknown> {
    if (stored.summary === undefined && stored.summaryIv === undefined) return undefined;
    try {
      if (stored.v !== 1 || typeof stored.summary !== 'string' || typeof stored.summaryIv !== 'string') {
        throw new Error('Özet eksik.');
      }
      const plaintext = await aesGcmDecrypt(
        this.key,
        { iv: base64UrlToBytes(stored.summaryIv), ciphertext: base64UrlToBytes(stored.summary) },
        summaryAad(stored)
      );
      return JSON.parse(bytesToUtf8(plaintext));
    } catch {
      throw new DecryptionError(`Kaydın özeti çözülemedi: ${stored.id}`);
    }
  }

  /**
   * Halin geçmişi (VaultRecord.history); kayıtta yoksa undefined. AAD özetinki gibi kaydın kimliğine, damgasına, silme
   * işaretine ve tam içeriğin IV'sine bağlıdır: başka hale taşınan geçmiş açılmaz (DecryptionError). Değer doğrulanmaz:
   * okuyan halin damgasına göre süzer (historyOf).
   */
  async decryptHistory(stored: StoredRecord): Promise<unknown> {
    if (stored.history === undefined && stored.historyIv === undefined) return undefined;
    try {
      if (stored.v !== 1 || typeof stored.history !== 'string' || typeof stored.historyIv !== 'string') {
        throw new Error('Geçmiş eksik.');
      }
      const plaintext = await aesGcmDecrypt(
        this.key,
        { iv: base64UrlToBytes(stored.historyIv), ciphertext: base64UrlToBytes(stored.history) },
        historyAad(stored)
      );
      return JSON.parse(bytesToUtf8(plaintext));
    } catch {
      throw new DecryptionError(`Kaydın geçmişi çözülemedi: ${stored.id}`);
    }
  }

  private async withHistory(stored: StoredRecord, history: readonly string[]): Promise<StoredRecord> {
    const { iv, ciphertext } = await aesGcmEncrypt(this.key, utf8ToBytes(JSON.stringify(history)), historyAad(stored));
    return { ...stored, historyIv: bytesToBase64Url(iv), history: bytesToBase64Url(ciphertext) };
  }

  /** Şifreli kayda özetini ekler (ya da yenisiyle değiştirir); tam içeriğe ve damgaya dokunmaz. */
  async withSummary(stored: StoredRecord, summary: unknown): Promise<StoredRecord> {
    const { iv, ciphertext } = await aesGcmEncrypt(this.key, utf8ToBytes(JSON.stringify(summary)), summaryAad(stored));
    return { ...stored, summaryIv: bytesToBase64Url(iv), summary: bytesToBase64Url(ciphertext) };
  }

  /** Ad AAD'ye bağlıdır: bir adla şifrelenen veri başka bir adın yerine konamaz. */
  async encryptBlob(name: string, value: unknown): Promise<StoredBlob> {
    const { iv, ciphertext } = await aesGcmEncrypt(this.key, utf8ToBytes(JSON.stringify(value)), blobAad(name));
    return { v: 1, iv: bytesToBase64Url(iv), ciphertext: bytesToBase64Url(ciphertext) };
  }

  async decryptBlob<T>(name: string, stored: StoredBlob): Promise<T> {
    try {
      if (stored.v !== 1) throw new Error('Desteklenmeyen sürüm.');
      const plaintext = await aesGcmDecrypt(
        this.key,
        { iv: base64UrlToBytes(stored.iv), ciphertext: base64UrlToBytes(stored.ciphertext) },
        blobAad(name)
      );
      return JSON.parse(bytesToUtf8(plaintext)) as T;
    } catch {
      throw new DecryptionError(`Yerel veri çözülemedi: ${name}`);
    }
  }

  private openRecord(stored: StoredRecord): Promise<Uint8Array> {
    return aesGcmDecrypt(
      this.key,
      { iv: base64UrlToBytes(stored.iv), ciphertext: base64UrlToBytes(stored.ciphertext) },
      recordAad(stored)
    );
  }
}

const blobAad = (name: string): Uint8Array => utf8ToBytes(canonicalJson([BLOB_CONTEXT, name]));

const recordAad = ({ id, hlc, deleted }: { id: string; hlc: string; deleted: boolean }): Uint8Array =>
  utf8ToBytes(canonicalJson([LOCAL_CONTEXT, id, hlc, deleted]));

const summaryAad = ({ id, hlc, deleted, iv }: StoredRecord): Uint8Array => utf8ToBytes(canonicalJson([SUMMARY_CONTEXT, id, hlc, deleted, iv]));

const historyAad = ({ id, hlc, deleted, iv }: StoredRecord): Uint8Array => utf8ToBytes(canonicalJson([HISTORY_CONTEXT, id, hlc, deleted, iv]));
