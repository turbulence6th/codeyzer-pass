// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

/**
 * Linux'ta kasanın anahtarının bu bilgisayara bağlanması (inceleme bulgusu G2, MASAUSTU_LINUX.md 7.10): uygulama tarafı.
 * pkexec'in sahtesi: yardımcının (desktop/linux/kasa-anahtari) çıktısını, çıkış kodunu ve pkexec'in iletisini test
 * belirler, girdiyi kaydeder. Gerçek pkexec ve polkit'in penceresi çalışmaz; yardımcının kendisi kasaAnahtari.test.ts'te.
 */
type Sonuc = { kod: number; stdout?: string; stderr?: string } | { yok: true } | { sureDoldu: true };
const sahte = vi.hoisted(() => ({
  sonuc: { kod: 0 } as Sonuc,
  dosyalar: new Set<string>(),
  cagrilar: [] as { program: string; args: string[]; girdi?: string }[],
}));

vi.mock('node:child_process', () => ({
  execFile: (
    program: string,
    args: string[],
    _options: unknown,
    callback: (error: (Error & { code?: unknown; killed?: boolean }) | null, stdout: string, stderr: string) => void
  ) => {
    const cagri: { program: string; args: string[]; girdi?: string } = { program, args };
    sahte.cagrilar.push(cagri);
    const stdin = {
      on: () => stdin,
      end: (girdi: string) => {
        cagri.girdi = girdi;
        const sonuc = program === 'pkaction' ? { kod: 0 } : sahte.sonuc;
        if ('yok' in sonuc) return callback(Object.assign(new Error(`spawn ${program} ENOENT`), { code: 'ENOENT' }), '', '');
        if ('sureDoldu' in sonuc) return callback(Object.assign(new Error('Command failed'), { killed: true, code: null }), '', '');
        callback(
          sonuc.kod === 0 ? null : Object.assign(new Error('Command failed'), { code: sonuc.kod }),
          `${sonuc.stdout ?? ''}\n`,
          sonuc.stderr ?? ''
        );
      },
    };
    return { stdin };
  },
}));

vi.mock('node:fs/promises', () => ({
  readFile: async () => '',
  access: async (file: string) => {
    if (!sahte.dosyalar.has(file)) throw Object.assign(new Error(`ENOENT: ${file}`), { code: 'ENOENT' });
  },
  constants: { X_OK: 1 },
}));

import { KEY_HELPER, polkit } from '../../../desktop/src/linux/polkit';
import { AuthCancelledError, AuthFailedError, AuthKeyLostError, AuthUnavailableError } from '../../../desktop/src/systemAuth';
import { UserError } from '../../core/errors';

const AD = '0123456789abcdef0123456789abcdef';
const ANAHTAR = Buffer.alloc(32, 7);
const SARILI = Buffer.from('1:zarfin-kendisi');

function sifirla(sonuc: Sonuc) {
  Object.assign(sahte, { sonuc, cagrilar: [], dosyalar: new Set(['/usr/bin/pkexec', '/usr/bin/systemd-creds', KEY_HELPER]) });
}

function baglama() {
  const binding = polkit({ development: false }).binding;
  if (!binding) throw new Error('Linux bağlamayı vermeli');
  return binding;
}

const ac = () => baglama().open(AD, SARILI, 'Kasayı aç');
const hatasi = (islem: Promise<unknown>) => islem.then(() => undefined, (error: unknown) => error);

describe('Linux: kasanın anahtarı bu bilgisayara bağlı (G2)', () => {
  it('oluştururken yardımcı pkexec ile soru sormadan çalışmalı, iç ajana düşmemeli; ad, anahtar ve zarf okunmalı', async () => {
    sifirla({ kod: 0, stdout: `olusturuldu:${AD}:${ANAHTAR.toString('base64')}:${SARILI.toString('base64')}` });
    const bagli = await baglama().create();

    expect(bagli).toEqual({ name: AD, key: ANAHTAR, wrapped: SARILI });
    expect(sahte.cagrilar).toEqual([{ program: '/usr/bin/pkexec', args: ['--disable-internal-agent', KEY_HELPER, 'olustur'], girdi: '' }]);
  });

  it('açarken zarf girdiyle gitmeli (argümanları herkes görebilir), anahtar okunmalı', async () => {
    sifirla({ kod: 0, stdout: `acildi:${ANAHTAR.toString('base64')}` });
    expect(await ac()).toEqual(ANAHTAR);
    expect(sahte.cagrilar).toEqual([
      { program: '/usr/bin/pkexec', args: ['--disable-internal-agent', KEY_HELPER, 'ac', AD], girdi: SARILI.toString('base64') },
    ]);
    expect(sahte.cagrilar[0].args.join(' ')).not.toContain(SARILI.toString('base64'));
  });

  it('geçersiz ad yardımcıya gitmemeli', async () => {
    sifirla({ kod: 0, stdout: `acildi:${ANAHTAR.toString('base64')}` });
    for (const ad of ['../../etc/shadow', AD.toUpperCase(), `${AD}0`, '']) {
      expect(await hatasi(baglama().open(ad, SARILI, 'Kasayı aç')), ad).toBeInstanceOf(AuthFailedError);
    }
    expect(sahte.cagrilar).toEqual([]);
  });

  it('kayıp yalnız yardımcının kesin işaretiyle: sistemin anahtarı değişti, TPM sıfırlandı, TPM görünmüyor', async () => {
    const iletiler: Record<string, RegExp> = {
      'kayip:sistem-anahtari': /sistemin anahtarına bağlıydı ve o anahtar değişmiş/,
      'kayip:tpm': /güvenlik çipine \(TPM\) bağlıydı ve çip sıfırlanmış/,
      'kayip:tpm-yok': /çip şu an görünmüyor\. BIOS'ta kapatıldıysa açınca kasa yeniden açılır/,
    };
    for (const [cikti, ileti] of Object.entries(iletiler)) {
      sifirla({ kod: 1, stdout: cikti });
      const hata = await hatasi(ac());
      expect(hata, cikti).toBeInstanceOf(AuthKeyLostError);
      // Kilit ekranının kartı: kod köprüden geçer (bridgeErrors.ts), ileti ne yapılacağını söyler
      expect((hata as AuthKeyLostError).code).toBe('anahtar-kayip');
      expect((hata as Error).message).toMatch(ileti);
      expect((hata as Error).message).toMatch(/kasayı sil.*yeniden bağlan.*şifreli yedekten geri yükle/);
    }
  });

  it('çözülemeyen mühür kayıp sayılmamalı (kasayı silmeye götürmesin): sebebiyle hata', async () => {
    sifirla({ kod: 1, stdout: 'hata:cozulemedi', stderr: 'Failed to unseal secret using TPM2: Device or resource busy' });
    const hata = await hatasi(ac());
    expect(hata).toBeInstanceOf(AuthFailedError);
    expect(hata).not.toBeInstanceOf(AuthKeyLostError);
    expect((hata as Error).message).toMatch(/^Kasanın anahtarı açılamadı: Failed to unseal .*busy · hata:cozulemedi$/);

    // Beklenmeyen çıktı da (bozuk anahtar) sebebiyle bildirilir
    sifirla({ kod: 0, stdout: 'acildi:kisa' });
    expect(await hatasi(ac())).toBeInstanceOf(AuthFailedError);
  });

  it('yetki verilmedi: "Kimlik doğrulanamadı"; pencere kapatıldı ya da beş dakika cevapsız: vazgeçildi (arayüz sessiz)', async () => {
    sifirla({ kod: 127, stderr: 'Error executing command as another user: Not authorized\n\nThis incident has been reported.' });
    const ret = await hatasi(ac());
    expect((ret as Error).message).toBe('Kimlik doğrulanamadı.');
    expect(ret).toBeInstanceOf(UserError);
    expect(ret).not.toBeInstanceOf(AuthCancelledError);
    for (const sonuc of [
      { kod: 126, stderr: 'Error executing command as another user: Request dismissed' },
      { kod: 127, stderr: 'Error executing command as another user: Request dismissed' },
      { sureDoldu: true as const },
    ]) {
      sifirla(sonuc);
      const hata = await hatasi(ac());
      expect(hata, JSON.stringify(sonuc)).toBeInstanceOf(AuthCancelledError);
      expect(hata).toMatchObject({ code: 'dogrulama-iptal' });
    }
  });

  it('polkit aracısı yoksa ve pkexec yoksa ne yapılacağı söylenmeli', async () => {
    sifirla({ kod: 127, stderr: 'Error executing command as another user: No authentication agent found.' });
    const aracisiz = await hatasi(ac());
    expect(aracisiz).toBeInstanceOf(AuthUnavailableError);
    expect((aracisiz as Error).message).toMatch(/polkit aracısı çalışmıyor/);

    sifirla({ yok: true });
    const pkexecsiz = await hatasi(ac());
    expect(pkexecsiz).toBeInstanceOf(AuthUnavailableError);
    expect((pkexecsiz as Error).message).toMatch(/pkexec yok/);
  });

  it('oluşturulamazsa sebebiyle bildirilmeli; silmek sistemde bir şey çalıştırmamalı', async () => {
    sifirla({ kod: 1, stdout: 'hata:muhurlenemedi', stderr: 'Failed to determine local credential host secret' });
    const hata = await hatasi(baglama().create());
    expect(hata).toBeInstanceOf(AuthFailedError);
    expect((hata as Error).message).toMatch(/^Kasanın anahtarı bu bilgisayara bağlanamadı: .*host secret · hata:muhurlenemedi$/);

    sifirla({ kod: 0 });
    await baglama().remove(AD);
    expect(sahte.cagrilar).toEqual([]);
  });
});
