import { beforeEach, describe, expect, it } from 'vitest';
import { findLogin, findOneTimeCode } from '../../contentScript/fields';
import { fillOneTimeCode } from '../../contentScript/fill';
import { createPageHandler } from '../../contentScript/messages';
import type { FillReply, PageInfo } from '../../contentScript/messages';
import { SMS_PASSWORD } from './smsField';
import { testVisible } from './testVisible';

const options = { isVisible: testVisible };
const find = () => findOneTimeCode(document, options);
const names = (inputs: HTMLInputElement[] | null) => inputs?.map((input) => input.name || input.id);

describe('doğrulama kodu alanı', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('tarayıcı ipucu (one-time-code) en güçlü işaret', () => {
    document.body.innerHTML = '<form><input name="q" type="search"><input name="x" autocomplete="one-time-code"></form>';
    expect(names(find())).toEqual(['x']);
  });

  it('doğrulama kodu sözcükleri: ad, etiket ve yer tutucu (Türkçe dahil)', () => {
    const cases = [
      '<input name="otp">',
      '<input name="totpCode">',
      '<input id="mfa-code">',
      '<label for="k">Doğrulama kodu</label><input id="k">',
      '<input placeholder="Authenticator code">',
      '<input aria-label="One-time code">',
      '<input name="security_code" inputmode="numeric">',
      '<label for="g">Güvenlik kodu</label><input id="g">',
    ];
    for (const html of cases) {
      document.body.innerHTML = html;
      expect(find(), html).not.toBeNull();
    }
  });

  it('"kod" ancak rakam bekleyen kutuda sayılmalı; indirim, posta, ülke kodu ve müşteri kodu sayılmamalı', () => {
    document.body.innerHTML = '<input name="code" inputmode="numeric" maxlength="6">';
    expect(find()).not.toBeNull();
    const notCodes = [
      '<input name="code">',
      '<input name="promo_code" inputmode="numeric" maxlength="6">',
      '<input name="zip_code" inputmode="numeric" maxlength="5">',
      '<label for="p">Posta kodu</label><input id="p" inputmode="numeric" maxlength="5">',
      '<input name="country_code" type="tel">',
      '<label for="i">İndirim kodu</label><input id="i" maxlength="8">',
      '<label for="m">Müşteri kodu</label><input id="m" inputmode="numeric" maxlength="8">',
      '<input name="username"><input name="password" type="password">',
    ];
    for (const html of notCodes) {
      document.body.innerHTML = html;
      expect(find(), html).toBeNull();
    }
  });

  it('her hanesi ayrı kutu olan alan bütün olarak bulunmalı; ipucu ilk kutuda olsa da tek kutu sayılmamalı', () => {
    document.body.innerHTML = `<div>${Array.from({ length: 6 }, (_, i) => `<input id="h${i}" maxlength="1" inputmode="numeric"${i === 0 ? ' autocomplete="one-time-code"' : ''}>`).join('')}</div>`;
    expect(names(find())).toEqual(['h0', 'h1', 'h2', 'h3', 'h4', 'h5']);
  });

  it('parola kutusu ancak tarayıcı ipucuyla kod alanıdır; SMS ve tek kullanımlık şifre kutusu ne kod ne giriş alanıdır', () => {
    document.body.innerHTML = '<form action="/login"><input type="password" name="pin" autocomplete="one-time-code"><button>Doğrula</button></form>';
    expect(find()?.length).toBe(1);
    expect(findLogin(document, options)).toBeNull();
    // Eklenti bu kutularda bir şey göstermez (9 Aralık 2026: SMS şifresi kutusunda simge de istenmedi)
    const nothing = [
      SMS_PASSWORD,
      '<input type="password" name="smsPassword" placeholder="SMS ile gelen şifre">',
      '<input type="password" name="txtOTP">',
      '<label for="t">Tek kullanımlık şifre</label><input type="password" id="t">',
      '<input type="password" placeholder="Doğrulama kodu" maxlength="6">',
      '<input type="password" aria-label="Authenticator code">',
      // Parola sözcüklü metin kutusu (odaklanınca parola kutusuna döner)
      '<input type="text" name="smsSifre" placeholder="SMS Şifresi">',
    ];
    for (const html of nothing) {
      document.body.innerHTML = `<form action="/login">${html}<button>Doğrula</button></form>`;
      expect(find(), html).toBeNull();
      expect(findLogin(document, options), html).toBeNull();
    }
  });

  it('kart güvenlik kodu ve SMS\'in geçtiği telefon kutusu kod alanı değildir; parola kutusu başka türlü kod alanı sayılmaz', () => {
    const notCodes = [
      '<input type="password" name="cvv2" maxlength="3">',
      '<label for="k">Kart güvenlik kodu</label><input type="password" id="k" maxlength="3">',
      '<input type="password" name="cardSecurityCode" placeholder="Card security code">',
      '<label for="t">SMS gönderilecek cep telefonu</label><input id="t" type="tel" name="smsPhone">',
      '<input type="password" name="pin" inputmode="numeric" maxlength="6">',
      '<input type="password" name="kod" placeholder="Şifre">',
    ];
    for (const html of notCodes) {
      document.body.innerHTML = `<form>${html}</form>`;
      expect(find(), html).toBeNull();
    }
  });

  it('gizli ve salt okunur kutular seçilmemeli', () => {
    document.body.innerHTML = '<input name="otp" style="display:none"><input name="totp" readonly>';
    expect(find()).toBeNull();
  });

  it('2FA sayfasındaki tek kod kutusu kullanıcı adı sanılmamalı; "müşteri kodu" kullanıcı adı kalmalı', () => {
    document.body.innerHTML = '<form action="/login"><input name="code" inputmode="numeric" maxlength="6"><button>Doğrula</button></form>';
    expect(findLogin(document, options)).toBeNull();
    document.body.innerHTML =
      '<form action="/login"><label for="m">Müşteri kodu</label><input id="m" inputmode="numeric" maxlength="8"><input type="password" name="sifre"></form>';
    expect(findLogin(document, options)?.username?.id).toBe('m');
  });
});

describe('doğrulama kodunu doldurma', () => {
  it('tek kutuya bütünü, hane kutularına birer hane yazmalı; kutu sayısı tutmazsa yazmamalı', async () => {
    document.body.innerHTML = '<input name="otp">';
    expect(await fillOneTimeCode(find() as HTMLInputElement[], '123456')).toBe(true);
    expect((document.querySelector('input') as HTMLInputElement).value).toBe('123456');

    document.body.innerHTML = `<div>${'<input maxlength="1" inputmode="numeric">'.repeat(6)}</div>`;
    const boxes = find() as HTMLInputElement[];
    expect(await fillOneTimeCode(boxes, '987654')).toBe(true);
    expect(boxes.map((box) => box.value).join('')).toBe('987654');
    expect(await fillOneTimeCode(boxes, '12345678')).toBe(false);
  });

  it('sayfa mesajı: kod alanı bildirilmeli; kod sadece aynı sayfaya ve rakamsa yazılmalı', async () => {
    document.body.innerHTML = '<input name="otp" autocomplete="one-time-code">';
    const handle = createPageHandler('sayfa-1', options);
    expect((handle({ type: 'GET_TAB_INFO' }) as PageInfo).oneTimeCode).toBe(true);

    expect(await handle({ type: 'FILL_ONE_TIME_CODE', pageId: 'baska-sayfa', code: '123456' })).toEqual<FillReply>({
      success: false,
      reason: 'sayfa-degisti',
    });
    expect(handle({ type: 'FILL_ONE_TIME_CODE', pageId: 'sayfa-1', code: 'abc' })).toBeUndefined();
    expect(await handle({ type: 'FILL_ONE_TIME_CODE', pageId: 'sayfa-1', code: '123456' })).toEqual<FillReply>({ success: true });
    expect((document.querySelector('input') as HTMLInputElement).value).toBe('123456');

    document.body.innerHTML = '<input name="username"><input type="password" name="password">';
    expect((handle({ type: 'GET_TAB_INFO' }) as PageInfo).oneTimeCode).toBeUndefined();
    expect(await handle({ type: 'FILL_ONE_TIME_CODE', pageId: 'sayfa-1', code: '123456' })).toEqual<FillReply>({ success: false, reason: 'form-yok' });
  });
});
