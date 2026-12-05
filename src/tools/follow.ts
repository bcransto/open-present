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
 *   - Esc pressed while a gesture is under way drops it and does nothing else;
 *   - the gesture is told when Option is pressed or let go, even with the
 *     pointer still. A key let go while another window had the keyboard is
 *     never heard, so every event from the pointer is asked too, and the
 *     gesture is put right before it hears of the move or the lift.
 *
 * @returns a function that drops the gesture, if it has not ended already,
 *   for whoever started it to call when something overtakes it
 */
export function followPointer(pointerId: number, gesture: Gesture): () => void {
  let over = false;
  /** Whether Option is held, as the gesture was last told. */
  let option = false;
  const stop = (): boolean => {
    if (over) return false;
    over = true;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('keyup', onKeyUp, true);
    return true;
  };
  const optionIs = (held: boolean): void => {
    if (held === option) return;
    option = held;
    gesture.option?.(held);
  };
  const drop = (why: Dropped): void => {
    if (stop()) gesture.cancel?.(why);
  };

  const onMove = (event: PointerEvent): void => {
    if (event.pointerId !== pointerId) return;
    optionIs(event.altKey);
    gesture.move?.(event);
  };
  const onUp = (event: PointerEvent): void => {
    if (event.pointerId !== pointerId || !stop()) return;
    optionIs(event.altKey);
    gesture.up?.(event);
  };
  const onCancel = (event: PointerEvent): void => {
    if (event.pointerId === pointerId) drop('let-go');
  };
  const onKey = (event: KeyboardEvent): void => {
    if (event.key === 'Alt') optionIs(true);
    if (event.key !== 'Escape') return;
    // Esc is for the gesture alone. It must not also clear the selection or change the tool.
    event.preventDefault();
    event.stopPropagation();
    drop('let-go');
  };
  const onKeyUp = (event: KeyboardEvent): void => {
    if (event.key === 'Alt') optionIs(false);
  };

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
  // Before anything else hears the key.
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', onKeyUp, true);
  return () => drop('overtaken');
}
