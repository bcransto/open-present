/** Kinds of input that are clicked, not typed in. A key pressed while one has the focus is not typed into it. */
const NOT_TYPED_IN = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'range', 'file', 'image']);

/**
 * True when key presses aimed at this are going into text: a field, or a
 * text box being edited. A key typed there belongs to the field. Whatever
 * else listens for keys asks here, so that there is one answer: the
 * shortcuts, and a drawing that Return and Esc would otherwise finish or drop.
 */
export function isTextTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLInputElement) return !NOT_TYPED_IN.has(target.type);
  return target.isContentEditable || target.matches('textarea, select');
}
