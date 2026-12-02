import type { PermissionStatus } from '../../../src/services/permissions/PermissionService';

/**
 * Windows Defender güvenlik duvarının kararı, saf (MASAUSTU_WINDOWS.md 7.9): yardımcının ham okuması (desktop/windows/
 * yardimci.cpp, guvenlik-duvari) → satırın durumu. Codeyzer Screen'in FirewallScan.h ve winFirewallPermission.ts'inden; farkı
 * portlar: uygulama ağ için her açılışta rastgele bir TCP portu dinler (yalnız bütün portları kapsayan kural sayılır),
 * keşif için UDP 5353'ü (mDNS). İkisi de açık olmalı.
 */

/** "İzin ver"in yazdığı kuralın adı; yardımcıdaki kFirewallRuleName ile aynı. Windows'un listesinde bu adla görünür. */
export const FIREWALL_RULE_NAME = 'Codeyzer Pass (inbound)';

const MDNS_PORT = 5353;
const PROTOCOL = { tcp: 6, udp: 17, any: 256 } as const;
const PROFILE_BITS: Record<string, number> = { domain: 0x1, private: 0x2, public: 0x4 };

/** Yardımcının okuması. Yollar ve adlar normalleştirilmiştir (ortam değişkenleri açık, büyük harf): olduğu gibi karşılaştırılır. */
export interface FirewallReadout {
  ok: boolean;
  /** Gelen bağlantıyı dinleyen program (uygulamanın kendisi). */
  program?: string;
  ruleName?: string;
  /** Güvenlik duvarını üstlenen başka bir programın adı (Windows Güvenlik Merkezi'ne kayıtlı); yoksa boş. */
  thirdParty?: string;
  /** ok; gpOverride: kurum politikası yerel ayarı eziyor; inboundBlocked: gelen bağlantıyı politika engelliyor. */
  policy?: string;
  /** Etkin profiller. lan: gerçek yerel ağ (Wi-Fi ya da donanım Ethernet) bu profilde; Hyper-V'nin sanal anahtarı ve VPN değil. */
  profiles?: Array<{ profile: string; enabled: boolean; blockAll: boolean; defaultAllow: boolean; lan: boolean }>;
  /** Programa ya da kural adına bağlı gelen kurallar. program boşsa kural her programa uygulanır. */
  rules?: Array<{ name: string; program: string; enabled: boolean; allow: boolean; profiles: number; protocol: number; localPorts: string }>;
}

type Rule = NonNullable<FirewallReadout['rules']>[number];

function parsePort(text: string): number | undefined {
  return /^\d{1,5}$/.test(text) ? Number(text) : undefined;
}

/** port all: bütün portlar (rastgele dinlenen port için). Anahtar sözcükler (RPC, IPHTTPS…) bizim portları kapsamaz. */
function portsCover(ports: string, port: number | 'all'): boolean {
  const all = ports.trim();
  if (all === '' || all === '*') return true;
  if (port === 'all') return false;
  return all.split(',').some((token) => {
    const [from, to] = token.trim().split('-').map((part) => parsePort(part.trim()));
    return to === undefined ? from === port : from !== undefined && from <= port && port <= to;
  });
}

function applies(rule: Rule, profile: number, protocol: 'tcp' | 'udp'): boolean {
  if (!rule.enabled || (rule.profiles & profile) === 0) return false;
  if (rule.protocol !== PROTOCOL.any && rule.protocol !== PROTOCOL[protocol]) return false;
  return portsCover(rule.localPorts, protocol === 'tcp' ? 'all' : MDNS_PORT);
}

const leaf = (path: string) => path.slice(Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/')) + 1);

/** Profil başına: gelen bağlantıya kurallarla açık mı (duvar kapalıysa ya da varsayılan eylem izinse kural gerekmez). */
function openByRules(readout: FirewallReadout, profile: number, defaultAllow: boolean): boolean {
  const program = readout.program ?? '';
  const ruleName = readout.ruleName ?? '';
  return (['tcp', 'udp'] as const).every((protocol) => {
    let allow = defaultAllow;
    for (const rule of readout.rules ?? []) {
      if (!applies(rule, profile, protocol)) continue;
      const bound = rule.program !== '' && rule.program === program;
      // Adımızı taşıyan kural: programa bağlı değilse (her programa işler) ya da dosya adı tutuyorsa (yol biçimi farklı
      // olabilir) bizimdir. Başka bir dosyaya bağlıysa bize işlemez (eski bir yolun kuralı)
      const named = rule.name === ruleName && (rule.program === '' || leaf(rule.program) === leaf(program));
      if (!bound && !named) continue;
      // Engel izni ezer; Windows'un izin penceresi kapatılınca programa bağlı engel kuralı yazılır. Screen adımızı taşıyan
      // engeli yalnız programa bağlıysa sayıyordu; burada o da sayılır (yanlış alarm "İzin ver"le kapanır: o adı siler)
      if (!rule.allow) return false;
      allow = true;
    }
    return allow;
  });
}

const UNREADABLE: PermissionStatus = { state: 'unknown', firewall: { reason: 'unreadable' } };
const POLICY: PermissionStatus = { state: 'restricted', firewall: { reason: 'policy' } };

/**
 * Hangi ağdan bağlanılacağı bilinmiyor: her etkin profil açık olmalı. Ters yöndeki hata (gerçek engelde "açık") kullanıcıyı
 * çaresiz bırakırdı; bu yöndeki yanlış alarm (Hyper-V'nin "Genel" sanal ağı) "İzin ver"le tek seferde kapanır, kural
 * bütün profillere yazılır. "Gelen tüm bağlantıları engelle" yalnız gerçek yerel ağ taşıyan profilde engel sayılır.
 */
export function windowsFirewallDecision(readout: FirewallReadout | undefined): PermissionStatus {
  if (!readout?.ok || !readout.program || !readout.profiles?.length) return UNREADABLE;
  // Başka bir güvenlik duvarı programı: Defender'ın profilleri kapalı görünür, olgular bir şey söylemez; kuralımız ona işlemez
  if (readout.thirdParty) return { state: 'unknown', firewall: { reason: 'thirdParty', product: readout.thirdParty } };
  // Kurum politikası yerel ayarı eziyorsa "İzin ver"in yazacağı kural etkisiz kalabilir: kime başvurulacağı söylenir
  const policyLocked = readout.policy !== undefined && readout.policy !== 'ok';
  const profiles = readout.profiles
    .filter((profile) => PROFILE_BITS[profile.profile] !== undefined)
    .map((profile) => ({ ...profile, open: openByRules(readout, PROFILE_BITS[profile.profile], profile.defaultAllow) }));
  if (profiles.length === 0) return UNREADABLE;
  const guarded = profiles.filter((profile) => profile.enabled);
  const lanKnown = profiles.some((profile) => profile.lan);
  const onLan = (profile: (typeof profiles)[number]) => !lanKnown || profile.lan;
  if (guarded.some((profile) => profile.blockAll && onLan(profile))) {
    return policyLocked ? POLICY : { state: 'denied', firewall: { reason: 'blockAll' } };
  }
  if (guarded.some((profile) => !profile.open)) {
    return policyLocked ? POLICY : { state: 'denied', firewall: { reason: 'app', canAllow: true } };
  }
  // "Hepsini engelle" yalnız gerçek ağsız profilde: engel denmez, açık da denmez (Ağ Listesi'nde görünmeyen bir ağ,
  // ör. Windows'un mobil etkin noktası, cihazların yolu olabilir)
  if (guarded.some((profile) => profile.blockAll)) return UNREADABLE;
  return { state: 'granted' };
}

/** Yardımcının tek satırlık JSON çıktısı; bozuksa okunamadı. */
export function parseFirewallReadout(output: string): FirewallReadout | undefined {
  try {
    const value = JSON.parse(output.trim()) as FirewallReadout;
    return value && typeof value === 'object' && typeof value.ok === 'boolean' ? value : undefined;
  } catch {
    return undefined;
  }
}
