import { HybridLogicalClock } from '../hlc';
import type { RecordConflict, SealedEnvelope } from '../types';

/** Kayıt kimliği sınırı; daha uzun kimlikler kaydedilmez ve mesajlarda atlanır. */
export const MAX_RECORD_ID_LENGTH = 200;

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const isString = (value: unknown): value is string => typeof value === 'string';

export const isRecordId = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= MAX_RECORD_ID_LENGTH;

/** Özet girdisi: [kayıt kimliği, hlc]. */
export const isSummaryEntry = (value: unknown): value is [string, string] =>
  Array.isArray(value) && value.length === 2 && isRecordId(value[0]) && HybridLogicalClock.isValid(value[1]);

export function isVaultRecord(value: unknown): boolean {
  if (!isObject(value) || !isRecordId(value.id) || !HybridLogicalClock.isValid(value.hlc)) return false;
  if (typeof value.deleted !== 'boolean') return false;
  return value.deleted ? value.payload === undefined : isObject(value.payload);
}

/** Diskten okunan çakışma (RecordConflict) biçiminde mi; şifreli hal açılırken doğrulanır. */
export function isRecordConflict(value: unknown): value is RecordConflict {
  if (!isObject(value) || !HybridLogicalClock.isValid(value.winner) || typeof value.at !== 'number') return false;
  const { lost } = value;
  return (
    isObject(lost) &&
    isRecordId(lost.id) &&
    HybridLogicalClock.isValid(lost.hlc) &&
    typeof lost.deleted === 'boolean' &&
    isString(lost.iv) &&
    isString(lost.ciphertext)
  );
}

/**
 * Zarf biçiminde mi (içeriği ve listelerin biçimi açılırken doğrulanır); karma mühürde KEM şifreli metinleri, imza
 * algoritması olan gönderenin zarfında imzaları da vardır (listeler).
 */
export const isSealedEnvelope = (value: unknown): value is SealedEnvelope =>
  isObject(value) &&
  value.v === 1 &&
  isString(value.epk) &&
  (value.kem === undefined || Array.isArray(value.kem)) &&
  isString(value.sid) &&
  isString(value.ct) &&
  (value.sg === undefined || Array.isArray(value.sg));
