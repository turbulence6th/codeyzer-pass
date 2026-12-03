import { execFile } from 'node:child_process';
import { access, constants, readFile } from 'node:fs/promises';
import type { UnlockReadiness } from '../../../src/services/secretStore/SecretStore';
import type { MsgId } from '../../../src/i18n';
import { t } from '../../../src/i18n/locale';
import type { BoundKey, KeyBinding } from '../boundSecret';
import { authCancelled, authDenied, AuthFailedError, AuthKeyLostError, AuthUnavailableError, type SystemAuth } from '../systemAuth';

/** Kural dosyasındaki eylem: desktop/linux/com.codeyzer.pass.policy. Önceki sürümün kasası için (pkcheck). */
export const POLKIT_ACTION = 'com.codeyzer.pass.kilit-ac';
/** Kasanın anahtarını bu bilgisayara bağlayan yardımcı (desktop/linux/kasa-anahtari); kural bu yolu adıyla anar. */
export const KEY_HELPER = '/usr/libexec/codeyzer-pass/kasa-anahtari';
/** Yardımcının eylemleri: "ac" her seferinde doğrulama ister, "olustur" sormaz (kural dosyası). */
export const KEY_OPEN_ACTION = 'com.codeyzer.pass.anahtar-ac';
export const KEY_CREATE_ACTION = 'com.codeyzer.pass.anahtar-olustur';
/** polkit eylemleri sadece buradan okur; dosyayı paket kurar (root ister). */
const POLICY_DIR = '/usr/share/polkit-1/actions';
const PKEXEC = '/usr/bin/pkexec';
const SYSTEMD_CREDS = '/usr/bin/systemd-creds';

const NO_POLKIT: MsgId =
  "Bu bilgisayarda polkit yok: kasanın kilidi açılırken kimlik doğrulanamaz. Dağıtımın polkit paketi kurulunca (Debian ve Ubuntu'da polkitd) kasa kurulabilir.";
const NO_AGENT: MsgId =
  'Sistemin doğrulama penceresi açılamadı: masaüstünde polkit aracısı çalışmıyor. GNOME, KDE, Xfce, Cinnamon gibi masaüstleri kendisi başlatır; sadece pencere yöneticisi kullanılıyorsa (Sway, Hyprland, i3) bir aracı (ör. polkit-gnome) oturumla başlatılmalı.';
/**
 * Uygulama no_new_privs ile açılmış: setuid pkexec yetki alamaz ("pkexec must be setuid root"). Açılışta kendini bayraksız
 * yeniden açması tutmadıysa (noNewPrivs.ts) burada söylenir.
 */
const NO_NEW_PRIVS: MsgId =
  "Kasanın kilidi bu açılışta açılamıyor: uygulama, sistemin doğrulamasına izin vermeyen bir yoldan açılmış. Codeyzer Pass'i kapatıp yeniden aç.";
const NO_PKEXEC: MsgId =
  "Bu bilgisayarda pkexec yok: kasanın anahtarı açılamaz. Dağıtımın pkexec paketi kurulunca (Debian ve Ubuntu'da pkexec) kasa kurulabilir.";
const NO_SYSTEMD_CREDS: MsgId =
  'Bu bilgisayarda systemd-creds yok (systemd 252 ve sonrası gerekir): kasanın anahtarı bu bilgisayara bağlanamaz, kasa kurulamaz.';
/** Sistemin anahtarı değişti: mühür bir daha açılmaz (kasa-anahtari: kayip:sistem-anahtari). */
const LOST_SYSTEM_KEY: MsgId =
  'Kasanın anahtarı bu bilgisayardaki sistemin anahtarına bağlıydı ve o anahtar değişmiş (işletim sistemi yeniden kurulmuş ya da kasanın dosyaları başka bir bilgisayardan gelmiş olabilir): kasa bu bilgisayarda artık açılamaz. Kasası açık başka bir cihazda bu bilgisayarı listeden çıkar, sonra bu bilgisayarı yeniden bağla ya da şifreli yedekten geri yükle.';
/** TPM sıfırlandı (kasa-anahtari: kayip:tpm): SRK değişti, mühür bir daha açılmaz. */
const LOST_TPM: MsgId =
  "Kasanın anahtarı bu bilgisayarın güvenlik çipine (TPM) bağlıydı ve çip sıfırlanmış (BIOS'tan TPM'i temizlemek, bazı aygıt yazılımı güncellemeleri de bunu yapar): kasa bu bilgisayarda artık açılamaz. Kasası açık başka bir cihazda bu bilgisayarı listeden çıkar, sonra bu bilgisayarı yeniden bağla ya da şifreli yedekten geri yükle.";
/**
 * TPM görünmüyor (kasa-anahtari: kayip:tpm-yok). BIOS'ta kapatılmış olabilir (açınca döner) ya da çip değişmiştir:
 * kart kasayı silmeyi önerir, ileti önce açmayı söyler.
 */
const TPM_MISSING: MsgId =
  "Kasanın anahtarı bu bilgisayarın güvenlik çipine (TPM) bağlı ama çip şu an görünmüyor. BIOS'ta kapatıldıysa açınca kasa yeniden açılır. Çip değiştiyse kasa bu bilgisayarda artık açılamaz: kasası açık başka bir cihazda bu bilgisayarı listeden çıkar, sonra bu bilgisayarı yeniden bağla ya da şifreli yedekten geri yükle.";

/** Kural ya da yardımcı kurulu değil: ne yapılacağı; `{dir}` kuralın klasörü, `{helper}` yardımcının yolu. */
function notInstalled(development: boolean): MsgId {
  return development
    ? 'Kilit açmanın polkit kuralı ya da yardımcısı kurulu değil. Geliştirme sürümünde bir kez: sudo install -m 644 desktop/linux/com.codeyzer.pass.policy {dir}/ && sudo install -D -m 755 desktop/linux/kasa-anahtari {helper}'
    : "Kilit açmanın polkit kuralı ya da yardımcısı kurulu değil: Codeyzer Pass'i paketinden (.deb ya da .rpm) yeniden kur.";
}

/** Yardımcının çıktısı (desktop/linux/kasa-anahtari): ad 32 onaltılık karakter, anahtar 32 bayt, zarf base64. */
const KEY_NAME = /^[0-9a-f]{32}$/;
const CREATED = /^olusturuldu:([0-9a-f]{32}):([A-Za-z0-9+/]{43}=):([A-Za-z0-9+/]+={0,2})$/;
const OPENED = /^acildi:([A-Za-z0-9+/]{43}=)$/;
const KEY_BYTES = 32;

interface Result {
  /** Çıkış kodu; program bulunamadıysa ya da süresi dolduğu için durdurulduysa null. */
  code: number | null;
  missing: boolean;
  stdout: string;
  stderr: string;
  /** Hata iletisi için ikisi birlikte. */
  output: string;
}

/**
 * İletiler İngilizce okunur: dağıtımın diline çevrilmiş olsalar eşleşmezdi. Girdi verilmese de kapatılır: girdiyi okuyan
 * program beklemesin.
 */
function run(program: string, args: string[], timeout: number, input = ''): Promise<Result> {
  return new Promise((resolve) => {
    const child = execFile(program, args, { timeout, env: { ...process.env, LC_ALL: 'C' } }, (error, stdout, stderr) => {
      const code = (error as (NodeJS.ErrnoException & { code?: unknown }) | null)?.code;
      const out = String(stdout).trim();
      const err = String(stderr).trim();
      resolve({
        code: error ? (typeof code === 'number' ? code : null) : 0,
        missing: code === 'ENOENT',
        stdout: out,
        stderr: err,
        output: [err, out].filter(Boolean).join(' · '),
      });
    });
    child?.stdin?.on('error', () => undefined).end(input);
  });
}

async function executable(file: string): Promise<boolean> {
  try {
    await access(file, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/** Eylem kurulu mu (pkaction). Sorulamazsa (polkitd cevap vermedi) kurulu sayılır: kilit açılırken sebebi söylenir. */
async function actionInstalled(action: string): Promise<'yes' | 'no' | 'no-polkit'> {
  const result = await run('pkaction', ['--action-id', action], 15_000);
  if (result.missing) return 'no-polkit';
  return result.code !== 0 && /No action with action id/.test(result.output) ? 'no' : 'yes';
}

/**
 * polkit'in soracağı süreç: bu süreç, başlama zamanı ve kullanıcısıyla (pid,pid-start-time,uid). Başlama zamanı olmadan
 * kimlik sadece pid olurdu; süreç ölüp numarası başka sürece verilirse polkit onu sorardı ("has been replaced" reddi).
 */
async function processSubject(): Promise<string> {
  const stat = await readFile('/proc/self/stat', 'utf8');
  // Sürecin adı parantez ve boşluk içerebilir: alanlar son ")"tan sonra sayılır, 3. alandan başlar; başlama zamanı 22.
  const startTime = stat.slice(stat.lastIndexOf(')') + 2).split(' ')[22 - 3];
  if (!/^\d+$/.test(startTime ?? '')) throw new AuthFailedError('Sürecin başlama zamanı okunamadı.');
  return `${process.pid},${startTime},${process.getuid?.() ?? ''}`;
}

/** pkexec'in ya da yardımcının başarısızlığı: iptal, aracı yok, kayıp anahtar ya da sebebiyle hata. */
function helperFailure(result: Result, key: MsgId): Error {
  if (result.missing) return new AuthUnavailableError(NO_PKEXEC);
  // Süresi doldu (pencere beş dakika cevapsız kaldı): vazgeçmek gibi
  if (result.code === null) return authCancelled();
  // pkexec(1): 126 pencere kapatıldı (vazgeçildi), 127 yetki verilmedi ya da pkexec'in hatası (yardımcı 0, 1 ya da 2 ile çıkar)
  if (result.code === 126) return authCancelled();
  if (result.code === 127 && /no authentication agent/i.test(result.stderr)) return new AuthUnavailableError(NO_AGENT);
  if (result.code === 127 && /must be setuid root/i.test(result.stderr)) return new AuthUnavailableError(NO_NEW_PRIVS);
  if (result.code === 127 && /dismissed/i.test(result.stderr)) return authCancelled();
  if (result.code === 127 && /not authorized/i.test(result.stderr)) return authDenied();
  // Beklenmeyen çıktı da sebebiyle bildirilir (kimlik doğrulanamadı sanılmasın)
  return new AuthFailedError(key, { params: { detail: result.output || t('çıkış kodu {code}', { code: String(result.code) }) } });
}

/**
 * Linux'ta kasanın kilidini açarken kullanıcı doğrulaması, polkit ile: pencereyi masaüstünün polkit aracısı açar
 * (GNOME Shell, KDE, Xfce...; uygulama çizmez), kullanıcının kendi doğrulamasını ister (auth_self: hesabın parolası;
 * PAM'de parmak izi kuruluysa o da). Uygulama parolayı hiç görmez. Pencerenin metni kural dosyasındadır (message yok
 * sayılır). Doğrulama hatırlanmaz, her kilit açışta sorulur.
 *
 * Kasanın anahtarı bu bilgisayara bağlıdır (binding, inceleme bulgusu G2; MASAUSTU_LINUX.md 7.10): rastgele 32 baytlık
 * anahtar systemd-creds ile sistemin anahtarına (yalnız root okur) ve TPM varsa TPM'e mühürlenir. Mühürü root olarak
 * çalışan yardımcı açar (desktop/linux/kasa-anahtari), onu da pkexec ancak kullanıcı doğrulayınca çalıştırır: kilit
 * açılışında ayrı bir soru yoktur, açmanın kendisi doğrulamadır. Aynı kullanıcının programı dosyayı ve anahtarlığı okusa
 * da anahtarı sorusuz açamaz. verify (pkcheck, sonucu çıkış kodundan: 0 izin, 1 ret, 2 aracı yok, 3 iptal) önceki
 * sürümün kasası içindir: ilk kilit açılışında o sorar, kasa sonra bağlı anahtara taşınır.
 */
export function polkit(options: { development: boolean }): SystemAuth {
  /** Bağlamanın bir eksiği varsa ne yapılacağı (pencere açmadan); yoksa undefined. */
  async function bindingProblem(): Promise<string | undefined> {
    if (!(await executable(PKEXEC))) return t(NO_PKEXEC);
    if (!(await executable(SYSTEMD_CREDS))) return t(NO_SYSTEMD_CREDS);
    // Eylem kurulu değilken pkexec yöneticinin parolasını isteyen genel eyleme düşerdi: önce bakılır
    const installed =
      (await executable(KEY_HELPER)) &&
      (await actionInstalled(KEY_OPEN_ACTION)) !== 'no' &&
      (await actionInstalled(KEY_CREATE_ACTION)) !== 'no';
    return installed ? undefined : t(notInstalled(options.development), { dir: POLICY_DIR, helper: KEY_HELPER });
  }

  const helper = (args: string[], timeout: number, input?: string) =>
    run(PKEXEC, ['--disable-internal-agent', KEY_HELPER, ...args], timeout, input);

  const binding: KeyBinding = {
    /** Yardımcı, kuralı, pkexec ve systemd-creds kurulu mu (readiness kurulu değilse kasayı kurdurmaz). */
    async available() {
      return (await bindingProblem()) === undefined;
    },

    /** Soru sormaz (kuralda "olustur" serbest): kasa kurulurken ve önceki sürümün kasası taşınırken ikinci soru çıkmaz. */
    async create(): Promise<BoundKey> {
      const result = await helper(['olustur'], 60_000);
      const match = result.code === 0 ? CREATED.exec(result.stdout) : null;
      const key = match && Buffer.from(match[2], 'base64');
      const wrapped = match && Buffer.from(match[3], 'base64');
      if (match && key?.length === KEY_BYTES && wrapped?.length) return { name: match[1], key, wrapped };
      throw helperFailure(result, 'Kasanın anahtarı bu bilgisayara bağlanamadı: {detail}');
    },

    /** Kullanıcının doğrulamasını polkit'in penceresi sorar; zarf girdiyle gider (argümanları herkes görebilir). */
    async open(name, wrapped) {
      if (!KEY_NAME.test(name)) throw new AuthFailedError('Kasanın anahtarı açılamadı: {detail}', { params: { detail: name } });
      const result = await helper(['ac', name], 5 * 60_000, wrapped.toString('base64'));
      const match = result.code === 0 ? OPENED.exec(result.stdout) : null;
      const key = match && Buffer.from(match[1], 'base64');
      if (key?.length === KEY_BYTES) return key;
      // Kayıp yalnız yardımcının kesin işaretiyle (kilit ekranının kartı kasayı silmeyi önerir); gerisi sebebiyle hata
      if (result.stdout === 'kayip:sistem-anahtari') throw new AuthKeyLostError(LOST_SYSTEM_KEY);
      if (result.stdout === 'kayip:tpm') throw new AuthKeyLostError(LOST_TPM);
      if (result.stdout === 'kayip:tpm-yok') throw new AuthKeyLostError(TPM_MISSING);
      throw helperFailure(result, 'Kasanın anahtarı açılamadı: {detail}');
    },

    /** Sistemde silinecek bir şey yok: mühürlü anahtar yalnız dosyada durur, dosyayla gider. */
    async remove() {},
  };

  return {
    async verify() {
      const subject = await processSubject();
      const result = await run('pkcheck', ['--action-id', POLKIT_ACTION, '--process', subject, '--allow-user-interaction'], 5 * 60_000);
      if (result.code === 0) return;
      // pkcheck(1): 1 yetki verilmedi (doğrulama tutmadı), 3 pencere kapatıldı (vazgeçildi)
      if (result.code === 3) throw authCancelled();
      if (result.code === 1) throw authDenied();
      if (result.code === 2) throw new AuthUnavailableError(NO_AGENT);
      if (result.missing) throw new AuthUnavailableError(NO_POLKIT);
      if (/is not registered/.test(result.output)) {
        throw new AuthUnavailableError(notInstalled(options.development), { params: { dir: POLICY_DIR, helper: KEY_HELPER } });
      }
      // Süresi doldu (pencere beş dakika cevapsız kaldı): vazgeçmek gibi
      if (result.code === null) throw authCancelled();
      throw new AuthFailedError('Sistemin doğrulaması açılamadı: {detail}', {
        params: { detail: result.output || t('çıkış kodu {code}', { code: String(result.code) }) },
      });
    },

    /**
     * Kural ve yardımcı kurulu mu, pencere açmadan (pkaction, dosyalar). polkit, kural, yardımcı, pkexec ya da
     * systemd-creds yoksa kasa kurulmaz: kurulsaydı ilk kilitten sonra açılamazdı ya da anahtarı bağlanamazdı. Durum
     * sorulamazsa (polkitd cevap vermedi) kurulum engellenmez, kilit açılırken sebebi söylenir. Polkit aracısının çalışıp
     * çalışmadığı sorulamaz (polkit'in buna arayüzü yok): yoksa kilit açılırken söylenir.
     */
    async readiness(): Promise<UnlockReadiness> {
      const installed = await actionInstalled(POLKIT_ACTION);
      if (installed === 'no-polkit') return { ready: false, message: t(NO_POLKIT) };
      if (installed === 'no') return { ready: false, message: t(notInstalled(options.development), { dir: POLICY_DIR, helper: KEY_HELPER }) };
      const problem = await bindingProblem();
      return problem ? { ready: false, message: problem } : { ready: true };
    },

    binding,
  };
}
