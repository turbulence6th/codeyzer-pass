// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { fillNotice } from '../../ui/fillNotice';

// Açılır pencerede "Doldur" ve "Kodu doldur"dan önceki onay (6.4; inceleme bulgusu C10)
describe('açılır pencerede doldurmadan önceki onay', () => {
  const github = { id: 'gh', title: 'GitHub' };
  const paypal = { id: 'pp', title: 'PayPal' };
  const page = { site: 'github.com', unsecured: false, siteAccounts: [{ id: 'gh' }] };

  it('sitenin kendi hesabı güvenli sayfada sormadan dolar', () => {
    expect(fillNotice(github, page)).toBeUndefined();
    expect(fillNotice(github, page, true)).toBeUndefined();
  });

  it('aramadan seçilen başka sitenin hesabı önce sorar: sayfa o sitenin taklidi olabilir', () => {
    const notice = fillNotice(paypal, { ...page, site: 'paypal-giris.com', siteAccounts: [] });
    expect(notice?.title).toBe('Bu hesap paypal-giris.com için kayıtlı değil');
    expect(notice?.message).toContain('PayPal başka bir sitenin hesabı');
    expect(notice?.message).toContain('parolayı');
    expect(notice?.message).not.toContain('şifrelenmemiş');
    expect(fillNotice(paypal, { ...page, site: 'paypal-giris.com', siteAccounts: [] }, true)?.message).toContain('doğrulama kodunu');
  });

  it('başka sitenin hesabı şifrelenmemiş sayfada ikisini birden söyler', () => {
    const notice = fillNotice(paypal, { site: 'paypal-giris.com', unsecured: true, siteAccounts: [] });
    expect(notice?.title).toBe('Bu hesap paypal-giris.com için kayıtlı değil');
    expect(notice?.message).toContain('şifrelenmemiş bağlantı');
  });

  it('sitenin https\'te kaydedilen hesabı şifrelenmemiş sayfada sorar; http ile kaydedilen sormaz (masaüstünün işareti)', () => {
    const unsecured = { site: 'eski-site.com', unsecured: true, siteAccounts: [{ id: 'gh', unsecured: true }, { id: 'modem' }] };
    expect(fillNotice(github, unsecured)?.title).toBe('Bu sayfa şifrelenmemiş bağlantı kullanıyor');
    expect(fillNotice(github, unsecured, true)?.message).toContain('doğrulama kodunu');
    // Aramadan gelse de sitenin listesindeki hesap listedeki işaretle karar verir
    expect(fillNotice({ id: 'modem', title: 'Modem' }, unsecured)).toBeUndefined();
  });

  it('form yazılanı başka bir siteye gönderiyorsa sitenin kendi hesabı da önce sorar (inceleme bulgusu H14)', () => {
    const notice = fillNotice(github, { ...page, formSite: 'toplayici.example' });
    expect(notice?.title).toBe('Bu form başka bir siteye gönderiyor');
    expect(notice?.message).toBe(
      'Bu sayfa github.com, ama form yazılanı toplayici.example sitesine gönderiyor. Sayfaya sonradan eklenmiş bir form olabilir: parolayı yalnız emin olduğun forma yaz.',
    );
    // Şifrelenmemiş sayfada ikisi birden
    const unsecured = fillNotice(github, { site: 'github.com', unsecured: true, siteAccounts: [{ id: 'gh', unsecured: true }], formSite: 'toplayici.example' });
    expect(unsecured?.title).toBe('Bu form başka bir siteye gönderiyor');
    expect(unsecured?.message).toContain('şifrelenmemiş bağlantı da');
    // Başka sitenin hesabıysa onun uyarısına eklenir
    const other = fillNotice(paypal, { ...page, formSite: 'toplayici.example' });
    expect(other?.title).toBe('Bu hesap github.com için kayıtlı değil');
    expect(other?.message).toContain('Form da yazılanı toplayici.example sitesine gönderiyor.');
  });

  it('sekmede site yoksa sorulmaz: doldurulacak sayfa yok', () => {
    expect(fillNotice(paypal, { site: undefined, unsecured: false, siteAccounts: [] })).toBeUndefined();
  });
});
