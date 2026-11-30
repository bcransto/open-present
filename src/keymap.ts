/**
 * Every keyboard shortcut in the app. Tools and panels never look at keys
 * themselves: they are handed an action. To change or add a shortcut, edit
 * KEYMAP and nothing else.
 *
 * Cmd+Q and Cmd+W belong to macOS and Chrome and must never be bound here.
 */

export type ShortcutAction = 'page.previous' | 'page.next';

export interface Shortcut {
  action: ShortcutAction;
  /** A `KeyboardEvent.key` value. Letters match in either case. */
  key: string;
  /** Needs the Command key. A shortcut without it is a single key. */
  cmd?: boolean;
  /** Needs the Shift key. */
  shift?: boolean;
}

export const KEYMAP: readonly Shortcut[] = [
  { action: 'page.previous', key: 'ArrowLeft' },
  { action: 'page.previous', key: 'PageUp' },
  { action: 'page.next', key: 'ArrowRight' },
  { action: 'page.next', key: 'PageDown' },
];

/** The parts of a KeyboardEvent a shortcut depends on. */
export interface KeyPress {
  key: string;
  metaKey: boolean;
  shiftKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
}

/**
 * The action a key press stands for, or `null`. While text is being typed,
 * single-key shortcuts are off, so only ones that need Command still work.
 */
export function actionFor(
  press: KeyPress,
  typing: boolean,
  keymap: readonly Shortcut[] = KEYMAP,
): ShortcutAction | null {
  if (press.ctrlKey || press.altKey) return null;
  const key = press.key.toLowerCase();
  for (const shortcut of keymap) {
    const cmd = shortcut.cmd ?? false;
    if (typing && !cmd) continue;
    if (
      shortcut.key.toLowerCase() === key &&
      cmd === press.metaKey &&
      (shortcut.shift ?? false) === press.shiftKey
    ) {
      return shortcut.action;
    }
  }
  return null;
}
