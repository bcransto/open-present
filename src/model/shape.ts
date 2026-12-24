import type { ShapeKind, ShapeObject } from '../format';
import { A_PICKED_COLOUR, isPickedColour } from './colour';
import { clampWithin } from './geometry';
import type { Bounds } from './geometry';
import { saved } from './hundredths';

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

/** The fill and outline a new shape or polygon has until another is chosen. */
export const DEFAULT_PAINT: Readonly<Paint> = {
  fill: '#d6ecf3',
  stroke: '#0b6e8f',
  strokeWidth: 1.5,
};

/** The widest an outline can be made, in points. A lesson file can hold a wider one. */
export const WIDEST_OUTLINE = 40;
/** The narrowest an outline can be made, in points: nothing, which is no outline to see. */
export const NARROWEST_OUTLINE = 0;
/** An outline is made as wide as a number of these, in points: on the halves of a point. */
export const OUTLINE_WIDTH_STEP = 0.5;

/**
 * The width a typed number makes an outline: on the halves of a point, from
 * nothing, which is no outline to see, to the widest it can be made. The
 * width field asks here, so this is every width the app gives.
 */
export function outlineWidthFrom(typed: number): number {
  return Math.min(WIDEST_OUTLINE, Math.max(NARROWEST_OUTLINE, Math.round(typed / OUTLINE_WIDTH_STEP) * OUTLINE_WIDTH_STEP));
}

/**
 * Why a fill and an outline are not what the shape controls give, in words
 * for whoever asked for them, or `null` if they are. A fill and an outline
 * are each a colour a colour control gives, or none.
 *
 * Only what is given is looked at, so that a change to one thing is not
 * refused for another that the shape already has. And this is for a look
 * being made or changed: a lesson that was saved with more than the controls
 * give is opened, worked on and saved as it is.
 */
export function paintRefused(given: Readonly<Partial<Record<keyof Paint, unknown>>>): string | null {
  for (const name of ['fill', 'stroke'] as const) {
    if (name in given && !(given[name] === null || isPickedColour(given[name]))) return `${name} must be ${A_PICKED_COLOUR}, or null for none.`;
  }
  const { strokeWidth } = given;
  if ('strokeWidth' in given && !(typeof strokeWidth === 'number' && outlineWidthFrom(strokeWidth) === strokeWidth)) {
    return `strokeWidth must be from ${NARROWEST_OUTLINE} to ${WIDEST_OUTLINE} in halves of a point, which are the widths the app makes an outline.`;
  }
  return null;
}

export const DEFAULT_SHAPE_STYLE: Readonly<ShapeStyle> = { shape: 'rect', ...DEFAULT_PAINT };

/**
 * Why a label is not what the label field gives, in words for whoever asked
 * for it, or `null` if it is. The field is one line, and Chrome takes the
 * line breaks out of anything put in it, so a label never has one. A lesson
 * saved with one keeps it.
 */
export function labelRefused(label: string): string | null {
  return /[\r\n]/.test(label) ? 'label must be on one line: the app gives a label no line break.' : null;
}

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

/** Keeps a point within the page. */
export function clampToPage(
  point: readonly [number, number],
  pageSize: readonly [number, number],
): [x: number, y: number] {
  return [Math.min(Math.max(point[0], 0), pageSize[0]), Math.min(Math.max(point[1], 0), pageSize[1])];
}

/**
 * How much of a line is within a rectangle, from where the line starts: all
 * of it, which is 1, or as far as the first edge it meets on its way out.
 *
 * @param from where the line starts, which is within the rectangle
 * @param by how far it runs across and down
 */
export function shareWithin(from: readonly [number, number], by: readonly [number, number], room: Bounds): number {
  const near = [room.left, room.top] as const;
  const far = [room.left + room.width, room.top + room.height] as const;
  let share = 1;
  for (const axis of [0, 1] as const) {
    if (from[axis] + by[axis] > far[axis]) share = Math.min(share, (far[axis] - from[axis]) / by[axis]);
    if (from[axis] + by[axis] < near[axis]) share = Math.min(share, (from[axis] - near[axis]) / -by[axis]);
  }
  return Math.max(0, share);
}

/**
 * The shape a drag makes, from where it started to where it is now.
 *
 * Both ends of the drag are put on the hundredths of a point first, and the
 * shape is made between them. So its far edge, or a line's far end, is where
 * the drag ended, and what Shift holds it to is exact: a square's two sides
 * are one number, and a level line runs exactly nothing down.
 *
 * @param constrain what holding Shift does: a rectangle becomes a square, an
 *   ellipse a circle, and a line snaps to the nearest 45 degrees
 * @param room what there is to draw in, which `roomToDraw` says: the part of
 *   the page that shows, or while preparing the page and the grey round it. Both
 *   ends of the drag are within it already. What Shift makes of them could
 *   run on out of it: a square on the longer side, a line turned to its
 *   nearest 45 degrees. Given room, the square is no bigger than there is
 *   room for from where the drag started, and the line stops where it would
 *   leave, without turning.
 */
export function shapeFromDrag(
  kind: ShapeKind,
  start: readonly [number, number],
  end: readonly [number, number],
  constrain = false,
  room?: Bounds,
): ShapeBox {
  const from = [saved(start[0]), saved(start[1])] as const;
  let dx = saved(end[0]) - from[0];
  let dy = saved(end[1]) - from[1];

  if (constrain && kind === 'line') {
    const length = Math.hypot(dx, dy);
    const step = Math.PI / 4;
    const angle = Math.round(Math.atan2(dy, dx) / step) * step;
    // On the hundredths before the room is asked about: a level line's height is not quite nothing, and would count as leaving a room it runs along the limit of.
    dx = saved(Math.cos(angle) * length);
    dy = saved(Math.sin(angle) * length);
    const share = room ? shareWithin(from, [dx, dy], room) : 1;
    dx *= share;
    dy *= share;
  } else if (constrain) {
    const across = room ? Math.max(0, dx < 0 ? from[0] - room.left : room.left + room.width - from[0]) : Infinity;
    const down = room ? Math.max(0, dy < 0 ? from[1] - room.top : room.top + room.height - from[1]) : Infinity;
    const side = Math.min(Math.max(Math.abs(dx), Math.abs(dy)), across, down);
    dx = (dx < 0 ? -1 : 1) * side;
    dy = (dy < 0 ? -1 : 1) * side;
  }
  // Two places on the hundredths are a whole number of hundredths apart, but for the stray digits the sum leaves.
  dx = saved(dx);
  dy = saved(dy);

  // A line keeps its direction. A rectangle or ellipse is the box between the two corners.
  if (kind === 'line') return { x: from[0], y: from[1], width: dx, height: dy };
  return { x: saved(Math.min(from[0], from[0] + dx)), y: saved(Math.min(from[1], from[1] + dy)), width: Math.abs(dx), height: Math.abs(dy) };
}

/**
 * The part of a shape's box that is in some room: what a drag from one of
 * its corners to the other draws there, which goes no further than there is
 * room. A box that is all in the room is itself.
 */
export function boxWithin(box: ShapeBox, room: Bounds): ShapeBox {
  const far = [box.x + box.width, box.y + box.height] as const;
  const [x, y] = clampWithin([box.x, box.y], room);
  const [farX, farY] = clampWithin(far, room);
  if (x === box.x && y === box.y && farX === far[0] && farY === far[1]) return box;
  return { x, y, width: farX - x, height: farY - y };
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
