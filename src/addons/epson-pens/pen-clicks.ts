/**
 * Whether a click of a pen's button was one click or the first of two.
 *
 * A click cannot be known to be single until a second has had time to come
 * and has not. So a click waits here for `DOUBLE_CLICK`, and is given out as
 * one click when that is over, or as a double click when the same pen's
 * button is clicked again first.
 *
 * Between the two clicks the pen has to be lifted, if it was touching: after
 * any use of the button a pen does nothing until its tip has been up for
 * `LIFTED`. See `pen-rules.ts`.
 *
 * Like `pen-button.ts`, this touches nothing in the browser, and takes the
 * time from whoever calls it.
 */

import type { PenNumber } from './epson';

/**
 * How long, in milliseconds, after a click is over the same button may be
 * clicked again, the second click over too, for the two to be a double click.
 */
export const DOUBLE_CLICK = 400;

/** A pen's button, clicked once or twice. */
export interface Clicked {
  pen: PenNumber;
  times: 1 | 2;
}

export class PenClicks {
  #waiting: { pen: PenNumber; since: number } | null = null;

  /** When a click that is waiting will be known to be single, if one is waiting. */
  get dueAt(): number | null {
    return this.#waiting ? this.#waiting.since + DOUBLE_CLICK : null;
  }

  /**
   * Takes a click of a pen's button.
   *
   * @param now the time in milliseconds, by any clock that only goes forward
   * @returns what is now known, in order: nothing, a double click, or the single click that was waiting before this one
   */
  take(pen: PenNumber, now: number): Clicked[] {
    const waiting = this.#waiting;
    if (waiting && waiting.pen === pen && now - waiting.since <= DOUBLE_CLICK) {
      this.#waiting = null;
      return [{ pen, times: 2 }];
    }
    this.#waiting = { pen, since: now };
    // A click of the other pen's button, or one that came too late, leaves the one before it single.
    return waiting ? [{ pen: waiting.pen, times: 1 }] : [];
  }

  /** Gives out a click that has waited long enough as a single one. A click sends nothing after it, so this is asked by the clock. */
  due(now: number): Clicked | null {
    const waiting = this.#waiting;
    if (!waiting || now - waiting.since < DOUBLE_CLICK) return null;
    this.#waiting = null;
    return { pen: waiting.pen, times: 1 };
  }

  /** Forgets a click that is waiting. */
  lose(): void {
    this.#waiting = null;
  }
}
