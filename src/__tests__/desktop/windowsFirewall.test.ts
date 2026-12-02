// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { FIREWALL_RULE_NAME, FirewallReadout, parseFirewallReadout, windowsFirewallDecision } from '../../../desktop/src/windows/firewallDecision';

/**
 * Windows Defender güvenlik duvarının kararı (MASAUSTU_WINDOWS.md 7.9): yardımcının ham okuması → satırın durumu. Uygulama
 * her açılışta rastgele bir TCP portu dinler (yalnız bütün portları kapsayan kural sayılır) ve keşif için UDP 5353'ü; ikisi
 * de her etkin profilde açık olmalı. Vakalar Codeyzer Screen'in FirewallScanTest.cpp'sinden ve winFirewallPermission
 * testlerinden; yollar ve adlar yardımcının verdiği gibi büyük harfle.
 */
const PROGRAM = 'C:\\USERS\\OGUZ\\APPDATA\\LOCAL\\PROGRAMS\\CODEYZER-PASS\\CODEYZER PASS.EXE';
const NAME = FIREWALL_RULE_NAME.toUpperCase();
const ALL_PROFILES = 0x7fffffff;
const TCP = 6;
const UDP = 17;
const ANY = 256;

type Rule = NonNullable<FirewallReadout['rules']>[number];
type Profile = NonNullable<FirewallReadout['profiles']>[number];

const rule = (over: Partial<Rule> = {}): Rule => ({ name: NAME, program: PROGRAM, enabled: true, allow: true, profiles: ALL_PROFILES, protocol: ANY, localPorts: '*', ...over });
const profile = (over: Partial<Profile> = {}): Profile => ({ profile: 'private', enabled: true, blockAll: false, defaultAllow: false, lan: true, ...over });
const readout = (profiles: Profile[], rules: Rule[], over: Partial<FirewallReadout> = {}): FirewallReadout => ({
  ok: true,
  program: PROGRAM,
  ruleName: NAME,
  thirdParty: '',
  policy: 'ok',
  profiles,
  rules,
  ...over,
});

const GRANTED = { state: 'granted' };
const BLOCKED = { state: 'denied', firewall: { reason: 'app', canAllow: true } };
const BLOCK_ALL = { state: 'denied', firewall: { reason: 'blockAll' } };
const UNKNOWN = { state: 'unknown', firewall: { reason: 'unreadable' } };
const POLICY = { state: 'restricted', firewall: { reason: 'policy' } };

describe('Windows güvenlik duvarı - kurallar', () => {
  it('durum okunamadıysa ya da etkin ağ yoksa bilinmiyor olmalı: izin verilmiş sayılmaz', () => {
    expect(windowsFirewallDecision(undefined)).toEqual(UNKNOWN);
    expect(windowsFirewallDecision({ ok: false })).toEqual(UNKNOWN);
    expect(windowsFirewallDecision(readout([], [rule()]))).toEqual(UNKNOWN);
    expect(windowsFirewallDecision(readout([profile()], [rule()], { program: '' }))).toEqual(UNKNOWN);
  });

  it('"İzin ver"in yazdığı kural (bütün protokoller, bütün profiller) izin vermeli', () => {
    expect(windowsFirewallDecision(readout([profile()], [rule()]))).toEqual(GRANTED);
  });

  it('kural yoksa engelliyor olmalı ve satır kuralı kendisi yazabilmeli', () => {
    expect(windowsFirewallDecision(readout([profile()], []))).toEqual(BLOCKED);
  });

  it('güvenlik duvarı kapalıysa ya da varsayılan eylem izinse kural gerekmez', () => {
    expect(windowsFirewallDecision(readout([profile({ enabled: false })], []))).toEqual(GRANTED);
    expect(windowsFirewallDecision(readout([profile({ defaultAllow: true })], []))).toEqual(GRANTED);
  });

  it('programa bağlı engel izni ezmeli (Windows\'un izin penceresi kapatılınca yazılan kural)', () => {
    const block = [rule({ name: 'CODEYZER PASS', allow: false, protocol: TCP }), rule({ name: 'CODEYZER PASS', allow: false, protocol: UDP })];
    expect(windowsFirewallDecision(readout([profile()], [rule(), ...block]))).toEqual(BLOCKED);
    expect(windowsFirewallDecision(readout([profile({ defaultAllow: true })], block))).toEqual(BLOCKED);
  });

  it('Windows\'un penceresinde yalnız "Özel" işaretlenince Genel ağda engelliyor olmalı', () => {
    // Pencere işaretli profile programa bağlı izin, diğerine engel yazar (TCP ve UDP ayrı)
    const rules = [
      rule({ name: 'CODEYZER PASS', profiles: 0x2, protocol: TCP }),
      rule({ name: 'CODEYZER PASS', profiles: 0x2, protocol: UDP }),
      rule({ name: 'CODEYZER PASS', profiles: 0x4, protocol: TCP, allow: false }),
      rule({ name: 'CODEYZER PASS', profiles: 0x4, protocol: UDP, allow: false }),
    ];
    expect(windowsFirewallDecision(readout([profile()], rules))).toEqual(GRANTED);
    expect(windowsFirewallDecision(readout([profile({ profile: 'public' })], rules))).toEqual(BLOCKED);
    // İki etkin profil (Wi-Fi Özel, Hyper-V'nin sanal anahtarı Genel): hangi ağdan bağlanılacağı bilinmiyor, ikisi de açık olmalı
    expect(windowsFirewallDecision(readout([profile(), profile({ profile: 'public', lan: false })], rules))).toEqual(BLOCKED);
    expect(windowsFirewallDecision(readout([profile(), profile({ profile: 'public', lan: false })], [rule()]))).toEqual(GRANTED);
  });

  it('yalnız TCP ya da yalnız UDP açıksa engelliyor olmalı: bağlantı TCP\'den, keşif UDP 5353\'ten', () => {
    expect(windowsFirewallDecision(readout([profile()], [rule({ protocol: TCP })]))).toEqual(BLOCKED);
    expect(windowsFirewallDecision(readout([profile()], [rule({ protocol: UDP })]))).toEqual(BLOCKED);
    expect(windowsFirewallDecision(readout([profile()], [rule({ protocol: TCP }), rule({ protocol: UDP })]))).toEqual(GRANTED);
  });

  it('TCP portu her açılışta rastgele: yalnız bütün portları kapsayan TCP kuralı sayılmalı; UDP\'de 5353 yeter', () => {
    const udp = rule({ protocol: UDP, localPorts: '5353' });
    expect(windowsFirewallDecision(readout([profile()], [rule({ protocol: TCP, localPorts: '' }), udp]))).toEqual(GRANTED);
    expect(windowsFirewallDecision(readout([profile()], [rule({ protocol: TCP, localPorts: '1024-65535' }), udp]))).toEqual(BLOCKED);
    expect(windowsFirewallDecision(readout([profile()], [rule({ protocol: TCP, localPorts: '47823' }), udp]))).toEqual(BLOCKED);
    const tcp = rule({ protocol: TCP });
    for (const ports of ['80, 443,5353', '5000-6000', '5353-5353', '*']) {
      expect(windowsFirewallDecision(readout([profile()], [tcp, rule({ protocol: UDP, localPorts: ports })]))).toEqual(GRANTED);
    }
    for (const ports of ['5354-6000', '1-5352', '535', '53530', 'RPC', '5353x']) {
      expect(windowsFirewallDecision(readout([profile()], [tcp, rule({ protocol: UDP, localPorts: ports })]))).toEqual(BLOCKED);
    }
  });

  it('devre dışı kural, başka profilin kuralı ve başka programın engeli bizi ilgilendirmemeli', () => {
    expect(windowsFirewallDecision(readout([profile()], [rule({ enabled: false })]))).toEqual(BLOCKED);
    expect(windowsFirewallDecision(readout([profile()], [rule({ profiles: 0x4 })]))).toEqual(BLOCKED);
    expect(windowsFirewallDecision(readout([profile()], [rule(), rule({ name: 'BAŞKA', program: 'C:\\BASKA.EXE', allow: false })]))).toEqual(GRANTED);
  });

  it('adımızı taşıyan kural: programa bağlı değilse ya da dosya adı tutuyorsa açar; eski bir dosyaya bağlıysa açmaz', () => {
    expect(windowsFirewallDecision(readout([profile()], [rule({ program: '' })]))).toEqual(GRANTED);
    expect(windowsFirewallDecision(readout([profile()], [rule({ program: 'C:\\PROGRAM FILES\\CODEYZER PASS\\CODEYZER PASS.EXE' })]))).toEqual(GRANTED);
    expect(windowsFirewallDecision(readout([profile()], [rule({ program: 'C:\\ESKI\\ELECTRON.EXE' })]))).toEqual(BLOCKED);
    // Adımızı taşıyan engel programa bağlı değilse de engeller (her programa işler); eski bir dosyaya bağlıysa engellemez
    expect(windowsFirewallDecision(readout([profile()], [rule({ name: 'X' }), rule({ program: '', allow: false })]))).toEqual(BLOCKED);
    expect(windowsFirewallDecision(readout([profile()], [rule({ name: 'X' }), rule({ program: 'C:\\ESKI\\ELECTRON.EXE', allow: false })]))).toEqual(GRANTED);
  });
});

describe('Windows güvenlik duvarı - "gelen tüm bağlantıları engelle", başka program ve kurum politikası', () => {
  it('gerçek yerel ağın profilinde "gelen tüm bağlantıları engelle" açıksa satır kural yazmamalı (kural onu aşamaz)', () => {
    expect(windowsFirewallDecision(readout([profile({ blockAll: true })], [rule()]))).toEqual(BLOCK_ALL);
    // Duvar kapalıysa anahtar hiçbir şey yapmaz
    expect(windowsFirewallDecision(readout([profile({ enabled: false, blockAll: true })], []))).toEqual(GRANTED);
  });

  it('yalnız gerçek ağ taşımayan profilde (Hyper-V\'nin sanal anahtarı) açıksa engel denmemeli, açık da denmemeli', () => {
    const profiles = [profile(), profile({ profile: 'public', lan: false, blockAll: true })];
    expect(windowsFirewallDecision(readout(profiles, [rule()]))).toEqual(UNKNOWN);
    // Gerçek ağ bilgisi yoksa her etkin profil gerçek ağ sayılır
    const unknownLan = [profile({ lan: false }), profile({ profile: 'public', lan: false, blockAll: true })];
    expect(windowsFirewallDecision(readout(unknownLan, [rule()]))).toEqual(BLOCK_ALL);
  });

  it('başka bir güvenlik duvarı programı yönetiyorsa bilinmiyor olmalı ve adı söylenmeli', () => {
    expect(windowsFirewallDecision(readout([profile({ enabled: false })], [], { thirdParty: 'ESET Security' }))).toEqual({
      state: 'unknown',
      firewall: { reason: 'thirdParty', product: 'ESET Security' },
    });
  });

  it('kurum politikası yönetiyorsa engelde satır kural yazmamalı (etkisiz kalırdı); izin varsa izin veriyor görünmeli', () => {
    expect(windowsFirewallDecision(readout([profile()], [], { policy: 'gpOverride' }))).toEqual(POLICY);
    expect(windowsFirewallDecision(readout([profile({ blockAll: true })], [rule()], { policy: 'inboundBlocked' }))).toEqual(POLICY);
    expect(windowsFirewallDecision(readout([profile()], [rule()], { policy: 'gpOverride' }))).toEqual(GRANTED);
  });

  it('yardımcının çıktısı bozuksa okunamadı sayılmalı', () => {
    expect(parseFirewallReadout('')).toBeUndefined();
    expect(parseFirewallReadout('hata:Erişim engellendi')).toBeUndefined();
    expect(parseFirewallReadout('{"profiles":[]}')).toBeUndefined();
    expect(parseFirewallReadout(' {"ok":false,"hr":"0x80070005"}\r\n')).toEqual({ ok: false, hr: '0x80070005' });
  });
});
