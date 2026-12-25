// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Electron'un sahtesi: Touch ID penceresi açılmaz, sorulan metin kaydedilir. Yol, desktop/src/mac/touchId.ts'in çözdüğü paket.
const touch = vi.hoisted(() => ({ sorulan: [] as string[], reddet: false }));
vi.mock('../../../desktop/node_modules/electron/index.js', () => ({
  systemPreferences: {
    promptTouchID: async (reason: string) => {
      touch.sorulan.push(reason);
      if (touch.reddet) throw new Error('Canceled by user.');
    },
  },
}));

import { UserError } from '../../core/errors';
import { ENCLAVE_KEY_LOST, touchId, secureEnclaveBinding, type EnclaveNative, type EnclaveResult } from '../../../desktop/src/mac/touchId';
import { AuthCancelledError, AuthFailedError, AuthKeyLostError } from '../../../desktop/src/systemAuth';

/**
 * Yerel modülün güvenlik çipi işlerinin sahtesi (desktop/mac/oneriler/oneriler.mm): çipteki anahtarlar bellekte, sonucu
 * test belirler. Sistem sınıfı taklit edilmez; modülün Node'a verdiği arayüz budur.
 */
function sahteCip() {
  const durum = {
    kullanilabilir: true as boolean | 'hata',
    olusturma: { status: 'olusturuldu' } as Partial<EnclaveResult>,
    acma: undefined as Partial<EnclaveResult> | undefined,
    anahtarlar: new Map<string, { key: Buffer; wrapped: Buffer }>(),
    cagrilar: [] as string[],
    acmaMetni: [] as string[],
  };
  const native: EnclaveNative = {
    async enclaveAvailable() {
      durum.cagrilar.push('durum');
      if (durum.kullanilabilir === 'hata') throw new Error('modül yok');
      return durum.kullanilabilir;
    },
    async enclaveCreate(name) {
      durum.cagrilar.push(`olustur:${name}`);
      if (durum.olusturma.status !== 'olusturuldu') return { status: 'hata', ...durum.olusturma };
      const key = Buffer.alloc(32, 7);
      const wrapped = Buffer.alloc(97, 9);
      durum.anahtarlar.set(name, { key, wrapped });
      return { status: 'olusturuldu', key: Buffer.from(key), wrapped: Buffer.from(wrapped), ...durum.olusturma };
    },
    async enclaveOpen(name, wrapped, reason) {
      durum.cagrilar.push(`ac:${name}`);
      durum.acmaMetni.push(reason);
      if (durum.acma) return { status: 'hata', ...durum.acma };
      const stored = durum.anahtarlar.get(name);
      if (!stored) return { status: 'gecersiz' };
      if (!stored.wrapped.equals(wrapped)) return { status: 'hata', detail: 'CryptoTokenKit -3' };
      return { status: 'acildi', key: Buffer.from(stored.key) };
    },
    async enclaveRemove(name) {
      durum.cagrilar.push(`sil:${name}`);
      durum.anahtarlar.delete(name);
      return true;
    },
  };
  return { native, durum, baglama: secureEnclaveBinding(native) };
}

beforeEach(() => {
  touch.sorulan = [];
  touch.reddet = false;
});

describe("Mac: kasanın anahtarı güvenlik çipinde (inceleme bulgusu H10)", () => {
  it('oluşturulan anahtar yerel modülün verdiği anahtar ve sarılı hali olmalı; adı 32 onaltılık karakter', async () => {
    const { baglama, durum } = sahteCip();
    const bagli = await baglama.create();

    expect(bagli.name).toMatch(/^[0-9a-f]{32}$/);
    expect(durum.cagrilar).toEqual([`olustur:${bagli.name}`]);
    expect(bagli.key).toEqual(Buffer.alloc(32, 7));
    expect(bagli.wrapped).toEqual(Buffer.alloc(97, 9));
    // Her oluşturma yeni bir ad alır
    expect((await baglama.create()).name).not.toBe(bagli.name);
  });

  it('oluşturulamazsa sebebiyle söylenmeli; eksik sonucun anahtarı çipte kalmamalı', async () => {
    const { baglama, durum } = sahteCip();
    durum.olusturma = { status: 'hata', detail: 'NSOSStatusErrorDomain -34018' };
    const hata = await baglama.create().catch((error: unknown) => error);
    expect(hata).toBeInstanceOf(AuthFailedError);
    expect((hata as Error).message).toContain('-34018');

    // Yerel modül anahtarı oluşturdu ama sonuç eksik: anahtar silinir
    durum.olusturma = { status: 'olusturuldu', key: Buffer.alloc(16) };
    await expect(baglama.create()).rejects.toBeInstanceOf(AuthFailedError);
    const ad = durum.cagrilar.at(-2)?.replace('olustur:', '');
    expect(durum.cagrilar.at(-1)).toBe(`sil:${ad}`);
    expect(durum.anahtarlar.has(ad as string)).toBe(false);
  });

  it("açarken Touch ID penceresinin metni macOS'un cümlesine uymalı (ileti değil); anahtar açılmalı", async () => {
    const { baglama, durum } = sahteCip();
    const bagli = await baglama.create();

    const anahtar = await baglama.open(bagli.name, bagli.wrapped, 'Codeyzer Pass kasasının kilidini aç');
    expect(anahtar).toEqual(Buffer.alloc(32, 7));
    expect(durum.acmaMetni).toEqual(['kasanın kilidini açmak']);
  });

  it('vazgeçmek AuthCancelledError (arayüz sessiz), doğrulanamamak "Kimlik doğrulanamadı." olmalı', async () => {
    const { baglama, durum } = sahteCip();
    const bagli = await baglama.create();
    durum.acma = { status: 'iptal', detail: 'com.apple.LocalAuthentication -2' };
    const vazgecti = await baglama.open(bagli.name, bagli.wrapped, '').catch((error: unknown) => error);
    expect(vazgecti).toBeInstanceOf(AuthCancelledError);
    expect(vazgecti).toMatchObject({ code: 'dogrulama-iptal' });

    durum.acma = { status: 'basarisiz', detail: 'com.apple.LocalAuthentication -1' };
    const tutmadi = await baglama.open(bagli.name, bagli.wrapped, '').catch((error: unknown) => error);
    expect(tutmadi).toBeInstanceOf(UserError);
    expect((tutmadi as Error).message).toBe('Kimlik doğrulanamadı.');
    expect(tutmadi).not.toBeInstanceOf(AuthCancelledError);
    expect(tutmadi).not.toBeInstanceOf(AuthKeyLostError);
  });

  it("çipte anahtar yoksa (dosyalar başka bir Mac'ten geldi) kasa kayıp sayılmalı; ileti ne yapılacağını söylemeli", async () => {
    const { baglama, durum } = sahteCip();
    const bagli = await baglama.create();
    durum.anahtarlar.clear();

    const kayip = await baglama.open(bagli.name, bagli.wrapped, '').catch((error: unknown) => error);
    expect(kayip).toBeInstanceOf(AuthKeyLostError);
    expect(kayip).toMatchObject({ code: 'anahtar-kayip', message: ENCLAVE_KEY_LOST });
    expect(ENCLAVE_KEY_LOST).toContain('cihazdaki kasayı sil; sonra kasası açık başka bir cihazın varsa ondan yeniden bağlan');
    expect(ENCLAVE_KEY_LOST).toContain('şifreli yedekten geri yükle');
  });

  it('çip bu sürüme kapalıysa (anahtar zinciri yetkisiz uygulamaya da "yok" der) kasa kayıp sayılmamalı', async () => {
    const { baglama, durum } = sahteCip();
    const bagli = await baglama.create();
    durum.anahtarlar.clear();
    durum.kullanilabilir = false;

    const hata = await baglama.open(bagli.name, bagli.wrapped, '').catch((error: unknown) => error);
    expect(hata).toBeInstanceOf(AuthFailedError);
    expect(hata).not.toBeInstanceOf(AuthKeyLostError);
    expect((hata as Error).message).toContain('güvenlik çipine erişemiyor');
  });

  it('çipin başka hatası sebebiyle söylenmeli, kayıp sayılmamalı; geçersiz ad yerel modüle gitmemeli', async () => {
    const { baglama, durum } = sahteCip();
    const bagli = await baglama.create();

    const bozuk = await baglama.open(bagli.name, Buffer.alloc(97, 1), '').catch((error: unknown) => error);
    expect(bozuk).toBeInstanceOf(AuthFailedError);
    expect(bozuk).not.toBeInstanceOf(AuthKeyLostError);
    expect((bozuk as Error).message).toContain('CryptoTokenKit -3');

    durum.cagrilar = [];
    await expect(baglama.open('../x', bagli.wrapped, '')).rejects.toBeInstanceOf(AuthFailedError);
    await baglama.remove('../x');
    expect(durum.cagrilar).toEqual([]);
  });

  it('çipin durumu bir kez sorulmalı; yerel modül hata verirse kullanılamaz sayılmalı', async () => {
    const { baglama, durum } = sahteCip();
    expect(await baglama.available?.()).toBe(true);
    expect(await baglama.available?.()).toBe(true);
    expect(durum.cagrilar.filter((cagri) => cagri === 'durum')).toHaveLength(1);

    const bozuk = sahteCip();
    bozuk.durum.kullanilabilir = 'hata';
    expect(await bozuk.baglama.available?.()).toBe(false);
  });

  it('silme yerel modülün hatasını yutmalı (kullanılmayan anahtar çipte kalır, zararsız)', async () => {
    const { native, baglama } = sahteCip();
    const bagli = await baglama.create();
    native.enclaveRemove = async () => {
      throw new Error('silinemedi');
    };
    await expect(baglama.remove(bagli.name)).resolves.toBeUndefined();
  });
});

describe('Mac: kilit açarken Touch ID', () => {
  it("doğrulama macOS'un cümlesiyle sorulmalı, hep hazır olmalı; yerel modül yoksa çip bağlanmamalı", async () => {
    const mac = touchId();
    await mac.verify('Codeyzer Pass kasasının kilidini aç');

    expect(touch.sorulan).toEqual(['kasanın kilidini açmak']);
    expect(await mac.readiness()).toEqual({ ready: true });
    expect(mac.openSetup).toBeUndefined();
    expect(mac.binding).toBeUndefined();
    expect(touchId(sahteCip().native).binding).toBeDefined();
  });

  it('Touch ID reddedilirse hata yükselmeli', async () => {
    touch.reddet = true;
    await expect(touchId().verify('')).rejects.toThrow('Canceled by user.');
  });
});
