// Whether the phone's on-screen keyboard is up. While it is, the sheet has half its
// height to work with, so the thumb zone steps aside for whatever is being typed.
import { useEffect, useState } from 'react';
import { KEYBOARD_MIN_INSET, keyboardInset } from './SheetParts';

export function useKeyboardUp(): boolean {
  const [up, setUp] = useState(false);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => setUp(keyboardInset(window.innerHeight, viewport.height, viewport.scale) > KEYBOARD_MIN_INSET);
    update();
    viewport.addEventListener('resize', update);
    return () => viewport.removeEventListener('resize', update);
  }, []);
  return up;
}
