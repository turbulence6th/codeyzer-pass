// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ENGLISH, OTP_SECRETS, sampleRecords } from './ornekKasa.mjs';

const RAW = JSON.parse(readFileSync(path.resolve(import.meta.dirname, '../../site/pass.codeyzer.com/scripts/ornek-kasa.json'), 'utf8'));
const byName = (records, name) => records.find((r) => r.metadata.serviceName === name);

describe('örnek kasa', () => {
  it('girdi VaultApp.importRecords\'un bugünkü biçiminde: { id, data, metadata } (payload sarmalı yok; 1 Aralık 2026\'da kırılmıştı)', () => {
    for (const r of sampleRecords(RAW, { lang: 'tr' })) {
      expect(Object.keys(r).sort()).toEqual(['data', 'id', 'metadata']);
    }
  });

  it('eski biçimin "sifre" alanı bugünkü "parola"ya taşınır, kimlikler korunur', () => {
    const records = sampleRecords(RAW, { lang: 'tr' });
    expect(records).toHaveLength(RAW.length);
    expect(records.map((r) => r.id)).toEqual(RAW.map((r) => r.id));
    for (const r of records) {
      expect(r.data.parola).toBeTruthy();
      expect(r.data.sifre).toBeUndefined();
    }
  });

  it('uydurma doğrulama kodları yalnız seçilen hesaplarda, otpauth biçiminde', () => {
    const records = sampleRecords(RAW, { lang: 'tr' });
    const withCode = records.filter((r) => r.data.otp).map((r) => r.metadata.serviceName);
    expect(withCode.sort()).toEqual(Object.keys(OTP_SECRETS).filter((name) => byName(records, name)).sort());
    expect(byName(records, 'GitHub').data.otp).toBe('otpauth://totp/GitHub:deniz%40ornek.com?secret=JBSWY3DPEHPK3PXP&issuer=GitHub');
  });

  it('İngilizcede kullanıcı adları ve yerel siteler değişir; yerine geçen sitenin bağlı uygulaması düşer', () => {
    const records = sampleRecords(RAW, { lang: 'en' });
    expect(records.some((r) => /deniz|ornek/.test(r.data.kullaniciAdi))).toBe(false);
    expect(byName(records, 'Garanti BBVA')).toBeUndefined();
    const paypal = byName(records, 'PayPal');
    expect(paypal.metadata.url).toBe(ENGLISH.sites['Garanti BBVA'].url);
    expect(paypal.metadata.android).toBeUndefined();
    expect(byName(records, 'Amazon').metadata.url).toBe('https://www.amazon.com');
    // Bağlı uygulaması olan evrensel kayıt dokunulmadan kalır
    expect(byName(records, 'GitHub').metadata.android).toBe('com.github.android');
    expect(byName(records, 'GitHub').data.otp).toContain('alex%40example.com');
  });
});
