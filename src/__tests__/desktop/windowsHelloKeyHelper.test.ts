// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Windows yardımcısının kasa anahtarı komutları (desktop/windows/yardimci.cpp, inceleme bulgusu G2), gerçek programla.
// Sadece Windows Hello'yu hiç sormayan yollar: anahtarı oluşturmak ve açmak kullanıcının doğrulamasını ister, onlar elle
// denenir (AGENTS.md 7.9).
const HELPER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../desktop/out/yardimci/Codeyzer Pass Helper.exe');

function yardimci(...args: string[]): string {
  return execFileSync(HELPER, args, { encoding: 'utf8', windowsHide: true, timeout: 30_000 }).trim();
}

/** Bu bilgisayarda Windows Hello kurulu mu (pencere açmaz). */
const helloVar = (): boolean => yardimci('hello-durum') === 'var';
const AD = (): string => randomBytes(16).toString('hex');
const SARILI = randomBytes(256).toString('base64');

describe.runIf(process.platform === 'win32' && existsSync(HELPER))("Windows yardımcısı: Windows Hello'nun TPM'deki anahtarı (gerçek program)", () => {
  it('olmayan anahtar açılırken Windows Hello sorulmamalı: anahtar silinmiş sayılır (PIN kaldırılınca olduğu gibi)', () => {
    const cikti = yardimci('anahtar-ac', '0', AD(), SARILI, 'Deneme');
    if (helloVar()) expect(cikti).toBe('gecersiz');
    else expect(cikti).toMatch(/^yok:/);
  });

  it('olmayan anahtarı silmek "yok" demeli', () => {
    if (!helloVar()) return;
    expect(yardimci('anahtar-sil', AD())).toBe('yok');
  });

  it('anahtarın adı yalnız 32 küçük onaltılık karakter olabilir: başka bir anahtarın adı verilemez', () => {
    for (const ad of ['', 'ABCDEF0123456789ABCDEF0123456789', `${AD()}0`, '..\\..\\baska', `${AD().slice(2)}/x`]) {
      expect(yardimci('anahtar-ac', '0', ad, SARILI, 'Deneme'), ad).toBe('hata:Geçersiz anahtar adı.');
      expect(yardimci('anahtar-sil', ad), ad).toBe('hata:Geçersiz anahtar adı.');
    }
  });

  it('sarılı anahtar sıkı base64 olmalı ve sınırı aşmamalı', () => {
    for (const sarili of ['base64 değil!', 'QUJD=QUJD', 'QUJ', randomBytes(1100).toString('base64')]) {
      expect(yardimci('anahtar-ac', '0', AD(), sarili, 'Deneme'), sarili).toBe('hata:Geçersiz sarılı anahtar.');
    }
  });

  it('pencere numarası bozuksa ya da argüman eksikse kullanım hatasıyla çıkmalı, bir şey yazmamalı', () => {
    for (const args of [
      ['anahtar-olustur', 'pencere', 'Deneme'],
      ['anahtar-olustur', '0'],
      ['anahtar-ac', '12x', AD(), SARILI, 'Deneme'],
      ['anahtar-ac', '0', AD(), SARILI],
      ['anahtar-sil'],
    ]) {
      const sonuc = spawnSync(HELPER, args, { encoding: 'utf8', windowsHide: true, timeout: 30_000 });
      expect(sonuc.status, args.join(' ')).toBe(2);
      expect(sonuc.stdout, args.join(' ')).toBe('');
    }
  });
});
