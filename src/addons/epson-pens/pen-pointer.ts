/**
 * Turns what a pen is doing into what a mouse would have sent.
 *
 * On a projector used as a second display the Mac gives no pointer for the
 * Epson pens at all: the cursor does not move and nothing is clicked. So the
 * app makes the pointer itself. Every part of it already takes a press, a
 * drag and a click from the mouse, and is given the same from a pen, so
 * drawing, dragging and the buttons all work with nothing else changed.
 *
 * This file decides what to send and when. It does not touch the page: it is
 * handed a `Surface` that finds what is under a point and sends the events,
 * so the deciding can be tried with no browser.
 *
 * One pen at a time: while one pen is pressed, the other is not listened to.
 * `pen-rules.ts` keeps the other pen away altogether, and this holds to it
 * as well.
 */

import type { PenNumber } from './epson';

/** A pen, placed in the window. */
export interface PenInWindow {
  pen: PenNumber;
  tip: boolean;
  inRange: boolean;
  clientX: number;
  clientY: number;
}

export type Sent = 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel' | 'click' | 'dblclick';

/** What goes with each thing sent. */
export interface SentWith {
  pen: PenNumber;
  clientX: number;
  clientY: number;
  /** True while the tip is down, as a mouse's button would be. */
  pressed: boolean;
}

/** The page, as much as is needed here. `T` is whatever it calls one of its elements. */
export interface Surface<T> {
  /** What is under a point of the window, or null if nothing is. */
  under(clientX: number, clientY: number): T | null;
  /** The innermost element holding both, which is where a click lands when a press and its release differ. */
  shared(a: T, b: T): T | null;
  /** True if a slight wobble of the pen at the start of a press on this should count as holding still. */
  steadies(target: T): boolean;
  /** Called before a press is sent, so that an open menu the press is outside of can close. */
  pressing(target: T | null): void;
  /** Sends one event. With no target it goes to the page as a whole. */
  send(type: Sent, target: T | null, how: SentWith): void;
}

/**
 * How far, in pixels, a pen may wander from where it was pressed before it
 * counts as having moved, on things that are tapped and not drawn on. A hand
 * holding a pen against a wall is not still, and without this a tap on a row
 * of the layers list would be taken for the start of a drag.
 */
export const STEADY = 6;
/**
 * A double tap is two taps by the same pen on the same thing, this close
 * together in time, in milliseconds.
 */
export const DOUBLE_TAP_TIME = 500;
/** And this close together in place, in pixels. It is wider than a mouse's, for the same wobble. */
export const DOUBLE_TAP_REACH = 24;
/**
 * How far, in pixels, a pen may go from where it was pressed and still have
 * tapped. Further than this it was dragged, and two quick drags are not a
 * double tap, though each ends in a click as a mouse's would.
 */
export const TAP_REACH = 10;

interface Press<T> {
  pen: PenNumber;
  target: T | null;
  x: number;
  y: number;
  /** True until the pen has wandered further than `STEADY` from where it was pressed. */
  steadied: boolean;
  /** True until the pen has gone further than `TAP_REACH` from where it was pressed. */
  tapping: boolean;
}

export class PenPointer<T> {
  readonly #surface: Surface<T>;
  readonly #onPress: (pen: PenNumber) => void;
  #press: Press<T> | null = null;
  /** Where each pen was last, to drop the repeats the projector sends while a pen is held still. */
  readonly #last = new Map<PenNumber, { x: number; y: number }>();
  #tap: { pen: PenNumber; target: T; x: number; y: number; at: number } | null = null;

  /**
   * @param onPress told which pen it is just before that pen's press is sent, so its own colour can be made ready
   */
  constructor(surface: Surface<T>, onPress: (pen: PenNumber) => void = () => {}) {
    this.#surface = surface;
    this.#onPress = onPress;
  }

  /** True while a pen is pressed. */
  get pressed(): boolean {
    return this.#press !== null;
  }

  /** The pen that is pressed, if one is. */
  get pressedBy(): PenNumber | null {
    return this.#press?.pen ?? null;
  }

  /**
   * Takes the latest from one pen.
   *
   * @param now the time in milliseconds, by any clock that only goes forward
   */
  take(pen: PenInWindow, now: number): void {
    const press = this.#press;
    if (press && press.pen !== pen.pen) return;
    const x = pen.clientX;
    const y = pen.clientY;
    const last = this.#last.get(pen.pen);
    const still = last !== undefined && last.x === x && last.y === y;
    this.#last.set(pen.pen, { x, y });

    if (!press) {
      if (pen.tip) this.#down(pen);
      // A pen moving near the screen is a mouse moving with no button held.
      else if (pen.inRange && !still) this.#surface.send('pointermove', null, { pen: pen.pen, clientX: x, clientY: y, pressed: false });
      return;
    }

    if (Math.hypot(x - press.x, y - press.y) > TAP_REACH) press.tapping = false;
    if (pen.tip) {
      if (still) return;
      if (press.steadied && Math.hypot(x - press.x, y - press.y) <= STEADY) return;
      press.steadied = false;
      this.#surface.send('pointermove', null, { pen: pen.pen, clientX: x, clientY: y, pressed: true });
      return;
    }

    // Lifted. A pen that never left its steady spot is let go where it was pressed.
    this.#press = null;
    const upX = press.steadied ? press.x : x;
    const upY = press.steadied ? press.y : y;
    const how: SentWith = { pen: pen.pen, clientX: upX, clientY: upY, pressed: false };
    const under = this.#surface.under(upX, upY);
    this.#surface.send('pointerup', under, how);
    // As with a mouse, a press and a release on the same thing are a click on it, however far the pen went between.
    const clicked = press.target !== null && under !== null ? this.#surface.shared(press.target, under) : null;
    if (clicked === null) {
      this.#tap = null;
      return;
    }
    this.#surface.send('click', clicked, how);
    const tap = this.#tap;
    this.#tap = null;
    // A press that travelled was a drag, and is no part of a double tap, before it or after.
    if (!press.tapping) return;
    const second =
      tap !== null &&
      tap.pen === pen.pen &&
      tap.target === clicked &&
      now - tap.at <= DOUBLE_TAP_TIME &&
      Math.hypot(upX - tap.x, upY - tap.y) <= DOUBLE_TAP_REACH;
    if (second) this.#surface.send('dblclick', clicked, how);
    else this.#tap = { pen: pen.pen, target: clicked, x: upX, y: upY, at: now };
  }

  /**
   * Ends a press under way where the pen had reached, as when the pen goes
   * silent part way through a stroke. Whatever was being drawn or dragged is
   * kept. Nothing is clicked: the pen was never seen to lift, and a button is
   * not pressed by a pen that went away.
   */
  end(): void {
    const press = this.#press;
    if (!press) return;
    this.#press = null;
    this.#tap = null;
    // A pen that never left its steady spot is let go where it was pressed, as when it lifts.
    const last = press.steadied ? press : (this.#last.get(press.pen) ?? press);
    this.#surface.send('pointerup', this.#surface.under(last.x, last.y), { pen: press.pen, clientX: last.x, clientY: last.y, pressed: false });
  }

  /** Gives up a press under way, as when the projector is unplugged. Whatever was being drawn or dragged is dropped. */
  lose(): void {
    const press = this.#press;
    if (!press) return;
    this.#press = null;
    this.#tap = null;
    this.#surface.send('pointercancel', null, { pen: press.pen, clientX: press.x, clientY: press.y, pressed: false });
  }

  #down(pen: PenInWindow): void {
    const target = this.#surface.under(pen.clientX, pen.clientY);
    this.#onPress(pen.pen);
    this.#surface.pressing(target);
    this.#press = {
      pen: pen.pen,
      target,
      x: pen.clientX,
      y: pen.clientY,
      steadied: target !== null && this.#surface.steadies(target),
      tapping: true,
    };
    this.#surface.send('pointerdown', target, { pen: pen.pen, clientX: pen.clientX, clientY: pen.clientY, pressed: true });
  }
}
