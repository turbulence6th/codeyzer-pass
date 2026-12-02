import { canonicalJson, HybridLogicalClock } from '../core';
import type { BackupContents, RecordPayload, VaultRecord } from '../core';
import type { FileFilter } from '../services/files/FileService';
import { normalizeParolaPayload } from '../types/Parola';
import { analyzePasswordStrength } from '../utils/passwordUtils';
import { secureRandomIndex } from '../utils/passwordGenerator';
import type { MsgId } from '../i18n';

/** Şifreli yedek (AGENTS.md 3.13): parolanın kuralı ve üreticisi, dosyanın adı ve geri yüklemenin planı. */

/**
 * Yedek parolasının en kısa uzunluğu (inceleme bulgusu H9; önceden 8). Dosya ele geçerse parola çevrimdışı, sınırsız
 * denenir: koruma uzunluktan gelir (NIST SP 800-63B, tek etkenli parolada 15 öneriyor).
 */
export const MIN_BACKUP_PASSWORD = 14;

/**
 * Güç göstergesinin en az "Güçlü" dediği (kalıpsız, rastgele; analyzePasswordStrength) parolanın en kısa uzunluğu (28
 * Kasım 2026, kullanıcının kararı; incelemenin önerisi de "güçlü düzey ya da 12–14 karakter"di). Alt sınır gerekir:
 * gösterge dokuz rastgele karakterlik "Kz8!mq2Vr"ye de "Güçlü" der.
 */
export const MIN_STRONG_BACKUP_PASSWORD = 10;

/** Kuralın iletilerindeki sayılar (backupPasswordProblem). */
export const BACKUP_RULE_PARAMS = { count: MIN_BACKUP_PASSWORD, strong: MIN_STRONG_BACKUP_PASSWORD };

/** Yedek dosyası seçilirken: bazı sağlayıcılar (USB bellek, Android) .json dosyasına düz metin ya da ikili tür verir. */
export const BACKUP_FILE_FILTER: FileFilter = {
  extensions: ['json'],
  mimeTypes: ['application/json', 'text/plain', 'application/octet-stream'],
};

/** Yedeği alınan an (yerel tarih): codeyzer-pass-yedek-2026-10-31.json */
export function backupFileName(at: number): string {
  const date = new Date(at);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `codeyzer-pass-yedek-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`;
}

/**
 * Parolanın sorunu (kataloğun anahtarı; değerleri BACKUP_RULE_PARAMS); yoksa undefined. Uzunluk karakter sayısıdır
 * (Türkçe harfler ve emoji tek karakter). En az MIN_BACKUP_PASSWORD karakter; güç göstergesi en az "Güçlü" diyorsa
 * MIN_STRONG_BACKUP_PASSWORD yeter. Göstergenin "zayıf" dediği parola uzun da olsa alınmaz (inceleme bulgusu H9):
 * tekrar eden ya da sıralı karakterler, yalnız rakam, tek iki kelime.
 */
export function backupPasswordProblem(password: string): MsgId | undefined {
  const length = Array.from(password).length;
  const { level } = analyzePasswordStrength(password);
  const strong = level === 'guclu' || level === 'cok-guclu';
  if (length < (strong ? MIN_STRONG_BACKUP_PASSWORD : MIN_BACKUP_PASSWORD)) {
    return 'Yedek parolası en az {count} karakter olmalı; gösterge en az “Güçlü” diyorsa {strong} karakter yeter.';
  }
  if (level === 'zayif') {
    return 'Bu parola kolay tahmin edilir. Sıralı ya da tekrar eden karakterlerden kaçın, kelimelerin arasına rakam ya da işaret koy.';
  }
  return undefined;
}

/** Üretilen yedek parolasının harfleri: karışan karakterler yok (0 ve o, 1 ve l, i), yalnız küçük harf ve rakam. */
const BACKUP_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

/**
 * Yedek parolası üretir (inceleme bulgusu H9): dörder karakterlik beş grup, kâğıda yazıp yeniden yazmak kolay
 * ("k7mq-x2pd-9hfr-tw3n-b8vc"). 20 rastgele karakter, yaklaşık 99 bit: çevrimdışı denemeyle bulunamaz.
 */
export function generateBackupPassword(): string {
  return Array.from({ length: 5 }, () => Array.from({ length: 4 }, () => BACKUP_ALPHABET[secureRandomIndex(BACKUP_ALPHABET.length)]).join('')).join('-');
}

/**
 * Yedeğin kasaya ne yapacağı. Kasadaki daha yeni değişiklik ezilmez: kaydın kasadaki hali yedektekinden sonra
 * değiştiyse dokunulmaz. Kasada olmayan (hiç olmamış ya da silinmiş) kayıt geri gelir.
 */
export interface RestorePlan {
  /** Kasada yok: eklenir. */
  add: Array<{ id: string; payload: RecordPayload }>;
  /** Yedekteki hali kasadakinden yeni (yedek eşitlenmemiş bir cihazda alınmış): yedekteki yazılır. */
  update: Array<{ id: string; payload: RecordPayload }>;
  /** Kasadakiyle aynı. */
  same: number;
  /** Kasadaki hali yedekten sonra değişmiş: dokunulmaz. */
  newerInVault: number;
}

/** current: kasadaki kayıtlar tam içerikleriyle (VaultApp.restorePlan çözer; yedek de bütün kasayı açık taşır). */
export function restorePlan(contents: BackupContents, current: VaultRecord[]): RestorePlan {
  const vault = new Map(current.filter((record) => !record.deleted && record.payload).map((record) => [record.id, record]));
  // Aynı kimlik iki kez geçiyorsa (bozuk dosya) en yenisi sayılır
  const backup = new Map<string, BackupContents['records'][number]>();
  for (const record of contents.records) {
    const seen = backup.get(record.id);
    if (!seen || HybridLogicalClock.compare(record.hlc, seen.hlc) > 0) backup.set(record.id, record);
  }
  const plan: RestorePlan = { add: [], update: [], same: 0, newerInVault: 0 };
  for (const record of backup.values()) {
    const { id, hlc } = record;
    const payload = normalizeParolaPayload(record.payload);
    const existing = vault.get(id);
    if (!existing) plan.add.push({ id, payload });
    else if (canonicalJson(existing.payload) === canonicalJson(payload)) plan.same++;
    else if (HybridLogicalClock.compare(hlc, existing.hlc) > 0) plan.update.push({ id, payload });
    else plan.newerInVault++;
  }
  return plan;
}
