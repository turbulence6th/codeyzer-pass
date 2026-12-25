import React from 'react';

/** 24 px ızgara, 1.8 çizgi kalınlığı (tasarımdaki simge seti). */
const PATHS = {
  ara: 'M11 4a7 7 0 1 1 0 14a7 7 0 0 1 0-14zM16.2 16.2L20 20',
  ekle: 'M12 5v14M5 12h14',
  kopyala: 'M9 9h10v10H9zM15 9V5H5v10h4',
  goster: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 9a3 3 0 1 1 0 6a3 3 0 0 1 0-6z',
  gizle: 'M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.3 4.3M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.8 9.8 0 0 0 5.4-1.6',
  kilit: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  anahtar: 'M8 15a4 4 0 1 1 0-8a4 4 0 0 1 0 8zM11.5 11H21M17 11v3M20 11v2',
  cihazlar: 'M3 5h12v9H3zM1.5 17h15M17 8h5v12h-5z',
  // Sekiz dişli çark (önceki ışınlı daire parlaklık simgesine benziyordu)
  ayarlar:
    'M10.14 5.05L10.53 2.72L13.47 2.72L13.86 5.05A7.2 7.2 0 0 1 15.6 5.76L17.53 4.4L19.6 6.47L18.24 8.4A7.2 7.2 0 0 1 18.95 10.14L21.28 10.53L21.28 13.47L18.95 13.86A7.2 7.2 0 0 1 18.24 15.6L19.6 17.53L17.53 19.6L15.6 18.24A7.2 7.2 0 0 1 13.86 18.95L13.47 21.28L10.53 21.28L10.14 18.95A7.2 7.2 0 0 1 8.4 18.24L6.47 19.6L4.4 17.53L5.76 15.6A7.2 7.2 0 0 1 5.05 13.86L2.72 13.47L2.72 10.53L5.05 10.14A7.2 7.2 0 0 1 5.76 8.4L4.4 6.47L6.47 4.4L8.4 5.76A7.2 7.2 0 0 1 10.14 5.05zM12 9a3 3 0 1 1 0 6a3 3 0 0 1 0-6z',
  uret: 'M12 3l1.8 4.6L18.5 9l-4.7 1.6L12 15l-1.8-4.4L5.5 9l4.7-1.4zM18 15l.8 2 2 .8-2 .7L18 21l-.8-2.5-2-.7 2-.8z',
  kalkan: 'M12 3l8 3v6c0 4.6-3.4 8.2-8 9c-4.6-.8-8-4.4-8-9V6z',
  // Köşesi kıvrık sayfa ve iki satır (lisans metinleri)
  belge: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
  // Tuğla duvar (güvenlik duvarı): üç sıra, sıralar yarım tuğla kaydırılmış
  duvar: 'M3 5h18v14H3zM3 9.7h18M3 14.3h18M12 5v4.7M7.5 9.7v4.6M16.5 9.7v4.6M12 14.3V19',
  esitle: 'M4.5 10a8 8 0 0 1 14.3-3.6M19 3.5V8h-4.5M19.5 14a8 8 0 0 1-14.3 3.6M5 20.5V16h4.5',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h3v3h-3zM20 17v3h-3',
  yuz: 'M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M9 9.5v1M15 9.5v1M12 9.5v3.5h-1M9.5 15.5a4 4 0 0 0 5 0',
  parmakIzi:
    'M12 11v3.5c0 2-.5 3.8-1.5 5.4M8.6 10.6a3.5 3.5 0 0 1 6.9.9v1.8c0 2.4-.4 4.6-1.2 6.6M5.6 8.6A7 7 0 0 1 19 11.5v1.2c0 1.9-.2 3.7-.7 5.4M5 12.5v.9c0 1.6-.3 3.1-.9 4.4M8.5 14.6c0 1.9-.4 3.6-1.3 5.1',
  telefon: 'M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2',
  dizustu: 'M5 5h14v10H5zM2.5 19h19',
  dizustuYok: 'M5 5h14v10H5zM2.5 19h19M10 8l4 4M14 8l-4 4',
  ag: 'M12 3a9 9 0 1 1 0 18a9 9 0 0 1 0-18zM3 12h18M12 3c2.4 2.5 3.6 5.5 3.6 9s-1.2 6.5-3.6 9c-2.4-2.5-3.6-5.5-3.6-9S9.6 5.5 12 3z',
  wifi: 'M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 19.5v.01',
  bulut: 'M7 19h10.5a4.5 4.5 0 0 0 .4-9a6.5 6.5 0 0 0-12.3 1.2A4 4 0 0 0 7 19z',
  geri: 'M15 6l-6 6 6 6',
  ileri: 'M9 6l6 6-6 6',
  asagi: 'M6 9l6 6 6-6',
  // Üç nokta (⋯): diğer işlemler menüsü
  daha: 'M5 11a1 1 0 1 0 0 2a1 1 0 0 0 0-2zM12 11a1 1 0 1 0 0 2a1 1 0 0 0 0-2zM19 11a1 1 0 1 0 0 2a1 1 0 0 0 0-2z',
  duzenle: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  sil: 'M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13',
  kapat: 'M6 6l12 12M18 6L6 18',
  onay: 'M5 12.5l4.5 4.5L19 7.5',
  uyari: 'M12 4l9 16H3zM12 10v4M12 17v.5',
  bilgi: 'M12 3a9 9 0 1 1 0 18a9 9 0 0 1 0-18zM12 11v5M12 7.5v.5',
  mesaj: 'M4 5h16v11h-9l-5 4v-4H4zM8 9.5h8M8 12.5h5',
  indir: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  yukle: 'M12 15V4M7 9l5-5 5 5M5 20h14',
  kullanici: 'M12 12a4 4 0 1 1 0-8a4 4 0 0 1 0 8zM4.5 20.5a7.5 7.5 0 0 1 15 0',
  saat: 'M12 3a9 9 0 1 1 0 18a9 9 0 0 1 0-18zM12 7v5l3 2',
  kod: 'M12 6a7.5 7.5 0 1 1 0 15a7.5 7.5 0 0 1 0-15zM12 10v3.5l2.2 1.4M9.5 2.5h5M12 2.5V6',
  kamera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.5 3.5 0 1 1 0 7a3.5 3.5 0 0 1 0-7z',
  yapistir: 'M9 4h6v3H9zM7.5 5.5H5V21h14V5.5h-2.5',
  yenile: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  resim:'M4 5h16v14H4zM4 16l4.5-4.5L13 16l2.5-2.5L20 18M15.5 7.5a1.5 1.5 0 1 1 0 3a1.5 1.5 0 0 1 0-3z',
  // Zil (duyuru bildirimleri)
} as const;

export type IconName = keyof typeof PATHS;

interface IconProps {
  name: IconName;
  size?: number;
  strokeWidth?: number;
  color?: string;
  style?: React.CSSProperties;
}

export function Icon({ name, size = 20, strokeWidth = 1.8, color = 'currentColor', style }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flex: 'none', ...style }}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
