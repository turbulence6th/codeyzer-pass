import type { DevicePlatform } from '../core';
import { formatLocale, t, tCount } from '../i18n/locale';
import type { UnlockMethod } from '../services/secretStore/SecretStore';
import type { UiPlatform } from '../services/uiPlatform';
import type { IconName } from './components/Icon';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** Dilin kısa saat biçimi: Türkçede 09:05, İngilizcede 9:05 AM (2-digit İngilizcede 09:05 AM yazıyordu). */
const time = (at: number) => new Date(at).toLocaleTimeString(formatLocale(), { timeStyle: 'short' });

function dayDiff(at: number, now: number): number {
  const start = (value: number) => {
    const date = new Date(value);
    date.setHours(0, 0, 0, 0);
    return date.getTime();
  };
  return Math.round((start(now) - start(at)) / DAY);
}

/** "az önce", "2 dk önce", "3 sa önce", "dün", "3 gün önce", "12 Eki": cümle içinde küçük harfle. */
export function timeAgo(at: number, now = Date.now()): string {
  const diff = Math.max(0, now - at);
  if (diff < MINUTE) return t('az önce');
  if (diff < 60 * MINUTE) return t('{n} dk önce', { n: Math.floor(diff / MINUTE) });
  const days = dayDiff(at, now);
  if (days === 0) return t('{n} sa önce', { n: Math.floor(diff / (60 * MINUTE)) });
  if (days === 1) return t('dün');
  if (days < 7) return t('{n} gün önce', { n: days });
  return new Date(at).toLocaleDateString(formatLocale(), { day: 'numeric', month: 'short' });
}

/** "bugün 11:42", "dün 18:40", "3 gün önce", "12 Ekim" */
export function momentLabel(at: number, now = Date.now()): string {
  const days = dayDiff(at, now);
  if (days === 0) return t('bugün {time}', { time: time(at) });
  if (days === 1) return t('dün {time}', { time: time(at) });
  if (days < 7) return t('{n} gün önce', { n: days });
  return new Date(at).toLocaleDateString(formatLocale(), { day: 'numeric', month: 'long' });
}

/**
 * Ayarlar › Yedekleme: "Son yedek: hiç", "bugün", "dün", "3 gün önce", "2 hafta önce", "3 ay önce", "1 yıl önce". Yedeğin
 * ne kadar eskidiğini söyler, tarihini değil: kaba birim yeter (AppSettings.lastBackupAt).
 */
export function lastBackupLabel(at: number | undefined, now = Date.now()): string {
  if (at === undefined) return t('Son yedek: hiç');
  const days = Math.max(0, dayDiff(at, now));
  if (days === 0) return t('Son yedek: bugün');
  if (days === 1) return t('Son yedek: dün');
  if (days < 7) return tCount(days, 'Son yedek: {count} gün önce·tekil', 'Son yedek: {count} gün önce');
  if (days < 30) return tCount(Math.floor(days / 7), 'Son yedek: {count} hafta önce·tekil', 'Son yedek: {count} hafta önce');
  if (days < 365) return tCount(Math.floor(days / 30), 'Son yedek: {count} ay önce·tekil', 'Son yedek: {count} ay önce');
  return tCount(Math.floor(days / 365), 'Son yedek: {count} yıl önce·tekil', 'Son yedek: {count} yıl önce');
}

/** Geri sayım: "4:32" */
export function countdown(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** İki dakikadan büyük saat farkı kullanıcıya gösterilir ("Saati 7 dk ileri"). */
export function clockOffsetLabel(offsetMs?: number): string | undefined {
  const amount = clockOffsetAmount(offsetMs);
  return amount && t('Saati {amount}', { amount });
}

/** Saat farkının miktarı ve yönü ("7 dk ileri"); iki dakikadan küçükse undefined. */
export function clockOffsetAmount(offsetMs?: number): string | undefined {
  if (offsetMs === undefined || Math.abs(offsetMs) < 2 * MINUTE) return undefined;
  const minutes = Math.round(Math.abs(offsetMs) / MINUTE);
  const ahead = offsetMs > 0;
  if (minutes >= 48 * 60) {
    const n = Math.round(minutes / (24 * 60));
    return ahead ? t('{n} gün ileri', { n }) : t('{n} gün geri', { n });
  }
  if (minutes >= 120) {
    const n = Math.round(minutes / 60);
    return ahead ? t('{n} sa ileri', { n }) : t('{n} sa geri', { n });
  }
  return ahead ? t('{n} dk ileri', { n: minutes }) : t('{n} dk geri', { n: minutes });
}

export function platformLabel(platform: DevicePlatform): string {
  return { android: 'Android', ios: 'iOS', macos: 'macOS', windows: 'Windows', linux: 'Linux' }[platform];
}

export const isDesktopPlatform = (platform: DevicePlatform) =>
  platform === 'macos' || platform === 'windows' || platform === 'linux';

/** Kilit ekranı ve ayarlar için doğrulama yönteminin adı; 'none' için boş. */
export function unlockLabel(method: UnlockMethod, ui: UiPlatform): string {
  const apple = ui === 'ios' || ui === 'macos';
  switch (method) {
    case 'face':
      return apple ? 'Face ID' : ui === 'windows' ? 'Windows Hello' : t('Yüz tanıma');
    case 'fingerprint':
      return apple ? 'Touch ID' : ui === 'windows' ? 'Windows Hello' : t('Parmak izi');
    case 'biometric':
      return ui === 'windows' ? 'Windows Hello' : t('Biyometri');
    case 'passcode':
      return t('Cihaz parolası');
    // Hangisinin sorulacağını sistemin kendi penceresi gösterir; düğmede sadece "Kilidi aç" yazar
    case 'system':
    default:
      return '';
  }
}

/**
 * Kilit açma yönteminin simgesi: yüz tanıma ve parmak izi kendi simgesiyle. Hangisinin sorulacağını sistemin seçtiği
 * yöntemde (Mac: Touch ID, Apple Watch ya da parola; Windows Hello: PIN, yüz ya da parmak izi), cihaz parolasında ve
 * türü bilinmeyen biyometride (Android'de yüz ve parmak izi birlikte) kilit: Face ID'nin simgesi her sistemde yanıltırdı.
 */
export function unlockIcon(method: UnlockMethod): IconName {
  switch (method) {
    case 'face':
      return 'yuz';
    case 'fingerprint':
      return 'parmakIzi';
    default:
      return 'kilit';
  }
}

/** Cümle ortasında: marka adları (Face ID, Touch ID, Windows Hello) olduğu gibi kalır, diğerleri küçük harfle başlar. */
export function inSentence(label: string): string {
  return /(ID|Hello)$/.test(label) ? label : label.charAt(0).toLocaleLowerCase(formatLocale()) + label.slice(1);
}

export function minutesLabel(minutes: number): string {
  if (minutes === 0) return t('Kapalı');
  return minutes >= 60 ? hoursText(minutes / 60) : minutesText(minutes);
}

export function secondsLabel(seconds: number): string {
  if (seconds === 0) return t('Kapalı');
  return seconds >= 60 ? minutesText(seconds / 60) : tCount(seconds, '{count} saniye·tekil', '{count} saniye');
}

const minutesText = (count: number) => tCount(count, '{count} dakika·tekil', '{count} dakika');
const hoursText = (count: number) => tCount(count, '{count} saat·tekil', '{count} saat');

/** 482913 -> "482 913" */
export const spacedCode = (code: string) => `${code.slice(0, 3)} ${code.slice(3)}`;

/** "31 Ekim 2026 16:20" */
export function dateTimeLabel(at: number): string {
  return `${new Date(at).toLocaleDateString(formatLocale(), { day: 'numeric', month: 'long', year: 'numeric' })} ${time(at)}`;
}

/** Yüzde, dilin kendi yazımıyla (Intl): Türkçede "%40", İngilizcede "40%". */
export function percentLabel(percent: number): string {
  return new Intl.NumberFormat(formatLocale(), { style: 'percent', maximumFractionDigits: 0 }).format(percent / 100);
}

/** Doğrulama kodunun kalan süresi, halkanın yanında: "12 sn". Ekran okuyucu halkanın tam cümlesini okur ("12 saniye kaldı"). */
export function otpSecondsLeft(seconds: number): string {
  return t('{seconds} sn', { seconds });
}
