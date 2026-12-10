// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Electron'un sahtesi: tarayıcı açılmaz, açılan adres kaydedilir; safeStorage'ın deposunu test belirler
const sahte = vi.hoisted(() => ({ depo: 'keychain', acilan: [] as string[], cozulemez: false }));

// İstemci derlemede gömülür (googleConfig.ts, depoda değer yok): testte sahte bir istemci
vi.mock('../../../desktop/src/googleConfig', () => ({
  GOOGLE_DESKTOP_CLIENT: { id: 'deneme-istemcisi.apps.googleusercontent.com', secret: 'deneme-gizli-deger' },
}));

vi.mock('../../../desktop/node_modules/electron/index.js', () => ({
  safeStorage: {
    isAsyncEncryptionAvailable: async () => true,
    getSelectedStorageBackend: () => sahte.depo,
    encryptStringAsync: async (value: string) => Buffer.from(`muhurlu:${value}`),
    decryptStringAsync: async (sealed: Buffer) => {
      if (sahte.cozulemez) throw new Error('Error while decrypting the ciphertext provided to safeStorage.decryptString.');
      return { shouldReEncrypt: false, result: sealed.toString().replace(/^muhurlu:/, '') };
    },
  },
  shell: {
    openExternal: async (url: string) => {
      sahte.acilan.push(url);
    },
  },
}));

import { UserError } from '../../core/errors';
import { cloudIssueOf } from '../../services/cloudPost/CloudPostService';
import { GoogleDrive } from '../../../desktop/src/googleDrive';

const platform = Object.getOwnPropertyDescriptor(process, 'platform') as PropertyDescriptor;
const gercekFetch = globalThis.fetch;
let klasor = '';

beforeEach(() => {
  klasor = mkdtempSync(path.join(os.tmpdir(), 'cp-drive-'));
  sahte.depo = 'keychain';
  sahte.acilan.length = 0;
  sahte.cozulemez = false;
});

afterEach(() => {
  Object.defineProperty(process, 'platform', platform);
  vi.unstubAllGlobals();
  rmSync(klasor, { recursive: true, force: true });
});

describe('Masaüstü Google Drive girişi (inceleme bulgusu G10)', () => {
  it("girişin state'ini taşımayan istek girişi bitirmez: yok sayılır, asıl yönlendirme beklenir", async () => {
    const google = vi.fn(async () => new Response(JSON.stringify({ access_token: 'erisim', expires_in: 3600, refresh_token: 'uzun' })));
    vi.stubGlobal('fetch', google);
    const drive = new GoogleDrive(path.join(klasor, 'google-drive'));

    const baglanti = drive.connect();
    await vi.waitFor(() => expect(sahte.acilan).toHaveLength(1));
    const giris = new URL(sahte.acilan[0]);
    const donus = giris.searchParams.get('redirect_uri') as string;
    const state = giris.searchParams.get('state') as string;

    // Bu bilgisayardaki başka bir program: state'siz, yanlış state'li ve reddedilmiş gibi görünen istek
    for (const sorgu of ['code=sahte', 'code=sahte&state=yanlis', 'error=access_denied&state=yanlis']) {
      expect((await gercekFetch(`${donus}/?${sorgu}`)).status, sorgu).toBe(400);
    }

    // Asıl yönlendirme girişi bitirir
    expect((await gercekFetch(`${donus}/?code=gercek&state=${state}`)).status).toBe(200);
    await baglanti;
    expect(google).toHaveBeenCalledTimes(1);
    expect(String((google.mock.calls[0] as unknown as [string, RequestInit])[1].body)).toContain('code=gercek');
    expect(await drive.token()).toBe('erisim');
  });

  it('Linux’ta anahtarlık yoksa (safeStorage sabit anahtara düştü) bağlanılmaz; önceden yazılmış belirteç de okunmaz', async () => {
    Object.defineProperty(process, 'platform', { value: 'linux' });
    sahte.depo = 'basic_text';
    const dosya = path.join(klasor, 'google-drive');
    writeFileSync(dosya, 'muhurlu:eski-belirtec');
    const google = vi.fn();
    vi.stubGlobal('fetch', google);
    const drive = new GoogleDrive(dosya);

    expect(await drive.supported()).toBe(false);
    await expect(drive.connect()).rejects.toBeInstanceOf(UserError);
    await expect(drive.token()).rejects.toThrow();
    expect(sahte.acilan).toEqual([]);
    expect(google).not.toHaveBeenCalled();
  });

  it('belirteç dosyası yoksa bağlı değil; çözülemiyorsa (anahtarlık kilitli) geçici hata, bağlantı kopmuş sayılmaz (inceleme bulgusu S21)', async () => {
    const google = vi.fn(async () => new Response(JSON.stringify({ access_token: 'erisim', expires_in: 3600 })));
    vi.stubGlobal('fetch', google);
    const dosya = path.join(klasor, 'google-drive');
    const drive = new GoogleDrive(dosya);

    await expect(drive.token()).rejects.toMatchObject({ code: 'drive-hesap' });

    writeFileSync(dosya, 'muhurlu:uzun');
    sahte.cozulemez = true;
    const hata = await drive.token().catch((error: unknown) => error);
    expect(hata).toBeInstanceOf(Error);
    expect(cloudIssueOf(hata)).toBeUndefined();
    expect(google).not.toHaveBeenCalled();

    // Anahtarlık açılınca bağlantı sürer; kesmek çözülemeyen belirteci de siler
    sahte.cozulemez = false;
    expect(await drive.token()).toBe('erisim');
    sahte.cozulemez = true;
    await drive.disconnect();
    sahte.cozulemez = false;
    await expect(drive.token(true)).rejects.toMatchObject({ code: 'drive-hesap' });
  });
});
