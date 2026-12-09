import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CapturedLogin } from '../../background/capture';
import { createCapture } from '../../contentScript/capture';
import { findLogin } from '../../contentScript/fields';
import { fillInProgress, fillLogin } from '../../contentScript/fill';
import { SMS_PASSWORD } from './smsField';
import { testVisible } from './testVisible';

// happy-dom'da bütün olaylar güvenilmez (isTrusted false): testte kullanıcı olayları güvenilir, sayfa betiğinin
// olayları işaretlenip güvenilmez sayılır. Eklentinin doldururken gönderdiği olaylar da gerçek tarayıcıdaki gibi güvenilmez.
const scriptEvents = new WeakSet<Event>();
const byName = (name: string) => document.querySelector(`[name="${name}"]`) as HTMLInputElement;

/** Kullanıcı yazar. */
function type(name: string, value: string): void {
  const input = byName(name);
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
}

/** Sayfanın ya da eklentinin betiği yazar (olaylı). */
function scriptType(name: string, value: string): void {
  const input = byName(name);
  input.value = value;
  const event = new Event('input', { bubbles: true, composed: true });
  scriptEvents.add(event);
  input.dispatchEvent(event);
}

function submit(selector = 'form'): void {
  document.querySelector(selector)?.dispatchEvent(new Event('submit', { bubbles: true, composed: true, cancelable: true }));
}

describe('kaydetme için yakalama (sayfa tarafı)', () => {
  let sent: CapturedLogin[];
  let capture: ReturnType<typeof createCapture>;

  beforeEach(() => {
    document.head.innerHTML = '<meta property="og:site_name" content="GitHub">';
    sent = [];
    capture = createCapture({
      pageId: 'sayfa-1',
      send: (captured) => sent.push(captured),
      findOptions: { isVisible: testVisible },
      isTrusted: (event) => !scriptEvents.has(event) && !fillInProgress(),
    });
    capture.start();
  });

  afterEach(() => {
    capture.stop();
    document.body.innerHTML = '';
  });

  it('giriş formu gönderilince kullanıcının yazdığı kullanıcı adı ve parola', () => {
    document.body.innerHTML = '<form><input name="login"><input type="password" name="password"><button>Giriş</button></form>';
    type('login', 'deniz');
    type('password', 'gizli');
    submit();
    expect(sent).toEqual([{ kind: 'giris', username: 'deniz', password: 'gizli', pageId: 'sayfa-1', siteName: 'GitHub', trusted: true }]);
  });

  it('kullanıcı adını sayfa yazdıysa (betikle, sunucudan dolu ya da sonradan değiştirdi) yakalama güvenilir sayılmaz: "Güncelle" çıkmaz (inceleme bulgusu H16)', () => {
    document.body.innerHTML = '<form><input name="login"><input type="password" name="password"></form>';
    scriptType('login', 'deniz');
    type('password', 'gizli');
    submit();
    // Sunucudan dolu gelen kutu
    document.body.innerHTML = '<form><input name="login" value="deniz"><input type="password" name="password"></form>';
    type('password', 'gizli-2');
    submit();
    // Kullanıcı yazdı, sayfa sonradan değiştirdi
    document.body.innerHTML = '<form><input name="login"><input type="password" name="password"></form>';
    type('login', 'ali');
    byName('login').value = 'deniz';
    type('password', 'gizli-3');
    submit();
    expect(sent.map((captured) => [captured.username, captured.password, captured.trusted])).toEqual([
      ['deniz', 'gizli', undefined],
      ['deniz', 'gizli-2', undefined],
      ['deniz', 'gizli-3', undefined],
    ]);
  });

  it('eklentinin doldurduğu kullanıcı adı güvenilir; sayfa sonradan değiştirirse değil', async () => {
    document.body.innerHTML = '<form><input name="login"><input type="password" name="password"></form>';
    const fields = findLogin(document, { isVisible: testVisible });
    expect(fields && (await fillLogin(fields, 'deniz', ''))).toBe(true);
    type('password', 'kullanicinin-yazdigi');
    submit();
    expect(sent).toEqual([expect.objectContaining({ kind: 'giris', username: 'deniz', password: 'kullanicinin-yazdigi', trusted: true })]);

    byName('login').value = 'baska';
    type('password', 'yeniden');
    submit();
    expect(sent[1]).toMatchObject({ username: 'baska', password: 'yeniden' });
    expect(sent[1]).not.toHaveProperty('trusted');
  });

  it('SMS şifresi ve parola kutusundaki doğrulama kodu parola diye yakalanmaz; SMS şifresi parolayla aynı formdaysa giriş parola değiştirme sanılmaz', () => {
    document.body.innerHTML = `<form>${SMS_PASSWORD}<button>Onayla</button></form>`;
    type('SmsPassword', '123456');
    submit();
    document.body.innerHTML = '<form><input type="password" name="kod" autocomplete="one-time-code"><button>Doğrula</button></form>';
    type('kod', '654321');
    submit();
    expect(sent).toEqual([]);

    document.body.innerHTML =
      '<form><input name="musteriNo"><input type="password" name="sifre"><input type="password" name="smsSifre" placeholder="SMS Şifresi"><button>Giriş</button></form>';
    type('musteriNo', '12345678');
    type('sifre', 'gizli');
    type('smsSifre', '987654');
    submit();
    expect(sent).toEqual([{ kind: 'giris', username: '12345678', password: 'gizli', pageId: 'sayfa-1', siteName: 'GitHub', trusted: true }]);
  });

  it('eklentinin doldurduğu ya da sayfanın betikle yazdığı parola yakalanmaz', () => {
    document.body.innerHTML = '<form><input name="login"><input type="password" name="password"></form>';
    scriptType('login', 'deniz');
    scriptType('password', 'doldurulan');
    submit();
    expect(sent).toEqual([]);
  });

  it('kullanıcı yazdıktan sonra sayfa değeri değiştirdiyse yakalanmaz', () => {
    document.body.innerHTML = '<form><input name="login"><input type="password" name="password"></form>';
    type('login', 'deniz');
    type('password', 'gizli');
    byName('password').value = 'sayfanin-koydugu';
    submit();
    expect(sent).toEqual([]);
  });

  it('kayıt formu: yeni parola ve tekrarı aynıysa kayıt; tutmuyorsa hiçbir şey', () => {
    document.body.innerHTML = `<form><input type="email" name="email">
      <input type="password" name="password" autocomplete="new-password"><input type="password" name="password2" autocomplete="new-password"></form>`;
    type('email', 'deniz@ornek.com');
    type('password', 'yeni-sifre');
    type('password2', 'yeni-sifre');
    submit();
    expect(sent).toEqual([expect.objectContaining({ kind: 'kayit', username: 'deniz@ornek.com', password: 'yeni-sifre' })]);

    type('password2', 'yeni-sifree');
    submit();
    expect(sent).toHaveLength(1);
  });

  it('parola değiştirme: mevcut parola ve yeni parola; kaydı mevcut parola seçer, onu sayfa yazdıysa güvenilir değil', () => {
    document.body.innerHTML = `<form><input type="password" name="current_password">
      <input type="password" name="new_password"><input type="password" name="new_password_confirm"></form>`;
    type('current_password', 'eski');
    type('new_password', 'yeni');
    type('new_password_confirm', 'yeni');
    submit();
    expect(sent).toEqual([expect.objectContaining({ kind: 'degistir', currentPassword: 'eski', password: 'yeni', username: undefined, trusted: true })]);

    scriptType('current_password', 'sayfanin-yazdigi');
    type('new_password', 'yeni-2');
    type('new_password_confirm', 'yeni-2');
    submit();
    expect(sent[1]).toMatchObject({ kind: 'degistir', currentPassword: 'sayfanin-yazdigi', password: 'yeni-2' });
    expect(sent[1]).not.toHaveProperty('trusted');
  });

  it('çok adımlı girişin ilk adımı: sadece kullanıcı adı; kullanıcının yazdığı ya da eklentinin doldurduğu, sayfanın yazdığı değil', async () => {
    document.body.innerHTML = '<form><input type="email" name="identifier" autocomplete="username"><button>İleri</button></form>';
    type('identifier', 'deniz@ornek.com');
    submit();
    expect(sent).toEqual([expect.objectContaining({ kind: 'kullanici-adi', username: 'deniz@ornek.com' })]);

    document.body.innerHTML = '<form><input type="email" name="identifier" autocomplete="username"><button>İleri</button></form>';
    scriptType('identifier', 'sayfa@ornek.com');
    submit();
    expect(sent).toHaveLength(1);

    const fields = findLogin(document, { isVisible: testVisible });
    expect(fields && (await fillLogin(fields, 'listeden@ornek.com', ''))).toBe(true);
    submit();
    expect(sent[1]).toMatchObject({ kind: 'kullanici-adi', username: 'listeden@ornek.com' });
  });

  it('parola kutusu olmayan formda sadece kullanıcı adına benzeyen kutu yakalanır: sohbet, yorum ve destek metni değil (inceleme bulgusu C8)', () => {
    // Destek formu: "Gönder" düğmesi, kutuda kullanıcı adı ipucu yok
    document.body.innerHTML = '<form action="/destek"><input name="mesaj" placeholder="Mesajınızı yazın"><button>Gönder</button></form>';
    type('mesaj', 'Siparişim 3 gündür gelmedi');
    submit();
    // Formsuz sohbet kutusu: Enter
    document.body.innerHTML = '<div class="sohbet"><input name="text" placeholder="Bir şey yaz"><button>Gönder</button></div>';
    type('text', 'merhaba');
    byName('text').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true }));
    expect(sent).toEqual([]);

    // Telefonla giriş (kullanıcı adı sözcüğü) ve ipucu olmayan ama giriş formundaki kutu yakalanır
    document.body.innerHTML = '<form><input name="phone" type="tel"><button>Devam</button></form>';
    type('phone', '5321234567');
    submit();
    document.body.innerHTML = '<form action="/login"><input name="alan1"><button>İleri</button></form>';
    type('alan1', 'deniz');
    submit();
    expect(sent.map((captured) => [captured.kind, captured.username])).toEqual([
      ['kullanici-adi', '5321234567'],
      ['kullanici-adi', 'deniz'],
    ]);
  });

  it('formsuz sayfa (1000Kitap): giriş düğmesine tıklama ve parola alanında Enter', () => {
    document.body.innerHTML = `<div class="giris"><input name="eposta" placeholder="E-posta veya kullanıcı adı">
      <input type="password" name="sifre"><button role="button"><span>Giriş Yap</span></button></div>`;
    type('eposta', 'deniz');
    type('sifre', 'gizli');
    document.querySelector('span')?.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(sent).toEqual([expect.objectContaining({ kind: 'giris', username: 'deniz', password: 'gizli' })]);

    type('sifre', 'gizli2');
    byName('sifre').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true }));
    expect(sent).toHaveLength(2);
    expect(sent[1]).toMatchObject({ password: 'gizli2' });
  });

  it('düğmeye tıklama ve form gönderimi aynı gönderim: bir kez iletilir; parolayı göster düğmesi yakalamaz', () => {
    document.body.innerHTML = `<form><input name="login"><input type="password" name="password">
      <button type="button" id="goster">Göster</button><button type="button" id="giris">Oturum aç</button></form>`;
    type('login', 'deniz');
    type('password', 'gizli');
    document.getElementById('goster')?.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(sent).toEqual([]);
    document.getElementById('giris')?.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    submit();
    expect(sent).toHaveLength(1);
  });

  it('gölge DOM\'daki form: gönderim olayı document\'a ulaşmaz, gönder düğmesinden yakalanır', () => {
    const host = document.createElement('giris-bileseni');
    document.body.append(host);
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<form><input name="email" type="email"><input type="password" name="password"><button>Giriş yap</button></form>';
    for (const [name, value] of [['email', 'deniz@ornek.com'], ['password', 'gizli']]) {
      const input = root.querySelector(`[name="${name}"]`) as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    }
    root.querySelector('button')?.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(sent).toEqual([expect.objectContaining({ kind: 'giris', username: 'deniz@ornek.com', password: 'gizli' })]);
  });

  it('sayfanın ürettiği tıklama ve Enter yakalamaz', () => {
    document.body.innerHTML = '<div><input name="login"><input type="password" name="password"><button>Giriş</button></div>';
    type('login', 'deniz');
    type('password', 'gizli');
    const click = new MouseEvent('click', { bubbles: true, composed: true });
    scriptEvents.add(click);
    document.querySelector('button')?.dispatchEvent(click);
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true });
    scriptEvents.add(enter);
    byName('password').dispatchEvent(enter);
    expect(sent).toEqual([]);
  });
});
