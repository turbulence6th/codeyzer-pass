/**
 * Arayüzün kullanabileceği tarayıcı izinleri (main.ts › setPermissionRequestHandler ve setPermissionCheckHandler): yalnız
 * panoya yazma. Bilgisayarda kamera yok (30 Kasım 2026 kararı): Electron'un `media` izni (kamera ve mikrofon) hiçbir türüyle
 * verilmez; QR'ı bilgisayar gösterir, telefon okur (MASAUSTU_UYGULAMASI.md 7.3).
 */
export function webPermissionAllowed(permission: string): boolean {
  return permission === 'clipboard-sanitized-write';
}
