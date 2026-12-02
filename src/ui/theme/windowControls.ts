import { useEffect, useState } from 'react';

/** Pencere düğmelerinin kapladığı yer: başlık alanının solunda ve sağında bırakılacak pay, başlık alanının yüksekliği. */
export interface WindowControls {
  left: number;
  right: number;
  height: number;
}

/** Chromium'un Window Controls Overlay API'si; TypeScript 4.9'un DOM tiplerinde yok. */
interface ControlsOverlay extends EventTarget {
  readonly visible: boolean;
  getTitlebarAreaRect(): DOMRect;
}

function overlay(): ControlsOverlay | undefined {
  return (navigator as Navigator & { windowControlsOverlay?: ControlsOverlay }).windowControlsOverlay;
}

function read(): WindowControls | undefined {
  const controls = overlay();
  if (!controls?.visible) return undefined;
  const area = controls.getTitlebarAreaRect();
  // Pencere henüz çizilmedi (gizli açıldı): alan gösterilince bildirilir
  if (area.width === 0 || area.height === 0) return undefined;
  return {
    left: Math.round(area.x),
    right: Math.max(0, Math.round(window.innerWidth - area.x - area.width)),
    height: Math.round(area.height),
  };
}

function same(a: WindowControls | undefined, b: WindowControls | undefined): boolean {
  return a?.left === b?.left && a?.right === b?.right && a?.height === b?.height;
}

/**
 * Pencere düğmelerinin yeri, Electron'un bildirdiği başlık alanından (titleBarOverlay). Linux'ta düğmeleri Electron
 * masaüstünün düzenine göre çizer: GNOME ve KDE'de sağda, düğmeleri sola alan masaüstünde solda; sayıları ve genişlikleri
 * GTK temasına göre değişir. Alan değişince (pencere gösterildi, düzen değişti) yeniden okunur; pencere boyutu değişince
 * paylar aynı kaldığı için tema yeniden kurulmaz. API yoksa (tarayıcıda önizleme) undefined: tema varsayılan payı kullanır.
 */
export function useWindowControls(enabled: boolean): WindowControls | undefined {
  const [controls, setControls] = useState(() => (enabled ? read() : undefined));
  useEffect(() => {
    const target = enabled ? overlay() : undefined;
    if (!target) return undefined;
    const update = () => {
      const next = read();
      setControls((previous) => (same(previous, next) ? previous : next));
    };
    update();
    target.addEventListener('geometrychange', update);
    return () => target.removeEventListener('geometrychange', update);
  }, [enabled]);
  return controls;
}
