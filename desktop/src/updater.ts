import { app, autoUpdater as nativeUpdater, type Session } from 'electron';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { MacUpdater, NsisUpdater, type AppUpdater } from 'electron-updater';
import type { Locale } from '../../src/i18n';
import type { UpdateStatus } from '../../src/services/update/UpdateService';
import { UpdateController, type FoundUpdate, type UpdateDriver } from './updateController';
import {
  channelFileName,
  chooseFromFeed,
  chooseRelease,
  parseAtomTags,
  parseReleaseList,
  parseRepo,
  rateLimited,
  releaseAssetUrl,
  releaseDownloadBase,
  releaseFeedUrl,
  releaseListUrl,
  releasePageUrl,
  type ChosenRelease,
  type ReleaseRepo,
} from './updateRelease';
import { verifiedLinuxUpdater, type LinuxPackageType, type VerifiedLinuxUpdater } from './linux/linuxUpdater';
import { relaunchAfterQuit } from './linux/noNewPrivs';
import { checkLinuxUpdate, InstallGate, linuxSignatureError } from './linux/updateSignature';

/**
 * Masaüstünün GitHub Releases'tan güncellenmesi (MASAUSTU_UYGULAMASI.md 7.11; Codeyzer Screen'in yolu). Kararlar
 * updateController.ts ve updateFlow.ts'te (saf, testli); burası yalnız kablolar: electron-updater, GitHub'a istekler ve
 * geliştirmedeki sahte akış.
 *
 * Bağlanılan adresler (gizlilik politikası › Uygulamanın bağlandığı adresler): api.github.com (sürüm listesi), github.com
 * (kotaya takılınca sürüm akışı; sürümün dosyaları) ve dosyaların yönlendirildiği release-assets.githubusercontent.com.
 * İsteklerde çerez yok (ayrı ve bellekteki oturum, credentials: omit), tarayıcı kimliği sabit (sürüm ve sistem yazmaz),
 * electron-updater'ın kurulum başına ürettiği kimlik de sabittir (withoutInstallId): denetimler bir kuruluma bağlanamaz.
 */

/** Yayın deposu (owner/repo): derleme package.json › build.publish'ten gömer (derleme/ana-surec.mjs). */
declare const CZ_GUNCELLEME_DEPOSU: string;

const USER_AGENT = 'codeyzer-pass';
const REQUEST_TIMEOUT_MS = 15_000;
/** Not dosyası küçüktür; yavaş ağda şerit notsuz çizilsin, denetim asılı kalmasın. Adaylar birlikte istenir. */
const NOTES_TIMEOUT_MS = 5_000;
const MAX_NOTES_BYTES = 64 * 1024;
const MAX_CHANNEL_BYTES = 1024 * 1024;
/**
 * Squirrel.Mac paketi uygulamanın yerel sunucusundan alır, açar ve imzasını denetler (yarım dakikadan kısa); cevap vermezse
 * indirme düşmüş sayılır.
 */
const SQUIRREL_TIMEOUT_MS = 3 * 60_000;
/**
 * electron-updater kurulum başına rastgele bir kimlik üretir (userData/.updaterId), aşamalı dağıtım için her denetimde
 * x-user-staging-id başlığıyla gönderir. Aşamalı dağıtım kullanılmıyor: herkes aynı değeri gönderir, kimlik dosyası yazılmaz.
 */
const SHARED_INSTALL_ID = '00000000-0000-4000-8000-000000000000';

export type MockUpdate = 'off' | 'ok' | 'hata' | 'imza';

/** Geliştirmedeki sahte akış: CZ_SAHTE_GUNCELLEME=1 (yeni sürüm, indirme, hazır), hata (indirme yarıda düşer), imza (Linux'un imza hatası). */
export function mockUpdateMode(value: string | undefined): MockUpdate {
  return value === '1' ? 'ok' : value === 'hata' ? 'hata' : value === 'imza' ? 'imza' : 'off';
}

/** Derlemenin gömdüğü yayın deposu; tanımsız ya da geçersizse güncelleme yok. */
export function releaseRepo(): ReleaseRepo | null {
  return typeof CZ_GUNCELLEME_DEPOSU === 'string' ? parseRepo(CZ_GUNCELLEME_DEPOSU) : null;
}

/** Kurulum başına kimlik gönderilmez, aşamalı dağıtım yok (SHARED_INSTALL_ID). Testi: src/__tests__/desktop/updaterPrivacy.test.ts. */
export function withoutInstallId(updater: AppUpdater): void {
  (updater as unknown as { stagingUserIdPromise: { value: Promise<string> } }).stagingUserIdPromise = { value: Promise.resolve(SHARED_INSTALL_ID) };
  updater.isUserWithinRollout = () => true;
}

export interface UpdaterOptions {
  /** Paketli uygulama, varsayılan profil, uçtan uca test değil. */
  enabled: boolean;
  /** Yalnız geliştirme çalıştırmasında. */
  mock: MockUpdate;
  locale(): Locale;
  publish(status: UpdateStatus): void;
  markQuitting(): void;
}

export function createUpdater(options: UpdaterOptions): UpdateController {
  const currentVersion = app.getVersion();
  let controller: UpdateController | undefined;
  const report = (error: unknown) => controller?.reportError(error);
  const repo = releaseRepo();
  const driver = options.mock !== 'off' ? mockDriver(options.mock, repo) : options.enabled && repo ? realDriver(repo, currentVersion, report) : null;
  controller = new UpdateController({
    driver,
    currentVersion,
    locale: options.locale,
    publish: options.publish,
    markQuitting: options.markQuitting,
  });
  return controller;
}

/** Linux'ta paketin türü: electron-builder deb ve rpm paketinin kaynak klasörüne yazar (package-type). */
function linuxPackageType(): LinuxPackageType | null {
  try {
    const type = readFileSync(path.join(process.resourcesPath, 'package-type'), 'utf8').trim();
    return type === 'deb' || type === 'rpm' ? type : null;
  } catch {
    return null;
  }
}

/** Ağ isteği: güncelleyicinin bellekteki oturumu, çerezsiz, sabit tarayıcı kimliğiyle, süre sınırlı. */
async function request(session: Session, url: string, init: { method?: string; headers?: Record<string, string>; timeoutMs?: number } = {}): Promise<Response> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), init.timeoutMs ?? REQUEST_TIMEOUT_MS);
  try {
    return await session.fetch(url, {
      method: init.method ?? 'GET',
      headers: { 'user-agent': USER_AGENT, ...init.headers },
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'follow',
      signal: abort.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

/** Gövde en çok limit bayt; aşan ya da başarısız cevap null. */
async function body(response: Response, limit: number): Promise<Buffer | null> {
  if (!response.ok) return null;
  const bytes = Buffer.from(await response.arrayBuffer());
  return bytes.length <= limit ? bytes : null;
}

function sha512Stream(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha512');
    createReadStream(file)
      .on('data', (chunk) => hash.update(chunk))
      .on('error', reject)
      .on('end', () => resolve(hash.digest('base64')));
  });
}

/**
 * Bu platformun listesini taşıyan en yeni sürüm (updateRelease.ts): API'nin listesi, kotaya takılınca github.com'daki sürüm
 * akışı. Hiçbir sürümde yoksa null (güncel).
 */
async function findRelease(session: Session, repo: ReleaseRepo, channelFile: string, currentVersion: string): Promise<ChosenRelease | null> {
  const list = await request(session, releaseListUrl(repo), {
    headers: { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' },
  });
  if (list.ok) return chooseRelease(parseReleaseList(await list.json()), channelFile, currentVersion);
  if (!rateLimited(list.status, list.headers.get('x-ratelimit-remaining'))) throw new Error(`GitHub sürüm listesi: ${list.status}`);
  console.warn('[güncelleme] GitHub API kotası doldu; sürüm akışına bakılıyor');
  const feed = await request(session, releaseFeedUrl(repo), { headers: { accept: 'application/atom+xml' } });
  if (!feed.ok) throw new Error(`GitHub sürüm akışı: ${feed.status}`);
  return chooseFromFeed(parseAtomTags(await feed.text(), repo), currentVersion, async (tag) => {
    const head = await request(session, releaseAssetUrl(repo, tag, channelFile), { method: 'HEAD' });
    if (head.ok) return true;
    if (head.status === 404) return false;
    throw new Error(`${channelFile}: ${head.status}`);
  });
}

function realDriver(repo: ReleaseRepo, currentVersion: string, report: (error: unknown) => void): UpdateDriver | null {
  const channelFile = channelFileName(process.platform, process.arch);
  const gate = new InstallGate();
  const linuxType = process.platform === 'linux' ? linuxPackageType() : null;
  const updater: AppUpdater | VerifiedLinuxUpdater | null =
    process.platform === 'darwin' ? new MacUpdater() : process.platform === 'win32' ? new NsisUpdater() : linuxType ? verifiedLinuxUpdater(linuxType, gate) : null;
  if (!channelFile || !updater) return null;
  // İndirme yalnız kullanıcı "İndir"e basınca; indirilen güncelleme "Yeniden başlat"la ya da çıkışta kurulur. Windows'ta
  // uygulama Program Files'ta olduğundan ikisi de yönetici onayı (UAC) ister (MASAUSTU_WINDOWS.md 7.9)
  updater.autoDownload = false;
  updater.autoInstallOnAppQuit = true;
  updater.allowPrerelease = false;
  updater.allowDowngrade = false;
  updater.disableWebInstaller = true;
  updater.logger = {
    info: (message: unknown) => console.log('[güncelleme]', message),
    warn: (message: unknown) => console.warn('[güncelleme]', message),
    error: (message: unknown) => console.error('[güncelleme]', message),
  };
  withoutInstallId(updater);
  // Squirrel.Mac'in indirme sonrası hatası, Windows'ta kurucunun başlatılamaması, Linux'ta kapının reddi yalnız olayla gelir
  updater.on('error', report);
  const session = updater.netSession;
  let chosen: (FoundUpdate & { file?: string }) | undefined;

  const verifyLinux = async (file: string, found: FoundUpdate): Promise<void> => {
    const linux = updater as VerifiedLinuxUpdater;
    const reject = async (error: Error): Promise<never> => {
      gate.revoke();
      rmSync(file, { force: true });
      await linux.discard();
      throw error;
    };
    let channel: Buffer | null;
    let signature: Buffer | null;
    try {
      [channel, signature] = await Promise.all([
        request(session, releaseAssetUrl(repo, found.tag, 'latest-linux.yml')).then((response) => body(response, MAX_CHANNEL_BYTES)),
        request(session, releaseAssetUrl(repo, found.tag, 'latest-linux.yml.sig')).then((response) => body(response, 1024)),
      ]);
    } catch (error) {
      // İmzalı liste alınamadı (ağ): doğrulanmayan dosya kalmaz, "Tekrar dene" baştan indirir
      return reject(error instanceof Error ? error : new Error(String(error)));
    }
    if (!channel || !signature) return reject(linuxSignatureError('imza'));
    const fileSha512 = await sha512Stream(file);
    const result = checkLinuxUpdate({
      channel,
      signature: signature.toString('utf8'),
      fileName: path.basename(file),
      fileSha512,
      version: found.version,
      currentVersion,
    });
    if (!result.ok) return reject(linuxSignatureError(result.reason));
    // Kurulum anında kapı dosyayı yeniden özetler: onaylandıktan sonra değişen dosya kurulmaz
    gate.approve(file, fileSha512);
  };

  return {
    check: async () => {
      const release = await findRelease(session, repo, channelFile, currentVersion);
      if (!release) return null;
      // Güncelleyici seçilen sürümün klasörüne yöneltilir; GitHub'ın dosya sunucusu çok parçalı aralık isteğini desteklemez
      updater.setFeedURL({ provider: 'generic', url: releaseDownloadBase(repo, release.tag), useMultipleRangeRequest: false });
      const result = await updater.checkForUpdates();
      if (!result?.isUpdateAvailable) return null;
      chosen = { version: result.updateInfo.version, tag: release.tag };
      return { version: chosen.version, tag: chosen.tag };
    },
    download: async (onProgress) => {
      const found = chosen;
      if (!found) throw new Error('Önce denetlenmeli.');
      gate.revoke();
      const progress = (info: { percent: number }) => onProgress(info.percent);
      updater.on('download-progress', progress);
      // Mac: electron-updater zip'i Squirrel.Mac'e verir; güncelleme Squirrel aynı Developer ID'yi doğrulayınca hazırdır
      let squirrel: Promise<void> | undefined;
      let release = () => {};
      if (process.platform === 'darwin') {
        squirrel = new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('Squirrel.Mac cevap vermedi.')), SQUIRREL_TIMEOUT_MS);
          const ready = () => resolve();
          const failed = (error: Error) => reject(error);
          nativeUpdater.once('update-downloaded', ready);
          nativeUpdater.once('error', failed);
          release = () => {
            clearTimeout(timer);
            nativeUpdater.removeListener('update-downloaded', ready);
            nativeUpdater.removeListener('error', failed);
          };
        });
        squirrel.catch(() => undefined);
      }
      try {
        const [file] = await updater.downloadUpdate();
        if (squirrel) await squirrel;
        if (process.platform === 'linux') {
          if (!file || !existsSync(file)) throw new Error('İndirilen dosya yok.');
          await verifyLinux(file, found);
        }
      } finally {
        release();
        updater.removeListener('download-progress', progress);
      }
    },
    install: (quit) => {
      if (process.platform === 'linux') {
        // Kapı yeniden denetler (linuxUpdater.ts); paket kurulunca uygulama yeni sürümle yeniden açılır, no_new_privs'siz
        // (Electron'un app.relaunch()'ı onu koyuyordu, pkexec ve kilit açılmıyordu: noNewPrivs.ts)
        const linux = updater as VerifiedLinuxUpdater;
        if (!linux.installNow()) throw new Error('Güncelleme kurulamadı.');
        relaunchAfterQuit(() => app.relaunch());
        quit();
        app.quit();
        return;
      }
      quit();
      // Windows: kurulum sessiz (sihirbaz görünmez) ve bitince uygulamayı kullanıcı olarak yeniden açar (`/S --force-run`).
      // Kurulum bilgisayar geneline olduğundan güncelleme listesi yönetici ister (`isAdminRightsRequired`, nsis.packElevateHelper):
      // kurucuyu paketteki elevate.exe başlatır, Windows onay sorar. Onay verilmezse uygulama kapanmış kalır, güncelleme
      // kurulmaz. Sessiz olmasaydı sihirbaz bitiş sayfasında kalır, uygulama "Son"a basılana kadar açılmazdı. Mac bu
      // bayrakları yok sayar (Squirrel.Mac).
      updater.quitAndInstall(true, true);
    },
    readNotes: async (tag, file) => {
      try {
        const response = await request(session, releaseAssetUrl(repo, tag, file), { timeoutMs: NOTES_TIMEOUT_MS });
        return (await body(response, MAX_NOTES_BYTES))?.toString('utf8') ?? null;
      } catch {
        return null;
      }
    },
    notesUrl: (tag) => releasePageUrl(repo, tag),
  };
}

/**
 * Sahte akış (geliştirme çalıştırması, CZ_SAHTE_GUNCELLEME): şeridin ve Ayarlar'ın bütün durumları yayından önce görülür.
 * Notlar desktop/release-notes.<dil>.md'den (yayına yüklenecek dosyalar). Kurulum yalnız yeniden başlatır.
 */
function mockDriver(mode: MockUpdate, repo: ReleaseRepo | null): UpdateDriver {
  const found: FoundUpdate = { version: '9.9.9', tag: 'v9.9.9' };
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  console.log(`[güncelleme] sahte akış (CZ_SAHTE_GUNCELLEME=${mode === 'ok' ? '1' : mode})`);
  return {
    check: async () => {
      await wait(900);
      return found;
    },
    download: async (onProgress) => {
      for (let percent = 20; percent <= 100; percent += 20) {
        await wait(600);
        if (mode === 'hata' && percent >= 60) throw new Error('sahte: indirme kesildi');
        onProgress(percent);
      }
      await wait(400);
      if (mode === 'imza') throw linuxSignatureError('imza');
    },
    install: (quit) => {
      quit();
      relaunchAfterQuit(() => app.relaunch());
      app.quit();
    },
    readNotes: (_tag, file) => readFile(path.join(app.getAppPath(), file), 'utf8').catch(() => null),
    notesUrl: (tag) => (repo ? releasePageUrl(repo, tag) : 'https://github.com/'),
  };
}
