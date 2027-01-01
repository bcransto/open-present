/**
 * The `.op` lesson format, version 2.
 *
 * Every coordinate and size is in PDF points, with the origin at the page's
 * top-left corner and y increasing downward. US Letter is 612 x 792.
 *
 * These types describe the fields this build knows. A lesson in memory is the
 * parsed JSON itself, so fields written by a newer build are still there and go
 * back to disk on save.
 */

/**
 * The four layers that hold objects, bottom to top. The first three are the
 * lesson as it was prepared. The class layer, above them, holds what was made
 * while teaching: class ink, and shapes drawn in class. It is filled only in
 * class, and emptied when the page is reset for the next class. Something on
 * it is kept by moving it down to one of the other three.
 */
export const LAYERS = ['base', 'middle', 'upper', 'class'] as const;
export type LayerName = (typeof LAYERS)[number];

/** The layers a lesson is prepared on: all but the class layer. */
export type PreparedLayer = Exclude<LayerName, 'class'>;

/** One sample of a stroke. Pressure runs from 0 to 1. */
export type InkPoint = [x: number, y: number, pressure: number];

/** What happens when an object is tapped in teach mode. */
export interface TapAction {
  /** Ids of the objects this one shows or hides. */
  toggle: string[];
}

/** The places a jump can go that are found from where the teacher is, and not by a page's id. */
export const JUMP_PLACES = ['first', 'previous', 'next', 'last', 'back'] as const;

/**
 * Where a tap on an object goes while teaching.
 *
 * `first` and `last` are the lesson's first and last pages. `previous` and
 * `next` are the pages before and after the one the object is on, as the
 * lesson has them in order, and not the page the teacher came from. `back`
 * is the page the teacher was on before the last jump a tap made: see
 * `Trail` in `src/model/in-class.ts`.
 *
 * `page` is a page the teacher chose, kept by the page's own id, so that the
 * jump still lands on it when the pages are put in another order. A jump to
 * a page that is not in the lesson does nothing.
 */
export type Jump = { to: (typeof JUMP_PLACES)[number] } | { to: 'page'; page: string };

interface ObjectBase {
  /** Unique within the lesson. */
  id: string;
  type: string;
  layer: LayerName;
  /** Order within the layer. Higher draws on top. */
  z: number;
  /** The object's starting state. Absent means `false`. */
  hidden?: boolean;
  /**
   * True if it stays where it is, while preparing and while teaching: it
   * cannot be picked up on the page, moved, sized or deleted. It can still be
   * restyled, and a locked button still fires. Absent means `false`.
   */
  locked?: boolean;
  /**
   * How far it has been dragged while teaching, from where it was prepared,
   * as `[dx, dy]` in points. It is drawn there while teaching, and at `x` and
   * `y` (or where its points are) while preparing, which this never changes.
   * It belongs to what happened in class, and is cleared when the page is
   * reset. Absent means it has not been moved. An object on the class layer
   * was never prepared anywhere, so a drag moves it, and it has none of this.
   */
  movedInClass?: [dx: number, dy: number];
  /**
   * The group it is in: an id that the members of a group share, and nothing
   * else has. Absent means it is in no group. The members are ordinary
   * objects in the page's one list, each in its own layer and place in it:
   * nothing is inside a group. A click on one of them on the page selects
   * them all, so they are moved, copied and deleted together.
   *
   * A group is of objects on one page. An object that is the only one on its
   * page with its group is in no group, and is treated as if it had none.
   * Never on class ink, which is not picked up one stroke at a time.
   *
   * A build from before this field keeps it and takes no notice of it, so
   * there the members are selected one at a time.
   */
  group?: string;
  /**
   * What a tap on it shows and hides while teaching. An object does one
   * thing when it is tapped, so the app writes at most one of `onTap`, `jump`
   * and `link`, and changing one takes the others off. A file can still hold
   * more than one: a build from before `jump` and `link` keeps them and
   * knows nothing of them, so making a button there of an object that jumps
   * leaves both. Such an object does the first of them that does anything,
   * in that order, which is what `tapActionOf` in `src/model/actions.ts`
   * says: so it does in this build what it does in that one.
   */
  onTap?: TapAction;
  /**
   * Where a tap on it goes while teaching. Absent means nowhere, and an
   * object that jumps nowhere is saved without the field.
   *
   * A build from before this field keeps it, as it keeps any it does not
   * know, and a tap there does nothing.
   */
  jump?: Jump;
  /**
   * The web address a tap on it opens while teaching, in a new tab: one over
   * `https` or `http`, which `isWebAddress` says. Anything else is refused
   * when a lesson is opened, as any bad field is. Absent means none.
   *
   * A build from before this field keeps it, and a tap there does nothing.
   */
  link?: string;
}

/**
 * How an object with a box is turned: `rotation`, in degrees clockwise as the
 * page is seen, from 0 up to but not including 360. Absent means 0.
 *
 * This is for a text box, a rectangle, an ellipse and a picture. A stroke of
 * ink and a polygon have an angle too, about their middle: see `InkObject`
 * and `PolygonObject`.
 *
 * It turns about its own top-left corner, the point `x` and `y` name. Its
 * `x`, `y`, `width` and `height` are its box before it is turned. The corner
 * and not the middle, because a text box's height is not in the file: it is
 * measured from its words. Turned about the corner, a box whose words or font
 * change grows along its own edges and stays where it is.
 *
 * A build from before this field draws the object upright and keeps the
 * field, as it keeps any it does not know.
 */
export type Turned = { rotation?: number };

/** The ways a text box's lines can be set. */
export const TEXT_ALIGNMENTS = ['left', 'center', 'right'] as const;
export type TextAlign = (typeof TEXT_ALIGNMENTS)[number];

/** Where the letters of a stretch of words sit on their line: below it and smaller, or above it and smaller. */
export const TEXT_SHIFTS = ['sub', 'super'] as const;
export type TextShift = (typeof TEXT_SHIFTS)[number];

/**
 * What a stretch of a text box's words is marked with. A mark that is not
 * there is not set: the app writes `true` and never `false`, though it reads
 * `false` as not there. Below and above the line are one field, since no
 * letter is both. A key this build does not know is another mark, from a
 * newer one: it is kept with the letters it is on, and written back.
 */
export interface TextMarks {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  shift?: TextShift;
  /**
   * The web address a tap on these words opens while teaching, in a new
   * tab: one that `isWebAddress` accepts, as an object's own `link` is, and
   * refused like it when a lesson is opened. Words that touch and open
   * different addresses are two stretches, never one.
   */
  link?: string;
  /**
   * The color these words are drawn in, where it is not the box's: written
   * as the box's own `color` is, held to what that may be (`isHexColor`),
   * and refused like it when a lesson is opened. On words that are a link
   * it is drawn in place of the color of a link.
   */
  color?: string;
  [later: string]: unknown;
}

/**
 * A stretch of a text box's words and what it is marked with: from `start`
 * up to but not including `end`, counted as JavaScript counts a string, in
 * UTF-16 units, so that a face or a flag is two or more.
 */
export interface TextRun extends TextMarks {
  start: number;
  end: number;
}

export interface TextObject extends ObjectBase {
  type: 'text';
  x: number;
  y: number;
  /** The box's width. Its height follows from the text. */
  width: number;
  /**
   * When true, the box hugs its text: it is as wide as its longest line, and
   * wraps only at line breaks or the page's right edge. `width` then records
   * the width it last measured. Absent means `false`: the text wraps at `width`.
   * A box that wraps is saved without the field. A file from before that was
   * so can hold `false`, which is read and means the same.
   */
  autoWidth?: boolean;
  text: string;
  fontSize: number;
  /** True if every letter of the box is bold, whatever `runs` says of any. */
  bold: boolean;
  /** True if every letter of the box is italic, whatever `runs` says of any. */
  italic: boolean;
  align: TextAlign;
  color: string;
  /**
   * The marks on words inside the box: which of them are bold, italic,
   * underlined, or set below or above the line, which are a web link, and
   * which have a color of their own. Absent when no word is marked. A
   * letter is bold if the box is or its stretch is, and italic likewise,
   * and it is the color its stretch gives it, or else the box's.
   *
   * The app writes them in one form: in order, none over another, none
   * empty, none with no mark, neighbours with the same marks made one, and
   * none ending between the two halves of a character. A file may hold them
   * otherwise, and is read as `runsIn` in `src/model/runs.ts` says.
   */
  runs?: TextRun[];
  /** How far the box is turned. See `Turned`. */
  rotation?: number;
}

/** The shapes a shape object can be. */
export const SHAPE_KINDS = ['rect', 'ellipse', 'line'] as const;
export type ShapeKind = (typeof SHAPE_KINDS)[number];

export interface ShapeObject extends ObjectBase {
  type: 'shape';
  shape: ShapeKind;
  x: number;
  y: number;
  /**
   * A rectangle or ellipse fills the box from (x, y), so width and height are
   * zero or more. A line runs from (x, y) to (x + width, y + height), so either
   * may be negative.
   */
  width: number;
  height: number;
  /** `null` for no fill. */
  fill: string | null;
  /** `null` for no outline. */
  stroke: string | null;
  strokeWidth: number;
  label?: string;
  /**
   * How far a rectangle or an ellipse is turned. See `Turned`. Never on a
   * line: a line is turned by moving its two ends, and saves nothing for it.
   */
  rotation?: number;
}

/**
 * A stroke of ink. Drawn while preparing, it is permanent ink, on Upper. Drawn
 * while teaching, it is class ink, on the class layer.
 */
export interface InkObject extends ObjectBase {
  type: 'ink';
  color: string;
  width: number;
  points: InkPoint[];
  /**
   * How far the stroke is turned, in degrees clockwise from 0 up to but not
   * including 360. Absent means 0. Its points are where it was drawn and are
   * not changed by turning it: it is drawn turned about the middle of the box
   * around them. The middle and not a corner, because a stroke has no corner
   * of its own, and the box around its points is known exactly from them, so
   * a turn changes this one number and nothing else. Never on class ink.
   */
  rotation?: number;
}

/**
 * A picture: a file kept inside the lesson, drawn to fill a box on the page.
 * The file is stored once, as it came, however many pictures show it.
 */
export interface ImageObject extends ObjectBase {
  type: 'image';
  x: number;
  y: number;
  /**
   * The box the picture is drawn in, both more than zero. A PNG, JPEG, WebP
   * or GIF is stretched to fill it, so these also say its proportions. An SVG
   * that says its own proportions keeps them, in the middle of the box.
   */
  width: number;
  height: number;
  /**
   * Path of the picture's file inside the lesson file, such as
   * `assets/<sha256>.png`: a PNG, JPEG, WebP, GIF or SVG, named by a hash of
   * its contents. A file that is missing, or of a type this build cannot
   * draw, is shown as an empty box of the picture's size.
   */
  asset: string;
  /** How far the picture is turned, about its top-left corner. See `Turned`. */
  rotation?: number;
  /**
   * True if the picture is drawn mirrored left to right within its own box:
   * what its file has on the left is drawn on the right. Absent means
   * `false`, and a picture that is not mirrored is saved without the field.
   *
   * A line, a stroke of ink and a polygon are flipped by moving their
   * points. A picture has none, so that it is mirrored has to be said. Its
   * box is where it was: `x`, `y`, `width` and `height` are the box before
   * it is mirrored, as they are the box before it is turned, and it is
   * mirrored in the box first and the box is turned after.
   *
   * A build from before this field keeps it, as it keeps any it does not
   * know, and draws the picture as its file has it.
   */
  flipHorizontal?: boolean;
  /** True if the picture is drawn mirrored top to bottom within its own box. Otherwise as `flipHorizontal`. */
  flipVertical?: boolean;
  /**
   * The part of the picture that shows, if it is cropped. Absent means the
   * whole of it does, and a picture cropped back to the whole is saved
   * without the field.
   *
   * A picture is cropped first, then mirrored, then turned. So this is a
   * part of the picture as its file has it, whichever way round and at
   * whatever angle it is drawn, and a flip or a turn does not change it.
   * `x`, `y`, `width` and `height` are the box of the part that shows: that
   * part is stretched to fill it, as an uncropped picture is stretched to
   * fill its box, and the part is then mirrored within that box. The file
   * is kept whole, so a crop can be changed or taken off at any time.
   *
   * A build from before this field keeps it, and draws the whole picture
   * squeezed into the box.
   */
  crop?: Crop;
}

/**
 * A part of a picture, as fractions of the whole: 0 is the left or the top
 * of the picture as its file has it, and 1 the right or the bottom. It lies
 * within the picture, and both its sizes are more than nothing. For an SVG
 * that keeps its own proportions, the whole is the box it is drawn in the
 * middle of, with whatever room that leaves at its sides.
 */
export interface Crop {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A corner of a polygon: a point on the page. */
export type Corner = [x: number, y: number];

/**
 * A polygon: a closed shape with straight sides, from each of its corners to
 * the next and from the last back to the first. It is saved as its corners
 * and nothing else, so one drawn with equal sides and one drawn corner by
 * corner are the same kind of object, and a flip only mirrors its corners.
 */
export interface PolygonObject extends ObjectBase {
  type: 'polygon';
  /** Its corners, in the order its sides join them: three or more. */
  points: Corner[];
  /** `null` for no fill. */
  fill: string | null;
  /** `null` for no outline. */
  stroke: string | null;
  strokeWidth: number;
  /**
   * How far the polygon is turned, in degrees clockwise from 0 up to but not
   * including 360. Absent means 0. Its corners are where they were before it
   * was turned, and turning does not change them: it is drawn turned about
   * the middle of the box around them, as a stroke of ink is, and for the
   * same reason. So a turn changes this one number and nothing else.
   */
  rotation?: number;
}

/**
 * Every kind of object this build knows. A new kind is added here first: the
 * compiler then points at each place that has to say what to do with it.
 */
export type KnownObject = TextObject | ShapeObject | InkObject | ImageObject | PolygonObject;

/** The `type` of each kind of object this build knows. */
export type ObjectType = KnownObject['type'];

/**
 * An object whose `type` this build does not know, written by a newer one.
 * It is kept and written back, and never drawn.
 */
type UnknownObject = ObjectBase;

/**
 * Anything a page can hold. Code that depends on the kind of object first
 * asks `isKnownObject`, and then has one of the known kinds in hand.
 */
export type LessonObject = KnownObject | UnknownObject;

export interface PageBackground {
  /** Path of the PDF inside the lesson file, such as `assets/<sha256>.pdf`. */
  asset: string;
  /** Which page of that PDF, counting from 1. */
  pdfPage: number;
}

export interface Page {
  id: string;
  size: [width: number, height: number];
  /** `null` for a blank page. */
  background: PageBackground | null;
  objects: LessonObject[];
}

export interface Lesson {
  format: 'openpresent';
  formatVersion: number;
  title: string;
  /** Never empty. */
  pages: Page[];
}

/** Has to name every known type, or it does not compile. */
const KNOWN_TYPES: Record<ObjectType, true> = { text: true, shape: true, ink: true, image: true, polygon: true };

/** True if this is the `type` of a kind of object this build knows. */
export function isObjectType(type: unknown): type is ObjectType {
  return typeof type === 'string' && Object.hasOwn(KNOWN_TYPES, type);
}

/** True unless the object is of a kind written by a newer build. */
export function isKnownObject(object: LessonObject): object is KnownObject {
  return isObjectType(object.type);
}

export function isTextObject(object: LessonObject): object is TextObject {
  return object.type === 'text';
}

export function isShapeObject(object: LessonObject): object is ShapeObject {
  return object.type === 'shape';
}

export function isInkObject(object: LessonObject): object is InkObject {
  return object.type === 'ink';
}
