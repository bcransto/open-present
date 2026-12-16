/**
 * Which window of the app answers to a pen.
 *
 * Chrome gives every report from the projector to every tab that has opened
 * it, whichever the pen is over. A tab that is hidden, on another display, or
 * not under the pen leaves the pen alone by itself. But two windows on the
 * projector may overlap, and a page cannot see what covers it. So each window
 * the pen is over says so to the others, and they agree on one:
 *
 * A window that a pen is in the middle of something in keeps that pen until
 * it is done. Otherwise it is the window that came to the front last, as far
 * as each was told.
 *
 * It is agreed for each pen by itself, so that two windows side by side can
 * have a pen each.
 *
 * Nothing here touches the browser. Whoever owns this passes on what is
 * said, and gives it what the others say.
 */

import type { PenNumber } from './epson';

/** How often, in milliseconds, a window says again that a pen is over it. */
export const SAY_AGAIN = 100;
/** How long what a window said holds good. One that closes or crashes may never take it back. */
export const HOLDS_GOOD = 2000;

/** What one window says to the others about one pen. */
export interface Said {
  /** The window's own name, which no other has. */
  window: string;
  pen: PenNumber;
  /** True if the pen is over the window, false once it has gone from it. */
  over: boolean;
  /** True if the pen is pressed there, or has its button held. */
  busy: boolean;
  /** When the window last came to the front, by a clock all the windows share. */
  front: number;
}

/** True if what was heard is something a window of the app says. */
export function isSaid(heard: unknown): heard is Said {
  if (typeof heard !== 'object' || heard === null) return false;
  const { window, pen, over, busy, front } = heard as Record<string, unknown>;
  return typeof window === 'string' && (pen === 1 || pen === 2) && typeof over === 'boolean' && typeof busy === 'boolean' && typeof front === 'number';
}

export class PenTurns {
  readonly #window: string;
  readonly #say: (said: Said) => void;
  /** When this window last came to the front. */
  #front: number;
  /** What this window last said of each pen that is over it. */
  readonly #mine = new Map<PenNumber, { said: Said; at: number }>();
  /** What each other window last said of each pen that is over it. */
  readonly #others = new Map<string, { said: Said; at: number }>();

  /**
   * @param window a name for this window that no other has
   * @param front when it last came to the front, or 0 if that is not known
   * @param say tells every other window
   */
  constructor(window: string, front: number, say: (said: Said) => void) {
    this.#window = window;
    this.#front = front;
    this.#say = say;
  }

  /** This window has come to the front. */
  cameToFront(at: number): void {
    this.#front = at;
  }

  /** A pen is over this window, or is in the middle of something that began in it. The others are told, if it is news to them. */
  over(pen: PenNumber, busy: boolean, now: number): void {
    const last = this.#mine.get(pen);
    if (last && last.said.busy === busy && last.said.front === this.#front && now - last.at < SAY_AGAIN) return;
    const said: Said = { window: this.#window, pen, over: true, busy, front: this.#front };
    this.#mine.set(pen, { said, at: now });
    this.#say(said);
  }

  /** A pen has gone from this window. */
  gone(pen: PenNumber): void {
    const last = this.#mine.get(pen);
    if (!last) return;
    this.#mine.delete(pen);
    this.#say({ ...last.said, over: false, busy: false });
  }

  /** Takes what another window said. */
  heard(said: Said, now: number): void {
    const key = `${said.pen} ${said.window}`;
    if (said.over) this.#others.set(key, { said, at: now });
    else this.#others.delete(key);
  }

  /** True if a pen that is over this window is this window's to answer to. */
  ours(pen: PenNumber, now: number): boolean {
    const mine = this.#mine.get(pen)?.said;
    if (!mine) return false;
    for (const { said, at } of this.#others.values()) {
      if (said.pen === pen && now - at < HOLDS_GOOD && before(said, mine)) return false;
    }
    return true;
  }
}

/** True if `a` has the pen before `b`. Of any two windows exactly one has, so they never both give way. */
function before(a: Said, b: Said): boolean {
  if (a.busy !== b.busy) return a.busy;
  if (a.front !== b.front) return a.front > b.front;
  return a.window > b.window;
}
