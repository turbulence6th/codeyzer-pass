// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  base32ToBytes,
  buildOtpAuth,
  bytesToBase32,
  hotp,
  normalizeOtpInput,
  OtpFormatError,
  OtpOneTimeCodeError,
  parseOtpAuth,
  totp,
} from '../../core/otp';
import type { OtpAlgorithm } from '../../core/otp';
import { utf8ToBytes } from '../../core';

// RFC 6238 Ek B'deki anahtarlar: her algoritma için anahtar uzunluğu özetin boyu kadardır
const SECRETS: Record<OtpAlgorithm, Uint8Array> = {
  SHA1: utf8ToBytes('12345678901234567890'),
  SHA256: utf8ToBytes('12345678901234567890123456789012'),
  SHA512: utf8ToBytes('1234567890123456789012345678901234567890123456789012345678901234'),
};

describe('TOTP (RFC 6238 test vektörleri)', () => {
  const vectors: Array<[number, Record<OtpAlgorithm, string>]> = [
    [59, { SHA1: '94287082', SHA256: '46119246', SHA512: '90693936' }],
    [1111111109, { SHA1: '07081804', SHA256: '68084774', SHA512: '25091201' }],
    [1111111111, { SHA1: '14050471', SHA256: '67062674', SHA512: '99943326' }],
    [1234567890, { SHA1: '89005924', SHA256: '91819424', SHA512: '93441116' }],
    [2000000000, { SHA1: '69279037', SHA256: '90698825', SHA512: '38618901' }],
    [20000000000, { SHA1: '65353130', SHA256: '77737706', SHA512: '47863826' }],
  ];

  it.each(vectors)('%i. saniyedeki kodlar', async (seconds, expected) => {
    for (const algorithm of ['SHA1', 'SHA256', 'SHA512'] as const) {
      const result = await totp({ secret: SECRETS[algorithm], algorithm, digits: 8, period: 30 }, seconds * 1000);
      expect(result.code).toBe(expected[algorithm]);
    }
  });

  it('kodun süresi dönemin sonunda dolmalı', async () => {
    const params = { secret: SECRETS.SHA1, algorithm: 'SHA1' as const, digits: 6, period: 30 };
    expect((await totp(params, 59_000)).expiresAt).toBe(60_000);
    expect((await totp(params, 60_000)).expiresAt).toBe(90_000);
    expect((await totp(params, 59_999)).code).toBe((await totp(params, 30_000)).code);
  });
});

describe('HOTP (RFC 4226 test vektörleri)', () => {
  it('sayaç 0–9 için kodlar', async () => {
    const expected = ['755224', '287082', '359152', '969429', '338314', '254676', '287922', '162583', '399871', '520489'];
    for (let counter = 0; counter < expected.length; counter++) {
      expect(await hotp(SECRETS.SHA1, counter, 'SHA1', 6)).toBe(expected[counter]);
    }
  });
});

describe('Base32 (RFC 4648)', () => {
  it('test vektörleri ve geri dönüş', () => {
    const cases: Array<[string, string]> = [
      ['f', 'MY'],
      ['fo', 'MZXQ'],
      ['foo', 'MZXW6'],
      ['foob', 'MZXW6YQ'],
      ['fooba', 'MZXW6YTB'],
      ['foobar', 'MZXW6YTBOI'],
    ];
    for (const [text, encoded] of cases) {
      expect(bytesToBase32(utf8ToBytes(text))).toBe(encoded);
      expect(Array.from(base32ToBytes(encoded))).toEqual(Array.from(utf8ToBytes(text)));
    }
  });

  it('boşluk, tire, dolgu ve küçük harf yok sayılmalı; geçersiz harf reddedilmeli', () => {
    expect(Array.from(base32ToBytes('mzxw 6ytb-oi======'))).toEqual(Array.from(utf8ToBytes('foobar')));
    expect(() => base32ToBytes('MZXW1')).toThrow(OtpFormatError);
    expect(() => base32ToBytes('   ')).toThrow(OtpFormatError);
  });
});

describe('otpauth bağlantısı', () => {
  const secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';

  it('Google Authenticator biçimi okunmalı: varsayılanlar, site ve hesap', () => {
    const params = parseOtpAuth(`otpauth://totp/GitHub:deniz%40example.com?secret=${secret}&issuer=GitHub`);
    expect(params).toMatchObject({ algorithm: 'SHA1', digits: 6, period: 30, issuer: 'GitHub', account: 'deniz@example.com' });
    expect(bytesToBase32(params.secret)).toBe(secret);
  });

  it('issuer parametresi etiketteki siteden önce gelmeli; etiket yalnız hesap olabilir', () => {
    expect(parseOtpAuth(`otpauth://totp/Eski:deniz?secret=${secret}&issuer=Yeni`).issuer).toBe('Yeni');
    expect(parseOtpAuth(`otpauth://totp/deniz?secret=${secret}`)).toMatchObject({ account: 'deniz' });
    expect(parseOtpAuth(`otpauth://totp/deniz?secret=${secret}`).issuer).toBeUndefined();
  });

  it('algoritma, hane ve süre ayarları okunmalı', () => {
    const params = parseOtpAuth(`otpauth://totp/Site:a?secret=${secret}&algorithm=sha256&digits=8&period=60`);
    expect(params).toMatchObject({ algorithm: 'SHA256', digits: 8, period: 60 });
  });

  it('geçersiz bağlantılar anlaşılır hatayla reddedilmeli', () => {
    const bad = [
      'https://example.com',
      `otpauth://hotp/Site:a?secret=${secret}&counter=0`,
      'otpauth://totp/Site:a',
      'otpauth://totp/Site:a?secret=MZXW6',
      `otpauth://totp/Site:a?secret=${secret}&digits=4`,
      `otpauth://totp/Site:a?secret=${secret}&digits=abc`,
      `otpauth://totp/Site:a?secret=${secret}&period=0`,
      `otpauth://totp/Site:a?secret=${secret}&algorithm=MD5`,
      'bağlantı değil',
    ];
    for (const uri of bad) expect(() => parseOtpAuth(uri), uri).toThrow(OtpFormatError);
  });

  it('yazılan bağlantı aynı ayarlarla geri okunmalı; varsayılanlar yazılmamalı', () => {
    const params = parseOtpAuth(`otpauth://totp/A%20B:c?secret=${secret}&issuer=A%20B&digits=8`);
    const uri = buildOtpAuth(params);
    expect(uri).not.toContain('algorithm=');
    expect(uri).not.toContain('period=');
    expect(parseOtpAuth(uri)).toEqual(params);
  });

  it('iPhone\'daki çözücüyle aynı bağlantı ve aynı kod (Swift TotpTests; Python hmac ile de doğrulandı)', async () => {
    const at = 1_793_255_430_000;
    const custom = normalizeOtpInput(`otpauth://totp/x?secret=${secret}&issuer=Git%20Hub&algorithm=SHA256&digits=8&period=60`);
    expect(custom).toBe(`otpauth://totp/Git%20Hub%3Ax?secret=${secret}&issuer=Git%20Hub&algorithm=SHA256&digits=8&period=60`);
    expect((await totp(parseOtpAuth(custom), at)).code).toBe('31866998');
    const plain = normalizeOtpInput('jbsw y3dp ehpk 3pxp jbsw y3dp ehpk 3pxp', { issuer: 'Git Hub', account: 'deniz@ornek.com' });
    expect(plain).toBe(`otpauth://totp/Git%20Hub%3Adeniz%40ornek.com?secret=${secret}&issuer=Git%20Hub`);
    expect((await totp(parseOtpAuth(plain), at)).code).toBe('313480');
  });

  it('kurulum anahtarı tek başına verilirse site ve hesap kayıttan alınmalı', () => {
    const uri = normalizeOtpInput('jbsw y3dp ehpk 3pxp jbsw y3dp ehpk 3pxp', { issuer: 'GitHub', account: 'deniz' });
    expect(parseOtpAuth(uri)).toMatchObject({ issuer: 'GitHub', account: 'deniz', digits: 6, period: 30 });
    expect(bytesToBase32(parseOtpAuth(uri).secret)).toBe(secret);
    expect(normalizeOtpInput(`otpauth://totp/X:y?secret=${secret}`)).toBe(buildOtpAuth(parseOtpAuth(`otpauth://totp/X:y?secret=${secret}`)));
    expect(() => normalizeOtpInput('MZXW6')).toThrow(OtpFormatError);
    expect(() => normalizeOtpInput('otpauth-migration://offline?data=CjEKCkhlbGxvId6tvu8')).toThrow(/toplu aktarma/);
  });

  it('6–8 rakam, sitenin gönderdiği tek seferlik kod sayılır: kurulum anahtarı olmadığı ayrı bir hatayla söylenir', () => {
    // "234567" Base32'de geçerlidir ama kısadır; "123456" Base32 değildir: ikisi de SMS kodu gibi görünür
    for (const input of ['123456', '234567', ' 123 456 ', '123-456', '1234567', '12345678']) {
      expect(() => normalizeOtpInput(input)).toThrow(OtpOneTimeCodeError);
      expect(() => normalizeOtpInput(input)).toThrow(/tek seferlik kod/);
    }
    // Arayüz hatayı OtpFormatError olarak da tanır (iletisi gösterilir)
    expect(() => normalizeOtpInput('123456')).toThrow(OtpFormatError);
    for (const input of ['12345', '123456789', 'MZXW6', '12345a']) {
      expect(() => normalizeOtpInput(input)).not.toThrow(OtpOneTimeCodeError);
    }
  });
});
