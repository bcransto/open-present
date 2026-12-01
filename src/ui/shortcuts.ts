import { actionFor } from '../keymap';
import type { ShortcutAction } from '../keymap';

/** Kinds of input that are clicked, not typed in. A key pressed while one has the focus is still a shortcut. */
const NOT_TYPED_IN = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'range', 'file', 'image']);

/** True when key presses are going into text: a field, or a text box being edited. */
function isTextTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLInputElement) return !NOT_TYPED_IN.has(target.type);
  return target.isContentEditable || target.matches('textarea, select');
}

/**
 * Listens for the shortcuts in the keymap and runs the matching handler.
 * Returns a function that stops listening.
 *
 * @param isEditing true while a text box on the page is being typed in. Then
 *   single-key shortcuts stay off wherever the keyboard focus happens to be.
 */
export function listenForShortcuts(
  handlers: Record<ShortcutAction, () => void>,
  isEditing: () => boolean,
): () => void {
  const onKeyDown = (event: KeyboardEvent): void => {
    // A key held down repeats. One press is one action.
    if (event.repeat) return;
    const action = actionFor(event, isEditing() || isTextTarget(event.target));
    if (!action) return;
    event.preventDefault();
    handlers[action]();
  };
  window.addEventListener('keydown', onKeyDown);
  return () => window.removeEventListener('keydown', onKeyDown);
}
