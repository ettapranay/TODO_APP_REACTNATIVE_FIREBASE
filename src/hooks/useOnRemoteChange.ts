import {useEffect, useRef} from 'react';
import {onRemoteChange} from '../repositories/dataVersion';

/** Runs `fn` whenever sync brought in changes from the server (the screen stays mounted, so focus effects would not fire). */
export function useOnRemoteChange(fn: () => void) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => onRemoteChange(() => ref.current()), []);
}
