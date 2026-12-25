import type { DeviceView, LeftBehind } from '../app/VaultApp';
import { t, tCount } from '../i18n/locale';

/**
 * "Bu cihazdaki kasayı sil" onayının metni. Kasa başka cihazda yoksa silmek bütün kayıtları ve doğrulama kodlarını
 * kalıcı olarak götürür: o zaman bunu açıkça söyler ve (yedek alınabilen yerde) önce şifreli yedek önerir. Başka cihaz
 * varsa bu cihaz silmeden önce kendini onların listesinden çıkarır (KASA_VE_ANAHTARLAR.md 3.16): ulaşamadıkları silindikten
 * sonra söylenir (leftBehindNotice). Bu cihaz kasadan çıkarıldıysa burada yapılanların diğer cihazlarda olmayabileceğini söyler
 * ve yedek önerir.
 */
export function resetNotice(devices: readonly Pick<DeviceView, 'isSelf'>[], canBackup: boolean, selfRemoved = false): { message: string; offerBackup: boolean } {
  // Kasadan çıkarılan cihaz (AppState.selfRemoved): kasa diğer cihazlarda dursa da burada sonradan yapılan ya da henüz
  // eşitlenmemiş değişiklikler yalnız burada; "diğer cihazlarında durur" güvencesi verilmez, yedek önerilir (23 Aralık 2026)
  if (selfRemoved) {
    const message = t(
      'Anahtarlar ve kayıtlar bu cihazdan kalıcı olarak silinir. Bu cihaz kasadan çıkarıldığı için burada sonradan yaptığın ya da henüz eşitlenmemiş değişiklikler diğer cihazlarında olmayabilir.',
    );
    return canBackup ? { message: `${message} ${t('Silmeden önce şifreli yedek al.')}`, offerBackup: true } : { message, offerBackup: false };
  }
  if (devices.some((device) => !device.isSelf)) {
    return {
      message: t(
        'Anahtarlar ve kayıtlar bu cihazdan kalıcı olarak silinir. Kasa diğer cihazlarında durur: silmeden önce bu cihaz kendini onların listesinden çıkarır. Ulaşamadığı cihaz olursa hangileri olduğu silindikten sonra söylenir.',
      ),
      offerBackup: false,
    };
  }
  const message = t('Kasa yalnız bu cihazda: silersen bütün kayıtlar ve doğrulama kodları kalıcı olarak gider.');
  return canBackup ? { message: `${message} ${t('Silmeden önce şifreli yedek al.')}`, offerBackup: true } : { message, offerBackup: false };
}

/**
 * Anahtarları kaybolan kasayı silme onayının metni (kilit ekranı, AppState.keysLost). Kayıtlar bu cihazda zaten açılamaz:
 * silmek yalnız henüz hiçbir yere gitmemiş değişiklikleri götürür (diğer cihazlara mühürlü mektuplar; kilitliyken de
 * giderler, uygulama açık kalırsa). devices: kasanın durduğu diğer cihazların adları (VaultApp.lostVaultInfo); yoksa
 * bilinmiyor (ağ sırları da açılamadı): metin iki durumu da söyler.
 */
export function lostKeysResetNotice({ devices, unsent }: { devices?: readonly string[]; unsent: number }): string {
  if (!devices) {
    return t(
      'Kasanın başka hangi cihazlarında durduğu da bu cihazda okunamıyor. Kasa başka cihazlarındaysa onlarda durur: silince bu cihazı yeniden bağlayabilirsin, bu cihazı onların listesinden de çıkarmayı unutma. Kasa yalnız bu cihazdaysa kayıtlar anahtarı olmadan açılamaz; şifreli yedeğin varsa kurulum ekranından geri yükleyebilirsin.',
    );
  }
  if (devices.length === 0) {
    return t('Kasa yalnız bu cihazdaydı: kayıtlar anahtarı olmadan açılamaz. Silince kurulum ekranına dönülür; şifreli yedeğin varsa oradan geri yükleyebilirsin.');
  }
  const elsewhere = t('Kasa diğer cihazlarında durur ({devices}): silince bu cihazı yeniden bağlayabilirsin. Bu cihazı onların listesinden de çıkarmayı unutma.', {
    devices: devices.join(', '),
  });
  if (unsent === 0) return elsewhere;
  const unsentText = tCount(
    unsent,
    'Bu cihazdaki {count} değişiklik henüz diğer cihazlarına gitmedi: silersen kaybolur. Uygulama açıkken diğer cihazlarından biri aynı ağa gelince gider.·tekil',
    'Bu cihazdaki {count} değişiklik henüz diğer cihazlarına gitmedi: silersen kaybolur. Uygulama açıkken diğer cihazlarından biri aynı ağa gelince gider.',
  );
  return `${unsentText} ${elsewhere}`;
}

/**
 * Silmeden sonra kurulum ekranındaki not (AppState.leftBehind): kendini çıkaran işlem bu cihazlara bırakılamadı, kullanıcı
 * bu cihazı onlarda elle çıkarır. Bazılarına bırakıldıysa onlar eşitlenince iletir: not yine de kalırsa çıkarılmasını söyler.
 * Adlar yalnız gösterilir. Değere ek gelmez: tekil ve çoğul ayrı tam cümle.
 */
export function leftBehindNotice({ self, devices, someReached }: LeftBehind): string {
  const params = { self, devices: devices.join(', ') };
  if (someReached) {
    return devices.length === 1
      ? t("Kasanın bu cihazdan silindiği {devices} cihazına doğrudan bildirilemedi. Bildirilen cihazların onunla eşitlenince bunu iletir; {self} yine de onun listesinde kalırsa Cihazlar'dan çıkar.", params)
      : t("Kasanın bu cihazdan silindiği şu cihazlarına doğrudan bildirilemedi: {devices}. Bildirilen cihazların onlarla eşitlenince bunu iletir; {self} yine de onların listesinde kalırsa Cihazlar'dan çıkar.", params);
  }
  return devices.length === 1
    ? t("Kasanın bu cihazdan silindiği {devices} cihazına bildirilemedi. Orada {self} cihazını Cihazlar'dan çıkar.", params)
    : t("Kasanın bu cihazdan silindiği diğer cihazlarına bildirilemedi: {devices}. Onlarda {self} cihazını Cihazlar'dan çıkar.", params);
}
