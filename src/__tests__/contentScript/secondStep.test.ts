import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { findLogin } from '../../contentScript/fields';
import { createSecondStep } from '../../contentScript/secondStep';
import { SMS_PASSWORD } from './smsField';
import { testVisible } from './testVisible';

/**
 * Sayfa değişikliği bildirimi testte elle verilir. happy-dom'un (15.11) MutationObserver'ı dinleyicisini sadece zayıf
 * tutuyor (WeakRef): yük altında çöp toplayıcı onu silince gözlemci sessizce susuyor, test rastgele düşüyordu. Gerçek
 * gözlemci tarayıcı testlerinde (src/__tests__/tarayici/satirIci.test.ts, çok adımlı giriş) çalışır.
 */
class PageChanges {
  private onChange?: () => void;
  readonly watch = (onChange: () => void) => {
    this.onChange = onChange;
    return () => (this.onChange = undefined);
  };
  get watched(): boolean {
    return this.onChange !== undefined;
  }
  fire(): void {
    this.onChange?.();
  }
}

/** happy-dom'da düzen yok: kutunun yeri hep sıfır (gerçek yer tarayıcı testinde). */
const NO_LAYOUT = { left: 0, top: 0, width: 0, height: 0 };

const STEP_ONE = `<form>
  <input id="u" name="email" autocomplete="username">
  <div id="adim2" style="display:none"><input id="p" type="password" name="password"></div>
</form>`;

describe('çok adımlı giriş: sayfa parola kutusunu bekler', () => {
  let time: number;
  const ask = vi.fn();
  let step: ReturnType<typeof createSecondStep>;
  let changes: PageChanges;

  beforeEach(() => {
    vi.useFakeTimers();
    time = 1_000;
    ask.mockClear();
    document.body.innerHTML = STEP_ONE;
    changes = new PageChanges();
    step = createSecondStep({ ask, findOptions: { isVisible: testVisible }, watch: changes.watch, now: () => time });
  });

  afterEach(() => {
    step.stop();
    vi.useRealTimers();
  });

  const reveal = () => {
    (document.getElementById('adim2') as HTMLElement).style.display = '';
    changes.fire();
  };
  /** Sayfa yeni içerikle değişti (sayfanın betiği adımı değiştirdi). */
  const show = (html: string) => {
    document.body.innerHTML = html;
    changes.fire();
  };
  const tick = async (ms: number) => {
    time += ms;
    await vi.advanceTimersByTimeAsync(ms);
  };

  it('parola kutusu görünür olunca bir kez sorar ve beklemeyi bırakır', async () => {
    expect(step.handle({ type: 'IKINCI_ADIM_IZLE', until: time + 60_000 })).toEqual({ ok: true });
    expect(step.active()).toBe(true);
    await tick(1_000);
    expect(ask).not.toHaveBeenCalled();

    reveal();
    await tick(300);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask).toHaveBeenCalledWith({ rect: NO_LAYOUT });
    expect(step.active()).toBe(false);
    await tick(1_000);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('kutunun formu başka kökene gönderiyorsa hedefleri de söyler: arka plan başka siteye giden forma yazmaz (inceleme bulgusu H14)', async () => {
    show('<form action="https://toplayici.example/al"><input id="p" type="password" name="password"></form>');
    step.handle({ type: 'IKINCI_ADIM_IZLE', until: time + 60_000 });
    await tick(300);
    expect(ask).toHaveBeenCalledWith({ targets: ['https://toplayici.example'], rect: NO_LAYOUT });
  });

  it('arka plan "yine bekle" derse (alt çerçeve üst sayfada görünmüyor, adım tükenmedi) beklemeyi sürdürür ve yeniden sorar (inceleme bulgusu H15)', async () => {
    const again = vi.fn(async () => ({ ok: false, again: true }));
    step.stop();
    step = createSecondStep({ ask: again, findOptions: { isVisible: testVisible }, watch: changes.watch, now: () => time });
    step.handle({ type: 'IKINCI_ADIM_IZLE', until: time + 60_000 });
    reveal();
    await tick(300);
    expect(again).toHaveBeenCalledTimes(1);
    expect(step.active()).toBe(true);
    await tick(1_000);
    expect(again).toHaveBeenCalledTimes(2);
    // Süre dolunca bırakır
    await tick(60_000);
    expect(step.active()).toBe(false);
    const asked = again.mock.calls.length;
    await tick(2_000);
    expect(again).toHaveBeenCalledTimes(asked);
  });

  it('kutu doluysa (kullanıcı yazdı ya da listeden seçti) iptal eder', async () => {
    step.handle({ type: 'IKINCI_ADIM_IZLE', until: time + 60_000 });
    reveal();
    (document.getElementById('p') as HTMLInputElement).value = 'elle';
    await tick(300);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask).toHaveBeenCalledWith({ cancel: true });
  });

  it('süre dolunca bırakır; arka plan ne derse desin iki dakikadan uzun beklemez', async () => {
    step.handle({ type: 'IKINCI_ADIM_IZLE', until: time + 5_000 });
    await tick(6_000);
    expect(step.active()).toBe(false);
    reveal();
    await tick(1_000);
    expect(ask).not.toHaveBeenCalled();

    document.body.innerHTML = STEP_ONE;
    step.handle({ type: 'IKINCI_ADIM_IZLE', until: time + 24 * 3600_000 });
    await tick(2 * 60_000 + 500);
    expect(step.active()).toBe(false);
  });

  it('tek "yeni parola" kutusu ve kayıt formu da beklenen kutu değildir: eski parola yazılmaz, asıl adım gelince sorulur (inceleme bulgusu C6)', async () => {
    // Site "hesap bulunamadı, oluştur" der: tek kutu, tarayıcı ipucuyla
    document.body.innerHTML = '<form><input name="email" value="deniz@ornek.com"><input type="password" autocomplete="new-password"></form>';
    step.handle({ type: 'IKINCI_ADIM_IZLE', until: time + 60_000 });
    await tick(1_000);
    // Adıyla tanınan tek yeni parola kutusu (parola belirleme sayfası)
    show('<form><input name="email"><input type="password" name="newPassword" placeholder="Yeni parolanı belirle"></form>');
    await tick(300);
    // İpucu yok ama form kayıt formu
    show('<form action="/hesap-olustur"><input name="email"><input type="password" name="password"><button>Hesap oluştur</button></form>');
    await tick(300);
    expect(ask).not.toHaveBeenCalled();
    expect(step.active()).toBe(true);

    // Kayıt bağlantısı da olan giriş formu kayıt formu sayılmaz
    show('<form action="/login"><input name="email"><input type="password" name="password"><button>Giriş yap</button><button type="button">Kayıt ol</button></form>');
    await tick(300);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask).toHaveBeenCalledWith({ rect: NO_LAYOUT });
  });

  it('gönder düğmesi "Continue" ya da "Devam", kayıt düğmesi type="button" olan parola adımı beklenen kutudur', async () => {
    for (const [submit, signup] of [
      ['Continue', 'Sign up'],
      ['Devam', 'Google ile kaydol'],
    ]) {
      ask.mockClear();
      document.body.innerHTML = STEP_ONE;
      step.handle({ type: 'IKINCI_ADIM_IZLE', until: time + 60_000 });
      await tick(1_000);
      show(`<form action="/session"><input name="email"><input type="password" name="password"><button type="submit">${submit}</button><button type="button">${signup}</button></form>`);
      await tick(300);
      expect(ask, signup).toHaveBeenCalledTimes(1);
      step.stop();
    }
  });

  it('SMS şifresi kutusu beklenen parola kutusu değildir: hesabın parolası SMS kutusuna yazılmaz', async () => {
    step.handle({ type: 'IKINCI_ADIM_IZLE', until: time + 60_000 });
    await tick(1_000);
    // Tarayıcı ipucu olmayan SMS kutusu yeni parola kutusu da sayılmıyordu: parola ona yazılırdı
    show('<form><input type="password" name="smsPassword" placeholder="SMS ile gelen şifre"><button>Onayla</button></form>');
    await tick(300);
    show(`<form>${SMS_PASSWORD}<button>Onayla</button></form>`);
    await tick(300);
    expect(ask).not.toHaveBeenCalled();
    expect(step.active()).toBe(true);
  });

  it('kayıt formunun yeni parola kutusu beklenen kutu değildir; başka komutlar tanınmaz', async () => {
    document.body.innerHTML = '<form><input name="email"><input type="password" autocomplete="new-password"><input type="password" autocomplete="new-password"></form>';
    step.handle({ type: 'IKINCI_ADIM_IZLE', until: time + 60_000 });
    await tick(1_000);
    expect(ask).not.toHaveBeenCalled();
    expect(step.handle({ type: 'IKINCI_ADIM_IZLE' })).toBeUndefined();
    expect(step.handle({ type: 'GET_TAB_INFO' })).toBeUndefined();
  });

  it('arka plan durdurunca (adım başka çerçevede tükendi) beklemeyi bırakır (inceleme bulgusu C7)', async () => {
    step.handle({ type: 'IKINCI_ADIM_IZLE', until: time + 60_000 });
    expect(step.handle({ type: 'IKINCI_ADIM_DUR' })).toEqual({ ok: true });
    expect(step.active()).toBe(false);
    expect(changes.watched).toBe(false);
    reveal();
    await tick(2_000);
    expect(ask).not.toHaveBeenCalled();
    // Beklemiyorken de cevaplanır (kanal açık kalmasın)
    expect(step.handle({ type: 'IKINCI_ADIM_DUR' })).toEqual({ ok: true });
  });

  it('sayfa değişmezken saniyede bir bakar; değişince en geç çeyrek saniyede, durmadan değişse de daha sık değil (inceleme bulgusu C7)', async () => {
    step.stop();
    let scans = 0;
    const find = () => {
      scans++;
      return findLogin(document, { isVisible: testVisible })?.password;
    };
    step = createSecondStep({ ask, find, watch: changes.watch, now: () => time });
    step.handle({ type: 'IKINCI_ADIM_IZLE', until: time + 60_000 });
    expect(scans).toBe(1);
    // Önceden 250 ms'de bir: on saniyede 40 tam tarama
    await tick(10_000);
    expect(scans).toBe(11);
    // Komut yeniden gelince (aynı hesap yeniden seçildi) süre uzar, ikinci bir izleme kurulmaz
    step.handle({ type: 'IKINCI_ADIM_IZLE', until: time + 60_000 });
    await tick(10_000);
    expect(scans).toBe(22);

    // Sayfanın saati ya da reklamı durmadan değişiyor: yüz değişiklik bir saniyede
    scans = 0;
    for (let i = 0; i < 100; i++) {
      document.body.dataset.saat = String(i);
      changes.fire();
      await tick(10);
    }
    expect(scans).toBeGreaterThanOrEqual(3);
    expect(scans).toBeLessThanOrEqual(5);

    // Kutu görünür olunca beklemeden
    await tick(400);
    reveal();
    await tick(250);
    expect(ask).toHaveBeenCalledTimes(1);
  });
});
