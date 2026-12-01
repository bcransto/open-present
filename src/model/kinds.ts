import { isKnownObject } from '../format';
import type { KnownObject, LessonObject, ObjectType, Page, ShapeKind } from '../format';
import type { ObjectPatch } from './commands';
import type { Bounds, TextMeasurer } from './geometry';
import { inkBounds, inkPoint, toHundredths } from './ink';
import { shapeBounds } from './shape';

/**
 * What the editor has to be told about a kind of object. Each kind is set out
 * once, in the table below. A new kind does not compile until it is there
 * too, with every question answered.
 *
 * How a kind is checked on opening is in `format/validate`, and how it is
 * drawn is in `view/object-layer`. Each has a table like this one.
 */
interface Kind<T extends KnownObject> {
  /** What to call one in the layers panel: its own words if it has any, else what it is. */
  name(object: T): string;
  /** Where one is, as the point a drag moves. */
  position(object: T): [x: number, y: number];
  /** The change that moves one by an amount. */
  move(object: T, dx: number, dy: number): ObjectPatch;
  /** Whether one can be given a tap action, which shows or hides other objects. */
  canHaveTapAction: boolean;
  /** The rectangle one covers on its page. Only text needs anything measured. */
  bounds(object: T, page: Page, measureText: TextMeasurer): Bounds;
}

const SHAPE_NAMES: Record<ShapeKind, string> = { rect: 'Rectangle', ellipse: 'Ellipse', line: 'Line' };

/** What to call each shape a shape object can be. */
export function shapeKindName(kind: ShapeKind): string {
  return SHAPE_NAMES[kind];
}

const KINDS: { [T in ObjectType]: Kind<Extract<KnownObject, { type: T }>> } = {
  text: {
    name(object) {
      const firstLine = object.text.split('\n').find((line) => line.trim() !== '');
      return firstLine?.trim() ?? 'Text';
    },
    position: (object) => [object.x, object.y],
    move: (object, dx, dy) => ({ x: toHundredths(object.x + dx), y: toHundredths(object.y + dy) }),
    canHaveTapAction: true,
    bounds: (object, page, measureText) => ({ left: object.x, top: object.y, ...measureText(object, page.size[0]) }),
  },
  shape: {
    name: (object) => object.label?.trim() || SHAPE_NAMES[object.shape],
    position: (object) => [object.x, object.y],
    move: (object, dx, dy) => ({ x: toHundredths(object.x + dx), y: toHundredths(object.y + dy) }),
    canHaveTapAction: true,
    // Where the shape is, without the half of its outline that lies outside that.
    bounds: (object) => shapeBounds(object),
  },
  ink: {
    name: () => 'Ink',
    // A stroke has no corner of its own, so it is the top-left of its points.
    position(object) {
      const bounds = inkBounds(object.points, 0);
      return [bounds.left, bounds.top];
    },
    move: (object, dx, dy) => ({ points: object.points.map(([x, y, pressure]) => inkPoint(x + dx, y + dy, pressure)) }),
    canHaveTapAction: false,
    bounds: (object) => inkBounds(object.points, object.width),
  },
};

/** What the table says about this object's own kind. */
function kindOf<T extends KnownObject>(object: T): Kind<T> {
  // The table is keyed by type, so the entry found is the one for this object.
  return KINDS[object.type] as unknown as Kind<T>;
}

/** What to call an object in the layers panel: its own words if it has any, else what it is. */
export function objectName(object: LessonObject): string {
  if (isKnownObject(object)) return kindOf(object).name(object);
  // A type from a newer build. Name it by its type, so it is not a mystery row.
  return object.type.charAt(0).toUpperCase() + object.type.slice(1);
}

/** The kind of object, for the icon beside its name. `other` is a kind from a newer build. */
export type ObjectKind = ObjectType | 'other';

export function objectKind(object: LessonObject): ObjectKind {
  return isKnownObject(object) ? object.type : 'other';
}

/**
 * Where an object is, as the point a drag moves: a text box's or shape's own
 * x and y, or the top-left of a stroke of ink. `null` for a kind of object
 * from a newer build, which has no place this one knows how to change.
 */
export function positionOf(object: LessonObject): [x: number, y: number] | null {
  return isKnownObject(object) ? kindOf(object).position(object) : null;
}

/** The change that moves an object by an amount, or `null` if it cannot be moved. */
export function movePatch(object: LessonObject, dx: number, dy: number): ObjectPatch | null {
  return isKnownObject(object) ? kindOf(object).move(object, dx, dy) : null;
}

/** True if the object can be given a tap action. Ink cannot: it is drawn, not pressed. */
export function canHaveTapAction(object: LessonObject): boolean {
  return isKnownObject(object) ? kindOf(object).canHaveTapAction : true;
}

/**
 * The rectangle an object covers on its page, in points, or `null` for a kind
 * of object from a newer build. It is worked out from the lesson alone, but
 * for the size of text, which has to be measured.
 */
export function boundsOf(object: LessonObject, page: Page, measureText: TextMeasurer): Bounds | null {
  return isKnownObject(object) ? kindOf(object).bounds(object, page, measureText) : null;
}
