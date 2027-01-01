/**
 * The `.op` lesson format: its types, its validator, version upgrades, and
 * reading and writing the file. Everything that touches a lesson file goes
 * through this module. Nothing here uses the DOM.
 */
export { FORMAT, FORMAT_VERSION } from './version';
export {
  JUMP_PLACES,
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
  Jump,
  KnownObject,
  LayerName,
  Lesson,
  LessonObject,
  ObjectType,
  Page,
  PageBackground,
  PolygonObject,
  PreparedLayer,
  ShapeKind,
  ShapeObject,
  TapAction,
  TextAlign,
  TextMarks,
  TextObject,
  TextRun,
  Turned,
} from './types';
export { describeIssue, validateLesson, validateObject, validatePage } from './validate';
export type { Issue, Validation } from './validate';
export { isHexColor, isSameColor } from './color';
export { isWebAddress } from './link';
export { LessonFormatError } from './errors';
export { parseLesson, serializeLesson } from './lesson-json';
export type { OpenedLesson } from './lesson-json';
export { CLIP_FORMAT, CLIP_TYPE, CLIP_VERSION, clipAssets, clipObjects, clipOf, clipPage, parseClip, serializeClip } from './clip';
export type { Clip } from './clip';
export { assetsOf } from './assets';
export { pictureMediaType, pictureTypeOf } from './picture-type';
export type { PictureType } from './picture-type';
export { addAsset, readLessonAlone, readLessonFile, writeLessonFile } from './lesson-file';
export type { AssetMap, LessonFile } from './lesson-file';
export { isFields } from './fields';
export { fromBase64, toBase64 } from './base64';
