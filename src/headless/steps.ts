import { JUMP_PLACES, clipAssets, isTextObject, parseClip, serializeClip, writeLessonFile } from '../format';
import type { Crop, InkPoint, Jump, Lesson, LessonObject, Page, PreparedLayer, ShapeKind, TextObject } from '../format';
import {
  CommandError,
  DEFAULT_PAINT,
  DEFAULT_ERASER,
  INK_TOOLS,
  AS_CLASS_STARTS,
  CLASS_LAYER,
  DEFAULT_SHAPE_STYLE,
  DEFAULT_TEXT_STYLE,
  NO_PRESSURE,
  addPenPoint,
  angleOf,
  boundsOf,
  boxWithin,
  canBeCopied,
  canBeFlipped,
  canBeGrouped,
  canHaveTapAction,
  canMoveInClass,
  classOffset,
  cleanText,
  clipOfItem,
  cornersFrom,
  cropOf,
  edit,
  fileForItem,
  frameOf,
  handlesOf,
  hugWidth,
  isBlank,
  eraserRefused,
  TEXT_MARKS,
  colorsIn,
  hasMark,
  isClassInk,
  isLocked,
  itemFileName,
  itemNameOf,
  keepsProportions,
  linksIn,
  labelRefused,
  libraryItemOf,
  linkFrom,
  mirroredAcross,
  objectName,
  pageNumbered,
  paintRefused,
  penRefused,
  polygonFromDrag,
  readLibraryItem,
  roomToDraw,
  rotationOf,
  runsOf,
  takenAs,
  tapActionOf,
  tapTargets,
  textStyleOf,
  textStyleRefused,
  tapOn,
} from '../model';
import type {
  Alignment,
  Axis,
  Bounds,
  Command,
  FrameField,
  Handle,
  InkTool,
  LessonDocument,
  Locks,
  NewCopyId,
  NoTap,
  Orientation,
  Paint,
  PenStyle,
  Rubbed,
  ShapeBox,
  ShapeStyle,
  Shown,
  StackShift,
  StoredPicture,
  TextMeasurer,
  TextMark,
  TextRestyle,
  TextStyle,
} from '../model';

/**
 * Editing a lesson from a list of steps, with no window and no mouse.
 *
 * A step names one thing a person can do in the app and says what with. Each
 * is carried out by the same function the app's own tool or panel calls, in
 * `model/edit`, so a lesson built from steps is the lesson the app would have
 * built: the same objects, with the same ids, saved as the same file.
 *
 * There is a step for every one of those functions, under the function's own
 * name, and one each for undo and redo. A new editing function needs a line
 * in `Step` and an entry in `STEPS`, which does not compile without it.
 *
 * Two more steps are for the library, which is a folder of lesson files and
 * no part of a lesson: one saves objects there as an item, and one places an
 * item on a page. Each is the copy or the paste the Library panel makes.
 *
 * A step refuses what the app gives no way to do: an object that is not on
 * the page, a text box's height, a handle an object does not have, a tap on
 * something hidden, a move of something locked, a move of ink while
 * teaching, anything moved onto the class layer, and anything done to one
 * stroke of class ink but rubbing it out or keeping it, a copy of what cannot
 * be copied, a cut of something locked, a flip of anything but a line,
 * ink, a polygon or a picture, a polygon with a number of sides the app does not offer, a group with a kind of object from a newer version in it,
 * a button made of ink, a button that shows or hides itself, and a look the app's
 * controls never give: text of a size or in a colour, a fill, an outline or its width,
 * or ink in a colour or of a width, that the model says no control does. Where the app tidies
 * what it is given, so does the step: typed words lose their trailing line
 * breaks, a move and a dragged handle stop a page's width or height clear of
 * the page, and ink is kept on the page.
 *
 * A locked object is left where it is by a step, as by the app, unless the
 * step says `"locks": "ignored"`, which is Ignore Locks in the app: the step
 * then does to a locked object what it does to any other, and the object is
 * still locked afterwards. Every step that moves, sizes, turns, flips,
 * reorders, deletes, cuts or rubs out takes it, and so does `editText`: a
 * locked text box is typed in only with locks ignored. Whether a lock holds
 * is one rule, `isLocked` in the model, which is asked here and by the
 * editing functions with the same word, and for typing by the page, of what
 * a press lands on. Locks always hold while teaching, so `moveInClass` does
 * not take it.
 */
export type Step =
  // ---- Pages ----
  /** Adds an empty Letter page after the last one, or after the page given. */
  | { do: 'addBlankPage'; orientation?: Orientation; after?: number }
  /** Deletes a page and everything on it. A lesson keeps at least one page. */
  | { do: 'deletePage'; page: number }
  /** Adds a copy of a page straight after it, as it was prepared: with nothing from its class layer. */
  | { do: 'duplicatePage'; page: number }
  /** Moves a page to another place among the pages. `to` counts from 1, as `page` does. */
  | { do: 'movePage'; page: number; to: number }
  /** Gives a blank page a size, in points. A page from a PDF keeps the PDF's. */
  | { do: 'setPageSize'; page: number; size: [width: number, height: number] }

  // ---- Text ----
  /**
   * Types a text box with its top-left corner at a point, kept on the page as
   * a click keeps it. It wraps at the width a new box is given, as one typed
   * in the app does: half its page, or as far as the page's right edge.
   * `setFitsWidth` makes it hug its words. Its `style`, here and in the two
   * steps below, is what the text controls give and no more: a size that is a
   * whole number from 4 to 400, and a color as `#` and six hex digits in
   * small letters. `textStyleRefused` in the model says so.
   */
  | { do: 'addText'; page?: number; at: [x: number, y: number]; words: string; style?: Partial<TextStyle> }
  /**
   * Changes the words in a text box, as typing in it does, and its formatting if given: `bold`, `italic` and `color`
   * are of the whole box, as `restyleText` has them. Left with nothing to see, the box is removed. A locked box is
   * typed in only with locks ignored.
   */
  | { do: 'editText'; page?: number; id: string; words: string; style?: Partial<TextStyle>; locks?: Locks }
  /**
   * Changes the formatting of the text boxes among these objects, each as a whole. `underline` underlines every
   * word of a box, or with `false` none of them, and `bold` and `italic` do the same, in place of whatever some
   * of its words had of that mark. `color` is the color of the whole box, in place of any color some of its words
   * had. No step marks or colors some words of a box and not others: that is done by typing in the app. A box's marks on some of its words are kept by every step, and follow the words `editText` changes.
   */
  | { do: 'restyleText'; page?: number; ids: string[]; style: TextRestyle }
  /** Sets whether a text box hugs its words or wraps at its width. */
  | { do: 'setFitsWidth'; page?: number; id: string; fits: boolean }

  // ---- Shapes ----
  /**
   * Draws a shape. `box` is where it is and how big, as the file holds it. It
   * goes on Middle, as drawn while preparing, or with `inClass` on the class
   * layer, as drawn while teaching. It is drawn where there is room to draw,
   * as a polygon is: on the page and for a page's width or height round it
   * on Middle, and on the page alone on the class layer. A box that runs on
   * past that is cut off there, and one with no width or no height left
   * there is refused. Its `style`, and that of a polygon and of
   * `restyleShapes`, is what the shape controls give and no more: a fill and
   * an outline that are each `null` or a color as `#` and six hex digits in
   * small letters, and an outline from 0 to 40 points wide in halves of a
   * point. `paintRefused` in the model says so.
   */
  | { do: 'addShape'; page?: number; box: ShapeBox; shape?: ShapeKind; style?: Partial<Omit<ShapeStyle, 'shape'>>; inClass?: boolean }
  /** Changes the fill and outline of the shapes and polygons among these objects, and the kind of the shapes. */
  | { do: 'restyleShapes'; page?: number; ids: string[]; style: Partial<ShapeStyle> }
  /** Sets the label of shapes. An empty label takes it off. A label is one line, as the label field is. */
  | { do: 'labelShapes'; page?: number; ids: string[]; label: string }

  // ---- Polygons ----
  /**
   * Draws a polygon, as the Shape tool does. `points` are its corners, in the
   * order its sides join them, as when it is drawn corner by corner. Or
   * `sides`, from 3 to 12, and `box`: a polygon of that many equal sides
   * fitted to the box, as a drag from one corner of it to the other draws
   * one: in the part of the box where there is room to draw, and not at all
   * in a box a drag would draw nothing in. It goes on Middle, where there is
   * room on the page and for a page's width or height round it, or with
   * `inClass` on the class layer, where there is room on the page alone.
   * Corners are kept to the same room. Fewer than three corners draw nothing.
   */
  | { do: 'addPolygon'; page?: number; points: Array<[x: number, y: number]>; style?: Partial<Paint>; inClass?: boolean }
  | { do: 'addPolygon'; page?: number; sides: number; box: ShapeBox; style?: Partial<Paint>; inClass?: boolean }

  // ---- Pictures ----
  /**
   * Adds a picture, as the Add Picture button does: in the middle of the
   * page, or with its middle at a point, as dropping it there does. It is its
   * own size, brought down to fit the page. `file` names a picture file given
   * along with the steps: the command line tool reads it from beside the list
   * of steps.
   */
  | { do: 'addPicture'; page?: number; file: string; at?: [x: number, y: number] }

  // ---- Ink ----
  /**
   * Draws a stroke with the pen, or with the highlighter if `tool` says so, through these places in order. `permanent`
   * ink goes on Upper, as drawn while preparing. `class` ink goes on the class
   * layer, as drawn while teaching. A place given no pressure gets a mouse's.
   * Its `pen` is one of the tool's own colors and one of its widths, and no
   * other: `penRefused` in the model says which they are. Left out, it is
   * what the tool starts with in every lesson.
   */
  | { do: 'drawStroke'; page?: number; ink?: InkKind; tool?: InkTool; pen?: Partial<PenStyle>; points: PenPlace[] }
  /**
   * Erases ink with the eraser, along a `path` of places in order, as one
   * pass from its press to its lift: only what the eraser touches goes, and a
   * stroke erased through the middle is left as two. One place is an eraser
   * pressed and lifted. Its `size` is how far it reaches, in points, and is
   * one of the eraser's own: `eraserRefused` in the model says which they
   * are. It erases from both kinds of ink, as the eraser does while
   * preparing, or with `inClass` only of class ink, as it does while
   * teaching. The strokes it makes, of what is left either side, are its `ids`.
   */
  | { do: 'rubOut'; page?: number; path: Array<[x: number, y: number]>; size?: number; inClass?: boolean; locks?: Locks }
  /** Clears all the class ink from a page, and nothing else on its class layer. */
  | { do: 'wipeClassInk'; page?: number }
  /**
   * Takes a page back to how it was prepared: what was moved in class goes back, and the class layer is emptied.
   * That is all of a reset that a lesson holds. What taps showed and hid is in no lesson: a page is drawn after
   * the taps it is told of, from how the lesson starts, so there is nothing of them here to put back.
   */
  | { do: 'resetPage'; page?: number }
  /** Takes every page of the lesson back to how it was prepared, as one step: Reset Lesson in the File menu, without its question. */
  | { do: 'resetLesson' }

  // ---- Moving and arranging ----
  /** Moves objects together by one amount, as dragging them does. */
  | { do: 'moveObjects'; page?: number; ids: string[]; by: [dx: number, dy: number]; locks?: Locks }
  /**
   * Moves text boxes, shapes, pictures and polygons together by one amount
   * while teaching, as dragging them then does. Where they were prepared is left as it is. One
   * drawn in class was not prepared anywhere, and is simply moved.
   *
   * The move is cut short so that each object whose middle is on the page keeps its middle on the
   * page, thirty points in from its edges. A drag is held by the spot that is pressed as well, and a
   * step has no press. So a step can take out of sight an object that was prepared with its middle
   * off the page, which a drag could not: with no middle on the page, the object nearest the page
   * goes no further off, and that is all that is held.
   */
  | { do: 'moveInClass'; page?: number; ids: string[]; by: [dx: number, dy: number] }
  /** Lines objects up with each other by an edge or by their centers. */
  | { do: 'alignObjects'; page?: number; ids: string[]; how: Alignment; locks?: Locks }
  /** Puts objects, as one block, in the middle of the page: across it (`horizontal`) or down it (`vertical`). */
  | { do: 'centreOnPage'; page?: number; ids: string[]; axis: Axis; locks?: Locks }
  /** Spaces three or more objects out evenly. */
  | { do: 'distributeObjects'; page?: number; ids: string[]; axis: Axis; locks?: Locks }
  /** Sets one of the numbers typed to place or size an object. */
  | { do: 'setFrameField'; page?: number; id: string; field: FrameField; value: number; locks?: Locks }
  /**
   * Resizes an object by dragging one of its handles to a point, on the page or no more than a page clear of it.
   * A rectangle, an ellipse or a polygon has `top-left`, `top`, `top-right`,
   * `right`, `bottom-right`, `bottom`, `bottom-left` and `left`. A polygon
   * with every corner in one line has only the two at the ends of that line. A line has `start`
   * and `end`. A text box has `left` and `right`. A picture has the four
   * corners. `keepProportions` says whether a corner keeps the object's
   * proportions, or an end a line's direction. Left out, it is as a drag with
   * no key held: kept for a picture, and not for anything else.
   */
  | { do: 'resizeObject'; page?: number; id: string; handle: Handle; to: [x: number, y: number]; keepProportions?: boolean; locks?: Locks }

  // ---- Turning and flipping ----
  /**
   * Turns an object about its middle by an amount, in degrees clockwise, as
   * dragging its turning handle does. Anything but class ink can be turned.
   */
  | { do: 'turnObject'; page?: number; id: string; by: number; locks?: Locks }
  /**
   * Turns a text box, a rectangle, an ellipse, a picture, a polygon, a stroke
   * of ink or a line to an angle, in degrees clockwise, as typing one does. A line's angle is the
   * way it runs from its start to its end.
   */
  | { do: 'setAngle'; page?: number; id: string; angle: number; locks?: Locks }
  /** Flips a line, a stroke of ink, a polygon or a picture left to right (`horizontal`) or top to bottom (`vertical`). */
  | { do: 'flipObject'; page?: number; id: string; across: Axis; locks?: Locks }

  // ---- Layers and order ----
  /**
   * Moves objects to a place in a layer, as dropping their rows in the layers
   * panel does. `index` counts from 0 at the top. Moving something off the
   * class layer is how it is kept, and class ink can be moved all at once.
   */
  | { do: 'restackObjects'; page?: number; ids: string[]; layer: PreparedLayer; index: number; locks?: Locks }
  /** Moves objects to the top of another layer. */
  | { do: 'sendToLayer'; page?: number; ids: string[]; layer: PreparedLayer; locks?: Locks }
  /** Moves objects up or down within their layer: one place, or all the way. */
  | { do: 'shiftObjects'; page?: number; ids: string[]; shift: StackShift; locks?: Locks }

  // ---- Removing, locking, hiding and tap actions ----
  /** Removes objects, and takes them off anything that showed or hid them. */
  | { do: 'deleteObjects'; page?: number; ids: string[]; locks?: Locks }
  /** Locks objects, so that they cannot be moved, sized or deleted until unlocked, or unlocks them. */
  | { do: 'setLocked'; page?: number; ids: string[]; locked: boolean }
  /** Sets whether an object is hidden when the lesson starts. */
  | { do: 'setStartsHidden'; page?: number; id: string; hidden: boolean }
  /**
   * Makes one object show or hide another when tapped, or stops it doing so.
   * An object does one thing when tapped: given something to show or hide,
   * it no longer goes to a page or opens a web link.
   */
  | { do: 'setTapTarget'; page?: number; button: string; target: string; included?: boolean }
  /**
   * Makes a tap on an object go to a page while teaching, in place of
   * whatever a tap on it did. `to` is `first` or `last` for the lesson's
   * first or last page, `previous` or `next` for the page before or after
   * the one the object is on, `back` for the page the teacher was on before
   * the last jump a tap made, or `page` for a chosen page, which `toPage`
   * names by its number, counting from 1. A chosen page is kept by its id,
   * so the jump still lands on it when the pages are put in another order.
   */
  | { do: 'setJump'; page?: number; id: string; to: JumpTo; toPage?: number }
  /**
   * Makes a tap on an object open a web address in a new tab while teaching,
   * in place of whatever a tap on it did. Only an address of the web is
   * taken, one over `https` or `http`, and one given without either is
   * given `https://`.
   */
  | { do: 'setLink'; page?: number; id: string; address: string }
  /** Takes off whatever an object does when it is tapped: what it shows and hides, where it goes, or what it opens. */
  | { do: 'clearTapAction'; page?: number; id: string }

  // ---- Groups ----
  /**
   * Makes one group of two or more objects, as ⌘G does. Whatever one of them
   * is already grouped with comes too.
   */
  | { do: 'groupObjects'; page?: number; ids: string[] }
  /** Takes objects out of their groups, as ⇧⌘G does, and every other member of those groups with them. */
  | { do: 'ungroupObjects'; page?: number; ids: string[] }

  // ---- Copy, cut, paste and duplicate ----
  /**
   * Copies objects, as ⌘C does. It changes nothing in the lesson. What was
   * copied is kept for `pasteObjects`, as the Mac's clipboard keeps it for the app.
   */
  | { do: 'copyObjects'; page?: number; ids: string[] }
  /** Cuts objects, as ⌘X does: copies them and removes them from the page. */
  | { do: 'cutObjects'; page?: number; ids: string[]; locks?: Locks }
  /**
   * Pastes what the steps last copied or cut onto a page, as ⌘V does: in the
   * same place, or ten points down and to the right of an object of the same
   * kind that is exactly there, as on the page it was copied from.
   */
  | { do: 'pasteObjects'; page?: number }
  /** Adds a copy of each object ten points down and to the right of it, as ⌘D does. What was copied is left as it is. */
  | { do: 'duplicateObjects'; page?: number; ids: string[] }
  /**
   * Adds a copy of each object as far from it as `by`, as dragging them with
   * Option held does. The originals stay where they are, and a copy lands
   * where it is dropped, even exactly on another object.
   */
  | { do: 'dragCopies'; page?: number; ids: string[]; by: [dx: number, dy: number] }

  // ---- The library ----
  /**
   * Saves objects to the library as an item of a name, as Save Selection in
   * the Library panel does: a lesson file of one page, in the folder given
   * with the steps. It changes nothing in the lesson. An item of that name
   * already in the folder is not written over unless `replace` is true.
   */
  | { do: 'saveToLibrary'; page?: number; ids: string[]; name: string; replace?: boolean }
  /**
   * Puts an item of the library on a page, by its name. With no `at` it lands
   * where a paste would, as a click on the item does: its corner at the
   * page's, or ten points down and to the right of an object of the same
   * kind that is exactly there. With `at`, the top-left corner of it all goes
   * there, as an item dragged onto the page is left, and it is then moved by
   * as little as keeps the whole of it on the page.
   */
  | { do: 'placeFromLibrary'; page?: number; name: string; at?: [x: number, y: number] }

  // ---- The history ----
  /** Takes back the last step that changed the lesson. */
  | { do: 'undo' }
  /** Puts back the step last taken back. */
  | { do: 'redo' };

/** Where a tap can go: a chosen page, or a place found from where the teacher is. */
type JumpTo = Jump['to'];

/** Every place a tap can go, in the order the app lists them. */
const JUMPS_TO: readonly JumpTo[] = ['page', ...JUMP_PLACES];

/** The two kinds of ink: drawn while preparing, or while teaching. */
type InkKind = 'permanent' | 'class';

/** A place the pen was, in points, and how hard it pressed there from 0 to 1 if that is known. */
type PenPlace = [x: number, y: number] | [x: number, y: number, pressure: number];

/** What a step did. */
export interface StepResult {
  step: Step['do'];
  /**
   * The name of the change as the app's Undo button would show it, or `null`
   * if there was nothing to do. A copy changes nothing to undo, and is `Copy`.
   */
  did: string | null;
  /** The id of the object or page the step made, if it made one. */
  id?: string;
  /** The ids of the objects the step made, for a step that can make several: a paste, a duplicate, a drag of copies, an item placed or a rub of the eraser. */
  ids?: string[];
  /** The name of the file in the library folder that the step wrote, for a step that saves an item. */
  file?: string;
}

/**
 * What the steps have copied or cut, and the lesson it was copied in. Only
 * whoever copied knows a clip for that lesson's own, and a paste into the
 * same lesson keeps what one into another does not: see `CopiedFrom`.
 */
export interface StepClipboard {
  text: string | null;
  /** The lesson the text was copied or cut from. Left out, it is taken to be from another. */
  from?: LessonDocument;
}

/** What a step is run with: the open lesson, a way to measure text, a clipboard, and the picture files given with the steps. */
export interface StepContext {
  doc: LessonDocument;
  measureText: TextMeasurer;
  /**
   * What the steps have copied or cut, as the text of a clip: what the app
   * puts on the Mac's clipboard. `null` until a step copies something. It
   * lasts as long as whoever runs the steps keeps it.
   */
  clipboard: StepClipboard;
  /**
   * The picture files given with the steps, by the names the steps call them:
   * each already in the lesson's files, as the app puts a picture's file
   * there before it places the picture.
   */
  pictures: ReadonlyMap<string, StoredPicture>;
  /**
   * The library folder given with the steps: the lesson files in it, as
   * bytes by their file names. `null` if none was given. A step that saves
   * an item puts its file here, for whoever runs the steps to write to the
   * folder. It need not hold every file of the folder: only those of the
   * names the steps use.
   */
  library: Map<string, Uint8Array> | null;
}

type StepOf<K extends Step['do']> = Extract<Step, { do: K }>;

/**
 * The functions in `model/edit` that are not things a person does, but what
 * those are built from. A paste told where to land is one: a person does it
 * only by dragging an item out of the library. What an eraser has left so
 * far is another: a rub is made of it, and `rubOut` is the rub.
 */
type NotAStep = 'asOne' | 'moveEach' | 'rubbedBy' | 'placeObjects';

/**
 * The one thing a person does to a lesson that the tool has no step for:
 * cropping a picture, which is judged by eye. The tool draws a cropped
 * picture as the app does, carries its crop through every other step, and
 * says what part of it shows.
 */
type WithNoStep = 'cropPicture';

/** Every step there has to be: one for each editing function but those, undo and redo, and the two for the library. */
type StepName = Exclude<keyof typeof edit, NotAStep | WithNoStep> | 'undo' | 'redo' | 'saveToLibrary' | 'placeFromLibrary';

/** The last thing a function is told, whether or not it has to be told it. */
type LastTold<F> = F extends (...told: infer All) => unknown ? (Required<All> extends [...unknown[], infer Last] ? Last : never) : never;

/** The editing functions that are told whether locks hold: each ends with it. */
type ToldOfLocks = { [K in keyof typeof edit]: [LastTold<(typeof edit)[K]>] extends [never] ? never : [LastTold<(typeof edit)[K]>] extends [Locks] ? K : never }[keyof typeof edit];

/** The steps that can say locks are ignored. */
type TakesLocks = { [K in Step['do']]: 'locks' extends keyof StepOf<K> ? K : never }[Step['do']];

/**
 * Every editing function that is told whether locks hold has a step that can
 * say they are ignored. This does not compile if one is added without, or
 * loses its `locks`.
 */
const everyStepToldOfLocksTakesThem: [Exclude<ToldOfLocks, NotAStep | WithNoStep>] extends [TakesLocks] ? true : never = true;
void everyStepToldOfLocksTakesThem;

/** The page a step is about: the one it names, counting from 1, or the first. */
function pageFor(doc: LessonDocument, number = 1): Page {
  return pageNumbered(doc.lesson, number);
}

/**
 * The page a step about pages is for. Such a step has to say which: no page
 * should be deleted or moved because a step left its number out.
 */
function namedPage(doc: LessonDocument, number: unknown): Page {
  if (typeof number !== 'number') throw new CommandError('Say which page, with "page".');
  return pageFor(doc, number);
}

/**
 * The object a step names, which has to be on the page. Class ink is refused
 * unless asked for: the app never offers one stroke of it to be picked up,
 * only all of it to be kept, cleared or reset, and a stroke to be rubbed out.
 */
function objectOn(page: Page, id: string, classInk: 'refused' | 'allowed' = 'refused'): LessonObject {
  const object = page.objects.find((each) => each.id === id);
  if (!object) throw new CommandError(`There is no object "${id}" on this page.`);
  if (classInk === 'refused' && isClassInk(object)) {
    throw new CommandError(`"${id}" is class ink, which is only erased, cleared or kept.`);
  }
  return object;
}

/**
 * The objects a step names, every one of which has to be on the page. The
 * app only ever offers what is there. A step could name anything, and a
 * wrong id passed over in silence would leave the lesson not as asked.
 */
function objectsOn(page: Page, ids: readonly string[], classInk: 'refused' | 'allowed' = 'refused'): LessonObject[] {
  return ids.map((id) => objectOn(page, id, classInk));
}

/**
 * The layer a step moves objects to. Nothing is moved onto the class layer:
 * it holds only what is made while teaching.
 */
function preparedLayer(layer: unknown): PreparedLayer {
  if (layer === CLASS_LAYER) throw new CommandError('Nothing is moved onto the class layer: it holds only what is made while teaching.');
  return oneOf(layer, namesIn(PREPARED_LAYERS), 'layer');
}

/**
 * Whether locks hold for a step: they do unless it says `"locks": "ignored"`,
 * as they do in the app unless Ignore Locks is on.
 */
function locksFor(step: { locks?: Locks }): Locks {
  return step.locks === undefined ? 'kept' : oneOf(step.locks, namesIn(LOCKS), 'locks');
}

/**
 * Refuses a step that would move, size, delete or type in an object that is
 * locked, while locks hold. The app passes over one, and its padlock shows
 * why. A step that named one would otherwise leave the lesson not as asked,
 * and say nothing.
 *
 * @param what what cannot be done to it, as in "cannot be moved" or "cannot be typed in"
 * @param locks whether locks hold for the step, which the editing function is told too
 */
function refuseLocked(objects: readonly LessonObject[], what: string, locks: Locks): void {
  const locked = objects.find((object) => isLocked(object, locks));
  if (locked) throw new CommandError(`"${locked.id}" is locked, so it cannot be ${what}.`);
}

/**
 * Refuses a step that would copy what cannot be copied: a kind of object from
 * a newer version. The app leaves one out of a copy, where it cannot be seen
 * anyway. A step that named one would otherwise do less than it was asked.
 */
function refuseUncopyable(objects: readonly LessonObject[]): void {
  const left = objects.find((object) => !canBeCopied(object));
  if (left) throw new CommandError(`"${left.id}" is ${left.type}, a kind of object this version cannot copy.`);
}

/**
 * A way to give out new ids for the copies a step makes, and the ids it has
 * given to objects so far, in order. The copies of a group are given a group
 * of their own, whose id is not an object's and is not among them.
 */
function newCopyIds(doc: LessonDocument): { next: NewCopyId; given: string[] } {
  const given: string[] = [];
  return {
    given,
    next(kind) {
      const id = doc.newId(kind);
      if (kind === 'o') given.push(id);
      return id;
    },
  };
}

/** The library folder given with the steps, which a step that uses the library has to have. */
function libraryOf(context: StepContext): Map<string, Uint8Array> {
  if (!context.library) throw new CommandError('No library folder was given with the steps.');
  return context.library;
}

function textOn(page: Page, id: string): TextObject {
  const object = objectOn(page, id);
  if (!isTextObject(object)) throw new CommandError(`"${id}" is not a text box.`);
  return object;
}

/**
 * The places a step gives a polygon's corners: as they are, or those of a
 * polygon of equal sides fitted to a box, as a drag of the Shape tool from
 * one corner of that box to the other draws it. Anything else would be saved into the lesson as corners that
 * are no places.
 */
function cornersGiven(step: StepOf<'addPolygon'>, room: Bounds): Array<[x: number, y: number]> {
  const given = step as { points?: unknown; sides?: unknown; box?: Partial<ShapeBox> };
  if (given.points !== undefined) {
    const isPlace = (place: unknown): place is [number, number] =>
      Array.isArray(place) && place.length === 2 && place.every((n) => typeof n === 'number' && Number.isFinite(n));
    if (!Array.isArray(given.points)) throw new CommandError('A polygon\'s "points" are a list of its corners, each [x, y].');
    if (!given.points.every(isPlace)) throw new CommandError("Each of a polygon's corners is [x, y], in points.");
    return given.points;
  }
  if (given.sides === undefined) throw new CommandError('Give a polygon its corners, as "points", or a number of "sides" and a "box".');
  const box = given.box;
  const numbers = box && [box.x, box.y, box.width, box.height];
  if (!numbers?.every((n) => typeof n === 'number' && Number.isFinite(n))) {
    throw new CommandError('A polygon with a number of sides needs the box it is fitted to, as "box".');
  }
  // As a drag from one corner of the box to the other draws it, with no key held: by the function the
  // Shape tool asks, which also refuses a number of sides the app does not offer.
  const { x, y, width, height } = box as ShapeBox;
  const corners = polygonFromDrag(given.sides as number, [x, y], [x + width, y + height], false, room);
  if (!corners) throw new CommandError('A drag draws no polygon in that box: it has no width or no height where there is room to draw, or is under 3 points both ways.');
  return corners;
}

/** The names in one of the tables below, in the order they are set out. */
const namesIn = <T extends string>(table: Record<T, true>): T[] => Object.keys(table) as T[];

/** A word a step gave where only certain words will do. */
function oneOf<T extends string>(value: unknown, allowed: readonly T[], what: string): T {
  if (!allowed.includes(value as T)) throw new CommandError(`${what} must be one of: ${allowed.join(', ')}.`);
  return value as T;
}

/** A number of degrees a step gave. Anything else would be saved into the lesson as a place that is no number. */
function degrees(value: unknown, what: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new CommandError(`${what} must be a number of degrees.`);
  return value;
}

/**
 * Part of a look, as a step gave it, with nothing in it but what that look
 * has, and nothing the app's controls never give. A misspelt name would
 * otherwise be saved into the lesson as a field that means nothing, and a
 * size or a colour that no control gives would make a lesson the app could
 * not have made.
 *
 * @param refused the model's rule for this look: why a part of it is not what the controls give, or `null`
 */
function lookFrom<T extends object>(
  given: Partial<T> | undefined,
  has: Record<keyof T & string, true>,
  what: string,
  refused: (given: Partial<T>) => string | null,
): Partial<T> {
  if (given === undefined) return {};
  // A number or `true` would otherwise stop the run with an error that is not in words, and a list or some
  // words would be refused for having no "0". `null` is refused with them: it is no look.
  if (typeof given !== 'object' || given === null || Array.isArray(given)) throw new CommandError(`${what} must be in braces, with any of: ${namesIn(has).join(', ')}.`);
  const look = given;
  for (const name of Object.keys(look)) {
    if (!Object.hasOwn(has, name)) throw new CommandError(`${what} has no "${name}". It has: ${namesIn(has).join(', ')}.`);
  }
  const why = refused(look);
  if (why !== null) throw new CommandError(why);
  return look;
}

// Each of these has to name every one, or it does not compile.
const TEXT_LOOK: Record<keyof TextStyle, true> = { fontSize: true, bold: true, italic: true, align: true, color: true };
const WHOLE_TEXT_LOOK: Record<keyof TextRestyle, true> = { ...TEXT_LOOK, underline: true };
const PAINT_LOOK: Record<keyof Paint, true> = { fill: true, stroke: true, strokeWidth: true };
const SHAPE_LOOK: Record<keyof ShapeStyle, true> = { shape: true, ...PAINT_LOOK };
const PEN_LOOK: Record<keyof PenStyle, true> = { color: true, width: true };
const ORIENTATIONS: Record<Orientation, true> = { portrait: true, landscape: true };
const LOCKS: Record<Locks, true> = { kept: true, ignored: true };
const INK_KINDS: Record<InkKind, true> = { permanent: true, class: true };
const INK_TOOL_NAMES: Record<InkTool, true> = { pen: true, highlighter: true };
const PREPARED_LAYERS: Record<PreparedLayer, true> = { base: true, middle: true, upper: true };
const ALIGNMENTS: Record<Alignment, true> = { left: true, center: true, right: true, top: true, middle: true, bottom: true };
const AXES: Record<Axis, true> = { horizontal: true, vertical: true };
const FRAME_FIELDS: Record<FrameField, true> = { x: true, y: true, width: true, height: true };
const HANDLES: Record<Handle, true> = {
  'top-left': true,
  top: true,
  'top-right': true,
  right: true,
  'bottom-right': true,
  bottom: true,
  'bottom-left': true,
  left: true,
  start: true,
  end: true,
};
const SHIFTS: Record<StackShift, true> = { front: true, forward: true, backward: true, back: true };

/** Runs a command, if there is one, and says what it was called. */
function carryOut(doc: LessonDocument, command: Command | null): string | null {
  if (!command) return null;
  doc.execute(command);
  return command.label;
}

/**
 * One entry for each kind of step. It does not compile if an editing function
 * in `model/edit` has no entry here, or no line in `Step`.
 */
const STEPS: { [K in StepName]: (context: StepContext, step: StepOf<K>) => Omit<StepResult, 'step'> } = {
  // ---- Pages ----

  addBlankPage({ doc }, step) {
    const orientation = step.orientation === undefined ? 'portrait' : oneOf(step.orientation, namesIn(ORIENTATIONS), 'orientation');
    const id = doc.newId('p');
    const index = step.after ?? doc.lesson.pages.length;
    return { did: carryOut(doc, edit.addBlankPage(id, orientation, index)), id };
  },

  deletePage({ doc }, step) {
    return { did: carryOut(doc, edit.deletePage(namedPage(doc, step.page))) };
  },

  duplicatePage({ doc }, step) {
    const page = namedPage(doc, step.page);
    let id: string | undefined;
    // The first id asked for is the new page's own.
    const command = edit.duplicatePage(doc.lesson, page, (prefix) => {
      const next = doc.newId(prefix);
      id ??= next;
      return next;
    });
    return { did: carryOut(doc, command), id };
  },

  movePage({ doc }, step) {
    const page = namedPage(doc, step.page);
    const count = doc.lesson.pages.length;
    if (!Number.isInteger(step.to) || step.to < 1 || step.to > count) {
      throw new CommandError(`A page can be moved to a place from 1 to ${count}.`);
    }
    return { did: carryOut(doc, edit.movePage(doc.lesson, page, step.to - 1)) };
  },

  setPageSize({ doc, measureText }, step) {
    return { did: carryOut(doc, edit.setPageSize(namedPage(doc, step.page), step.size, measureText)) };
  },

  // ---- Text ----

  addText({ doc }, step) {
    const words = cleanText(step.words);
    // As when typing in the app: a box with nothing to see in it is not kept, and takes no id.
    if (isBlank(words)) return { did: null };
    const page = pageFor(doc, step.page);
    const style: TextStyle = { ...DEFAULT_TEXT_STYLE, ...lookFrom(step.style, TEXT_LOOK, 'style', textStyleRefused) };
    const [x, y] = step.at;
    const id = doc.newId('o');
    return { did: carryOut(doc, edit.addText(page, id, { x, y }, words, style)), id };
  },

  editText({ doc, measureText }, step) {
    const page = pageFor(doc, step.page);
    const text = textOn(page, step.id);
    const words = cleanText(step.words);
    // A press on a locked box finds no box in the app, so there is no typing in one: the page asks `isLocked` what a
    // press lands on, and this asks it too. The editing function is not told of locks, since it has only what was typed.
    refuseLocked([text], 'typed in', locksFor(step));
    // The box keeps the formatting it has, but for what the step changes. Bold, italic and a color given are of the
    // whole box, as `restyleText` has them, and the editing function is told of them apart from the box's own fields.
    const { bold, italic, color, ...look } = lookFrom(step.style, TEXT_LOOK, 'style', textStyleRefused);
    const style: TextStyle = { ...textStyleOf(text), ...look };
    // Measured as the box will be drawn. Only a box that hugs its words keeps the result.
    const width = hugWidth(measureText({ ...text, ...style, bold: bold ?? text.bold, italic: italic ?? text.italic, text: words }, page.size[0]).width);
    return { did: carryOut(doc, edit.editText(page, text, words, style, width, { ...(bold === undefined ? {} : { bold }), ...(italic === undefined ? {} : { italic }), ...(color === undefined ? {} : { color }) })) };
  },

  restyleText({ doc, measureText }, step) {
    const page = pageFor(doc, step.page);
    objectsOn(page, step.ids);
    return { did: carryOut(doc, edit.restyleText(page, step.ids, lookFrom<TextRestyle>(step.style, WHOLE_TEXT_LOOK, 'style', textStyleRefused), measureText)) };
  },

  setFitsWidth({ doc, measureText }, step) {
    const page = pageFor(doc, step.page);
    return { did: carryOut(doc, edit.setFitsWidth(page, textOn(page, step.id), step.fits, measureText)) };
  },

  // ---- Shapes ----

  addShape({ doc }, step) {
    const page = pageFor(doc, step.page);
    const style: ShapeStyle = { ...DEFAULT_SHAPE_STYLE, ...lookFrom(step.style, PAINT_LOOK, 'style', paintRefused), ...(step.shape ? { shape: step.shape } : {}) };
    const inClass = step.inClass ?? false;
    // Where there is room to draw in the app, as for a polygon. The editing function cuts the box off there. One with
    // nothing left of its width or its height is nothing a drag draws, and is said to be, not drawn as a sliver at the limit.
    const drawn = boxWithin(step.box, roomToDraw(page.size, page.size, inClass));
    if ((drawn.width === 0 && step.box.width !== 0) || (drawn.height === 0 && step.box.height !== 0)) {
      throw new CommandError('A drag draws no shape in that box: it has no width or no height where there is room to draw.');
    }
    const id = doc.newId('o');
    return { did: carryOut(doc, edit.addShape(page, id, style, step.box, inClass)), id };
  },

  restyleShapes({ doc }, step) {
    const page = pageFor(doc, step.page);
    objectsOn(page, step.ids);
    return { did: carryOut(doc, edit.restyleShapes(page, step.ids, lookFrom(step.style, SHAPE_LOOK, 'style', paintRefused))) };
  },

  labelShapes({ doc }, step) {
    const page = pageFor(doc, step.page);
    objectsOn(page, step.ids);
    // The label field is one line. What is no words at all is the format's to refuse.
    const why = typeof step.label === 'string' ? labelRefused(step.label) : null;
    if (why !== null) throw new CommandError(why);
    return { did: carryOut(doc, edit.labelShapes(page, step.ids, step.label)) };
  },

  // ---- Polygons ----

  addPolygon({ doc }, step) {
    const page = pageFor(doc, step.page);
    const paint: Paint = { ...DEFAULT_PAINT, ...lookFrom(step.style, PAINT_LOOK, 'style', paintRefused) };
    // Where there is room to draw in the app: on the page while teaching, and out past its edge while preparing.
    const room = roomToDraw(page.size, page.size, step.inClass ?? false);
    const places = cornersGiven(step, room);
    // As when drawing in the app: fewer than three corners is no polygon, and takes no id.
    if (cornersFrom(places, room).length < 3) return { did: null };
    const id = doc.newId('o');
    return { did: carryOut(doc, edit.addPolygon(page, id, paint, places, step.inClass ?? false)), id };
  },

  // ---- Pictures ----

  addPicture({ doc, measureText, pictures }, step) {
    const page = pageFor(doc, step.page);
    const stored = pictures.get(step.file);
    if (!stored) throw new CommandError(`No picture file "${step.file}" was given with the steps.`);
    const id = doc.newId('o');
    return { did: carryOut(doc, edit.addPicture(page, id, stored, step.at ?? null, measureText)), id };
  },

  // ---- Ink ----

  drawStroke({ doc }, step) {
    const page = pageFor(doc, step.page);
    const kind = step.ink === undefined ? 'permanent' : oneOf(step.ink, namesIn(INK_KINDS), 'ink');
    const tool = step.tool === undefined ? 'pen' : oneOf(step.tool, namesIn(INK_TOOL_NAMES), 'tool');
    const pen: PenStyle = { ...INK_TOOLS[tool].starts, ...lookFrom(step.pen, PEN_LOOK, 'pen', (given) => penRefused(given, tool)) };
    // Recorded as the pen records them: kept on the page, and one point for each place.
    const points: InkPoint[] = [];
    for (const [x, y, pressure] of step.points) addPenPoint(points, [x, y], pressure ?? NO_PRESSURE, page.size);
    const id = doc.newId(kind === 'class' ? 'k' : 'o');
    return { did: carryOut(doc, edit.drawStroke(page, id, kind, pen, points)), id };
  },

  rubOut({ doc }, step) {
    const page = pageFor(doc, step.page);
    const locks = locksFor(step);
    const why = step.size === undefined ? null : eraserRefused(step.size);
    if (why !== null) throw new CommandError(why);
    const isPlace = (place: unknown): boolean => Array.isArray(place) && place.length === 2 && place.every((each) => typeof each === 'number' && Number.isFinite(each));
    if (!Array.isArray(step.path) || step.path.length === 0 || !step.path.every(isPlace)) throw new CommandError('path must be a list with at least one place, each as [x, y].');
    /** What the rub leaves, from each place to the next as the eraser goes from one report of the pointer to the next. */
    const rubbedWith = (held: Locks): Rubbed =>
      step.path.reduce<Rubbed>((rubbed, to, index) => edit.rubbedBy(page, rubbed, step.path[index - 1] ?? to, to, step.size ?? DEFAULT_ERASER, step.inClass !== true, held), new Map());
    // The eraser passes over a locked stroke. A path that crossed one would otherwise leave it there, and say nothing.
    if (locks === 'kept') refuseLocked(objectsOn(page, [...rubbedWith('ignored').keys()], 'allowed'), 'erased', locks);
    const ids: string[] = [];
    const newId = (prefix: 'o' | 'k'): string => ids[ids.push(doc.newId(prefix)) - 1]!;
    return { did: carryOut(doc, edit.rubOut(page, rubbedWith(locks), newId, locks)), ids };
  },

  wipeClassInk({ doc }, step) {
    return { did: carryOut(doc, edit.wipeClassInk(pageFor(doc, step.page))) };
  },

  resetPage({ doc }, step) {
    return { did: carryOut(doc, edit.resetPage(pageFor(doc, step.page))) };
  },

  resetLesson({ doc }) {
    return { did: carryOut(doc, edit.resetLesson(doc.lesson)) };
  },

  // ---- Moving and arranging ----

  moveObjects({ doc, measureText }, step) {
    const page = pageFor(doc, step.page);
    const locks = locksFor(step);
    refuseLocked(objectsOn(page, step.ids), 'moved', locks);
    // Cut short as a drag is, which the editing function does itself.
    return { did: carryOut(doc, edit.moveObjects(page, step.ids, step.by[0], step.by[1], measureText, locks)) };
  },

  moveInClass({ doc, measureText }, step) {
    const page = pageFor(doc, step.page);
    // Ignore Locks is for preparing. The editing function is not told of locks at all: it always keeps them.
    if ('locks' in step) throw new CommandError('Locks always hold while teaching: a move in class cannot ignore them.');
    const objects = objectsOn(page, step.ids);
    refuseLocked(objects, 'moved', 'kept');
    // While teaching, a drag picks up only some kinds of object, and never ink.
    const left = objects.find((object) => !canMoveInClass(object));
    if (left) throw new CommandError(`"${left.id}" is ${left.type}, which is not moved while teaching.`);
    // Cut short as a drag is, which the editing function does itself. A step has no press, so what is moved is held by its middles alone.
    return { did: carryOut(doc, edit.moveInClass(page, step.ids, step.by[0], step.by[1], measureText)) };
  },

  alignObjects({ doc, measureText }, step) {
    const page = pageFor(doc, step.page);
    const locks = locksFor(step);
    refuseLocked(objectsOn(page, step.ids), 'moved', locks);
    const how = oneOf(step.how, namesIn(ALIGNMENTS), 'how');
    return { did: carryOut(doc, edit.alignObjects(page, step.ids, how, measureText, locks)) };
  },

  centreOnPage({ doc, measureText }, step) {
    const page = pageFor(doc, step.page);
    const locks = locksFor(step);
    refuseLocked(objectsOn(page, step.ids), 'moved', locks);
    const axis = oneOf(step.axis, namesIn(AXES), 'axis');
    return { did: carryOut(doc, edit.centreOnPage(page, step.ids, axis, measureText, locks)) };
  },

  distributeObjects({ doc, measureText }, step) {
    const page = pageFor(doc, step.page);
    const locks = locksFor(step);
    refuseLocked(objectsOn(page, step.ids), 'moved', locks);
    const axis = oneOf(step.axis, namesIn(AXES), 'axis');
    return { did: carryOut(doc, edit.distributeObjects(page, step.ids, axis, measureText, locks)) };
  },

  setFrameField({ doc, measureText }, step) {
    const page = pageFor(doc, step.page);
    const field = oneOf(step.field, namesIn(FRAME_FIELDS), 'field');
    const object = objectOn(page, step.id);
    // The app shows a field only for a number the object's kind has: no height for a text box, none at all for ink.
    const now = frameOf(object)?.[field];
    if (now === null || now === undefined) throw new CommandError(`"${step.id}" has no ${field} to set.`);
    const locks = locksFor(step);
    refuseLocked([object], field === 'x' || field === 'y' ? 'moved' : 'resized', locks);
    return { did: carryOut(doc, edit.setFrameField(page, object, field, step.value, measureText, locks)) };
  },

  resizeObject({ doc, measureText }, step) {
    const page = pageFor(doc, step.page);
    const handle = oneOf(step.handle, namesIn(HANDLES), 'handle');
    const object = objectOn(page, step.id);
    // The app shows an object only the handles its kind is resized by, and none at all for ink.
    const has = handlesOf(object, page, measureText).map((each) => each.handle);
    if (has.length === 0) throw new CommandError(`"${step.id}" is ${object.type}, which is not resized by dragging.`);
    if (!has.includes(handle)) throw new CommandError(`"${step.id}" has no ${handle} handle. It has: ${has.join(', ')}.`);
    const locks = locksFor(step);
    refuseLocked([object], 'resized', locks);
    // Kept within reach of the page and no smaller than it can be, as a drag is, which the editing function does itself.
    const command = edit.resizeObject(page, object, handle, step.to, step.keepProportions ?? keepsProportions(object, false), measureText, locks);
    return { did: carryOut(doc, command) };
  },

  // ---- Turning and flipping ----

  turnObject({ doc, measureText }, step) {
    const page = pageFor(doc, step.page);
    const object = objectOn(page, step.id);
    const locks = locksFor(step);
    refuseLocked([object], 'turned', locks);
    return { did: carryOut(doc, edit.turnObject(page, object, degrees(step.by, 'by'), measureText, locks)) };
  },

  setAngle({ doc, measureText }, step) {
    const page = pageFor(doc, step.page);
    const object = objectOn(page, step.id);
    // The app shows an angle to type only for an object that has one.
    if (angleOf(object) === null) throw new CommandError(`"${step.id}" is ${object.type}, which has no angle to set.`);
    const locks = locksFor(step);
    refuseLocked([object], 'turned', locks);
    return { did: carryOut(doc, edit.setAngle(page, object, degrees(step.angle, 'angle'), measureText, locks)) };
  },

  flipObject({ doc, measureText }, step) {
    const page = pageFor(doc, step.page);
    const across = oneOf(step.across, namesIn(AXES), 'across');
    const object = objectOn(page, step.id);
    // The app offers a flip only where it shows: for a line, a stroke of ink, a polygon or a picture.
    if (!canBeFlipped(object)) throw new CommandError(`"${step.id}" is a kind of object that is not flipped.`);
    const locks = locksFor(step);
    refuseLocked([object], 'flipped', locks);
    return { did: carryOut(doc, edit.flipObject(page, object, across, measureText, locks)) };
  },

  // ---- Layers and order ----

  restackObjects({ doc }, step) {
    const page = pageFor(doc, step.page);
    // The class ink's row in the layers panel drags all of it down at once, to keep it.
    const locks = locksFor(step);
    refuseLocked(objectsOn(page, step.ids, 'allowed'), 'reordered', locks);
    return { did: carryOut(doc, edit.restackObjects(page, step.ids, preparedLayer(step.layer), step.index, locks)) };
  },

  sendToLayer({ doc }, step) {
    const page = pageFor(doc, step.page);
    const locks = locksFor(step);
    refuseLocked(objectsOn(page, step.ids), 'moved to another layer', locks);
    return { did: carryOut(doc, edit.sendToLayer(page, step.ids, preparedLayer(step.layer), locks)) };
  },

  shiftObjects({ doc }, step) {
    const page = pageFor(doc, step.page);
    const locks = locksFor(step);
    refuseLocked(objectsOn(page, step.ids), 'reordered', locks);
    return { did: carryOut(doc, edit.shiftObjects(page, step.ids, oneOf(step.shift, namesIn(SHIFTS), 'shift'), locks)) };
  },

  // ---- Removing, locking, hiding and tap actions ----

  deleteObjects({ doc }, step) {
    const page = pageFor(doc, step.page);
    const locks = locksFor(step);
    refuseLocked(objectsOn(page, step.ids), 'deleted', locks);
    return { did: carryOut(doc, edit.deleteObjects(page, step.ids, locks)) };
  },

  setLocked({ doc }, step) {
    const page = pageFor(doc, step.page);
    objectsOn(page, step.ids);
    return { did: carryOut(doc, edit.setLocked(page, step.ids, step.locked)) };
  },

  setStartsHidden({ doc }, step) {
    const page = pageFor(doc, step.page);
    objectOn(page, step.id);
    return { did: carryOut(doc, edit.setStartsHidden(page, step.id, step.hidden)) };
  },

  setTapTarget({ doc }, step) {
    const page = pageFor(doc, step.page);
    const button = objectOn(page, step.button);
    objectOn(page, step.target);
    const adding = step.included ?? true;
    // The app lists what a button can show only for a kind that takes a tap, and never lists the button itself.
    if (adding && !canHaveTapAction(button)) throw new CommandError(`"${button.id}" is ${button.type}, which takes no tap, so it cannot be a button.`);
    if (adding && step.target === button.id) throw new CommandError(`"${button.id}" cannot show or hide itself.`);
    return { did: carryOut(doc, edit.setTapTarget(page, button, step.target, adding)) };
  },

  setJump({ doc }, step) {
    const page = pageFor(doc, step.page);
    const object = objectOn(page, step.id);
    if (!canHaveTapAction(object)) throw new CommandError(`"${object.id}" is ${object.type}, which takes no tap, so it cannot go to a page.`);
    if (!JUMPS_TO.includes(step.to)) throw new CommandError(`A tap can go to: ${JUMPS_TO.join(', ')}.`);
    if (step.to !== 'page') {
      if (step.toPage !== undefined) throw new CommandError('"toPage" is only for a jump to a chosen page: "to": "page".');
      return { did: carryOut(doc, edit.setJump(doc.lesson, page, object, { to: step.to })) };
    }
    if (typeof step.toPage !== 'number') throw new CommandError('Say which page to go to, with "toPage".');
    const chosen = pageNumbered(doc.lesson, step.toPage);
    // The app lists every page but the one the object is on.
    if (chosen === page) throw new CommandError(`"${object.id}" is on page ${step.toPage}, so a tap on it cannot go there.`);
    return { did: carryOut(doc, edit.setJump(doc.lesson, page, object, { to: 'page', page: chosen.id })) };
  },

  setLink({ doc }, step) {
    const page = pageFor(doc, step.page);
    const object = objectOn(page, step.id);
    if (!canHaveTapAction(object)) throw new CommandError(`"${object.id}" is ${object.type}, which takes no tap, so it cannot open a web link.`);
    if (typeof step.address !== 'string') throw new CommandError('Say what address to open, with "address".');
    // What the app's address box makes of what is typed, and refuses: one rule for both.
    const link = linkFrom(step.address);
    if (!link.ok) throw new CommandError(step.address.trim() === '' ? link.why : `"${step.address}" cannot be a web link. ${link.why}`);
    return { did: carryOut(doc, edit.setLink(page, object, link.address)) };
  },

  clearTapAction({ doc }, step) {
    const page = pageFor(doc, step.page);
    return { did: carryOut(doc, edit.clearTapAction(page, objectOn(page, step.id))) };
  },

  // ---- Groups ----

  groupObjects({ doc }, step) {
    const page = pageFor(doc, step.page);
    // The app leaves out of a group what it cannot show. A step that named one would otherwise do less than it was asked.
    const left = objectsOn(page, step.ids).find((object) => !canBeGrouped(object));
    if (left) throw new CommandError(`"${left.id}" is ${left.type}, a kind of object this version cannot group.`);
    return { did: carryOut(doc, edit.groupObjects(page, step.ids, () => doc.newId('g'))) };
  },

  ungroupObjects({ doc }, step) {
    const page = pageFor(doc, step.page);
    objectsOn(page, step.ids);
    return { did: carryOut(doc, edit.ungroupObjects(page, step.ids)) };
  },

  // ---- Copy, cut, paste and duplicate ----

  copyObjects({ doc, clipboard }, step) {
    const page = pageFor(doc, step.page);
    refuseUncopyable(objectsOn(page, step.ids));
    const clip = edit.copyObjects(page, step.ids, doc.assets);
    if (!clip) return { did: null };
    clipboard.text = serializeClip(clip);
    clipboard.from = doc;
    return { did: 'Copy' };
  },

  cutObjects({ doc, clipboard }, step) {
    const page = pageFor(doc, step.page);
    const objects = objectsOn(page, step.ids);
    refuseUncopyable(objects);
    const locks = locksFor(step);
    refuseLocked(objects, 'cut', locks);
    const cut = edit.cutObjects(page, step.ids, doc.assets, locks);
    if (!cut) return { did: null };
    // As in the app: what was cut is on the clipboard only once it is off the page.
    const text = serializeClip(cut.clip);
    const did = carryOut(doc, cut.command);
    clipboard.text = text;
    clipboard.from = doc;
    return { did };
  },

  pasteObjects({ doc, measureText, clipboard }, step) {
    const page = pageFor(doc, step.page);
    if (clipboard.text === null) throw new CommandError('Nothing has been copied or cut by the steps before this one.');
    // Read back from its text, as the app reads what another window copied.
    const read = parseClip(clipboard.text);
    if (!read.ok) throw new CommandError('What was copied cannot be pasted by this version.');
    // A picture copied from another lesson brings its file with it.
    doc.takeAssets(clipAssets(read.clip));
    const ids = newCopyIds(doc);
    const from = clipboard.from === doc ? 'this-lesson' : 'elsewhere';
    return { did: carryOut(doc, edit.pasteObjects(page, read.clip, ids.next, measureText, from)), ids: ids.given };
  },

  duplicateObjects({ doc, measureText }, step) {
    const page = pageFor(doc, step.page);
    refuseUncopyable(objectsOn(page, step.ids));
    const ids = newCopyIds(doc);
    return { did: carryOut(doc, edit.duplicateObjects(page, step.ids, ids.next, measureText)), ids: ids.given };
  },

  dragCopies({ doc, measureText }, step) {
    const page = pageFor(doc, step.page);
    refuseUncopyable(objectsOn(page, step.ids));
    const ids = newCopyIds(doc);
    // Cut short as a drag is, which the editing function does itself.
    return { did: carryOut(doc, edit.dragCopies(page, step.ids, step.by[0], step.by[1], ids.next, measureText)), ids: ids.given };
  },

  // ---- The library ----

  saveToLibrary(context, step) {
    const { doc, measureText } = context;
    const library = libraryOf(context);
    const page = pageFor(doc, step.page);
    refuseUncopyable(objectsOn(page, step.ids));
    // Which file it goes in, and that none is written over unasked, are the model's to say, as for the app.
    const named = fileForItem([...library.keys()], typeof step.name === 'string' ? step.name : '', step.replace === true ? 'replace' : 'refuse');
    if (!named.ok) {
      throw new CommandError(
        named.why === 'no-name'
          ? 'An item needs a name, as "name".'
          : `There is already an item called "${itemNameOf(named.fileName)}" in the library. To write over it, give the step "replace": true.`,
      );
    }
    const clip = edit.copyObjects(page, step.ids, doc.assets);
    const item = clip && libraryItemOf(clip, itemNameOf(named.fileName), measureText);
    if (!item) return { did: null };
    library.set(named.fileName, writeLessonFile(item));
    return { did: 'Save to Library', file: named.fileName };
  },

  placeFromLibrary(context, step) {
    const { doc, measureText } = context;
    const library = libraryOf(context);
    const page = pageFor(doc, step.page);
    if (typeof step.name !== 'string') throw new CommandError('Say which item, with "name".');
    const at = step.at;
    if (at !== undefined && !(Array.isArray(at) && at.length === 2 && at.every((n) => typeof n === 'number' && Number.isFinite(n)))) {
      throw new CommandError('Where an item goes, "at", is [x, y] in points.');
    }
    const wanted = itemFileName(step.name);
    const fileName = wanted === null ? null : takenAs([...library.keys()], wanted);
    if (fileName === null) throw new CommandError(`There is no item called "${step.name}" in the library.`);
    const read = readLibraryItem(library.get(fileName)!);
    if (!read.ok) throw new CommandError(`"${itemNameOf(fileName)}" is in the library and is not an item. ${read.why}`);

    const clip = clipOfItem(read.item);
    // A picture in the item brings its file with it.
    doc.takeAssets(clipAssets(clip));
    const ids = newCopyIds(doc);
    const command = at ? edit.placeObjects(page, clip, at, ids.next, measureText) : edit.pasteObjects(page, clip, ids.next, measureText);
    return { did: carryOut(doc, command), ids: ids.given };
  },

  // ---- The history ----

  undo({ doc }) {
    const label = doc.undoLabel;
    return { did: doc.undo() ? `Undo ${label}` : null };
  },

  redo({ doc }) {
    const label = doc.redoLabel;
    return { did: doc.redo() ? `Redo ${label}` : null };
  },
};

/** The name of every kind of step there is. */
export const STEP_NAMES = Object.keys(STEPS) as Array<Step['do']>;

/**
 * Runs steps in order on the open lesson, and says what each did.
 *
 * A step that cannot be done stops the run with an error that says which step
 * it was and why. The steps before it stay done.
 */
export function runSteps(context: StepContext, steps: readonly Step[]): StepResult[] {
  const results: StepResult[] = [];
  steps.forEach((step, index) => {
    const run = (STEPS as Record<string, ((context: StepContext, step: Step) => Omit<StepResult, 'step'>) | undefined>)[step.do];
    const where = `Step ${index + 1} (${String(step.do)})`;
    if (!run) throw new CommandError(`${where} is not a step this tool knows. It knows: ${STEP_NAMES.join(', ')}.`);
    try {
      results.push({ step: step.do, ...run(context, step) });
    } catch (error) {
      if (error instanceof CommandError) throw new CommandError(`${where} could not be done. ${error.message}`);
      throw error;
    }
  });
  return results;
}

/** What is in a lesson, set out for reading: every page, every object and the box it covers. */
export interface LessonDescription {
  title: string;
  formatVersion: number;
  pages: Array<{
    number: number;
    id: string;
    size: [width: number, height: number];
    hasBackground: boolean;
    classInkStrokes: number;
    objects: Array<{
      id: string;
      type: string;
      /** What the layers panel calls it. */
      name: string;
      layer: string;
      startsHidden: boolean;
      /** True if it cannot be moved, sized or deleted until it is unlocked. */
      locked: boolean;
      /** How far it has been dragged while teaching, as `[dx, dy]` in points: `[0, 0]` if it has not been. */
      movedInClass: [dx: number, dy: number];
      /** The id of the group it is in, which its other members share, or `null` if it is in none. */
      group: string | null;
      /** The ids of the objects it shows or hides when tapped. */
      showsOrHides: string[];
      /**
       * Where a tap on it goes while teaching, or `null` if it goes nowhere. `to` is `first`, `previous`,
       * `next`, `last`, `back` or `page`. For `page`, a chosen page, `page` is that page's number now,
       * or `null` if it is no longer in the lesson, and a tap then does nothing. For the rest it is `null`.
       */
      goesTo: { to: JumpTo; page: number | null } | null;
      /** The web address a tap on it opens while teaching, or `null` if it opens none. */
      opens: string | null;
      /** How far it is turned, in degrees clockwise: 0 if it is not, and for a line, which keeps no angle. */
      turned: number;
      /**
       * The ways a picture is drawn mirrored within its box: `horizontal` for left to right, `vertical`
       * for top to bottom. Empty for one that is not, and for every other kind: a flipped line, stroke
       * or polygon has its points where the flip left them, and nothing else says it was flipped.
       */
      mirrored: Axis[];
      /**
       * The part of a picture that shows, as fractions of the whole as its file has it, or `null` if the
       * whole of it does, as it is for every other kind. The `box` is that part's.
       */
      cropped: Crop | null;
      /**
       * The marks that some or all of a text box's words have beside what the box as a whole is: any of `bold`,
       * `italic`, `underline`, `sub` for letters below the line and `super` for letters above it. Empty for a
       * box with none, and for every other kind. Which words have them is seen in a picture of the page.
       */
      marksOnWords: TextMark[];
      /**
       * The web links on words of a text box, in order: the words of each, and the address a tap on them opens
       * while teaching, in place of what a tap on the box does. Empty for a box with none, and for every other
       * kind. Two that read alike are told apart in a picture of the page.
       */
      wordLinks: Array<{ words: string; opens: string }>;
      /**
       * The words of a text box that have a color of their own, in order: the words of each stretch, and its
       * color as the file holds it. Its other words are the color of the box, but for linked words with none
       * of their own, which are drawn as a link is. Empty for a box with none, and for every other kind.
       */
      wordColors: Array<{ words: string; color: string }>;
      /**
       * The rectangle it covers where it was prepared, in points: the upright
       * rectangle around it as it is drawn, turned if it is. `null` for a kind from a newer version.
       */
      box: Bounds | null;
    }>;
  }>;
}

export function describeLesson(lesson: Lesson, measureText: TextMeasurer): LessonDescription {
  const goesTo = (object: LessonObject): LessonDescription['pages'][number]['objects'][number]['goesTo'] => {
    const does = tapActionOf(object);
    if (does?.kind !== 'jump') return null;
    const { jump } = does;
    if (jump.to !== 'page') return { to: jump.to, page: null };
    const index = lesson.pages.findIndex((page) => page.id === jump.page);
    return { to: 'page', page: index < 0 ? null : index + 1 };
  };
  const opens = (object: LessonObject): string | null => {
    const does = tapActionOf(object);
    return does?.kind === 'link' ? does.address : null;
  };
  return {
    title: lesson.title,
    formatVersion: lesson.formatVersion,
    pages: lesson.pages.map((page, index) => ({
      number: index + 1,
      id: page.id,
      size: [page.size[0], page.size[1]],
      hasBackground: page.background !== null,
      classInkStrokes: page.objects.filter(isClassInk).length,
      objects: page.objects.map((object) => ({
        id: object.id,
        type: object.type,
        name: objectName(object),
        layer: object.layer,
        startsHidden: object.hidden === true,
        locked: object.locked === true,
        movedInClass: classOffset(object),
        group: object.group ?? null,
        showsOrHides: [...tapTargets(object)],
        goesTo: goesTo(object),
        opens: opens(object),
        turned: rotationOf(object),
        mirrored: mirroredAcross(object),
        cropped: cropOf(object),
        marksOnWords: isTextObject(object) ? TEXT_MARKS.filter((mark) => runsOf(object).some((run) => hasMark(run, mark))) : [],
        wordLinks: isTextObject(object) ? linksIn(runsOf(object)).map((link) => ({ words: object.text.slice(link.start, link.end), opens: link.address })) : [],
        wordColors: isTextObject(object) ? colorsIn(runsOf(object)).map((each) => ({ words: object.text.slice(each.start, each.end), color: each.color })) : [],
        box: boundsOf(object, page, measureText),
      })),
    })),
  };
}

/** What is said of a tap that would do nothing, for each reason the model's rule gives. */
const NO_TAP: Record<NoTap, (id: string) => string> = {
  'no-action': (id) => `"${id}" does nothing when it is tapped: it shows and hides nothing, goes to no page and opens no web link.`,
  hidden: (id) => `"${id}" is hidden at that point, so it cannot be tapped.`,
  nowhere: (id) => `A tap on "${id}" has nowhere to go at that point: there is no such page, or it is the page "${id}" is on, or no tap has gone to a page yet for it to go back from.`,
};

/** What a class has come to once some objects have been tapped. */
export interface AfterTaps {
  /** What is showing. */
  shown: Shown;
  /** The number of the page the last tap that went to a page landed on, counted from 1, or `null` if none went anywhere. */
  page: number | null;
  /** The web addresses the taps would have opened in the app, in order. None was opened or fetched here: there is nobody to show a web page to. */
  opens: string[];
}

/**
 * What a class has come to once these objects have been tapped, in order,
 * from how the lesson starts. Each has to be in the lesson, and a tap on it
 * has to do something at that moment, by the rule the app's own tap goes by:
 * `tapOn`. A tap is on the object wherever it is, as if the teacher had
 * turned to its page first.
 */
export function afterTaps(lesson: Lesson, ids: readonly string[]): AfterTaps {
  let now = AS_CLASS_STARTS;
  let page: number | null = null;
  const opens: string[] = [];
  for (const id of ids) {
    const tapped = lesson.pages.flatMap((each) => each.objects).find((object) => object.id === id);
    if (!tapped) throw new CommandError(`There is no object "${id}" in this lesson.`);
    const tap = tapOn(now, lesson, tapped);
    if (tap.does === 'nothing') throw new CommandError(NO_TAP[tap.why](id));
    if (tap.does === 'jump') page = lesson.pages.indexOf(tap.to) + 1;
    if (tap.does === 'link') opens.push(tap.address);
    now = tap.then;
  }
  return { shown: now.shown, page, opens };
}
