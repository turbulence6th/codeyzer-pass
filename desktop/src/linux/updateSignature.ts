import { createHash, createPublicKey, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseUpdateInfo } from 'electron-updater/out/providers/Provider';
import { parseVersion, isNewer } from '../updateRelease';
import { LINUX_UPDATE_KEYS } from './updateKeys';

/**
 * Linux güncellemesinin kendi imzamızla doğrulanması (MASAUSTU_UYGULAMASI.md 7.11). Linux'ta işletim sistemi paketin kod
 * imzasını denetlemez, electron-updater'ın deb ve rpm güncelleyicileri de paketi imza denetimi olmadan kurar (`dpkg -i`,
 * `dnf --nogpgcheck`): GitHub hesabı ele geçirilse sahte paket root olarak kurulurdu. Bu yüzden sürüm, latest-linux.yml'nin
 * baytlarının Ed25519 imzasını taşır (latest-linux.yml.sig; scripts/yayin/linux-imza.mjs). İndirmeden sonra liste ve imza
 * ayrıca alınır: imza koddaki açık anahtarla (updateKeys.ts) doğrulanmalı, inen dosyanın adı, sürümü ve sha512'si imzalı
 * listede olmalı; sürüm kurulu sürümden yeni olmalı (eski imzalı bir sürüme indirilmez). Ancak o zaman kurulur
 * (linuxUpdater.ts). Saf: ağ yok, testli (`src/__tests__/desktop/linuxUpdateSignature.test.ts`).
 */

/**
 * Doğrulanmama sebebi (günlüğe yazılır; kullanıcıya tek ileti gösterilir: imza doğrulanamadı, dosya silindi). kapi: kurulum
 * anında dosya onaylı değil ya da onaylandıktan sonra değişmiş (InstallGate).
 */
export type LinuxCheckFailure = 'imza' | 'bicim' | 'surum' | 'dosya' | 'ozet' | 'kapi';

const SIGNATURE = /^[A-Za-z0-9+/]{86}==$/;

/** İmza (base64, 64 bayt) verilen açık anahtarlardan biriyle listenin baytlarını doğruluyor mu. */
export function signatureValid(channel: Uint8Array, signatureText: string, keys: readonly string[] = LINUX_UPDATE_KEYS): boolean {
  const text = signatureText.trim();
  if (!SIGNATURE.test(text)) return false;
  const signature = Buffer.from(text, 'base64');
  return keys.some((key) => {
    try {
      return verify(null, channel, createPublicKey({ key: Buffer.from(key, 'base64'), format: 'der', type: 'spki' }), signature);
    } catch {
      return false;
    }
  });
}

export interface SignedChannel {
  version: string;
  files: Array<{ url: string; sha512: string }>;
}

/**
 * İmzalı listenin içeriği, güncelleyicinin kendi ayrıştırıcısıyla (aynı dosyayı iki ayrı ayrıştırıcının farklı okuması
 * olmasın). Biçimi tutmuyorsa null.
 */
export function parseSignedChannel(text: string): SignedChannel | null {
  try {
    const info = parseUpdateInfo(text, 'latest-linux.yml', new URL('file:///latest-linux.yml')) as { version?: unknown; files?: unknown };
    if (typeof info?.version !== 'string' || !Array.isArray(info.files)) return null;
    const files = info.files.flatMap((entry: unknown) => {
      const { url, sha512 } = (entry ?? {}) as { url?: unknown; sha512?: unknown };
      return typeof url === 'string' && typeof sha512 === 'string' ? [{ url, sha512 }] : [];
    });
    return { version: info.version, files };
  } catch {
    return null;
  }
}

export interface LinuxUpdateInput {
  /** latest-linux.yml'nin baytları (imzalanan). */
  channel: Uint8Array;
  /** latest-linux.yml.sig'in metni. */
  signature: string;
  /** İnen dosyanın adı (listedeki url ile aynı yazılır). */
  fileName: string;
  /** İnen dosyanın sha512'si (base64, listedeki gibi). */
  fileSha512: string;
  /** Güncelleyicinin indirdiği sürüm. */
  version: string;
  /** Kurulu sürüm. */
  currentVersion: string;
  keys?: readonly string[];
}

export type LinuxUpdateCheck = { ok: true } | { ok: false; reason: LinuxCheckFailure };

export function checkLinuxUpdate(input: LinuxUpdateInput): LinuxUpdateCheck {
  if (!signatureValid(input.channel, input.signature, input.keys)) return { ok: false, reason: 'imza' };
  const channel = parseSignedChannel(Buffer.from(input.channel).toString('utf8'));
  if (!channel) return { ok: false, reason: 'bicim' };
  const signed = parseVersion(channel.version);
  const downloaded = parseVersion(input.version);
  if (!signed || !downloaded || signed.join('.') !== downloaded.join('.') || !isNewer(channel.version, input.currentVersion)) {
    return { ok: false, reason: 'surum' };
  }
  const entry = channel.files.find((file) => file.url === input.fileName);
  if (!entry) return { ok: false, reason: 'dosya' };
  if (entry.sha512 !== input.fileSha512) return { ok: false, reason: 'ozet' };
  return { ok: true };
}

/** Dosyanın sha512'si (base64), eşzamanlı: çıkışta kurulum eşzamanlıdır (electron-updater'ın çıkış kancası). */
export function sha512File(file: string): string {
  return createHash('sha512').update(readFileSync(file)).digest('base64');
}

/**
 * Doğrulanan dosyanın kurulum kapısı. Kurulum ("Yeniden başlat" ya da çıkışta; electron-updater'ın Linux güncelleyicisi)
 * yalnız onaylanmış dosyayı ve baytları onaylandığı andakiyle aynıysa geçer: doğrulama bitmeden çıkılırsa, doğrulama
 * düştüyse ya da dosya sonradan değiştiyse kurulmaz.
 */
export class InstallGate {
  private approved?: { file: string; sha512: string };

  constructor(private readonly hash: (file: string) => string = sha512File) {}

  approve(file: string, sha512: string): void {
    this.approved = { file: path.resolve(file), sha512 };
  }

  revoke(): void {
    this.approved = undefined;
  }

  allows(file: string | null | undefined): boolean {
    const approved = this.approved;
    if (!approved || !file || path.resolve(file) !== approved.file) return false;
    try {
      return this.hash(file) === approved.sha512;
    } catch {
      return false;
    }
  }
}

/** Doğrulanamayan güncellemenin hatası: kodu akışta imza hatası sayılır (updateFlow.ts › failureOf). */
export function linuxSignatureError(reason: LinuxCheckFailure): Error & { code: 'linux-imza'; reason: LinuxCheckFailure } {
  return Object.assign(new Error(`Linux güncellemesi doğrulanamadı: ${reason}`), { code: 'linux-imza' as const, reason });
}
