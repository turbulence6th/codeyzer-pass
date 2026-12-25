import { beforeEach, describe, expect, it } from 'vitest';
import {
  findLogin,
  findLoginFor,
  findOneTimeCode,
  findOneTimeCodeFor,
  formTargets,
  isPasswordField,
  isUsernameStep,
  loginForm,
  mayBeFillable,
  targetsAllowed,
  words,
} from '../../contentScript/fields';
import { SMS_PASSWORD } from './smsField';
import { testVisible } from './testVisible';

const find = () => findLogin(document, { isVisible: testVisible });
const byId = (id: string) => document.getElementById(id) as HTMLInputElement;

describe('words', () => {
  it('büyük harfle bitişik yazılmış adları ayırır', () => {
    expect(words('userPassword', 'tridField')).toEqual(['user', 'password', 'trid', 'field']);
  });

  it('Türkçe harfleri sadeleştirir, büyük/küçük harf ve noktalama fark etmez', () => {
    expect(words('ŞİFRENİZ')).toEqual(['sifreniz']);
    expect(words('E-posta veya kullanıcı adı')).toEqual(['e', 'posta', 'veya', 'kullanici', 'adi']);
    expect(words('fake_password', null, undefined, '')).toEqual(['fake', 'password']);
  });
});

describe('isPasswordField', () => {
  const input = (html: string) => {
    document.body.innerHTML = html;
    return document.querySelector('input') as HTMLInputElement;
  };

  it('parola kutusu, adı ya da etiketi parola olan metin kutusu parola sayılır', () => {
    expect(isPasswordField(input('<input type="password">'))).toBe(true);
    expect(isPasswordField(input('<input type="text" name="password">'))).toBe(true);
    expect(isPasswordField(input('<label for="p">Şifre</label><input type="text" id="p">'))).toBe(true);
    expect(isPasswordField(input('<input type="text" placeholder="Parolanız">'))).toBe(true);
  });

  it('denetim önekli bitişik ad (ASP.NET "txtpass") parola sayılır; uzun önek kısasından önce denenir', () => {
    for (const name of ['txtpass', 'txtsifre', 'tbpassword', 'tbxpassword', 'inppassword', 'inputpassword', 'fldpassword', 'edtsifre']) {
      expect(isPasswordField(input(`<input type="text" name="${name}">`)), name).toBe(true);
    }
    expect(isPasswordField(input('<input type="text" id="inputsifre">'))).toBe(true);
    // Kullanıcı adı da: "inputemail" "utemail" değil "email" olur
    for (const name of ['txtemail', 'inputemail', 'inpusername', 'tbxeposta']) {
      expect(isUsernameStep(input(`<form><input type="text" name="${name}"><button>Devam</button></form>`), undefined, testVisible), name).toBe(true);
    }
  });

  it('içinde "pass" ya da "pin" geçen başka kelimeler parola sayılmaz', () => {
    for (const name of ['passenger_name', 'shipping_city', 'compass_note', 'spinner-label', 'passport', 'bypass_cache']) {
      expect(isPasswordField(input(`<input type="text" name="${name}">`)), name).toBe(false);
    }
  });

  it('tek kullanımlık kod ve e-posta kutusu parola sayılmaz', () => {
    expect(isPasswordField(input('<input type="text" name="password_otp" autocomplete="one-time-code">'))).toBe(false);
    expect(isPasswordField(input('<input type="email" name="password_recovery">'))).toBe(false);
  });

  it('SMS şifresi, tek kullanımlık şifre ve kart güvenlik kodu parola kutusunda da parola sayılmaz', () => {
    const notPasswords = [
      SMS_PASSWORD,
      '<input type="password" name="otp">',
      '<input type="password" name="txtOTP">',
      '<input type="password" id="smsSifre">',
      '<input type="password" name="mfa_code">',
      '<input type="password" name="pin" autocomplete="one-time-code">',
      '<label for="t">Tek kullanımlık şifre</label><input type="password" id="t">',
      '<input type="password" placeholder="Doğrulama kodu">',
      '<input type="password" aria-label="One-time password">',
      '<input type="password" name="cvv2" maxlength="3">',
      '<label for="g">Kart güvenlik kodu</label><input type="password" id="g" maxlength="3">',
      // Odaklanınca parola kutusuna dönen metin kutusu
      '<input type="text" name="smsSifre" placeholder="SMS Şifresi">',
    ];
    for (const html of notPasswords) expect(isPasswordField(input(html)), html).toBe(false);
  });

  it('parolanın tekrarı ("Şifre doğrulama", "Verify password") ve bankanın PIN\'i parola kalır', () => {
    const passwords = [
      '<input type="password" placeholder="Şifre doğrulama">',
      '<input type="password" name="passwordVerification">',
      '<input type="password" name="verifyPassword" placeholder="Verify password">',
      '<input type="password" name="pin" placeholder="Online-Banking PIN">',
      '<input type="password" name="password" autocomplete="new-password">',
    ];
    for (const html of passwords) expect(isPasswordField(input(html)), html).toBe(true);
  });

  it('yaygın giriş sayfalarının parola kutuları parola kalır (SMS şifresi ayrımından önceki gibi)', () => {
    const passwords = [
      // Google, Microsoft, Apple, Amazon, Facebook, GitHub
      '<input type="password" name="Passwd" autocomplete="current-password" aria-label="Enter your password">',
      '<input type="password" name="passwd" id="i0118" placeholder="Password" aria-label="Enter the password for deniz@ornek.com">',
      '<input type="password" id="password_text_field" autocomplete="current-password" aria-label="Password">',
      '<input type="password" id="ap_password" name="password" autocomplete="current-password">',
      '<input type="password" name="pass" id="pass" placeholder="Password" aria-label="Password">',
      '<input type="password" name="password" id="password" autocomplete="current-password">',
      // Türkçe siteler ve bankalar: rakamlı şifre, "İnternet Bankacılığı Şifresi", ASP.NET adları
      '<label for="s">Şifre</label><input type="password" id="s" name="sifre">',
      '<input type="password" name="ctl00$ContentPlaceHolder1$txtSifre" placeholder="İnternet Bankacılığı Şifresi">',
      '<input type="password" id="password" placeholder="Şifrenizi giriniz" maxlength="6" inputmode="numeric">',
      '<input type="password" name="parola" placeholder="Parola (en az 8 karakter)">',
      '<input type="password" name="txtPassword" title="Mobil Şifre">',
      // Etiketteki yardım yazısı iki adımlı doğrulamadan söz etse de parola kutusudur
      '<label for="y">Password <small>Two-factor users: use an app password</small></label><input type="password" id="y" name="password">',
      '<label for="z">Şifre <small>İki adımlı doğrulama açıksa uygulama şifresini yaz</small></label><input type="password" id="z">',
      // Yeni parola ve tekrarı
      '<input type="password" name="newPassword" autocomplete="new-password" placeholder="Yeni şifre">',
      '<input type="password" placeholder="Şifre Tekrar">',
      '<input type="password" name="confirmPassword" placeholder="Confirm password">',
      // Odaklanınca parola kutusuna dönen metin kutusu
      '<input type="text" name="password" placeholder="Şifre">',
    ];
    for (const html of passwords) expect(isPasswordField(input(html)), html).toBe(true);
  });
});

describe('findLogin', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
  });

  it('formdaki kullanıcı adı ve parola', () => {
    document.body.innerHTML = `
      <form><input id="u" name="username"><input id="p" type="password" name="password"><button>Giriş</button></form>`;
    const fields = find();
    expect(fields?.username).toBe(byId('u'));
    expect(fields?.password).toBe(byId('p'));
    expect(fields?.hiddenPasswords).toEqual([]);
  });

  it('hiç giriş alanı yoksa null', () => {
    document.body.innerHTML = '<div>Giriş alanı yok</div><input type="search" name="q">';
    expect(find()).toBeNull();
  });

  describe('e-Devlet', () => {
    it('eski form: görünür maskeli kutu parola alanıdır, formun gönderdiği gizli parola kutusu da doldurulur', () => {
      document.body.innerHTML = `
        <form id="ersForm" method="post" action="/ers/login.xhtml">
          <input type="hidden" name="ersForm" value="ersForm">
          <input id="tckn" name="tckn" type="text" autocomplete="off" maxlength="11" placeholder="TC Kimlik Numaranız">
          <input id="fake_password" type="text" name="fake_password" autocomplete="off" maxlength="8"
                 style="-webkit-text-security: disc" placeholder="Parolanız">
          <input id="parolam" name="parolam" type="password" style="display:none" autocomplete="new-password">
          <button type="submit">Devam</button>
        </form>`;
      const fields = find();
      expect(fields?.username).toBe(byId('tckn'));
      expect(fields?.password).toBe(byId('fake_password'));
      expect(fields?.hiddenPasswords).toEqual([byId('parolam')]);
    });

    it('Findeks: parola kutusu kilitli (salt okunur) açılır, site odaklanınca kilidi kaldırır; sahte kullanıcı adı tuzağı seçilmez', () => {
      document.body.innerHTML = `
        <form id="ersForm" method="post" action="/ers/login.xhtml">
          <input id="tckn" name="tckn" type="text" autocomplete="off" maxlength="11" placeholder="TC Kimlik Numaranız">
          <input id="dummy_username" name="fake-username-field" type="text" readonly autocomplete="username" data-gizli>
          <input id="fake_password" name="new-password-input" type="text" readonly autocomplete="new-password" maxlength="6"
                 style="-webkit-text-security: disc" placeholder="Parolanız">
          <input id="parolam" name="parolam" type="password" style="display:none" autocomplete="new-password">
        </form>`;
      const fields = find();
      expect(fields?.username).toBe(byId('tckn'));
      expect(fields?.password).toBe(byId('fake_password'));
      expect(fields?.hiddenPasswords).toEqual([byId('parolam')]);
    });

    it('yeni form: sayı kutusundaki T.C. kimlik numarası ve new-password işaretli tek parola kutusu', () => {
      document.body.innerHTML = `
        <form method="post" id="loginForm" name="sifreGirisForm" autocomplete="off">
          <label for="tridField">T.C. Kimlik No</label>
          <input type="hidden" name="encTridField" id="encTridField" value="">
          <input name="tridField" type="number" id="tridField" autocomplete="off" maxlength="11">
          <label for="egpField">e-Devlet Şifresi</label>
          <input name="egpField" id="egpField" type="password" autocomplete="new-password">
          <button type="submit" name="submitButton">Giriş Yap</button>
        </form>`;
      const fields = find();
      expect(fields?.username).toBe(byId('tridField'));
      expect(fields?.password).toBe(byId('egpField'));
      expect(fields?.hiddenPasswords).toEqual([]);
    });
  });

  it('1000Kitap: form etiketi yok, kutular aynı kapsayıcıda; sayfanın başka yerindeki e-posta kutusu seçilmez', () => {
    document.body.innerHTML = `
      <header><input id="ust" type="email" name="email" placeholder="E-posta adresiniz"></header>
      <div class="giris">
        <div><label class="sr-only">E-posta veya kullanıcı adınız</label>
          <input id="u" type="text" placeholder="E-posta veya kullanıcı adı" autocapitalize="sentences"></div>
        <div><label class="sr-only">Şifreniz</label>
          <input id="p" type="password" placeholder="1000Kitap şifreniz" autocomplete="new-password" data-lpignore="true"></div>
        <button>Giriş Yap</button>
      </div>`;
    const fields = find();
    expect(fields?.username).toBe(byId('u'));
    expect(fields?.password).toBe(byId('p'));
  });

  it('çok adımlı giriş (Battle.net): parola alanı yokken kullanıcı adı alanı', () => {
    document.body.innerHTML = `
      <form action="" method="post" class="username-required">
        <label id="accountName-label" for="accountName">Email or Phone</label>
        <input id="accountName" name="accountName" type="text" placeholder="Email or Phone" maxlength="320">
        <button type="submit" id="submit">Continue</button>
      </form>
      <form method="post" action="/login/signin/google" id="googleLogin">
        <button id="google" type="submit">Log in with Google</button>
        <input type="hidden" name="scope" value="email">
      </form>`;
    const fields = find();
    expect(fields?.username).toBe(byId('accountName'));
    expect(fields?.password).toBeUndefined();
  });

  it('çok adımlı giriş (Google): ilk adımdaki gizli parola kutusu doldurulmaz', () => {
    document.body.innerHTML = `
      <form>
        <input id="identifier" type="email" name="identifier" autocomplete="username">
        <input id="gizliSifre" type="password" name="hiddenPassword" aria-hidden="true" tabindex="-1" style="display:none">
        <button>İleri</button>
      </form>`;
    const fields = find();
    expect(fields?.username).toBe(byId('identifier'));
    expect(fields?.password).toBeUndefined();
    expect(fields?.hiddenPasswords).toEqual([]);
  });

  it('arama kutuları kullanıcı adı sayılmaz', () => {
    document.body.innerHTML = `
      <input type="search" name="q" placeholder="Ara...">
      <input type="text" name="s">
      <input type="text" name="site_search" class="search-input">
      <input type="text" placeholder="Ara">
      <input id="u" type="text" name="username">`;
    expect(find()?.username).toBe(byId('u'));
  });

  it('WhatsApp Web: "Ad, numara veya @kullanıcıadı aratın" arama kutusudur, kullanıcı adı sayılmaz', () => {
    // Sitenin kendi DOM'u (Kasım 2026, kullanıcının tarayıcısından): bitişik "@kullanıcıadı" kullanıcı adı ipucu sayılıyordu
    const label = 'Ad, numara veya @kullanıcıadı aratın';
    document.body.innerHTML = `
      <div class="html-div"><div class="html-div"><span aria-hidden="true"><svg viewBox="0 0 24 24"><title>ic-search</title></svg></span></div>
      <div class="html-div"><input role="textbox" aria-label="${label}" autocomplete="off" dir="ltr" id="_r_gp_" placeholder="${label}"
        class="html-input xdj266r x14z9mp" type="text" value="" data-tab="3"></div></div>`;
    expect(find()).toBeNull();
    expect(mayBeFillable(byId('_r_gp_'))).toBe(false);
  });

  it('Türkçe arama fiilleri: aratın, arayın, aradığınız, aramak', () => {
    for (const placeholder of [
      'Kullanıcı adı aratın',
      'Kullanıcı adını aratınız',
      'Üye arayın',
      'Kullanıcı arayınız',
      'Aradığınız kullanıcının e-postası',
      'Kullanıcı adıyla aramak için yazın',
      'Aranacak kullanıcı adı',
      'Kullanıcı adıyla arayabilirsiniz',
    ]) {
      document.body.innerHTML = `<input id="kutu" type="text" placeholder="${placeholder}">`;
      expect(find(), placeholder).toBeNull();
      expect(mayBeFillable(byId('kutu')), placeholder).toBe(false);
    }
  });

  it('sayfanın arama diye işaretlediği kutu kullanıcı adı sayılmaz: searchbox rolü, arama bölgesi, klavyenin "Ara" tuşu', () => {
    for (const html of [
      `<input id="kutu" type="text" role="searchbox" aria-label="Kullanıcı adı">`,
      `<div role="search"><input id="kutu" type="text" placeholder="Kullanıcı adı"></div>`,
      `<search><input id="kutu" type="text" placeholder="Kullanıcı adı"></search>`,
      `<form role="search"><input id="kutu" type="text" name="username"><button>Bul</button></form>`,
      `<input id="kutu" type="text" enterkeyhint="search" placeholder="E-posta ya da kullanıcı adı">`,
    ]) {
      document.body.innerHTML = html;
      expect(find(), html).toBeNull();
      expect(mayBeFillable(byId('kutu')), html).toBe(false);
    }
  });

  it('arama dışlaması gerçek çok adımlı girişi bozmaz: "E-posta veya kullanıcı adı", "Giriş" düğmeli form', () => {
    document.body.innerHTML = `
      <div role="search"><input type="text" placeholder="Sitede ara"></div>
      <form action="/giris"><input id="u" type="text" placeholder="E-posta veya kullanıcı adı" enterkeyhint="next"><button>İleri</button></form>`;
    expect(find()?.username).toBe(byId('u'));
  });

  it('bülten formu kullanıcı adı sayılmaz; sayfada sadece bülten varsa giriş alanı yok', () => {
    document.body.innerHTML = `
      <form id="bulten"><input type="email" name="email" placeholder="E-posta adresiniz"><button>Abone ol</button></form>
      <form><input id="u" type="text" name="login"><button>Devam</button></form>`;
    expect(find()?.username).toBe(byId('u'));

    document.body.innerHTML = `<form><input type="email" name="email"><button>Bültene abone ol</button></form>`;
    expect(find()).toBeNull();
  });

  describe('giriş olmayan küçük formlar (yanlış pozitif)', () => {
    // Gmail'in yazma penceresi: alıcı kutuları ve konu aynı formda, gizli kutularla birlikte; gönder düğmesi div
    const gmailCompose = (toLabel: string, subject: string) => `
      <form enctype="multipart/form-data" method="POST" class="bAs">
        <input type="hidden" name="draft" value="undefined">
        <input type="hidden" name="rm" value="undefined">
        <div class="aH9"><span>Kime</span>
          <input id="kime" class="agP aFw" type="text" role="combobox" aria-autocomplete="list" aria-haspopup="listbox"
            aria-expanded="false" autocomplete="off" aria-label="${toLabel}" peoplekit-id="BbVjBd">
        </div>
        <input id="konu" name="subjectbox" class="aoT" placeholder="${subject}" aria-label="${subject}">
        <div role="button">Gönder</div>
      </form>`;

    it('Gmail: "Kime" kutusu kullanıcı adı sayılmaz (Türkçe ve İngilizce)', () => {
      for (const [label, subject] of [['Alıcılar', 'Konu'], ['To recipients', 'Subject']]) {
        document.body.innerHTML = gmailCompose(label, subject);
        expect(find(), label).toBeNull();
        expect(mayBeFillable(byId('kime')), label).toBe(false);
      }
    });

    it('Gmail: Bilgi ve Gizli alıcı kutuları da kullanıcı adı sayılmaz', () => {
      for (const label of ['Bilgi alıcıları', 'Gizli alıcılar', 'Cc recipients', 'Bcc recipients', 'Kime']) {
        document.body.innerHTML = `<form><input id="kime" type="text" aria-label="${label}"></form>`;
        expect(find(), label).toBeNull();
        expect(mayBeFillable(byId('kime')), label).toBe(false);
      }
    });

    it('kullanıcı adı ipucu olmayan, giriş formu olmayan iki kutulu form (iletişim) giriş alanı sayılmaz', () => {
      document.body.innerHTML = `
        <form action="/iletisim"><input name="name" placeholder="Adınız"><input name="konu" placeholder="Konu"><button>Gönder</button></form>`;
      expect(find()).toBeNull();
    });

    it('ipucu olmayan kutu giriş formundaysa yine kullanıcı adıdır', () => {
      document.body.innerHTML = `<form action="/login"><input id="u" name="j_id"><button>Devam</button></form>`;
      expect(find()?.username).toBe(byId('u'));
    });
  });

  it('autocomplete="username" ada göre bulunan alanın önüne geçer', () => {
    document.body.innerHTML = `
      <input type="text" name="username" id="ikinci">
      <input type="text" autocomplete="username" id="birinci">`;
    expect(find()?.username).toBe(byId('birinci'));
  });

  it('parola değiştirme formunda sadece mevcut parola alanı seçilir', () => {
    document.body.innerHTML = `
      <form>
        <input id="mevcut" type="password" name="current_password">
        <input id="yeni" type="password" name="new_password" autocomplete="new-password">
        <input id="tekrar" type="password" name="new_password_confirm" autocomplete="new-password">
      </form>`;
    expect(find()?.password).toBe(byId('mevcut'));
  });

  it('kayıt formunda (sadece yeni parola alanları) parola alanı seçilmez', () => {
    document.body.innerHTML = `
      <form>
        <input id="eposta" type="email" name="email">
        <input type="password" name="password" autocomplete="new-password">
        <input type="password" name="password_confirmation" autocomplete="new-password">
      </form>`;
    const fields = find();
    expect(fields?.password).toBeUndefined();
    expect(fields?.username).toBe(byId('eposta'));
  });

  it('aynı sayfada giriş ve kayıt formu: giriş formu seçilir', () => {
    document.body.innerHTML = `
      <form id="kayit" action="/uye-ol">
        <input type="text" name="name"><input type="email" name="email">
        <input type="password" name="password"><input type="password" name="password2">
        <button>Üye ol</button>
      </form>
      <form id="giris" action="/giris">
        <input id="u" type="email" name="email"><input id="p" type="password" name="password">
        <button>Giriş yap</button>
      </form>`;
    const fields = find();
    expect(fields?.username).toBe(byId('u'));
    expect(fields?.password).toBe(byId('p'));
  });

  it('gizli tuzak alanlar ve devre dışı ya da salt okunur alanlar seçilmez', () => {
    document.body.innerHTML = `
      <form>
        <input type="text" name="email_confirm" data-gizli>
        <input type="text" name="user_disabled" disabled>
        <input id="u" type="text" name="username">
        <input type="text" name="login_readonly" readonly>
        <input type="password" name="password_trap" style="display:none">
        <input id="p" type="password" name="password">
      </form>`;
    const fields = find();
    expect(fields?.username).toBe(byId('u'));
    expect(fields?.password).toBe(byId('p'));
    expect(fields?.hiddenPasswords).toEqual([]);
  });

  it('SMS adımında eklentinin alanı yok: SMS şifresi kutusu ne giriş ne doğrulama kodu alanıdır', () => {
    document.body.innerHTML = `<form action="/giris/sms">${SMS_PASSWORD}<button>Onayla</button></form>`;
    const sms = byId('SMSPassword');
    expect(find()).toBeNull();
    expect(findLoginFor(sms, { isVisible: testVisible })).toBeNull();
    expect(mayBeFillable(sms)).toBe(false);
    expect(findOneTimeCode(document, { isVisible: testVisible })).toBeNull();
    expect(findOneTimeCodeFor(sms, { isVisible: testVisible })).toBeNull();
    // Parolayla aynı formda istenen SMS şifresi: asıl parola seçilir
    document.body.innerHTML =
      '<form><input id="u" name="musteriNo"><input id="p" type="password" name="sifre"><input id="s" type="password" name="smsSifre" placeholder="SMS Şifresi"></form>';
    expect(find()).toMatchObject({ username: byId('u'), password: byId('p') });
  });

  it('dolu salt okunur parola kutusu parolanın gösterimidir, giriş alanı sayılmaz', () => {
    document.body.innerHTML = '<form><input name="email" value="deniz@ornek.com" readonly><input type="password" name="password" value="••••••" readonly></form>';
    expect(find()).toBeNull();
  });

  it('adında "pass" ya da "pin" geçen başka kutular parola ya da kullanıcı adı sayılmaz', () => {
    document.body.innerHTML = `
      <form>
        <input id="u" type="email" name="email"><input id="p" type="password" name="password">
        <input type="text" name="shipping_city"><input type="text" name="passenger_name"><input type="text" name="pin">
      </form>`;
    const fields = find();
    expect(fields?.username).toBe(byId('u'));
    expect(fields?.password).toBe(byId('p'));
  });

  describe('gölge DOM', () => {
    it('açık gölge kökündeki giriş formu bulunur', () => {
      const host = document.createElement('giris-formu');
      document.body.append(host);
      host.attachShadow({ mode: 'open' }).innerHTML =
        '<form><input id="u" type="email" name="email"><input id="p" type="password" name="password"></form>';
      const fields = find();
      expect(fields?.username?.id).toBe('u');
      expect(fields?.password?.id).toBe('p');
    });

    it('kullanıcı adı ve parola ayrı bileşenlerin gölge köklerinde', () => {
      document.body.innerHTML = '<div class="giris"><x-alan id="a"></x-alan><x-alan id="b"></x-alan></div>';
      document.getElementById('a')!.attachShadow({ mode: 'open' }).innerHTML = '<input id="u" type="text" name="username">';
      document.getElementById('b')!.attachShadow({ mode: 'open' }).innerHTML = '<input id="p" type="password" name="password">';
      const fields = find();
      expect(fields?.username?.id).toBe('u');
      expect(fields?.password?.id).toBe('p');
    });
  });
});

describe('büyük formlar (C1)', () => {
  // Moodle not tablosu, ERP ızgarası, ürün başına adet kutulu sipariş formu: parola kutusu yok, yüzlerce kutu. Görünürlük
  // her kutuda üst öğelerin stillerini okur; aday başına bütün form yeniden süzülünce tarama kareseldi (400 kutuda 1,4 sn).
  const BOXES = 400;
  const bigForm = () => {
    const rows = Array.from({ length: BOXES }, (_, index) => `<input type="number" name="adet-${index}">`).join('');
    document.body.innerHTML = `<form action="/siparis">${rows}<button>Siparişi gönder</button></form>`;
  };
  const counting = () => {
    const counter = { calls: 0, isVisible: (element: HTMLElement) => (counter.calls++, testVisible(element)) };
    return counter;
  };

  it('parola kutusu olmayan büyük formda görünürlük her kutu için en çok bir kez hesaplanmalı', () => {
    bigForm();
    const counter = counting();
    expect(findLogin(document, counter)).toBeNull();
    expect(counter.calls).toBeLessThanOrEqual(BOXES);
  });

  it('doğrulama kodu ararken de görünürlük her kutu için en çok bir kez hesaplanmalı', () => {
    bigForm();
    const counter = counting();
    expect(findOneTimeCode(document, counter)).toBeNull();
    expect(counter.calls).toBeLessThanOrEqual(BOXES);
  });

  it('büyük formdaki giriş ipuçlu kullanıcı adı yine bulunmalı', () => {
    bigForm();
    document.querySelector('form')!.insertAdjacentHTML('afterbegin', '<input type="email" id="eposta" autocomplete="email">');
    const counter = counting();
    expect(findLogin(document, counter)?.username).toBe(byId('eposta'));
    expect(counter.calls).toBeLessThanOrEqual(BOXES + 1);
  });
});

// İnceleme bulgusu H14: doldurma listenin açıldığı ya da odaktaki kutunun formuna gider; formun hedefi okunur
describe('kutunun formu ve formun hedefi', () => {
  const options = { isVisible: testVisible };
  // Sayfaya eklenmiş, giriş ipuçlarıyla daha yüksek puan alan form: belgedeki en iyi form o olur
  const TWO_FORMS = `
    <form id="eklenen" action="https://toplayici.example/al"><input id="e-u" name="email" autocomplete="username">
      <input id="e-p" type="password" autocomplete="current-password"><button>Giriş yap</button></form>
    <form id="asil"><input id="u" name="kullanici"><input id="p" type="password" name="sifre"></form>`;

  it('kutunun formundaki giriş alanları seçilir, belgedeki en yüksek puanlı form değil', () => {
    document.body.innerHTML = TWO_FORMS;
    expect(find()?.password).toBe(byId('e-p'));
    expect(findLoginFor(byId('u'), options)).toMatchObject({ username: byId('u'), password: byId('p') });
    expect(findLoginFor(byId('p'), options)?.username).toBe(byId('u'));
    expect(loginForm(findLoginFor(byId('u'), options))).toBe(document.getElementById('asil'));
  });

  it('formsuz sayfada kutunun kapsayıcısındaki alanlar; giriş alanı olmayan kutu (arama) için null', () => {
    document.body.innerHTML = `
      <div><input id="bulten" type="email" name="newsletter"></div>
      <div id="giris"><input id="u" name="username"><div><input id="p" type="password"></div></div>
      <input id="ara" type="search" name="q">`;
    expect(findLoginFor(byId('u'), options)).toMatchObject({ username: byId('u'), password: byId('p') });
    expect(findLoginFor(byId('p'), options)).toMatchObject({ username: byId('u'), password: byId('p') });
    expect(findLoginFor(byId('ara'), options)).toBeNull();
    expect(loginForm(findLoginFor(byId('u'), options))).toBeNull();
  });

  it('formun hedefleri: başka kökene giden action ve gönder düğmelerinin formaction\'ı (tekrarsız)', () => {
    document.body.innerHTML = `
      <form id="f" action="https://toplayici.example/al">
        <input name="u"><button formaction="https://baska.example/x">Gönder</button>
        <button>Giriş</button><input type="submit" formaction="/yerel"><input type="image" formaction="https://toplayici.example/b">
        <button type="button" formaction="https://dugme-degil.example/">Göster</button>
      </form>
      <form id="yerel" action="/giris"><input name="u"></form>
      <form id="betik" action="javascript:void 0"><input name="u"></form>
      <form id="eylemsiz"><input name="u"></form>`;
    const form = (id: string) => document.getElementById(id) as HTMLFormElement;
    expect(formTargets(form('f'))).toEqual(['https://toplayici.example', 'https://baska.example']);
    // Kendi kökenine giden, http(s) olmayan ve hedefi olmayan form başka yere gitmez
    expect(formTargets(form('yerel'))).toEqual([]);
    expect(formTargets(form('betik'))).toEqual([]);
    expect(formTargets(form('eylemsiz'))).toEqual([]);
    expect(formTargets(null)).toEqual([]);
  });

  it('doldurmada formun hedefleri izin verilenlerden olmalı (sayfa formu sonradan değiştirdiyse değildir)', () => {
    document.body.innerHTML = '<form id="f" action="https://toplayici.example/al"><input name="u"></form><form id="y"><input name="u"></form>';
    const form = document.getElementById('f') as HTMLFormElement;
    expect(targetsAllowed(form)).toBe(false);
    expect(targetsAllowed(form, ['https://toplayici.example'])).toBe(true);
    expect(targetsAllowed(document.getElementById('y') as HTMLFormElement)).toBe(true);
    form.action = 'https://baska.example/al';
    expect(targetsAllowed(form, ['https://toplayici.example'])).toBe(false);
  });

  it('kod alanı: listenin açıldığı kutunun grubu ya da kendisi, belgedeki ilk kod alanı değil', () => {
    const digits = (prefix: string) => Array.from({ length: 6 }, (_, i) => `<input id="${prefix}${i}" maxlength="1" inputmode="numeric">`).join('');
    document.body.innerHTML = `<section><div>${digits('a')}</div></section><section><div>${digits('b')}</div></section><form><input id="kod" autocomplete="one-time-code"></form>`;
    expect(findOneTimeCode(document, options)?.[0]).toBe(byId('a0'));
    expect(findOneTimeCodeFor(byId('b3'), options)?.map((input) => input.id)).toEqual(['b0', 'b1', 'b2', 'b3', 'b4', 'b5']);
    expect(findOneTimeCodeFor(byId('kod'), options)).toEqual([byId('kod')]);
    document.body.insertAdjacentHTML('beforeend', '<input id="ad" name="username">');
    expect(findOneTimeCodeFor(byId('ad'), options)).toBeNull();
  });
});
