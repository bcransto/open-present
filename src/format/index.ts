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
  Corner,
  Crop,
  ImageObject,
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
  PolygonObject,
  PreparedLayer,
  ShapeKind,
  ShapeObject,
  TapAction,
  TextAlign,
  TextObject,
  Turned,
  UnknownObject,
} from './types';
export { describeIssue, validateLesson, validateObject, validatePage } from './validate';
export type { Issue, Validation } from './validate';
export { LessonFormatError } from './errors';
export type { FormatErrorCode } from './errors';
export { parseLesson, serializeLesson } from './lesson-json';
export type { OpenedLesson } from './lesson-json';
export { CLIP_FORMAT, CLIP_TYPE, CLIP_VERSION, clipAssets, clipObjects, clipOf, clipPage, parseClip, serializeClip } from './clip';
export type { Clip, ClipRefusal, ReadClip } from './clip';
export { assetsOf } from './assets';
export { pictureMediaType, pictureTypeOf } from './picture-type';
export type { PictureType } from './picture-type';
export { addAsset, readLessonAlone, readLessonFile, writeLessonFile } from './lesson-file';
export type { AssetMap, LessonFile, OpenedLessonFile } from './lesson-file';
