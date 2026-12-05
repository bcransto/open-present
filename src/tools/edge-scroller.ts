import { edgeScrollSpeed } from './edge-scroll';

/**
 * Scrolls the page area while a drag is held near its top or bottom edge.
 * The pointer is still while the page moves under it, so whoever is following
 * the drag is told after each scroll, to work out afresh where on the page the
 * pointer now is.
 *
 * It runs only while there is somewhere to scroll to. A landscape page fits
 * whole, and never scrolls.
 */
export class EdgeScroller {
  readonly #viewport: HTMLElement;
  #pressedY = 0;
  #y = 0;
  #scrolled: (() => void) | null = null;
  /** The frame asked for, while scrolling. */
  #frame: number | null = null;
  #lastFrame = 0;
  /** Scrolling still owed that is less than a whole pixel. */
  #owed = 0;

  /** @param viewport the page area, which scrolls */
  constructor(viewport: HTMLElement) {
    this.#viewport = viewport;
  }

  /**
   * Begins with a press. Nothing scrolls until `pointerAt` says the drag wants it.
   *
   * @param scrolled told each time the page has been scrolled under the pointer
   */
  start(pressedY: number, scrolled: () => void): void {
    this.stop();
    this.#pressedY = pressedY;
    this.#y = pressedY;
    this.#scrolled = scrolled;
  }

  /**
   * Told where the pointer is each time it moves.
   *
   * @param wanted whether the drag wants the page scrolled just now
   */
  pointerAt(y: number, wanted: boolean): void {
    this.#y = y;
    if (!wanted || this.#speed() === 0) this.#rest();
    else if (this.#frame === null) {
      this.#lastFrame = performance.now();
      this.#frame = requestAnimationFrame(this.#step);
    }
  }

  /** Ends with the drag. The page stays wherever it has been scrolled to. */
  stop(): void {
    this.#rest();
    this.#scrolled = null;
  }

  #speed(): number {
    const box = this.#viewport.getBoundingClientRect();
    return edgeScrollSpeed(this.#y, this.#pressedY, box.top, box.bottom);
  }

  #rest(): void {
    if (this.#frame !== null) cancelAnimationFrame(this.#frame);
    this.#frame = null;
    this.#owed = 0;
  }

  #step = (now: number): void => {
    this.#frame = null;
    // A frame's time is when the frame began, which can be a moment before the
    // pointer last moved: no time has passed then, not less than none. And a
    // frame that was long in coming, as when the window was hidden, must not
    // make the page jump.
    const seconds = Math.min(Math.max(now - this.#lastFrame, 0), 50) / 1000;
    this.#lastFrame = Math.max(now, this.#lastFrame);
    const speed = this.#speed();
    // The page area can change under a held pointer, as when the window is resized.
    if (speed === 0) return this.#rest();
    this.#owed += speed * seconds;
    const whole = Math.trunc(this.#owed);
    this.#owed -= whole;

    const before = this.#viewport.scrollTop;
    if (whole !== 0) this.#viewport.scrollTop = before + whole;
    const moved = this.#viewport.scrollTop !== before;
    // At the end of the page there is nothing more to do until the pointer moves again.
    if (whole !== 0 && !moved) return this.#rest();
    this.#frame = requestAnimationFrame(this.#step);
    if (moved) this.#scrolled?.();
  };
}
