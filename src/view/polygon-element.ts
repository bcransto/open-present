import type { Corner } from '../format';
import { isInvisiblePolygon, polygonBounds, toHundredths } from '../model';
import type { Paint } from '../model';
import { createObjectElement } from './object-element';

const SVG = 'http://www.w3.org/2000/svg';

/** Everything that decides how a polygon looks. */
export interface PolygonLook extends Paint {
  points: readonly Corner[];
}

/**
 * Makes the element for a polygon, to be placed in the page surface:
 *
 *   div.op-polygon                 covers the box around the polygon's corners, and takes no clicks itself
 *   └── svg                        the drawing, in PDF points from the div's corner
 *       └── .op-polygon-outline    what is seen, and what a click lands on
 *
 * Only the drawn polygon takes clicks, as with a shape, so the empty parts of
 * the box around it do not.
 */
export function createPolygonElement(): HTMLDivElement {
  const element = createObjectElement('op-polygon');

  // The drawing overflows this one-point svg, as a shape's does.
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('width', '1');
  svg.setAttribute('height', '1');
  svg.setAttribute('aria-hidden', 'true');

  const outline = document.createElementNS(SVG, 'polygon');
  outline.setAttribute('class', 'op-polygon-outline');
  svg.append(outline);

  element.append(svg);
  return element;
}

/** Positions and draws a polygon element. Saved polygons and the one being drawn both go through here. */
export function stylePolygon(element: HTMLElement, look: PolygonLook): void {
  const bounds = polygonBounds(look.points);
  element.style.left = `${bounds.left}px`;
  element.style.top = `${bounds.top}px`;
  element.style.width = `${bounds.width}px`;
  element.style.height = `${bounds.height}px`;
  element.classList.toggle('is-invisible', isInvisiblePolygon(look));

  const outline = element.querySelector<SVGElement>('.op-polygon-outline')!;
  // In the div's own terms, with the stray digits a subtraction leaves taken off.
  const corners = look.points.map(([x, y]) => `${toHundredths(x - bounds.left)},${toHundredths(y - bounds.top)}`);
  outline.setAttribute('points', corners.join(' '));
  outline.setAttribute('fill', look.fill ?? 'none');
  outline.setAttribute('stroke', look.stroke ?? 'none');
  outline.setAttribute('stroke-width', String(look.strokeWidth));
}
