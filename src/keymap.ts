/**
 * Every keyboard shortcut in the app. Tools and panels never look at keys
 * themselves: they are handed an action. To change or add a shortcut, edit
 * KEYMAP and nothing else.
 *
 * Tool keys follow Pixelmator Pro. Cmd+Q and Cmd+W belong to macOS and Chrome
 * and must never be bound here.
 */

export type ShortcutAction =
  | 'file.open'
  | 'file.save'
  | 'file.saveAs'
  | 'file.print'
  | 'tool.select'
  | 'tool.text'
  | 'tool.shape'
  | 'tool.pen'
  | 'tool.highlighter'
  | 'tool.eraser'
  | 'tool.hand'
  | 'ink.clear'
  | 'revealer.toggle'
  | 'panels.toggle'
  | 'zoom.in'
  | 'zoom.out'
  | 'zoom.fit'
  | 'escape'
  | 'selection.all'
  | 'selection.delete'
  | 'selection.duplicate'
  | 'selection.group'
  | 'selection.ungroup'
  | ClipboardAction
  | 'edit.undo'
  | 'edit.redo'
  | 'text.undo'
  | 'text.redo'
  | 'text.bold'
  | 'text.italic'
  | 'text.underline'
  | 'text.subscript'
  | 'text.superscript'
  | 'page.previous'
  | 'page.next'
  | 'nudge.left'
  | 'nudge.right'
  | 'nudge.up'
  | 'nudge.down'
  | 'nudge.farLeft'
  | 'nudge.farRight'
  | 'nudge.farUp'
  | 'nudge.farDown'
  | HeldAction;

/**
 * An action that lasts for as long as its key is held, and is not done at a press: it begins as the key goes
 * down and ends as the key is let go. Holding the page, to move it about by a drag, is the one there is.
 */
export type HeldAction = 'page.hold';

/** True for an action that lasts for as long as its key is held. */
export function isHeldAction(action: ShortcutAction): action is HeldAction {
  return action === 'page.hold';
}

/**
 * Copy, cut and paste. These are not acted on as key presses. Their keys are
 * the browser's own: it raises a clipboard event for them, as it does for
 * Copy, Cut and Paste in its Edit menu, and only that event comes with the
 * clipboard to write to or read from, with nobody asked for permission. So
 * the app acts on the event. The keymap still says when: each is a shortcut
 * here like any other, under the keys the browser gives it, and
 * `clipboardActionFor` asks the same conditions of it as `actionFor` asks of
 * a key press.
 */
export type ClipboardAction = 'clipboard.copy' | 'clipboard.cut' | 'clipboard.paste';

/** An action that a key brings about: every one but copy, cut and paste. */
type KeyAction = Exclude<ShortcutAction, ClipboardAction>;

/** An action that is done when its key is pressed, and is then over. */
export type PressAction = Exclude<KeyAction, HeldAction>;

/** The clipboard events a browser raises, by name. */
export type ClipboardEventName = 'copy' | 'cut' | 'paste';

const CLIPBOARD_ACTIONS: Readonly<Record<ClipboardEventName, ClipboardAction>> = {
  copy: 'clipboard.copy',
  cut: 'clipboard.cut',
  paste: 'clipboard.paste',
};

/** True for copy, cut and paste, which arrive as clipboard events and not as key presses. */
export function isClipboardAction(action: ShortcutAction): action is ClipboardAction {
  return Object.values<ShortcutAction>(CLIPBOARD_ACTIONS).includes(action);
}

export interface Shortcut {
  action: ShortcutAction;
  /** A `KeyboardEvent.key` value. Letters match in either case. */
  key: string;
  /** Needs the Command key. A shortcut without it is a single key. */
  cmd?: boolean;
  /** Needs the Shift key. */
  shift?: boolean;
  /**
   * True for a key that must never reach the browser: see `isKeptFromBrowser`.
   * Every other key is the browser's while a screen is open over the window.
   */
  keptFromBrowser?: boolean;
  /**
   * Needs the Option key, which is Alt on other keyboards. Option changes
   * what a key types: on a Mac, Option and R types ®, and Option and = types
   * ≠. So a letter, a digit or a sign with Option is matched by its place on
   * the keyboard, not by what it typed.
   */
  option?: boolean;
  /**
   * Whether it works while text is being typed. By default a single key does
   * not (it would type a letter), nor does one with Option (it would type a
   * sign), and a Command shortcut does.
   */
  whileTyping?: boolean;
  /**
   * Whether it needs something selected (`true`) or nothing selected
   * (`false`), so that one key can do one thing or the other. Left out, it
   * works either way. Nothing is ever selected while teaching.
   */
  selected?: boolean;
  /**
   * Whether it needs the lesson to be being taught (`true`) or prepared
   * (`false`). Left out, it works in both.
   */
  teaching?: boolean;
  /**
   * Whether it happens again and again while its key is held down, as the
   * key repeats. Without this, holding a key down is one press.
   */
  repeats?: boolean;
  /**
   * Whether it needs the pointer to be over the page area (`true`). Left
   * out, it works wherever the pointer is.
   */
  overPage?: boolean;
  /**
   * True for a key that is a text box's while one is open on the page to
   * be typed in. It is the box's wherever the keyboard is, in the box or
   * with nothing, as a click on a bar leaves it: all but in a field, whose
   * keys are the field's. With no box open it is not a shortcut at all.
   */
  inBox?: boolean;
}

export const KEYMAP: readonly Shortcut[] = [
  // These work while a text box is being typed in. The box is saved first.
  { action: 'file.open', key: 'o', cmd: true },
  { action: 'file.save', key: 's', cmd: true },
  { action: 'file.saveAs', key: 's', cmd: true, shift: true },
  // Opens the app's own Print window. Left to the browser, these keys would print the window and not the lesson.
  { action: 'file.print', key: 'p', cmd: true, keptFromBrowser: true },
  { action: 'tool.select', key: 'v' },
  { action: 'tool.text', key: 't' },
  { action: 'tool.shape', key: 'u' },
  // Pixelmator Pro's nearest equivalents: Paint, Erase and Hand.
  { action: 'tool.pen', key: 'b' },
  // Pixelmator Pro has no highlighter. L is the letter in the middle of its name, and is no other tool's.
  { action: 'tool.highlighter', key: 'l' },
  { action: 'tool.eraser', key: 'e' },
  { action: 'tool.hand', key: 'h' },
  // Clears the class ink on the page in view.
  { action: 'ink.clear', key: 'c' },
  // Turns the revealer on or off, while teaching: the cover that is pulled down over a page.
  { action: 'revealer.toggle', key: 'r', option: true, teaching: true },
  // Hides both side panels, while preparing, or shows them again. Figma has Command with this key for
  // the same thing. Here it is the key alone: with Command it is a password manager's on many Macs.
  // It is told by what the key types, with nothing else held, so on a layout that types a backslash
  // only with Option or Shift, as a German or a French one does, it cannot be pressed. The buttons at
  // the panels' edges are there for that.
  { action: 'panels.toggle', key: '\\', teaching: false },
  // Zooms the page, while preparing: bigger, smaller, and fitted again. Command alone with these keys is
  // the browser's, for its own zoom of the whole window, and is left to it. Plus is on the key that types =,
  // and is taken with Shift or without.
  { action: 'zoom.in', key: '+', cmd: true, option: true, teaching: false },
  { action: 'zoom.in', key: '+', cmd: true, option: true, shift: true, teaching: false },
  { action: 'zoom.out', key: '-', cmd: true, option: true, teaching: false },
  { action: 'zoom.fit', key: '0', cmd: true, option: true, teaching: false },
  // Held, while preparing, it holds the page: a drag then moves the page about in its area, whatever the tool, as
  // the Hand tool's drag does. Only with the pointer over the page area, so that anywhere else Space is left to
  // scroll a panel or press a button. Shift may be held with it or not, as it may with a drag.
  { action: 'page.hold', key: ' ', teaching: false, overPage: true },
  { action: 'page.hold', key: ' ', shift: true, teaching: false, overPage: true },
  // Finishes a text box and returns to Select.
  { action: 'escape', key: 'Escape', whileTyping: true },
  // In a text box, Cmd+A selects the text, as usual.
  { action: 'selection.all', key: 'a', cmd: true, whileTyping: false },
  { action: 'selection.delete', key: 'Delete' },
  { action: 'selection.delete', key: 'Backspace' },
  // Adds a copy of what is selected, ten points down and to the right.
  { action: 'selection.duplicate', key: 'd', cmd: true, whileTyping: false, selected: true },
  // Makes one group of what is selected, or takes it out of its groups. Chrome's
  // own use of these keys, to find the next match on the page, is not offered.
  { action: 'selection.group', key: 'g', cmd: true, whileTyping: false, selected: true },
  { action: 'selection.ungroup', key: 'g', cmd: true, shift: true, whileTyping: false, selected: true },
  // Copy, cut and paste objects, while preparing. The browser raises these:
  // see ClipboardAction. While a text box is being typed in, they are left to
  // the box, for its words. With nothing selected there is nothing to copy.
  { action: 'clipboard.copy', key: 'c', cmd: true, whileTyping: false, selected: true },
  { action: 'clipboard.cut', key: 'x', cmd: true, whileTyping: false, selected: true },
  { action: 'clipboard.paste', key: 'v', cmd: true, whileTyping: false, teaching: false },
  // Not while text is being typed: a field has an Undo of its own, the
  // browser's, for what was typed in it, and a text box has the two below.
  { action: 'edit.undo', key: 'z', cmd: true, whileTyping: false },
  { action: 'edit.redo', key: 'z', cmd: true, shift: true, whileTyping: false },
  // While a text box is open these take back and put back what was typed
  // in it, and nothing else in the lesson. The browser's own Undo is kept
  // from the box: it knows nothing of what the app has drawn there.
  { action: 'text.undo', key: 'z', cmd: true, inBox: true },
  { action: 'text.redo', key: 'z', cmd: true, shift: true, inBox: true },
  // Marks on words. While a text box is open they go on the words selected in it, or with only a caret on
  // what is typed next. Below and above the line are on the keys Google Docs has them on.
  { action: 'text.bold', key: 'b', cmd: true, inBox: true },
  { action: 'text.italic', key: 'i', cmd: true, inBox: true },
  { action: 'text.underline', key: 'u', cmd: true, inBox: true },
  { action: 'text.subscript', key: ',', cmd: true, inBox: true },
  { action: 'text.superscript', key: '.', cmd: true, inBox: true },
  // With text boxes selected and none open, while preparing, the first three go on the whole of each box.
  { action: 'text.bold', key: 'b', cmd: true, whileTyping: false, selected: true, teaching: false },
  { action: 'text.italic', key: 'i', cmd: true, whileTyping: false, selected: true, teaching: false },
  { action: 'text.underline', key: 'u', cmd: true, whileTyping: false, selected: true, teaching: false },
  // With something selected while preparing, the arrows nudge it: a point at
  // a time, or ten with Shift. Held down, they keep moving it, as one step.
  { action: 'nudge.left', key: 'ArrowLeft', selected: true, repeats: true },
  { action: 'nudge.right', key: 'ArrowRight', selected: true, repeats: true },
  { action: 'nudge.up', key: 'ArrowUp', selected: true, repeats: true },
  { action: 'nudge.down', key: 'ArrowDown', selected: true, repeats: true },
  { action: 'nudge.farLeft', key: 'ArrowLeft', shift: true, selected: true, repeats: true },
  { action: 'nudge.farRight', key: 'ArrowRight', shift: true, selected: true, repeats: true },
  { action: 'nudge.farUp', key: 'ArrowUp', shift: true, selected: true, repeats: true },
  { action: 'nudge.farDown', key: 'ArrowDown', shift: true, selected: true, repeats: true },
  // With nothing selected, and always while teaching, they turn pages, as
  // Page Up and Page Down do whatever is selected.
  { action: 'page.previous', key: 'ArrowLeft', selected: false },
  { action: 'page.previous', key: 'ArrowUp', selected: false },
  { action: 'page.previous', key: 'PageUp' },
  { action: 'page.next', key: 'ArrowRight', selected: false },
  { action: 'page.next', key: 'ArrowDown', selected: false },
  { action: 'page.next', key: 'PageDown' },
];

/** How keys are written for a person to read, where that differs from the key's own name. */
const KEY_NAMES: Readonly<Record<string, string>> = {
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Escape: 'Esc',
  '-': '−',
  PageUp: 'Page Up',
  PageDown: 'Page Down',
  ' ': 'Space',
};

/** A shortcut as shown in a tooltip or menu, the way macOS writes them: `⇧⌘S`, `⌥R`, `V`, `←`. */
export function describeShortcut(shortcut: Shortcut): string {
  const key = KEY_NAMES[shortcut.key] ?? (shortcut.key.length === 1 ? shortcut.key.toUpperCase() : shortcut.key);
  return `${shortcut.option ? '⌥' : ''}${shortcut.shift ? '⇧' : ''}${shortcut.cmd ? '⌘' : ''}${key}`;
}

/** Every key combination that does an action, as shown to a person, first-listed first. */
export function keysFor(action: ShortcutAction, keymap: readonly Shortcut[] = KEYMAP): string[] {
  return keymap.filter((shortcut) => shortcut.action === action).map(describeShortcut);
}

/**
 * The main shortcut for an action, as shown to a person, or an empty string
 * if it has none. Tooltips and menus get their key names here, so changing
 * KEYMAP changes what they say.
 */
export function keyFor(action: ShortcutAction, keymap: readonly Shortcut[] = KEYMAP): string {
  return keysFor(action, keymap)[0] ?? '';
}

/** A name with its shortcut after it in brackets, for a tooltip: `Undo (⌘Z)`. Just the name if there is no shortcut. */
export function withKey(name: string, action: ShortcutAction, keymap: readonly Shortcut[] = KEYMAP): string {
  const key = keyFor(action, keymap);
  return key ? `${name} (${key})` : name;
}

/** The parts of a KeyboardEvent a shortcut depends on. */
export interface KeyPress {
  key: string;
  /** The key's place on the keyboard, as `KeyboardEvent.code` gives it: `KeyR`, whatever the key typed. */
  code: string;
  metaKey: boolean;
  shiftKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  /** True when the key is held down and this is it repeating. */
  repeat: boolean;
}

/** What the window is doing when a key is pressed, which decides what some keys do. */
export interface KeyContext {
  /** True while key presses are going into text, or a text box on the page is open to be typed in. */
  typing: boolean;
  /** True while a text box on the page is open to be typed in, wherever the keyboard is. */
  editing: boolean;
  /** True while key presses are going into a field of a panel or a screen: text that is typed in, and is not a text box on the page. */
  inField: boolean;
  /** True while teaching, false while preparing. */
  teaching: boolean;
  /** True while something is selected. */
  selected: boolean;
  /** True while the pointer is over the page area. */
  overPage: boolean;
  /**
   * True while the keyboard is with a control that the keyboard itself took
   * it to, by Tab or an arrow, and not one a click left it with. Space is how
   * such a control is pressed.
   */
  onControl: boolean;
}

/** True if a shortcut works in what the window is doing now, whatever its keys. */
function worksIn(shortcut: Shortcut, context: KeyContext): boolean {
  // Nothing can be selected while teaching. If the window says otherwise, the keys do not believe it.
  const selected = !context.teaching && context.selected;
  if (context.typing && !(shortcut.whileTyping ?? shortcut.cmd ?? false)) return false;
  if (shortcut.selected !== undefined && shortcut.selected !== selected) return false;
  if (shortcut.overPage !== undefined && shortcut.overPage !== context.overPage) return false;
  if (shortcut.inBox && (!context.editing || context.inField)) return false;
  // Space presses a control that the keyboard was taken to, wherever the pointer rests. It is that control's.
  if (shortcut.key === ' ' && context.onControl) return false;
  return shortcut.teaching === undefined || shortcut.teaching === context.teaching;
}

/**
 * Where the signs that have shortcuts are on the keyboard, as `KeyboardEvent.code` names the places: in the
 * main block of keys, where a US keyboard has them, and on the numeric keypad. Plus is on the key that types =.
 */
const PLACES_OF_SIGN: Readonly<Record<string, readonly string[]>> = { '+': ['Equal', 'NumpadAdd'], '-': ['Minus', 'NumpadSubtract'] };

/**
 * Where a key is on the keyboard, if it is a letter, a digit or one of those signs: `KeyR`, where a US keyboard
 * has its R. A digit or a sign is in two places, the second on the numeric keypad. None for any other key.
 */
function placesOf(key: string): readonly string[] {
  if (/^[a-z]$/i.test(key)) return [`Key${key.toUpperCase()}`];
  if (/^[0-9]$/.test(key)) return [`Digit${key}`, `Numpad${key}`];
  return PLACES_OF_SIGN[key] ?? [];
}

/**
 * True if a press is of a shortcut's key, whatever modifiers are held. A
 * letter, a digit or a sign pressed with Option is told by its place on the
 * keyboard, because Option makes it type something else. Any other key is
 * told by its name, which Option leaves alone.
 */
function isKeyOf(shortcut: Shortcut, press: KeyPress): boolean {
  const places = shortcut.option ? placesOf(shortcut.key) : [];
  return places.length > 0 ? places.includes(press.code) : shortcut.key.toLowerCase() === press.key.toLowerCase();
}

/** True if a key press is a shortcut's keys, whatever the window is doing. */
function isPressOf(shortcut: Shortcut, press: KeyPress): boolean {
  return (
    !press.ctrlKey &&
    isKeyOf(shortcut, press) &&
    (shortcut.option ?? false) === press.altKey &&
    (shortcut.cmd ?? false) === press.metaKey &&
    (shortcut.shift ?? false) === press.shiftKey
  );
}

/**
 * True if a key press is one the browser must never be left to answer,
 * whatever the window is doing. While a screen such as Settings is open
 * over the window the app's shortcuts are off, and a key goes to the screen
 * or to the browser. The browser's answer to this one is its own Print,
 * which prints the window and not the lesson. So whoever listens for keys
 * keeps it from the browser then, and it does nothing.
 */
export function isKeptFromBrowser(press: KeyPress, keymap: readonly Shortcut[] = KEYMAP): boolean {
  return keymap.some((shortcut) => shortcut.keptFromBrowser === true && isPressOf(shortcut, press));
}

/**
 * The action a key press stands for, or `null`. Never copy, cut or paste:
 * their keys are left to the browser, which raises a clipboard event.
 */
export function actionFor(press: KeyPress, context: KeyContext, keymap: readonly Shortcut[] = KEYMAP): KeyAction | null {
  for (const shortcut of keymap) {
    if (!worksIn(shortcut, context)) continue;
    if (isPressOf(shortcut, press)) {
      const { action } = shortcut;
      return isClipboardAction(action) || (press.repeat && !shortcut.repeats) ? null : action;
    }
  }
  return null;
}

/**
 * The action a clipboard event stands for, or `null` when the event is not
 * the app's to act on and is left to the browser: while text is being typed,
 * for one. It is the keymap's shortcut for that event, if it works in what
 * the window is doing now.
 */
export function clipboardActionFor(
  event: ClipboardEventName,
  context: KeyContext,
  keymap: readonly Shortcut[] = KEYMAP,
): ClipboardAction | null {
  const action = CLIPBOARD_ACTIONS[event];
  return keymap.some((shortcut) => shortcut.action === action && worksIn(shortcut, context)) ? action : null;
}
