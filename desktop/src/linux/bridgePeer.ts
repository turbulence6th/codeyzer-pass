/**
 * Linux'ta Chrome köprüsünün soketine bağlanan bizim köprü programımız mı (inceleme bulgusu H23; CHROME_EKLENTISI.md 6.8,
 * MASAUSTU_LINUX.md 7.10 › Chrome köprüsü). Kod imzası yoktur: paket köprüyü root'un ve kendi grubunun (codeyzer-pass)
 * setgid programı olarak kurar (desktop/linux/kopru.c). Bağlantının kimlik bilgisindeki etkin grup (SO_PEERCRED,
 * desktop/linux/kimlik.c) o grupsa bağlanan köprüdür: aynı kullanıcının başka bir programı o grupla çalışamaz.
 */

/** Pakette köprü programı: kasanın anahtarını bağlayan yardımcıyla aynı klasörde (polkit.ts › KEY_HELPER). */
export const LINUX_BRIDGE = '/usr/libexec/codeyzer-pass/kopru';

/** Bağlanma anındaki kimlik bilgisi; gid etkin gruptur. */
export interface PeerCredentials {
  pid: number;
  uid: number;
  gid: number;
}

/** Yerel modül (codeyzer-linux.node). */
export interface LinuxNative {
  peerCredentials(fd: number): PeerCredentials | undefined;
}

/** Köprü programının dosya bilgisi (fs.stat). */
export interface BridgeFile {
  uid: number;
  gid: number;
  mode: number;
}

/** Bu uygulamanın kullanıcısı: kimliği ve üye olduğu gruplar (gerçek, etkin ve ek gruplar). */
export interface AppUser {
  uid: number;
  groups: readonly number[];
}

const SETGID = 0o2000;
const WRITABLE_BY_OTHERS = 0o022;

/**
 * Köprünün grubu: dosya root'un setgid programı, başkası yazamaz ve grubu root'un değil. Kullanıcı o gruba üyeyse grup
 * köprüyü ayırt etmez (kullanıcının her programı o grupla çalışabilir): köprü yok sayılır.
 */
export function bridgeGroup(file: BridgeFile, user: AppUser): number | undefined {
  if (file.uid !== 0 || (file.mode & SETGID) === 0 || (file.mode & WRITABLE_BY_OTHERS) !== 0) return undefined;
  if (file.gid === 0 || user.groups.includes(file.gid)) return undefined;
  return file.gid;
}

/** Bağlanan süreç bu kullanıcının, köprünün grubuyla çalışan köprü programı mı. */
export function trustedBridgePeer(peer: PeerCredentials | undefined, file: BridgeFile | undefined, user: AppUser): boolean {
  if (!peer || !file) return false;
  const group = bridgeGroup(file, user);
  return group !== undefined && peer.uid === user.uid && peer.gid === group;
}
