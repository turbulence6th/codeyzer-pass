// @vitest-environment node
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Electron'un sahtesi: Touch ID'nin olup olmadığını ve doğrulamanın sonucunu test belirler; gerçek pencere hiç açılmaz.
// Yol, desktop/src/secrets.ts'in çözdüğü paket (kökte electron yok; sadece masaüstü paketinde).
const sahte = vi.hoisted(() => ({
  touchId: true,
  reddet: false,
  sorulan: [] as string[],
  anahtarlik: 'keychain',
  /** safeStorage'ın o anki anahtarı: değişince (anahtar zinciri, DPAPI ya da anahtarlık sıfırlandı) eski dosyalar açılmaz. */
  anahtar: 'ilk',
  /** Depo kullanılabilir mi (anahtar zincirine erişim reddedilince, anahtarlık kilitliyken değil). */
  depo: true,
  /** Yanlış anahtarla açılan dosya: çoğu zaman hata, bazen (doğrulamasız CBC'nin dolgusu tuttu) rastgele baytlar. */
  yanlisAnahtar: 'hata' as 'hata' | 'cop',
}));
/**
 * Sistemin doğrulamasının sahtesi (Windows'ta Windows Hello, Linux'ta polkit): sonuç testin elinde, yardımcı program ya
 * da pkcheck çalışmaz.
 */
const sistem = vi.hoisted(() => ({ sonuc: 'dogrulandi' as 'dogrulandi' | 'iptal' | 'kurulu-degil', sorulan: [] as string[] }));
/** Açılan sistem ayarları. */
const acilan = vi.hoisted(() => [] as string[]);

vi.mock('../../../desktop/node_modules/electron/index.js', () => ({
  // Değer o anki anahtarla mühürlenir; Chromium bulamadığı ya da açamadığı anahtarın yerine yenisini oluşturur
  safeStorage: {
    isAsyncEncryptionAvailable: async () => sahte.depo,
    getSelectedStorageBackend: () => sahte.anahtarlik,
    encryptStringAsync: async (value: string) => Buffer.from(`muhurlu:${sahte.anahtar}:${value}`),
    decryptStringAsync: async (sealed: Buffer) => {
      const [, anahtar, ...deger] = sealed.toString().split(':');
      if (!sahte.depo) throw new Error('Error while decrypting the ciphertext provided to safeStorage.decryptStringAsync. Decryption is not available.');
      if (anahtar === sahte.anahtar) return { shouldReEncrypt: false, result: deger.join(':') };
      if (sahte.yanlisAnahtar === 'cop') return { shouldReEncrypt: false, result: '\uFFFD\u0007k\uFFFD' };
      throw new Error('Error while decrypting the ciphertext provided to safeStorage.decryptStringAsync.');
    },
  },
  systemPreferences: {
    canPromptTouchID: () => sahte.touchId,
    promptTouchID: async (reason: string) => {
      sahte.sorulan.push(reason);
      if (sahte.reddet) throw new Error('Canceled by user.');
    },
  },
}));

import { UserError } from '../../core/errors';
import { isBound, type BoundKey, type KeyBinding } from '../../../desktop/src/boundSecret';
import { touchId } from '../../../desktop/src/mac/touchId';
import { SecretVault } from '../../../desktop/src/secrets';
import { AuthFailedError, AuthKeyLostError, AuthUnavailableError, type SystemAuth } from '../../../desktop/src/systemAuth';
import type { MsgId } from '../../i18n';

const platform = Object.getOwnPropertyDescriptor(process, 'platform') as PropertyDescriptor;
const klasorler: string[] = [];

/** Doğrulamanın pencere açmadan sorulan durumu (Windows Hello'nun hello-durum'u, polkit kuralı kurulu mu). */
const kurulum = vi.hoisted(() => ({ hazir: { ready: true } as { ready: boolean; message?: string; setupAction?: string } }));

const sistemDogrulamasi: SystemAuth = {
  async verify(message) {
    sistem.sorulan.push(message);
    if (sistem.sonuc === 'kurulu-degil') throw new AuthUnavailableError('Doğrulama kurulu değil.' as MsgId);
    if (sistem.sonuc === 'iptal') throw new Error('Kimlik doğrulanamadı.');
  },
  readiness: async () => kurulum.hazir,
  openSetup: async () => {
    acilan.push('kurulum');
  },
};

/**
 * main.ts gibi: Windows'ta ve Linux'ta sistemin doğrulaması verilir; macOS'ta Touch ID (mac/touchId.ts), burada güvenlik
 * çipi olmadan (yerel modül yok: çipsiz Mac ya da önceki derleme).
 */
function kasa(isletim: NodeJS.Platform = 'darwin', yardimci = true) {
  Object.defineProperty(process, 'platform', { ...platform, value: isletim });
  const klasor = mkdtempSync(path.join(os.tmpdir(), 'codeyzer-sirlar-'));
  klasorler.push(klasor);
  const systemAuth = !yardimci ? undefined : isletim === 'darwin' ? touchId() : sistemDogrulamasi;
  return new SecretVault(klasor, { systemAuth });
}

beforeEach(() => {
  Object.assign(sahte, { touchId: true, reddet: false, sorulan: [], anahtarlik: 'keychain', anahtar: 'ilk', depo: true, yanlisAnahtar: 'hata' });
  Object.assign(sistem, { sonuc: 'dogrulandi', sorulan: [] });
  kurulum.hazir = { ready: true };
  acilan.splice(0);
});

afterEach(() => {
  Object.defineProperty(process, 'platform', platform);
  klasorler.splice(0).forEach((klasor) => rmSync(klasor, { recursive: true, force: true }));
});

describe('Masaüstü sırları: yedekten dışlama (inceleme bulgusu H10)', () => {
  it('anahtarların klasörü her yazmada ve açılışta yedekten dışlanmalı; klasör yoksa açılışta bir şey yapılmamalı', async () => {
    Object.defineProperty(process, 'platform', { ...platform, value: 'darwin' });
    const ust = mkdtempSync(path.join(os.tmpdir(), 'codeyzer-sirlar-'));
    klasorler.push(ust);
    const klasor = path.join(ust, 'anahtarlar');
    const dislanan: string[] = [];
    const sirlar = new SecretVault(klasor, { excludeFromBackup: (dizin) => void dislanan.push(dizin) });

    await sirlar.protect();
    expect(dislanan).toEqual([]);
    await sirlar.save('codeyzer.ag-sirlari', 'ag');
    expect(dislanan).toEqual([klasor]);

    // Önceki sürümün oluşturduğu klasör: açılışta dışlanır
    const acilista: string[] = [];
    await new SecretVault(klasor, { excludeFromBackup: (dizin) => void acilista.push(dizin) }).protect();
    expect(acilista).toEqual([klasor]);
  });

  it('klasör dışlanamazsa sır yine yazılmalı ve okunmalı', async () => {
    Object.defineProperty(process, 'platform', { ...platform, value: 'darwin' });
    const klasor = mkdtempSync(path.join(os.tmpdir(), 'codeyzer-sirlar-'));
    klasorler.push(klasor);
    const hata = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const sirlar = new SecretVault(klasor, {
      excludeFromBackup: () => {
        throw new Error('Yerel modül yok.');
      },
    });

    await sirlar.save('codeyzer.ag-sirlari', 'ag');
    await sirlar.protect();

    expect(await sirlar.load('codeyzer.ag-sirlari', { prompt: false })).toBe('ag');
    expect(hata).toHaveBeenCalledTimes(2);
    hata.mockRestore();
  });
});

describe('Masaüstü sırları: kilit açarken kullanıcı doğrulaması', () => {
  it("Mac: Touch ID olsa da olmasa da (kapak kapalı, saat yakında) yöntem sistemin penceresi; doğrulama her zaman sorulmalı", async () => {
    for (const touchId of [true, false]) {
      sahte.touchId = touchId;
      sahte.sorulan = [];
      const sirlar = kasa();
      await sirlar.save('codeyzer.anahtarlar', 'gizli');

      expect(sirlar.unlockMethod()).toBe('system');
      expect(await sirlar.load('codeyzer.anahtarlar')).toBe('gizli');
      expect(sahte.sorulan).toHaveLength(1);
    }
  });

  it('doğrulama reddedilir ya da iptal edilirse anahtar verilmemeli', async () => {
    sahte.touchId = false;
    const sirlar = kasa();
    await sirlar.save('codeyzer.anahtarlar', 'gizli');
    sahte.reddet = true;

    await expect(sirlar.load('codeyzer.anahtarlar')).rejects.toThrow('Kimlik doğrulanamadı.');
    // İleti kullanıcı içindir: köprüden geçip olduğu gibi gösterilir (inceleme bulgusu A7)
    await expect(sirlar.load('codeyzer.anahtarlar')).rejects.toBeInstanceOf(UserError);
  });

  it('ağ sırları kasa kilitliyken de sorulmadan okunmalı', async () => {
    const sirlar = kasa();
    await sirlar.save('codeyzer.ag-sirlari', 'ag');

    expect(await sirlar.load('codeyzer.ag-sirlari', { prompt: false })).toBe('ag');
    expect(sahte.sorulan).toHaveLength(0);
  });

  it('Windows: kilit açarken Windows Hello sorulmalı; ağ sırları sorulmadan okunmalı', async () => {
    const sirlar = kasa('win32');
    await sirlar.save('codeyzer.anahtarlar', 'gizli');
    await sirlar.save('codeyzer.ag-sirlari', 'ag');

    expect(sirlar.unlockMethod()).toBe('system');
    expect(await sirlar.load('codeyzer.anahtarlar')).toBe('gizli');
    expect(sistem.sorulan).toEqual(['Codeyzer Pass kasasının kilidini aç']);
    expect(await sirlar.load('codeyzer.ag-sirlari', { prompt: false })).toBe('ag');
    expect(sistem.sorulan).toHaveLength(1);
    expect(sahte.sorulan).toHaveLength(0);
  });

  it('Windows: iptal edilirse anahtar verilmemeli; Windows Hello kurulu değilse ne yapılacağı söylenmeli', async () => {
    const sirlar = kasa('win32');
    await sirlar.save('codeyzer.anahtarlar', 'gizli');

    sistem.sonuc = 'iptal';
    await expect(sirlar.load('codeyzer.anahtarlar')).rejects.toThrow('Kimlik doğrulanamadı.');
    await expect(sirlar.load('codeyzer.anahtarlar')).rejects.toBeInstanceOf(UserError);
    sistem.sonuc = 'kurulu-degil';
    await expect(sirlar.load('codeyzer.anahtarlar')).rejects.toThrow('Doğrulama kurulu değil.');
    await expect(sirlar.load('codeyzer.anahtarlar')).rejects.toBeInstanceOf(UserError);
  });

  it('Windows: yardımcı program yoksa kasa doğrulamasız açılmamalı', async () => {
    const sirlar = kasa('win32', false);
    await sirlar.save('codeyzer.anahtarlar', 'gizli');

    await expect(sirlar.load('codeyzer.anahtarlar')).rejects.toThrow('Kimlik doğrulanamadı.');
  });

  it('Windows ve Linux: doğrulama kurulu değilse kasa kurulmadan söylenmeli ve sistemin ayarı açılabilmeli', async () => {
    for (const isletim of ['win32', 'linux'] as const) {
      kurulum.hazir = { ready: true };
      acilan.splice(0);
      const sirlar = kasa(isletim);
      expect(await sirlar.unlockReadiness()).toEqual({ ready: true });
      kurulum.hazir = { ready: false, message: 'Kurulunca açılır.', setupAction: 'Kur' };
      expect(await sirlar.unlockReadiness()).toEqual(kurulum.hazir);
      await sirlar.openUnlockSetup();
      expect(acilan).toEqual(['kurulum']);
    }
    // Durumu sormak doğrulama penceresi açmaz
    expect(sistem.sorulan).toHaveLength(0);
  });

  it('Mac: kilidi açacak doğrulama hep hazır, açılacak ayar yok', async () => {
    kurulum.hazir = { ready: false };
    const sirlar = kasa('darwin');
    expect(await sirlar.unlockReadiness()).toEqual({ ready: true });
    await sirlar.openUnlockSetup();
    expect(acilan).toEqual([]);
    expect(sahte.sorulan).toHaveLength(0);
  });

  it('Linux: kilit açarken sistemin doğrulaması (polkit) sorulmalı; reddedilirse anahtar verilmemeli; ağ sırları sorulmadan okunmalı', async () => {
    const sirlar = kasa('linux');
    await sirlar.save('codeyzer.anahtarlar', 'gizli');
    await sirlar.save('codeyzer.ag-sirlari', 'ag');

    expect(sirlar.unlockMethod()).toBe('system');
    expect(await sirlar.load('codeyzer.anahtarlar')).toBe('gizli');
    expect(sistem.sorulan).toHaveLength(1);
    expect(await sirlar.load('codeyzer.ag-sirlari', { prompt: false })).toBe('ag');
    expect(sistem.sorulan).toHaveLength(1);
    expect(sahte.sorulan).toHaveLength(0);

    sistem.sonuc = 'iptal';
    await expect(sirlar.load('codeyzer.anahtarlar')).rejects.toThrow('Kimlik doğrulanamadı.');
    sistem.sonuc = 'kurulu-degil';
    await expect(sirlar.load('codeyzer.anahtarlar')).rejects.toThrow('Doğrulama kurulu değil.');
  });

  it('Linux: sistemin doğrulaması verilmediyse kasa doğrulamasız açılmamalı', async () => {
    const sirlar = kasa('linux', false);
    await sirlar.save('codeyzer.anahtarlar', 'gizli');

    await expect(sirlar.load('codeyzer.anahtarlar')).rejects.toThrow('Kimlik doğrulanamadı.');
  });

  it('Linux: anahtarlık yoksa (safeStorage sabit anahtara düştü) kasa kurulmadan söylenmeli ve sır yazılmamalı', async () => {
    sahte.anahtarlik = 'basic_text';
    const sirlar = kasa('linux');

    const hazir = await sirlar.unlockReadiness();
    expect(hazir).toMatchObject({ ready: false, message: expect.stringMatching(/anahtarlık yok/) });
    expect(hazir.setupAction).toBeUndefined();
    await expect(sirlar.save('codeyzer.anahtarlar', 'gizli')).rejects.toThrow('şifreleme deposu kullanılamıyor');
    await expect(sirlar.save('codeyzer.anahtarlar', 'gizli')).rejects.toBeInstanceOf(UserError);

    // Anahtarlık varken (GNOME Anahtarlığı, KWallet) hazır
    for (const anahtarlik of ['gnome_libsecret', 'kwallet6']) {
      sahte.anahtarlik = anahtarlik;
      expect(await sirlar.unlockReadiness(), anahtarlik).toEqual({ ready: true });
    }
  });
});

/**
 * Windows Hello'nun TPM'deki anahtarının sahtesi (windowsHello.ts › binding): anahtarlar bellekte, açmak "doğrulama
 * ister" ve sonucu test belirler. Oluşturma da iptal edilebilir (sistem oluştururken sorabilir).
 */
function sahteBaglama() {
  const anahtarlar = new Map<string, { key: Buffer; wrapped: Buffer }>();
  const durum = {
    sonuc: 'dogrulandi' as 'dogrulandi' | 'iptal',
    olusturma: 'olur' as 'olur' | 'iptal',
    sorulan: [] as string[],
    olusturulan: 0,
  };
  const baglama: KeyBinding = {
    async create() {
      if (durum.olusturma === 'iptal') throw new UserError('Kimlik doğrulanamadı.');
      durum.olusturulan++;
      const bound: BoundKey = { name: randomBytes(16).toString('hex'), key: randomBytes(32), wrapped: randomBytes(256) };
      anahtarlar.set(bound.name, { key: Buffer.from(bound.key), wrapped: Buffer.from(bound.wrapped) });
      return bound;
    },
    async open(name, wrapped, message) {
      durum.sorulan.push(message);
      if (durum.sonuc === 'iptal') throw new UserError('Kimlik doğrulanamadı.');
      const kayit = anahtarlar.get(name);
      if (!kayit || !kayit.wrapped.equals(wrapped)) throw new AuthKeyLostError('Anahtar silinmiş: kasa bu bilgisayarda açılamaz.' as MsgId);
      return Buffer.from(kayit.key);
    },
    async remove(name) {
      anahtarlar.delete(name);
    },
  };
  return { baglama, anahtarlar, durum };
}

/** main.ts gibi Windows'ta: sistemin doğrulaması anahtarı da bağlar. Dosyanın safeStorage'dan çıkan içeriği okunabilir. */
function bagliKasa(sahtesi = sahteBaglama()) {
  Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
  const klasor = mkdtempSync(path.join(os.tmpdir(), 'codeyzer-sirlar-'));
  klasorler.push(klasor);
  const sirlar = new SecretVault(klasor, { systemAuth: { ...sistemDogrulamasi, binding: sahtesi.baglama } });
  /** DPAPI'yi açabilen (aynı kullanıcının) bir programın dosyada göreceği. */
  const dosyada = (ad: string) => readFileSync(path.join(klasor, `${ad}.sir`)).toString().replace(/^muhurlu:[^:]*:/, '');
  /** Önceki sürüm: sır yalnız safeStorage'la yazılıyordu. */
  const oncekiSurum = () => new SecretVault(klasor, { systemAuth: sistemDogrulamasi });
  return { sirlar, klasor, dosyada, oncekiSurum, ...sahtesi };
}

describe("Windows: kasanın anahtarı Windows Hello'ya bağlı (inceleme bulgusu G2)", () => {
  it("kasa anahtarları bağlı yazılmalı: DPAPI'yi açan program sırrı göremez; açmayı bağlı anahtar sorar", async () => {
    const { sirlar, dosyada, durum } = bagliKasa();
    await sirlar.save('codeyzer.anahtarlar', 'gizli-anahtarlar');

    expect(dosyada('codeyzer.anahtarlar')).not.toContain('gizli-anahtarlar');
    expect(isBound(dosyada('codeyzer.anahtarlar'))).toBe(true);
    expect(durum.olusturulan).toBe(1);
    expect(await sirlar.load('codeyzer.anahtarlar')).toBe('gizli-anahtarlar');
    // Doğrulamayı bağlı anahtarın kendisi sorar: ayrıca bir onay penceresi açılmaz
    expect(durum.sorulan).toEqual(['Codeyzer Pass kasasının kilidini aç']);
    expect(sistem.sorulan).toEqual([]);
  });

  it('ağ sırları bağlanmamalı: kasa kilitliyken sorulmadan okunur, bağlı anahtar oluşturulmaz', async () => {
    const { sirlar, dosyada, durum } = bagliKasa();
    await sirlar.save('codeyzer.ag-sirlari', 'ag');

    expect(dosyada('codeyzer.ag-sirlari')).toBe('ag');
    expect(await sirlar.load('codeyzer.ag-sirlari', { prompt: false })).toBe('ag');
    expect(durum.olusturulan).toBe(0);
    expect(durum.sorulan).toEqual([]);
    expect(sistem.sorulan).toEqual([]);
  });

  it('bağlı sır doğrulamasız okunamamalı', async () => {
    const { sirlar, durum } = bagliKasa();
    await sirlar.save('codeyzer.anahtarlar', 'gizli');

    await expect(sirlar.load('codeyzer.anahtarlar', { prompt: false })).rejects.toThrow('doğrulamasız okunamaz');
    expect(durum.sorulan).toEqual([]);
  });

  it('iptal edilirse ya da bağlı anahtar silinmişse sır verilmemeli; sebep kullanıcıya söylenmeli', async () => {
    const { sirlar, durum, anahtarlar } = bagliKasa();
    await sirlar.save('codeyzer.anahtarlar', 'gizli');

    durum.sonuc = 'iptal';
    await expect(sirlar.load('codeyzer.anahtarlar')).rejects.toThrow('Kimlik doğrulanamadı.');
    await expect(sirlar.load('codeyzer.anahtarlar')).rejects.toBeInstanceOf(UserError);
    // PIN kaldırıldı: Windows Hello'nun anahtarları gitti
    durum.sonuc = 'dogrulandi';
    anahtarlar.clear();
    const kayip = await sirlar.load('codeyzer.anahtarlar').catch((error: unknown) => error);
    expect(kayip).toBeInstanceOf(AuthKeyLostError);
    expect(kayip).toMatchObject({ code: 'anahtar-kayip' });
  });

  it('bağlı sırrı açacak doğrulama yoksa açılmamalı', async () => {
    const { sirlar, klasor } = bagliKasa();
    await sirlar.save('codeyzer.anahtarlar', 'gizli');

    const baglamasiz = new SecretVault(klasor, { systemAuth: sistemDogrulamasi });
    await expect(baglamasiz.load('codeyzer.anahtarlar')).rejects.toBeInstanceOf(AuthFailedError);
    expect(sistem.sorulan).toEqual([]);
  });

  it('önceki sürümün kasası ilk kilit açılışında bağlı anahtara taşınmalı: önce doğrulanır, sonra yeniden yazılır', async () => {
    const { sirlar, dosyada, oncekiSurum, durum } = bagliKasa();
    await oncekiSurum().save('codeyzer.anahtarlar', 'gizli');
    expect(dosyada('codeyzer.anahtarlar')).toBe('gizli');

    expect(await sirlar.load('codeyzer.anahtarlar')).toBe('gizli');
    expect(sistem.sorulan).toEqual(['Codeyzer Pass kasasının kilidini aç']);
    expect(isBound(dosyada('codeyzer.anahtarlar'))).toBe(true);
    expect(dosyada('codeyzer.anahtarlar')).not.toContain('gizli');
    expect(durum.olusturulan).toBe(1);

    // Sonraki açılışı bağlı anahtar sorar
    sistem.sorulan = [];
    expect(await sirlar.load('codeyzer.anahtarlar')).toBe('gizli');
    expect(sistem.sorulan).toEqual([]);
    expect(durum.sorulan).toHaveLength(1);
  });

  it('taşınamazsa (oluşturma iptal) kasa yine açılmalı, eski dosya kalmalı ve sonraki açılışta yeniden denenmeli', async () => {
    const { sirlar, dosyada, oncekiSurum, durum } = bagliKasa();
    await oncekiSurum().save('codeyzer.anahtarlar', 'gizli');

    durum.olusturma = 'iptal';
    expect(await sirlar.load('codeyzer.anahtarlar')).toBe('gizli');
    expect(dosyada('codeyzer.anahtarlar')).toBe('gizli');

    durum.olusturma = 'olur';
    expect(await sirlar.load('codeyzer.anahtarlar')).toBe('gizli');
    expect(isBound(dosyada('codeyzer.anahtarlar'))).toBe(true);
  });

  it('önceki sürümün kasasında doğrulama reddedilirse sır verilmemeli ve taşınmamalı', async () => {
    const { sirlar, dosyada, oncekiSurum, durum } = bagliKasa();
    await oncekiSurum().save('codeyzer.anahtarlar', 'gizli');

    sistem.sonuc = 'iptal';
    await expect(sirlar.load('codeyzer.anahtarlar')).rejects.toThrow('Kimlik doğrulanamadı.');
    expect(dosyada('codeyzer.anahtarlar')).toBe('gizli');
    expect(durum.olusturulan).toBe(0);
  });

  it('bağlı anahtar oluşturulamazsa (iptal) sır yazılmamalı', async () => {
    const { sirlar, klasor, durum } = bagliKasa();

    durum.olusturma = 'iptal';
    await expect(sirlar.save('codeyzer.anahtarlar', 'gizli')).rejects.toThrow('Kimlik doğrulanamadı.');
    expect(existsSync(path.join(klasor, 'codeyzer.anahtarlar.sir'))).toBe(false);
    expect(readdirSync(klasor)).toEqual([]);
  });

  it('üstüne yazılınca eski bağlı anahtar, kasa silinince bağlı anahtar da silinmeli', async () => {
    const { sirlar, anahtarlar } = bagliKasa();
    await sirlar.save('codeyzer.anahtarlar', 'bir');
    await sirlar.save('codeyzer.anahtarlar', 'iki');

    expect(anahtarlar.size).toBe(1);
    expect(await sirlar.load('codeyzer.anahtarlar')).toBe('iki');
    await sirlar.remove('codeyzer.anahtarlar');
    expect(anahtarlar.size).toBe(0);
    expect(await sirlar.load('codeyzer.anahtarlar')).toBeNull();
  });
});

/**
 * main.ts gibi Mac'te: Touch ID ve güvenlik çipinin sahtesi (mac/touchId.ts › secureEnclaveBinding). Çip kullanılamıyorsa
 * (çipsiz Mac, profilsiz geliştirme sürümü) available false döner.
 */
function cipliKasa(kullanilabilir = true) {
  Object.defineProperty(process, 'platform', { ...platform, value: 'darwin' });
  const klasor = mkdtempSync(path.join(os.tmpdir(), 'codeyzer-sirlar-'));
  klasorler.push(klasor);
  const sahtesi = sahteBaglama();
  const baglama: KeyBinding = { ...sahtesi.baglama, available: async () => kullanilabilir };
  const sirlar = new SecretVault(klasor, { systemAuth: { ...touchId(), binding: baglama } });
  /** Giriş anahtar zincirini açabilen birinin (ya da kopyasının) dosyada göreceği. */
  const dosyada = (ad: string) => readFileSync(path.join(klasor, `${ad}.sir`)).toString().replace(/^muhurlu:[^:]*:/, '');
  /** Önceki sürüm: Mac'te sır yalnız safeStorage'la yazılıyordu. */
  const oncekiSurum = () => new SecretVault(klasor, { systemAuth: touchId() });
  return { sirlar, dosyada, oncekiSurum, ...sahtesi };
}

describe("Mac: kasanın anahtarı güvenlik çipine bağlı (inceleme bulgusu H10)", () => {
  it('çip kullanılabiliyorsa kasa anahtarları bağlı yazılmalı; açmayı çipin anahtarı sorar, Touch ID kapısı ayrıca açılmaz', async () => {
    const { sirlar, dosyada, durum } = cipliKasa();
    await sirlar.save('codeyzer.anahtarlar', 'gizli');
    await sirlar.save('codeyzer.ag-sirlari', 'ag');

    expect(isBound(dosyada('codeyzer.anahtarlar'))).toBe(true);
    expect(dosyada('codeyzer.anahtarlar')).not.toContain('gizli');
    // Ağ sırları kasa kilitliyken sorulmadan okunur: bağlanmaz
    expect(dosyada('codeyzer.ag-sirlari')).toBe('ag');
    expect(await sirlar.load('codeyzer.anahtarlar')).toBe('gizli');
    expect(durum.sorulan).toHaveLength(1);
    expect(sahte.sorulan).toEqual([]);
  });

  it('çip kullanılamıyorsa (çipsiz Mac, profilsiz geliştirme sürümü) kasa önceki gibi yazılmalı ve Touch ID ile açılmalı', async () => {
    const { sirlar, dosyada, durum } = cipliKasa(false);
    await sirlar.save('codeyzer.anahtarlar', 'gizli');

    expect(dosyada('codeyzer.anahtarlar')).toBe('gizli');
    expect(await sirlar.load('codeyzer.anahtarlar')).toBe('gizli');
    expect(sahte.sorulan).toEqual(['kasanın kilidini açmak']);
    // Açılışta da taşınmaz
    expect(dosyada('codeyzer.anahtarlar')).toBe('gizli');
    expect(durum.olusturulan).toBe(0);
  });

  it('önceki sürümün kasası ilk kilit açılışında çipe taşınmalı: Touch ID bir kez sorulur, sonraki açılışı çipin anahtarı sorar', async () => {
    const { sirlar, dosyada, oncekiSurum, durum } = cipliKasa();
    await oncekiSurum().save('codeyzer.anahtarlar', 'gizli');
    expect(dosyada('codeyzer.anahtarlar')).toBe('gizli');

    expect(await sirlar.load('codeyzer.anahtarlar')).toBe('gizli');
    expect(sahte.sorulan).toEqual(['kasanın kilidini açmak']);
    expect(isBound(dosyada('codeyzer.anahtarlar'))).toBe(true);
    expect(durum.olusturulan).toBe(1);

    sahte.sorulan = [];
    expect(await sirlar.load('codeyzer.anahtarlar')).toBe('gizli');
    expect(sahte.sorulan).toEqual([]);
    expect(durum.sorulan).toHaveLength(1);
  });

  it("başka bir Mac'e kopyalanan kasa (dosyalar ve anahtar zinciri geldi, çipin anahtarı gelmedi) kayıp sayılmalı", async () => {
    const { sirlar, anahtarlar } = cipliKasa();
    await sirlar.save('codeyzer.anahtarlar', 'gizli');
    anahtarlar.clear();

    const kayip = await sirlar.load('codeyzer.anahtarlar').catch((error: unknown) => error);
    expect(kayip).toBeInstanceOf(AuthKeyLostError);
    expect(sahte.sorulan).toEqual([]);
  });
});

/**
 * safeStorage'ın anahtarı değişti: Chromium anahtarı bulamayınca ya da açamayınca yenisini oluşturur (macOS'ta giriş parolası
 * sıfırlanınca açılan yeni anahtar zinciri, Windows'ta sıfırlanan hesabın parolasıyla açılmayan DPAPI, Linux'ta sıfırlanan ya da
 * başka masaüstünün anahtarlığı). Eski dosyalar bu cihazda bir daha açılmaz: kilit ekranı kaybolan anahtarın kartını gösterir.
 */
describe("safeStorage'ın anahtarı değişince kasa kayıp sayılmalı", () => {
  async function kayipHatasi(sirlar: SecretVault, ad = 'codeyzer.anahtarlar', secenek?: { prompt?: boolean }) {
    const hata = await sirlar.load(ad, secenek).catch((error: unknown) => error);
    expect(hata, ad).toBeInstanceOf(AuthKeyLostError);
    expect(hata).toMatchObject({ code: 'anahtar-kayip' });
    return (hata as AuthKeyLostError).message;
  }

  it("Mac: anahtar zincirindeki anahtar değiştiyse kayıp sayılmalı, Touch ID sorulmadan; ileti ne olduğunu ve ne yapılacağını söylemeli", async () => {
    const sirlar = kasa('darwin');
    await sirlar.save('codeyzer.anahtarlar', 'gizli');
    // Giriş parolası sıfırlandı, macOS yeni anahtar zinciri açtı: Chromium yeni anahtar oluşturdu
    sahte.anahtar = 'yeni-anahtar-zinciri';

    const ileti = await kayipHatasi(sirlar);
    expect(ileti).toContain('anahtar zinciri');
    expect(ileti).toContain('giriş parolası');
    expect(ileti).toContain('cihazdaki kasayı sil; sonra kasası açık başka bir cihazın varsa ondan yeniden bağlan');
    expect(ileti).toContain('şifreli yedekten geri yükle');
    expect(sahte.sorulan).toHaveLength(0);
  });

  it("Windows: DPAPI'nin anahtarı değiştiyse (hesabın parolası sıfırlandı) bağlı sır da önceki sürümün sırrı da kayıp sayılmalı; Windows Hello sorulmadan", async () => {
    const { sirlar, oncekiSurum, durum } = bagliKasa();
    await sirlar.save('codeyzer.anahtarlar', 'gizli');
    await oncekiSurum().save('codeyzer.eski-anahtarlar', 'eski');
    sahte.anahtar = 'yeni-dpapi';

    for (const ad of ['codeyzer.anahtarlar', 'codeyzer.eski-anahtarlar']) {
      const ileti = await kayipHatasi(sirlar, ad);
      expect(ileti).toContain('Windows hesab');
      expect(ileti).toContain('cihazdaki kasayı sil; sonra kasası açık başka bir cihazın varsa ondan yeniden bağlan');
    }
    expect(durum.sorulan).toEqual([]);
    expect(sistem.sorulan).toEqual([]);
  });

  it('Linux: anahtarlıktaki anahtar değiştiyse kayıp sayılmalı; ileti başka masaüstünün anahtarlığını da söylemeli (o masaüstünde açılır)', async () => {
    sahte.anahtarlik = 'gnome_libsecret';
    const sirlar = kasa('linux');
    await sirlar.save('codeyzer.anahtarlar', 'gizli');
    // Kasa GNOME'da kuruldu, şimdi KDE'de açılıyor: Chromium KWallet'te yeni anahtar oluşturdu
    sahte.anahtarlik = 'kwallet6';
    sahte.anahtar = 'kwallet';

    const ileti = await kayipHatasi(sirlar);
    expect(ileti).toContain('GNOME');
    expect(ileti).toContain('KWallet');
    expect(ileti).toContain('cihazdaki kasayı sil; sonra kasası açık başka bir cihazın varsa ondan yeniden bağlan');
    expect(sistem.sorulan).toHaveLength(0);
  });

  it('ağ sırları da aynı anahtarla şifreli: sorulmadan okunurken de kayıp sayılmalı', async () => {
    const sirlar = kasa('darwin');
    await sirlar.save('codeyzer.ag-sirlari', 'ag');
    sahte.anahtar = 'yeni';

    await kayipHatasi(sirlar, 'codeyzer.ag-sirlari', { prompt: false });
    expect(sahte.sorulan).toHaveLength(0);
  });

  it('yanlış anahtarla çözülen rastgele içerik de kayıp sayılmalı (doğrulamasız şifrelemede dolgu bazen tutar)', async () => {
    const sirlar = kasa('darwin');
    await sirlar.save('codeyzer.anahtarlar', 'gizli');
    sahte.anahtar = 'yeni';
    sahte.yanlisAnahtar = 'cop';

    await kayipHatasi(sirlar);
    expect(sahte.sorulan).toHaveLength(0);

    // Doğru anahtarla açılan sırda U+FFFD olabilir (eşin adı): geçerli JSON kayıp sayılmaz
    sahte.yanlisAnahtar = 'hata';
    const ag = JSON.stringify({ peers: [{ name: 'Eski\uFFFDtablet' }] });
    await sirlar.save('codeyzer.ag-sirlari', ag);
    expect(await sirlar.load('codeyzer.ag-sirlari', { prompt: false })).toBe(ag);
  });

  it('deponun kendisi kullanılamıyorsa (anahtar zincirine erişim reddedildi, anahtarlık kilitli ya da yok) kayıp sayılmamalı', async () => {
    const mac = kasa('darwin');
    await mac.save('codeyzer.anahtarlar', 'gizli');
    sahte.depo = false;
    const reddedildi = await mac.load('codeyzer.anahtarlar').catch((error: unknown) => error);
    expect(reddedildi).toBeInstanceOf(Error);
    expect(reddedildi).not.toBeInstanceOf(AuthKeyLostError);
    // Erişim verilince açılır: anahtar kaybolmamıştı
    sahte.depo = true;
    expect(await mac.load('codeyzer.anahtarlar')).toBe('gizli');

    // Linux'ta anahtarlık yokken safeStorage sabit anahtara düşer: anahtarlıktaki anahtar açılmaz ama kaybolmamıştır
    sahte.anahtarlik = 'gnome_libsecret';
    const linux = kasa('linux');
    await linux.save('codeyzer.anahtarlar', 'gizli');
    sahte.anahtarlik = 'basic_text';
    sahte.anahtar = 'sabit';
    const anahtarliksiz = await linux.load('codeyzer.anahtarlar').catch((error: unknown) => error);
    expect(anahtarliksiz).toBeInstanceOf(Error);
    expect(anahtarliksiz).not.toBeInstanceOf(AuthKeyLostError);
  });

  it('kayıp kasa silinip yeni anahtarla yeniden kurulabilmeli', async () => {
    const { sirlar, durum, anahtarlar } = bagliKasa();
    await sirlar.save('codeyzer.anahtarlar', 'eski-kasa');
    await sirlar.save('codeyzer.ag-sirlari', 'eski-ag');
    sahte.anahtar = 'yeni';

    await sirlar.remove('codeyzer.anahtarlar');
    await sirlar.remove('codeyzer.ag-sirlari');
    expect(await sirlar.load('codeyzer.anahtarlar')).toBeNull();
    expect(await sirlar.load('codeyzer.ag-sirlari', { prompt: false })).toBeNull();

    await sirlar.save('codeyzer.anahtarlar', 'yeni-kasa');
    expect(await sirlar.load('codeyzer.anahtarlar')).toBe('yeni-kasa');
    expect(durum.sorulan).toHaveLength(1);
    // Bilinen kalıntı (AGENTS.md 7.9): eski kasanın Windows Hello'daki anahtarı kalır, adı açılamayan dosyadaydı
    expect(anahtarlar.size).toBe(2);
  });
});

describe('uçtan uca test kipi (Mac)', () => {
  it('sistemin doğrulaması verilmişse macOS’ta da o sorulur, Touch ID sorulmaz', async () => {
    Object.defineProperty(process, 'platform', { ...platform, value: 'darwin' });
    const klasor = mkdtempSync(path.join(os.tmpdir(), 'codeyzer-sirlar-'));
    klasorler.push(klasor);
    const sirlar = new SecretVault(klasor, { systemAuth: sistemDogrulamasi });
    await sirlar.save('test.anahtarlar', 'gizli');
    sistem.sorulan.length = 0;
    sahte.sorulan.length = 0;
    expect(await sirlar.load('test.anahtarlar')).toBe('gizli');
    expect(sistem.sorulan).toHaveLength(1);
    expect(sahte.sorulan).toEqual([]);
  });
});
