import type { ShapeKind, ShapeObject } from '../format';
import type { Bounds } from './geometry';

/** A fill and an outline: what a shape and a polygon are painted with. */
export interface Paint {
  /** `null` for no fill. */
  fill: string | null;
  /** `null` for no outline. */
  stroke: string | null;
  strokeWidth: number;
}

/** What a shape looks like, apart from where it is and its label. */
export interface ShapeStyle extends Paint {
  shape: ShapeKind;
}

export const DEFAULT_SHAPE_STYLE: Readonly<ShapeStyle> = {
  shape: 'rect',
  fill: '#d6ecf3',
  stroke: '#0b6e8f',
  strokeWidth: 1.5,
};

/** The size of a shape's label, in points. The format has no field for it. */
export const SHAPE_LABEL_FONT_SIZE = 14;

/** A shape drawn smaller than this in both directions is taken for a slip, in points. */
const SMALLEST_DRAG = 3;

/** A place and size in the format's terms. For a line, the start point and the offset to its end. */
export interface ShapeBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function shapeStyleOf(object: ShapeObject): ShapeStyle {
  const { shape, fill, stroke, strokeWidth } = object;
  return { shape, fill, stroke, strokeWidth };
}

/** Keeps a point within the page. */
export function clampToPage(
  point: readonly [number, number],
  pageSize: readonly [number, number],
): [x: number, y: number] {
  return [Math.min(Math.max(point[0], 0), pageSize[0]), Math.min(Math.max(point[1], 0), pageSize[1])];
}

/**
 * The shape a drag makes, from where it started to where it is now.
 *
 * @param constrain what holding Shift does: a rectangle becomes a square, an
 *   ellipse a circle, and a line snaps to the nearest 45 degrees
 */
export function shapeFromDrag(
  kind: ShapeKind,
  start: readonly [number, number],
  end: readonly [number, number],
  constrain = false,
): ShapeBox {
  let dx = end[0] - start[0];
  let dy = end[1] - start[1];

  if (constrain && kind === 'line') {
    const length = Math.hypot(dx, dy);
    const step = Math.PI / 4;
    const angle = Math.round(Math.atan2(dy, dx) / step) * step;
    // Rounded to a hundredth of a point, so a level line has a height of exactly 0.
    dx = Math.round(Math.cos(angle) * length * 100) / 100;
    dy = Math.round(Math.sin(angle) * length * 100) / 100;
  } else if (constrain) {
    const side = Math.max(Math.abs(dx), Math.abs(dy));
    dx = (dx < 0 ? -1 : 1) * side;
    dy = (dy < 0 ? -1 : 1) * side;
  }

  // A line keeps its direction. A rectangle or ellipse is the box between the two corners.
  if (kind === 'line') return { x: start[0], y: start[1], width: dx, height: dy };
  return { x: Math.min(start[0], start[0] + dx), y: Math.min(start[1], start[1] + dy), width: Math.abs(dx), height: Math.abs(dy) };
}

/** True for a drag so short it was probably a click that slipped. */
export function isTooSmallToDraw(box: ShapeBox): boolean {
  return Math.abs(box.width) < SMALLEST_DRAG && Math.abs(box.height) < SMALLEST_DRAG;
}

/** The rectangle a shape covers. A line that runs up or to the left starts at its far end. */
export function shapeBounds(box: ShapeBox): Bounds {
  return {
    left: Math.min(box.x, box.x + box.width),
    top: Math.min(box.y, box.y + box.height),
    width: Math.abs(box.width),
    height: Math.abs(box.height),
  };
}

/** True if an outline can be seen: it has a colour and some width. */
export function isOutlined(paint: Pick<Paint, 'stroke' | 'strokeWidth'>): boolean {
  return paint.stroke !== null && paint.strokeWidth > 0;
}

/** True for a shape with nothing to see: no fill, no outline and no label. It can still be a tap target. */
export function isInvisibleShape(shape: Pick<ShapeObject, 'fill' | 'stroke' | 'strokeWidth' | 'label' | 'shape'>): boolean {
  const outlined = isOutlined(shape);
  const filled = shape.fill !== null && shape.shape !== 'line';
  const labelled = (shape.label ?? '') !== '' && shape.shape !== 'line';
  return !outlined && !filled && !labelled;
}

/** A label colour that can be read on a fill: white on a dark one, dark ink otherwise. */
export function labelColourOn(fill: string | null): string {
  if (!fill) return '#1c2530';
  const channel = (offset: number): number => {
    const value = parseInt(fill.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  return luminance < 0.4 ? '#ffffff' : '#1c2530';
}
