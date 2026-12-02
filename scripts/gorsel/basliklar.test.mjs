// @vitest-environment node
// Pazarlama karelerinin başlıkları mağaza metinlerinin kurallarına uyar (kurallar mağaza aracının testlerinden:
// scripts/magaza/*.test.mjs): görselin üstündeki yazı da mağazanın meta verisidir.
import { describe, expect, it } from 'vitest';
import { BRAND, CAPTIONS, captionFor } from './basliklar.mjs';
import { LANGS } from './hedefler.mjs';

const texts = (store) => Object.entries(CAPTIONS[store]).flatMap(([shot, langs]) => Object.entries(langs).flatMap(([lang, c]) => [[`${shot}/${lang}`, c.title, lang], [`${shot}/${lang}`, c.sub, lang]]));
const all = () => [...Object.keys(CAPTIONS).flatMap(texts), ...LANGS.flatMap((lang) => Object.values(BRAND[lang]).map((text) => [`marka/${lang}`, text, lang]))];

describe('başlıkların kuralları', () => {
  it('App Store: başka mobil platformun adı geçmez (2.3.10)', () => {
    for (const [where, text] of texts('app-store')) expect(text, where).not.toMatch(/android|harmony|huawei|google play|windows phone|galaxy store/i);
  });

  it('Google Play: Apple’a özgü ve Android’de olmayan özellik geçmez', () => {
    for (const [where, text] of texts('google-play')) {
      expect(text, where).not.toMatch(/icloud|face id|touch id|safari|app store|testflight|anahtar zinciri|keychain/i);
      expect(text, where).not.toMatch(/passkey|geçiş anahtar/i);
    }
  });

  it('AppGallery: Google Drive, Chrome, Google Play ve Apple’a özgü özellik geçmez', () => {
    for (const [where, text] of texts('appgallery')) expect(text, where).not.toMatch(/google drive|chrome|google play|icloud|face id|touch id|safari|app store|passkey|geçiş anahtar/i);
  });

  it('kayıt "parola"dır, "şifre" yalnız şifrelemede (AGENTS.md 5.9); fiyat, "ücretsiz" ve sıralama yok', () => {
    for (const [where, text] of all()) {
      expect(text, where).not.toMatch(/şifre(?!l|siz| çöz)/i);
      expect(text, where).not.toMatch(/ücretsiz|bedava|\bfree\b|en iyi|\bbest\b|#1|indir|download|₺|\$/i);
      expect([...text].every((ch) => ch.codePointAt(0) <= 0xffff), where).toBe(true);
    }
  });

  it('İngilizcede Türkçe harf yok; vurgu işaretleri kapalı ve iki dilde aynı', () => {
    for (const [where, text, lang] of all()) {
      if (lang === 'en') expect(text, where).not.toMatch(/[çğıöşüÇĞİÖŞÜ]/);
      expect(text.split('**').length % 2, where).toBe(1);
    }
    for (const store of Object.keys(CAPTIONS))
      for (const [shot, langs] of Object.entries(CAPTIONS[store])) expect(langs.tr.title.includes('**'), `${store}/${shot}`).toBe(langs.en.title.includes('**'));
  });

  it('her mağazada aynı ekranlar iki dilde; eksik başlık hatadır', () => {
    const shots = Object.keys(CAPTIONS['app-store']).sort();
    for (const store of Object.keys(CAPTIONS)) {
      expect(Object.keys(CAPTIONS[store]).sort(), store).toEqual(shots);
      for (const shot of shots) for (const lang of LANGS) expect(CAPTIONS[store][shot][lang]?.title, `${store}/${shot}/${lang}`).toBeTruthy();
    }
    expect(() => captionFor('app-store', 'yok', 'tr')).toThrow(/başlık yok/);
  });
});
