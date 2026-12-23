import { useRef } from "react";

/** Parmakla yana kaydırma: sola kaydırınca 1 (sonraki), sağa kaydırınca -1 (önceki). Fareyi etkilemez. */
export function useYanaKaydirma(gec: (yon: 1 | -1) => void) {
  const ilk = useRef<{ x: number; y: number } | null>(null);
  return {
    onPointerDown(e: React.PointerEvent) {
      ilk.current = e.pointerType !== "mouse" && e.isPrimary ? { x: e.clientX, y: e.clientY } : null;
    },
    onPointerUp(e: React.PointerEvent) {
      if (!ilk.current) return;
      const dx = e.clientX - ilk.current.x;
      const dy = e.clientY - ilk.current.y;
      ilk.current = null;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) gec(dx < 0 ? 1 : -1);
    },
    onPointerCancel() {
      ilk.current = null;
    },
  };
}
