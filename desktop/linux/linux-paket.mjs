// electron-builder afterPack adımı (package.json › build.afterPack): Linux paketlerinin (.deb, .rpm) dosya izinleri ve
// süreçleri dökülemez yapan kütüphane.
import { execFileSync } from 'node:child_process';
import { chmod, copyFile, lstat, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const desktop = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Süreçleri dökülemez yapan kütüphane (linux/dokulemez.c; derleme/build.mjs derler). */
export const UNDUMPABLE_LIBRARY = 'libcodeyzer-dokulemez.so';

/**
 * Electron'un indirilen dosyaları 777 ve 666 izinle açılıyor (Electron'un zip'indeki izinler), paket de izinleri olduğu
 * gibi alır: /opt'taki program ve kütüphaneler her kullanıcıya yazılabilir olurdu. Klasörler ve çalıştırılabilir dosyalar
 * 755, diğerleri 644 olur; chrome-sandbox 4755 (aşağıda).
 *
 * polkit kuralı da out/linux'a 644 izinle kopyalanır, paket oradan alır (build.deb/rpm › fpm): git dosyayı umask'la
 * yazar, Ubuntu'da 002 olduğu için 664. Kasanın anahtarını bağlayan yardımcı (kasa-anahtari, 7.10) 755 izinle kopyalanır:
 * pkexec onu root olarak çalıştırır, kullanıcı yazabilseydi root'un kodunu değiştirirdi. electron-builder'ın kendi
 * yazdığı .desktop dosyası ve simgeler için paket komutu umask 022 ile çalışır (paket:linux). Chrome köprüsü de (kopru)
 * aynı nedenle 755 olur.
 */
export default async function afterPack(context) {
  if (context.electronPlatformName !== 'linux') return;
  await normalize(context.appOutDir);
  // Setuid korumalı alan (MASAUSTU_LINUX.md 7.10, süreçlerin belleği): paket izni kendisi taşır, rpm -V temiz kalır;
  // kurulum betiği de verir (linux/after-install.tpl). Paket dosyaları root'un olur.
  await chmod(path.join(context.appOutDir, 'chrome-sandbox'), 0o4755);
  await addUndumpable(context.appOutDir, context.packager.executableName);

  const target = path.join(desktop, 'out', 'linux');
  await mkdir(target, { recursive: true });
  const policy = path.join(target, 'com.codeyzer.pass.policy');
  await copyFile(path.join(desktop, 'linux', 'com.codeyzer.pass.policy'), policy);
  await chmod(policy, 0o644);
  const helper = path.join(target, 'kasa-anahtari');
  await copyFile(path.join(desktop, 'linux', 'kasa-anahtari'), helper);
  await chmod(helper, 0o755);
  // Chrome köprüsü (linux/kopru.c; derleme/build.mjs derler): pakette 755, kurulum betiği grubunu verip setgid yapar
  // (linux/after-install.tpl; rpm izni kendisi de taşır: package.json › rpm.fpm › --rpm-attr)
  await chmod(path.join(target, 'kopru'), 0o755);
}

/**
 * Süreçlerin belleği (MASAUSTU_LINUX.md 7.10): kütüphane programın yanına konur ve programın bağımlılıklarına eklenir
 * (patchelf --add-needed). Electron programı kütüphaneleri kendi klasöründe de arar (RPATH $ORIGIN, libffmpeg.so gibi):
 * program nasıl açılırsa açılsın ve Chromium kendi süreçlerini nasıl çalıştırırsa çalıştırsın kütüphane yüklenir. Başlatıcı
 * betik ve LD_PRELOAD seçilmedi: programı doğrudan açan (uçbirim, kullanıcının kendi kısayolu) korumasız kalırdı, ortam
 * değişkeni uygulamanın açtığı başka programlara (tarayıcı, pkcheck) da geçerdi. Program sigortalardan önce değişir:
 * electron-builder sigortaları afterPack'ten sonra, değişen programa atar.
 *
 * source: derlenen kütüphane; run: komut çalıştırıcı, çıktıyı metin olarak döndürür (testler ikisini de verir).
 */
export async function addUndumpable(
  appOutDir,
  executable,
  { source = path.join(desktop, 'out', 'linux', UNDUMPABLE_LIBRARY), run = (program, args) => execFileSync(program, args, { encoding: 'utf8' }) } = {}
) {
  const library = path.join(appOutDir, UNDUMPABLE_LIBRARY);
  await copyFile(source, library);
  await chmod(library, 0o644);
  const program = path.join(appOutDir, executable);
  run('patchelf', ['--add-needed', UNDUMPABLE_LIBRARY, program]);
  // Kütüphanesiz paket çıkmasın: patchelf ya da program beklenmedik davranırsa derleme durur
  const needed = run('patchelf', ['--print-needed', program]).split('\n').map((line) => line.trim());
  if (!needed.includes(UNDUMPABLE_LIBRARY)) throw new Error(`${UNDUMPABLE_LIBRARY} programın bağımlılıklarına eklenemedi.`);
}

async function normalize(dir) {
  await chmod(dir, 0o755);
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    // Bağlantının izni yoktur, chmod gösterdiği dosyayı değiştirirdi
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      await normalize(file);
    } else if (entry.isFile()) {
      const { mode } = await lstat(file);
      await chmod(file, mode & 0o111 ? 0o755 : 0o644);
    }
  }
}
