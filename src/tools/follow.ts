import { isMenuOpen, isScreenOpen, isTextTarget } from '../text-target';
import type { Drawing, Dropped, Gesture } from './types';

/** How far the pointer must travel before a press on an object or a handle becomes a drag, in screen pixels. */
export const DRAG_THRESHOLD = 3;

type HeldKey = 'option' | 'shift' | 'command';

/**
 * Keeps track of whether Option, Shift and Command are held while something is being
 * followed, and tells it when any of them changes. A key can change with the
 * pointer still, so the keys themselves are listened for. A key let go while
 * another window had the keyboard is never heard, so every event from the
 * pointer is asked too. All start as not held.
 *
 * @param tell called with a key and whether it is now held, only when that has changed
 */
function heldKeys(tell: (key: HeldKey, held: boolean) => void) {
  const held: Record<HeldKey, boolean> = { option: false, shift: false, command: false };
  const keyIs = (key: HeldKey, now: boolean): void => {
    if (now === held[key]) return;
    held[key] = now;
    tell(key, now);
  };
  const named: Record<string, HeldKey | undefined> = { Alt: 'option', Shift: 'shift', Meta: 'command' };
  return {
    /** Puts the keys right, going by an event from the pointer. */
    fromPointer(event: PointerEvent): void {
      keyIs('option', event.altKey);
      keyIs('shift', event.shiftKey);
      keyIs('command', event.metaKey);
    },
    /** Takes note of a key going down or coming up, if it is one of them. */
    fromKey(event: KeyboardEvent, down: boolean): void {
      const key = named[event.key];
      if (key) keyIs(key, down);
    },
  };
}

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
 *   - the gesture is told when Option, Shift or Command is pressed or let go, even
 *     with the pointer still. A key let go while another window had the
 *     keyboard is never heard, so every event from the pointer is asked too,
 *     and the gesture is put right before it hears of the move or the lift.
 *
 * @returns a function that drops the gesture, if it has not ended already,
 *   for whoever started it to call when something overtakes it
 */
export function followPointer(pointerId: number, gesture: Gesture): () => void {
  let over = false;
  /** Whether each key is held, as the gesture was last told. */
  const keys = heldKeys((key, now) => gesture[key]?.(now));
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
  const drop = (why: Dropped): void => {
    if (stop()) gesture.cancel?.(why);
  };

  const onMove = (event: PointerEvent): void => {
    if (event.pointerId !== pointerId) return;
    keys.fromPointer(event);
    gesture.move?.(event);
  };
  const onUp = (event: PointerEvent): void => {
    if (event.pointerId !== pointerId || !stop()) return;
    keys.fromPointer(event);
    gesture.up?.(event);
  };
  const onCancel = (event: PointerEvent): void => {
    if (event.pointerId === pointerId) drop('let-go');
  };
  const onKey = (event: KeyboardEvent): void => {
    keys.fromKey(event, true);
    if (event.key !== 'Escape') return;
    // Esc is for the gesture alone. It must not also clear the selection or change the tool.
    event.preventDefault();
    event.stopPropagation();
    drop('let-go');
  };
  const onKeyUp = (event: KeyboardEvent): void => keys.fromKey(event, false);

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
  // Before anything else hears the key.
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', onKeyUp, true);
  return () => drop('overtaken');
}

/**
 * Follows a drawing made over several presses, from the press that starts it
 * until it is finished or dropped. This is the only place that listens on
 * its behalf between its presses, so every such drawing is followed the same
 * way, and by the rules a gesture is followed by:
 *
 *   - it ends exactly once: finished, by Return or by one of its own
 *     presses, or dropped, by Esc or by whoever started it;
 *   - Esc with nothing pressed drops it and does nothing else, and Return
 *     with nothing pressed finishes it and does nothing else. Either typed
 *     into a field is the field's, and the drawing hears nothing of it;
 *   - it is told when Shift is pressed or let go, with the pointer up or
 *     down, moving or still, and every event from the pointer is asked too;
 *   - it is told where the pointer is while nothing is pressed, and told
 *     again when the page is scrolled under a pointer that has not moved.
 *
 * Its presses are not followed here. Each is a gesture like any other, and
 * `followPointer` follows it. While one is held, the pointer and Esc are that
 * gesture's: the drawing hears of neither here, only of Shift, which it is
 * told before the gesture hears of the move or the lift that showed it.
 *
 * @param idle says whether no press is being followed just now
 * @returns `drop`, which drops the drawing if it has not ended already, for
 *   whoever started it to call when something overtakes it or it is to be
 *   taken back, and `end`, which stops following a drawing that has
 *   finished itself
 */
export function followDrawing(drawing: Omit<Drawing, 'press'>, idle: () => boolean): { drop: (why: Dropped) => void; end: () => void } {
  let over = false;
  /** The last the pointer was heard from. It is where the pointer still is while the page scrolls. */
  let last: PointerEvent | null = null;
  const keys = heldKeys((key, now) => {
    if (key === 'shift') drawing.shift?.(now);
  });
  // Before a press being followed hears of the same event, so that it finds Shift as it is.
  const heard = { capture: true } as const;
  const stop = (): boolean => {
    if (over) return false;
    over = true;
    window.removeEventListener('pointermove', onMove, heard);
    window.removeEventListener('pointerdown', onPointer, heard);
    window.removeEventListener('pointerup', onPointer, heard);
    window.removeEventListener('scroll', onScroll, heard);
    window.removeEventListener('keydown', onKey, heard);
    window.removeEventListener('keyup', onKeyUp, heard);
    return true;
  };
  const drop = (why: Dropped): void => {
    if (stop()) drawing.cancel(why);
  };

  const onPointer = (event: PointerEvent): void => keys.fromPointer(event);
  const onMove = (event: PointerEvent): void => {
    keys.fromPointer(event);
    last = event;
    if (idle()) drawing.hover?.(event);
  };
  const onScroll = (): void => {
    if (last && idle()) drawing.hover?.(last);
  };
  const onKey = (event: KeyboardEvent): void => {
    keys.fromKey(event, true);
    const ends = event.key === 'Escape' || event.key === 'Enter';
    // While a press is held, Esc is for that press, and Return waits for it to lift.
    if (!ends || !idle()) return;
    // A key typed into a field is the field's: Return there applies what was typed, and is not for the drawing.
    // A key pressed while a screen is open over the window is the screen's, and Esc with a menu open is the menu's.
    if (isTextTarget(event.target) || isScreenOpen() || (event.key === 'Escape' && isMenuOpen())) return;
    // The key is for the drawing alone. It must not also change the tool or reach a button.
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape') drop('let-go');
    else if (stop()) drawing.finish();
  };
  const onKeyUp = (event: KeyboardEvent): void => keys.fromKey(event, false);

  window.addEventListener('pointermove', onMove, heard);
  window.addEventListener('pointerdown', onPointer, heard);
  window.addEventListener('pointerup', onPointer, heard);
  window.addEventListener('scroll', onScroll, heard);
  window.addEventListener('keydown', onKey, heard);
  window.addEventListener('keyup', onKeyUp, heard);
  return {
    drop,
    end: () => void stop(),
  };
}
