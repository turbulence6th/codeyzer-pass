import React from 'react';
import { Box } from '@mui/material';
import type { AppState, DeviceView } from '../../app/VaultApp';
import { isDesktopPlatform, timeAgo } from '../format';
import { colors } from '../theme/tokens';
import { Icon, IconName } from './Icon';
import { t, tCount } from '../../i18n/locale';

const VIA = { lan: '', icloud: 'iCloud · ', drive: 'Google Drive · ' } as const;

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
 * açılacak bir bulutla gider. Gidecek değişiklik yoksa metin bağlantıyı söyler (aynı ağda ya da son eşitlemenin yolu ve
 * zamanı). Bu durum "Güncel" demez (kullanıcının isteği, 9 Aralık 2026): bu cihaz yalnız kendi değişikliklerinin eşe
 * ulaştığını bilir, eşte bekleyen bir değişikliği onunla konuşmadan bilemez; "Güncel" iki yönlü eşitlenmiş gibi okunuyordu.
 */
export function peerStatus(peer: DeviceView, issues: AppState['cloudIssues']): PeerStatus {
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
  if (peer.syncing) return { icon: 'esitle', color: colors.primaryLight, label: t('Eşitleniyor'), text: t('Eşitleniyor…') };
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
  const nothing = t('Bu cihazdan gidecek değişiklik yok');
  const text = peer.nearby ? t('Aynı ağda') : peer.lastSyncAt ? `${VIA[peer.via ?? 'lan']}${timeAgo(peer.lastSyncAt)}` : nothing;
  return { icon: 'onay', color: colors.successText, label: nothing, text };
}

/**
 * Bekleyen değişiklik ne olunca gider. here: bu cihazdan çıkmamış (aynı ağda gider; bulut yolu varsa birazdan oraya
 * bırakılır, yoksa yolu açacak ayar söylenir). cloud: eşin bulut kutusunda, eş internete bağlanınca alır.
 */
export function waitingHint(peer: DeviceView, where: 'here' | 'cloud', issues: AppState['cloudIssues']): string {
  const desktop = isDesktopPlatform(peer.info.platform);
  const name = peer.info.name;
  // Kapalı telefona internet yetmez: uygulama açılınca ya da arka plan işi çalışınca alır
  if (where === 'cloud') {
    return desktop ? t('{name} cihazı internete bağlanınca alır.', { name }) : t('{name} cihazı uygulama açılınca ya da arka planda eşitlenince alır.', { name });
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
