import { listNames, t } from '../i18n/locale';

/**
 * Yeni cihazın duyurusunun metinleri (POSTA_VE_BULUT.md 3.8 › Yeni cihazın duyurusu; hangisinin çıktığı
 * src/app/introductions.ts). Cihazlar adlarıyla söylenir; değere ek gelmez, tekil ve çoğul ayrı tam cümle (AGENTS.md 16).
 */

/** Ekleyende, yeni cihazın kartı: eklemesi henüz hiçbir cihaza ulaşmadı. name: yeni cihaz, self: bu cihazın adı. */
export function unannouncedNotice(name: string, self: string): string {
  return t('{name} henüz diğer cihazlarına duyurulmadı. {name} cihazını onlara yalnız {self} tanıtabilir: {self} ile diğer cihazlarından birini aynı ağda açık tut.', {
    name,
    self,
  });
}

/** Yeni cihazda, ekleyen onu kimseye tanıtamadan listeden çıktı: kalan cihazlar onu tanımıyor, yeniden bağlanmalı. */
export function strandedNotice(adder: string, devices: readonly string[]): string {
  return devices.length === 1
    ? t('{adder} cihazı seni {device} cihazına tanıtamadan kasadan ayrıldı. {device} seni tanımıyor; yeniden bağlanman gerekiyor.', { adder, device: devices[0] ?? '' })
    : t('{adder} cihazı seni diğer cihazlarına tanıtamadan kasadan ayrıldı. {devices} seni tanımıyor; yeniden bağlanman gerekiyor.', {
        adder,
        devices: listNames(devices),
      });
}
