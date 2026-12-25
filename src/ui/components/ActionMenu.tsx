import React, { useState } from 'react';
import { Box, Divider, Menu, MenuItem } from '@mui/material';
import { colors } from '../theme/tokens';
import { useT } from '../i18n';
import { GhostIconButton } from './Controls';
import { Icon, IconName } from './Icon';

/**
 * Menünün bir öğesi: ya iş (onClick) ya bağlantı (href, sistemin tarayıcısında açılır). hint: altında soluk açıklama;
 * danger: geri dönüşü zor iş (kırmızı). divider: öğeden önce ayırıcı. caption: tıklanmayan açıklama satırı.
 */
export type ActionMenuItem =
  | {
      label: string;
      icon?: IconName;
      hint?: string;
      danger?: boolean;
      divider?: boolean;
      onClick?(): void;
      href?: string;
    }
  | { caption: string; divider?: boolean };

/**
 * Seyrek ve ikincil işlerin menüsü (ARAYUZ_KURALLARI.md 5.18): ekranda tek birincil iş kalır, gerisi buraya. Menü
 * kendi düğmesiyle (⋯, "Diğer işlemler") ya da `anchor` ile dışarıdan açılır (uyarı satırı gibi).
 */
export function ActionMenu({
  items,
  label,
  anchor,
  onClose,
  id,
}: {
  items: ActionMenuItem[];
  /** Menünün erişilebilir adı (ör. "Diğer işlemler"). */
  label: string;
  anchor: HTMLElement | null;
  onClose(): void;
  id?: string;
}) {
  return (
    <Menu
      id={id}
      anchorEl={anchor}
      open={Boolean(anchor)}
      onClose={onClose}
      // Odak menünün kendisinde açılır, ilk öğede değil: ilk öğe "Kaydı sil" olunca tehlikeli iş odaklı açılıyordu
      // (23 Aralık 2026, erişilebilirlik denetimi). Ok tuşları öğeler arasında yine gezer, menünün adı okunur.
      disableAutoFocusItem
      anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      slotProps={{ list: { 'aria-label': label } as object, paper: { sx: { maxWidth: 'min(360px, calc(100vw - 32px))', mt: 0.5 } } }}
    >
      {items.flatMap((item, index) => {
        const parts: React.ReactNode[] = [];
        if (item.divider && index > 0) parts.push(<Divider key={`ayirici-${index}`} sx={{ borderColor: colors.border }} />);
        if ('caption' in item) {
          parts.push(
            <Box key={`aciklama-${index}`} component="li" role="none" sx={{ px: 2, py: 1, fontSize: 13, lineHeight: '18px', color: colors.muted }}>
              {item.caption}
            </Box>,
          );
          return parts;
        }
        const link = item.href ? { component: 'a' as const, href: item.href, target: '_blank', rel: 'noopener noreferrer' } : {};
        parts.push(
          <MenuItem
            key={`oge-${index}`}
            {...link}
            onClick={() => {
              onClose();
              item.onClick?.();
            }}
            sx={{ gap: 1.5, alignItems: item.hint ? 'flex-start' : 'center', py: item.hint ? 1.25 : undefined, whiteSpace: 'normal', color: item.danger ? colors.dangerText : colors.text }}
          >
            {item.icon && <Icon name={item.icon} size={18} color={item.danger ? colors.dangerText : colors.muted} style={item.hint ? { marginTop: 2 } : undefined} />}
            <Box component="span" sx={{ display: 'flex', flexDirection: 'column', gap: 0.25, minWidth: 0 }}>
              <span>{item.label}</span>
              {item.hint && (
                <Box component="span" sx={{ fontSize: 13, fontWeight: 400, lineHeight: '18px', color: colors.muted }}>
                  {item.hint}
                </Box>
              )}
            </Box>
          </MenuItem>,
        );
        return parts;
      })}
    </Menu>
  );
}

/** ⋯ düğmesi ve menüsü: "Diğer işlemler". Öğe yoksa düğme de yok. */
export function MoreButton({ items, label, bordered, size }: { items: ActionMenuItem[]; label?: string; bordered?: boolean; size?: number }) {
  const t = useT();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  if (!items.some((item) => !('caption' in item))) return null;
  const name = label ?? t('Diğer işlemler');
  return (
    <>
      <GhostIconButton icon="daha" label={name} menu={{ open: Boolean(anchor) }} bordered={bordered} size={size} onClick={(event) => setAnchor(event.currentTarget)} />
      <ActionMenu items={items} label={name} anchor={anchor} onClose={() => setAnchor(null)} />
    </>
  );
}
