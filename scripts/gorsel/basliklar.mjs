// Pazarlama karelerinin başlıkları, iki dilde. Metinler mağaza belgelerinden (magaza/*.md) ve sitenin metinlerinden
// türetildi; her mağazanın metin kuralı burada da geçerlidir (basliklar.test.mjs denetler): App Store'da başka mobil
// platformun adı geçmez, Play'de Apple'a özgü özellik (iCloud, Face ID, Safari) geçmez, AppGallery'de Google Drive, Chrome ve
// Google Play de geçmez; kayıt "parola"dır, "şifre" yalnız şifrelemede (AGENTS.md 5.9); fiyat, "ücretsiz" ve sıralama yok.
// Biçim: `**vurgu**` (sitenin başlıkları gibi), ` · ` bağımsız ifadeleri ayırır (sığmayan satır önce oradan kırılır).
// Dil kuralları DIL_DESTEGI.md 16.5: kısa cümle, ikinci kişi ("sen", "you"); terimler: kasa vault, kayıt item, doğrulama
// kodu verification code.

const COMMON = {
  kasa: {
    tr: { title: 'Parolaların **sadece senin cihazlarında**', sub: 'Hesap yok · Ana parola yok · Bizim sunucumuz yok' },
    en: { title: 'Your passwords, **only on your devices**', sub: 'No account · No master password · No server of ours' },
  },
  kodlar: {
    tr: { title: 'Doğrulama kodları **parolalarının yanında**', sub: 'Sitenin QR kodunu okut ya da kurulum anahtarını yapıştır' },
    en: { title: 'Verification codes **next to your passwords**', sub: 'Scan the site’s QR code or paste the setup key' },
  },
  uretici: {
    tr: { title: 'Güçlü parolalar **tek dokunuşla**', sub: 'Uzunluğu ve karakterleri sen seç' },
    en: { title: 'Strong passwords **in one tap**', sub: 'You choose the length and the characters' },
  },
  cihazlar: {
    tr: { title: 'Yeni cihazını **QR koduyla bağla**', sub: 'İki ekranda aynı güvenlik kodunu gördüğünde onayla' },
    en: { title: 'Add a device **with a QR code**', sub: 'Confirm when both screens show the same security code' },
  },
};

/** Mağaza → ekran → dil → { title, sub }. Eşitleme anlatısı mağazanın platformunda olanı söyler. */
export const CAPTIONS = {
  'app-store': {
    ...COMMON,
    kayit: {
      tr: { title: 'Mac’inle **doğrudan eşitlenir**', sub: 'Aynı Wi-Fi’da cihazdan cihaza · Evden uzaktayken kendi iCloud’undan' },
      en: { title: 'Syncs **directly** with your Mac', sub: 'Device to device on the same Wi-Fi · Through your own iCloud when you’re away' },
    },
  },
  'google-play': {
    ...COMMON,
    kayit: {
      tr: { title: 'Cihazların arasında **doğrudan eşitlenir**', sub: 'Aynı Wi-Fi’da cihazdan cihaza · Uzaktayken istersen kendi Google Drive’ından' },
      en: { title: 'Syncs **directly** between your devices', sub: 'Device to device on the same Wi-Fi · Optionally via your own Google Drive when away' },
    },
  },
  appgallery: {
    ...COMMON,
    kayit: {
      tr: { title: 'Cihazların arasında **doğrudan eşitlenir**', sub: 'Aynı Wi-Fi’da cihazdan cihaza · İnternet bile gerekmez' },
      en: { title: 'Syncs **directly** between your devices', sub: 'Device to device on the same Wi-Fi · No internet needed' },
    },
  },
};

/** Marka kareleri: Play'in öne çıkan grafiği ve Chrome Web Store'un küçük tanıtım karosu (sitenin başlığı). */
export const BRAND = {
  tr: { title: 'Parolaların **sadece senin cihazlarında.**', sub: 'Sunucusuz parola yöneticisi · Hesap yok · Ana parola yok', short: 'Sunucusuz parola yöneticisi' },
  en: { title: 'Your passwords, **only on your devices.**', sub: 'Serverless password manager · No account · No master password', short: 'Serverless password manager' },
};

/** Kümenin başlığı; olmayan ekran ya da dil hatadır (kare başlıksız gitmesin). */
export function captionFor(store, shot, lang) {
  const caption = CAPTIONS[store]?.[shot]?.[lang];
  if (!caption) throw new Error(`başlık yok: ${store} › ${shot} › ${lang} (scripts/gorsel/basliklar.mjs)`);
  return caption;
}
