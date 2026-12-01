import type { ClassInkStroke, InkPoint } from '../format';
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
 * hundreds. The outline is kept with its path and only worked out again when
 * the stroke's list of points is replaced by another, or its width changes.
 *
 * That is right for ink in the lesson, where a stroke is never altered, only
 * replaced. It is wrong for the stroke being drawn, whose one list of points
 * grows as the pen moves, so `showDrawing` does not use this.
 */
const drawn = new WeakMap<SVGPathElement, { points: InkPoint[]; width: number }>();

function drawStroke(path: SVGPathElement, look: InkLook): void {
  const last = drawn.get(path);
  if (last?.points !== look.points || last.width !== look.width) {
    path.setAttribute('d', inkPath(look.points, look.width));
    drawn.set(path, { points: look.points, width: look.width });
  }
  path.setAttribute('fill', look.color);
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
 * Makes the element for a stroke of permanent ink, which is an object like
 * any other:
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
  drawStroke(svg.querySelector('path')!, look);
}

/**
 * The class ink of the page in view: one svg above every object, with a path
 * for each stroke. Class ink is not an object, and it never takes a click.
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

  render(strokes: readonly ClassInkStroke[]): void {
    const seen = new Set<string>();
    for (const stroke of strokes) {
      seen.add(stroke.id);
      let path = this.#paths.get(stroke.id);
      if (!path) {
        path = document.createElementNS(SVG, 'path');
        path.dataset.strokeId = stroke.id;
        this.#paths.set(stroke.id, path);
      }
      drawStroke(path, stroke);
      // In the order they were drawn, so a later stroke covers an earlier one.
      this.#svg.insertBefore(path, this.#drawing);
    }
    for (const [id, path] of this.#paths) {
      if (seen.has(id)) continue;
      path.remove();
      this.#paths.delete(id);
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
