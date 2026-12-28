/** Kinds of input that are clicked, not typed in. A key pressed while one has the focus is not typed into it. */
const NOT_TYPED_IN = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'range', 'file', 'image']);

/**
 * True when key presses aimed at this are going into a field of a panel or a
 * screen: text that is typed in, and is not a text box on the page. A field
 * has an Undo of its own, the browser's, for what was typed in it. So a
 * text box that is open leaves Undo and Redo alone while the keyboard is in
 * a field, whether they are asked for by the keys or by the browser's menu.
 */
export function isFieldTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLInputElement) return !NOT_TYPED_IN.has(target.type);
  return target.matches('textarea, select');
}

/**
 * True when key presses aimed at this are going into text: a field, or a
 * text box being edited. A key typed there belongs to the field. Whatever
 * else listens for keys asks here, so that there is one answer: the
 * shortcuts, and a drawing that Return and Esc would otherwise finish or drop.
 */
export function isTextTarget(target: EventTarget | null): boolean {
  return isFieldTarget(target) || (target instanceof HTMLElement && target.isContentEditable);
}

/**
 * True while a screen such as Settings is open over the window. Every key pressed then is the screen's: its own
 * Esc and Return, and none for the window's shortcuts or for a drawing left under way beneath it. Whatever else
 * listens for keys asks here.
 */
export function isScreenOpen(): boolean {
  return document.querySelector('dialog:modal') !== null;
}

/**
 * True while a menu is open, File or Page or any other there comes to be. Esc pressed then closes the menu, which the
 * browser does for it unless the key is taken from it first, and does nothing else: whatever else acts on Esc asks
 * here and leaves it alone. Every other key is the window's as ever.
 */
export function isMenuOpen(): boolean {
  return document.querySelector('[role="menu"]:popover-open') !== null;
}
