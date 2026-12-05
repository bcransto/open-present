import type { Dropped, Gesture } from './types';

/**
 * Follows one pointer from a press until it lifts, and tells a gesture what
 * it does. This is the only place that listens for a pointer after a press,
 * so every drag in the app is followed the same way:
 *
 *   - only the pointer that pressed counts. Another one moving or lifting,
 *     such as a second finger on a touch screen, is not this gesture's;
 *   - the gesture ends exactly once: finished, when the pointer lifts, or
 *     dropped, when the browser takes the pointer away or Esc is pressed;
 *   - Esc pressed while a gesture is under way drops it and does nothing else.
 *
 * @returns a function that drops the gesture, if it has not ended already,
 *   for whoever started it to call when something overtakes it
 */
export function followPointer(pointerId: number, gesture: Gesture): () => void {
  let over = false;
  const stop = (): boolean => {
    if (over) return false;
    over = true;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    window.removeEventListener('keydown', onKey, true);
    return true;
  };
  const drop = (why: Dropped): void => {
    if (stop()) gesture.cancel?.(why);
  };

  const onMove = (event: PointerEvent): void => {
    if (event.pointerId === pointerId) gesture.move?.(event);
  };
  const onUp = (event: PointerEvent): void => {
    if (event.pointerId === pointerId && stop()) gesture.up?.(event);
  };
  const onCancel = (event: PointerEvent): void => {
    if (event.pointerId === pointerId) drop('let-go');
  };
  const onKey = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape') return;
    // Esc is for the gesture alone. It must not also clear the selection or change the tool.
    event.preventDefault();
    event.stopPropagation();
    drop('let-go');
  };

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
  // Before anything else hears the key.
  window.addEventListener('keydown', onKey, true);
  return () => drop('overtaken');
}
