import React from 'react';
import { Box } from '@mui/material';
import { peerIntroduction, type PeerIntroduction } from '../../app/introductions';
import type { AppState, DeviceView } from '../../app/VaultApp';
import { isDesktopPlatform, timeAgo } from '../format';
import { colors } from '../theme/tokens';
import { Icon, IconName } from './Icon';
import { listNames, t, tCount } from '../../i18n/locale';


export interface PeerStatus {
  icon: IconName;
  color: string;
  /** Simgenin anlamı (ekran okuyucu ve ipucu). */
  label: string;
  text: string;
  /** Güncel değilse: değişiklikler ne olunca gider, gerekiyorsa ne yapılmalı. */
  hint?: string;
}

/**
 * Eşin bu cihaza göre durumu: bu cihazdan ona gidecek değişiklik yok, eşitleniyor, bulut kutusunda bekleyen ya da bu
 * cihazdan hiç çıkmamış değişiklik var.
 * İkisi de "bekliyor"dur, fark yeridir: bulut kutusundaki yoldadır (eş alınca gelir), bu cihazdaki ancak aynı ağda ya da
 * açılacak bir bulutla gider. Gidecek değişiklik yoksa şu an bağlı eşte onay (değişiklik ona anında gider), değilse son
 * eşitlemenin zamanı. Bu durum "Güncel" demez (kullanıcının isteği, 9 Aralık 2026): bu cihaz yalnız kendi değişikliklerinin eşe
 * ulaştığını bilir, eşte bekleyen bir değişikliği onunla konuşmadan bilemez; "Güncel" iki yönlü eşitlenmiş gibi okunuyordu.
 * Eşle hiç eşitlenmediyse (eşitleme bilgisi yok, aynı ağda değil) "Henüz eşitlenmedi" der (25 Aralık 2026: Fedora'nın kartı
 * onu hiç tanımayan Casper için "gidecek değişiklik yok" diyordu). Bu cihazdan gidecek bir şey yokken, eşle son eşitlemeden
 * sonra gelen başka cihaz değişikliğinin ona ulaştığı bilinmiyorsa (behind.elsewhere) onay yerine sakin saat ve "Son
 * eşitleme: …" der (POSTA_VE_BULUT.md 3.8 › Ulaştığı bilinmiyor); eşle sonraki eşitlemede kendiliğinden kalkar.
 * introduction (introductions.peerIntroduction; POSTA_VE_BULUT.md 3.8 › Yeni cihazın duyurusu; zorunlu: unutan çağıran
 * derlenmez, arayüz peerStatusFor'u kullanır): introducing: ekleyende, bu eşin henüz tanımadığı ve hiçbir cihaza duyurulmamış
 * yeni cihazların adları. stranger: takılan yeni cihazda (ekleyen onu tanıtamadan ayrıldı, introductions.strandedStatus) bu eş bu
 * cihazı tanımıyor: bekleyen gönderimler (aktarılan çıkarma dahil) ona hiç ulaşamaz, tek çare yeniden bağlanmak (Cihazlar'ın
 * notu); durum yalnız "Seni henüz tanımıyor" der. learnsFrom: yeni cihazda bu eş bu cihazı henüz ekleyenden öğrenmedi: bekleyen
 * gönderim olsa da "Seni henüz tanımıyor", ne olunca gideceği ekleyenin adıyla.
 */
export function peerStatus(peer: DeviceView, issues: AppState['cloudIssues'], { introducing, stranger, learnsFrom }: PeerIntroduction): PeerStatus {
  const never = t('Henüz eşitlenmedi');
  // Yeni cihazda bu eş bu cihazı tanımıyor: "eşitlenmedi" eşitleme bekliyormuş gibi okunuyordu (kullanıcı, 25 Aralık 2026)
  const unknown = t('Seni henüz tanımıyor');
  if (stranger) return { icon: 'saat', color: colors.muted, label: unknown, text: unknown };
  if (learnsFrom !== undefined) {
    return {
      icon: 'saat',
      color: colors.muted,
      label: unknown,
      text: unknown,
      hint: t('{adder} cihazı diğer cihazlarınla eşitlenince seni tanır.', { adder: learnsFrom }),
    };
  }
  const { cloud, missing } = peer.behind;
  // Cihaz çıkarma bu eşe henüz ulaşmadı (inceleme bulgusu H7): o cihaz onu alana kadar çıkarılan cihaza yeni parola gönderebilir.
  // Eşitleme sürerken de görünür: ancak eş bildiğini söyleyince kalkar
  if (peer.waiting.removals) {
    return {
      icon: 'uyari',
      color: colors.warningText,
      label: t('Cihaz çıkarma bekliyor'),
      text: t('Çıkardığın cihazı henüz bilmiyor'),
      hint: t('{name} cihazı bunu öğrenene kadar çıkardığın cihaza yeni parolaları gönderebilir. Onu aç, aynı ağa getir ya da internete bağla.', { name: peer.info.name }),
    };
  }
  // Yeni cihazı diğerlerine yalnız bu cihaz tanıtabilir, bu eş onu henüz bilmiyor: eşitleme sürerken de görünür
  if (introducing.length > 0) {
    const label = t('Yeni cihaz duyurusu bekliyor');
    return {
      icon: 'saat',
      color: colors.warningText,
      label,
      text: label,
      hint:
        introducing.length === 1
          ? t('{name} cihazını henüz tanımıyor.', { name: introducing[0] ?? '' })
          : t('{names} cihazlarını henüz tanımıyor.', { names: listNames(introducing) }),
    };
  }
  if (peer.syncing) return { icon: 'esitle', color: colors.primaryLight, label: t('Eşitleniyor'), text: t('Eşitleniyor…') };
  // Bu cihazın bekleyen değişikliklerinin hepsi başka bir cihazda (doğrudan bilgi): o cihaz ona aktarır (zincir; 25 Aralık 2026).
  // Bu cihazın mektubu yine giden kutusunda durur, aynı ağda buluşunca da gider. Taşıyan önceki sürümse (geçişli bilgi yollamaz,
  // ulaştığı öğrenilmez) de aynı metin: önceden "Son eşitleme: {when}" yazıyordu, o metin başka her yerden kalkmıştı (27 Aralık 2026)
  if (missing > 0 && peer.carrier && peer.behind.carried === missing) {
    // Taşıyanın adı yazılmaz (kullanıcı, 25 Aralık 2026: "düz yolda desin yeter")
    const label = t('Değişiklikler yolda');
    return { icon: 'saat', color: colors.primaryLight, label, text: label };
  }
  if (missing > 0) {
    return {
      icon: 'saat',
      color: colors.warningText,
      label: t('Gönderilmeyi bekliyor'),
      text: tCount(missing, '{count} değişiklik gönderilmeyi bekliyor·tekil', '{count} değişiklik gönderilmeyi bekliyor'),
      hint: waitingHint(peer, 'here', issues),
    };
  }
  if (cloud > 0) {
    // Bulutun adı ek alır ("iCloud'da"): her yol için tam metin (AGENTS.md 16.5)
    const route = peer.cloudRoute;
    return {
      icon: 'bulut',
      color: colors.primaryLight,
      label: route === 'icloud' ? t("iCloud'da bekliyor") : route === 'drive' ? t("Google Drive'da bekliyor") : t('Bulutta bekliyor'),
      text:
        route === 'icloud'
          ? tCount(cloud, "{count} değişiklik iCloud'da bekliyor·tekil", "{count} değişiklik iCloud'da bekliyor")
          : route === 'drive'
            ? tCount(cloud, "{count} değişiklik Google Drive'da bekliyor·tekil", "{count} değişiklik Google Drive'da bekliyor")
            : tCount(cloud, '{count} değişiklik bulutta bekliyor·tekil', '{count} değişiklik bulutta bekliyor'),
      hint: waitingHint(peer, 'cloud', issues),
    };
  }
  // Bu cihazın değişikliği yoksa da gönderim bekleyebilir: başka cihazın aktarılan değişikliği ya da cihaz listesi işlemi
  // (pencerenin "Bekleyen değişiklikler"iyle aynı sayı)
  const lettersHere = peer.waiting.lettersHere ?? 0;
  if (lettersHere > 0) {
    return {
      icon: 'saat',
      color: colors.warningText,
      label: t('Gönderilmeyi bekliyor'),
      text: t('Gidecek değişiklik var'),
      hint: waitingHint(peer, 'here', issues),
    };
  }
  const lettersInCloud = peer.waiting.lettersInCloud ?? 0;
  if (lettersInCloud > 0) {
    const route = peer.cloudRoute;
    return {
      icon: 'bulut',
      color: colors.primaryLight,
      label: route === 'icloud' ? t("iCloud'da bekliyor") : route === 'drive' ? t("Google Drive'da bekliyor") : t('Bulutta bekliyor'),
      text:
        route === 'icloud'
          ? t("Gidecek değişiklik iCloud'da bekliyor")
          : route === 'drive'
            ? t("Gidecek değişiklik Google Drive'da bekliyor")
            : t('Gidecek değişiklik bulutta bekliyor'),
      hint: waitingHint(peer, 'cloud', issues),
    };
  }
  // Kilitli eşin gelen kutusuna bırakıldı, eş henüz açtığını bildirmedi: değişiklik o cihazda, kasası açılınca işlenir (kaydın
  // satırıyla aynı metin; kullanıcı, 26 Aralık 2026: "aslında ulaştı ama daha açmadı bunu da ayıralım"). Başka bir cihazın
  // bildirdiği gelen kutusu da (behind.inbox; A ile C hiç konuşmazken B, kilitli C'nin gelen kutusuna bıraktı) aynı durumu
  // gösterir, ama ulaştığı bilinmeyen başka bir değişiklik yoksa (varsa aşağıdaki "Gidecek değişiklik yok · an")
  if (Object.keys(peer.waiting.inbox).length > 0 || ((peer.behind.inbox ?? 0) > 0 && peer.behind.elsewhere === 0)) {
    const arrived = t('Ulaştı · kasası açılınca güncellenecek');
    return { icon: 'saat', color: colors.muted, label: arrived, text: arrived };
  }
  // Hiç eşitlenmemiş eş: "gidecek değişiklik yok" bir şey ulaşmış gibi okunuyordu. Başka bir cihaz onun bu cihazın bir halini
  // taşıdığını söylediyse (geçişli bilgi) eşitlenmiş sayılır
  if (!peer.nearby && peer.lastSyncAt === undefined && peer.through === undefined && peer.transitive === undefined) {
    return { icon: 'saat', color: colors.muted, label: never, text: never };
  }
  // Bilinen son eşitleme: doğrudan, yoksa geçişli bilginin anı (B4: doğrudan eşitlenmemiş eş "üzerinden eşitlendi" ile "Henüz
  // eşitlenmedi" arasında gidip geliyordu)
  const transitive = peer.transitive;
  const lastAt = peer.lastSyncAt ?? transitive?.at;
  const nothing = t('Bu cihazdan gidecek değişiklik yok');
  const timed = (at: number): PeerStatus => ({ icon: 'saat', color: colors.muted, label: nothing, text: t('Gidecek değişiklik yok · {when}', { when: timeAgo(at) }) });
  // Bu cihazdan gidecek bir şey yok ama eşle son eşitlemeden sonra başka cihazın değişikliği geldi, ona ulaştığı bilinmiyor
  // (kullanıcı, 25 Aralık 2026: Redmi'nin değişikliği Samsung'un Drive kutusunda beklerken Fedora Samsung'u yeşil onayla
  // gösteriyordu). Onay ve "Eşitlendi" yok, uyarı, sayı ve açıklama da yok (zincir kararı, 25 Aralık 2026): onu yapan ya da
  // taşıyan cihaz götürür. Metin uzaktaki güncel eşinkiyle aynı: bu cihazdan gidecek bir şey kalmadı (kullanıcı, 26 Aralık
  // 2026: "son eşitleme ile gidecek değişiklik yoku anlamadım"; önceden "Son eşitleme: {when}")
  if (peer.behind.elsewhere > 0) return lastAt !== undefined ? timed(lastAt) : { icon: 'saat', color: colors.muted, label: never, text: never };
  // Bu cihazdan gidecek bir şey kalmadıysa nötr: gri saat ve "Gidecek değişiklik yok · an", yolu ne olursa olsun (doğrudan ya
  // da başka bir cihaz üzerinden, geçişli bilgi; POSTA_VE_BULUT.md 3.8 › Geçişli bilgi). "Eşitlendi" yazılmaz (kullanıcı, 26
  // Aralık 2026: "daha nötr bişiy olsun yeşil tick olmasın Eşitlendi de yazmasın"); yol ve aracı da yazılmaz (25 Aralık 2026).
  // Şu an bağlı eşte yeşil onay ve "Eşitlendi" (kullanıcı, 26 Aralık 2026: "bağlıysa sync olduğu garanti mi saat yerine tick
  // ikonu olabilir", sonra "bağlı ve gidecek değişiklik yoksa direk eşitlendi diyebilir miyiz?"): son dakikada konuştular ve
  // her konuşmada ellerindekini iki yönlü karşılaştırırlar; eşin bir değişikliği olsa hemen gelir ("Eşitleniyor…"). 9 Aralık'ın
  // "Güncel" itirazı (bu cihaz eşte bekleyeni bilemez) bağlıyken geçmez. Ayrı "Bağlı" etiketi yok (kullanıcı, 27 Aralık
  // 2026: "bağlı etiketini kaldıralım artık eşitlendi yeterli"), an yazılmaz. Aynı ağda ama bağlı değilse (arka plandaki telefon) uzaktaki gibi. Sınır var ama eşitleme
  // anı yoksa da (önceki sürümün bilgisi) an yazılmaz ("Henüz eşitlenmedi" bununla çelişirdi)
  if (peer.connected) {
    const synced = t('Eşitlendi');
    return { icon: 'onay', color: colors.successText, label: synced, text: synced };
  }
  if (lastAt === undefined) return { icon: 'saat', color: colors.muted, label: nothing, text: t('Gidecek değişiklik yok') };
  return timed(Math.max(peer.lastSyncAt ?? -Infinity, transitive?.at ?? -Infinity));
}

/**
 * Eşin durumu, duyuru bilgisi durumdan kurulur: Cihazlar'ın kartı ve penceresi ile kenar çubuğu aynı giriş noktasını kullanır.
 */
export function peerStatusFor(state: Pick<AppState, 'devices' | 'cloudIssues' | 'selfRemoved'>, peer: DeviceView, now: number): PeerStatus {
  return peerStatus(peer, state.cloudIssues, peerIntroduction(peer, state.devices, now, state.selfRemoved));
}

/**
 * Bekleyen değişiklik ne olunca gider. here: bu cihazdan çıkmamış (aynı ağda gider; bulut yolu varsa birazdan oraya
 * bırakılır, yoksa yolu açacak ayar söylenir). cloud: eşin bulut kutusunda, eş kutusuna bir sonraki bakışında alır (masaüstü internetteyse zaten bakar; "internete bağlanınca" yanıltıyordu, kullanıcı 27 Aralık 2026).
 */
export function waitingHint(peer: DeviceView, where: 'here' | 'cloud', issues: AppState['cloudIssues']): string {
  const desktop = isDesktopPlatform(peer.info.platform);
  const name = peer.info.name;
  // Kapalı telefona internet yetmez: uygulama açılınca ya da arka plan işi çalışınca alır
  if (where === 'cloud') {
    return desktop ? t('{name} cihazı bir sonraki kontrolünde alır.', { name }) : t('{name} cihazı uygulama açılınca ya da arka planda eşitlenince alır.', { name });
  }
  if (peer.nearby) return t('Aynı ağda, birazdan gider.');
  const route = peer.cloudRoute;
  if (route === 'icloud') {
    return issues.icloud ? t("iCloud'a bırakılamıyor: Ayarlar › İzinler'e bak.") : t("Birazdan iCloud'a gönderilir.");
  }
  if (route === 'drive') {
    return issues.drive ? t("Google Drive'a bırakılamıyor: Ayarlar › İzinler'e bak.") : t("Birazdan Google Drive'a gönderilir.");
  }
  // Masaüstü arka planda da (menü çubuğunda, bildirim alanında) dinler: aynı ağa gelince gider. Telefon ve tablet arka planda
  // dinlemez: uygulama açılınca gider, açılmasa da arka plan işiyle (aynı ağdaki bilgisayardan ya da
  // Drive'dan alır) gecikmeli gidebilir; "aynı ağda olunca" aynı ağdaki kapalı tablet için yanlıştı (kullanıcı, 25 Aralık
  // 2026). Her durum tam cümle (AGENTS.md 16)
  // Drive bu cihazda açık ama hesap düşmüş ya da depolama dolu: okuyucular öğrenilemez, sebep "o cihaz" değildir
  if (peer.cloudFix === 'drive-there' && issues.drive) {
    return desktop
      ? t("Aynı ağda olunca gider. Google Drive bağlantısında sorun var: Ayarlar › İzinler'e bak.")
      : t("{name} cihazı arka planda eşitlenince ya da uygulama açılınca gider. Google Drive bağlantısında sorun var: Ayarlar › İzinler'e bak.", { name });
  }
  switch (peer.cloudFix) {
    case 'icloud':
      return desktop
        ? t("Aynı ağda olunca gider. Uzaktayken de gitmesi için Ayarlar › Eşitleme'de iCloud'u aç.")
        : t("{name} cihazı arka planda eşitlenince ya da uygulama açılınca gider. Uzaktayken de gitmesi için Ayarlar › Eşitleme'de iCloud'u aç.", { name });
    case 'drive-there':
      return desktop
        ? t("Aynı ağda olunca gider. Uzaktayken de gitmesi için {name} cihazında da Google Drive'ı aç.", { name })
        : t("{name} cihazı arka planda eşitlenince ya da uygulama açılınca gider. Uzaktayken de gitmesi için {name} cihazında da Google Drive'ı aç.", { name });
    case 'drive-here':
      return desktop
        ? t("Aynı ağda olunca gider. Uzaktayken de gitmesi için Ayarlar › Eşitleme'de Google Drive'ı aç; {name} cihazında da açık olmalı.", { name })
        : t("{name} cihazı arka planda eşitlenince ya da uygulama açılınca gider. Uzaktayken de gitmesi için Ayarlar › Eşitleme'de Google Drive'ı aç; {name} cihazında da açık olmalı.", { name });
    default:
      return desktop ? t('Aynı ağda olunca gider.') : t('{name} cihazı arka planda eşitlenince ya da uygulama açılınca gider.', { name });
  }
}

export function PeerStatusIcon({ status, size = 16 }: { status: PeerStatus; size?: number }) {
  return (
    <Box component="span" role="img" aria-label={status.label} title={status.label} sx={{ flex: 'none', display: 'inline-flex', color: status.color }}>
      <Icon name={status.icon} size={size} />
    </Box>
  );
}
