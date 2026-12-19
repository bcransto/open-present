import type { InkObject, InkPoint } from '../format';
import { inkBounds, inkPath } from '../model';
import { createObjectElement } from './object-element';

const SVG = 'http://www.w3.org/2000/svg';

/** What decides how a stroke is drawn. */
export interface InkLook {
  color: string;
  width: number;
  points: InkPoint[];
}

/**
 * Working out a stroke's outline takes a moment, and a page can hold
 * thousands. What a path was last drawn from is kept with it, and the path is
 * only touched again where that differs: its outline when the stroke's list
 * of points is replaced by another or its width changes, its colour when that
 * changes.
 *
 * That is right for ink in the lesson, where a stroke is never altered, only
 * replaced. It is wrong for the stroke being drawn, whose one list of points
 * grows as the pen moves, so `showDrawing` does not use this. Nor is a
 * stroke that is shown part rubbed out drawn from its own points: `drawInkLeft`
 * forgets what its path was drawn from, so that it is drawn afresh after.
 */
const drawn = new WeakMap<SVGPathElement, InkLook>();

/** Draws a stroke in its path, or leaves the path as it is if that is what it was last drawn from. */
export function drawInk(path: SVGPathElement, look: InkLook): void {
  const last = drawn.get(path);
  const sameOutline = last?.points === look.points && last.width === look.width;
  const sameColour = last?.color === look.color;
  if (sameOutline && sameColour) return;
  if (!sameOutline) path.setAttribute('d', inkPath(look.points, look.width));
  if (!sameColour) path.setAttribute('fill', look.color);
  drawn.set(path, { points: look.points, width: look.width, color: look.color });
}

/**
 * Draws in a stroke's path only what is left of it, while it is being rubbed
 * out: the runs of points either side of what the eraser has taken. They are
 * one path, so where two of them lie over each other a see-through colour is
 * no darker, as it was not in the stroke.
 */
export function drawInkLeft(path: SVGPathElement, width: number, left: ReadonlyArray<readonly InkPoint[]>): void {
  path.setAttribute('d', left.map((run) => inkPath(run, width)).join(' '));
  drawn.delete(path);
}

function createSvg(): SVGSVGElement {
  // The drawing overflows this one-point svg, so nothing has to be resized as ink is added.
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('width', '1');
  svg.setAttribute('height', '1');
  svg.setAttribute('aria-hidden', 'true');
  return svg;
}

/**
 * Makes the element for a stroke of permanent ink, which is drawn like any
 * other object:
 *
 *   div.op-ink     covers the stroke's bounds, and takes no clicks itself
 *   └── svg        placed so that its paths are in page coordinates
 *       └── path   the stroke, which is what a click selects
 */
export function createInkElement(): HTMLDivElement {
  const element = createObjectElement('op-ink');
  const svg = createSvg();
  svg.append(document.createElementNS(SVG, 'path'));
  element.append(svg);
  return element;
}

/** Positions and draws a stroke of permanent ink. */
export function styleInk(element: HTMLElement, look: InkLook): void {
  const bounds = inkBounds(look.points, look.width);
  element.style.left = `${bounds.left}px`;
  element.style.top = `${bounds.top}px`;
  element.style.width = `${bounds.width}px`;
  element.style.height = `${bounds.height}px`;

  const svg = element.querySelector('svg')!;
  svg.style.left = `${-bounds.left}px`;
  svg.style.top = `${-bounds.top}px`;
  drawInk(svg.querySelector('path')!, look);
}

/**
 * The class ink of the page in view: one svg above every object, with a path
 * for each stroke, and nothing else. A page can hold thousands of strokes of
 * class ink, and an element of its own for each, as permanent ink has, makes
 * everything done on the page slower. So although each stroke is an object
 * on the class layer, it is drawn here and not with the other objects, and it
 * never takes a click.
 *
 * That was measured, on 5 December 2026, while teaching on a page of 2,000
 * strokes. With an element for each stroke, a tap on a button kept the
 * browser busy for 16 thousandths of a second and each move of the pen for 9.
 * Drawn here, 3 and 5. On a processor four times slower, 76 and 52 against
 * 15 and 20, where 17 is the most that cannot be seen.
 *
 * Being above every object, it is also above a shape drawn in class after it.
 *
 * It also shows the stroke being drawn, whichever kind of ink that will be.
 */
export class InkLayer {
  readonly #svg: SVGSVGElement;
  readonly #paths = new Map<string, SVGPathElement>();
  #drawing: SVGPathElement | null = null;

  constructor(surface: HTMLElement) {
    this.#svg = createSvg();
    this.#svg.classList.add('op-class-ink');
    surface.append(this.#svg);
  }

  /** @param strokes the class ink, bottom first */
  render(strokes: readonly InkObject[]): void {
    const wanted = new Set(strokes.map((stroke) => stroke.id));
    for (const [id, path] of this.#paths) {
      if (wanted.has(id)) continue;
      path.remove();
      this.#paths.delete(id);
    }

    // Paths are kept in the order the strokes were drawn, so a later stroke
    // covers an earlier one. A path already in its place is left there: on a
    // page full of ink, putting every one back after each stroke is what
    // makes the pen fall behind.
    let inPlace = this.#svg.firstElementChild;
    for (const stroke of strokes) {
      let path = this.#paths.get(stroke.id);
      if (!path) {
        path = document.createElementNS(SVG, 'path');
        path.dataset.strokeId = stroke.id;
        this.#paths.set(stroke.id, path);
      }
      drawInk(path, stroke);
      if (path === inPlace) inPlace = inPlace.nextElementSibling;
      // A new stroke lands here, before the next one in place: at the end, that is the stroke being drawn.
      else this.#svg.insertBefore(path, inPlace);
    }
  }

  /** Shows the stroke being drawn, or takes it away when given `null`. */
  showDrawing(look: InkLook | null): void {
    if (!look) {
      this.#drawing?.remove();
      this.#drawing = null;
      return;
    }
    if (!this.#drawing) {
      this.#drawing = document.createElementNS(SVG, 'path');
      this.#drawing.setAttribute('class', 'op-ink-drawing');
      this.#svg.append(this.#drawing);
    }
    // Worked out afresh every time: the points are the same list as last
    // time, with more in it.
    this.#drawing.setAttribute('d', inkPath(look.points, look.width));
    this.#drawing.setAttribute('fill', look.color);
  }

  /** The path drawn for a stroke of class ink, if it is on the page in view. */
  pathFor(id: string): SVGPathElement | undefined {
    return this.#paths.get(id);
  }

  clear(): void {
    for (const path of this.#paths.values()) path.remove();
    this.#paths.clear();
    this.showDrawing(null);
  }
}
