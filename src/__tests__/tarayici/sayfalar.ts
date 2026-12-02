// Gerçek tarayıcıda denenen giriş sayfaları. Gerçek sitelerdeki yapıların sadeleştirilmiş halleri ve tuzaklar.

const page = (title: string, body: string, head = '') =>
  `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${title}</title>${head}</head><body>${body}</body></html>`;

export const SAYFALAR: Record<string, string> = {
  '/edevlet-eski': page(
    'e-Devlet (eski)',
    `<form id="ersForm" method="post" action="/ers/login.xhtml">
      <input type="hidden" name="ersForm" value="ersForm">
      <input id="tckn" name="tckn" type="text" autocomplete="off" maxlength="11" placeholder="TC Kimlik Numaranız">
      <input id="fake_password" type="text" name="fake_password" autocomplete="off" maxlength="8"
             style="-webkit-text-security: disc" placeholder="Parolanız"
             onkeyup="document.getElementById('parolam').value = this.value;">
      <input id="parolam" name="parolam" type="password" style="display:none" autocomplete="new-password">
      <button type="submit">Devam</button>
    </form>`,
  ),

  // Findeks: parola kutusu salt okunur açılır, odaklanınca site kilidi kaldırır ve 1 ms sonra kutuyu boşaltır (tarayıcının
  // doldurduğunu silmek için); görünmeyen sahte kullanıcı adı kutusu tarayıcıya tuzaktır.
  '/findeks': page(
    'Findeks',
    `<form id="ersForm" method="post" action="/ers/login.xhtml" onsubmit="return false">
      <input id="tckn" name="tckn" type="text" autocomplete="off" maxlength="11" placeholder="TC Kimlik Numaranız">
      <input id="dummy_username" type="text" value="" style="position:absolute; left:-9999px; width:1px; height:1px; opacity:0;"
             tabindex="-1" readonly="readonly" autocomplete="username" name="fake-username-field">
      <input id="fake_password" type="text" maxlength="6" readonly="readonly" autocomplete="new-password" name="new-password-input"
             onfocus="this.removeAttribute('readonly'); setTimeout(() => this.value = '', 1);"
             onkeyup="document.getElementById('parolam').value = this.value;"
             style="-webkit-text-security: disc" placeholder="Parolanız">
      <input id="parolam" name="parolam" type="password" style="display:none" autocomplete="new-password">
      <button type="submit">Giriş</button>
    </form>`,
  ),

  '/edevlet-yeni': page(
    'e-Devlet',
    `<form method="post" id="loginForm" name="sifreGirisForm" autocomplete="off">
      <label for="tridField">T.C. Kimlik No</label>
      <input type="hidden" name="encTridField" id="encTridField" value="">
      <input name="tridField" type="number" id="tridField" autocomplete="off" maxlength="11">
      <label for="egpField">e-Devlet Şifresi</label>
      <input name="egpField" id="egpField" type="password" autocomplete="new-password">
      <button type="submit" name="submitButton">Giriş Yap</button>
    </form>`,
  ),

  '/react': page('React', '<div id="kok"></div><script src="/react.js"></script>'),

  '/sifre-degistir': page(
    'Şifre değiştir',
    `<form>
      <label>Mevcut şifre <input id="mevcut" type="password" name="current_password"></label>
      <label>Yeni şifre <input id="yeni" type="password" name="new_password" autocomplete="new-password"></label>
      <label>Yeni şifre (tekrar) <input id="tekrar" type="password" name="new_password_confirm" autocomplete="new-password"></label>
      <button>Kaydet</button>
    </form>`,
  ),

  '/tuzaklar': page(
    'Tuzaklar',
    `<form>
      <input id="t1" name="tuzak_disari" type="text" placeholder="Kullanıcı adı" style="position:absolute;left:-9999px;top:0">
      <div style="height:0;overflow:hidden"><input id="t2" name="tuzak_kutu" type="text" placeholder="E-posta"></div>
      <input id="t3" name="tuzak_saydam" type="email" autocomplete="username" style="opacity:0">
      <div style="opacity:0"><input id="t4" name="tuzak_ebeveyn_saydam" type="email" autocomplete="username"></div>
      <input id="t5" name="tuzak_sifir" type="email" autocomplete="username" style="width:0;height:0;border:0;padding:0">
      <input id="t6" name="tuzak_gorunmez" type="text" placeholder="Kullanıcı adı" style="visibility:hidden">
      <input id="t7" name="tuzak_gizli" type="text" placeholder="Kullanıcı adı" hidden>
      <input id="u" name="username" type="text" placeholder="Kullanıcı adı">
      <input id="t8" name="tuzak_sifre_disari" type="password" style="position:absolute;left:-9999px">
      <div style="opacity:0"><input id="t9" name="tuzak_sifre_saydam" type="password"></div>
      <input id="p" name="password" type="password">
      <button>Giriş</button>
    </form>`,
  ),

  '/alakasiz': page(
    'Ödeme',
    `<form id="giris"><input id="u" type="email" name="email"><input id="p" type="password" name="password"><button>Giriş</button></form>
    <form id="teslimat">
      <input type="text" name="shipping_city" placeholder="Şehir">
      <input type="text" name="passenger_name" placeholder="Yolcu adı">
      <input type="text" name="compass_note">
      <input type="text" id="spinner-label" name="spinner">
    </form>`,
  ),

  '/cok-adimli': page(
    'Çok adımlı giriş',
    `<header><form><input name="bulten" type="email" placeholder="E-posta adresiniz"><button>Bültene abone ol</button></form></header>
    <main><form>
      <input id="identifier" type="email" name="identifier" autocomplete="username">
      <input id="gizliSifre" type="password" name="hiddenPassword" aria-hidden="true" tabindex="-1"
             style="position:absolute;left:-9999px;width:1px;height:1px">
      <button>İleri</button>
    </form></main>`,
  ),

  '/golge': page(
    'Gölge DOM',
    `<giris-formu></giris-formu>
    <script>
      customElements.define('giris-formu', class extends HTMLElement {
        connectedCallback() {
          this.attachShadow({ mode: 'open' }).innerHTML =
            '<form><input id="u" name="email" type="email"><input id="p" name="password" type="password"><button>Giriş</button></form>';
        }
      });
    </script>`,
  ),

  '/metin-sifre': page(
    'Odaklanınca şifreye dönen kutu',
    `<form>
      <input id="u" name="username" type="text">
      <input id="p" name="password" type="text" placeholder="Şifre" onfocus="this.type = 'password'">
      <button>Giriş</button>
    </form>`,
  ),

  '/bin-kitap': page(
    '1000Kitap',
    `<header><input id="ust" type="email" name="email" placeholder="E-posta adresiniz"></header>
    <div class="giris">
      <div><label class="sr-only">E-posta veya kullanıcı adınız</label>
        <input id="u" type="text" placeholder="E-posta veya kullanıcı adı" autocapitalize="sentences"></div>
      <div><label class="sr-only">Şifreniz</label>
        <input id="p" type="password" placeholder="1000Kitap şifreniz" autocomplete="new-password" data-lpignore="true"></div>
      <button>Giriş Yap</button>
    </div>`,
  ),

  '/giris-ve-kayit': page(
    'Giriş ve kayıt',
    `<form id="kayit" action="/uye-ol">
      <input type="text" name="ad"><input id="kayitEposta" type="email" name="email">
      <input id="kayitSifre" type="password" name="password"><input type="password" name="password2">
      <button>Üye ol</button>
    </form>
    <form id="giris" action="/giris">
      <input id="u" type="email" name="email"><input id="p" type="password" name="password">
      <button>Giriş yap</button>
    </form>`,
  ),

  '/olaylar': page(
    'Olay sırası',
    `<form><input id="u" name="username"><input id="p" type="password" name="password"></form>
    <script>
      window.olaylar = [];
      for (const type of ['focus', 'blur', 'keydown', 'input', 'keyup', 'change']) {
        document.addEventListener(type, (event) => olaylar.push(event.target.name + ':' + type), true);
      }
    </script>`,
  ),

  '/bilgi': page(
    'GitHub: Sign in',
    `<form><input id="u" name="login" value="deniz"><input id="p" type="password" name="password"></form>
    <script>document.getElementById('p').value = 'yazilan-sifre';</script>`,
    '<meta property="og:site_name" content="GitHub">',
  ),

  // Parola kutusu olmayan büyük form (sipariş formu, not tablosu, ERP ızgarası): ürün başına adet kutusu, tablo içinde.
  // Önceden kullanıcı adı ararken tarama kareseldi: 400 kutuda 1,4 sn (C1).
  '/buyuk-form': page(
    'Sipariş',
    `<form action="/siparis" method="post"><table><tbody>${Array.from(
      { length: 400 },
      (_, index) => `<tr><td>Ürün ${index + 1}</td><td><div class="adet"><input type="number" name="adet-${index}" min="0" value="0"></div></td></tr>`,
    ).join('')}</tbody></table><button>Siparişi gönder</button></form>`,
  ),
};
