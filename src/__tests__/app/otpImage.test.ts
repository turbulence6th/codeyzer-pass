// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { clipboardClearMessage, clipboardNoteAfterRead, otpImageSources, readOtpQr } from '../../app/otpImage';
import { normalizeOtpInput } from '../../core';
import { decodeQrPixels } from '../../services/qrScanner/qrImageDecoder';
import { qrResmi } from '../qrResimleri';

/**
 * Bilgisayarda doğrulama kodu QR görselinden eklenir (DOGRULAMA_KODLARI.md 3.10): kamera yok, kullanıcı sitenin QR'ının
 * ekran görüntüsünü dosyadan seçer ya da panodan verir. Okunan otpauth bağlantısı yapıştırılan anahtarla aynı yoldan
 * (normalizeOtpInput, önizleme) geçer; Google Authenticator'ın aktarma kodu aktarmaya gider.
 */
const SITE = 'otpauth://totp/GitHub:ali%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=GitHub';
const AKTARMA = 'otpauth-migration://offline?data=CjEKCkhlbGxvId6tvu8SGEV4YW1wbGU6YWxpY2VAZ29vZ2xlLmNvbRoHRXhhbXBsZSABKAEwAhABGAEgAA%3D%3D';

describe('readOtpQr: görselden okunan QR içeriği', () => {
  it('sitenin otpauth bağlantısı yapıştırılan anahtarla aynı yoldan kayda girer', async () => {
    const values = await decodeQrPixels(qrResmi(SITE));
    const reading = readOtpQr(values);
    expect(reading).toEqual({ kind: 'otp', link: SITE });
    if (reading.kind !== 'otp') return;
    expect(normalizeOtpInput(reading.link)).toBe(normalizeOtpInput(SITE));
  });

  it("Google Authenticator'ın aktarma kodu aktarmaya yönlendirilir", () => {
    expect(readOtpQr([AKTARMA])).toEqual({ kind: 'migration', link: AKTARMA });
  });

  it('birden çok QR varsa kurulum bağlantısı seçilir', () => {
    expect(readOtpQr(['https://example.com', SITE])).toEqual({ kind: 'otp', link: SITE });
  });

  it('boşluklu içerik kırpılır', () => {
    expect(readOtpQr([`  ${SITE}\n`])).toEqual({ kind: 'otp', link: SITE });
  });

  it('panoda görsel yoksa, görselde QR yoksa ve QR kurulum değilse ne yapılacağını söyler', () => {
    expect(readOtpQr(null)).toEqual({ kind: 'error', message: "Panoda görsel yok. Önce QR kodunun ekran görüntüsünü panoya al." });
    expect(readOtpQr([])).toEqual({ kind: 'error', message: 'Görselde QR kodu bulunamadı. QR kodunun tamamı görünecek şekilde yeniden dene.' });
    expect(readOtpQr(['https://example.com/giris'])).toEqual({
      kind: 'error',
      message: 'Bu QR kodu bir iki adımlı doğrulama kurulumu değil. Sitenin iki adımlı doğrulama ayarında gösterdiği QR kodunu kullan.',
    });
  });
});

describe('otpImageSources: QR görselinin hangi yoldan verileceği', () => {
  it('kamerası olan cihazda (telefon) kamera kullanılır, görsel düğmeleri çıkmaz', () => {
    expect(otpImageSources({ camera: true, images: true, clipboard: false })).toEqual({ file: false, clipboard: false });
  });

  it('kamerasız cihaz (bilgisayar) görseli dosyadan ve panodan okur', () => {
    expect(otpImageSources({ camera: false, images: true, clipboard: true })).toEqual({ file: true, clipboard: true });
    expect(otpImageSources({ camera: false, images: true, clipboard: false })).toEqual({ file: true, clipboard: false });
  });

  it('görselden okuyamayan cihazda ve yetenek sorulurken düğme çıkmaz', () => {
    expect(otpImageSources({ camera: false, images: false, clipboard: false })).toEqual({ file: false, clipboard: false });
    expect(otpImageSources({ camera: undefined, images: true, clipboard: true })).toEqual({ file: false, clipboard: false });
  });
});

describe('panoda kalan QR görseli (DOGRULAMA_KODLARI.md 3.10)', () => {
  it('panodan başarıyla okunan görselden sonra not çıkmalı (pano sessizce temizlenmez)', () => {
    expect(clipboardNoteAfterRead({ source: 'clipboard', accepted: true, canClear: true })).toBe(true);
  });

  it('dosyadan okunan, kabul edilmeyen (QR yok, başka QR) ya da temizlenemeyen panoda not çıkmamalı', () => {
    expect(clipboardNoteAfterRead({ source: 'file', accepted: true, canClear: true })).toBe(false);
    expect(clipboardNoteAfterRead({ source: 'clipboard', accepted: false, canClear: true })).toBe(false);
    expect(clipboardNoteAfterRead({ source: 'clipboard', accepted: true, canClear: false })).toBe(false);
  });

  it('temizlemenin sonucu sade bir iletiyle söylenmeli: panoda başka bir şey varsa dokunulmadığı, görsel kaldıysa nereden silineceği', () => {
    expect(clipboardClearMessage('cleared')).toBe('Pano temizlendi.');
    expect(clipboardClearMessage('changed')).toBe('Panoda artık başka bir şey var; dokunulmadı.');
    expect(clipboardClearMessage('remained')).toBe('Pano temizlenemedi; QR görseli hâlâ panoda. Pano geçmişi kullanıyorsan oradan sil.');
  });
});
