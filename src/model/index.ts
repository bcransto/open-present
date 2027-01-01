/**
 * An open lesson and the commands that change it. Nothing here uses the DOM,
 * so the same code can run outside the browser.
 */
export { CommandError } from './command';
export type { Command } from './command';
export { History } from './history';
export type { SavePoint } from './history';
export { LessonDocument } from './document';
export type { DocumentOptions, IdPrefix } from './document';
export { allIds, findObject, groupIds, idsOnPage, pageNumbered, requirePage } from './lookup';
export { hasAction, tapActionOf, tapTargets, withTapTarget } from './actions';
export type { TapDoes, TapKind } from './actions';
export { linkFrom } from './link';
export type { LinkTyped } from './link';
export { alignMoves, backWithinReach, boundsOfAll, centreMoves, distributeMoves, limitMove, limitMoveInClass, measure, reachOf, roomToDraw, toBeCentred, wholeOnPage } from './arrange';
export type { Alignment, Axis, Measured, Move } from './arrange';
export { boxBetween, clampWithin, rectOf } from './geometry';
export type { Bounds, Size, TextMeasurer, TextSize } from './geometry';
export { turnDragged, turnHandleOf, turnPatch } from './turn';
export {
  angleOf,
  boundsOf,
  canBeFlipped,
  canHaveTapAction,
  cropOf,
  flipPatch,
  fitPatch,
  frameOf,
  middleOf,
  mirroredAcross,
  movePatch,
  objectKind,
  objectName,
  paintOf,
  positionOf,
  rotationOf,
  shapeKindName,
  holdOf,
  touchesBox,
} from './kinds';
export type { FrameChange, FrameField, ObjectKind } from './kinds';
export { AS_CLASS_STARTS, CLASS_LAYER, asPagesStart, asPrepared, canMoveInClass, classInkOn, classOffset, gripInClass, hiddenOn, isClassInk, isMadeInClass, isShown, movedInClassOn, tapOn, whyNoTap } from './in-class';
export type { ClassSoFar, NoTap, Shown, Tap, Trail } from './in-class';
export { PASTE_STEP, canBeCopied, coveredBy, landing } from './clipboard';
export { handlesOf, keepsProportions, resizePatch } from './resize';
export { CROP_HANDLES, cropDragged, cropHandleAt, cropPatch, pointInPicture, wholePictureOf } from './crop';
export type { CropHandle, CropSides, WholePicture } from './crop';
export { PICTURE_MARGIN, pictureBox } from './picture';
export type { StoredPicture } from './picture';
export type { Handle } from './resize';
export { isLocked, unlockedOn } from './locks';
export type { Locks } from './locks';
export { boxSelection, canBeSelectedOnPage, rowRange, rowsOn, selectableOn, wholeGroups } from './selection';
export { canBeGrouped, groupedWith, leftAlone, movedTogetherInClass, toBeGrouped } from './groups';
export { COVERS_ALL, COVER_STRIP, coverEdgeWithin, coverPulled, furthestCoverEdge, heldAboveCover, pastCover, roomAboveCover, showingOf } from './revealer';
export { restack, shiftInStack, stackOf } from './stack';
export type { StackPatch, StackShift } from './stack';
export { LARGEST_PAGE_SIDE, LETTER, PAGE_SIZES, SMALLEST_PAGE_SIDE, blankLesson, blankPage } from './blank';
export { pageInViewAfter } from './pages';
export { copiesOf } from './references';
export type { NewCopyId } from './references';
export type { Orientation } from './blank';
export { lessonFromPdf, titleFromFileName } from './from-pdf';
export { LESSON_EXTENSION, fileNameFor, isLessonFileName, withoutLessonExtension } from './file-name';
export { FILL_COLOURS, STRONG_COLOURS, isPickedColour } from './colour';
export type { NamedColour } from './colour';
export { clipOfItem, fileForItem, isItemFile, itemFileName, itemNameOf, libraryItemOf, readLibraryItem, takenAs } from './library';
export type { ItemRead, Named } from './library';
export {
  DEFAULT_HIGHLIGHTER,
  DEFAULT_INK_STYLES,
  DEFAULT_PEN,
  HIGHLIGHTER_COLOURS,
  HIGHLIGHTER_WIDTHS,
  INK_TOOLS,
  NO_PRESSURE,
  PEN_COLOURS,
  PEN_WIDTHS,
  addPenPoint,
  HAND,
  inkStyleOf,
  inkBounds,
  inkMiddle,
  inkPath,
  inkPoint,
  inkRubbed,
  penRefused,
  pieceOf,
  pointsLeft,
  DEFAULT_ERASER,
  ERASER_SIZES,
  eraserRefused,
} from './ink';
export { toHundredths } from './hundredths';
export { SNAP_DISTANCE, alignDragged, linedUpWith } from './snap';
export type { AlignmentLine, Dragged } from './snap';
export type { InkStyles, InkTool, PenHolder, PenStyle, PenStyles } from './ink';
export { drawOrder, nextZ } from './order';
export {
  DEFAULT_PAINT,
  DEFAULT_SHAPE_STYLE,
  OUTLINE_WIDTH_STEP,
  SHAPE_LABEL_FONT_SIZE,
  WIDEST_OUTLINE,
  NARROWEST_OUTLINE,
  clampToPage,
  isInvisibleShape,
  isOutlined,
  boxWithin,
  isTooSmallToDraw,
  labelColourOn,
  labelRefused,
  outlineWidthFrom,
  paintRefused,
  shapeBounds,
  shapeFromDrag,
} from './shape';
export type { Paint, ShapeBox, ShapeStyle } from './shape';
export type { ShapeToDraw } from './polygon';
export {
  DEFAULT_SIDES,
  FEWEST_SIDES,
  MOST_SIDES,
  cornerFinishedOn,
  cornersFrom,
  isInvisiblePolygon,
  isSideCount,
  nextCorner,
  polygonBounds,
  polygonBoxFromDrag,
  polygonFromDrag,
  regularPolygon,
} from './polygon';
export {
  DEFAULT_TEXT_BOX_SHARE,
  DEFAULT_TEXT_STYLE,
  LARGEST_TEXT_SIZE,
  SMALLEST_TEXT_SIZE,
  TEXT_BOX_SHARES,
  TEXT_SIZE_STEP,
  asSaved,
  cleanText,
  cleanWords,
  hugWidth,
  isBlank,
  keepOnPage,
  markedOf,
  newTextBoxWidth,
  placeTextBox,
  textSizeFrom,
  textStyleOf,
  textStyleRefused,
} from './text';
export type { TextRestyle, TextStyle } from './text';
export { TEXT_LINE_HEIGHT } from './text-hold';
export {
  addObject,
  addPage,
  batch,
  removeObjects,
  removePage,
  reorderPage,
  resizePage,
  setTitle,
  splitObjects,
  updateObject,
} from './commands';
export type { ObjectPatch } from './commands';
/** Everything a person can do to a lesson: `edit.addText(…)`, `edit.alignObjects(…)` and so on. */
export * as edit from './edit';
export type { CopiedFrom, Rubbed } from './edit';
export { PRINTED_AS_USUAL, sheetsToPrint } from './print';
export type { PrintChoices, PrintedFrom, PrintedSheet } from './print';
export { TEXT_MARKS, colorsIn, hasMark, linksIn, marksAt, piecesOf, runsOf } from './runs';
export type { TextMark } from './runs';
export { colorControlOf, colored, editKindOf, followed, linkControlOf, linked, marked, marksOf, redone, selected, startDraft, undone } from './text-draft';
export type { DraftColor, DraftLink, EditKind, TextDraft, TextSelection } from './text-draft';
