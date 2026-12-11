/**
 * What the button on the side of a pen was used for.
 *
 * The projector only sees a pen, button and all, while the pen is within a
 * few inches of the screen. So the button is something pressed at the board,
 * not from across the room.
 *
 * And while the button is pressed the projector says the tip is pressed too,
 * at full pressure, whether the pen is touching the screen or not. So with
 * the button held nothing can be learnt from the tip, and the button's uses
 * are told apart by time and by how far the pen travels:
 *
 *   a click       pressed and let go, without going far
 *   a long press  held for half a second, without going far
 *   a drag        held while the pen is swept along, touching or not
 *
 * Pressing the button jogs the pen: in one click it was seen to move 8
 * pixels. So "far" is a good deal further than that.
 *
 * Like `pen-pointer.ts`, this touches nothing in the browser, and takes the
 * time from whoever calls it.
 */

import type { PenNumber } from './epson';

/** How long, in milliseconds, the button is held before it is a long press and not a click. */
export const LONG_PRESS = 500;
/** How far, in pixels, the pen travels with the button held before it is a drag. */
export const DRAG = 30;

export type ButtonDid = 'click' | 'long' | 'drag';

/** A pen and its button, with the pen placed in the window. */
export interface PenWithButton {
  pen: PenNumber;
  barrel: boolean;
  inRange: boolean;
  clientX: number;
  clientY: number;
}

interface Hold {
  pen: PenNumber;
  since: number;
  x: number;
  y: number;
  /** `fresh` until the hold has become a long press or a drag. Letting go of a fresh hold is a click. */
  state: 'fresh' | 'spent' | 'dragging';
}

export class PenButton {
  #hold: Hold | null = null;

  /** True while a button is held. */
  get held(): boolean {
    return this.#hold !== null;
  }

  /** The pen whose button is held, if one is. */
  get heldBy(): PenNumber | null {
    return this.#hold?.pen ?? null;
  }

  /** When a button still held will have been held long enough to be a long press, if it has yet to be one. */
  get dueAt(): number | null {
    const hold = this.#hold;
    return hold?.state === 'fresh' ? hold.since + LONG_PRESS : null;
  }

  /** True while a button is held and the pen has been swept along with it. */
  get dragging(): boolean {
    return this.#hold?.state === 'dragging';
  }

  /** Where the pen was when the button being held was pressed. */
  get from(): { clientX: number; clientY: number } | null {
    const hold = this.#hold;
    return hold ? { clientX: hold.x, clientY: hold.y } : null;
  }

  /**
   * Takes the latest from one pen.
   *
   * @param now the time in milliseconds, by any clock that only goes forward
   * @returns what the button has just done, if anything. `drag` is the start of one: it lasts while `dragging` is true.
   */
  take(pen: PenWithButton, now: number): ButtonDid | null {
    const hold = this.#hold;
    if (!hold) {
      if (pen.barrel && pen.inRange) this.#hold = { pen: pen.pen, since: now, x: pen.clientX, y: pen.clientY, state: 'fresh' };
      return null;
    }
    // One button at a time, as with the tips.
    if (hold.pen !== pen.pen) return null;
    // A pen taken away from the screen with its button held was not clicked: nobody saw it let go.
    if (!pen.inRange) {
      this.#hold = null;
      return null;
    }
    if (pen.barrel) {
      if (hold.state === 'fresh' && Math.hypot(pen.clientX - hold.x, pen.clientY - hold.y) > DRAG) {
        hold.state = 'dragging';
        return 'drag';
      }
      return this.due(now);
    }
    this.#hold = null;
    if (hold.state !== 'fresh') return null;
    return now - hold.since >= LONG_PRESS ? 'long' : 'click';
  }

  /**
   * Says whether a button still held has now been held long enough. A pen
   * held still sends nothing, so whoever owns this asks again by the clock.
   */
  due(now: number): ButtonDid | null {
    const hold = this.#hold;
    if (!hold || hold.state !== 'fresh' || now - hold.since < LONG_PRESS) return null;
    hold.state = 'spent';
    return 'long';
  }

  /** Forgets a button being held, as when the projector is unplugged. */
  lose(): void {
    this.#hold = null;
  }
}
