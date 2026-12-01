/**
 * The `.op` lesson format: its types, its validator, version upgrades, and
 * reading and writing the file. Everything that touches a lesson file goes
 * through this module. Nothing here uses the DOM.
 */
export { FORMAT, FORMAT_VERSION } from './version';
export {
  LAYERS,
  SHAPE_KINDS,
  TEXT_ALIGNMENTS,
  isInkObject,
  isKnownObject,
  isObjectType,
  isShapeObject,
  isTextObject,
} from './types';
export type {
  ClassInkStroke,
  InkObject,
  InkPoint,
  KnownObject,
  LayerName,
  Lesson,
  LessonObject,
  ObjectBase,
  ObjectType,
  Page,
  PageBackground,
  ShapeKind,
  ShapeObject,
  TapAction,
  TextAlign,
  TextObject,
  UnknownObject,
} from './types';
export {
  describeIssue,
  validateClassInkStroke,
  validateLesson,
  validateObject,
  validatePage,
} from './validate';
export type { Issue, Validation } from './validate';
export { LessonFormatError } from './errors';
export type { FormatErrorCode } from './errors';
export { parseLesson, serializeLesson } from './lesson-json';
export type { OpenedLesson } from './lesson-json';
export { addAsset, readLessonFile, writeLessonFile } from './lesson-file';
export type { AssetMap, LessonFile, OpenedLessonFile } from './lesson-file';
