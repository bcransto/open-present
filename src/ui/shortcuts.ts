import { actionFor } from '../keymap';
import type { KeyContext, ShortcutAction } from '../keymap';

/** Kinds of input that are clicked, not typed in. A key pressed while one has the focus is still a shortcut. */
const NOT_TYPED_IN = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'range', 'file', 'image']);

/** True when key presses are going into text: a field, or a text box being edited. */
function isTextTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLInputElement) return !NOT_TYPED_IN.has(target.type);
  return target.isContentEditable || target.matches('textarea, select');
}

/** Keys that only change what another key does. One pressed on its own is not another key. */
const MODIFIERS = new Set(['Shift', 'Meta', 'Control', 'Alt', 'CapsLock']);

/**
 * Listens for the shortcuts in the keymap and runs the matching handler.
 * Returns a function that stops listening.
 *
 * A key held down repeats, and a shortcut that asks to hears every repeat.
 * Whatever such a shortcut does lasts until its key is let go. So `released`
 * is told then, or as soon as anything else happens that it must not be left
 * running through: another key pressed, a press of the pointer, or the window
 * losing the keyboard, after which its key could be let go unseen.
 *
 * @param context what the window is doing. While a text box on the page is
 *   being typed in, it says so, and single-key shortcuts stay off wherever the
 *   keyboard focus happens to be.
 * @param released told when the key of the shortcut that ran last is let go,
 *   or that is cut short
 */
export function listenForShortcuts(
  handlers: Record<ShortcutAction, () => void>,
  context: () => KeyContext,
  released: () => void,
): () => void {
  /** The key whose shortcut ran last, until it is let go. */
  let down: string | null = null;
  const letGo = (): void => {
    if (down === null) return;
    down = null;
    released();
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    // Another key ends what the last one was doing, before it does anything itself.
    if (event.key !== down && !MODIFIERS.has(event.key)) letGo();
    const now = context();
    const action = actionFor(event, { ...now, typing: now.typing || isTextTarget(event.target) });
    if (!action) return;
    event.preventDefault();
    down = event.key;
    handlers[action]();
  };
  const onKeyUp = (event: KeyboardEvent): void => {
    // While Command is held, macOS sends no keyup for the other keys. So letting go of Command counts too.
    if (event.key === down || event.key === 'Meta') letGo();
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  // Before the press reaches the page or a control, so that it starts from the lesson as it now is.
  window.addEventListener('pointerdown', letGo, true);
  window.addEventListener('blur', letGo);
  return () => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('pointerdown', letGo, true);
    window.removeEventListener('blur', letGo);
  };
}
