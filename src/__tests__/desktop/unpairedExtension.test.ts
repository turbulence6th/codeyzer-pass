// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { UNPAIRED_REMEMBER_MS, UnpairedExtensionMark } from '../../../desktop/src/unpairedExtension';

const GUN = 24 * 60 * 60 * 1000;
const klasorler: string[] = [];

afterEach(() => {
  klasorler.splice(0).forEach((klasor) => rmSync(klasor, { recursive: true, force: true }));
});

function dosyaYolu(): string {
  const klasor = mkdtempSync(path.join(os.tmpdir(), 'codeyzer-eslesmemis-'));
  klasorler.push(klasor);
  return path.join(klasor, 'eklenti-eslesmemis.json');
}

/** Elle ilerletilen saat. */
function saat(baslangic = Date.UTC(2026, 11, 26)) {
  let simdi = baslangic;
  return { now: () => simdi, ilerlet: (ms: number) => (simdi += ms) };
}

describe('Bağlanmamış eklentinin izi (ARAYUZ_KURALLARI.md 5.14)', () => {
  it('dosya yokken görülmedi; kaydedilince görüldü ve yeniden açılışta da okunur', async () => {
    const dosya = dosyaYolu();
    const { now } = saat();
    const iz = new UnpairedExtensionMark(dosya, now);
    expect(await iz.seen()).toBe(false);
    await iz.record();
    expect(await iz.seen()).toBe(true);
    // Uygulama yeniden açıldı: bilgi diskten gelir
    expect(await new UnpairedExtensionMark(dosya, now).seen()).toBe(true);
  });

  it('dosyada yalnız son görülme anı durur: tarayıcı ya da eklenti kimliği yok; yalnız bu kullanıcıya açık', async () => {
    const dosya = dosyaYolu();
    const { now } = saat();
    await new UnpairedExtensionMark(dosya, now).record();
    expect(JSON.parse(readFileSync(dosya, 'utf8'))).toEqual({ seenAt: now() });
    if (process.platform !== 'win32') expect(statSync(dosya).mode & 0o777).toBe(0o600);
  });

  it('30 günden eski iz görülmedi sayılır', async () => {
    const dosya = dosyaYolu();
    const { now, ilerlet } = saat();
    await new UnpairedExtensionMark(dosya, now).record();
    ilerlet(UNPAIRED_REMEMBER_MS - 1);
    expect(await new UnpairedExtensionMark(dosya, now).seen()).toBe(true);
    ilerlet(1);
    expect(await new UnpairedExtensionMark(dosya, now).seen()).toBe(false);
    expect(UNPAIRED_REMEMBER_MS).toBe(30 * GUN);
  });

  it('çalışırken de 30 gün dolunca görülmedi sayılır', async () => {
    const { now, ilerlet } = saat();
    const iz = new UnpairedExtensionMark(dosyaYolu(), now);
    await iz.record();
    ilerlet(UNPAIRED_REMEMBER_MS);
    expect(await iz.seen()).toBe(false);
  });

  it('ileri tarihli iz (saat geri alındı ya da dosya bozuk) görülmedi sayılır', async () => {
    const dosya = dosyaYolu();
    const { now } = saat();
    writeFileSync(dosya, JSON.stringify({ seenAt: now() + GUN }));
    expect(await new UnpairedExtensionMark(dosya, now).seen()).toBe(false);
  });

  it.each([
    ['bozuk JSON', '{seenAt'],
    ['boş dosya', ''],
    ['dizi', '[1]'],
    ['null', 'null'],
    ['sayı olmayan an', JSON.stringify({ seenAt: 'dün' })],
    ['sonsuz', '{"seenAt": 1e400}'],
  ])('okunamayan dosya (%s) görülmedi sayılır, hata çıkmaz', async (_ad, icerik) => {
    const dosya = dosyaYolu();
    writeFileSync(dosya, icerik);
    expect(await new UnpairedExtensionMark(dosya, saat().now).seen()).toBe(false);
  });

  it('dosya yerine klasör varsa okuma, yazma ve silme hata çıkarmaz', async () => {
    const dosya = dosyaYolu();
    mkdirSync(dosya);
    const iz = new UnpairedExtensionMark(dosya, saat().now);
    expect(await iz.seen()).toBe(false);
    await expect(iz.record()).resolves.toBeUndefined();
    await expect(iz.clear()).resolves.toBeUndefined();
  });

  it('klasörü olmayan yol da hata çıkarmaz: bellekte görüldü sayılır', async () => {
    const dosya = path.join(dosyaYolu(), 'yok', 'eklenti-eslesmemis.json');
    const iz = new UnpairedExtensionMark(dosya, saat().now);
    await expect(iz.record()).resolves.toBeUndefined();
    expect(await iz.seen()).toBe(true);
  });

  it('silinince dosya gider; yeniden açılışta da görülmedi', async () => {
    const dosya = dosyaYolu();
    const { now } = saat();
    const iz = new UnpairedExtensionMark(dosya, now);
    await iz.record();
    await iz.clear();
    expect(await iz.seen()).toBe(false);
    expect(existsSync(dosya)).toBe(false);
    expect(await new UnpairedExtensionMark(dosya, now).seen()).toBe(false);
    // Dosya yokken silmek de sorun değil
    await expect(iz.clear()).resolves.toBeUndefined();
  });

  it('okunmadan silinen iz diskten geri gelmez', async () => {
    const dosya = dosyaYolu();
    const { now } = saat();
    await new UnpairedExtensionMark(dosya, now).record();
    const iz = new UnpairedExtensionMark(dosya, now);
    await iz.clear();
    expect(await iz.seen()).toBe(false);
  });

  it('her istekte yazılmaz: aynı gün içinde yeniden yazmaz, bir gün sonra anı tazeler', async () => {
    const dosya = dosyaYolu();
    const { now, ilerlet } = saat();
    const iz = new UnpairedExtensionMark(dosya, now);
    await iz.record();
    const ilk = now();
    ilerlet(GUN - 1);
    await iz.record();
    expect(JSON.parse(readFileSync(dosya, 'utf8'))).toEqual({ seenAt: ilk });
    ilerlet(1);
    await iz.record();
    expect(JSON.parse(readFileSync(dosya, 'utf8'))).toEqual({ seenAt: now() });
  });

  it('art arda kaydetme ve silme sırayla diske geçer: son iş kazanır', async () => {
    const dosya = dosyaYolu();
    const { now, ilerlet } = saat();
    const iz = new UnpairedExtensionMark(dosya, now);
    await Promise.all([iz.record(), iz.clear()]);
    expect(await new UnpairedExtensionMark(dosya, now).seen()).toBe(false);
    ilerlet(GUN);
    await Promise.all([iz.clear(), iz.record()]);
    expect(await new UnpairedExtensionMark(dosya, now).seen()).toBe(true);
  });

  it('dosyası verilmeyen iz yalnız bellekte durur', async () => {
    const iz = new UnpairedExtensionMark(undefined, saat().now);
    expect(await iz.seen()).toBe(false);
    await iz.record();
    expect(await iz.seen()).toBe(true);
    await iz.clear();
    expect(await iz.seen()).toBe(false);
  });
});
