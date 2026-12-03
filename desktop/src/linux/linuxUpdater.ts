import { rmSync } from 'node:fs';
import { DebUpdater, RpmUpdater } from 'electron-updater';
import type { InstallOptions } from 'electron-updater/out/BaseUpdater';
import { linuxSignatureError, type InstallGate } from './updateSignature';

/**
 * electron-updater'ın deb ve rpm güncelleyicileri (MASAUSTU_UYGULAMASI.md 7.10, 7.11), iki farkla:
 * - Kurulum ("Yeniden başlat" ya da çıkışta, autoInstallOnAppQuit) yalnız kapıdan geçen dosyayı kurar: imzalı listeyle
 *   doğrulanmış ve baytları onaylandığı andakiyle aynı (updateSignature.ts › InstallGate). Geçmeyen dosya silinir, kurulmaz,
 *   hata imza hatası olarak bildirilir. Çıkıştaki kurulum da buradan geçer: doğrulamayı atlayamaz.
 * - Yetkiyi her zaman pkexec ister (polkit; masaüstünün aracısı parolayı sorar, uygulama görmez). electron-updater önce
 *   gksudo, kdesudo ve beesu'yu dener, hiçbiri yoksa uçbirim isteyen sudo'ya düşerdi.
 * Paketi kuran komutlar electron-updater'ındır: deb'de `dpkg -i` (bağımlılık eksikse `apt-get install -f`), rpm'de zypper,
 * dnf, yum ya da rpm. İmzasız paket kabul eden bu komutların önündeki tek denetim bizim imzamızdır.
 */
export type LinuxPackageType = 'deb' | 'rpm';

/** Kapıdan geçmeyen dosya silinir; hata olayı imza hatası taşır. */
function admit(gate: InstallGate, file: string | null | undefined, reject: (error: Error) => void): boolean {
  if (gate.allows(file)) return true;
  if (file) rmSync(file, { force: true });
  reject(linuxSignatureError('kapi'));
  return false;
}

class VerifiedDebUpdater extends DebUpdater {
  constructor(private readonly gate: InstallGate) {
    super();
  }

  protected override determineSudoCommand(): string {
    return 'pkexec';
  }

  protected override doInstall(options: InstallOptions): boolean {
    return admit(this.gate, this.downloadedUpdateHelper?.file, (error) => this.dispatchError(error)) && super.doInstall(options);
  }

  /** Doğrulanamayan indirmeyi önbellekten de siler: "Tekrar dene" baştan indirir, reddedilen dosyayı yeniden kullanmaz. */
  async discard(): Promise<void> {
    await this.downloadedUpdateHelper?.clear().catch(() => undefined);
  }

  /**
   * "Yeniden başlat": paketi şimdi kurar. Uygulamayı electron-updater yeniden açmaz (app.relaunch() yeni sürece no_new_privs
   * koyuyordu, noNewPrivs.ts): çağıran relaunchAfterQuit ile açar. Kurulamazsa (kapı reddetti, pkexec iptal edildi) false;
   * electron-updater'ın bir kez kurma kilidi açılır ki "Tekrar dene" yeniden kurabilsin.
   */
  installNow(): boolean {
    const installed = this.install(false, false);
    if (!installed) this.quitAndInstallCalled = false;
    return installed;
  }
}

class VerifiedRpmUpdater extends RpmUpdater {
  constructor(private readonly gate: InstallGate) {
    super();
  }

  protected override determineSudoCommand(): string {
    return 'pkexec';
  }

  protected override doInstall(options: InstallOptions): boolean {
    return admit(this.gate, this.downloadedUpdateHelper?.file, (error) => this.dispatchError(error)) && super.doInstall(options);
  }

  async discard(): Promise<void> {
    await this.downloadedUpdateHelper?.clear().catch(() => undefined);
  }

  installNow(): boolean {
    const installed = this.install(false, false);
    if (!installed) this.quitAndInstallCalled = false;
    return installed;
  }
}

export type VerifiedLinuxUpdater = VerifiedDebUpdater | VerifiedRpmUpdater;

export function verifiedLinuxUpdater(type: LinuxPackageType, gate: InstallGate): VerifiedLinuxUpdater {
  return type === 'deb' ? new VerifiedDebUpdater(gate) : new VerifiedRpmUpdater(gate);
}
