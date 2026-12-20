'use client';

import { useEffect } from 'react';

/**
 * Tela fixa, como um aplicativo (pedido do dono, 20/12): sem zoom de pinça, de toque duplo nem de
 * Ctrl + roda / Ctrl + "+". A meta viewport (maximumScale 1) e o `touch-action: manipulation` do CSS
 * cuidam da maior parte; aqui fica o que o Safari do iPhone e os navegadores de computador ignoram.
 */
export function TravaZoom() {
  useEffect(() => {
    const bloquear = (e: Event) => e.preventDefault();
    const pinca = (e: TouchEvent) => { if (e.touches.length > 1) e.preventDefault(); };
    const roda = (e: WheelEvent) => { if (e.ctrlKey || e.metaKey) e.preventDefault(); };
    const tecla = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && ['+', '-', '=', '0', '_'].includes(e.key)) e.preventDefault();
    };
    const opc = { passive: false } as const;
    document.addEventListener('gesturestart', bloquear, opc);
    document.addEventListener('gesturechange', bloquear, opc);
    document.addEventListener('touchmove', pinca, opc);
    window.addEventListener('wheel', roda, opc);
    window.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('gesturestart', bloquear);
      document.removeEventListener('gesturechange', bloquear);
      document.removeEventListener('touchmove', pinca);
      window.removeEventListener('wheel', roda);
      window.removeEventListener('keydown', tecla);
    };
  }, []);
  return null;
}
