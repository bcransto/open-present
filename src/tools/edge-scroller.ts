import { edgeScrollSpeed } from './edge-scroll';

/**
 * Scrolls the page area while a drag is held near one of its edges: down or
 * up near the bottom or the top, and across near a side. The pointer is still
 * while the page moves under it, so whoever is following the drag is told
 * after each scroll, to work out afresh where on the page the pointer now is.
 *
 * It runs only while there is somewhere to scroll to. A fitted portrait page
 * scrolls down and up and not across, a fitted landscape page fits whole and
 * never scrolls, and a zoomed page scrolls every way.
 */
export class EdgeScroller {
  readonly #viewport: HTMLElement;
  #pressed: readonly [x: number, y: number] = [0, 0];
  #at: readonly [x: number, y: number] = [0, 0];
  #scrolled: (() => void) | null = null;
  /** The frame asked for, while scrolling. */
  #frame: number | null = null;
  #lastFrame = 0;
  /** Scrolling still owed that is less than a whole pixel, across and down. */
  #owed: [x: number, y: number] = [0, 0];

  /** @param viewport the page area, which scrolls */
  constructor(viewport: HTMLElement) {
    this.#viewport = viewport;
  }

  /**
   * Begins with a press. Nothing scrolls until `pointerAt` says the drag wants it.
   *
   * @param scrolled told each time the page has been scrolled under the pointer
   */
  start(pressedX: number, pressedY: number, scrolled: () => void): void {
    this.stop();
    this.#pressed = [pressedX, pressedY];
    this.#at = this.#pressed;
    this.#scrolled = scrolled;
  }

  /**
   * Told where the pointer is each time it moves.
   *
   * @param wanted whether the drag wants the page scrolled just now
   */
  pointerAt(x: number, y: number, wanted: boolean): void {
    this.#at = [x, y];
    if (!wanted || this.#speeds().every((speed) => speed === 0)) this.#rest();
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

  /** How fast the page is to scroll across and down, by the one rule for an edge, asked of each way. */
  #speeds(): [x: number, y: number] {
    const box = this.#viewport.getBoundingClientRect();
    return [edgeScrollSpeed(this.#at[0], this.#pressed[0], box.left, box.right), edgeScrollSpeed(this.#at[1], this.#pressed[1], box.top, box.bottom)];
  }

  #rest(): void {
    if (this.#frame !== null) cancelAnimationFrame(this.#frame);
    this.#frame = null;
    this.#owed = [0, 0];
  }

  #step = (now: number): void => {
    this.#frame = null;
    // A frame's time is when the frame began, which can be a moment before the
    // pointer last moved: no time has passed then, not less than none. And a
    // frame that was long in coming, as when the window was hidden, must not
    // make the page jump.
    const seconds = Math.min(Math.max(now - this.#lastFrame, 0), 50) / 1000;
    this.#lastFrame = Math.max(now, this.#lastFrame);
    const speeds = this.#speeds();
    // The page area can change under a held pointer, as when the window is resized.
    if (speeds.every((speed) => speed === 0)) return this.#rest();
    const whole = speeds.map((speed, axis) => {
      this.#owed[axis as 0 | 1] += speed * seconds;
      const pixels = Math.trunc(this.#owed[axis as 0 | 1]);
      this.#owed[axis as 0 | 1] -= pixels;
      return pixels;
    }) as [number, number];

    const viewport = this.#viewport;
    const before = [viewport.scrollLeft, viewport.scrollTop] as const;
    if (whole[0] !== 0 || whole[1] !== 0) viewport.scrollTo(before[0] + whole[0], before[1] + whole[1]);
    const after = [viewport.scrollLeft, viewport.scrollTop] as const;
    const moved = after[0] !== before[0] || after[1] !== before[1];
    // A way that was asked to scroll and did not is at its end. With every way that is wanted at its end,
    // there is nothing more to do until the pointer moves again.
    const atEnd = (axis: 0 | 1): boolean => speeds[axis] === 0 || (whole[axis] !== 0 && after[axis] === before[axis]);
    if (atEnd(0) && atEnd(1)) return this.#rest();
    this.#frame = requestAnimationFrame(this.#step);
    if (moved) this.#scrolled?.();
  };
}
