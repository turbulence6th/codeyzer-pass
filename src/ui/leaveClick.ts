/**
 * Tıklanan öğe kullanıcıyı uygulamadan çıkarır mı: sistemin tarayıcısında açılan bağlantı (eklenti mağazası, gizlilik,
 * destek), e-posta uygulamasını açan bağlantı, sistemin dosya seçicisini açan dosya kutusu (QR görüntüsü). Otomatik kilit
 * "Uygulamadan çıkınca" bunlardan hemen sonra gelen çıkışta kilitlemez (VaultApp.expectLeave, src/app/leaveLock.ts).
 */
export function leavesApp(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target instanceof HTMLInputElement && target.type === 'file') return true;
  const link = target.closest('a[href]');
  return link !== null && /^(https?|mailto):/i.test(link.getAttribute('href') ?? '');
}
