import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { findLogin } from '../../contentScript/fields';
import { fillLogin } from '../../contentScript/fill';
import { testVisible } from './testVisible';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const fill = async (username: string, password: string) => {
  const fields = findLogin(document, { isVisible: testVisible });
  return fields ? fillLogin(fields, username, password) : false;
};
const byName = (name: string) => document.querySelector(`[name="${name}"]`) as HTMLInputElement;

describe('fillLogin', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('kullanıcı adını ve parolayı yazar, kullanıcı yazmış gibi olayları tetikler', async () => {
    document.body.innerHTML = '<form><input name="username"><input type="password" name="password"></form>';
    const events: string[] = [];
    for (const type of ['focus', 'blur', 'keydown', 'input', 'keyup', 'change']) {
      document.addEventListener(type, (event) => events.push(`${(event.target as HTMLInputElement).name}:${type}`), true);
    }

    expect(await fill('deniz', 'gizli')).toBe(true);
    expect(byName('username').value).toBe('deniz');
    expect(byName('password').value).toBe('gizli');
    expect(events).toEqual([
      'username:focus', 'username:keydown', 'username:input', 'username:keyup', 'username:change', 'username:blur',
      'password:focus', 'password:keydown', 'password:input', 'password:keyup', 'password:change',
    ]);
    expect(document.activeElement).toBe(byName('password'));
  });

  it('parola HTML niteliğine yazılmaz: sayfadaki betikler ve CSS seçicileri okuyamaz', async () => {
    document.body.innerHTML = '<form><input name="username"><input type="password" name="password"></form>';
    await fill('deniz', 'gizli');
    expect(byName('password').getAttribute('value')).toBeNull();
    expect(document.body.innerHTML).not.toContain('gizli');
  });

  it('parola adında "pass" ya da "pin" geçen başka kutulara yazılmaz', async () => {
    document.body.innerHTML = `
      <form><input type="email" name="email"><input type="password" name="password"></form>
      <form><input type="text" name="shipping_city"><input type="text" name="passenger_name"><input type="text" name="compass_note"><input type="text" id="spinner-label" name="spinner"></form>`;
    await fill('deniz', 'gizli');
    for (const name of ['shipping_city', 'passenger_name', 'compass_note', 'spinner']) expect(byName(name).value, name).toBe('');
    expect(byName('password').value).toBe('gizli');
  });

  it('parola değiştirme formunda yeni parola alanlarına yazılmaz', async () => {
    document.body.innerHTML = `
      <form>
        <input type="password" name="current_password">
        <input type="password" name="new_password" autocomplete="new-password">
        <input type="password" name="new_password_confirm" autocomplete="new-password">
      </form>`;
    await fill('deniz', 'gizli');
    expect(byName('current_password').value).toBe('gizli');
    expect(byName('new_password').value).toBe('');
    expect(byName('new_password_confirm').value).toBe('');
  });

  it('e-Devlet: görünür maskeli kutu ve formun gönderdiği gizli parola kutusu', async () => {
    document.body.innerHTML = `
      <form action="/ers/login.xhtml">
        <input name="tckn" type="text" placeholder="TC Kimlik Numaranız">
        <input name="fake_password" type="text" style="-webkit-text-security: disc" placeholder="Parolanız">
        <input name="parolam" type="password" style="display:none" autocomplete="new-password">
      </form>`;
    // Sitenin kendi betiği: görünür kutudaki değeri tuş bırakılınca gizli kutuya kopyalar
    byName('fake_password').addEventListener('keyup', () => {
      byName('parolam').value = byName('fake_password').value;
    });

    expect(await fill('12345678901', '87654321')).toBe(true);
    expect(byName('tckn').value).toBe('12345678901');
    expect(byName('fake_password').value).toBe('87654321');
    expect(byName('parolam').value).toBe('87654321');
    expect(byName('parolam').getAttribute('value')).toBeNull();
  });

  it('Findeks: site parola kutusunu kilitli açar, odaklanınca kilidi kaldırıp içini boşaltır; parola bundan sonra yazılır', async () => {
    document.body.innerHTML = `
      <form action="/ers/login.xhtml">
        <input id="tckn" name="tckn" type="text" autocomplete="off" maxlength="11" placeholder="TC Kimlik Numaranız">
        <input name="fake-username-field" type="text" readonly autocomplete="username" data-gizli>
        <input id="fake_password" name="new-password-input" type="text" readonly autocomplete="new-password" maxlength="6"
               style="-webkit-text-security: disc" placeholder="Parolanız">
        <input id="parolam" name="parolam" type="password" style="display:none" autocomplete="new-password">
      </form>`;
    const visible = byName('new-password-input');
    // Sitenin kendi betiği: odaklanınca kilidi kaldırır ve 1 ms sonra kutuyu boşaltır, değeri keyup'ta gizli kutuya kopyalar
    visible.addEventListener('focus', () => {
      visible.removeAttribute('readonly');
      setTimeout(() => (visible.value = ''), 1);
    });
    visible.addEventListener('keyup', () => {
      byName('parolam').value = visible.value;
    });

    expect(await fill('12345678901', '123456')).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(byName('tckn').value).toBe('12345678901');
    expect(visible.value).toBe('123456');
    expect(byName('parolam').value).toBe('123456');
    expect(byName('fake-username-field').value).toBe('');
  });

  it('odaklanınca da salt okunur kalan parola kutusuna ve onun gizli kutusuna yazılmaz', async () => {
    document.body.innerHTML = `
      <form>
        <input name="username">
        <input name="fake_password" type="text" readonly style="-webkit-text-security: disc" placeholder="Parolanız">
        <input name="parolam" type="password" style="display:none">
      </form>`;
    expect(await fill('deniz', 'gizli')).toBe(true);
    expect(byName('username').value).toBe('deniz');
    expect(byName('fake_password').value).toBe('');
    expect(byName('parolam').value).toBe('');
    expect(await fill('', 'gizli')).toBe(false);
  });

  it('kullanıcı adı boşsa sadece parola, hiçbir alan yazılamazsa false', async () => {
    document.body.innerHTML = '<form><input name="username" value="eski"><input type="password" name="password"></form>';
    expect(await fill('', 'gizli')).toBe(true);
    expect(byName('username').value).toBe('eski');
    expect(byName('password').value).toBe('gizli');

    document.body.innerHTML = '<p>Form yok</p>';
    expect(await fill('deniz', 'gizli')).toBe(false);
  });

  describe('React', () => {
    let container: HTMLDivElement;
    let root: ReturnType<typeof createRoot>;

    function ReactLogin() {
      const [username, setUsername] = useState('');
      const [password, setPassword] = useState('');
      return (
        <form>
          <input name="username" value={username} onChange={(event) => setUsername(event.target.value)} />
          <input type="password" name="password" value={password} onChange={(event) => setPassword(event.target.value)} />
          <output id="durum">{`${username}|${password}`}</output>
        </form>
      );
    }

    beforeEach(async () => {
      container = document.createElement('div');
      document.body.append(container);
      root = createRoot(container);
      await act(async () => root.render(<ReactLogin />));
    });

    afterEach(async () => {
      await act(async () => root.unmount());
    });

    it('kontrollü alanlarda React durumu da güncellenir; form dolu görünüp boş gönderilmez', async () => {
      await act(async () => {
        await fill('deniz', 'gizli');
      });
      expect(document.getElementById('durum')?.textContent).toBe('deniz|gizli');
    });
  });
});
