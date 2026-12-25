import type { MsgId } from '../i18n';
import type { ClipboardClearResult } from '../services/qrScanner/QrScannerService';

/**
 * Görselden okunan QR'ın doğrulama kodu için anlamı (DOGRULAMA_KODLARI.md 3.10): sitenin kurulum bağlantısı (otpauth) kayıt
 * formuna yapıştırılmış gibi girer (normalizeOtpInput ve önizleme), Google Authenticator'ın aktarma kodu aktarmaya gider.
 * Hata kullanıcıya ne olduğunu ve ne yapacağını söyler.
 */
export type OtpQrReading = { kind: 'otp'; link: string } | { kind: 'migration'; link: string } | { kind: 'error'; message: MsgId };

/** values: görseldeki QR'ların içerikleri; null: panoda görsel yok. */
export function readOtpQr(values: string[] | null): OtpQrReading {
  if (values === null) return { kind: 'error', message: 'Panoda görsel yok. Önce QR kodunun ekran görüntüsünü panoya al.' };
  if (values.length === 0) return { kind: 'error', message: 'Görselde QR kodu bulunamadı. QR kodunun tamamı görünecek şekilde yeniden dene.' };
  const texts = values.map((value) => value.trim());
  const link = texts.find((text) => /^otpauth:\/\//i.test(text));
  if (link) return { kind: 'otp', link };
  const migration = texts.find((text) => /^otpauth-migration:/i.test(text));
  if (migration) return { kind: 'migration', link: migration };
  return {
    kind: 'error',
    message: 'Bu QR kodu bir iki adımlı doğrulama kurulumu değil. Sitenin iki adımlı doğrulama ayarında gösterdiği QR kodunu kullan.',
  };
}

/**
 * QR görselinin hangi yoldan verilebileceği. Kamerası olan cihaz (telefon) QR'ı kamerayla okur; kamerasız cihaz
 * (bilgisayar) görseli dosyadan seçer ya da panodan alır. camera undefined: yetenek henüz sorulurken düğme çıkmaz.
 */
export function otpImageSources({ camera, images, clipboard }: { camera: boolean | undefined; images: boolean; clipboard: boolean }): {
  file: boolean;
  clipboard: boolean;
} {
  const shown = camera === false && images;
  return { file: shown, clipboard: shown && clipboard };
}

/**
 * Panodan okunan QR görseli kurulum anahtarını taşır, ama pano sessizce silinmez (kullanıcının panosu onundur): görsel
 * panodan okunup kabul edilince (kurulum bağlantısı ya da aktarma kodu) ve platform panoyu temizleyebiliyorsa sakin bir
 * not ve "Panoyu temizle" çıkar. Dosyadan okunan görselde pano söz konusu değildir.
 */
export function clipboardNoteAfterRead({ source, accepted, canClear }: { source: 'clipboard' | 'file'; accepted: boolean; canClear: boolean }): boolean {
  return source === 'clipboard' && accepted && canClear;
}

/**
 * "Panoyu temizle"nin sonucu: pano yalnız hâlâ okunan görseli taşıyorsa temizlenir; temizledikten sonra görsel hâlâ
 * duruyorsa "temizlendi" denmez, nereden silineceği söylenir.
 */
export function clipboardClearMessage(result: ClipboardClearResult): MsgId {
  switch (result) {
    case 'cleared':
      return 'Pano temizlendi.';
    case 'changed':
      return 'Panoda artık başka bir şey var; dokunulmadı.';
    case 'remained':
      return 'Pano temizlenemedi; QR görseli hâlâ panoda. Pano geçmişi kullanıyorsan oradan sil.';
  }
}
