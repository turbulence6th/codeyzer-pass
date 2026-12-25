import { useState } from 'react';

/**
 * Pencerenin evresi: açık, kapanıyor (open false ama çıkış geçişi sürüyor, MUI Dialog ~200 ms daha çizer) ya da kayboldu
 * (geçiş bitti). Gizli değerler pencere kaybolunca bırakılır (AGENTS.md 1.4): kapanır kapanmaz bırakılsaydı pencere
 * boşalarak kaybolurdu.
 */
export type DialogPhase = 'open' | 'closing' | 'closed';

export function dialogPhase(open: boolean, exited: boolean): DialogPhase {
  if (open) return 'open';
  return exited ? 'closed' : 'closing';
}

/** Pencerenin değerleri bu evrede sıfırlanır mı: açılınca (baştan kurulur) ve kaybolunca (bırakılır); kapanırken değil. */
export function resetsContent(phase: DialogPhase): boolean {
  return phase !== 'closing';
}

/**
 * Pencerenin evresini izler: onExited pencerenin çıkış geçişine verilir (`slotProps.transition.onExited`). Açılınca
 * aynı çizimde "kaybolmadı"ya döner: açılış etkisi tek kez çalışır.
 */
export function useDialogPhase(open: boolean): { phase: DialogPhase; onExited: () => void } {
  const [exited, setExited] = useState(!open);
  if (open && exited) setExited(false);
  return { phase: dialogPhase(open, exited), onExited: () => setExited(true) };
}
