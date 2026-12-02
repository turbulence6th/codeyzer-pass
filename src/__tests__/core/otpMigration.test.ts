// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { bytesToBase32, OtpFormatError, parseOtpMigration, totp } from '../../core';

// Python'la (elle protobuf kodlayarak) üretilen Google Authenticator aktarma kodları: 2 parçalı aktarmanın QR'ları
const FIRST =
  'otpauth-migration://offline?data=CjwKFEhlbGxvId6tvu9IZWxsbyHerb7vEhZHaXRIdWI6ZGVuaXpAb3JuZWsuY29tGgZHaXRIdWIgASgBMAIKLwoUMTIzNDU2Nzg5MDEyMzQ1Njc4OTASBWRlbml6GgpDbG91ZGZsYXJlIAIoAjACCjIKFEhlbGxvId6tvu9IZWxsbyHerb7vEgtFc2tpIHNheWHDpxoFQmFua2EgASgBMAE4BQotChQxMjM0NTY3ODkwMTIzNDU2Nzg5MBIJbWQ1IGhlc2FwGgRFc2tpIAQoATACEAEYAiAAKIetSw%3D%3D';
const SECOND = 'otpauth-migration://offline?data=CjsKFFRlc3RTZWNyZXRTdXBlclNlY3JlEhdUw7xya8OnZSBhZCDEn8O8xZ9pw7bDpxoExLDFnyAAKAAwABABGAIgASiHrUs%3D';

describe('Google Authenticator aktarma kodu', () => {
  it('hesaplar, ayarları ve parça bilgisi okunmalı; kullanılamayanlar nedeniyle işaretlenmeli', () => {
    const batch = parseOtpMigration(FIRST);
    expect(batch).toMatchObject({ batchId: 1234567, batchIndex: 0, batchSize: 2 });
    const [github, cloudflare, hotp, md5] = batch.accounts;
    expect(github).toMatchObject({ issuer: 'GitHub', account: 'deniz@ornek.com', params: { algorithm: 'SHA1', digits: 6, period: 30 } });
    expect(bytesToBase32(github.params?.secret as Uint8Array)).toBe('JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP');
    expect(cloudflare).toMatchObject({ issuer: 'Cloudflare', account: 'deniz', params: { algorithm: 'SHA256', digits: 8 } });
    expect(bytesToBase32(cloudflare.params?.secret as Uint8Array)).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    expect(hotp).toEqual({ issuer: 'Banka', account: 'Eski sayaç', unsupported: 'Sayaç tabanlı (HOTP) kod' });
    expect(md5).toEqual({ issuer: 'Eski', account: 'md5 hesap', unsupported: 'Desteklenmeyen algoritma' });
  });

  it('belirtilmemiş ayarlar varsayılan sayılmalı; Türkçe adlar bozulmamalı', async () => {
    const batch = parseOtpMigration(SECOND);
    expect(batch).toMatchObject({ batchId: 1234567, batchIndex: 1, batchSize: 2 });
    const [account] = batch.accounts;
    expect(account).toMatchObject({ issuer: 'İş', account: 'Türkçe ad ğüşiöç', params: { algorithm: 'SHA1', digits: 6, period: 30 } });
    expect(bytesToBase32(account.params?.secret as Uint8Array)).toBe('KRSXG5CTMVRXEZLUKN2XAZLSKNSWG4TF');
    expect((await totp(account.params!, 59_000)).code).toMatch(/^\d{6}$/);
  });

  it('base64\'teki "+" boşluğa dönmüşse de okunmalı; bozuk ve boş kodlar anlaşılır hatayla reddedilmeli', () => {
    // Kodlanmamış "+" (bazı QR okuyucular böyle verir); Python'la üretildi
    const plus = 'otpauth-migration://offline?data=CikKFAcUIS47SFVib3yJlqOwvcrX5PH+EgVkZW5pehoEU2l0ZSABKAEwAhABGAEgACgq';
    const [account] = parseOtpMigration(plus).accounts;
    expect(account).toMatchObject({ issuer: 'Site', account: 'deniz' });
    expect(bytesToBase32(account.params?.secret as Uint8Array)).toBe('A4KCCLR3JBKWE334RGLKHMF5ZLL6J4P6');
    for (const bad of ['otpauth-migration://offline', 'otpauth-migration://offline?data=%%%', 'otpauth-migration://offline?data=CgM=', 'https://x.com']) {
      expect(() => parseOtpMigration(bad), bad).toThrow(OtpFormatError);
    }
  });
});
