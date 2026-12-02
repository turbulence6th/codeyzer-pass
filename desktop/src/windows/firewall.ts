import { execFile } from 'node:child_process';
import { UserError } from '../../../src/core/errors';
import type { PermissionStatus } from '../../../src/services/permissions/PermissionService';
import { parseFirewallReadout, windowsFirewallDecision } from './firewallDecision';

/**
 * Windows Defender güvenlik duvarı: aynı ağdaki cihazların bu bilgisayara bağlanması (MASAUSTU_WINDOWS.md 7.9). Gelen
 * bağlantıyı uygulamanın kendisi dinler. Windows ilk dinlemede "izin verilsin mi?" diye sorar: pencere okunmadan kapatılırsa
 * programa engel kuralı yazar, işaretli gelen yalnız "Özel" kutusudur; Windows ise yeni ağları (ev Wi-Fi'ı dahil) "Genel"
 * sayar. İki durumda da eşler bu bilgisayarı görür ama bağlanamaz, hiçbir yerde hata çıkmaz. Kurulum paketi kullanıcı başına
 * (yönetici istemez) olduğu için kuralı kurulum yazamaz: satırın "İzin ver"i yazar.
 * Durumu yardımcı okur (COM, süreç içinde; Windows 11'de 25 ms); karar firewallDecision.ts'te, saf. Yazmak için yardımcı kendini tek
 * yönetici onayıyla (UAC) yükseltir: önce programa ve kural adına bağlı gelen kuralları siler (engel dahil), sonra bütün
 * ağ profillerinde bütün protokollere bir izin kuralı ekler (Kasım 2026 kararı: Genel ağ da; ev ağı da Genel sayılabiliyor).
 */
function run(helper: string, args: string[], timeout: number): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(helper, args, { windowsHide: true, timeout }, (error, stdout, stderr) =>
      error
        ? reject(new Error([error.message, String(stderr).trim(), String(stdout).trim()].filter(Boolean).join(' · ')))
        : resolve(String(stdout).trim())
    );
  });
}

/** program: gelen bağlantıyı dinleyen program (uygulamanın kendisi, process.execPath). */
export async function windowsFirewallStatus(helper: string, program: string): Promise<PermissionStatus> {
  const output = await run(helper, ['guvenlik-duvari', program], 15_000).catch((error: unknown) => {
    console.warn('Güvenlik duvarı okunamadı:', error);
    return '';
  });
  return windowsFirewallDecision(parseFirewallReadout(output));
}

/**
 * Kuralı yazar; Windows yönetici onayı ister (window: onay penceresinin bağlanacağı pencere, ondalık HWND). Kullanıcı onayı
 * kapatırsa bir şey değişmez ve hata da gösterilmez.
 */
export async function allowThroughWindowsFirewall(helper: string, program: string, window: string): Promise<void> {
  let output: string;
  try {
    output = await run(helper, ['guvenlik-duvari-izin', window, program], 10 * 60_000);
  } catch (error) {
    console.warn('Güvenlik duvarına kural yazılamadı:', error);
    throw new UserError('Güvenlik duvarına izin eklenemedi.');
  }
  if (output === 'izin-verildi' || output === 'iptal') return;
  console.warn('Güvenlik duvarına kural yazılamadı:', output);
  throw new UserError('Güvenlik duvarına izin eklenemedi.');
}
