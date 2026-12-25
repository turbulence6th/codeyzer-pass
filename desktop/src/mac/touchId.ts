import { randomBytes } from 'node:crypto';
import { systemPreferences } from 'electron';
import type { MsgId } from '../../../src/i18n';
import { t } from '../../../src/i18n/locale';
import type { BoundKey, KeyBinding } from '../boundSecret';
import { authCancelled, authDenied, AuthFailedError, AuthKeyLostError, type SystemAuth } from '../systemAuth';

/**
 * macOS bunu "<uygulama> ... yapmaya çalışıyor" cümlesine yerleştirir (Touch ID'nin penceresi; çipteki anahtar da aynı
 * pencereyi açar). Sistemin pencereleri o anki dilde (t) yazılır.
 */
export const UNLOCK_REASON: MsgId = 'kasanın kilidini açmak';

/**
 * Çipteki anahtar yok: dosyalar başka bir Mac'ten geldi (Geçiş Yardımcısı, disk kopyası) ya da anahtar silindi. Çipin
 * anahtarı Mac'ten çıkmaz: kasa bu Mac'te bir daha açılmaz, diğer cihazlarda ve yedekte durur.
 */
export const ENCLAVE_KEY_LOST: MsgId =
  "Kasanın anahtarı bu Mac'in güvenlik çipinde yok (kasa başka bir Mac'ten taşınmış ya da kopyalanmış olabilir): kasa bu Mac'te artık açılamaz. Bu cihazdaki kasayı sil; sonra kasası açık başka bir cihazın varsa ondan yeniden bağlan, yoksa şifreli yedekten geri yükle.";

/** Bu sürüm çipe erişemiyor (profilsiz ya da yanlış imzalı): anahtar yerinde, kasa kayıp değil. */
const ENCLAVE_CLOSED: MsgId =
  "Bu Codeyzer Pass sürümü Mac'in güvenlik çipine erişemiyor: kasanın anahtarı yerinde ama bu sürümle açılamaz. Codeyzer Pass'in güncel sürümünü kur.";

const KEY_NAME = /^[0-9a-f]{32}$/;
const KEY_BYTES = 32;

/** Yerel modülün güvenlik çipi işlerinin sonucu (desktop/mac/oneriler/oneriler.mm). */
export interface EnclaveResult {
  /** olusturuldu, acildi; iptal (vazgeçildi ya da doğrulanamadı), gecersiz (çipte bu adın anahtarı yok), hata. */
  status: string;
  /** Hatanın alanı ve kodu. */
  detail?: string;
  key?: Buffer;
  wrapped?: Buffer;
}

/** Yerel modülün güvenlik çipi (Secure Enclave) işleri. */
export interface EnclaveNative {
  /** Çip bu uygulamaya anahtar verebiliyor mu: deneme anahtarı oluşturulup silinir, kullanıcıya sorulmaz. */
  enclaveAvailable(): Promise<boolean>;
  enclaveCreate(name: string): Promise<EnclaveResult>;
  /** reason: Touch ID penceresinin metni (UNLOCK_REASON). */
  enclaveOpen(name: string, wrapped: Buffer, reason: string): Promise<EnclaveResult>;
  enclaveRemove(name: string): Promise<boolean>;
}

/**
 * Kasanın anahtarı Mac'in güvenlik çipine bağlı (inceleme bulgusu H10; Windows'ta Windows Hello'nun TPM'deki anahtarı,
 * 7.9). Çipte bu Mac'ten çıkmayan bir anahtar oluşturulur, rastgele 32 baytlık anahtar onun açık anahtarına sarılır;
 * sarılı anahtarı açmak her seferinde Touch ID, Apple Watch ya da Mac'in parolasını sorar. Oluşturmak sormaz. Dosyayı
 * ve giriş anahtar zincirini taşıyan disk kopyası, Geçiş Yardımcısı ya da yedek çipteki anahtarı taşıyamaz.
 *
 * Profilsiz geliştirme sürümünde ve güvenlik çipi olmayan Mac'te (T2'siz Intel) çip kullanılamaz (available false): kasa
 * önceki gibi yalnız safeStorage'la yazılır, Touch ID uygulamanın kodundaki kapıdır.
 */
export function secureEnclaveBinding(native: EnclaveNative): KeyBinding {
  let availability: Promise<boolean> | undefined;
  const available = (): Promise<boolean> => (availability ??= native.enclaveAvailable().catch(() => false));

  return {
    available,

    async create(): Promise<BoundKey> {
      const name = randomBytes(16).toString('hex');
      const result = await native.enclaveCreate(name);
      if (result.status === 'olusturuldu' && result.key?.length === KEY_BYTES && result.wrapped?.length) {
        return { name, key: result.key, wrapped: result.wrapped };
      }
      result.key?.fill(0);
      // Yarım kalan oluşturmanın anahtarı çipte kalmasın
      if (result.status === 'olusturuldu') await native.enclaveRemove(name).catch(() => false);
      throw new AuthFailedError("Kasanın anahtarı bu Mac'in güvenlik çipinde oluşturulamadı: {detail}", {
        params: { detail: result.detail ?? result.status },
      });
    },

    async open(name, wrapped) {
      if (!KEY_NAME.test(name)) throw new AuthFailedError('Geçersiz güvenlik çipi anahtarı adı.');
      const result = await native.enclaveOpen(name, wrapped, t(UNLOCK_REASON));
      if (result.status === 'acildi' && result.key?.length === KEY_BYTES) return result.key;
      result.key?.fill(0);
      if (result.status === 'iptal') throw authCancelled();
      if (result.status === 'basarisiz') throw authDenied();
      // Anahtar zinciri yetkisiz uygulamaya da "yok" der (Kasım 2026'da denendi): anahtar, bu uygulama çipe erişebiliyorken
      // bulunmadıysa kayıptır; erişemiyorsa (profilsiz ya da yanlış imzalı sürüm) anahtar yerindedir, kasa kayıp sayılmaz
      if (result.status === 'gecersiz') {
        if (await available()) throw new AuthKeyLostError(ENCLAVE_KEY_LOST);
        throw new AuthFailedError(ENCLAVE_CLOSED);
      }
      throw new AuthFailedError("Kasanın anahtarı bu Mac'in güvenlik çipinde açılamadı: {detail}", {
        params: { detail: result.detail ?? result.status },
      });
    },

    /** Kasa silinince ya da yeniden yazılınca eski anahtar silinir; olmazsa çipte kullanılmayan bir anahtar kalır. */
    async remove(name) {
      if (!KEY_NAME.test(name)) return;
      await native.enclaveRemove(name).catch(() => false);
    },
  };
}

/**
 * Mac'te kasanın kilidini açarken kullanıcı doğrulaması (systemAuth.ts): Touch ID, Apple Watch ya da Mac'in parolası.
 * Biyometri şart değil: promptTouchID macOS'un kullanıcı varlığı denetimidir (kSecAccessControlUserPresence); hangisinin
 * sorulacağına sistemin penceresi karar verir. Mac'in her zaman bir parolası vardır: doğrulama hep hazır. Çip
 * kullanılabiliyorsa (native, available) kasa anahtarları ona bağlanır; verify önceki sürümün kasası ve çipsiz Mac içindir.
 * macOS pencerenin cümlesini kendisi kurar: ileti yerine UNLOCK_REASON gösterilir.
 */
export function touchId(native?: EnclaveNative): SystemAuth {
  return {
    async verify() {
      await systemPreferences.promptTouchID(t(UNLOCK_REASON));
    },
    readiness: async () => ({ ready: true }),
    binding: native ? secureEnclaveBinding(native) : undefined,
  };
}
