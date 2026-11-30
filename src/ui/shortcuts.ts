import { actionFor } from '../keymap';
import type { ShortcutAction } from '../keymap';

/** True when key presses are going into text: a field, or a text box being edited. */
function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || target.matches('input, textarea, select');
}

/**
 * Listens for the shortcuts in the keymap and runs the matching handler.
 * Returns a function that stops listening.
 */
export function listenForShortcuts(handlers: Record<ShortcutAction, () => void>): () => void {
  const onKeyDown = (event: KeyboardEvent): void => {
    const action = actionFor(event, isTyping(event.target));
    if (!action) return;
    event.preventDefault();
    handlers[action]();
  };
  window.addEventListener('keydown', onKeyDown);
  return () => window.removeEventListener('keydown', onKeyDown);
}
