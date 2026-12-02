// Görsellerdeki örnek kasa: tanıtım sitesinin uydurma kayıtları (site/pass.codeyzer.com/scripts/ornek-kasa.json, v3 dışa
// aktarma biçiminde; parola eski "sifre" alanında) bugünkü kayıt biçimine çevrilir, birkaçına uydurma doğrulama kodu eklenir.
// İngilizcede kullanıcı adları ve Türkiye'ye özgü siteler (banka, alışveriş) evrensel olanlarla değişir; yerine geçen sitenin
// bağlı uygulaması düşer (başka sitenin paket adı kalmasın).

/** Uydurma TOTP anahtarları (base32); kod ekranında bu hesaplar görünür. */
export const OTP_SECRETS = {
  GitHub: 'JBSWY3DPEHPK3PXP',
  Gmail: 'KRUGS4ZANFZSAYJA',
  Dropbox: 'MFRGGZDFMZTWQ2LK',
  Amazon: 'GEZDGNBVGY3TQOJQ',
  Discord: 'NBSWY3DPO5XXE3DE',
};

/** İngilizce örnek: kullanıcı adları ve yerel siteler (bağlı uygulamaları düşer: başka sitenin paketi kalmasın). */
export const ENGLISH = {
  names: {
    'deniz.yilmaz@gmail.com': 'alex.morgan@gmail.com',
    'deniz@ornek.com': 'alex@example.com',
    'deniz@icloud.com': 'alex@icloud.com',
    denizyilmaz: 'alexmorgan',
    denizoynuyor: 'alexplays',
  },
  sites: {
    'Garanti BBVA': { serviceName: 'PayPal', url: 'https://www.paypal.com' },
    Trendyol: { serviceName: 'eBay', url: 'https://www.ebay.com' },
    Amazon: { serviceName: 'Amazon', url: 'https://www.amazon.com' },
  },
};

const APP_KEYS = ['android', 'ios'];

/** Örnek kayıtlar → VaultApp.importRecords'un girdisi: [{ id, data, metadata }] (1 Aralık 2026'dan önce payload sarmalıydı). lang: 'tr' | 'en'. */
export function sampleRecords(raw, { lang }) {
  return raw.map(({ id, data, metadata }) => {
    let meta = { ...metadata };
    let user = data.kullaniciAdi;
    if (lang !== 'tr') {
      user = ENGLISH.names[user] ?? user;
      const site = ENGLISH.sites[meta.serviceName];
      if (site) meta = { ...Object.fromEntries(Object.entries(meta).filter(([key]) => !APP_KEYS.includes(key))), ...site };
    }
    const secret = OTP_SECRETS[meta.serviceName];
    const issuer = encodeURIComponent(meta.serviceName);
    const otp = secret && `otpauth://totp/${issuer}:${encodeURIComponent(user)}?secret=${secret}&issuer=${issuer}`;
    return { id, data: { kullaniciAdi: user, parola: data.parola ?? data.sifre, ...(otp ? { otp } : {}) }, metadata: meta };
  });
}
