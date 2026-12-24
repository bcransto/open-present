/**
 * Whose turn it is, and what a pen's tip and button mean together.
 *
 * `pen-pointer.ts` knows what a tip sends and `pen-button.ts` what a button
 * was used for. This decides which of them is given each report, by these
 * rules:
 *
 * One pen at a time. While one pen is busy, pressed or with its button held,
 * the other is ignored whole, tip and button. If the other was touching or
 * had its button pressed meanwhile, it must lift and start again afterwards.
 *
 * A button pressed with no stroke under way means the pen is off the board,
 * whatever the projector says of the tip: a click, a long press, or a sweep
 * that rubs out. See `pen-button.ts`.
 *
 * A button pressed part way through a stroke drops what was being drawn or
 * dragged, and does nothing more: the tool in hand stays in hand.
 *
 * After any use of the button the pen does nothing until its tip has really
 * lifted. When the button is let go with the tip on the wall, the projector
 * reports a lift that did not happen, for about 25 milliseconds, and then
 * the tip again. Believed, that would be a dot after an undo, and ink after
 * rubbing out. So the tip has lifted only once it has been up for `LIFTED`.
 * The same wait swallows a button that bounces.
 *
 * Every hold of the button ends, and every stroke: when the button is let
 * go or the tip lifts, when the pen leaves the screen, when the projector is
 * unplugged, and when the pen goes silent. A pen that goes silent part way
 * through a stroke was not seen to lift, so the stroke is ended where it had
 * reached and kept. Heard of again with its tip still down, it starts another
 * where it is: it may only have been held still.
 *
 * Like the two files it uses, this touches nothing in the browser and takes
 * the time from whoever calls it. A pen that is still may send nothing, so
 * the owner asks `wakeAt` when to call `wake`.
 */

import type { PenNumber } from './epson';
import { PenButton } from './pen-button';
import type { ButtonDid } from './pen-button';
import { PenPointer } from './pen-pointer';
import type { Surface } from './pen-pointer';

/**
 * How long, in milliseconds, a tip must be up before it has really lifted.
 * The lift the projector makes up was timed at 22 to 26.
 */
export const LIFTED = 80;
/**
 * How long, in milliseconds, a pen that is pressed or has its button held
 * may send nothing before what it was doing is ended. A pen in range reports
 * about a hundred times a second, so this is a pen that has gone without
 * saying so.
 */
export const SILENT = 2000;

/** A pen as the projector reports it, placed in the window. */
export interface PenPlaced {
  pen: PenNumber;
  tip: boolean;
  barrel: boolean;
  inRange: boolean;
  clientX: number;
  clientY: number;
}

/** What the app does for the pens, beyond taking their presses as a mouse's. */
export interface PensDo {
  /** Told which pen it is just before that pen presses anything. */
  press(pen: PenNumber): void;
  /**
   * Told true when a pen starts to be swept over the page with its button
   * held, and false once the button is let go. Between the two the pen rubs
   * out.
   */
  erasing(on: boolean): void;
  /** Told when a pen's button was clicked, or held with the pen kept still, and which pen's it was. */
  button(did: Exclude<ButtonDid, 'drag'>, pen: PenNumber): void;
}

export class PenRules<T> {
  readonly #does: PensDo;
  readonly #pointer: PenPointer<T>;
  readonly #button = new PenButton();
  /** True if a sweep with the button held may rub out, starting from the element given. */
  readonly #rubsOut: (from: T | null) => boolean;
  readonly #surface: Surface<T>;
  #erasing = false;
  /** Pens that must lift before they are listened to, each with when its tip was last seen to come up. */
  readonly #resting = new Map<PenNumber, number | null>();
  /**
   * The pen whose stroke was ended for its silence, and that has not been
   * heard of since. Its stroke may only have been held still, so it need not
   * lift: see `wake`. But heard of next with its button held, the button was
   * pressed in the silence, part way through the stroke as far as the
   * teacher can tell, and nothing more comes of it.
   */
  #wentSilent: PenNumber | null = null;
  /** The latest from the pen that is pressed or has its button held, and when it came. */
  #heard: { pen: PenPlaced; at: number } | null = null;

  /**
   * @param rubsOut true if a sweep that began over this element rubs out: the page does, a button or a menu does not
   */
  constructor(surface: Surface<T>, does: PensDo, rubsOut: (from: T | null) => boolean) {
    this.#does = does;
    this.#surface = surface;
    this.#rubsOut = rubsOut;
    this.#pointer = new PenPointer<T>(surface, (pen) => does.press(pen));
  }

  /** The pen that is pressed or has its button held, if one is. */
  get busy(): PenNumber | null {
    return this.#pointer.pressedBy ?? this.#button.heldBy;
  }

  /**
   * Takes the latest from one pen.
   *
   * @param now the time in milliseconds, by any clock that only goes forward
   */
  take(pen: PenPlaced, now: number): void {
    const busy = this.busy;
    if (busy !== null && busy !== pen.pen) {
      // Not this pen's turn. If it is touching or pressing meanwhile, that is not carried over into its turn.
      if (pen.inRange && (pen.tip || pen.barrel)) this.#resting.set(pen.pen, null);
      return;
    }
    if (this.#wentSilent === pen.pen) {
      this.#wentSilent = null;
      // The button, pressed while nothing was heard: as part way through a stroke, the pen does nothing until it has lifted.
      if (pen.barrel && pen.inRange) this.#resting.set(pen.pen, null);
    }
    if (this.#stillResting(pen, now)) return;
    this.#take(pen, now);
    // While it is in the middle of something, the pen is listened for: see `wake`.
    this.#heard = this.busy === pen.pen ? { pen, at: now } : null;
  }

  /** Gives a report from the pen whose turn it is to its tip or to its button. */
  #take(pen: PenPlaced, now: number): void {
    if (this.#erasing) {
      this.#button.take(pen, now);
      // The pen rubs out for as long as its button is held, touching the screen or not.
      if (this.#button.dragging) this.#pointer.take({ ...pen, tip: true }, now);
      else this.#rubbedOut(pen, now);
      return;
    }

    if (this.#pointer.pressed) {
      if (!pen.barrel || !pen.inRange) {
        this.#pointer.take(pen, now);
        return;
      }
      // The button, part way through a stroke: the stroke is dropped, and the app is told nothing.
      this.#pointer.lose();
      this.#resting.set(pen.pen, null);
      return;
    }

    // No stroke under way. With the button held the projector says the tip is down, touching or not, so it is not believed.
    const wasHeld = this.#button.held;
    const did = this.#button.take(pen, now);
    if (!this.#button.held) {
      if (!wasHeld) {
        this.#pointer.take(pen, now);
        return;
      }
      // The button has just been let go, or the pen taken away with it held.
      this.#pointer.take({ ...pen, tip: false }, now);
      if (pen.inRange) this.#resting.set(pen.pen, null);
      if (did === 'click' || did === 'long') this.#does.button(did, pen.pen);
      return;
    }
    if (did === 'drag') {
      this.#rubOut(pen, now);
      return;
    }
    this.#pointer.take({ ...pen, tip: false }, now);
    if (did === 'long') this.#does.button(did, pen.pen);
  }

  /**
   * Takes the latest from a pen that is not this window's to answer to. If it
   * is touching or has its button pressed, it must lift before it is listened
   * to here: a pen drawn in from outside the window starts nothing at its edge.
   * It has lifted only once its tip has been up for `LIFTED`, here as in
   * `take`: a button let go over this window may have been held in another.
   */
  elsewhere(pen: PenPlaced, now: number): void {
    if (this.#wentSilent === pen.pen) this.#wentSilent = null;
    if (pen.inRange && (pen.tip || pen.barrel)) this.#resting.set(pen.pen, null);
    else this.#stillResting(pen, now);
  }

  /** When `wake` next has something to do, if it will. */
  get wakeAt(): number | null {
    if (!this.#heard) return null;
    const silent = this.#heard.at + SILENT;
    const due = this.#button.dueAt;
    return due === null ? silent : Math.min(due, silent);
  }

  /** Does what the clock alone brings about: a button held long enough, and a pen gone silent. */
  wake(now: number): void {
    const holder = this.#button.heldBy;
    if (holder !== null && this.#button.due(now) === 'long') this.#does.button('long', holder);
    const heard = this.#heard;
    if (!heard || now - heard.at < SILENT) return;
    // A tip that was drawing may be a pen held still against the wall, which sends nothing and has not lifted. So it
    // is not made to lift: heard of again still down, it starts another stroke where it is, and nothing drawn after
    // the pause is lost. A button is another matter: taken up again part way through a hold, it would be a second
    // long press, or go on rubbing out.
    this.#cut(this.#erasing || !this.#pointer.pressed);
  }

  /**
   * Ends whatever a pen was in the middle of, with what was drawn, dragged or
   * rubbed out kept as far as it had got: when the pen went without saying
   * so, and when whoever owns this can no longer follow it, as when another
   * app comes to the front. Called so, the pen must lift before it does
   * anything more.
   */
  cutShort(): void {
    this.#cut(true);
  }

  /** @param lifts true if the pen must lift before it is listened to again */
  #cut(lifts: boolean): void {
    const heard = this.#heard;
    if (!heard) return;
    this.#heard = null;
    this.#button.lose();
    if (lifts) this.#resting.set(heard.pen.pen, null);
    else this.#wentSilent = heard.pen.pen;
    // Let go where it had reached, with nothing clicked: the pen was not seen to let go, rubbing out or drawing.
    this.#pointer.end();
    if (!this.#erasing) return;
    this.#erasing = false;
    this.#does.erasing(false);
  }

  /**
   * Gives up whatever the pens were in the middle of, as when the projector
   * is unplugged. A pen that was pressed or had its button held must lift
   * before it is listened to again, and so must any that had to already:
   * what is given up is not taken up again part way through a touch.
   */
  lose(): void {
    const busy = this.busy;
    if (busy !== null) this.#resting.set(busy, null);
    this.#pointer.lose();
    this.#button.lose();
    this.#heard = null;
    if (this.#erasing) {
      this.#erasing = false;
      this.#does.erasing(false);
    }
  }

  /**
   * True if the pen has yet to lift after its button was used, or after it
   * touched out of turn. The report that shows it has lifted is listened to.
   */
  #stillResting(pen: PenPlaced, now: number): boolean {
    if (!this.#resting.has(pen.pen)) return false;
    const upSince = this.#resting.get(pen.pen) ?? null;
    // A pen away from the screen has lifted.
    const lifted = !pen.inRange || (upSince !== null && now - upSince >= LIFTED);
    if (lifted) {
      this.#resting.delete(pen.pen);
      return false;
    }
    if (pen.tip || pen.barrel) this.#resting.set(pen.pen, null);
    else if (upSince === null) this.#resting.set(pen.pen, now);
    return true;
  }

  /** Starts rubbing out, from where the pen was when its button was pressed. */
  #rubOut(pen: PenPlaced, now: number): void {
    const from = this.#button.from;
    if (!from || !this.#rubsOut(this.#surface.under(from.clientX, from.clientY))) return;
    this.#erasing = true;
    this.#does.erasing(true);
    this.#pointer.take({ ...pen, ...from, tip: true }, now);
    this.#pointer.take({ ...pen, tip: true }, now);
  }

  /** Stops rubbing out, with what was rubbed out kept. */
  #rubbedOut(pen: PenPlaced, now: number): void {
    this.#pointer.take({ ...pen, tip: false }, now);
    this.#erasing = false;
    this.#does.erasing(false);
    if (pen.inRange) this.#resting.set(pen.pen, null);
  }
}
