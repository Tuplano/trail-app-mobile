import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

/** True while the on-screen keyboard is up. */
export function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(() => Keyboard.isVisible());

  useEffect(() => {
    // iPhone says before the keyboard moves; Android only once it has.
    const ios = Platform.OS === 'ios';
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () =>
      setOpen(true),
    );
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () =>
      setOpen(false),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  return open;
}

/**
 * The space under a bottom sheet's last row. It keeps clear of the home bar,
 * except while the keyboard covers that anyway, when the same space would
 * show as a gap above the keyboard.
 */
export function sheetBottomPadding(insetBottom: number, keyboardOpen: boolean): number {
  return keyboardOpen ? 10 : Math.max(insetBottom, 14) + 10;
}
