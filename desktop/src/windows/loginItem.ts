/**
 * Windows'ta girişte başlatma kaydını bu kopyaya çevirmek (MASAUSTU_WINDOWS.md 7.9). Electron kaydı
 * HKCU\Software\Microsoft\Windows\CurrentVersion\Run altına, uygulama kimliğinin adıyla (`electron.app.<ürün adı>`),
 * tırnaklı yol ve argümanlar olarak yazar. 4.0.2'de kurulum kullanıcının klasöründen Program Files'a taşındı: eski kayıt
 * silinen programı gösterirdi; uygulama girişte açılmaz, Ayarlar'daki anahtar da kapalı görünürdü (ilk açılıştaki
 * varsayılan bir daha yazılmaz). Açılışta kayıt varsa ve bu kopyayı göstermiyorsa bu kopyaya çevrilir; kayıt yoksa
 * (kullanıcı kapattıysa) dokunulmaz. Yalnız Run değeri yazılır: Görev Yöneticisi'ndeki açık/kapalı durumu
 * (StartupApproved'daki aynı adlı değer) korunur; Electron'un setLoginItemSettings'i onu silip kaydı yeniden açardı.
 */
import { execFile } from 'node:child_process';

export const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';

/** Electron'un Run değerine yazdığı komut: tırnaklı yol, ardından boşlukla argümanlar. */
export function loginCommand(execPath: string, args: readonly string[]): string {
  return [`"${execPath}"`, ...args].join(' ');
}

/** `reg query <anahtar> /v <ad>` çıktısından değeri okur; yoksa null. Tür adları (REG_SZ) dile göre değişmez. */
export function parseRegValue(output: string, name: string): string | null {
  for (const line of output.split(/\r?\n/)) {
    const match = /^\s+(.+?) {4}REG_(?:EXPAND_)?SZ {4}(.*)$/.exec(line);
    if (match && match[1] === name) return match[2];
  }
  return null;
}

/** Kayıt var ve bu kopyayı göstermiyorsa yazılacak komut; dokunulmayacaksa null. */
export function loginItemRepair(current: string | null, expected: string): string | null {
  if (current === null || current.trim() === '' || current === expected) return null;
  return expected;
}

function reg(args: string[]): Promise<string | null> {
  return new Promise((resolve) => execFile('reg.exe', args, { windowsHide: true }, (error, stdout) => resolve(error ? null : stdout)));
}

/** Kaydı okur, başka yolu gösteriyorsa bu kopyaya çevirir; çevrildiyse true. */
export async function repairLoginItem(name: string, execPath: string, args: readonly string[]): Promise<boolean> {
  const output = await reg(['query', RUN_KEY, '/v', name]);
  const command = loginItemRepair(output === null ? null : parseRegValue(output, name), loginCommand(execPath, args));
  if (!command) return false;
  return (await reg(['add', RUN_KEY, '/v', name, '/t', 'REG_SZ', '/d', command, '/f'])) !== null;
}
