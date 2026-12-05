import { actionFor, clipboardActionFor } from '../keymap';
import type { ClipboardAction, ClipboardEventName, KeyAction, KeyContext } from '../keymap';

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
 * What each shortcut does. One that is a key press is simply run. Copy, cut
 * and paste are run when the browser raises their clipboard event, and are
 * handed the clipboard that comes with it: to put something on, for a copy or
 * a cut, or to read, for a paste.
 */
export type ShortcutHandlers = Record<KeyAction, () => void> & Record<ClipboardAction, (clipboard: DataTransfer) => void>;

/** The clipboard events listened for. Each is the browser's answer to its keys, or to its Edit menu. */
const CLIPBOARD_EVENTS: readonly ClipboardEventName[] = ['copy', 'cut', 'paste'];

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
 * Copy, cut and paste are not key presses here. The browser raises a
 * clipboard event for their keys, and the keymap is asked whether that event
 * is the app's to act on, as it is asked about a key. When it is not, as
 * while text is being typed, the event is left alone and the browser copies
 * or pastes the words.
 *
 * @param context what the window is doing. While a text box on the page is
 *   being typed in, it says so, and single-key shortcuts stay off wherever the
 *   keyboard focus happens to be.
 * @param released told when the key of the shortcut that ran last is let go,
 *   or that is cut short
 */
export function listenForShortcuts(handlers: ShortcutHandlers, context: () => KeyContext, released: () => void): () => void {
  /** The key whose shortcut ran last, until it is let go. */
  let down: string | null = null;
  const letGo = (): void => {
    if (down === null) return;
    down = null;
    released();
  };

  /** What the window is doing, as an event aimed at this target finds it. */
  const contextAt = (target: EventTarget | null): KeyContext => {
    const now = context();
    return { ...now, typing: now.typing || isTextTarget(target) };
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    // Another key ends what the last one was doing, before it does anything itself.
    if (event.key !== down && !MODIFIERS.has(event.key)) letGo();
    const action = actionFor(event, contextAt(event.target));
    if (!action) return;
    event.preventDefault();
    down = event.key;
    handlers[action]();
  };
  const onKeyUp = (event: KeyboardEvent): void => {
    // While Command is held, macOS sends no keyup for the other keys. So letting go of Command counts too.
    if (event.key === down || event.key === 'Meta') letGo();
  };

  const onClipboard = (event: ClipboardEvent): void => {
    // It may have come from the browser's menu, with no key pressed to end what the last one was doing.
    letGo();
    const action = clipboardActionFor(event.type as ClipboardEventName, contextAt(event.target));
    if (!action || !event.clipboardData) return;
    // The app's own copy or paste takes the place of the browser's. A copy that puts nothing on the clipboard leaves it as it was.
    event.preventDefault();
    handlers[action](event.clipboardData);
  };

  window.addEventListener('keydown', onKeyDown);
  for (const name of CLIPBOARD_EVENTS) window.addEventListener(name, onClipboard);
  window.addEventListener('keyup', onKeyUp);
  // Before the press reaches the page or a control, so that it starts from the lesson as it now is.
  window.addEventListener('pointerdown', letGo, true);
  window.addEventListener('blur', letGo);
  return () => {
    window.removeEventListener('keydown', onKeyDown);
    for (const name of CLIPBOARD_EVENTS) window.removeEventListener(name, onClipboard);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('pointerdown', letGo, true);
    window.removeEventListener('blur', letGo);
  };
}
