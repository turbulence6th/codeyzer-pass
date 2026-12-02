// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

/**
 * Linux'ta kasanın anahtarını bu bilgisayara bağlayan yardımcı (desktop/linux/kasa-anahtari; inceleme bulgusu G2,
 * MASAUSTU_LINUX.md 7.10). Gerçekte pkexec ile root olarak çalışır; burada root değilken, yalnız testte açılan yolla
 * (CZ_ANAHTAR_DENEME): systemd-creds'in, systemd-analyze'ın ve sistemin anahtarının sahteleriyle. Sahte mühür
 * şifrelemez, yalnız adı ve anahtar türünü taşır: yardımcının denetimlerini (girdi, iz, ad, kullanıcı, içerik) sınar.
 * Gerçek systemd-creds ve TPM'le deneme Linux'ta elle (7.10'daki deneme planı).
 */
const YARDIMCI = path.resolve(__dirname, '../../../desktop/linux/kasa-anahtari');

const SAHTE_CREDS = `#!/bin/sh
dir=$(dirname "$0")
printf '%s\\n' "$*" >> "$dir/cagrilar"
islem=$1
shift
case $islem in
	has-tpm2) [ -f "$dir/tpm" ]; exit $? ;;
	encrypt)
		ad=; tur=
		for a in "$@"; do case $a in --name=*) ad=\${a#--name=} ;; --with-key=*) tur=\${a#--with-key=} ;; esac; done
		[ ! -f "$dir/muhurleme-bozuk" ] || { echo 'Failed to encrypt' >&2; exit 1; }
		duz=$(base64 | tr -d '\\n')
		[ -f "$dir/credential.secret" ] || head -c 64 /dev/urandom > "$dir/credential.secret"
		printf 'SAHTE:%s:%s:%s' "$ad" "$tur" "$duz" | base64
		;;
	decrypt)
		ad=
		for a in "$@"; do case $a in --name=*) ad=\${a#--name=} ;; esac; done
		[ ! -f "$dir/cozme-bozuk" ] || { echo 'Failed to unseal secret using TPM2' >&2; exit 1; }
		girdi=$(base64 -d)
		case $girdi in "SAHTE:$ad:"*) ;; *) echo 'Embedded credential name does not match' >&2; exit 1 ;; esac
		kalan=\${girdi#"SAHTE:$ad:"}
		printf '%s' "\${kalan#*:}" | base64 -d
		;;
	*) exit 1 ;;
esac
`;

const SAHTE_ANALYZE = `#!/bin/sh
dir=$(dirname "$0")
[ "$1" = srk ] && [ -f "$dir/srk" ] && cat "$dir/srk" && exit 0
[ "$1" = has-tpm2 ] && [ -f "$dir/tpm" ] && exit 0
exit 1
`;

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'kasa-anahtari-'));
  for (const [ad, icerik] of [
    ['systemd-creds', SAHTE_CREDS],
    ['systemd-analyze', SAHTE_ANALYZE],
  ]) {
    writeFileSync(path.join(dir, ad), icerik);
    chmodSync(path.join(dir, ad), 0o755);
  }
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

interface Calisma {
  cikti: string;
  kod: number | null;
}

function calistir(args: string[], girdi = '', env: Record<string, string | undefined> = {}): Calisma {
  const sonuc = spawnSync('/bin/sh', [YARDIMCI, ...args], {
    input: girdi,
    encoding: 'utf8',
    env: { PATH: process.env.PATH, CZ_ANAHTAR_DENEME: dir, PKEXEC_UID: '1000', ...env },
  });
  return { cikti: sonuc.stdout.trim(), kod: sonuc.status };
}

const dosya = (ad: string) => path.join(dir, ad);
const cagrilar = () => (existsSync(dosya('cagrilar')) ? readFileSync(dosya('cagrilar'), 'utf8') : '');
const sha256 = (veri: Buffer | string) => createHash('sha256').update(veri).digest('hex');

function olustur(): { ad: string; anahtar: string; sarili: string; zarf: string } {
  const { cikti, kod } = calistir(['olustur']);
  expect(kod, cikti).toBe(0);
  const eslesme = /^olusturuldu:([0-9a-f]{32}):([A-Za-z0-9+/]{43}=):([A-Za-z0-9+/]+={0,2})$/.exec(cikti);
  expect(eslesme, cikti).not.toBeNull();
  const [, ad, anahtar, sarili] = eslesme as RegExpExecArray;
  return { ad, anahtar, sarili, zarf: Buffer.from(sarili, 'base64').toString('utf8') };
}

const ac = (ad: string, sarili: string, env: Record<string, string> = {}) => calistir(['ac', ad], sarili, env);

describe('Linux: kasanın anahtarını bağlayan yardımcı (kasa-anahtari)', () => {
  it('TPM yokken sistemin anahtarıyla mühürlemeli; kullanıcıya ve ada bağlı açmalı', () => {
    const { ad, anahtar, sarili, zarf } = olustur();
    expect(Buffer.from(anahtar, 'base64')).toHaveLength(32);
    // Zarf: sürüm, sistemin anahtarının izi, TPM yok, mühür
    const [surum, iz, tpm] = zarf.split(':');
    expect([surum, iz, tpm]).toEqual(['1', sha256(readFileSync(dosya('credential.secret'))), '-']);
    expect(cagrilar()).toContain(`encrypt --name=codeyzer-pass-1000-${ad} --with-key=host - -`);

    expect(ac(ad, sarili)).toEqual({ cikti: `acildi:${anahtar}`, kod: 0 });
    expect(cagrilar()).toContain(`decrypt --name=codeyzer-pass-1000-${ad} - -`);
    // Anahtar hiçbir programın argümanı olmadı (argümanları her kullanıcı görebilir)
    expect(cagrilar()).not.toContain(anahtar);
  });

  it('TPM varken TPM ve sistemin anahtarıyla, PCR ve imzalı ilke olmadan mühürlemeli; SRK izi zarfa girmeli', () => {
    writeFileSync(dosya('tpm'), '');
    writeFileSync(dosya('srk'), randomBytes(90));
    const { ad, anahtar, sarili, zarf } = olustur();
    expect(zarf.split(':')[2]).toBe(sha256(readFileSync(dosya('srk')).toString('hex')));
    expect(cagrilar()).toContain(
      `encrypt --name=codeyzer-pass-1000-${ad} --with-key=host+tpm2 --tpm2-pcrs= --tpm2-public-key-pcrs= - -`
    );
    expect(ac(ad, sarili)).toEqual({ cikti: `acildi:${anahtar}`, kod: 0 });

    // SRK okunamıyorsa (systemd 255'ten eski ya da kalıcı SRK yok) "tpm" yazılır
    unlinkSync(dosya('srk'));
    expect(olustur().zarf.split(':')[2]).toBe('tpm');
  });

  it('sistemin anahtarı yoksa ya da değiştiyse kayıp: çözmeye çalışılmamalı', () => {
    const { ad, sarili } = olustur();
    writeFileSync(dosya('credential.secret'), randomBytes(64));
    expect(ac(ad, sarili)).toEqual({ cikti: 'kayip:sistem-anahtari', kod: 1 });
    unlinkSync(dosya('credential.secret'));
    expect(ac(ad, sarili)).toEqual({ cikti: 'kayip:sistem-anahtari', kod: 1 });
    expect(cagrilar()).not.toContain('decrypt');
  });

  it('TPM görünmüyorsa ya da SRK değiştiyse kayıp; SRK okunamıyorsa çözmeye devam', () => {
    writeFileSync(dosya('tpm'), '');
    writeFileSync(dosya('srk'), randomBytes(90));
    const { ad, anahtar, sarili } = olustur();

    writeFileSync(dosya('srk'), randomBytes(90));
    expect(ac(ad, sarili)).toEqual({ cikti: 'kayip:tpm', kod: 1 });

    unlinkSync(dosya('tpm'));
    expect(ac(ad, sarili)).toEqual({ cikti: 'kayip:tpm-yok', kod: 1 });
    expect(cagrilar()).not.toContain('decrypt');

    // SRK'yi okuyamamak kayıp değildir (kesin değil): systemd-creds karar verir
    writeFileSync(dosya('tpm'), '');
    unlinkSync(dosya('srk'));
    expect(ac(ad, sarili)).toEqual({ cikti: `acildi:${anahtar}`, kod: 0 });
  });

  it('çözülemeyen mühür kayıp değil hata: kasayı silmeye götürmemeli', () => {
    const { ad, sarili } = olustur();
    writeFileSync(dosya('cozme-bozuk'), '');
    expect(ac(ad, sarili)).toEqual({ cikti: 'hata:cozulemedi', kod: 1 });
  });

  it('başka kullanıcının ya da başka adın mühürü açılmamalı', () => {
    const { ad, sarili } = olustur();
    expect(ac(ad, sarili, { PKEXEC_UID: '1001' })).toEqual({ cikti: 'hata:cozulemedi', kod: 1 });
    expect(ac('f'.repeat(32), sarili)).toEqual({ cikti: 'hata:cozulemedi', kod: 1 });
  });

  it('yardımcının üretmediği bir kimlik bilgisi çözülse de verilmemeli', () => {
    // Root'un çözebildiği başka bir sır (ör. bir hizmetin parolası), bizim adımızla: içeriği bizim biçimimizde değil
    const ad = 'a'.repeat(32);
    const sir = 'hizmetin-parolasi-0123456789';
    writeFileSync(dosya('credential.secret'), randomBytes(64));
    const muhur = Buffer.from(`SAHTE:codeyzer-pass-1000-${ad}:host:${Buffer.from(sir).toString('base64')}`).toString('base64');
    const sarili = Buffer.from(`1:${sha256(readFileSync(dosya('credential.secret')))}:-:${muhur}`).toString('base64');
    const sonuc = ac(ad, sarili);
    expect(sonuc).toEqual({ cikti: 'hata:baska-anahtar', kod: 1 });
    expect(sonuc.cikti).not.toContain(sir);
  });

  it('geçersiz girdi systemd-creds çalışmadan reddedilmeli', () => {
    const { ad, sarili } = olustur();
    const zarf = Buffer.from(sarili, 'base64').toString('utf8');
    const b64 = (metin: string) => Buffer.from(metin).toString('base64');
    const [, iz, , muhur] = zarf.split(':');
    const gecersiz: [string[], string][] = [
      [['ac'], sarili],
      [['ac', ad, 'fazla'], sarili],
      [['ac', ad.toUpperCase()], sarili],
      [['ac', ad.slice(1)], sarili],
      [['ac', '../../../etc/shadow'], sarili],
      [['ac', ad], ''],
      [['ac', ad], 'zarf değil!'],
      [['ac', ad], b64('2:' + zarf.slice(2))],
      [['ac', ad], b64(`1:${iz.slice(1)}:-:${muhur}`)],
      [['ac', ad], b64(`1:${iz}:tpm2:${muhur}`)],
      [['ac', ad], b64(`1:${iz}:-:${muhur}\nek`)],
      [['ac', ad], b64(`1:${iz}:-:`)],
      [['olustur', 'fazla'], ''],
      [['sil', ad], ''],
      [[], ''],
    ];
    writeFileSync(dosya('cagrilar'), '');
    for (const [args, girdi] of gecersiz) {
      expect(calistir(args, girdi), JSON.stringify([args, girdi])).toEqual({ cikti: 'hata:girdi', kod: 2 });
    }
    expect(cagrilar()).toBe('');
  });

  it('pkexec dışında (root değil, deneme yolu kapalı) ve çağıranın kullanıcısı bilinmeden çalışmamalı', () => {
    expect(calistir(['olustur'], '', { CZ_ANAHTAR_DENEME: undefined })).toEqual({ cikti: 'hata:root-degil', kod: 2 });
    expect(calistir(['olustur'], '', { PKEXEC_UID: undefined })).toEqual({ cikti: 'hata:kullanici', kod: 2 });
    expect(calistir(['olustur'], '', { PKEXEC_UID: '1000; id' })).toEqual({ cikti: 'hata:kullanici', kod: 2 });
    expect(cagrilar()).toBe('');
  });

  it('mühürlenemezse sebebiyle bildirmeli', () => {
    writeFileSync(dosya('muhurleme-bozuk'), '');
    expect(calistir(['olustur'])).toEqual({ cikti: 'hata:muhurlenemedi', kod: 1 });
  });
});
