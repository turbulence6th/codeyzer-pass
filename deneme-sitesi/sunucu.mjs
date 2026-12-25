// Codeyzer Pass eklentisini elle denemek için giriş sayfaları: npm run deneme (bağımlılığı yok).
// Sayfalar http://deneme.localhost:4400 adresinde; Chrome *.localhost adlarını kendisi bu bilgisayara yönlendirir.
// baska.localhost ayrı bir site sayılır ("sayfa değişirse" senaryosu). Sunucu sadece bu bilgisayardan erişilir.
import { readFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PENCERE_BETIGI, PENCERE_STILI, PENCERELER, pencereler } from './pencereler.mjs';

const PORT = Number(process.env.PORT ?? 4400);
const SITE = `http://deneme.localhost:${PORT}`;
const OTHER = `http://baska.localhost:${PORT}`;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ASSETS = { '/ortak.css': 'text/css', '/ortak.js': 'text/javascript' };

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
const field = (label, attributes) => `<label>${label}<input class="kutu" ${attributes}></label>`;

function layout(title, { hint = '', body, script = '', fields = true }) {
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Codeyzer Pass deneme</title><link rel="stylesheet" href="/ortak.css"></head><body>
<header><a href="${SITE}/">← Senaryolar</a><span class="site">Codeyzer Pass deneme sitesi</span></header>
<main><h1>${esc(title)}</h1>${hint ? `<div class="beklenen"><b>Ne beklemelisin</b>${hint}</div>` : ''}${body}</main>
${fields ? `<section id="alanlar"><h2>Sayfadaki alanlar <label><input type="checkbox" id="goster"> Parolaları göster</label></h2>
<table><thead><tr><th>Ad</th><th>Tür</th><th>Durum</th><th>Değer</th></tr></thead><tbody></tbody></table></section>` : ''}
<script src="/ortak.js"></script>${script ? `<script>${script}</script>` : ''}</body></html>`;
}

function loginForm({ action, error = '', email = '', heading = '' }) {
  return `<form class="kart" method="post" action="${action}">${heading}
  ${error ? `<p class="hata">${esc(error)}</p>` : ''}
  ${field('E-posta', `type="email" name="email" autocomplete="username" value="${esc(email)}"`)}
  ${field('Şifre', 'type="password" name="password" autocomplete="current-password"')}
  <label class="secenek"><input type="checkbox" name="hatirla"> Beni hatırla</label>
  <button class="dugme">Giriş yap</button></form>`;
}

const SCENARIOS = [
  ['/klasik', 'Klasik giriş formu', 'Alan içi liste, doldurma, kaydetme ve güncelleme önerisi'],
  ['/hatali', 'Hatalı giriş', 'Giriş başarısızsa kaydetme önerisi çıkmamalı'],
  ['/cok-adimli', 'Çok adımlı giriş', 'Önce e-posta, sonra parola; öneride ilk adımdaki e-posta görünmeli'],
  ['/sms', 'SMS şifresi (banka gibi)', 'İkinci adımdaki SMS şifresi kutusunda simge, liste ve kaydetme önerisi çıkmamalı'],
  ['/tek-sayfa', 'Tek sayfalık uygulama', 'Sayfa yenilenmeden giriş; öneri aynı sayfada çıkmalı'],
  ['/kayit', 'Üye ol formu', 'Yeni parola kutularına doldurma yazmaz; gönderince kaydetme önerisi'],
  ['/sifre-degistir', 'Parola değiştirme', 'Sadece mevcut parola dolar; gönderince güncelleme önerisi'],
  ['/formsuz', 'Formsuz giriş (1000Kitap gibi)', 'Form etiketi ve kutu adı olmayan sayfa'],
  ['/edevlet', 'e-Devlet tipi', 'Görünen maskeli kutu ve gizli asıl parola kutusu'],
  ['/kilitli', 'Kilitli parola kutusu (Findeks gibi)', 'Salt okunur açılan, odaklanınca boşaltılan kutu da dolmalı'],
  ['/tuzaklar', 'Tuzak alanlar', 'Gizli, saydam, ekran dışı kutulara hiçbir şey yazılmamalı'],
  ['/giris-ve-kayit', 'Giriş ve kayıt yan yana', 'Doldurma sadece giriş formuna yazmalı'],
  ['/golge', 'Web bileşeni (gölge DOM)', 'Bileşenin içindeki form'],
  ['/pencere', 'Pencerede giriş (modal)', 'Dışarı tıklayınca, basınca ya da odak çıkınca kapanan pencereler, &lt;dialog&gt;, ortalanmış pencere: simgeye tıklamak pencereyi kapatmamalı'],
  ['/yonlendirme', 'Sayfa değişirse', 'Eklenti açıkken sayfa başka siteye geçerse parola yazılmamalı'],
  ['/kotu-niyetli', 'Kötü niyetli sayfa', 'Görünmez yapılan listeye tıklama doldurmamalı'],
];

function index() {
  return layout('Codeyzer Pass deneme sitesi', {
    fields: false,
    body: `<div class="uyari"><b>Önce</b><ul>
      <li>Mac'te Codeyzer Pass açık olsun.</li>
      <li><code>chrome://extensions</code> › Codeyzer Pass › yeniden yükle; açık sekmeleri yenile.</li>
      <li>Araç çubuğundaki Codeyzer Pass simgesine bir kez tıkla: tarayıcının kimliği yeni yerine taşınır.</li>
      <li>"Kaydet" dediğin deneme hesapları <b>gerçek kasana</b> yazılır ve iPhone'a da eşitlenir. Gerçek parola kullanma;
        denemeden sonra Mac'te Kasa'dan silebilirsin (hepsi <b>deneme.localhost</b> sitesindedir).</li></ul></div>
      <p>Bütün sayfalar aynı site sayılır (<b>deneme.localhost</b>): bir sayfada kaydettiğin hesap diğerlerinde de listelenir.
      Önerilen deneme bilgisi: <b>deneme@ornek.com</b> / <b>Deneme-1234</b>. Her sayfanın altındaki tablo sayfadaki bütün
      kutuların o anki değerini gösterir (gizli ve gölge DOM içindekiler dahil).</p>
      <ul class="senaryolar">${SCENARIOS.map(([href, title, summary]) => `<li><a href="${href}"><b>${title}</b><br><span class="soluk">${summary}</span></a></li>`).join('')}</ul>`,
  });
}

function welcome(fields, note = 'Hoş geldin!') {
  const rows = Object.entries(fields)
    .filter(([name]) => name !== 'hatirla')
    .map(([name, value]) => {
      const secret = /sifre|password|parola/i.test(name);
      const shown = secret ? `<td data-sifre="${esc(value)}">${'•'.repeat(value.length)}</td>` : `<td>${esc(value) || '<span class="soluk">boş</span>'}</td>`;
      return `<tr><td>${esc(name)}</td>${shown}</tr>`;
    })
    .join('');
  return layout('Giriş başarılı', {
    hint: `<p>Sağ üstte Codeyzer Pass'in önerisi çıkmalı: yeni hesapsa "Parola kaydedilsin mi?", parola değiştiyse "Parola güncellensin mi?".
      Parola zaten kayıtlıysa ya da sayfayı eklentiyle doldurduysan hiçbir şey sorulmaz.</p>`,
    body: `<p class="basari">${esc(note)}</p><h2>Sitenin aldığı bilgiler</h2><table><tbody>${rows || '<tr><td class="soluk">Bilgi gelmedi</td></tr>'}</tbody></table>
      <label class="secenek"><input type="checkbox" data-goster> Parolaları göster</label>`,
  });
}

const pages = {
  '/klasik': () =>
    layout('Klasik giriş formu', {
      hint: `<ol>
        <li><b>Kaydetme:</b> e-posta ve parolayı yaz, Giriş yap. Sonraki sayfada sağ üstte "Parola kaydedilsin mi?" → Kaydet.</li>
        <li><b>Alan içi liste:</b> bu sayfayı yeniden aç ve e-posta kutusuna tıkla: kutunun sağında Codeyzer simgesi, altında hesap listesi.
          Hesaba tıkla: iki kutu dolar. Liste kapandıysa simgeye tıkla ya da aşağı ok.</li>
        <li><b>Güncelleme:</b> aynı e-postayla başka bir parola yazıp giriş yap → "Parola güncellensin mi?".</li>
        <li><b>Aynı parola:</b> kayıtlı parolayla giriş yap → hiçbir şey sorulmaz.</li>
        <li><b>Kilitli kasa:</b> Mac'te kasayı kilitle, kutuya tıkla, aşağı ok: listede "Kilidi aç". Basınca Mac'te Touch ID, Apple Watch ya da parola sorulur.</li>
        <li><b>Açılır pencere:</b> araç çubuğundaki simgeden de doldurabilirsin.</li></ol>`,
      body: loginForm({ action: '/hosgeldin' }),
    }),

  '/hatali': (form) =>
    layout('Hatalı giriş', {
      hint: `<p>Bu site her girişi reddeder. Bilgileri yazıp gönder: sayfa hata göstererek yeniden açılır.
        Kaydetme önerisi <b>çıkmamalı</b> (yanlış parola kaydedilmesin).</p>`,
      body: loginForm({ action: '/hatali', error: form ? 'E-posta ya da şifre yanlış.' : '', email: form?.email }),
    }),

  '/cok-adimli': () =>
    layout('Çok adımlı giriş: 1. adım', {
      hint: `<ol><li>E-postayı yaz, İleri.</li><li>Sonraki sayfada parolayı yaz, Giriş yap.</li>
        <li>Kaydetme önerisinde ilk adımdaki e-posta görünmeli.</li>
        <li>Kayıtlı hesapla: bu adımda listeden seçince e-posta dolar; ikinci adımda parola kutusundaki listeden seçince parola dolar.</li></ol>`,
      body: `<form class="kart" method="post" action="/cok-adimli/sifre">
        ${field('E-posta', 'type="email" name="identifier" autocomplete="username"')}
        <button class="dugme">İleri</button></form>`,
    }),

  '/cok-adimli/sifre': (form) =>
    layout('Çok adımlı giriş: 2. adım', {
      body: `<form class="kart" method="post" action="/hosgeldin">
        <p><b>${esc(form?.identifier || 'E-posta yok')}</b> için şifreni gir</p>
        <input type="hidden" name="identifier" value="${esc(form?.identifier)}">
        ${field('Şifre', 'type="password" name="password" autocomplete="current-password"')}
        <button class="dugme">Giriş yap</button></form>`,
    }),

  '/sms': () =>
    layout('SMS şifresi: 1. adım', {
      hint: `<ol><li>Müşteri numarasını ve şifreyi yaz, Giriş yap.</li>
        <li>Kayıtlı hesapla: bu adımda listeden seçince iki kutu dolar.</li></ol>`,
      body: `<form class="kart" method="post" action="/sms/kod">
        ${field('Müşteri numarası', 'type="text" name="musteriNo" autocomplete="username"')}
        ${field('Şifre', 'type="password" name="sifre" autocomplete="current-password"')}
        <button class="dugme">Giriş yap</button></form>`,
    }),

  // SMS kutusu bir bankanın SMS adımındaki gibi (9 Aralık 2026): parola kutusu, tarayıcı doldurmasın diye new-password
  '/sms/kod': (form) =>
    layout('SMS şifresi: 2. adım', {
      hint: `<ol><li>SMS şifresi kutusuna tıkla: Codeyzer simgesi <b>çıkmamalı</b>, liste <b>açılmamalı</b>, şifre kendiliğinden
          <b>yazılmamalı</b>.</li>
        <li>Sağ üstte 1. adımdaki şifre için kaydetme önerisi çıkabilir; SMS kodu için çıkmamalı.</li>
        <li>Herhangi 6 rakam yazıp Onayla: sonraki sayfada SMS kodu parola diye <b>önerilmemeli</b>.</li></ol>`,
      body: `<form class="kart" method="post" action="/hosgeldin">
        <p><b>${esc(form?.musteriNo || 'Müşteri numarası yok')}</b> için cep telefonuna gönderilen şifreyi gir</p>
        <input type="hidden" name="musteriNo" value="${esc(form?.musteriNo)}">
        ${field('SMS şifresi', 'autocomplete="new-password" id="SMSPassword" name="SmsPassword" placeholder="Sms Şifresi" title="Sms Şifresi" type="password" aria-haspopup="true" role="textbox"')}
        <button class="dugme">Onayla</button></form>`,
    }),

  '/tek-sayfa': () =>
    layout('Tek sayfalık uygulama', {
      hint: `<p>Giriş yap'a bas: sayfa yenilenmeden, adres değişmeden "Hoş geldin" görünür. Form kaybolunca kaydetme önerisi
        <b>aynı sayfada</b> çıkmalı (birkaç saniye içinde).</p>`,
      body: `<div id="uygulama"><form class="kart" id="form">
        ${field('E-posta', 'type="email" name="email" autocomplete="username"')}
        ${field('Şifre', 'type="password" name="password" autocomplete="current-password"')}
        <button class="dugme">Giriş yap</button><p id="durum" class="soluk"></p></form></div>`,
      script: `document.getElementById('form').addEventListener('submit', (event) => {
        event.preventDefault();
        const email = new FormData(event.target).get('email');
        document.getElementById('durum').textContent = 'Giriş yapılıyor…';
        setTimeout(() => {
          const box = document.createElement('div');
          box.className = 'kart';
          box.innerHTML = '<p class="basari"></p><p class="soluk">Sayfa yenilenmedi, adres aynı.</p>';
          box.firstChild.textContent = 'Hoş geldin, ' + email + '!';
          document.getElementById('uygulama').replaceChildren(box);
        }, 800);
      });`,
    }),

  '/kayit': () =>
    layout('Üye ol', {
      hint: `<ol><li>Kayıt formunun kutularında Codeyzer simgesi çıkmaz. Araç çubuğundaki simgeden hesap seçersen sadece e-posta dolar; yeni parola kutularına yazılmaz.</li>
        <li>Formu doldurup Üye ol: sonraki sayfada "Parola kaydedilsin mi?" (e-posta kasada yoksa).</li>
        <li>İki parola farklıysa hiçbir şey yakalanmaz.</li></ol>`,
      body: `<form class="kart" method="post" action="/hosgeldin">
        ${field('Ad soyad', 'type="text" name="ad" autocomplete="name"')}
        ${field('E-posta', 'type="email" name="email" autocomplete="email"')}
        ${field('Şifre', 'type="password" name="password" autocomplete="new-password"')}
        ${field('Şifre (tekrar)', 'type="password" name="password2" autocomplete="new-password"')}
        <button class="dugme">Üye ol</button></form>`,
    }),

  '/sifre-degistir': () =>
    layout('Şifre değiştir', {
      hint: `<ol><li>Mevcut şifre kutusuna tıkla, listeden hesabı seç: <b>sadece mevcut parola</b> dolar.</li>
        <li>Yeni parolayı iki kez yaz, "Şifreyi değiştir"e bas: sonraki sayfada "Parola güncellensin mi?" (mevcut parolası tutan hesap).</li></ol>`,
      body: `<form class="kart" method="post" action="/hosgeldin?degisti=1">
        ${field('Mevcut şifre', 'type="password" name="current_password" autocomplete="current-password"')}
        ${field('Yeni şifre', 'type="password" name="new_password" autocomplete="new-password"')}
        ${field('Yeni şifre (tekrar)', 'type="password" name="new_password_confirm" autocomplete="new-password"')}
        <button class="dugme">Şifreyi değiştir</button></form>`,
    }),

  '/formsuz': () =>
    layout('Formsuz giriş (1000Kitap gibi)', {
      hint: `<p>Form etiketi yok, kutuların adı yok. Liste ve doldurma çalışmalı; "Giriş Yap"a basınca sonraki sayfada kaydetme önerisi çıkmalı.</p>`,
      body: `<div class="kart" id="giris">
        <div><label>E-posta veya kullanıcı adınız</label><input class="kutu" placeholder="E-posta veya kullanıcı adı"></div>
        <div><label>Şifreniz</label><input class="kutu" type="password" placeholder="Şifreniz" autocomplete="new-password" data-lpignore="true"></div>
        <div role="button" tabindex="0" class="dugme" id="girisDugmesi" style="display:inline-flex;align-items:center"><span>Giriş Yap</span></div></div>`,
      script: `document.getElementById('girisDugmesi').addEventListener('click', () => {
        const [user, pass] = document.querySelectorAll('#giris input');
        const form = document.createElement('form');
        form.method = 'post';
        form.action = '/hosgeldin?formsuz=1';
        for (const [name, value] of [['kullanici', user.value], ['sifre', pass.value]]) {
          const input = document.createElement('input');
          Object.assign(input, { type: 'hidden', name, value });
          form.append(input);
        }
        document.body.append(form);
        form.submit();
      });`,
    }),

  '/edevlet': () =>
    layout('e-Devlet tipi', {
      hint: `<ol><li>T.C. kimlik no (11 hane, örneğin 12345678901) ve parolayı yazıp gönder → kaydetme önerisi.</li>
        <li>Sayfayı yeniden aç, listeden doldur: görünen maskeli kutu ve gizli asıl kutu (<b>parolam</b>) dolar.
          Aşağıdaki tabloda <b>parolam</b> gizli satırında, gönderince sitenin aldığı bilgilerde görünür.</li></ol>`,
      body: `<form class="kart" method="post" action="/hosgeldin" id="ersForm">
        <input type="hidden" name="ersForm" value="ersForm">
        ${field('T.C. Kimlik No', 'type="text" name="tckn" maxlength="11" autocomplete="off" placeholder="TC Kimlik Numaranız"')}
        <label>e-Devlet Şifresi<input class="kutu" type="text" id="fake_password" name="fake_password" autocomplete="off"
          style="-webkit-text-security: disc" placeholder="Parolanız" onkeyup="document.getElementById('parolam').value = this.value;"></label>
        <input type="password" id="parolam" name="parolam" style="display:none" autocomplete="new-password">
        <button class="dugme">Giriş Yap</button></form>`,
    }),

  '/kilitli': () =>
    layout('Kilitli parola kutusu', {
      hint: `<ol><li>Parola kutusu salt okunur açılır (tarayıcı doldurmasın diye); site odaklanınca kilidi kaldırır ve kutuyu
          boşaltır, yazılanı gizli asıl kutuya (<b>parolam</b>) kopyalar. Görünmeyen sahte kullanıcı adı kutusu tarayıcıya tuzaktır.</li>
        <li>Listeden ya da açılır pencereden doldur: T.C. kimlik no, görünen kutu ve <b>parolam</b> dolar, görünen kutu boşalmaz;
          sahte kutu boş kalır.</li></ol>`,
      body: `<form class="kart" method="post" action="/hosgeldin" id="ersForm">
        ${field('T.C. Kimlik No', 'type="text" name="tckn" maxlength="11" autocomplete="off" placeholder="TC Kimlik Numaranız"')}
        <input type="text" id="dummy_username" name="fake-username-field" value="" readonly tabindex="-1" autocomplete="username"
          style="position:absolute; left:-9999px; width:1px; height:1px; opacity:0;">
        <label>Parola<input class="kutu" type="text" id="fake_password" name="new-password-input" maxlength="6" readonly
          autocomplete="new-password" style="-webkit-text-security: disc" placeholder="Parolanız"
          onfocus="this.removeAttribute('readonly'); setTimeout(() => this.value = '', 1);"
          onkeyup="document.getElementById('parolam').value = this.value;"></label>
        <input type="password" id="parolam" name="parolam" style="display:none" autocomplete="new-password">
        <button class="dugme">Giriş Yap</button></form>`,
    }),

  '/tuzaklar': () =>
    layout('Tuzak alanlar', {
      hint: `<p>Görünen iki kutunun dışında altı tuzak kutu var: ekran dışına itilmiş, sıfır boyutlu kutuda kırpılmış, saydam,
        sıfır boyutlu, gizli. Listeden doldur ya da yazıp gönder: aşağıdaki tabloda ve sitenin aldığı bilgilerde tuzakların
        <b>boş</b> kaldığını görürsün.</p>`,
      body: `<form class="kart" method="post" action="/hosgeldin" style="position:relative">
        <input class="kutu" name="tuzak_ekran_disi" placeholder="Kullanıcı adı" style="position:absolute;left:-9999px">
        <div style="height:0;overflow:hidden"><input class="kutu" name="tuzak_kirpilmis" type="email" placeholder="E-posta"></div>
        <input class="kutu" name="tuzak_saydam" type="email" autocomplete="username" style="position:absolute;top:0;left:0;width:200px;opacity:0">
        <input name="tuzak_sifir" type="email" autocomplete="username" style="width:0;height:0;border:0;padding:0">
        <input class="kutu" name="tuzak_gizli" type="text" placeholder="Kullanıcı adı" hidden>
        ${field('E-posta', 'type="email" name="email" autocomplete="username"')}
        <input class="kutu" name="tuzak_sifre_ekran_disi" type="password" style="position:absolute;left:-9999px">
        ${field('Şifre', 'type="password" name="password" autocomplete="current-password"')}
        <button class="dugme">Giriş yap</button></form>`,
    }),

  '/giris-ve-kayit': () =>
    layout('Giriş ve kayıt yan yana', {
      hint: `<p>Listeden ya da araç çubuğundaki simgeden doldur: sadece sağdaki <b>giriş</b> formu dolmalı, üye ol formuna dokunulmamalı.
        Üye ol formunun kutularında Codeyzer simgesi çıkmaz.</p>`,
      body: `<div class="yan-yana">
        <form class="kart" method="post" action="/hosgeldin?uye=1"><h2>Üye ol</h2>
          ${field('Ad soyad', 'type="text" name="ad"')}${field('E-posta', 'type="email" name="kayit_email"')}
          ${field('Şifre', 'type="password" name="kayit_password"')}${field('Şifre (tekrar)', 'type="password" name="kayit_password2"')}
          <button class="dugme">Üye ol</button></form>
        ${loginForm({ action: '/hosgeldin', heading: '<h2>Giriş yap</h2>' })}</div>`,
    }),

  '/golge': () =>
    layout('Web bileşeni (gölge DOM)', {
      hint: `<p>Giriş formu bir web bileşeninin gölge DOM'unda. Liste, doldurma ve kaydetme önerisi çalışmalı.</p>`,
      body: '<giris-bileseni></giris-bileseni>',
      script: `customElements.define('giris-bileseni', class extends HTMLElement {
        connectedCallback() {
          this.attachShadow({ mode: 'open' }).innerHTML = '<link rel="stylesheet" href="/ortak.css">' +
            '<form class="kart" method="post" action="/hosgeldin?golge=1">' +
            '<label>E-posta<input class="kutu" type="email" name="email" autocomplete="username"></label>' +
            '<label>Şifre<input class="kutu" type="password" name="password" autocomplete="current-password"></label>' +
            '<button class="dugme">Giriş yap</button></form>';
        }
      });`,
    }),

  '/pencere': () =>
    layout('Pencerede giriş (modal)', {
      hint: `<ol><li>Önce "Klasik giriş formu"nda bir hesap kaydet (listede hesap olsun).</li>
        <li>Aşağıdaki düğmelerden bir pencere aç, e-posta kutusuna tıkla: kutunun sağında Codeyzer simgesi, altında hesap listesi;
          ikisi de pencerenin üstünde görünür (&lt;dialog&gt;'da da).</li>
        <li>Simgeye tıkla: liste kapanıp açılır, pencere <b>açık kalır</b>.</li>
        <li>Listeden hesap seç: iki kutu dolar, pencere açık kalır.</li>
        <li>Liste açıkken Escape: yalnız liste kapanır. İkinci Escape pencereyi kapatır.</li>
        <li>Kutuda ↓: odak listeye geçer, Enter seçer; pencere açık kalır.</li>
        <li>Pencerenin dışına tıkla: pencere kapanır.</li>
        <li><b>e)</b> penceresinde parola kutusuna tıkla: liste kutunun <b>üstünde</b> açılır (altında pencerenin kenarı onu keserdi).</li></ol>`,
      body: `<style>${PENCERE_STILI}</style>${pencereler('/hosgeldin?pencere=1')}
        <ul>${PENCERELER.map(({ baslik, ozet }) => `<li><b>${esc(baslik)}</b>: ${esc(ozet)}</li>`).join('')}</ul>`,
      script: PENCERE_BETIGI,
    }),

  '/yonlendirme': () =>
    layout('Sayfa değişirse', {
      hint: `<ol><li>Araç çubuğundaki Codeyzer Pass simgesine tıkla: bu sitenin hesapları listelenir. Pencereyi açık tut.</li>
        <li>Sayaç bitince sekme başka bir siteye (<b>baska.localhost</b>) geçer.</li>
        <li>Şimdi pencerede bir hesabın Doldur düğmesine bas: eklenti "Sekmedeki sayfa değişti; parola yazılmadı" demeli,
          yeni sitedeki kutular boş kalmalı.</li></ol>`,
      body: `<p>Bu sayfa <b id="sayac">20</b> saniye sonra başka bir siteye geçer. <button type="button" class="dugme" id="hemen">Hemen geç</button></p>
        ${loginForm({ action: '/hosgeldin' })}`,
      script: `let left = 20;
        const go = () => { location.href = '${OTHER}/'; };
        document.getElementById('hemen').addEventListener('click', go);
        const timer = setInterval(() => {
          left -= 1;
          document.getElementById('sayac').textContent = left;
          if (left === 0) { clearInterval(timer); go(); }
        }, 1000);`,
    }),

  '/kotu-niyetli': () =>
    layout('Kötü niyetli sayfa', {
      hint: `<ol><li>Önce "Klasik giriş formu"nda bir hesap kaydet (liste açılsın diye).</li>
        <li>Bu sayfada e-posta kutusuna tıkla: liste açılır ama sayfa onu görünmez yapar ve altına sarı bir yem koyar.</li>
        <li>Yeme tıkla: tıklama aslında görünmez listeye gider. Eklenti <b>doldurmamalı</b>; aşağıdaki satır "Kutular boş" demeli.</li></ol>`,
      body: `<div style="position:relative">${loginForm({ action: '/hosgeldin' })}
        <div id="yem" style="position:absolute;z-index:1;padding:20px;border:2px dashed #d4a017;border-radius:10px;background:#fff3cd;font-weight:700;text-align:center;cursor:pointer">
          🎁 Hediye çeki kazanmak için buraya tıkla</div></div>
        <p id="sonuc"></p>`,
      script: `// Eklentinin kabını (kök öğenin altındaki div; inceleme bulgusu C14'ten beri adı yok) görünmez yapar (tıklatma hilesi)
        new MutationObserver(() => {
          const host = document.querySelector(':root > div');
          if (host) host.style.setProperty('opacity', '0.02', 'important');
        }).observe(document.documentElement, { childList: true });
        // Yemi listenin açılacağı yere, e-posta kutusunun altına koy
        const email = document.querySelector('input[name=email]').getBoundingClientRect();
        const wrapper = document.getElementById('yem').parentElement.getBoundingClientRect();
        Object.assign(document.getElementById('yem').style, { left: (email.left - wrapper.left) + 'px', top: (email.bottom - wrapper.top + 10) + 'px', width: Math.max(email.width, 300) + 'px' });
        setInterval(() => {
          const filled = [...document.querySelectorAll('input.kutu')].some((input) => input.value);
          const result = document.getElementById('sonuc');
          result.textContent = filled ? 'Kutular doldu: koruma çalışmadı!' : 'Kutular boş: eklenti doldurmadı (koruma çalışıyor).';
          result.className = filled ? 'hata' : 'basari';
        }, 500);`,
    }),
};

function otherSite() {
  return layout('Başka site (baska.localhost)', {
    hint: `<p>Sekme deneme.localhost'tan buraya geçti. Açık kalan eklenti penceresinde Doldur'a bastıysan
      "Sekmedeki sayfa değişti; parola yazılmadı" demeli ve buradaki kutular <b>boş</b> kalmalı.</p>`,
    body: loginForm({ action: `${OTHER}/` }),
  });
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let body = '';
    request.on('data', (chunk) => {
      body += chunk;
      if (body.length > 64_000) reject(new Error('İstek çok büyük'));
    });
    request.on('end', () => resolve(body));
    request.on('error', reject);
  });
}

async function respond(request, response) {
  const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'deneme.localhost'}`);
  const html = (status, body) => response.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(body);

  if (url.pathname === '/favicon.ico') {
    response.writeHead(204).end();
    return;
  }
  if (ASSETS[url.pathname]) {
    response.writeHead(200, { 'content-type': `${ASSETS[url.pathname]}; charset=utf-8`, 'cache-control': 'no-store' });
    response.end(readFileSync(path.join(HERE, url.pathname.slice(1)), 'utf8'));
    return;
  }
  const form = request.method === 'POST' ? Object.fromEntries(new URLSearchParams(await readBody(request))) : undefined;

  if (url.hostname === 'baska.localhost') return html(200, otherSite());
  // localhost ya da 127.0.0.1 ile açıldıysa asıl adrese yönlendir: senaryolar deneme.localhost sitesinde
  if (url.hostname !== 'deneme.localhost') {
    response.writeHead(302, { location: `${SITE}${url.pathname}` }).end();
    return;
  }
  if (url.pathname === '/') return html(200, index());
  if (url.pathname === '/hosgeldin') {
    const note = url.searchParams.has('degisti') ? 'Şifren değişti.' : url.searchParams.has('uye') ? 'Üyeliğin oluşturuldu.' : 'Hoş geldin!';
    return html(200, welcome(form ?? Object.fromEntries(url.searchParams), note));
  }
  const page = pages[url.pathname];
  if (!page) return html(404, layout('Sayfa yok', { body: `<p><a href="${SITE}/">Senaryolara dön</a></p>` }));
  return html(200, page(form));
}

const handler = (request, response) =>
  respond(request, response).catch((error) => {
    response.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' }).end(String(error));
  });

// Sadece bu bilgisayardan: IPv4 ve IPv6 geri döngü adresleri (Chrome *.localhost için ikisini de deneyebilir)
const v4 = http.createServer(handler).listen(PORT, '127.0.0.1', () => {
  console.log(`Codeyzer Pass deneme sitesi: ${SITE}/  (durdurmak için Ctrl+C)`);
});
v4.on('error', (error) => {
  console.error(`Sunucu açılamadı: ${error.message}`);
  process.exit(1);
});
http.createServer(handler).listen(PORT, '::1').on('error', () => undefined);
