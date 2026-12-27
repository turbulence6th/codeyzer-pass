import type { AutofillIdentity, AutofillService } from '../services/autofill/AutofillService';
import { androidAppsOf, androidCertsOf } from '../types/Parola';
import { linkedTargets } from './linkedSites';
import type { RecordSummary } from './recordSummary';
import type { VisibilityService } from '../services/visibility/VisibilityService';
import { recordTitle, savedOverHttp, siteOf } from './recordView';
import type { VaultApp } from './VaultApp';

/**
 * Önerilecek kimlikler: adresi olan kayıtlar; parolası olanlara parola önerisi (kullanıcı adı yoksa kaydın adıyla:
 * passwordLabel, banka PIN'i gibi yalnız parolalı kayıt; boş kullanıcı adı öneri şeridinde boş görünürdü), doğrulama kodu olanlara
 * kod önerisi (iOS 18, macOS 15). Parola ve kod anahtarı alınmaz. Site kayıt edilebilir alan adıdır (us04web.zoom.us →
 * zoom.us): uygulamaların bildirdiği ilişkili alan (Zoom: webcredentials:zoom.us) ve sitenin alt alan adları bununla
 * eşleşir; Chrome eklentisinin eşleştirmesiyle de aynıdır. apps (Android): hesabın adı ve bağlı uygulamaları da yazılır,
 * adresi olmayıp sadece uygulaması olan kayıt da önerilir (Android'de uygulama kendi paket adıyla eşleşir); http ile
 * kaydedilen hesap işaretlenir (şifrelenmemiş sayfada sadece o kilit açılmadan önerilir). passkeys (iOS):
 * geçiş anahtarı olan kayıt anahtarın kimliğiyle de önerilir (özel anahtar değil); adresi olmasa da.
 */
export function autofillIdentities(
  records: readonly RecordSummary[],
  options: { apps?: boolean; passkeys?: boolean; linked?: boolean } = {},
): AutofillIdentity[] {
  return records.flatMap((record) => {
    const host = siteOf(record.metadata.url);
    const apps = options.apps ? androidAppsOf(record.metadata) : [];
    const appCerts = options.apps ? androidCertsOf(record.metadata) : {};
    const user = record.kullaniciAdi.trim();
    const key = options.passkeys ? record.passkey : undefined;
    const login = Boolean((host || apps.length > 0) && (user || record.otp || record.parola));
    if (!login && !key) return [];
    const identity: AutofillIdentity = {
      id: record.id,
      user: login ? user : '',
      host: login ? host ?? '' : '',
      ...(!record.parola && { password: false as const }),
      ...(login && !user && record.parola && { passwordLabel: recordTitle(record) }),
      ...(login && record.otp && { otpLabel: user || recordTitle(record) }),
      ...(options.apps && {
        title: recordTitle(record),
        ...(apps.length > 0 && { apps }),
        ...(Object.keys(appCerts).length > 0 && { appCerts }),
        ...(login && savedOverHttp(record.metadata.url) && { http: true as const }),
      }),
      ...(key && { passkey: { rpId: key.rpId, userName: key.userName, credentialId: key.credentialId, userHandle: key.userHandle } }),
    };
    return options.linked ? [identity, ...linkedIdentities(identity, record.metadata.url)] : [identity];
  });
}

/**
 * Bağlı siteler (CHROME_EKLENTISI.md 6.15; iPhone ve Mac): kaydın kimliği önerilebileceği her bağlı sitenin alan adıyla da
 * yazılır, öneride görünen adın yanında kaydın kendi sitesi ("oyuncu · steampowered.com"): kullanıcı hangi sitenin
 * hesabını seçtiğini görür. Apple yalnız bir alt alanı yazdıysa kimlik o alanla yazılır (verify.salesforce.com, kayıt
 * edilebilir alan adı değil: sistem öneriyi alanın bütün alt alanlarında gösterir); bağlı alan kaydın adresine (url) göre
 * bulunur (yalnız soundok.koivis.com'un hesabı). Seçilince uzantı kaydı kimliğiyle açar, kutuya kaydın kendi kullanıcı adını
 * yazar. Geçiş anahtarı bağlı sitede önerilmez (sitenin kimliği WebAuthn'da kesindir).
 */
function linkedIdentities(identity: AutofillIdentity, url: string | undefined): AutofillIdentity[] {
  if (!identity.host) return [];
  const label = (text: string) => `${text} · ${identity.host}`;
  return linkedTargets(url).map((host) => ({
    id: identity.id,
    user: identity.user && label(identity.user),
    host,
    ...(identity.password === false && { password: false as const }),
    ...(identity.passwordLabel && { passwordLabel: label(identity.passwordLabel) }),
    ...(identity.otpLabel && { otpLabel: label(identity.otpLabel) }),
  }));
}

export interface AutofillConnection {
  /**
   * Önerileri değişmemiş olsalar da yeniden yazar (kasa kilitliyse kilit açılınca yazılır). Mac uzantısı Sistem
   * Ayarları'nda açılınca ister: sağlayıcı kapatılıp açılınca sistem önerileri siler, uygulama bunu göremez.
   * ifStale (Mac uzantısının listesi açılınca, inceleme bulgusu O6): yazma sürüyorsa ya da sistemdeki liste
   * AUTOFILL_STALE_MS'den yeni yazılmışsa bir şey yapmaz; son yazma başarısızsa, eskiyse ya da hiç yazılmadıysa yazar.
   */
  refresh(options?: { ifStale?: boolean }): void;
  stop(): void;
}

/** Önerilerin iki yazması arasında en az bu kadar beklenir: art arda değişiklikler tek yazmada toplanır. */
export const AUTOFILL_WRITE_INTERVAL_MS = 1500;

/**
 * Mac uzantısının listesi açılınca öneriler ancak son başarılı yazma bundan eskiyse yeniden yazılır (inceleme bulgusu
 * O6). Her açılışta yazmak Apple'ın öneri deposunu okuduğu ana denk geliyordu ("database is locked"); her kilit
 * açılışında da zaten yazılır.
 */
export const AUTOFILL_STALE_MS = 60 * 60_000;

export interface AutofillOptions {
  /** Uygulama öne gelince durum sorulur (Ayarlar'dan dönüş). */
  visibility?: Pick<VisibilityService, 'isVisible' | 'onVisible'>;
  intervalMs?: number;
  now?: () => number;
  /** Zamanlayıcı; dönen işlev iptal eder. */
  schedule?: (run: () => void, ms: number) => () => void;
}

const timer = (run: () => void, ms: number) => {
  const id = setTimeout(run, ms);
  return () => clearTimeout(id);
};

/**
 * Kasa açıkken kayıtlar değiştikçe sistemin önerilerini günceller; kilitliyken kayıtlar bellekte olmadığı için
 * dokunmaz (öneriler kalır, seçilince uzantı yine doğrulama ister). Kasa silinince öneriler de silinir.
 * Her kilit açılışında yeniden yazılır: otomatik doldurma kasa kilitliyken açılmış olabilir. Kapalıyken sistem
 * önerileri kabul etmez; kasa açıkken açılırsa (uygulama öne gelince durum sorulur, iOS 18'de uygulamanın içinden
 * açtırılabilir, Mac'te uzantı açılınca yeniletir) o an yeniden yazılır. Öneriler kasa kilitlenince bellekte tutulmaz.
 *
 * Yazma (inceleme bulgusu O7): aynı anda tek yazma olur, sırada yalnız en son liste bekler (meşgul cevabı alıp bekleyen
 * eski yazma yenisinden sonra inmez). İlk yazma beklemez; sonrakiler en az AUTOFILL_WRITE_INTERVAL_MS arayla gider, aradaki
 * değişiklikler tek yazmada toplanır (her yazma Android'de Keystore'la şifreleme ve dosya, iOS'ta öneri deposunun
 * yenilenmesi, Mac'te bütün önerilerin yazılmasıdır). Kayıtlar değişmediyse (yükleme çizgisi, eşitleme durumu) liste
 * yeniden hesaplanmaz. Başarısız yazma aynı liste için yeniden denenmez: liste değişince, kilit açılınca ya da yenilemede
 * denenir. Kilitlenince sırada bekleyen liste bırakılır.
 */
export function connectAutofill(
  app: Pick<VaultApp, 'getState' | 'subscribe'>,
  autofill: AutofillService,
  options: AutofillOptions = {},
): AutofillConnection {
  if (!autofill.supported) return { refresh: () => undefined, stop: () => undefined };
  const { visibility, intervalMs = AUTOFILL_WRITE_INTERVAL_MS, now = Date.now, schedule = timer } = options;
  let previousPhase: string | undefined;
  let seenRecords: readonly RecordSummary[] | undefined;
  /** Sistemde olması gereken son liste. */
  let wanted: { identities: AutofillIdentity[]; signature: string } | undefined;
  /** Sistemde olduğu bilinen liste (ne zaman yazıldığı) ve yazılamayan liste. */
  let written: string | undefined;
  let writtenAt = -Infinity;
  let failed: string | undefined;
  /** Yeniden yazma istendikçe artar: ondan önce başlamış yazma sistemde olduğunu kanıtlamaz. */
  let epoch = 0;
  let writing = false;
  let lastWrite = -Infinity;
  let cancelTimer: (() => void) | undefined;
  let stopped = false;

  const write = () => {
    if (stopped || writing || !wanted || wanted.signature === written || wanted.signature === failed) return;
    const wait = lastWrite + intervalMs - now();
    if (wait > 0) {
      cancelTimer ??= schedule(() => {
        cancelTimer = undefined;
        write();
      }, wait);
      return;
    }
    const { identities, signature } = wanted;
    const started = epoch;
    writing = true;
    lastWrite = now();
    autofill
      .updateIdentities(identities)
      .then(
        () => {
          if (started !== epoch) return;
          written = signature;
          writtenAt = now();
        },
        () => {
          if (started === epoch) failed = signature;
        },
      )
      .finally(() => {
        writing = false;
        write();
      });
  };

  const forget = () => {
    epoch++;
    written = undefined;
    failed = undefined;
  };

  const sync = (force = false) => {
    const { phase, records } = app.getState();
    const unlocked = phase === 'unlocked' && previousPhase !== 'unlocked';
    if (!force && !unlocked && phase === previousPhase && records === seenRecords) return;
    previousPhase = phase;
    seenRecords = records;
    if (unlocked) forget();
    if (phase !== 'unlocked' && phase !== 'setup') {
      // Kilitliyken kayıtlar bellekte tutulmaz: sıradaki liste de bırakılır, kilit açılınca hepsi yeniden yazılır
      wanted = undefined;
      cancelTimer?.();
      cancelTimer = undefined;
      return;
    }
    const identities =
      phase === 'setup' ? [] : autofillIdentities(records, { apps: autofill.appSuggestions, passkeys: autofill.passkeySuggestions, linked: autofill.linkedSiteIdentities });
    wanted = { identities, signature: JSON.stringify(identities) };
    write();
  };

  const rewrite = () => {
    forget();
    sync(true);
  };

  /** Yazma sürüyor ya da sistemdeki liste yeni yazıldı. */
  const fresh = () => writing || (wanted !== undefined && wanted.signature === written && now() - writtenAt < AUTOFILL_STALE_MS);

  sync();
  const unsubscribe = app.subscribe(() => sync());
  const stopEnabled = autofill.onEnabled(rewrite);
  const stopVisible = visibility?.onVisible(() => void autofill.status().catch(() => undefined));
  return {
    refresh: ({ ifStale = false } = {}) => {
      if (ifStale && fresh()) return;
      rewrite();
    },
    stop: () => {
      stopped = true;
      cancelTimer?.();
      unsubscribe();
      stopEnabled();
      stopVisible?.();
    },
  };
}
