import { execFile } from 'node:child_process';
import { shell } from 'electron';
import type { UnlockReadiness } from '../../../src/services/secretStore/SecretStore';
import type { BoundKey, KeyBinding } from '../boundSecret';
import type { MsgId } from '../../../src/i18n';
import { t } from '../../../src/i18n/locale';
import { authCancelled, authDenied, AuthFailedError, AuthKeyLostError, AuthUnavailableError, type SystemAuth } from '../systemAuth';

/** Windows'un Oturum açma seçenekleri: Windows Hello'nun PIN'i burada eklenir (uygulama kendisi kuramaz). */
export const WINDOWS_HELLO_SETUP = 'ms-settings:signinoptions';

const NOT_SET_UP: MsgId =
  "Windows Hello kurulu değil: Ayarlar › Hesaplar › Oturum açma seçenekleri'nden PIN oluşturunca kasa Windows Hello ile açılır (hesabın parolası yoksa Windows önce parola ister).";
const DISABLED: MsgId = 'Windows Hello bu bilgisayarda yönetici ilkesiyle kapatılmış: kasa bu bilgisayarda açılamaz.';
/** Kasanın anahtarı oluşturulurken sistemin penceresinde görünür (Windows bunu sorarsa); o anki dilde. */
const CREATE_MESSAGE: MsgId = 'Codeyzer Pass kasasını Windows Hello ile koru';
/**
 * Windows Hello'nun PIN'i kaldırılınca (ya da Windows Hello sıfırlanınca) anahtarları da silinir: kasanın sarılı anahtarı
 * bir daha açılamaz. Kasa diğer cihazlarda ve yedekte durur.
 */
const LOST: MsgId =
  "Windows Hello'nun bu kasa için sakladığı anahtar silinmiş (Windows Hello'nun PIN'i kaldırılmış ya da sıfırlanmış olabilir): kasa bu bilgisayarda artık açılamaz. Kasası açık başka bir cihazda bu bilgisayarı listeden çıkar, sonra bu bilgisayarı yeniden bağla ya da şifreli yedekten geri yükle.";
/** Yardımcının ürettiği anahtar adı (desktop/windows/yardimci.cpp): 16 rastgele bayt, onaltılık. */
const KEY_NAME = /^[0-9a-f]{32}$/;
const BASE64 = '[A-Za-z0-9+/]+={0,2}';
const CREATED = new RegExp(`^olusturuldu:([0-9a-f]{32}):(${BASE64}):(${BASE64})$`);
const OPENED = new RegExp(`^acildi:(${BASE64})$`);
const KEY_BYTES = 32;

/**
 * Windows Hello'nun hiç sorulamadığı durumlar (yardımcının çıktısı "yok:<sebep>"). PIN'i olmayan Windows 10 "aygıt yok"
 * der (DeviceNotPresent; Kasım 2026, Windows 10 22H2, kamerası ve parmak izi okuyucusu olmayan dizüstü): PIN kurulunca
 * Windows Hello olur, o yüzden ikisi aynı yolu söyler.
 */
const UNAVAILABLE: Record<string, MsgId> = {
  DeviceNotPresent: NOT_SET_UP,
  NotConfiguredForUser: NOT_SET_UP,
  DisabledByPolicy: DISABLED,
  DeviceBusy: 'Windows Hello şu an meşgul; biraz sonra yeniden dene.',
};

/**
 * Windows'ta kasanın kilidini açarken kullanıcı doğrulaması: PIN, yüz ya da parmak izi (hangisinin sorulacağına
 * Windows karar verir; biyometri şart değil, PIN her zaman var). Electron'un Windows Hello arayüzü yok: sistemin
 * penceresini yardımcı program açar (desktop/windows/yardimci.cpp, C++/WinRT). owner verilirse (uygulama öndeyken) o
 * pencereye bağlanır; verilmezse yardımcı öndeki pencereye (ör. tarayıcı) bağlar, sistemin penceresi kullanıcının
 * baktığı ekranda açılır. Windows Hello kurulu değilse AuthUnavailableError ne yapılacağını söyler.
 *
 * Kasanın anahtarı Windows Hello'ya bağlıdır (binding, inceleme bulgusu G2): yardımcı Microsoft Passport anahtar
 * sağlayıcısında (TPM) her kullanımda doğrulama isteyen bir RSA anahtarı oluşturur ve rastgele 32 baytlık anahtarı onun
 * açık anahtarıyla sarar; sarılı anahtarı açmak Windows Hello'yu sorar. Kilit açılışında ayrıca onay penceresi
 * açılmaz: açmanın kendisi doğrulamadır. verify önceki sürümün (yalnız DPAPI) kasası içindir.
 */
export function windowsHello(helper: string, owner: () => Buffer | undefined): SystemAuth {
  /** Pencerenin tutamacı ondalık; yoksa 0 (yardımcı öndeki pencereye bağlar). 64 bit Windows'ta HWND 8 bayttır. */
  const window = (): string => {
    const handle = owner();
    return handle && handle.length >= 8 ? handle.readBigUInt64LE(0).toString() : '0';
  };
  const run = (args: string[], timeout = 5 * 60_000): Promise<string> =>
    new Promise<string>((resolve, reject) => {
      execFile(helper, args, { windowsHide: true, timeout }, (error, stdout, stderr) =>
        error
          ? reject(
              new AuthFailedError('Windows Hello açılamadı: {detail}', {
                params: { detail: [error.message, String(stderr).trim(), String(stdout).trim()].filter(Boolean).join(' · ') },
              })
            )
          : resolve(String(stdout).trim())
      );
    });

  const binding: KeyBinding = {
    async create(): Promise<BoundKey> {
      const output = await run(['anahtar-olustur', window(), t(CREATE_MESSAGE)]);
      const match = CREATED.exec(output);
      const key = match && Buffer.from(match[2], 'base64');
      const wrapped = match && Buffer.from(match[3], 'base64');
      if (match && key?.length === KEY_BYTES && wrapped?.length) return { name: match[1], key, wrapped };
      throw failure(output, 'Windows Hello anahtarı oluşturulamadı: {detail}');
    },

    async open(name, wrapped, message) {
      if (!KEY_NAME.test(name)) throw new AuthFailedError('Geçersiz Windows Hello anahtarı adı.');
      const output = await run(['anahtar-ac', window(), name, wrapped.toString('base64'), message]);
      const match = OPENED.exec(output);
      const key = match && Buffer.from(match[1], 'base64');
      if (key?.length === KEY_BYTES) return key;
      if (output === 'gecersiz') throw new AuthKeyLostError(LOST);
      throw failure(output, 'Windows Hello açılamadı: {detail}');
    },

    /** Kasa silinince ya da yeniden yazılınca eski anahtar silinir; olmazsa Windows Hello'da kullanılmayan bir anahtar kalır. */
    async remove(name) {
      if (!KEY_NAME.test(name)) return;
      await run(['anahtar-sil', name], 15_000).catch(() => undefined);
    },
  };

  return {
    async verify(message) {
      const output = await run(['hello', window(), message]);
      if (output !== 'dogrulandi') throw failure(output, 'Windows Hello açılamadı: {detail}');
    },

    /**
     * Windows Hello kullanılabilir mi, doğrulama sormadan (yardımcının hello-durum'u; pencere açmaz). Kasa kurulmadan
     * önce sorulur: Windows Hello'suz kurulan kasa ilk kilitten sonra açılamazdı. Yardımcı çalışmazsa ya da beklenmeyen
     * bir şey derse kurulum engellenmez: kilit açılırken sebebi söylenir. Meşgul: kurulu, birazdan sorulabilir.
     */
    readiness: () =>
      new Promise<UnlockReadiness>((resolve) => {
        execFile(helper, ['hello-durum'], { windowsHide: true, timeout: 15_000 }, (error, stdout) => {
          switch (error ? '' : String(stdout).trim()) {
            case 'yok:DeviceNotPresent':
            case 'yok:NotConfiguredForUser':
              return resolve({ ready: false, message: t(NOT_SET_UP), setupAction: t('PIN oluştur') });
            case 'yok:DisabledByPolicy':
              return resolve({ ready: false, message: t(DISABLED) });
            default:
              return resolve({ ready: true });
          }
        });
      }),

    async openSetup() {
      await shell.openExternal(WINDOWS_HELLO_SETUP);
    },

    binding,
  };
}

/** Yardımcının başarısız çıktısı: iptal, Windows Hello sorulamıyor, yardımcının hatası ya da beklenmeyen çıktı. */
function failure(output: string, key: MsgId): Error {
  if (output === 'iptal') return authCancelled();
  if (output === 'basarisiz') return authDenied();
  if (output.startsWith('yok:')) return new AuthUnavailableError(UNAVAILABLE[output.slice(4)] ?? 'Windows Hello kullanılamıyor.');
  // Beklenmeyen çıktı da sebebiyle bildirilir (kimlik doğrulanamadı sanılmasın)
  return new AuthFailedError(key, { params: { detail: output.startsWith('hata:') ? output.slice(5) : JSON.stringify(output) } });
}
