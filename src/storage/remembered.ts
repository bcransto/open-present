/**
 * What the app remembers on this Mac that belongs to no lesson and to no one
 * window: at present, only whether the revealer is on.
 *
 * It is kept in the browser's local storage, which every window of the app
 * shares and which outlasts them all. The autosaved copy of a lesson would
 * not do: that is one window's, and goes when its lesson is saved and closed.
 * Local storage is also read at once, with no waiting, so a window knows
 * before it draws its first page whether to cover it.
 *
 * Nothing here reaches for the browser's storage itself. Whoever calls is
 * asked for it, each time, because where a page may not use its storage even
 * reaching for it fails: so that failure is caught here, with the rest.
 *
 * A window reads this when it starts, and writes it when its own switch is
 * turned. Windows already open are not told: each keeps its own until it is
 * next opened.
 */

const REVEALER_KEY = 'openpresent.revealer';
/** What is kept while the revealer is on. While it is off nothing is kept, and anything else found there counts as off. */
const ON = 'on';

/** As much of the browser's local storage as is used here. */
export interface KeptOnThisMac {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * True if the revealer was on when it was last turned on or off, in any window on this Mac.
 *
 * @param storage gives the browser's local storage: `() => localStorage`
 */
export function revealerWasOn(storage: () => KeptOnThisMac): boolean {
  try {
    return storage().getItem(REVEALER_KEY) === ON;
  } catch {
    // Without the browser's storage the app still works. It just starts with the revealer off.
    return false;
  }
}

/**
 * Remembers whether the revealer is on, for the next window that starts.
 *
 * @param storage gives the browser's local storage: `() => localStorage`
 */
export function rememberRevealer(on: boolean, storage: () => KeptOnThisMac): void {
  try {
    if (on) storage().setItem(REVEALER_KEY, ON);
    else storage().removeItem(REVEALER_KEY);
  } catch {
    // Nothing to be done: it will not be remembered.
  }
}
