import { actionFor, clipboardActionFor, isKeptFromBrowser } from '../keymap';
import { isHeldAction } from '../keymap';
import type { ClipboardAction, ClipboardEventName, HeldAction, KeyContext, PressAction } from '../keymap';
import { isFieldTarget, isMenuOpen, isScreenOpen, isTextTarget } from '../text-target';

/** Keys that only change what another key does. One pressed on its own is not another key. */
const MODIFIERS = new Set(['Shift', 'Meta', 'Control', 'Alt', 'CapsLock']);

/**
 * What each shortcut does. One that is a key press is simply run. One that
 * lasts while its key is held is told when the key goes down, with `true`,
 * and again when it is let go, with `false`. Copy, cut and paste are run when
 * the browser raises their clipboard event, and are handed the clipboard that
 * comes with it: to put something on, for a copy or a cut, or to read, for a
 * paste.
 */
type ShortcutHandlers = Record<PressAction, () => void> & Record<HeldAction, (held: boolean) => void> & Record<ClipboardAction, (clipboard: DataTransfer) => void>;

/** What the window is doing, as whoever owns the window can say it. Where the keyboard is, is found out here. */
type WindowContext = Omit<KeyContext, 'typing' | 'inField' | 'onControl'>;

/**
 * Keeps track of the controls the keyboard has been taken to by the
 * keyboard, by Tab or an arrow, since the pointer last pressed. One of these
 * that has the keyboard is pressed by Space. It is by the control and not by
 * the moment, because the keyboard is handed about without anyone asking: a
 * screen or a menu that closes gives it back to whatever opened it, and the
 * window coming back to the front tells the control that had it that it has
 * it again. Neither makes a button that was clicked one the keyboard was
 * taken to, whatever key was pressed last, and neither undoes it for one
 * that was.
 *
 * The browser's own word for it, `:focus-visible`, will not do: Chrome makes
 * it so of a button a click left the keyboard with as soon as any key goes
 * down, Space among them.
 *
 * @returns `onControl`, which says whether the keyboard is with such a control now, and `stop`
 */
function followKeyboard(): { onControl(): boolean; stop(): void } {
  /** True if the last thing heard from was a key that takes the keyboard from one control to another: Tab, or an arrow. */
  let lastWasStep = false;
  let ledTo = new WeakSet<EventTarget>();
  const noteKey = (event: KeyboardEvent): void => {
    // Chrome on a Mac takes Tab with Option from one control to the next, as it does Tab. With Command or Control it does not.
    const steps = event.key === 'Tab' || (event.key.startsWith('Arrow') && !event.altKey);
    lastWasStep = steps && !event.metaKey && !event.ctrlKey;
  };
  const notePointer = (): void => {
    lastWasStep = false;
    ledTo = new WeakSet();
  };
  /** The keyboard has gone to something: taken there by the keyboard, if Tab or an arrow was the last thing heard from. */
  const noteFocus = (event: FocusEvent): void => {
    if (lastWasStep && event.target) ledTo.add(event.target);
  };
  /** The window is left. What is heard when it comes back was not brought about by a key pressed before. */
  const noteLeft = (): void => {
    lastWasStep = false;
  };
  window.addEventListener('keydown', noteKey, true);
  window.addEventListener('pointerdown', notePointer, true);
  window.addEventListener('focusin', noteFocus);
  window.addEventListener('blur', noteLeft);
  return {
    onControl: () => document.activeElement !== null && ledTo.has(document.activeElement),
    stop: () => {
      window.removeEventListener('keydown', noteKey, true);
      window.removeEventListener('pointerdown', notePointer, true);
      window.removeEventListener('focusin', noteFocus);
      window.removeEventListener('blur', noteLeft);
    },
  };
}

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
 * A shortcut that lasts while its key is held is another thing: see
 * `HeldAction`. Its handler is told as the key goes down and as it is let go.
 * While it is held the key does nothing else, however often it repeats: it
 * scrolls nothing, and presses no button that a click left the keyboard
 * with. It is held through any other key and through a press of the pointer,
 * which is what it is held for, and is let go when the window loses the
 * keyboard, since the key let go after that is never heard. Nothing the
 * window has open is finished for it, as it is for a shortcut that is pressed.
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
 * @param before told when a shortcut is about to run, so that whatever the
 *   window has open that a shortcut is not for can be finished first
 * @param released told when the key of the shortcut that ran last is let go,
 *   or that is cut short
 */
export function listenForShortcuts(handlers: ShortcutHandlers, context: () => WindowContext, before: () => void, released: () => void): () => void {
  /** The key whose shortcut ran last, until it is let go. */
  let down: string | null = null;
  const letGo = (): void => {
    if (down === null) return;
    down = null;
    released();
  };
  /**
   * The key that is held for what lasts while it is held, and what that is. It is known by its place on the
   * keyboard and not by its name: Option pressed while it is held gives it another name as it comes up, as
   * Space is then a space that does not break, and it would never be heard to be let go.
   */
  let held: { code: string; action: HeldAction } | null = null;
  const letGoOfHeld = (): void => {
    if (held === null) return;
    const { action } = held;
    held = null;
    handlers[action](false);
  };
  const keyboard = followKeyboard();

  /** What the window is doing, as an event aimed at this target finds it. */
  const contextAt = (target: EventTarget | null): KeyContext => {
    const now = context();
    return { ...now, typing: now.editing || isTextTarget(target), inField: isFieldTarget(target), onControl: keyboard.onControl() };
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    // A key that is held does nothing else while it is held, however the window has changed since it went down.
    if (held !== null && event.code === held.code) {
      event.preventDefault();
      return;
    }
    // Another key ends what the last one was doing, before it does anything itself.
    if (event.key !== down && !MODIFIERS.has(event.key)) letGo();
    if (isScreenOpen()) {
      // The screen's key, or the browser's: all but the few that the browser must never answer, which do nothing here.
      if (isKeptFromBrowser(event)) event.preventDefault();
      return;
    }
    // Esc with a menu open is the menu's, to close it by. Taken here, it would not reach it.
    if (event.key === 'Escape' && isMenuOpen()) return;
    const action = actionFor(event, contextAt(event.target));
    if (!action) return;
    event.preventDefault();
    if (isHeldAction(action)) {
      held = { code: event.code, action };
      handlers[action](true);
      return;
    }
    down = event.key;
    before();
    handlers[action]();
  };
  const onKeyUp = (event: KeyboardEvent): void => {
    if (held !== null && event.code === held.code) {
      // A button that has the keyboard is pressed by its key coming up. Not by this one.
      event.preventDefault();
      letGoOfHeld();
    }
    // While Command is held, macOS sends no keyup for the other keys. So letting go of Command counts too.
    if (event.key === down || event.key === 'Meta') letGo();
  };

  const onClipboard = (event: ClipboardEvent): void => {
    // It may have come from the browser's menu, with no key pressed to end what the last one was doing.
    letGo();
    if (isScreenOpen()) return;
    const action = clipboardActionFor(event.type as ClipboardEventName, contextAt(event.target));
    if (!action || !event.clipboardData) return;
    // The app's own copy or paste takes the place of the browser's. A copy that puts nothing on the clipboard leaves it as it was.
    event.preventDefault();
    before();
    handlers[action](event.clipboardData);
  };

  window.addEventListener('keydown', onKeyDown);
  for (const name of CLIPBOARD_EVENTS) window.addEventListener(name, onClipboard);
  window.addEventListener('keyup', onKeyUp);
  // Before the press reaches the page or a control, so that it starts from the lesson as it now is.
  window.addEventListener('pointerdown', letGo, true);
  window.addEventListener('blur', letGo);
  window.addEventListener('blur', letGoOfHeld);
  return () => {
    keyboard.stop();
    letGoOfHeld();
    window.removeEventListener('blur', letGoOfHeld);
    window.removeEventListener('keydown', onKeyDown);
    for (const name of CLIPBOARD_EVENTS) window.removeEventListener(name, onClipboard);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('pointerdown', letGo, true);
    window.removeEventListener('blur', letGo);
  };
}
