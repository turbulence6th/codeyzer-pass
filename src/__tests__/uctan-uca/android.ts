import { execFileSync } from 'node:child_process';
import { sleep } from '../tarayici/chromium';
import { attachDesktop, type DesktopApp } from './masaustu';
import { freePort, waitFor } from './ortam';

/**
 * Android emülatörü, uçtan uca: scripts/uctan-uca/calistir.mjs emülatörü Windows makinesinde temiz veriyle açar (Android
 * emülatörleri Mac'te çalıştırılmaz), uygulamanın debug derlemesini ve yerel giriş uygulamasını
 * (scripts/uctan-uca/deneme-giris) kurar, otomatik doldurma hizmetini seçer. adb'nin yolu ADB'de, emülatörün seri adı
 * UCTAN_UCA_ANDROID'de. Uygulamanın web görünümü CDP'yle sürülür (debug derlemede açık soket
 * webview_devtools_remote_<pid>, adb forward'la yerel porta); sistemin ve yerel uygulamanın ekranları uiautomator
 * dökümüyle okunur, dokunma ve yazma adb input'la.
 */
export const APP_ID = 'com.codeyzer.pass';
export const FIXTURE_ID = 'com.codeyzer.deneme';

export interface UiNode {
  text: string;
  cls: string;
  pkg: string;
  x: number;
  y: number;
}

const decode = (value: string) =>
  value
    .replace(/&#(\d+);/g, (_whole, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

export function androidDevice(serial: string, adbPath: string) {
  const adb = (...args: string[]) => execFileSync(adbPath, ['-s', serial, ...args], { encoding: 'utf8', maxBuffer: 32 << 20 });

  /** Ekrandaki düğümler (uiautomator). Sayfa değişirken döküm boş gelebilir: çağıran bekleyerek yeniden sorar. */
  const nodes = (): UiNode[] => {
    let xml = '';
    try {
      xml = adb('exec-out', 'uiautomator', 'dump', '/dev/tty');
    } catch {
      return [];
    }
    return [...xml.matchAll(/<node ([^>]*?)\/?>/g)].map(([, attrs = '']) => {
      const get = (name: string) => attrs.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1] ?? '';
      const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = (get('bounds').match(/\d+/g) ?? []).map(Number);
      return { text: decode(get('text')), cls: get('class'), pkg: get('package'), x: Math.round((x1 + x2) / 2), y: Math.round((y1 + y2) / 2) };
    });
  };

  const tap = (node: UiNode) => adb('shell', 'input', 'tap', String(node.x), String(node.y));

  const waitNode = (predicate: (node: UiNode) => boolean, what: string, timeoutMs = 15_000) =>
    waitFor(async () => nodes().find(predicate), what, timeoutMs);

  /** Uygulamanın kasa klasöründeki dosya (debug derleme: run-as); yoksa null. */
  const vaultFile = (name: string): string | null => {
    try {
      return adb('shell', 'run-as', APP_ID, 'cat', `no_backup/kasa/${name}`);
    } catch {
      return null;
    }
  };

  /**
   * Kutuya harf harf yazar ve okuyarak doğrular; tutmazsa silip yeniden yazar. adb input klavye ve öneri şeridi açıkken
   * harf kaçırabiliyor ("Parola123" "Prola123" oldu). Parola kutusu dökümde maskelidir: yalnız uzunluğu denetlenir.
   */
  const typeInto = async (field: UiNode, text: string, masked: boolean): Promise<void> => {
    const read = () => nodes().find((node) => node.pkg === FIXTURE_ID && node.cls === 'android.widget.EditText' && Math.abs(node.y - field.y) < 20)?.text ?? '';
    tap(field);
    await sleep(1500);
    for (let attempt = 0; attempt < 4; attempt++) {
      for (const letter of text) {
        adb('shell', 'input', 'text', letter);
        await sleep(200);
      }
      await sleep(600);
      const typed = read();
      if (masked ? typed.length === text.length : typed === text) return;
      adb('shell', 'input', 'keyevent', 'KEYCODE_MOVE_END');
      for (let index = 0; index < 40; index++) adb('shell', 'input', 'keyevent', 'KEYCODE_DEL');
      await sleep(500);
    }
    throw new Error(`Kutuya yazılamadı: ${masked ? `${text.length} karakter` : text}`);
  };

  /** Yerel giriş uygulamasında giriş: alanlar yazılıp doğrulanır, klavye kapanır, "Giriş"e dokunulur. */
  const login = async (user: string, password: string): Promise<void> => {
    adb('shell', 'am', 'start', '-W', '-n', `${FIXTURE_ID}/.GirisActivity`);
    const screen = await waitFor(
      async () => {
        const own = nodes().filter((node) => node.pkg === FIXTURE_ID);
        const fields = own.filter((node) => node.cls === 'android.widget.EditText');
        const button = own.find((node) => node.cls === 'android.widget.Button');
        return fields.length >= 2 && button ? { user: fields[0]!, password: fields[1]!, button } : undefined;
      },
      'giriş ekranı',
      20_000,
    );
    await typeInto(screen.user, user, false);
    await typeInto(screen.password, password, true);
    adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
    await sleep(800);
    tap(screen.button);
  };

  /** Sistemin kaydetme önerisi ("Kaydet"): görünürse dokunulur. */
  const acceptSave = async (): Promise<void> => {
    const save = await waitNode((node) => /^(Kaydet|Save)$/i.test(node.text) && node.pkg !== FIXTURE_ID, 'sistemin "Kaydet" önerisi', 15_000);
    tap(save);
    await sleep(2500);
  };

  /** Uygulamanın web görünümüne bir kez bağlanır: sürecin soketi adb forward'la yerel porta. */
  const attachWebView = async (name: string): Promise<DesktopApp> => {
    const pid = await waitFor(async () => adb('shell', 'pidof', APP_ID).trim() || undefined, 'uygulamanın süreci', 30_000).catch(() => '');
    const socket = await waitFor(
      async () => {
        const sockets = [...adb('shell', 'cat', '/proc/net/unix').matchAll(/@(webview_devtools_remote_(\d+))/g)];
        return (sockets.find((match) => match[2] === pid) ?? sockets[0])?.[1];
      },
      'web görünümünün hata ayıklama soketi',
      30_000,
    );
    const port = await freePort();
    adb('forward', `tcp:${port}`, `localabstract:${socket}`);
    return attachDesktop(`http://127.0.0.1:${port}`, name, {
      page: 'https://localhost',
      stop: async () => {
        // Emülatörün adb bağlantısı yenilenince yönlendirme zaten düşmüş olabilir
        try {
          adb('forward', '--remove', `tcp:${port}`);
        } catch {}
      },
    });
  };

  /**
   * Uygulamanın web görünümü. Emülatör yükteyken adb yönlendirmesi düşebiliyor (Kasım 2026): bağlantı koparsa yönlendirme
   * yeniden kurulur ve çağrı bir kez daha denenir. Uygulamanın süreci aynı kaldıkça sayfa ve kasa durumu korunur.
   */
  const webView = async (name: string): Promise<DesktopApp> => {
    let current = await attachWebView(name);
    const again = async <T>(call: (app: DesktopApp) => Promise<T>): Promise<T> => {
      try {
        return await call(current);
      } catch (error) {
        if (!String((error as Error).message).includes('bağlantı koptu')) throw error;
        await current.stop().catch(() => undefined);
        current = await attachWebView(name);
        return call(current);
      }
    };
    const run = <T>(expression: string) => again((app) => app.run<T>(expression));
    return {
      name,
      profile: '',
      userData: '',
      launcher: '',
      run,
      waitFor: <T>(expression: string, what: string, timeoutMs?: number) => waitFor(() => run<T>(expression), `${name}: ${what}`, timeoutMs),
      text: () => again((app) => app.text()),
      click: (text) => again((app) => app.click(text)),
      fill: (label, value) => again((app) => app.fill(label, value)),
      vault: <T>(code: string) => again((app) => app.vault<T>(code)),
      screenshot: () => again((app) => app.screenshot()),
      stop: () => current.stop(),
    };
  };

  /** Cihazın durumu (hata iletisine): adb bağlantısı, uygulamanın süreci, yönlendirmeler. */
  const diagnose = () => {
    const safe = (...args: string[]) => {
      try {
        return adb(...args).trim() || '-';
      } catch (error) {
        return `hata: ${String((error as Error).message).split('\n')[0]}`;
      }
    };
    // Uygulama çöktüyse sebebi: çökme kaydının son satırları (yığın izi; parola ve kullanıcı adı yazılmaz)
    const crash = safe('logcat', '-b', 'crash', '-d', '-t', '60');
    return `durum ${safe('get-state')}, süreç ${safe('shell', 'pidof', APP_ID)}, yönlendirmeler ${safe('forward', '--list').replace(/\s+/g, ' ')}${crash === '-' ? '' : `\nçökme kaydı:\n${crash}`}`;
  };

  /**
   * Sistemin otomatik doldurma kaydındaki cevaplar (dumpsys autofill › mSessionLogs): uygulamanın oturumlarında Codeyzer
   * Pass'in başarılı cevaplarının veri kümesi sayıları, eskiden yeniye. Klavyenin satır içi önerisi başka süreçte
   * çizildiği için ekran dökümünde görünmez; kanıt buradan okunur.
   */
  const autofillResponses = (pkg: string) => {
    const dump = adb('shell', 'dumpsys', 'autofill');
    const counts = [...dump.matchAll(/TYPE=SUCCESS[^\n]*?PKG=([\w.]+)[^\n]*?SERVICE=([\w.]+)[^\n]*?NUM_DATASETS=(\d+)/g)]
      .filter((match) => match[1] === pkg && match[2] === APP_ID)
      .map((match) => Number(match[3]));
    return { counts, dump };
  };

  return {
    adb,
    nodes,
    autofillResponses,
    diagnose,
    tap,
    waitNode,
    vaultFile,
    vaultFiles: () => adb('shell', 'run-as', APP_ID, 'ls', 'no_backup/kasa').split(/\s+/).filter(Boolean),
    login,
    acceptSave,
    webView,
    openApp: () => adb('shell', 'am', 'start', '-n', `${APP_ID}/.MainActivity`),
    screen: () => execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 64 << 20 }),
  };
}
