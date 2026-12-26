import { useEffect, useState } from 'react';
import { Dimensions, Keyboard, type KeyboardMetrics, Platform } from 'react-native';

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

/** The keyboard's upper edge, in points from the top of the window; null while it is away. */
export function useKeyboardTop(): number | null {
  const [top, setTop] = useState(() => edgeOf(Keyboard.metrics()));

  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (event) =>
      setTop(edgeOf(event.endCoordinates)),
    );
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () =>
      setTop(null),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  return top;
}

function edgeOf(keyboard: KeyboardMetrics | null | undefined): number | null {
  if (!keyboard) return null;
  // iPhone gives 0 for the edge with "Prefer Cross-Fade Transitions" on.
  return keyboard.screenY || Dimensions.get('window').height - keyboard.height;
}

/**
 * The space under a bottom sheet's last row. It keeps clear of the home bar,
 * except while the keyboard covers that anyway, when the same space would
 * show as a gap above the keyboard.
 */
export function sheetBottomPadding(insetBottom: number, keyboardOpen: boolean): number {
  return keyboardOpen ? 10 : Math.max(insetBottom, 14) + 10;
}
