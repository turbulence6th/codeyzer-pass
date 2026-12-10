import { HybridLogicalClock } from '../core';
import type { RegistryOp, SealedEnvelope } from '../core';
import type { CloudSendLimits } from '../services/cloudPost/CloudPostService';

/**
 * Bir mektubun içeriğinin (kayıtlar ve cihaz listesi işlemleri, JSON) en büyük boyutu (inceleme bulgusu S5). Büyük
 * değişiklik (yedekten geri yükleme, toplu aktarma, yeni cihazın ilk eşitlemesi) birden çok güncelleme mektubuna bölünür:
 * mühürlü zarf içerikten ~%35 büyüktür, iCloud'un bir kaydı en çok 1 MB'tır. Birden çok mektup bugünkü biçimde geçerlidir,
 * önceki sürüm de her birini ayrı birleştirir.
 */
export const LETTER_CHARS = 256 * 1024;

/** Değişikliğin bir mektuba giden parçası. */
export interface ChangePart<R> {
  records: R[];
  ops: RegistryOp[];
}

/**
 * Değişikliğin eşe gidecek kısmı: eşin kendi yazdığı kayıtlar (damganın düğüm kimliği cihaz kimliğidir) ve kendi yaptığı
 * işlemler ona geri gitmez (inceleme bulgusu S6). Turla gelen değişiklikte "yolda" listesi yoktur: önceden yazana geri
 * mühürleniyordu. Güvenli: cihaz kimliği anahtarlardan hesaplanır, kasasını silip yeniden katılan cihaz yeni kimlikle
 * gelir, yedekten geri yükleme yeni damgayla yazar.
 */
export function changeFor<R extends { hlc: string }>(peerId: string, records: readonly R[], ops: readonly RegistryOp[]): ChangePart<R> {
  return {
    records: records.filter((record) => HybridLogicalClock.nodeIdOf(record.hlc) !== peerId),
    ops: ops.filter((op) => op.actor.deviceId !== peerId),
  };
}

/**
 * Değişiklik mektuplara bölünür: önce işlemler, sonra kayıtlar, sırayla; bir parça en çok `limit` karakterdir, ondan büyük
 * tek öğe kendi parçasındadır. Boş değişiklik tek boş parçadır.
 */
export function splitChange<R>(records: readonly R[], ops: readonly RegistryOp[], limit = LETTER_CHARS): ChangePart<R>[] {
  const parts: ChangePart<R>[] = [{ records: [], ops: [] }];
  let chars = 0;
  const place = (size: number, put: (part: ChangePart<R>) => void) => {
    if (chars > 0 && chars + size > limit) {
      parts.push({ records: [], ops: [] });
      chars = 0;
    }
    put(parts[parts.length - 1] as ChangePart<R>);
    chars += size;
  };
  ops.forEach((op) => place(JSON.stringify(op).length, (part) => part.ops.push(op)));
  records.forEach((record) => place(JSON.stringify(record).length, (part) => part.records.push(record)));
  return parts;
}

export const envelopeChars = (envelope: SealedEnvelope): number => JSON.stringify(envelope).length;

/**
 * Buluta bırakılacak mektuplar, sırayla partilere (her parti tek `send`; inceleme bulguları S5 ve S14). Bulutun tek mektup
 * sınırını aşan mektup bırakılmaz (önceki sürümün bölmediği büyük değişiklik): yerel ağdan ya da etkileşimli turla gider,
 * ötekileri tıkamaz.
 */
export function cloudBatches<T extends { envelope: SealedEnvelope }>(letters: readonly T[], limits: CloudSendLimits): T[][] {
  const batches: T[][] = [];
  let current: T[] = [];
  let chars = 0;
  for (const letter of letters) {
    const size = envelopeChars(letter.envelope);
    if (size > limits.letterChars) continue;
    if (current.length >= limits.batchLetters || (current.length > 0 && chars + size > limits.batchChars)) {
      batches.push(current);
      current = [];
      chars = 0;
    }
    current.push(letter);
    chars += size;
  }
  if (current.length > 0) batches.push(current);
  return batches;
}
