import type { ShapeKind } from '../format';
import { SHAPE_LABEL_FONT_SIZE, isInvisibleShape, labelColourOn, shapeBounds } from '../model';
import type { ShapeBox, ShapeStyle } from '../model';
import { createObjectElement } from './object-element';

const SVG = 'http://www.w3.org/2000/svg';

/** Everything that decides how a shape looks. */
export interface ShapeLook extends ShapeBox, ShapeStyle {
  label?: string;
}

/**
 * Makes the element for a shape, to be placed in the page surface:
 *
 *   div.op-shape          covers the shape's bounds, and takes no clicks itself
 *   ├── svg               the drawing, in PDF points from the div's corner
 *   │   ├── .op-shape-outline   what is seen
 *   │   └── .op-shape-hit       lines only: a wide unseen stroke, easy to grab
 *   └── div.op-shape-label
 *
 * Only the drawn shape takes clicks, so the empty corners around an ellipse
 * do not.
 */
export function createShapeElement(): HTMLDivElement {
  const element = createObjectElement('op-shape');

  // The drawing overflows this one-point svg. An svg with no width or height,
  // which a level line would need, is not drawn at all.
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('width', '1');
  svg.setAttribute('height', '1');
  svg.setAttribute('aria-hidden', 'true');

  const label = document.createElement('div');
  label.className = 'op-shape-label';

  element.append(svg, label);
  return element;
}

/** Positions and draws a shape element. Saved shapes and the one being drawn both go through here. */
export function styleShape(element: HTMLElement, look: ShapeLook): void {
  const bounds = shapeBounds(look);
  element.style.left = `${bounds.left}px`;
  element.style.top = `${bounds.top}px`;
  element.style.width = `${bounds.width}px`;
  element.style.height = `${bounds.height}px`;
  element.classList.toggle('is-invisible', isInvisibleShape(look));

  const svg = element.querySelector('svg')!;
  if (svg.dataset.kind !== look.shape) rebuild(svg, look.shape);
  const outline = svg.querySelector<SVGElement>('.op-shape-outline')!;

  switch (look.shape) {
    case 'rect':
      setAll(outline, { x: 0, y: 0, width: bounds.width, height: bounds.height });
      break;
    case 'ellipse':
      setAll(outline, { cx: bounds.width / 2, cy: bounds.height / 2, rx: bounds.width / 2, ry: bounds.height / 2 });
      break;
    case 'line': {
      // In the div's own terms, the line starts at whichever corner it was drawn from.
      const ends = {
        x1: look.x - bounds.left,
        y1: look.y - bounds.top,
        x2: look.x + look.width - bounds.left,
        y2: look.y + look.height - bounds.top,
      };
      setAll(outline, ends);
      setAll(svg.querySelector<SVGElement>('.op-shape-hit')!, ends);
      break;
    }
    default:
      // A new shape does not compile until it is drawn here.
      look.shape satisfies never;
  }

  outline.setAttribute('fill', look.shape === 'line' ? 'none' : (look.fill ?? 'none'));
  outline.setAttribute('stroke', look.stroke ?? 'none');
  outline.setAttribute('stroke-width', String(look.strokeWidth));

  const label = element.querySelector<HTMLElement>('.op-shape-label')!;
  const text = look.shape === 'line' ? '' : (look.label ?? '');
  if (label.textContent !== text) label.textContent = text;
  label.style.fontSize = `${SHAPE_LABEL_FONT_SIZE}px`;
  label.style.color = labelColourOn(look.fill);
}

/** The SVG element that draws each shape. */
const OUTLINE_TAG: Record<ShapeKind, 'rect' | 'ellipse' | 'line'> = { rect: 'rect', ellipse: 'ellipse', line: 'line' };

function rebuild(svg: SVGSVGElement, kind: ShapeKind): void {
  svg.replaceChildren();
  svg.dataset.kind = kind;

  const outline = document.createElementNS(SVG, OUTLINE_TAG[kind]);
  outline.setAttribute('class', 'op-shape-outline');
  svg.append(outline);

  if (kind === 'line') {
    const hit = document.createElementNS(SVG, 'line');
    hit.setAttribute('class', 'op-shape-hit');
    svg.append(hit);
  }
}

function setAll(element: SVGElement, attributes: Record<string, number>): void {
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
}
