/**
 * The browser tab, as much as the add-on uses of it: what it keeps, its address, and the questions it asks.
 *
 * The pieces of the add-on are given one of these and use nothing of the browser's by name, so the unit
 * tests can give them a tab of their own. The real one is `this-tab.ts`.
 */
export interface Tab {
  /** What is kept for this tab alone, and is gone when it closes: the browser's `sessionStorage`. */
  readonly kept: { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void };
  /** Takes a key out of what every tab of the browser keeps together. Nothing happens where that cannot be used. */
  forgetShared(key: string): void;
  /** The page's address, in the parts `location` has. */
  address(): { origin: string; pathname: string; search: string; hash: string };
  /** Sends the whole page to another address. */
  leaveFor(url: string): void;
  /** Puts another path, query and `#` part in the address, leaving the page where it is. */
  showAddress(pathOnward: string): void;
  /** Asks the teacher a question to answer OK or Cancel: true for OK. */
  confirm(question: string): boolean;
  /** Asks the teacher for some words: `null` if they cancel. */
  ask(question: string, offered: string): string | null;
  /** Something no one could guess, new each time. */
  nonce(): string;
  /** The time, in milliseconds since 1970. */
  now(): number;
}
