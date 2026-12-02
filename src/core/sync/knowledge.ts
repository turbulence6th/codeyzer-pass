import { sha256 } from '../crypto/primitives';
import { bytesToBase64Url, utf8ToBytes } from '../encoding';
import { isRecordId } from './validation';

const CONTEXT = 'codeyzer-ozet-v1';
const DIGEST_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** Bir cihazın bildikleri: kayıtların [kimlik, hlc] listesi ve cihaz listesi işlemlerinin kimlikleri (ikisi de açıkta durur). */
export interface Knowledge {
  records: Array<[string, string]>;
  ops: string[];
}

const byCodeUnit = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Bildiklerin kısa özeti (SHA-256, base64url), sıradan bağımsız. İki cihazın özeti aynıysa ikisi de aynı kayıtları aynı
 * sürümleriyle ve aynı işlemleri bilir: eşitlemenin taşıyacağı bir şey yoktur. Boşta eşitleme bütün kasanın listesi
 * yerine bunu taşır.
 */
export async function knowledgeDigest(knowledge: Knowledge): Promise<string> {
  const records = [...knowledge.records].sort(([a], [b]) => byCodeUnit(a, b));
  const ops = [...knowledge.ops].sort(byCodeUnit);
  return bytesToBase64Url(await sha256(utf8ToBytes(JSON.stringify([CONTEXT, records, ops]))));
}

export const isDigest = (value: unknown): value is string => typeof value === 'string' && DIGEST_PATTERN.test(value);

/**
 * Kasa kilitliyken bildikler, depodaki kayıtlardan ve işlemlerden (ikisi de açıkta durur, anahtarsız okunur). Motorun
 * kuralıyla: kayıt kimliği olmayan girdi sayılmaz; kilitli cihazın kısa özeti açık kasanınkiyle karşılaştırılabilir.
 */
export function storedKnowledge(records: Array<{ id: string; hlc: string }>, ops: Array<{ opId: string }>): Knowledge {
  return {
    records: records.filter((record) => isRecordId(record.id)).map((record): [string, string] => [record.id, record.hlc]),
    ops: ops.map((op) => op.opId),
  };
}
