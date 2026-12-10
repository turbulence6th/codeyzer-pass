import React from 'react';
import { Box } from '@mui/material';
import type { AppState, DeviceView } from '../../app/VaultApp';
import { timeAgo } from '../format';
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
      text: t('Cihaz çıkarma bu cihaza henüz ulaşmadı'),
      hint: t('Ulaşana kadar yeniden gönderilir. O zamana kadar bu cihaz, çıkardığın cihaza yeni parolaları göndermeye devam edebilir: aynı ağa getir ya da internete bağla.'),
    };
  }
  if (peer.syncing) return { icon: 'esitle', color: colors.primaryLight, label: t('Eşitleniyor'), text: t('Eşitleniyor…') };
  if (missing > 0) {
    return {
      icon: 'saat',
      color: colors.warningText,
      label: t('Bu cihazda bekliyor'),
      text: tCount(missing, '{count} değişiklik bu cihazda bekliyor·tekil', '{count} değişiklik bu cihazda bekliyor'),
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
  const nothing = t('Bu cihazdan gidecek değişiklik yok');
  const text = peer.nearby ? t('Aynı ağda') : peer.lastSyncAt ? `${VIA[peer.via ?? 'lan']}${timeAgo(peer.lastSyncAt)}` : nothing;
  return { icon: 'onay', color: colors.successText, label: nothing, text };
}

/**
 * Bekleyen değişiklik ne olunca gider. here: bu cihazdan çıkmamış (aynı ağda gider; bulut yolu varsa birazdan oraya
 * bırakılır, yoksa yolu açacak ayar söylenir). cloud: eşin bulut kutusunda, eş internete bağlanınca alır.
 */
export function waitingHint(peer: DeviceView, where: 'here' | 'cloud', issues: AppState['cloudIssues']): string {
  if (where === 'cloud') return t('O cihaz internete bağlanınca alır.');
  if (peer.nearby) return t('Aynı ağda, birazdan gider.');
  const route = peer.cloudRoute;
  if (route === 'icloud') {
    return issues.icloud ? t("iCloud'a bırakılamıyor: Ayarlar › İzinler'e bak.") : t("Birazdan iCloud'a bırakılır.");
  }
  if (route === 'drive') {
    return issues.drive ? t("Google Drive'a bırakılamıyor: Ayarlar › İzinler'e bak.") : t("Birazdan Google Drive'a bırakılır.");
  }
  // Drive bu cihazda açık ama hesap düşmüş ya da depolama dolu: okuyucular öğrenilemez, sebep "o cihaz" değildir
  if (peer.cloudFix === 'drive-there' && issues.drive) {
    return t("Aynı ağda olunca gider. Google Drive bağlantısında sorun var: Ayarlar › İzinler'e bak.");
  }
  switch (peer.cloudFix) {
    case 'icloud':
      return t("Aynı ağda olunca gider. Uzaktayken de gitmesi için Ayarlar › Eşitleme'de iCloud'u aç.");
    case 'drive-there':
      return t("Aynı ağda olunca gider. Uzaktayken de gitmesi için o cihazda da Google Drive'ı aç.");
    case 'drive-here':
      return t("Aynı ağda olunca gider. Uzaktayken de gitmesi için bu cihazda Google Drive'ı aç; o cihazda da açık olmalı.");
    default:
      return t('Aynı ağda olunca gider.');
  }
}

export function PeerStatusIcon({ status, size = 16 }: { status: PeerStatus; size?: number }) {
  return (
    <Box component="span" role="img" aria-label={status.label} title={status.label} sx={{ flex: 'none', display: 'inline-flex', color: status.color }}>
      <Icon name={status.icon} size={size} />
    </Box>
  );
}
