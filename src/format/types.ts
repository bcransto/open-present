/**
 * The `.op` lesson format, version 1.
 *
 * Every coordinate and size is in PDF points, with the origin at the page's
 * top-left corner and y increasing downward. US Letter is 612 x 792.
 *
 * These types describe the fields this build knows. A lesson in memory is the
 * parsed JSON itself, so fields written by a newer build are still there and go
 * back to disk on save.
 */

/** The three layers that hold objects, bottom to top. */
export const LAYERS = ['base', 'middle', 'upper'] as const;
export type LayerName = (typeof LAYERS)[number];

/** One sample of a stroke. Pressure runs from 0 to 1. */
export type InkPoint = [x: number, y: number, pressure: number];

/** What happens when an object is tapped in teach mode. */
export interface TapAction {
  /** Ids of the objects this one shows or hides. */
  toggle: string[];
}

export interface ObjectBase {
  /** Unique within the lesson. */
  id: string;
  type: string;
  layer: LayerName;
  /** Order within the layer. Higher draws on top. */
  z: number;
  /** The object's starting state. Absent means `false`. */
  hidden?: boolean;
  onTap?: TapAction;
}

export type TextAlign = 'left' | 'center' | 'right';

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
   */
  autoWidth?: boolean;
  text: string;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  align: TextAlign;
  color: string;
}

export type ShapeKind = 'rect' | 'ellipse' | 'line';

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
}

/** Permanent ink, drawn in prep. An ordinary object. */
export interface InkObject extends ObjectBase {
  type: 'ink';
  color: string;
  width: number;
  points: InkPoint[];
}

/**
 * An object whose `type` this build does not know, written by a newer one.
 * It is kept and written back, and never drawn.
 */
export type UnknownObject = ObjectBase;

export type LessonObject = TextObject | ShapeObject | InkObject | UnknownObject;

/** Ink drawn while teaching. Always on top, and not an object. */
export interface ClassInkStroke {
  id: string;
  color: string;
  width: number;
  points: InkPoint[];
}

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
  classInk: ClassInkStroke[];
}

export interface Lesson {
  format: 'openpresent';
  formatVersion: number;
  title: string;
  /** Never empty. */
  pages: Page[];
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
