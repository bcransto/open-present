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
 * A window reads this when it starts, and writes it when its own switch is
 * turned. Windows already open are not told: each keeps its own until it is
 * next opened.
 */

const REVEALER_KEY = 'openpresent.revealer';

/** True if the revealer was on when it was last turned on or off, in any window on this Mac. */
export function revealerWasOn(): boolean {
  try {
    return localStorage.getItem(REVEALER_KEY) === 'on';
  } catch {
    // Without the browser's storage the app still works. It just starts with the revealer off.
    return false;
  }
}

/** Remembers whether the revealer is on, for the next window that starts. */
export function rememberRevealer(on: boolean): void {
  try {
    if (on) localStorage.setItem(REVEALER_KEY, 'on');
    else localStorage.removeItem(REVEALER_KEY);
  } catch {
    // Nothing to be done: it will not be remembered.
  }
}
