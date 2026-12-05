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
  | 'tool.select'
  | 'tool.text'
  | 'tool.shape'
  | 'tool.pen'
  | 'tool.eraser'
  | 'tool.hand'
  | 'ink.clear'
  | 'escape'
  | 'selection.all'
  | 'selection.delete'
  | 'edit.undo'
  | 'edit.redo'
  | 'page.previous'
  | 'page.next'
  | 'nudge.left'
  | 'nudge.right'
  | 'nudge.up'
  | 'nudge.down'
  | 'nudge.farLeft'
  | 'nudge.farRight'
  | 'nudge.farUp'
  | 'nudge.farDown';

export interface Shortcut {
  action: ShortcutAction;
  /** A `KeyboardEvent.key` value. Letters match in either case. */
  key: string;
  /** Needs the Command key. A shortcut without it is a single key. */
  cmd?: boolean;
  /** Needs the Shift key. */
  shift?: boolean;
  /**
   * Whether it works while text is being typed. By default a single key does
   * not (it would type a letter) and a Command shortcut does.
   */
  whileTyping?: boolean;
  /**
   * Whether it needs something selected (`true`) or nothing selected
   * (`false`), so that one key can do one thing or the other. Left out, it
   * works either way. Nothing is ever selected while teaching.
   */
  selected?: boolean;
  /**
   * Whether it happens again and again while its key is held down, as the
   * key repeats. Without this, holding a key down is one press.
   */
  repeats?: boolean;
}

export const KEYMAP: readonly Shortcut[] = [
  // These work while a text box is being typed in. The box is saved first.
  { action: 'file.open', key: 'o', cmd: true },
  { action: 'file.save', key: 's', cmd: true },
  { action: 'file.saveAs', key: 's', cmd: true, shift: true },
  { action: 'tool.select', key: 'v' },
  { action: 'tool.text', key: 't' },
  { action: 'tool.shape', key: 'u' },
  // Pixelmator Pro's nearest equivalents: Paint, Erase and Hand.
  { action: 'tool.pen', key: 'b' },
  { action: 'tool.eraser', key: 'e' },
  { action: 'tool.hand', key: 'h' },
  // Clears the class ink on the page in view.
  { action: 'ink.clear', key: 'c' },
  // Finishes a text box and returns to Select.
  { action: 'escape', key: 'Escape', whileTyping: true },
  // In a text box, Cmd+A selects the text, as usual.
  { action: 'selection.all', key: 'a', cmd: true, whileTyping: false },
  { action: 'selection.delete', key: 'Delete' },
  { action: 'selection.delete', key: 'Backspace' },
  // While a text box is being typed in, these are left to the box, which
  // undoes typing rather than the last change to the lesson.
  { action: 'edit.undo', key: 'z', cmd: true, whileTyping: false },
  { action: 'edit.redo', key: 'z', cmd: true, shift: true, whileTyping: false },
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
  PageUp: 'Page Up',
  PageDown: 'Page Down',
};

/** A shortcut as shown in a tooltip or menu, the way macOS writes them: `⇧⌘S`, `V`, `←`. */
export function describeShortcut(shortcut: Shortcut): string {
  const key = KEY_NAMES[shortcut.key] ?? (shortcut.key.length === 1 ? shortcut.key.toUpperCase() : shortcut.key);
  return `${shortcut.shift ? '⇧' : ''}${shortcut.cmd ? '⌘' : ''}${key}`;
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
  metaKey: boolean;
  shiftKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  /** True when the key is held down and this is it repeating. */
  repeat: boolean;
}

/** What the window is doing when a key is pressed, which decides what some keys do. */
export interface KeyContext {
  /** True while key presses are going into text. */
  typing: boolean;
  /** True while teaching, false while preparing. */
  teaching: boolean;
  /** True while something is selected. */
  selected: boolean;
}

/** The action a key press stands for, or `null`. */
export function actionFor(
  press: KeyPress,
  context: KeyContext,
  keymap: readonly Shortcut[] = KEYMAP,
): ShortcutAction | null {
  if (press.ctrlKey || press.altKey) return null;
  const key = press.key.toLowerCase();
  // Nothing can be selected while teaching. If the window says otherwise, the keys do not believe it.
  const selected = !context.teaching && context.selected;
  for (const shortcut of keymap) {
    const cmd = shortcut.cmd ?? false;
    if (context.typing && !(shortcut.whileTyping ?? cmd)) continue;
    if (shortcut.selected !== undefined && shortcut.selected !== selected) continue;
    if (
      shortcut.key.toLowerCase() === key &&
      cmd === press.metaKey &&
      (shortcut.shift ?? false) === press.shiftKey
    ) {
      return press.repeat && !shortcut.repeats ? null : shortcut.action;
    }
  }
  return null;
}
