import { safeStorage } from 'electron';
import { randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { UnlockMethod, UnlockReadiness } from '../../src/services/secretStore/SecretStore';
import { UserError } from '../../src/core/errors';
import type { MsgId } from '../../src/i18n';
import { t } from '../../src/i18n/locale';
import { boundKeyName, isBound, openBound, sealBound, type KeyBinding } from './boundSecret';
import { AuthCancelledError, authDenied, AuthFailedError, AuthKeyLostError, AuthUnavailableError, type SystemAuth } from './systemAuth';
import { protectedSafeStorage } from './safeStore';

const KEY_PATTERN = /^[A-Za-z0-9.-]{1,100}$/;
/**
 * Sistemin penceresinde olduğu gibi görünür (Windows Hello; polkit'in metni kural dosyasında, macOS cümleyi kendisi kurar:
 * mac/touchId.ts). Sistemin pencereleri o anki dilde (t) yazılır.
 */
const UNLOCK_MESSAGE: MsgId = 'Codeyzer Pass kasasının kilidini aç';
/** Ağ sırları (keşif ve posta anahtarları) kasa kilitliyken de sorulmadan okunur: doğrulamaya bağlanmaz. */
const BACKGROUND_SECRET = /\.ag-sirlari$/;
const NO_KEYRING: MsgId =
  'Bu bilgisayarda kasanın anahtarlarını saklayacak bir anahtarlık yok (GNOME Anahtarlığı ya da KWallet): kasa oluşturulamaz. Masaüstünün anahtarlığı açılınca oluşturulabilir.';
/**
 * safeStorage'ın anahtarı değişti (read): ne olmuş olabilir ve ne yapılacağı (kilit ekranının kartı, 3.2). Chromium
 * deposunda bulamadığı ya da açamadığı anahtarın yerine sessizce yenisini oluşturur; eskisiyle şifrelenen dosyalar bu
 * cihazda bir daha açılmaz.
 */
/**
 * Mac: safeStorage'ın anahtar zinciri öğesine erişim verilmedi (macOS'un sorusunda Reddet, ya da giriş anahtar zinciri kilitli
 * ve açılmadı; Chromium'un okuması -128 userCanceledErr ile düşer, şifreleme o süreç boyunca kullanılamaz). Kurulumda bu
 * "beklenmeyen hata" gösteriyordu (3 Aralık 2026). Anahtar kayıp değildir: izin verilince açılır.
 */
const KEYCHAIN_CLOSED: MsgId =
  "macOS, Codeyzer Pass'in anahtar zincirini kullanmasına izin vermedi: kasanın anahtarlarına erişilemedi. Codeyzer Pass'i kapatıp yeniden aç; macOS sorarsa İzin Ver'i seç.";

const KEY_STORE_LOST: Partial<Record<NodeJS.Platform, MsgId>> = {
  darwin:
    "Kasanın anahtarı bu Mac'in anahtar zincirinde yok (Mac'in giriş parolası sıfırlandıysa macOS yeni bir anahtar zinciri açmış olabilir): kasa bu Mac'te artık açılamaz. Bu cihazdaki kasayı sil; sonra kasası açık başka bir cihazın varsa ondan yeniden bağlan, yoksa şifreli yedekten geri yükle.",
  // DPAPI'nin anahtarı hesabın parolasına bağlıdır: kullanıcının kendi değiştirdiği parola anahtarları korur, sıfırlanan korumaz
  win32:
    'Kasanın anahtarı bu Windows hesabıyla açılamıyor (hesabın parolası unutulup sıfırlandıysa ya da bir yönetici sıfırladıysa Windows eski anahtarları açamaz): kasa bu bilgisayarda artık açılamaz. Bu cihazdaki kasayı sil; sonra kasası açık başka bir cihazın varsa ondan yeniden bağlan, yoksa şifreli yedekten geri yükle.',
  // Chromium anahtarlığı masaüstüne göre seçer: GNOME'da kurulan kasanın anahtarı KDE'de aranmaz
  linux:
    "Kasanın anahtarı masaüstünün anahtarlığında yok. Kasa başka bir masaüstünde oluşturulduysa anahtarı onun anahtarlığındadır (GNOME'da oluşturulan kasanınki GNOME Anahtarlığı'nda, KDE'de oluşturulanınki KWallet'te): o masaüstüyle oturum açınca kasa açılır. Anahtarlık sıfırlandıysa kasa bu bilgisayarda artık açılamaz: bu cihazdaki kasayı sil; sonra kasası açık başka bir cihazın varsa ondan yeniden bağlan, yoksa şifreli yedekten geri yükle.",
};

/**
 * Yanlış anahtarla çözülüp dolgusu tutan dosyanın rastgele baytları: UTF-8 değildir (Electron yerlerine U+FFFD koyar) ve
 * yazılan hiçbir sır gibi değildir (kasa anahtarları ve ağ sırları JSON'dur, bağlı sır zarftır). U+FFFD'li ama geçerli
 * JSON (eşin adında olabilir) sırdır.
 */
function garbled(text: string): boolean {
  if (!text.includes('\uFFFD') || isBound(text)) return false;
  try {
    JSON.parse(text);
    return false;
  } catch {
    return true;
  }
}

export interface SecretVaultOptions {
  /**
   * macOS'ta Touch ID ve güvenlik çipi (mac/touchId.ts), Windows'ta Windows Hello, Linux'ta polkit (main.ts platforma göre
   * kurar). Verilmezse kasa anahtarları doğrulamasız okunmaz.
   */
  systemAuth?: SystemAuth;
  /**
   * Klasör sistemin yedeğine girmesin (macOS'ta Time Machine, main.ts › backupExclusion; inceleme bulgusu H10). Klasöre
   * her yazmada ve açılışta (protect) çağrılır; olmazsa sır yine yazılır, hata günlüğe gider.
   */
  excludeFromBackup?: (directory: string) => void | Promise<void>;
}

/**
 * Cihaz anahtarları: safeStorage ile şifrelenip kullanıcı veri klasöründe dosya olarak durur.
 * Şifreleme anahtarı macOS'ta Keychain'de, Windows'ta DPAPI ile kullanıcı oturumuna bağlı, Linux'ta masaüstünün
 * anahtarlığında (GNOME Anahtarlığı, KWallet) tutulur.
 * Okumadan önce kullanıcı doğrulanır: macOS'ta Touch ID, Apple Watch ya da Mac'in parolası; Windows'ta Windows Hello
 * (PIN, yüz ya da parmak izi); Linux'ta polkit (hesabın parolası, kuruluysa parmak izi). Ağ sırları (keşif ve posta anahtarları) kasa kilitliyken de okunduğu için sorulmadan
 * okunur; kasa anahtarları hiçbir zaman öyle okunmaz.
 *
 * Sistem anahtarı doğrulamaya bağlayabiliyorsa (SystemAuth.binding; Windows'ta Windows Hello'nun TPM'deki anahtarı,
 * macOS'ta güvenlik çipinin anahtarı, Linux'ta root'un açtığı systemd-creds mühürü: sistemin anahtarı ve TPM) kasa
 * anahtarları bağlı anahtarla şifreli yazılır (boundSecret.ts): DPAPI ve Linux'un anahtarlığı kullanıcıya bağlıdır,
 * uygulamaya değil; aynı kullanıcının programı dosyayı açsa da sarılı anahtarı doğrulamasız açtıramaz (inceleme bulgusu
 * G2). macOS'ta giriş anahtar zinciri dosyalarla birlikte kopyalanır (disk kopyası, Geçiş Yardımcısı), çipin anahtarı
 * kopyalanamaz (inceleme bulgusu H10). Önceki sürümün yazdığı sır ilk doğrulamadan sonra bağlı anahtarla yeniden yazılır.
 * Bağlayamayan sistemde (macOS'ta çipsiz Mac ve profilsiz geliştirme sürümü) doğrulama uygulamanın kodunda bir kapıdır.
 */
export class SecretVault {
  constructor(
    private readonly dir: string,
    private readonly options: SecretVaultOptions = {}
  ) {}

  /**
   * Biyometri şart değil: promptTouchID macOS'un kullanıcı varlığı denetimidir (kSecAccessControlUserPresence), Touch ID
   * yoksa (Touch ID'siz Mac, kapağı kapalı MacBook) aynı pencere Apple Watch'u ya da Mac'in parolasını sorar. Hangisinin
   * sorulacağına o pencere karar verir; uygulama bakmaz: canPromptTouchID Apple Watch'u da sayar, kapak kapalıyken saat
   * yakındaysa "Touch ID var" der. Düğmede sadece "Kilidi aç" yazar. Windows'ta ve Linux'ta da öyle: Windows Hello'nun
   * ve polkit'in penceresi ne sorulacağını kendisi seçer.
   */
  unlockMethod(): UnlockMethod {
    return ['darwin', 'win32', 'linux'].includes(process.platform) ? 'system' : 'none';
  }

  /**
   * Kilidi açacak doğrulama kurulu mu. macOS'ta hep (Mac'in her zaman bir parolası vardır); Windows'ta Windows Hello'nun
   * PIN'i, Linux'ta polkit ya da kuralı kurulmamış olabilir: o zaman kasa kurulmaz, kilitli kasa kurulunca açılır.
   * Linux'ta anahtarlık da gerekir: yoksa safeStorage sabit bir anahtar kullanır ve sır yazılmaz (requireEncryption).
   */
  async unlockReadiness(): Promise<UnlockReadiness> {
    if (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text') {
      return { ready: false, message: t(NO_KEYRING) };
    }
    return (await this.options.systemAuth?.readiness()) ?? { ready: true };
  }

  /** Doğrulamanın kurulduğu sistem ayarı (Windows'ta Oturum açma seçenekleri); yoksa bir şey açılmaz. */
  async openUnlockSetup(): Promise<void> {
    await this.options.systemAuth?.openSetup?.();
  }

  async load(key: string, options: { prompt?: boolean } = {}): Promise<string | null> {
    const text = await this.read(key);
    if (text === null) return null;
    if (isBound(text)) {
      // Bağlı sırrı açmak doğrulamanın kendisidir: sorulmadan okunamaz
      if (options.prompt === false) throw new Error('Bu sır doğrulamasız okunamaz.');
      const binding = this.options.systemAuth?.binding;
      if (!binding) throw new AuthFailedError('Kasanın anahtarını açacak sistem doğrulaması bulunamadı.');
      return openBound(key, text, binding, t(UNLOCK_MESSAGE));
    }
    if (options.prompt !== false && this.unlockMethod() !== 'none') await this.verify();
    if (options.prompt !== false) await this.bindLegacy(key, text);
    return text;
  }

  /**
   * Önceki sürümün yazdığı sır (yalnız safeStorage) doğrulamadan sonra bağlı anahtarla yeniden yazılır. Kilit açılışı
   * bunu bekler: anahtar oluşturulurken sistem bir kez daha sorabilir, arkada süren yazma da sonradan silinen kasayı geri
   * getirmesin. Olmazsa (iptal, sistemin hatası) eski dosya kalır, kasa yine açılır, bir sonraki açılışta yeniden denenir.
   * Yazma geçici dosya ve yeniden adlandırmayla tek adımdır: yarıda kalırsa eski dosya yerindedir.
   */
  private async bindLegacy(key: string, value: string): Promise<void> {
    const binding = await this.bindingFor(key);
    if (!binding) return;
    try {
      await this.write(key, await this.sealWith(binding, key, value));
    } catch (error) {
      console.warn(`Codeyzer Pass: ${key} bağlı anahtara taşınamadı, eski biçimde kaldı:`, error);
    }
  }

  /** Değeri yeni bir bağlı anahtarla şifreler; anahtar bellekten silinir. */
  private async sealWith(binding: KeyBinding, key: string, value: string): Promise<string> {
    const bound = await binding.create();
    try {
      return sealBound(key, value, bound);
    } finally {
      bound.key.fill(0);
    }
  }

  /**
   * Kasa anahtarları bağlanır, ağ sırları bağlanmaz (kasa kilitliyken sorulmadan okunurlar). Sistem şu an bağlayamıyorsa
   * (KeyBinding.available; macOS'ta çipsiz Mac ya da profilsiz geliştirme sürümü) sır önceki gibi yazılır.
   */
  private async bindingFor(key: string): Promise<KeyBinding | undefined> {
    const binding = BACKGROUND_SECRET.test(key) ? undefined : this.options.systemAuth?.binding;
    if (!binding || (binding.available && !(await binding.available()))) return undefined;
    return binding;
  }

  /**
   * Dosyanın safeStorage'dan çıkan içeriği; dosya yoksa null. Depo kullanılabilirken açılmayan dosya başka bir anahtarla
   * şifrelenmiştir: Chromium deposunda bulamadığı ya da açamadığı anahtarın yerine yenisini oluşturur (macOS'ta giriş
   * parolası sıfırlanınca açılan yeni anahtar zinciri, Windows'ta sıfırlanan hesabın parolasıyla açılmayan DPAPI, Linux'ta
   * sıfırlanan ya da başka masaüstünün anahtarlığı). Sır bu cihazda bir daha açılmaz: AuthKeyLostError, doğrulama
   * sorulmadan (kilit ekranının kartı, 3.2). macOS'ta ve Linux'ta şifreleme doğrulamasızdır (AES-CBC): yanlış anahtarın
   * dolgusu yaklaşık 256'da bir tutar ve rastgele baytlar döner (garbled). Depo kullanılamıyorsa (anahtar zincirine erişim
   * reddedildi, anahtarlık kilitli ya da yok) kayıp sayılmaz.
   */
  private async read(key: string): Promise<string | null> {
    let sealed: Buffer;
    try {
      sealed = await fs.readFile(this.file(key));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
    let text: string;
    try {
      // Anahtar yenilenmişse (shouldReEncrypt) dosya burada yeniden yazılmaz: eski anahtarla açılmaya devam eder, sırrın
      // bir sonraki yazılışı yeni anahtarla olur (okurken yazmak aynı anda kaydedilen yeni değeri ezebilirdi)
      text = (await safeStorage.decryptStringAsync(sealed)).result;
    } catch (error) {
      if (await this.storeAvailable()) throw this.keyStoreLost(error);
      throw this.storeClosed(error);
    }
    if (garbled(text) && (await this.storeAvailable())) throw this.keyStoreLost();
    return text;
  }

  private keyStoreLost(cause?: unknown): AuthKeyLostError {
    const message: MsgId =
      KEY_STORE_LOST[process.platform] ??
      'Kasanın anahtarı bu bilgisayarın anahtar deposunda yok: kasa bu bilgisayarda artık açılamaz. Bu cihazdaki kasayı sil; sonra kasası açık başka bir cihazın varsa ondan yeniden bağlan, yoksa şifreli yedekten geri yükle.';
    return new AuthKeyLostError(message, { cause });
  }

  /** Dosyadaki bağlı sırrın sistemdeki anahtarının adı; dosya yoksa, okunamazsa ya da bağlı değilse yok. */
  private async boundKeyOnDisk(key: string): Promise<string | undefined> {
    const text = await this.read(key).catch(() => null);
    return text === null ? undefined : boundKeyName(text);
  }

  /**
   * Doğrulama kurulu değilse ne yapılacağı, açılamadıysa sebebi söylenir; vazgeçmek AuthCancelledError (arayüz sessiz),
   * ret "Kimlik doğrulanamadı".
   * Hiçbir başarısızlıkta anahtar verilmez.
   */
  private async verify(): Promise<void> {
    try {
      // Sistemin doğrulaması kurulmadıysa (Windows'ta yardımcı derlenmemiş) doğrulamasız açılmaz
      if (!this.options.systemAuth) throw new Error('Sistemin doğrulaması yok.');
      await this.options.systemAuth.verify(t(UNLOCK_MESSAGE));
    } catch (error) {
      throw error instanceof AuthUnavailableError || error instanceof AuthFailedError || error instanceof AuthCancelledError ? error : authDenied();
    }
  }

  /**
   * Kasa anahtarları bağlı anahtarla yazılır (sistem anahtarı oluştururken sorabilir; iptal edilirse bir şey yazılmaz).
   * Üstüne yazılan bağlı sırrın eski anahtarı yazmadan sonra silinir.
   */
  async save(key: string, value: string): Promise<void> {
    await this.requireEncryption();
    const binding = await this.bindingFor(key);
    if (!binding) {
      await this.write(key, value);
      return;
    }
    const previous = await this.boundKeyOnDisk(key);
    await this.write(key, await this.sealWith(binding, key, value));
    if (previous) await binding.remove(previous).catch(() => undefined);
  }

  /**
   * Açılışta: önceki sürümün oluşturduğu klasör de yedekten dışlansın. Klasör yoksa bir şey yapmaz, ilk yazmada dışlanır
   * (kasa silinip yeniden kurulunca da).
   */
  async protect(): Promise<void> {
    if (!this.options.excludeFromBackup) return;
    try {
      await fs.access(this.dir);
    } catch {
      return;
    }
    await this.excludeFromBackup();
  }

  private async excludeFromBackup(): Promise<void> {
    try {
      await this.options.excludeFromBackup?.(this.dir);
    } catch (error) {
      console.error('[sırlar] klasör yedekten dışlanamadı', error);
    }
  }

  /** Bağlı sırrın sistemdeki anahtarı da silinir (yoksa ya da silinemezse dosya yine silinir). */
  async remove(key: string): Promise<void> {
    const bound = await this.boundKeyOnDisk(key);
    await fs.rm(this.file(key), { force: true });
    if (bound) await this.options.systemAuth?.binding?.remove(bound).catch(() => undefined);
  }

  /** Geçici dosya ve yeniden adlandırma: dosya ya eski ya yeni haliyle durur. */
  private async write(key: string, text: string): Promise<void> {
    await this.requireEncryption();
    await fs.mkdir(this.dir, { recursive: true, mode: 0o700 });
    await this.excludeFromBackup();
    const file = this.file(key);
    const temp = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.gecici`;
    let sealed: Buffer;
    try {
      sealed = await safeStorage.encryptStringAsync(text);
    } catch (error) {
      throw (await this.storeAvailable()) ? error : this.storeClosed(error);
    }
    await fs.writeFile(temp, sealed, { mode: 0o600 });
    try {
      await fs.rename(temp, file);
    } catch (error) {
      await fs.rm(temp, { force: true });
      throw error;
    }
  }

  private async requireEncryption(): Promise<void> {
    if (!(await this.storeAvailable())) throw this.storeClosed(new UserError('İşletim sisteminin şifreleme deposu kullanılamıyor.'));
  }

  /** Depo kapalı: Mac'te anahtar zincirine erişim verilmedi (KEYCHAIN_CLOSED); öteki sistemlerde hata olduğu gibi. */
  private storeClosed(error: unknown): unknown {
    return process.platform === 'darwin' ? new UserError(KEYCHAIN_CLOSED, { cause: error }) : error;
  }

  /**
   * safeStorage'ın deposu (anahtar zinciri, DPAPI, anahtarlık) kullanılabilir mi. Linux'ta anahtarlık yoksa safeStorage
   * sabit bir anahtar kullanır: depo yok sayılır, sır yazılmaz, anahtarlıkta duran sır da kayıp sayılmaz.
   */
  private storeAvailable(): Promise<boolean> {
    return protectedSafeStorage();
  }

  private file(key: string): string {
    if (!KEY_PATTERN.test(key) || key.includes('..')) {
      throw new Error('Geçersiz anahtar adı.');
    }
    return path.join(this.dir, `${key}.sir`);
  }
}
