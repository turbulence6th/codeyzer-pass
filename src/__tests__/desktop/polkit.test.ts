// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

/**
 * pkcheck ve pkaction'ın sahtesi: çıkış kodunu ve iletisini test belirler, gerçek program (ve polkit'in penceresi)
 * çalışmaz. Çıkış kodları pkcheck(1)'deki gibi: 0 izin, 1 ret, 2 aracı yok, 3 iptal, 127 hata.
 */
type Sonuc = { kod: number } | { yok: true } | { sureDoldu: true };
const sahte = vi.hoisted(() => ({
  pkcheck: { kod: 0 } as Sonuc,
  pkaction: { kod: 0 } as Sonuc,
  /** Eyleme özel pkaction sonucu; yoksa pkaction. */
  eylemler: {} as Record<string, Sonuc>,
  /** Çalıştırılabilir dosyalar (pkexec, systemd-creds, yardımcı); olmayanı access reddeder. */
  dosyalar: new Set<string>(),
  ileti: '',
  cagrilar: [] as { program: string; args: string[]; dil?: string }[],
}));

vi.mock('node:child_process', () => ({
  execFile: (
    program: string,
    args: string[],
    options: { env?: Record<string, string> },
    callback: (error: (Error & { code?: unknown; killed?: boolean }) | null, stdout: string, stderr: string) => void
  ) => {
    sahte.cagrilar.push({ program, args, dil: options.env?.LC_ALL });
    const sonuc = program === 'pkcheck' ? sahte.pkcheck : (sahte.eylemler[args[1]] ?? sahte.pkaction);
    if ('yok' in sonuc) return callback(Object.assign(new Error(`spawn ${program} ENOENT`), { code: 'ENOENT' }), '', '');
    if ('sureDoldu' in sonuc) return callback(Object.assign(new Error('Command failed'), { killed: true, code: null }), '', '');
    callback(sonuc.kod === 0 ? null : Object.assign(new Error('Command failed'), { code: sonuc.kod }), '', sahte.ileti);
  },
}));

/** /proc/self/stat: sürecin adı parantez ve boşluk içerebilir, başlama zamanı 22. alan. */
vi.mock('node:fs/promises', () => ({
  readFile: async () =>
    '4242 (electron (gizli) x) S 1 2 3 0 -1 4194560 10 0 0 0 5 6 0 0 20 0 8 0 251644641 123456 789 18446744073709551615\n',
  access: async (file: string) => {
    if (!sahte.dosyalar.has(file)) throw Object.assign(new Error(`ENOENT: ${file}`), { code: 'ENOENT' });
  },
  constants: { X_OK: 1 },
}));

import { KEY_CREATE_ACTION, KEY_HELPER, KEY_OPEN_ACTION, POLKIT_ACTION, polkit } from '../../../desktop/src/linux/polkit';
import { UserError } from '../../core/errors';
import { AuthCancelledError, AuthFailedError, AuthUnavailableError } from '../../../desktop/src/systemAuth';

const PKEXEC = '/usr/bin/pkexec';
const SYSTEMD_CREDS = '/usr/bin/systemd-creds';

function sifirla(pkcheck: Sonuc = { kod: 0 }, pkaction: Sonuc = { kod: 0 }, ileti = '') {
  Object.assign(sahte, { pkcheck, pkaction, ileti, cagrilar: [], eylemler: {}, dosyalar: new Set([PKEXEC, SYSTEMD_CREDS, KEY_HELPER]) });
}

describe('Linux: kilit açarken polkit', () => {
  it('kendi süreci (pid, başlama zamanı, kullanıcı) için sorulmalı ve pencereye izin verilmeli; izin verilince açılmalı', async () => {
    sifirla();
    await polkit({ development: false }).verify('Kasayı aç');

    expect(sahte.cagrilar).toEqual([
      {
        program: 'pkcheck',
        args: ['--action-id', POLKIT_ACTION, '--process', `${process.pid},251644641,${process.getuid?.() ?? ''}`, '--allow-user-interaction'],
        // İletiler dağıtımın diline çevrilmeden okunur
        dil: 'C',
      },
    ]);
  });

  it('ret "Kimlik doğrulanamadı"; pencereyi kapatmak ve beş dakika cevapsız bırakmak vazgeçmektir (arayüz sessiz)', async () => {
    sifirla({ kod: 1 });
    await expect(polkit({ development: false }).verify('Kasayı aç')).rejects.toThrow(/^Kimlik doğrulanamadı\.$/);
    // İleti kullanıcı içindir: köprüden geçip olduğu gibi gösterilir (inceleme bulgusu A7)
    await expect(polkit({ development: false }).verify('Kasayı aç')).rejects.toBeInstanceOf(UserError);
    for (const sonuc of [{ kod: 3 }, { sureDoldu: true as const }]) {
      sifirla(sonuc);
      const hata = await polkit({ development: false }).verify('Kasayı aç').catch((error: unknown) => error);
      expect(hata, JSON.stringify(sonuc)).toBeInstanceOf(AuthCancelledError);
      expect(hata).toMatchObject({ code: 'dogrulama-iptal', message: 'Doğrulama iptal edildi.' });
    }
  });

  it('polkit aracısı yoksa (sadece pencere yöneticisi) ne yapılacağı söylenmeli', async () => {
    sifirla({ kod: 2 }, { kod: 0 }, 'Authorization requires authentication but no agent is available.');
    const hata = await polkit({ development: false }).verify('Kasayı aç').catch((error: unknown) => error);
    expect(hata).toBeInstanceOf(AuthUnavailableError);
    expect(hata).toBeInstanceOf(UserError);
    expect((hata as Error).message).toMatch(/polkit aracısı çalışmıyor.*polkit-gnome/);
  });

  it('polkit yoksa ya da kural kurulu değilse söylenmeli; geliştirme sürümünde kuralın nasıl kurulacağı yazmalı', async () => {
    sifirla({ yok: true });
    await expect(polkit({ development: false }).verify('Kasayı aç')).rejects.toThrow(/polkit yok/);

    const kayitsiz = `Error checking for authorization ${POLKIT_ACTION}: GDBus.Error:org.freedesktop.PolicyKit1.Error.Failed: Action ${POLKIT_ACTION} is not registered`;
    sifirla({ kod: 127 }, { kod: 0 }, kayitsiz);
    const paket = await polkit({ development: false }).verify('Kasayı aç').catch((error: unknown) => error);
    expect(paket).toBeInstanceOf(AuthUnavailableError);
    expect((paket as Error).message).toMatch(/\.deb ya da \.rpm/);
    const gelistirme = await polkit({ development: true }).verify('Kasayı aç').catch((error: unknown) => error);
    expect((gelistirme as Error).message).toContain(
      'sudo install -m 644 desktop/linux/com.codeyzer.pass.policy /usr/share/polkit-1/actions/ && sudo install -D -m 755 desktop/linux/kasa-anahtari /usr/libexec/codeyzer-pass/kasa-anahtari'
    );
  });

  it('başka bir hata sebebiyle bildirilmeli (kimlik doğrulanamadı sanılmasın)', async () => {
    sifirla({ kod: 127 }, { kod: 0 }, 'Error checking for authorization: process with PID 4242 has been replaced');
    const hata = await polkit({ development: false }).verify('Kasayı aç').catch((error: unknown) => error);
    expect(hata).toBeInstanceOf(AuthFailedError);
    expect(hata).toBeInstanceOf(UserError);
    expect((hata as Error).message).toMatch(/Sistemin doğrulaması açılamadı: .*has been replaced/);
  });

  it('kurulu mu, pencere açmadan sorulmalı: kural kurulu, kurulu değil, polkit yok, sorulamadı', async () => {
    const cagrilar: { program: string; args: string[] }[] = [];
    const hazir = async () => {
      const sonuc = await polkit({ development: false }).readiness();
      cagrilar.push(...sahte.cagrilar);
      return sonuc;
    };

    sifirla();
    expect(await hazir()).toEqual({ ready: true });

    sifirla({ kod: 0 }, { kod: 1 }, `No action with action id ${POLKIT_ACTION}`);
    const kurulmamis = await hazir();
    expect(kurulmamis).toMatchObject({ ready: false, message: expect.stringMatching(/polkit kuralı ya da yardımcısı kurulu değil/) });
    // Açılacak bir sistem ayarı yok
    expect(kurulmamis.setupAction).toBeUndefined();

    sifirla({ kod: 0 }, { yok: true });
    expect(await hazir()).toMatchObject({ ready: false, message: expect.stringMatching(/polkit yok/) });

    // polkitd cevap vermedi: kurulum engellenmez, kilit açılırken sebebi söylenir
    sifirla({ kod: 0 }, { kod: 1 }, 'Error getting authority: Error initializing authority: Could not connect');
    expect(await hazir()).toEqual({ ready: true });

    // pkcheck (pencere açan) ve pkexec hiç çalışmadı: yalnız pkaction, üç eylem için
    expect(cagrilar.every((cagri) => cagri.program === 'pkaction')).toBe(true);
    expect(new Set(cagrilar.map((cagri) => cagri.args.join(' ')))).toEqual(
      new Set([POLKIT_ACTION, KEY_OPEN_ACTION, KEY_CREATE_ACTION].map((eylem) => `--action-id ${eylem}`))
    );
  });

  it('kasanın anahtarını bağlamanın eksiği kasayı kurdurmamalı: yardımcı, eylemleri, pkexec, systemd-creds (G2)', async () => {
    const hazir = (gelistirme = false) => polkit({ development: gelistirme }).readiness();

    // Önceki sürümün kuralı: kilit-ac var, yardımcının eylemleri yok (pkexec yöneticinin parolasına düşerdi)
    sifirla();
    sahte.eylemler[KEY_OPEN_ACTION] = { kod: 1 };
    sahte.ileti = `No action with action id ${KEY_OPEN_ACTION}`;
    expect(await hazir()).toMatchObject({ ready: false, message: expect.stringMatching(/yardımcısı kurulu değil: .*\.deb ya da \.rpm/) });

    sifirla();
    sahte.dosyalar.delete(KEY_HELPER);
    expect(await hazir()).toMatchObject({ ready: false, message: expect.stringMatching(/yardımcısı kurulu değil/) });
    expect(await hazir(true)).toMatchObject({
      ready: false,
      message: expect.stringContaining('sudo install -D -m 755 desktop/linux/kasa-anahtari /usr/libexec/codeyzer-pass/kasa-anahtari'),
    });

    sifirla();
    sahte.dosyalar.delete(PKEXEC);
    expect(await hazir()).toMatchObject({ ready: false, message: expect.stringMatching(/pkexec yok/) });

    sifirla();
    sahte.dosyalar.delete(SYSTEMD_CREDS);
    expect(await hazir()).toMatchObject({ ready: false, message: expect.stringMatching(/systemd-creds yok \(systemd 252 ve sonrası gerekir\)/) });

    // Bağlama da aynı denetimle: eksik varsa bağlanmaz
    sifirla();
    expect(await polkit({ development: false }).binding?.available?.()).toBe(true);
    sahte.dosyalar.delete(KEY_HELPER);
    expect(await polkit({ development: false }).binding?.available?.()).toBe(false);
  });
});
