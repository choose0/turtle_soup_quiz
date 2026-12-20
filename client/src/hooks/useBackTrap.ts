import { useEffect, useRef } from 'react';

/**
 * Push a synthetic history entry whenever `active` becomes true, and invoke
 * `onBack` when the user presses the browser/Android back button or edge-swipes back.
 *
 * When `active` transitions from true to false programmatically (e.g. clicking a
 * Close button or leaving a room via UI), the synthetic entry is silently popped
 * without re-invoking `onBack`.
 */
export function useBackTrap(active: boolean, id: string, onBack: () => void): void {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  const pushedRef = useRef(false);
  const poppedByHistoryRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !active) return;

    const token = `tsq-trap-${id}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const prevState = window.history.state && typeof window.history.state === 'object'
      ? window.history.state
      : {};

    window.history.pushState({ ...prevState, __tsqTrap: token }, '');
    pushedRef.current = true;
    poppedByHistoryRef.current = false;

    const handlePopState = () => {
      if (!pushedRef.current) return;
      // Ignore if our own synthetic entry is still on top (meaning a nested trap popped)
      if (window.history.state && window.history.state.__tsqTrap === token) {
        return;
      }
      poppedByHistoryRef.current = true;
      pushedRef.current = false;
      onBackRef.current();
    };

    window.addEventListener('popstate', handlePopState);

    return () => {
      window.removeEventListener('popstate', handlePopState);
      if (pushedRef.current && !poppedByHistoryRef.current) {
        pushedRef.current = false;
        // Only pop if our trap is still the current top entry
        if (window.history.state && window.history.state.__tsqTrap === token) {
          window.history.back();
        }
      }
    };
  }, [active, id]);
}
