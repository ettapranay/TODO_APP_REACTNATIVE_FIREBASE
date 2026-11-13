import {useEffect, useState} from 'react';
import {Dimensions, Keyboard} from 'react-native';

/**
 * How far the on-screen keyboard overlaps the bottom of the window (0 when hidden).
 * Android 15 / targetSdk 36 is edge-to-edge: the window is NOT resized when the keyboard opens, so screens must add this
 * as bottom padding themselves to keep inputs and toolbars visible. It is measured from the keyboard's top edge
 * (screenY) because `endCoordinates.height` excludes the navigation-bar area and would leave the content partly covered.
 */
export function useKeyboardHeight(): number {
  const [overlap, setOverlap] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', e => {
      const {screenY, height} = e.endCoordinates ?? {screenY: 0, height: 0};
      const fromTop = screenY > 0 ? Dimensions.get('window').height - screenY : 0;
      setOverlap(Math.max(fromTop, height, 0));
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setOverlap(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return overlap;
}
