import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CapturedLogin } from '../../background/capture';
import { createCapture } from '../../contentScript/capture';
import {
  findLogin,
  findLoginFor,
  findOneTimeCode,
  inlineFieldOf,
  isPasswordField,
  isSignupPassword,
  mayBeFillable,
  oneTimeCodeScore,
} from '../../contentScript/fields';
import { testVisible } from './testVisible';

// Yanlış tanıma (CHROME_EKLENTISI.md 6.2): eklentinin giriş alanı, parola ya da doğrulama kodu sanmaması gereken kutular
// ve sanması gereken ama kaçırdığı kutular. Örnekler sitelerden kopyalanmadı: yaygın biçimlerin küçültülmüş halleri.

const options = { isVisible: testVisible };
const login = () => findLogin(document, options);
const code = () => findOneTimeCode(document, options);
const byId = (id: string) => document.getElementById(id) as HTMLInputElement;

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('kart bilgileri ne parola ne kullanıcı adı ne doğrulama kodudur', () => {
  const cardForm = (cvv: string) => `
    <form action="/odeme">
      <input id="ad" name="cardholder" autocomplete="cc-name" placeholder="Kart üzerindeki isim">
      <input id="no" name="cardnumber" autocomplete="cc-number" inputmode="numeric" placeholder="Kart numarası">
      <input id="skt" name="exp" autocomplete="cc-exp" placeholder="AA/YY" maxlength="5">
      ${cvv}
      <button>Öde</button>
    </form>`;

  it('kart güvenlik kodu metin kutusunda doğrulama kodu sayılmaz', () => {
    const cvvs = [
      '<input id="g" type="tel" name="cc-csc" aria-label="Security code" maxlength="4">',
      '<input id="g" type="text" autocomplete="cc-csc" placeholder="Güvenlik kodu" maxlength="3">',
      '<input id="g" type="tel" name="cvc" placeholder="CVC" maxlength="3">',
      '<label for="g">Güvenlik kodu</label><input id="g" type="tel" name="cardCvv" maxlength="3">',
      '<label for="g">Kart güvenlik kodu</label><input id="g" type="tel" maxlength="3">',
    ];
    for (const cvv of cvvs) {
      document.body.innerHTML = cardForm(cvv);
      expect(code(), cvv).toBeNull();
      expect(login(), cvv).toBeNull();
      // Kutunun kendisi kart kutusu: odaklanınca sayfa taranmaz
      expect(mayBeFillable(byId('g')), cvv).toBe(false);
    }
    // Kutunun kendisinde kart ipucu yok, formda kart numarası var
    document.body.innerHTML = cardForm('<label for="g">Security code</label><input id="g" type="tel" name="securityCode" maxlength="4">');
    expect(code()).toBeNull();
    expect(login()).toBeNull();
  });

  it('kart numarası ve son kullanma tarihi kullanıcı adı değildir', () => {
    document.body.innerHTML = cardForm('');
    for (const id of ['ad', 'no', 'skt']) expect(findLoginFor(byId(id), options), id).toBeNull();
  });

  it('kartsız formdaki güvenlik kodu (iki adımlı doğrulama) doğrulama kodu kalır', () => {
    document.body.innerHTML = '<form action="/dogrula"><label for="g">Güvenlik kodu</label><input id="g" inputmode="numeric" maxlength="6"><button>Doğrula</button></form>';
    expect(code()).toEqual([byId('g')]);
  });
});

describe('resimli doğrulama (captcha) doğrulama kodu değildir', () => {
  it('resmin yanındaki "Güvenlik kodu" kutusu', () => {
    const captchas = [
      '<img src="/Captcha.ashx?r=1" alt=""><label for="k">Güvenlik kodu</label><input id="k" name="guvenlikKodu" maxlength="6">',
      '<label for="k">Resimdeki güvenlik kodu</label><input id="k" maxlength="6">',
      '<input id="k" placeholder="Doğrulama kodu (resimdeki karakterler)" maxlength="6">',
      '<div><img src="/guvenlik-resmi?t=123"></div><div><input id="k" name="captchaCode" placeholder="Güvenlik kodu"></div>',
      '<div><canvas width="120" height="40"></canvas></div><div><input id="k" placeholder="Güvenlik kodu" maxlength="5"></div>',
      '<input id="k" placeholder="Enter the characters in the image" name="code" maxlength="6">',
    ];
    for (const html of captchas) {
      document.body.innerHTML = `<form action="/giris"><input name="username"><input type="password" name="password"><div>${html}</div><button>Giriş</button></form>`;
      expect(code(), html).toBeNull();
      // Giriş alanları yine bulunur, captcha kutusu kullanıcı adı olmaz
      expect(login()?.username?.name, html).toBe('username');
    }
  });

  it('sabit bir resmin (logo) yanındaki doğrulama kodu kutusu kod kalır', () => {
    document.body.innerHTML =
      '<form action="/dogrula"><img src="/img/logo.svg" alt="Logo"><label for="k">Doğrulama kodu</label><input id="k" maxlength="6"><button>Doğrula</button></form>';
    expect(code()).toEqual([byId('k')]);
  });
});

describe('kod geçen ama doğrulama kodu olmayan kutular', () => {
  it('kampanya, kupon, rezervasyon, şube, sipariş, takip ve hediye kartı kodları', () => {
    const notCodes = [
      '<label for="k">Kampanya kodu</label><input id="k" maxlength="8">',
      '<label for="k">Kupon kodu</label><input id="k" maxlength="8">',
      '<label for="k">Rezervasyon kodu (PNR)</label><input id="k" maxlength="6">',
      '<label for="k">Şube kodu</label><input id="k" inputmode="numeric" maxlength="4">',
      '<label for="k">Sipariş numarası</label><input id="k" inputmode="numeric" maxlength="10">',
      '<label for="k">Kargo takip kodu</label><input id="k" maxlength="10">',
      '<input id="k" name="promoCode" placeholder="Promo code" maxlength="8">',
      '<input id="k" name="giftCardCode" placeholder="Gift card code" maxlength="10">',
      '<input id="k" name="bookingCode" placeholder="Booking code" maxlength="6">',
      '<input id="k" name="trackingCode" placeholder="Tracking code" maxlength="10">',
      '<input id="k" name="orderCode" placeholder="Order code" inputmode="numeric" maxlength="8">',
      '<input id="k" name="branchCode" placeholder="Branch code" inputmode="numeric" maxlength="4">',
    ];
    for (const html of notCodes) {
      document.body.innerHTML = `<form>${html}<button>Uygula</button></form>`;
      expect(code(), html).toBeNull();
    }
  });
});

describe('kayıt formu: tekrarlı iki parola kutusu yeni paroladır', () => {
  const signup = (button: string) => `
    <form action="/islem">
      <input name="name" placeholder="Ad soyad">
      <input id="e" name="email" type="email" placeholder="E-posta">
      <input id="p1" type="password" name="password" placeholder="Şifre">
      <input id="p2" type="password" name="password2" placeholder="Şifre tekrar">
      <button>${button}</button>
    </form>`;

  it('ipucu olmayan kayıt formunda parola kutusuna hesap listesi açılmaz', () => {
    for (const button of ['Üye Ol', 'Kayıt ol', 'Sign up', 'Devam']) {
      document.body.innerHTML = signup(button);
      const fields = login();
      expect(fields?.password, button).toBeUndefined();
      expect(isSignupPassword(byId('p1'), options), button).toBe(true);
      expect(findLoginFor(byId('p1'), options)?.password, button).toBeUndefined();
    }
  });

  it('parola değiştirme formunda mevcut parola yine seçilir', () => {
    document.body.innerHTML = `
      <form><input id="m" type="password" placeholder="Şifre"><input type="password" placeholder="Yeni şifre"><input type="password" placeholder="Yeni şifre tekrar"></form>`;
    expect(login()?.password).toBe(byId('m'));
  });
});

describe('parola sözcüğü geçen ama parola olmayan metin kutuları', () => {
  it('cümle içinde şifre ya da "pass" geçen metin kutusu parola değildir', () => {
    const notPasswords = [
      '<input type="text" placeholder="E-postanı gir, şifre sıfırlama bağlantısı gönderelim">',
      '<input type="text" name="email" placeholder="Şifreni unuttuysan e-posta adresini yaz">',
      '<input type="text" placeholder="Boarding pass no">',
      '<input type="text" name="passportNo" placeholder="Passport no">',
      '<input type="text" placeholder="Season pass number">',
    ];
    for (const html of notPasswords) {
      document.body.innerHTML = html;
      expect(isPasswordField(document.querySelector('input')!), html).toBe(false);
    }
  });

  it('odaklanınca parola kutusuna dönen metin kutusu parola kalır', () => {
    const passwords = [
      '<input type="text" name="password" placeholder="Şifre">',
      '<label for="p">Şifre</label><input type="text" id="p">',
      '<input type="text" placeholder="Parolanız">',
      '<input type="text" placeholder="Enter your password">',
    ];
    for (const html of passwords) {
      document.body.innerHTML = html;
      expect(isPasswordField(document.querySelector('input')!), html).toBe(true);
    }
  });
});

describe('tek seferlik şifre ve gönderilen kod parola değildir', () => {
  it('parola kutusunda da hesap listesi açılmaz', () => {
    const notPasswords = [
      '<label for="t">Tek seferlik şifre</label><input type="password" id="t">',
      '<input type="password" placeholder="Tek kullanımlık şifre">',
      '<input type="password" placeholder="Cep telefonunuza gönderilen şifreyi giriniz">',
      '<input type="password" aria-label="Enter the passcode we sent">',
      '<input type="password" aria-label="One-time passcode">',
      '<input type="password" placeholder="OTP">',
    ];
    for (const html of notPasswords) {
      document.body.innerHTML = `<form action="/giris">${html}<button>Onayla</button></form>`;
      expect(isPasswordField(document.querySelector('input')!), html).toBe(false);
      expect(login(), html).toBeNull();
    }
  });

  it('metin kutusundaki tek seferlik şifre doğrulama kodudur', () => {
    for (const html of ['<input id="k" placeholder="Tek seferlik şifre" maxlength="6">', '<input id="k" placeholder="One-time passcode" maxlength="6">']) {
      document.body.innerHTML = `<form>${html}</form>`;
      expect(code(), html).toEqual([byId('k')]);
      expect(login(), html).toBeNull();
    }
  });
});

describe('giriş olmayan formlardaki e-posta ve telefon kutuları', () => {
  it('ödeme, adres, iletişim ve e-posta değiştirme formlarında kullanıcı adı aranmaz', () => {
    const forms = [
      // Ödeme: adres ve kart kutuları
      `<form action="/odeme"><input type="email" name="email" placeholder="E-posta"><input type="tel" name="phone" placeholder="Telefon">
        <input name="address1" autocomplete="address-line1" placeholder="Adres"><input name="city" placeholder="Şehir"><button>Devam</button></form>`,
      `<form><input type="email" name="email"><input name="cardnumber" placeholder="Kart numarası"><button>Öde</button></form>`,
      // İletişim formu: mesaj kutusu
      `<form><input type="email" name="email" placeholder="E-posta"><textarea name="message" placeholder="Mesajınız"></textarea><button>Gönder</button></form>`,
      // Ayarlar: e-posta değiştirme
      `<form><label for="y">Yeni e-posta adresi</label><input id="y" type="email" name="newEmail"><button>E-postayı değiştir</button></form>`,
      `<form><input type="email" name="email" placeholder="New email address"><button>Update</button></form>`,
      // IBAN
      `<form><input name="iban" placeholder="Account number (IBAN)"><input name="holder" placeholder="Hesap sahibi"><button>Kaydet</button></form>`,
    ];
    for (const html of forms) {
      document.body.innerHTML = html;
      expect(login(), html).toBeNull();
    }
  });

  it('çok adımlı girişin ilk adımı yine bulunur', () => {
    document.body.innerHTML = `<form action="/giris"><input id="u" type="email" name="email" placeholder="E-posta"><button>Devam</button></form>`;
    expect(login()?.username).toBe(byId('u'));
  });

  it('parolasız kullanıcı adı giriş ipucu yoksa kesin değildir: simge ancak sitede hesap varsa çıkar', () => {
    const confirmed = [
      `<form action="/giris"><input id="u" type="email" name="email"><button>Devam</button></form>`,
      `<form><input id="u" type="email" name="identifier" autocomplete="username"><button>İleri</button></form>`,
      `<form><input id="u" name="email"><input type="password" name="password"></form>`,
    ];
    for (const html of confirmed) {
      document.body.innerHTML = html;
      expect(login()?.username, html).toBe(byId('u'));
      expect(login()?.unconfirmed, html).toBeUndefined();
    }
    const unconfirmed = [
      `<form><label for="u">Email or Phone</label><input id="u" name="accountName"><button>Continue</button></form>`,
      `<div><input id="u" type="email" placeholder="E-posta"><div role="button">Devam</div></div>`,
    ];
    for (const html of unconfirmed) {
      document.body.innerHTML = html;
      expect(login()?.username, html).toBe(byId('u'));
      expect(login()?.unconfirmed, html).toBe(true);
    }
  });
});

describe('sayfayı saran tek form (ASP.NET)', () => {
  it('alttaki bülten düğmesi bütün formu bülten saydırmaz: giriş kutusu bulunur, bülten kutusu bulunmaz', () => {
    document.body.innerHTML = `
      <form id="aspnetForm" action="/Default.aspx">
        <header><div role="search"><input name="q" placeholder="Ara"></div></header>
        <main><div class="kutu"><label for="u">E-posta veya telefon</label><input id="u" name="ctl00$Kullanici"><button>Devam</button></div></main>
        <footer><div class="bulten"><input id="b" type="email" name="ctl00$BultenEposta" placeholder="E-posta adresiniz"><button>Abone ol</button></div></footer>
      </form>`;
    expect(login()?.username).toBe(byId('u'));
    expect(findLoginFor(byId('b'), options)).toBeNull();
  });
});

describe('yönetim panelindeki gizli anahtarlar giriş parolası değildir', () => {
  const secrets = [
    '<input id="s" type="password" name="apiSecret" placeholder="API secret">',
    '<input id="s" type="password" aria-label="Access token">',
    '<input id="s" type="password" name="client_secret" placeholder="Client secret">',
    '<input id="s" type="password" placeholder="Webhook secret">',
    '<input id="s" type="password" name="apiKey" placeholder="API key">',
  ];

  it('hesap listesi açılmaz', () => {
    for (const html of secrets) {
      document.body.innerHTML = `<form><input name="name" placeholder="Name">${html}<button>Save</button></form>`;
      expect(isPasswordField(byId('s')), html).toBe(false);
      expect(login(), html).toBeNull();
    }
  });

  describe('kaydetme önerisi çıkmaz', () => {
    let sent: CapturedLogin[];
    let capture: ReturnType<typeof createCapture>;
    beforeEach(() => {
      sent = [];
      capture = createCapture({ pageId: 'sayfa', send: (item) => sent.push(item), findOptions: options, isTrusted: () => true });
      capture.start();
    });
    afterEach(() => capture.stop());

    it('gizli anahtar kaydedilen formda', () => {
      for (const html of secrets) {
        document.body.innerHTML = `<form><input name="name" placeholder="Name">${html}<button>Save</button></form>`;
        const secret = byId('s');
        secret.value = 'sk_live_123';
        secret.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
        document.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      }
      expect(sent).toEqual([]);
    });
  });
});

describe('form ipuçları sözcük içinde aranmaz', () => {
  it('"author", "authorize" ve "designinspiration" giriş formu sayılmaz', () => {
    for (const attrs of ['class="author-box"', 'action="/authorize"', 'id="designinspiration"', 'class="bloginfo"', 'id="designing-tips"']) {
      // İpucu olmayan kutu ancak giriş formunda kullanıcı adıdır
      document.body.innerHTML = `<form ${attrs}><input name="j_id"><button>Gönder</button></form>`;
      expect(login(), attrs).toBeNull();
    }
  });

  it('gerçek ipuçları sözcük olarak ya da sözcüğün başında ve sonunda tutar', () => {
    for (const attrs of ['action="/auth/start"', 'id="loginForm"', 'class="userlogin"', 'action="/uyegiris.aspx"', 'id="frm-signin"']) {
      document.body.innerHTML = `<form ${attrs}><input id="u" name="j_id"><button>Gönder</button></form>`;
      expect(login()?.username, attrs).toBe(byId('u'));
    }
  });

  it('bitişik yazılmış kimlikte kullanıcı sözcüğünden sonra gelen giriş ipucu tutar', () => {
    for (const attrs of ['class="userloginform"', 'id="kullanicigirisi"', 'action="/uyegirisformu.aspx"', 'id="memberSigninBox"', 'class="musterioturumu"']) {
      document.body.innerHTML = `<form ${attrs}><input id="u" name="j_id"><button>Gönder</button></form>`;
      expect(login()?.username, attrs).toBe(byId('u'));
    }
  });
});

describe('tek harfli kutu dizileri', () => {
  it('rakam beklemeyen beş harflik kelime oyunu doğrulama kodu sayılmaz', () => {
    document.body.innerHTML = `<div class="satir">${Array.from({ length: 5 }, (_, i) => `<input id="h${i}" maxlength="1" aria-label="Harf ${i + 1}">`).join('')}</div>`;
    expect(code()).toBeNull();
  });

  it('rakam bekleyen ya da tarayıcı ipuçlu hane kutuları kod kalır', () => {
    for (const attrs of ['inputmode="numeric"', 'type="tel"', 'type="number"', 'pattern="[0-9]"']) {
      document.body.innerHTML = `<div>${Array.from({ length: 6 }, (_, i) => `<input id="h${i}" maxlength="1" ${attrs}>`).join('')}</div>`;
      expect(code()?.length, attrs).toBe(6);
    }
    document.body.innerHTML = `<div>${Array.from({ length: 6 }, (_, i) => `<input id="h${i}" maxlength="1"${i === 0 ? ' autocomplete="one-time-code"' : ''}>`).join('')}</div>`;
    expect(code()?.length).toBe(6);
  });
});

describe('23 Aralık 2026 incelemesi: kaçırılan giriş alanları', () => {
  it('kullanıcı adı sözcüğü de olan "Kart No" kutusu kullanıcı adıdır', () => {
    // 24 Aralık 2026 incelemesi: e-posta ya da telefonla birlikte kart numarası diyen giriş kutusu
    for (const label of ['Müşteri No / Kart No', 'TC Kimlik / Kart No', 'Customer or card number', 'Card number or email', 'E-posta ya da kart numarası', 'Telefon veya kart no']) {
      document.body.innerHTML = `<form action="/Default.aspx"><label for="u">${label}</label><input id="u" name="ctl00$Kutu1"><input id="p" type="password" name="ctl00$Kutu2"><button>Giriş</button></form>`;
      expect(login()?.username, label).toBe(byId('u'));
      expect(login()?.password, label).toBe(byId('p'));
      // Parolasız ilk adım
      document.body.innerHTML = `<form action="/Default.aspx"><label for="u">${label}</label><input id="u" name="ctl00$Kutu1"><button>Devam</button></form>`;
      expect(login()?.username, label).toBe(byId('u'));
    }
    // Yalnız kart numarası diyen kutu kullanıcı adı değildir
    document.body.innerHTML = `<form><label for="u">Kart No</label><input id="u" name="ctl00$Kutu1"><button>Devam</button></form>`;
    expect(login()).toBeNull();
  });

  it('ASP.NET\'in gönderme bağlantısı kutunun öbeğini sınırlar: başka yerdeki yorum kutusu ilk adımı gizlemez', () => {
    const controls = [
      `<a id="ctl00_btnDevam" href="javascript:__doPostBack('ctl00$btnDevam','')">Devam</a>`,
      `<span role="button" tabindex="0">Devam</span>`,
      `<input type="button" value="Devam" onclick="__doPostBack('ctl00$btnDevam','')">`,
    ];
    for (const control of controls) {
      document.body.innerHTML = `
        <form id="aspnetForm" action="/Default.aspx">
          <div class="giris"><label for="u">Müşteri numarası</label><input id="u" name="ctl00$Musteri">${control}</div>
          <div class="yorum"><textarea name="ctl00$Yorum"></textarea><a href="javascript:__doPostBack('ctl00$btnYorum','')">Yorum gönder</a></div>
        </form>`;
      expect(login()?.username, control).toBe(byId('u'));
    }
    // Bülten bağlantısı da öbeğinin düğmesidir: bülten kutusu kullanıcı adı olmaz
    document.body.innerHTML = `
      <form id="aspnetForm" action="/Default.aspx">
        <div class="alt"><input id="b" type="email" name="ctl00$Eposta" placeholder="E-posta adresiniz"><a href="javascript:__doPostBack('ctl00$btnAbone','')">Abone ol</a></div>
        <div><textarea name="ctl00$Yorum"></textarea></div>
      </form>`;
    expect(findLoginFor(byId('b'), options)).toBeNull();
  });

  it('cümle içindeki "tekrar" ve "verify" e-posta kutusunu e-posta tekrarı yapmaz', () => {
    for (const label of ['Tekrar hoş geldin! E-posta', 'Verify your email']) {
      document.body.innerHTML = `<form><label for="u">${label}</label><input id="u" type="email" name="email"><button>Devam</button></form>`;
      expect(login()?.username, label).toBe(byId('u'));
    }
    // E-postanın kendisini niteleyen sözcük: değiştirme ya da tekrar kutusu
    for (const html of [
      '<label for="u">E-posta tekrar</label><input id="u" type="email" name="x">',
      '<input id="u" type="email" name="confirmEmail">',
      '<input id="u" type="email" placeholder="Confirm e-mail">',
    ]) {
      document.body.innerHTML = `<form>${html}<button>Devam</button></form>`;
      expect(login(), html).toBeNull();
    }
  });

  it('görünmeyen parola tekrarı kutusu giriş formunu kayıt formu yapmaz', () => {
    document.body.innerHTML = `
      <form action="/islem">
        <input id="u" name="email" placeholder="E-posta">
        <input id="p" type="password" name="password" placeholder="Şifre">
        <input type="password" name="password_confirm" style="display:none">
        <button>Devam</button>
      </form>`;
    expect(login()?.password).toBe(byId('p'));
    expect(isSignupPassword(byId('p'), options)).toBe(false);
  });
});

describe('giriş formundaki kayıt bağlantısı formu kayıt formu yapmaz (alan içi simge)', () => {
  const icon = (id: string) => inlineFieldOf(byId(id), options)?.mode;

  it('ilk adımın e-posta kutusu: "İleri" gönderir, "Hesap oluştur" type="button" düğme', () => {
    for (const [create, next, hint] of [
      ['Create account', 'Next', ''],
      ['Hesap oluştur', 'İleri', ' autocomplete="email"'],
    ]) {
      document.body.innerHTML = `<form action="/identify"><input type="email" name="email" id="u"${hint}><button type="button">${create}</button><button type="submit">${next}</button></form>`;
      expect(icon('u'), create).toBe('giris');
    }
  });

  it('sayfayı saran ASP.NET formu: giriş __doPostBack bağlantısı, alttaki bültenin düğmesi "Kaydol"', () => {
    document.body.innerHTML = `
      <form id="form1" action="./Default.aspx">
        <div class="login"><input type="text" name="txtuser" id="u"><input type="password" name="txtpass" id="p"><a href="javascript:__doPostBack('btnLogin','')">Giriş Yap</a></div>
        <div class="footer"><input type="email" name="txtbulten"><input type="submit" value="Kaydol"></div>
      </form>`;
    expect(icon('u')).toBe('giris');
    expect(icon('p')).toBe('giris');
  });

  it('parolalı form: "Continue" ya da "Devam" gönderir, kayıt düğmesi type="button"', () => {
    for (const [user, submit, signup] of [
      ['<input type="email" name="email" id="u">', 'Continue', 'Sign up'],
      ['<input type="text" name="username" id="u">', 'Devam', 'Google ile kaydol'],
    ]) {
      document.body.innerHTML = `<form action="/session">${user}<input type="password" name="password" id="p"><button type="submit">${submit}</button><button type="button">${signup}</button></form>`;
      expect(icon('u'), signup).toBe('giris');
      expect(icon('p'), signup).toBe('giris');
      // Parola kutusu kayıt kutusu da değildir: çok adımlı girişte yazılır
      expect(isSignupPassword(byId('p'), options), signup).toBe(false);
    }
  });

  it('kayıt diyen gönder düğmesi formu yine kayıt formu yapar', () => {
    document.body.innerHTML = `<form action="/identify"><input type="email" name="email" id="u"><button type="button">Giriş yap</button><button type="submit">Hesap oluştur</button></form>`;
    expect(icon('u')).toBeUndefined();
    document.body.innerHTML = `<form><input type="text" name="username" id="u"><input type="password" name="password" id="p"><button type="submit">Sign up</button><button type="button">Continue</button></form>`;
    expect(icon('u')).toBeUndefined();
    expect(icon('p')).toBeUndefined();
    expect(isSignupPassword(byId('p'), options)).toBe(true);
  });
});

describe('24 Aralık 2026 incelemesi: açık doğrulama kodu ifadesi', () => {
  it('"mesaj" ve "karakter" geçen doğrulama kodu kutusu kod kalır', () => {
    for (const label of [
      'Telefonunuza gelen mesajdaki doğrulama kodunu girin',
      'Telefonunuza gönderilen doğrulama kodunu girin',
      'Enter the verification code from the text message',
      'Enter the 6-character verification code',
      '6 karakterlik doğrulama kodu',
    ]) {
      document.body.innerHTML = `<label for="k">${label}</label><input id="k" inputmode="numeric" maxlength="6">`;
      expect(oneTimeCodeScore(byId('k')), label).toBe(2);
      expect(inlineFieldOf(byId('k'), options)?.mode, label).toBe('kod');
    }
  });

  it('resimdeki karakterler yine captcha, mesaj kutusu yine kod değil', () => {
    for (const html of [
      '<input id="k" placeholder="Resimdeki karakterleri girin" maxlength="6">',
      '<input id="k" placeholder="Type the characters you see in the picture" maxlength="6">',
      '<input id="k" name="message" placeholder="Mesajınız" maxlength="6">',
    ]) {
      document.body.innerHTML = html;
      expect(oneTimeCodeScore(byId('k')), html).toBe(0);
    }
  });
});

describe('24 Aralık 2026 incelemesi: parola kutusunun yanındaki betik bağlantıları', () => {
  it('"Şifremi unuttum" ve "Hesap oluştur" bağlantıları formun asıl "Giriş" düğmesini gizlemez', () => {
    document.body.innerHTML = `<form action="/default.aspx"><input id="u" name="user" placeholder="Kullanıcı adı"><div class="pw"><input id="p" type="password" name="pass"><div class="links"><a href="javascript:void(0)">Şifremi unuttum</a> <a href="javascript:void(0)">Hesap oluştur</a></div></div><button type="submit">Giriş</button></form>`;
    expect(inlineFieldOf(byId('u'), options)?.mode).toBe('giris');
    expect(inlineFieldOf(byId('p'), options)?.mode).toBe('giris');
    expect(isSignupPassword(byId('p'), options)).toBe(false);
  });
});

describe('24 Aralık 2026 incelemesi: uzaktaki resim captcha sayılmaz', () => {
  it('Next.js logosu ya da Gravatar yanındaki doğrulama kodu kutusu kod kalır', () => {
    for (const html of [
      `<form action="/dogrula"><div><img src="/_next/image?url=%2Flogo.png&w=64" alt="Acme"><label for="k">Verification code</label><input id="k" inputmode="numeric" maxlength="6"></div><button>Verify</button></form>`,
      `<form action="/session/two-factor"><div class="user"><img src="https://www.gravatar.com/avatar/abc?s=80" alt="">ali@example.com</div><div><label for="k">Two-factor code</label><input id="k" inputmode="numeric" maxlength="6"></div><button>Verify</button></form>`,
    ]) {
      document.body.innerHTML = html;
      expect(code(), html).toEqual([byId('k')]);
      expect(inlineFieldOf(byId('k'), options)?.mode, html).toBe('kod');
    }
  });

  it('kutunun hemen yanındaki ya da yenile düğmeli üretilmiş resim yine captcha', () => {
    for (const html of [
      '<div><img src="/guvenlik-resmi?t=123"><input id="k" placeholder="Güvenlik kodu" maxlength="5"></div>',
      '<div><span><img src="/kod.aspx?t=123"></span><a href="#" title="Yenile">↻</a><label for="k">Güvenlik kodu</label><input id="k" maxlength="5"></div>',
      '<div><img src="/verify-image?t=9"><button type="button" aria-label="Refresh">⟳</button><label for="k">Security code</label><input id="k" maxlength="6"></div>',
    ]) {
      document.body.innerHTML = `<form action="/giris"><input name="username"><input type="password" name="password">${html}<button>Giriş</button></form>`;
      expect(code(), html).toBeNull();
    }
  });
});

describe('25 Aralık 2026 incelemesi: sayfayı saran formda başlığın "Giriş Yap" düğmesi', () => {
  it('kendi "Üye Ol" düğmesi olan kayıt öbeği başlıktaki giriş düğmesiyle giriş sayılmaz', () => {
    document.body.innerHTML = `<form id="aspnetForm" action="/default.aspx"><header><button type="submit">Giriş Yap</button></header><div class="uyelik"><input id="e" type="email" name="email" placeholder="E-posta"><input id="p" type="password" name="sifre"><input type="submit" value="Üye Ol"></div></form>`;
    expect(isSignupPassword(byId('p'), options)).toBe(true);
    expect(inlineFieldOf(byId('p'), options)).toBeUndefined();
    expect(inlineFieldOf(byId('e'), options)).toBeUndefined();
  });
});
