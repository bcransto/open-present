import { isKnownObject } from '../format';
import type { Crop, ImageObject, KnownObject, LessonObject, ObjectType, Page, ShapeKind, ShapeObject, TextObject, Turned } from '../format';
import type { Axis } from './arrange';
import type { ObjectPatch } from './commands';
import { boundsAround, cornersTouch, overlaps, turnedAbout, turnedCorners } from './geometry';
import type { Bounds, Point, TextMeasurer } from './geometry';
import { saved, toHundredths } from './hundredths';
import { inkBounds, inkPoint } from './ink';
import { corner, fittedCorners, insidePolygon, polygonBounds, polygonFrame } from './polygon';
import { shapeBounds } from './shape';
import type { Paint } from './shape';
import { textHold } from './text-hold';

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
  /**
   * For a kind that a drag while teaching picks up, to move it for the class: the point one is taken hold of
   * by, before it is turned. It is well inside what a press takes of it, so a press there takes it: the middle
   * of what it is picked up by, for a kind that is drawn there. See `gripOf`. `null` for a kind that is not
   * picked up while teaching.
   *
   * @param hold the part of its box it is picked up by, as `held` gives it
   */
  gripInClass: ((object: T, hold: Bounds) => Point) | null;
  /**
   * The fill and outline one is painted with, for a kind that has them, which
   * the Shape controls then set. `null` for a kind that is not painted so.
   */
  paint(object: T): Paint | null;
  /**
   * One's own box on its page: the rectangle it covers before it is turned.
   * Only text needs anything measured.
   */
  box(object: T, page: Page, measureText: TextMeasurer): Bounds;
  /**
   * One's own box, and with it the part of that box it is picked up by,
   * before it is turned: what a press has to land in, and what a box dragged
   * on the page has to touch. For most kinds that part is the whole box, and
   * what is drawn in the box narrows a press further, as an ellipse leaves
   * its corners out. A text box is wide and mostly empty, so it is held only
   * where its words are. The two are given together because both come from
   * the one measuring of a text box, which is laid out to be measured.
   */
  held(object: T, page: Page, measureText: TextMeasurer): Held;
  /**
   * How far one's box is turned, in degrees clockwise: its saved angle. 0 for
   * a kind that keeps none, because it is turned by moving its points, which
   * then say where it is.
   */
  rotation(object: T): number;
  /**
   * The point of its own box that one is turned about, and so the one point
   * of it that a turn never moves: `corner` for the box's top-left, which is
   * where the object is said to be, or `middle` for the middle of the box.
   */
  pivot: 'corner' | 'middle';
  /** The numbers that place and size one, or `null` if it has none. */
  frame(object: T): Frame | null;
  /**
   * The change that fits one to a box: to all of those numbers, or to the
   * ones given. `null` if this kind does not have one of them. However the
   * box was arrived at, by typing a number or dragging a handle, this is the
   * one place that says what it does to an object, and how small one can be.
   *
   * The place given is where the top-left corner of the box is to be drawn.
   * For a kind turned about that corner it is the corner. A kind turned
   * about its middle works out where its box has to be for the corner to be
   * drawn there.
   */
  fit(object: T, to: FrameChange): ObjectPatch | null;
  /** How one is resized by dragging, or `null` if it is not. */
  resizing(object: T): Resizing | null;
  /**
   * For a kind that is a line between two points and has no box to speak of,
   * those two points, start first: the handle it is turned by stands off the
   * line itself. `null` for a kind with a box, whose handle stands off the
   * top edge of that.
   */
  spine(object: T): [Point, Point] | null;
  /**
   * The angle one shows, as a number a person can type, in degrees clockwise:
   * its saved angle, or the way a line runs. `null` for a kind that has no
   * angle to show, because nothing about how it was turned is kept.
   */
  angle(object: T): number | null;
  /**
   * The change that turns one by an amount, in degrees clockwise, about its
   * own middle, which is given. A kind with a saved angle adds to it, and if
   * it is turned about its corner, moves that corner round its middle. A kind
   * with no saved angle moves its points round its middle, and is left at
   * the angle it showed and the amount.
   */
  turn(object: T, degrees: number, middle: Point): ObjectPatch;
  /**
   * The change that leaves one showing an angle, in degrees clockwise, turned
   * about its own middle, which is given. A kind with a saved angle is turned
   * by however far that is from the angle it has. A kind with none has its
   * points put on that angle, whatever angle it showed: so a line that is
   * told to be level is exactly level, and not as near as the angle it showed
   * could say.
   */
  face(object: T, angle: number, middle: Point): ObjectPatch;
  /**
   * The change that flips one as it is seen on the page, about its middle:
   * `horizontal` for left to right, `vertical` for top to bottom. `null` for
   * a kind that is not flipped: one whose mirror image is itself, or is not wanted.
   * A kind that is its points has them mirrored. A picture, which has none,
   * saves that it is drawn mirrored.
   */
  flip(object: T, across: Axis): ObjectPatch | null;
}

/**
 * How an object is resized by dragging, and the least it can be made that way.
 *
 * `box`: by the corners and sides of its box, each side no nearer the one
 * opposite than `smallest` points. `corners`: by the corners of its box
 * alone, as a picture is, which a side could only squash. `width`: by its
 * left and right sides alone, as a text box is, whose height follows from its
 * words. `height`: by its top and bottom sides alone, as a polygon with no
 * width is. `ends`: by its two ends, as a line is, which can go anywhere.
 *
 * What is resized by its corners keeps its proportions unless Shift is held.
 * Anything else keeps them only while it is: see `keepsProportions`.
 */
export type Resizing = { by: 'box' | 'corners' | 'width' | 'height'; smallest: number } | { by: 'ends' };

/**
 * Where an object is and how big, as numbers a person can type. For a
 * rectangle or an ellipse they are its box. For a polygon they are the box
 * around its corners. The place of a turned object is where the top-left
 * corner of its box is drawn. For a line they are its two ends:
 * where it starts, and how far across and down its end is from there, which
 * can be less than nothing. `height` is `null` for a kind whose height
 * follows from something else, as a text box's does from its words.
 */
export interface Frame {
  x: number;
  y: number;
  width: number;
  height: number | null;
}

export type FrameField = keyof Frame;

/** New values for some of the numbers that place and size an object. */
export type FrameChange = { readonly [F in FrameField]?: number };

/** The narrowest a text box can be made, in points. */
export const NARROWEST_TEXT_BOX = 10;

/**
 * The least a rectangle or an ellipse can be made across or down, in points.
 * One with no size at all cannot be seen or picked up again.
 */
const SMALLEST_SHAPE_SIDE = 1;

/** The least a picture can be made across or down, in points, for the same reason: by a resize, and by a crop. */
export const SMALLEST_PICTURE_SIDE = 1;

/** The least the box around a polygon's corners can be made across or down, in points, for the same reason. */
const SMALLEST_POLYGON_SIDE = 1;

/**
 * A change with only the numbers that were given, each as `limit` leaves it
 * and then as it is saved: a number that was typed can have any digits.
 */
function given(to: FrameChange, limit: (field: FrameField, value: number) => number = (_field, value) => value): Partial<Record<FrameField, number>> {
  const numbers: Partial<Record<FrameField, number>> = {};
  for (const field of ['x', 'y', 'width', 'height'] as const) {
    const value = to[field];
    if (value !== undefined) numbers[field] = saved(limit(field, value));
  }
  return numbers;
}

/** An angle as it is saved: from 0 up to but not including 360, to a hundredth of a degree. */
function fullTurn(degrees: number): number {
  return (toHundredths(((degrees % 360) + 360) % 360) % 360) + 0;
}

/**
 * The change that turns something with a saved angle: its corner goes round
 * the point, and the amount is added to its angle. One that ends upright
 * carries no angle at all, as it did before it was ever turned.
 */
function turnedByAngle(object: { x: number; y: number } & Turned, degrees: number, about: Point): ObjectPatch {
  const [x, y] = turnedAbout([object.x, object.y], about, degrees);
  const rotation = fullTurn((object.rotation ?? 0) + degrees);
  return { x: saved(x), y: saved(y), rotation: rotation === 0 ? undefined : rotation };
}

/** The change that leaves something with a saved angle at an angle: a turn by however far that is from the angle it has. */
function facedByAngle(object: { x: number; y: number } & Turned, angle: number, about: Point): ObjectPatch {
  return turnedByAngle(object, toHundredths(angle - (object.rotation ?? 0)), about);
}

/**
 * The change that leaves something turned about its own middle at an angle:
 * the angle and nothing else, since its middle is the point the angle is
 * about. One that ends upright carries no angle at all.
 */
function atAngle(angle: number): ObjectPatch {
  const rotation = fullTurn(angle);
  return { rotation: rotation === 0 ? undefined : rotation };
}

/**
 * Where a point goes when what it belongs to is mirrored within a box, left
 * to right (`horizontal`) or top to bottom. A point on the hundredths in a
 * box whose edges are goes to a place that is a whole number of hundredths,
 * so once it is saved a second mirroring puts it exactly back.
 */
function mirroredIn(box: Bounds, across: Axis): (x: number, y: number) => [x: number, y: number] {
  return across === 'horizontal' ? (x, y) => [2 * box.left + box.width - x, y] : (x, y) => [x, 2 * box.top + box.height - y];
}

/**
 * The change a flip makes to something that is its points and an angle about
 * their middle, given its points mirrored: those points, and the angle the
 * other way round. Whatever the flip leaves exactly as it was is left out, so
 * that a flip which changes nothing can be told to be nothing to do: one
 * whose points are all in a line, flipped across that line.
 */
function flippedTo<P extends readonly number[]>(object: { points: P[]; rotation?: number }, mirrored: P[]): ObjectPatch {
  const moved = mirrored.some((point, index) => point.some((number, part) => number !== object.points[index]![part]));
  const rotation = object.rotation ?? 0;
  const turned = fullTurn(-rotation);
  return { ...(moved && { points: mirrored }), ...(turned !== rotation && { rotation: turned === 0 ? undefined : turned }) };
}

/** The way a line at an angle runs, as a step of length one. A level or an upright one runs exactly along the page's own lines. */
function wayAt(angle: number): Point {
  const within = fullTurn(angle);
  const QUARTERS: readonly Point[] = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  if (within % 90 === 0) return QUARTERS[within / 90]!;
  const radians = (within * Math.PI) / 180;
  return [Math.cos(radians), Math.sin(radians)];
}

/**
 * The change that puts a line's two ends on an angle, each as far from the
 * point as half its length. Its ends that are together stay together.
 *
 * Across and down are worked out apart. Where the line does not run at all,
 * as a level line does not run down, both ends are at the one place and it
 * runs exactly nothing: not the difference of two ends rounded each its own
 * way, which is a hundredth when the point is half-way between two.
 */
function lineAt(line: { width: number; height: number }, angle: number, about: Point): ObjectPatch {
  const half = Math.hypot(line.width, line.height) / 2;
  const [alongX, alongY] = wayAt(angle);
  const run = (middle: number, along: number): [from: number, by: number] => {
    if (along === 0) return [saved(middle), 0];
    const from = saved(middle - along * half);
    return [from, saved(middle + along * half - from)];
  };
  const [x, width] = run(about[0], alongX);
  const [y, height] = run(about[1], alongY);
  return { x, y, width, height };
}

/** The way a line runs from its start to its end, as the angle it shows. Ends that are together point nowhere, which shows as 0. */
const lineAngle = (line: { width: number; height: number }): number => fullTurn((Math.atan2(line.height, line.width) * 180) / Math.PI);

/**
 * A number put on the hundredths, with one exactly half-way between two of
 * them going to the even one. For the point a line is turned about, which is
 * half-way between its ends and so can be half-way between two hundredths.
 */
function toEvenHundredth(value: number): number {
  const hundredths = value * 100;
  const tied = Math.abs(hundredths - Math.floor(hundredths) - 0.5) < 1e-6;
  return (tied ? 2 * Math.round(hundredths / 2) : Math.round(hundredths)) / 100 + 0;
}

/**
 * The point to take a line's ends round in a quarter turn, or several: its
 * middle, put on the hundredths the ends are saved to. Then both ends land
 * exactly on the hundredths, and the line is exactly as long as it was.
 * Half-way goes to the even hundredth, and not always up. The turned line's
 * middle can still be half-way the other way about, so a quarter turn back
 * may be about a point a hundredth off, and leave the line that far from
 * where it began: never more, which `tests/unit/model/turn.test.ts` holds it to.
 */
const quarterPivot = (about: Point): Point => [toEvenHundredth(about[0]), toEvenHundredth(about[1])];

/** The fill and outline that something saved with them has. */
const paintIn = ({ fill, stroke, strokeWidth }: Paint): Paint => ({ fill, stroke, strokeWidth });

/** An object's own box, and the part of it that it is picked up by. */
interface Held {
  box: Bounds;
  hold: Bounds;
}

/** The middle of a box, which is a point of whatever is drawn across it: a rectangle, an ellipse, a line from corner to corner, a picture, a text box's words. */
const middleOfBox = (box: Bounds): Point => [box.left + box.width / 2, box.top + box.height / 2];

/** A box that is picked up by the whole of itself. */
const whole = (box: Bounds): Held => ({ box, hold: box });

/** A text box's own box, and the part of it where its words are, which `textHold` says, from one measuring. */
function textHeld(text: TextObject, page: Page, measureText: TextMeasurer): Held {
  const size = measureText(text, page.size[0]);
  return { box: { left: text.x, top: text.y, width: size.width, height: size.height }, hold: textHold(text, size) };
}

/** The field of a picture that says it is drawn mirrored each way. */
const FLIP_FIELD = { horizontal: 'flipHorizontal', vertical: 'flipVertical' } as const satisfies Record<Axis, keyof ImageObject>;

/**
 * The ways an object is drawn mirrored within its own box: left to right
 * (`horizontal`), top to bottom (`vertical`), both or neither. Only a picture
 * ever is, by its two fields, where absent or `false` means it is not. Every
 * other kind is never mirrored, whatever fields it carries: a flipped line,
 * stroke or polygon has its points where the flip left them, and a kind from
 * a newer build is not this build's to read. Whatever draws a picture, or
 * says what a lesson holds, asks here.
 */
export function mirroredAcross(object: LessonObject): Axis[] {
  if (!isKnownObject(object) || object.type !== 'image') return [];
  return (['horizontal', 'vertical'] satisfies Axis[]).filter((across) => object[FLIP_FIELD[across]] === true);
}

/**
 * The part of a picture that shows, or `null` if the whole of it does. Only
 * a picture is ever cropped, whatever fields another kind carries. One whose
 * file says that the part is the whole, which the app never writes, is not
 * cropped. Whatever draws a picture, or says what a lesson holds, asks here.
 */
export function cropOf(object: LessonObject): Crop | null {
  if (!isKnownObject(object) || object.type !== 'image' || !object.crop) return null;
  const { x, y, width, height } = object.crop;
  return x === 0 && y === 0 && width === 1 && height === 1 ? null : object.crop;
}

const SHAPE_NAMES: Record<ShapeKind, string> = { rect: 'Rectangle', ellipse: 'Ellipse', line: 'Line' };

/** What to call each shape a shape object can be. */
export function shapeKindName(kind: ShapeKind): string {
  return SHAPE_NAMES[kind];
}

/**
 * A line. It is saved as a shape object, with a rectangle and an ellipse, and is a kind of its own all the
 * same: it has two ends and no box to speak of, keeps no angle, and is resized, turned and flipped by its ends.
 */
type LineObject = ShapeObject & { shape: 'line' };

/**
 * What a rectangle, an ellipse and a line are alike in, as shape objects: a name, a place, a look, and the box
 * each covers, which for a line is the box it runs from corner to corner of.
 */
const AS_A_SHAPE = {
  name: (object) => object.label?.trim() || SHAPE_NAMES[object.shape],
  position: (object) => [object.x, object.y],
  move: (object, dx, dy) => ({ x: toHundredths(object.x + dx), y: toHundredths(object.y + dy) }),
  canHaveTapAction: true,
  paint: paintIn,
  // Where the shape is, without the half of its outline that lies outside that.
  box: (object) => shapeBounds(object),
  held: (object) => whole(shapeBounds(object)),
  gripInClass: (_object, hold) => middleOfBox(hold),
  // Never on a line, which the format refuses.
  rotation: (object) => object.rotation ?? 0,
  pivot: 'corner',
  frame: (object) => ({ x: object.x, y: object.y, width: object.width, height: object.height }),
} satisfies Partial<Kind<ShapeObject>>;

/**
 * The table of kinds. There is a row for each type of object a lesson holds, which a new type does not compile
 * without, and one more for the line. The `shape` row is a rectangle's and an ellipse's: a line is never
 * looked up there. See `kindOf`.
 */
const KINDS: { [T in ObjectType]: Kind<Extract<KnownObject, { type: T }>> } & { line: Kind<LineObject> } = {
  text: {
    name(object) {
      const firstLine = object.text.split('\n').find((line) => line.trim() !== '');
      return firstLine?.trim() ?? 'Text';
    },
    position: (object) => [object.x, object.y],
    move: (object, dx, dy) => ({ x: toHundredths(object.x + dx), y: toHundredths(object.y + dy) }),
    canHaveTapAction: true,
    // Its words have a colour of their own, set with its formatting.
    paint: () => null,
    box: (object, page, measureText) => textHeld(object, page, measureText).box,
    held: textHeld,
    gripInClass: (_object, hold) => middleOfBox(hold),
    rotation: (object) => object.rotation ?? 0,
    // Its height is measured, not saved. About its corner, a box whose words change stays where it is.
    pivot: 'corner',
    frame: (object) => ({ x: object.x, y: object.y, width: object.width, height: null }),
    fit(object, to) {
      if (to.height !== undefined) return null;
      const patch = given(to, (field, value) => (field === 'width' ? Math.max(NARROWEST_TEXT_BOX, value) : value));
      // One that wraps at that width already is left as it is, however it was saved: there is nothing to say.
      if (patch.width === undefined || (object.autoWidth !== true && patch.width === object.width)) return patch;
      // A width it was given is one the box wraps at from then on. A box that wraps carries no field for it.
      return { ...patch, autoWidth: undefined };
    },
    resizing: () => ({ by: 'width', smallest: NARROWEST_TEXT_BOX }),
    spine: () => null,
    angle: (object) => object.rotation ?? 0,
    turn: turnedByAngle,
    face: facedByAngle,
    // Mirrored writing is rarely wanted.
    flip: () => null,
  },
  shape: {
    ...AS_A_SHAPE,
    fit: (_object, to) => given(to, (field, value) => (field === 'width' || field === 'height' ? Math.max(SMALLEST_SHAPE_SIDE, value) : value)),
    resizing: () => ({ by: 'box', smallest: SMALLEST_SHAPE_SIDE }),
    spine: () => null,
    angle: (object) => object.rotation ?? 0,
    turn: turnedByAngle,
    face: facedByAngle,
    // A rectangle or an ellipse is its own mirror image.
    flip: () => null,
  },
  line: {
    ...AS_A_SHAPE,
    // A line's two ends can be anywhere, and as close as they like.
    fit: (_object, to) => given(to),
    resizing: () => ({ by: 'ends' }),
    spine: (object) => [[object.x, object.y], [object.x + object.width, object.y + object.height]],
    angle: lineAngle,
    turn(object, degrees, about) {
      // A line keeps no angle. Any turn but a quarter turn puts its ends on the angle it showed and the amount.
      if (degrees % 90 !== 0) return lineAt(object, lineAngle(object) + degrees, about);
      // A quarter turn, or several, takes its two ends round the point, where across and down only change places.
      const centre = quarterPivot(about);
      const [x, y] = turnedAbout([object.x, object.y], centre, degrees).map(saved) as [number, number];
      const [endX, endY] = turnedAbout([object.x + object.width, object.y + object.height], centre, degrees).map(saved) as [number, number];
      return { x, y, width: saved(endX - x), height: saved(endY - y) };
    },
    face: lineAt,
    // Its start goes to the other side of the box it covers, and it runs back from there.
    flip: (object, across) => (across === 'horizontal' ? { x: saved(object.x + object.width), width: saved(-object.width) } : { y: saved(object.y + object.height), height: saved(-object.height) }),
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
    // A drag over ink while teaching goes to what is underneath it.
    gripInClass: null,
    // A stroke has the pen's colour and width, which are what it was drawn with.
    paint: () => null,
    box: (object) => inkBounds(object.points, object.width),
    held: (object) => whole(inkBounds(object.points, object.width)),
    // Never on class ink, which the format refuses.
    rotation: (object) => object.rotation ?? 0,
    // A stroke has no corner of its own, and its box is known exactly from its points.
    pivot: 'middle',
    // A stroke is where it was drawn. It is moved by dragging, and has no size to set.
    frame: () => null,
    fit: () => null,
    // A stroke made bigger would have to be made thicker too, or look thinner than it was drawn.
    resizing: () => null,
    spine: () => null,
    angle: (object) => object.rotation ?? 0,
    // About its own middle, which is the point its angle is about, so nothing but the angle changes.
    turn: (object, degrees) => atAngle((object.rotation ?? 0) + degrees),
    face: (_object, angle) => atAngle(angle),
    /*
     * Seen on the page, a mirror image of a turned stroke is the stroke
     * mirrored in its own frame and turned the other way by as much. The
     * points are mirrored across the middle of the box around them, where two
     * edges add up to a number on the hundredths, so twice is exactly back,
     * and the angle the other way twice is the angle. The middle stays put.
     */
    flip(object, across) {
      const mirrored = mirroredIn(inkBounds(object.points, 0), across);
      return flippedTo(object, object.points.map(([x, y, pressure]) => inkPoint(...mirrored(x, y), pressure)));
    },
  },
  image: {
    name: () => 'Picture',
    position: (object) => [object.x, object.y],
    move: (object, dx, dy) => ({ x: toHundredths(object.x + dx), y: toHundredths(object.y + dy) }),
    canHaveTapAction: true,
    paint: () => null,
    box: (object) => ({ left: object.x, top: object.y, width: object.width, height: object.height }),
    held: (object) => whole({ left: object.x, top: object.y, width: object.width, height: object.height }),
    gripInClass: (_object, hold) => middleOfBox(hold),
    rotation: (object) => object.rotation ?? 0,
    pivot: 'corner',
    frame: (object) => ({ x: object.x, y: object.y, width: object.width, height: object.height }),
    fit(object, to) {
      const sized = (to.width === undefined ? 0 : 1) + (to.height === undefined ? 0 : 1);
      if (sized !== 1) return given(to, (field, value) => (field === 'width' || field === 'height' ? Math.max(SMALLEST_PICTURE_SIDE, value) : value));
      // Its width or its height alone: the other follows, so that it is not squashed, and neither is made less than the least.
      const asked = to.width === undefined ? to.height! / object.height : to.width / object.width;
      const scale = Math.max(asked, SMALLEST_PICTURE_SIDE / Math.min(object.width, object.height));
      return { ...given(to), width: saved(object.width * scale), height: saved(object.height * scale) };
    },
    resizing: () => ({ by: 'corners', smallest: SMALLEST_PICTURE_SIDE }),
    spine: () => null,
    angle: (object) => object.rotation ?? 0,
    turn: turnedByAngle,
    face: facedByAngle,
    /*
     * A picture has no points to mirror, so that it is mirrored is a field of
     * its own, which it carries only while it is: flipped again, the field
     * goes. Seen on the page, a mirror image of a turned picture is the
     * picture mirrored in its own box and turned the other way by as much,
     * with its middle where it was, as for a stroke of ink. A picture is
     * turned about its corner, so the corner has to move to leave the middle
     * there: turned clockwise by an angle, it goes left by the height times
     * the sine of the angle and down by the width times it, and turned the
     * other way, right and up by as much.
     *
     * A flip and the flip that undoes it are the same change backwards, and
     * are worked out so that they cannot differ. How far the corner goes is
     * worked out from the size of the angle alone, whichever way the picture
     * is turned, and put on the hundredths, and only then is it given its
     * direction. So the flip back takes off the very amounts this one put
     * on, and a picture whose place is on the hundredths, as every place
     * the app gives one is, comes back exactly. Working it out afresh from
     * where the first flip left the corner does not do that: at an angle
     * whose sine is a half, a size in hundredths puts the corner on half a
     * hundredth, and a rounding there and a rounding back need not agree.
     *
     * One flip leaves the middle within half a hundredth of where it was,
     * each way, which is the rounding of the corner.
     */
    flip(object, across) {
      const field = FLIP_FIELD[across];
      // Absent means not mirrored, so a picture drawn as its file has it carries no field at all.
      const mirrored: ObjectPatch = { [field]: object[field] === true ? undefined : true };
      const rotation = object.rotation ?? 0;
      const otherWay = fullTurn(-rotation);
      // Upright or upside down, the other way round is the same angle, and nothing but the field changes.
      if (otherWay === rotation) return mirrored;
      // Clockwise by less than half a turn, or the other way by less than half a turn: the size of the angle is the same for both.
      const clockwise = rotation < 180;
      const sine = Math.sin(((clockwise ? rotation : otherWay) * Math.PI) / 180);
      const [left, down] = [toHundredths(object.height * sine), toHundredths(object.width * sine)];
      return {
        x: saved(clockwise ? object.x - left : object.x + left),
        y: saved(clockwise ? object.y + down : object.y - down),
        // An angle a hair from upright can come to none the other way round, and an upright picture carries no angle.
        rotation: otherWay === 0 ? undefined : otherWay,
        ...mirrored,
      };
    },
  },
  polygon: {
    name: () => 'Polygon',
    // It has no corner that is its own place, so it is the top-left of the box around its corners.
    position(object) {
      const bounds = polygonBounds(object.points);
      return [bounds.left, bounds.top];
    },
    move: (object, dx, dy) => ({ points: object.points.map(([x, y]) => corner(x + dx, y + dy)) }),
    canHaveTapAction: true,
    paint: paintIn,
    // Where the polygon is, without the half of its outline that lies outside that.
    box: (object) => polygonBounds(object.points),
    held: (object) => whole(polygonBounds(object.points)),
    // Only the drawn polygon takes a press, and the middle of its box can be in a hollow of it, or on its outline.
    gripInClass: (object) => insidePolygon(object.points),
    rotation: (object) => object.rotation ?? 0,
    // The box around its corners is known exactly from them, so about its middle a turn changes the angle and nothing else.
    pivot: 'middle',
    frame: (object) => polygonFrame(object.points, object.rotation ?? 0),
    fit(object, to) {
      const points = fittedCorners(object.points, object.rotation ?? 0, to, SMALLEST_POLYGON_SIDE);
      // The corners it had mean there is nothing to change.
      return points === object.points ? {} : { points };
    },
    // Its corners are scaled with its box. Its outline is as wide as it was: that is a look, set in the controls.
    // One with every corner in a line has no size the other way to scale, so it has only the two sides
    // there is a size between: a handle that pulled the other way could change nothing, or only move it.
    resizing(object) {
      const { width, height } = polygonBounds(object.points);
      if (width === 0 && height === 0) return null;
      const by = height === 0 ? 'width' : width === 0 ? 'height' : 'box';
      return { by, smallest: SMALLEST_POLYGON_SIDE };
    },
    spine: () => null,
    angle: (object) => object.rotation ?? 0,
    turn: (object, degrees) => atAngle((object.rotation ?? 0) + degrees),
    face: (_object, angle) => atAngle(angle),
    // As a stroke of ink is: mirrored in the box around its corners, and turned the other way by as much.
    flip(object, across) {
      const mirrored = mirroredIn(polygonBounds(object.points), across);
      return flippedTo(object, object.points.map(([x, y]) => corner(...mirrored(x, y))));
    },
  },
};

/** What the table says about this object's own kind. */
function kindOf<T extends KnownObject>(object: T): Kind<T> {
  // The table is keyed by type, but for the line, so the entry found is the one for this object.
  const kind = object.type === 'shape' && object.shape === 'line' ? KINDS.line : KINDS[object.type];
  return kind as unknown as Kind<T>;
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

/** True if a drag while teaching picks up this kind of object. Not ink, and not a kind from a newer build. */
export function movesInClass(object: LessonObject): boolean {
  return isKnownObject(object) && kindOf(object).gripInClass !== null;
}

/**
 * The fill and outline an object is painted with, or `null` for a kind that
 * has none to set: text, ink, a picture, and a kind from a newer build. This
 * is the one place that says what the Shape controls act on.
 */
export function paintOf(object: LessonObject): Paint | null {
  return isKnownObject(object) ? kindOf(object).paint(object) : null;
}

/**
 * An object's own box on its page, in points: the rectangle it covers before
 * it is turned, which is what its place and size say. `null` for a kind of
 * object from a newer build. It is worked out from the lesson alone, but for
 * the size of text, which has to be measured.
 */
export function boxOf(object: LessonObject, page: Page, measureText: TextMeasurer): Bounds | null {
  return isKnownObject(object) ? kindOf(object).box(object, page, measureText) : null;
}

/**
 * How far an object's box is turned, in degrees clockwise. 0 for one that is
 * not turned, for a line, which is turned by moving its ends, and for a kind
 * from a newer build.
 */
export function rotationOf(object: LessonObject): number {
  return isKnownObject(object) ? kindOf(object).rotation(object) : 0;
}

/** An object's own box, how far it is turned, and the point it is turned about. */
export interface TurnedBox {
  box: Bounds;
  /** In degrees clockwise. */
  rotation: number;
  /** The point of the box that turning it does not move. */
  about: Point;
}

/**
 * An object's own box with how it is turned: by how much, and about which
 * point of the box, which its kind says. Everything that needs to know where
 * a turned object is drawn works from this. `null` for a kind of object from
 * a newer build.
 */
export function turnedBoxOf(object: LessonObject, page: Page, measureText: TextMeasurer): TurnedBox | null {
  return isKnownObject(object) ? turnedAs(object, kindOf(object).box(object, page, measureText)) : null;
}

/** An object's box with how the object is turned, and the point of the box its kind is turned about. */
function turnedAs(object: KnownObject, box: Bounds): TurnedBox {
  const kind = kindOf(object);
  const about: Point = kind.pivot === 'corner' ? [box.left, box.top] : [box.left + box.width / 2, box.top + box.height / 2];
  return { box, rotation: kind.rotation(object), about };
}

/**
 * The part of an object's box that it is picked up by, with how it is turned:
 * by as much as the box, about the same point of the box, which need not be a
 * point of this part. It is the whole box for every kind but a text box,
 * which is held where its words are: one rectangle round all its lines. What
 * a box dragged on the page touches goes by this, and the page gives a text
 * box this much to press. Everything else about an object goes by its box:
 * its size, lining up, and what is kept on the page. `null` for a kind of
 * object from a newer build.
 */
export function holdOf(object: LessonObject, page: Page, measureText: TextMeasurer): TurnedBox | null {
  if (!isKnownObject(object)) return null;
  // Its box and its hold come together, so that a text box is measured once for both.
  const { box, hold } = kindOf(object).held(object, page, measureText);
  return { ...turnedAs(object, box), box: hold };
}

/**
 * The point an object is taken hold of by while teaching, where the object is drawn, turned if it is. What an
 * object is picked up by is narrower than its box: an ellipse leaves the corners of its box out, a turned
 * object the corners of the rectangle it covers, a polygon its hollows, and a text box everything but its
 * words. So this is the middle of what it is picked up by, which its kind says, and for a polygon a point
 * well inside it. A press there takes the object, unless what it is picked up by has no size at all, as a
 * text box with no words has none. A drag while teaching keeps it on the page: see `limitMoveInClass`.
 * `null` for a kind that is not picked up while teaching, and for a kind of object from a newer build.
 */
export function gripOf(object: LessonObject, page: Page, measureText: TextMeasurer): Point | null {
  const held = holdOf(object, page, measureText);
  const grip = held && isKnownObject(object) ? (kindOf(object).gripInClass?.(object, held.box) ?? null) : null;
  if (!held || !grip) return null;
  return held.rotation === 0 ? grip : turnedAbout(grip, held.about, held.rotation);
}

/**
 * The four corners of an object's box as it is drawn, turned: top-left
 * first, then top-right, bottom-right and bottom-left. `null` for a kind of
 * object from a newer build.
 */
export function outlineOf(object: LessonObject, page: Page, measureText: TextMeasurer): [Point, Point, Point, Point] | null {
  const turned = turnedBoxOf(object, page, measureText);
  return turned && turnedCorners(turned.box, turned.rotation, turned.about);
}

/**
 * The rectangle an object covers on its page, in points: the upright
 * rectangle around its box as it is drawn, turned. For one that is not
 * turned that is its box. `null` for a kind of object from a newer build.
 */
export function boundsOf(object: LessonObject, page: Page, measureText: TextMeasurer): Bounds | null {
  const turned = turnedBoxOf(object, page, measureText);
  if (!turned) return null;
  return turned.rotation === 0 ? turned.box : boundsAround(turnedCorners(turned.box, turned.rotation, turned.about));
}

/**
 * True if a box on the page touches an object: it lies inside the part of
 * the object's box that the object is picked up by, as that is drawn, holds
 * it whole, or crosses its edge. For every kind but a text box that part is
 * the whole box, turned if the object is, so the corner of the box around an
 * ellipse counts, and so does the space beside a slanting line. The empty
 * corners of the rectangle around a turned box do not, and nor does the
 * empty part of a text box, beside its words. Never true for a kind of
 * object from a newer build, which has no place this one knows.
 */
export function touchesBox(object: LessonObject, box: Bounds, page: Page, measureText: TextMeasurer): boolean {
  const held = holdOf(object, page, measureText);
  if (!held) return false;
  return held.rotation === 0 ? overlaps(held.box, box) : cornersTouch(turnedCorners(held.box, held.rotation, held.about), box);
}

/**
 * Where an object is and how big, as numbers a person can type, or `null`
 * for a kind of object that is not placed that way.
 */
export function frameOf(object: LessonObject): Frame | null {
  return isKnownObject(object) ? kindOf(object).frame(object) : null;
}

/**
 * The change that fits an object to a box: to new values for the numbers
 * `frameOf` gives, all of them or only some. A rectangle or an ellipse takes
 * the box, and is never less than a point across or down. A line takes its
 * two ends. A text box takes its place and its width, never less than ten
 * points, and from then on wraps at that width. A picture takes the box, and
 * given only a width or only a height keeps its proportions: the other
 * follows. A polygon has its corners spread through the box. Whatever number
 * is given, what is saved is on the hundredths of a point. `null` for a number the object does not have, as a text box has no
 * height and ink has none at all.
 */
export function fitPatch(object: LessonObject, to: FrameChange): ObjectPatch | null {
  return isKnownObject(object) ? kindOf(object).fit(object, to) : null;
}

/**
 * How an object is resized by dragging, or `null` if it is not: ink, and a
 * kind of object from a newer build. A polygon is resized as a rectangle is,
 * unless its corners are all in one line: then by the two ends of that line alone. Where its handles are, and what dragging
 * one does, is worked out from this in `resize`.
 */
export function resizingOf(object: LessonObject): Resizing | null {
  return isKnownObject(object) ? kindOf(object).resizing(object) : null;
}

/**
 * The angle an object shows, as a number a person can type, in degrees
 * clockwise from 0 up to 360: the saved angle of a text box, a rectangle, an
 * ellipse, a picture, a polygon or a stroke of ink, or the way a line runs
 * from its start to its end. `null` for a kind of object from a newer build.
 */
export function angleOf(object: LessonObject): number | null {
  return isKnownObject(object) ? kindOf(object).angle(object) : null;
}

/**
 * The middle of an object as it is drawn: the middle of its own box, turned
 * if it is. It is the point an object is turned about by hand, and it stays
 * where it is however far round the object goes: the middle of a text box, a
 * rectangle, an ellipse, a picture, or the box around a stroke's points or a
 * polygon's corners, and half-way along a line. `null` for a kind of object from a newer build.
 */
export function middleOf(object: LessonObject, page: Page, measureText: TextMeasurer): [x: number, y: number] | null {
  const turned = turnedBoxOf(object, page, measureText);
  if (!turned) return null;
  const { box, rotation, about } = turned;
  return turnedAbout([box.left + box.width / 2, box.top + box.height / 2], about, rotation);
}

/**
 * The change that turns an object by an amount, in degrees clockwise, about
 * its own middle, or `null` for a kind of object from a newer build. A text
 * box, a rectangle, an ellipse or a picture saves the angle it ends at and
 * the corner that puts it there. A stroke of ink or a polygon saves the angle
 * alone: its points are left as they were. A line has its two ends moved,
 * and saves no angle.
 */
export function turnPatchOf(object: LessonObject, degrees: number, page: Page, measureText: TextMeasurer): ObjectPatch | null {
  const middle = middleOf(object, page, measureText);
  return middle && isKnownObject(object) ? kindOf(object).turn(object, degrees, middle) : null;
}

/**
 * The change that leaves an object showing an angle, in degrees clockwise,
 * turned about its own middle, or `null` for a kind of object from a newer
 * build. What has a saved angle is turned by however far that is from the
 * angle it has. A line has its two ends put on the angle, so that one told
 * to be level is exactly level.
 */
export function facePatchOf(object: LessonObject, angle: number, page: Page, measureText: TextMeasurer): ObjectPatch | null {
  const middle = middleOf(object, page, measureText);
  return middle && isKnownObject(object) ? kindOf(object).face(object, angle, middle) : null;
}

/**
 * The change that flips an object as it is seen on the page, about its
 * middle: left to right (`horizontal`) or top to bottom (`vertical`). A line,
 * a stroke of ink and a polygon have their points mirrored. A picture has
 * none, and saves that it is drawn mirrored. `null` if it is not flipped: a
 * text box, a rectangle, an ellipse, and a kind from a newer build.
 */
export function flipPatch(object: LessonObject, across: Axis): ObjectPatch | null {
  return isKnownObject(object) ? kindOf(object).flip(object, across) : null;
}

/** True if the object can be flipped: a line, a stroke of ink, a polygon or a picture. */
export function canBeFlipped(object: LessonObject): boolean {
  return flipPatch(object, 'horizontal') !== null;
}

/**
 * The two points an object runs between, start first, for one that is a line
 * and has no box to speak of. `null` for anything with a box, and for a kind
 * of object from a newer build.
 */
export function spineOf(object: LessonObject): [Point, Point] | null {
  return isKnownObject(object) ? kindOf(object).spine(object) : null;
}
