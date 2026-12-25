/**
 * What the fields and buttons of more than one panel do alike.
 */

/** A number as a field shows it: to one decimal place, which is finer than anyone places things by hand. */
export function toOneDecimal(value: number): string {
  return String(Math.round(value * 10) / 10);
}

/** For a field's `keydown`: Enter applies what was typed and lets go of the field, so the tool and page keys work again straight away. */
export function leaveOnEnter(event: KeyboardEvent): void {
  if (event.key === 'Enter') (event.currentTarget as HTMLInputElement).blur();
}

/** For a button's `mousedown`: a press on it must not take the caret out of a text box that is being typed in. */
export function keepCaret(event: MouseEvent): void {
  event.preventDefault();
}
