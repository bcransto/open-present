import { clipObjects, clipOf, isInkObject, isSameColor, isShapeObject, isTextObject } from '../format';
import type { AssetMap, Clip, ImageObject, InkObject, InkPoint, Jump, LayerName, Lesson, LessonObject, Page, PolygonObject, ShapeObject, TextObject, TextRun } from '../format';
import { tapActionOf, withTapTarget } from './actions';
import type { TapDoes } from './actions';
import { alignMoves, backWithinReach, centreMoves, distributeMoves, keptInReach, limitMove, limitMoveInClass, measure, roomToDraw, toBeCentred, wholeOnPage } from './arrange';
import type { Alignment, Axis, Move } from './arrange';
import { blankPage } from './blank';
import type { Orientation } from './blank';
import { canBeCopied, coveredBy, landing } from './clipboard';
import type { Command } from './command';
import {
  addObject,
  addPage,
  batch,
  removeObjects,
  removePage,
  reorderPage,
  resizePage,
  splitObjects,
  updateObject,
} from './commands';
import type { ObjectPatch } from './commands';
import { cropPatch } from './crop';
import type { CropSides } from './crop';
import { turnedAbout } from './geometry';
import type { TextMeasurer } from './geometry';
import { CLASS_LAYER, asPrepared, canMoveInClass, classOffset, gripInClass, isClassInk, isMadeInClass } from './in-class';
import { saved, savedRun, toHundredths } from './hundredths';
import { inkRubbed, pieceOf } from './ink';
import type { PenStyle } from './ink';
import { groupedWith, leftAlone, toBeGrouped } from './groups';
import { boundsOf, canHaveTapAction, fitPatch, flipPatch, movePatch, paintOf } from './kinds';
import type { FrameChange, FrameField } from './kinds';
import { isLocked, unlockedOn } from './locks';
import type { Locks } from './locks';
import { findObject, objectsOn } from './lookup';
import { drawOrder, nextZ } from './order';
import { pictureBox } from './picture';
import type { StoredPicture } from './picture';
import { copiesOf, withoutJumpsToPages } from './references';
import type { NewCopyId } from './references';
import { resizePatch } from './resize';
import type { Handle } from './resize';
import { boxWithin, shapeBounds } from './shape';
import { cornersFrom } from './polygon';
import type { Paint, ShapeBox, ShapeStyle } from './shape';
import { restack, shiftInStack } from './stack';
import { facePatch, turnPatch } from './turn';
import type { StackPatch, StackShift } from './stack';
import { runsOf, runsReplaced, sameRuns } from './runs';
import { asSaved, coloredThroughout, hugWidth, isBlank, markedOf, markedThroughout, newTextBoxCorner, newTextBoxWidth } from './text';
import type { TextRestyle, TextStyle } from './text';
import { changeBetween } from './text-draft';

/**
 * Everything a person can do to a lesson, each as a plain function.
 *
 * Each takes the page as it stands and what is wanted, and gives back one
 * command: a single step that can be run and undone. It gives `null` when
 * there is nothing to do, so that nothing is added to the undo history.
 *
 * Nothing here knows about the screen, the selection or the tool in use. The
 * app's tools and panels call these, and so can anything else that edits a
 * lesson. An object that is made here is made the same way every time, with
 * its fields in the same order, so it is saved as the same text.
 *
 * Whatever moves, sizes, reorders or deletes objects passes over the ones that
 * are locked, as it passes over a kind that cannot be moved. Each takes `locks`,
 * which lifts that while locks are being ignored in Prep. Moving in class
 * does not: locks always hold while teaching. Restyling, hiding at the start
 * and tap actions are not stopped by a lock.
 *
 * One stroke of class ink is never locked, hidden at the start or made
 * something a button shows. The app has no row for one stroke where that
 * could be seen or undone, and class ink is drawn all together, whatever one
 * stroke says. What does those three passes over class ink.
 *
 * Copying and cutting are the two that give back something other than a
 * command, because they put something on the clipboard: a clip, which says
 * what was copied. Copying changes nothing in the lesson, so a clip is all it
 * gives. Cutting gives the clip and the command that removes what is in it.
 */

/** One step from several: `null` for none, the command itself for one, and one that runs them all for more. */
export function asOne(label: string, commands: readonly Command[]): Command | null {
  const [only] = commands;
  if (!only) return null;
  return commands.length === 1 ? only : batch(label, commands);
}

const idsOf = (objects: readonly LessonObject[]): string[] => objects.map((object) => object.id);

/**
 * Removes objects from a page, as one step. A group of one is no group: an
 * object they leave as the only one of its group has the group taken off it
 * in the same step, so that undo puts both back. Whatever removes objects
 * that could be in a group does it through here.
 */
function removed(page: Page, ids: readonly string[], label: string): Command {
  const removal = removeObjects(page.id, ids, label);
  const alone = leftAlone(page, ids).map((object) => updateObject(page.id, object.id, { group: undefined }, label));
  return alone.length > 0 ? batch(label, [removal, ...alone]) : removal;
}

// ---- Pages ----

/**
 * Adds an empty Letter page.
 *
 * @param index where it goes among the lesson's pages, counting from 0
 */
export function addBlankPage(id: string, orientation: Orientation, index: number): Command {
  return addPage(blankPage(id, orientation), index);
}

/** Deletes a page and everything on it. The command refuses the lesson's only page. */
export function deletePage(page: Page): Command {
  return removePage(page.id);
}

/**
 * Adds a copy of a page straight after it, as the page was prepared.
 * Everything on its prepared layers is copied, with ids of its own, a copied
 * button shows the copied answer, and the copy of a group is a group of its own. Nothing on the class layer comes
 * with it, and nothing on the copy has been moved in class: that happened on
 * the original.
 *
 * @param newId gives an id nothing in the lesson has, for a page (`p`), an
 *   object (`o`) or a group (`g`). It is asked for the page's first, then once
 *   for each object copied, in order, then once for each group on the page.
 */
export function duplicatePage(lesson: Lesson, page: Page, newId: (prefix: 'p' | 'o' | 'g') => string): Command {
  const id = newId('p');
  const prepared = page.objects.filter((object) => !isMadeInClass(object));
  const objects = copiesOf(prepared, newId).map(asPrepared);
  const copy: Page = { ...page, id, objects };
  return addPage(copy, lesson.pages.indexOf(page) + 1, 'Duplicate Page');
}

/**
 * Moves a page to another place among the lesson's pages. `null` if it is there already.
 *
 * @param index where it ends up, counting from 0
 */
export function movePage(lesson: Lesson, page: Page, index: number): Command | null {
  return lesson.pages.indexOf(page) === index ? null : reorderPage(page.id, index);
}

/**
 * Gives a blank page a size, as one step. `null` if it is that size already.
 * The command refuses a page from a PDF, and a size no page can be.
 *
 * Objects stay where they are, on the new page or off it. But none is left
 * further from the page than it could be dragged, so that it can always be
 * found again: one that the new size would leave out of reach is brought
 * back to there, which `backWithinReach` says. And a text box that hugs its
 * words wraps at the page's right edge, so each is measured again on the new
 * page.
 */
export function setPageSize(page: Page, typed: readonly [width: number, height: number], measureText: TextMeasurer): Command | null {
  // A size is typed, and can have any digits. What is saved is on the hundredths, as an object's size is.
  // A side given as the page already has it was not typed, and is left exactly as it is saved.
  const side = (given: number, has: number): number => (given === has ? has : saved(given));
  const size = [side(typed[0], page.size[0]), side(typed[1], page.size[1])] as const;
  const [width, height] = size;
  if (page.size[0] === width && page.size[1] === height) return null;

  const label = 'Change Page Size';
  const commands: Command[] = [resizePage(page.id, size)];
  const resized: Page = { ...page, size: [width, height] };
  for (const object of page.objects) {
    // As it will be drawn on the new page, which is what has to be within reach of it.
    const covered = boundsOf(object, resized, measureText);
    if (!covered) continue;
    const [dx, dy] = backWithinReach(covered, size);
    const moved = (dx !== 0 || dy !== 0 ? movePatch(object, dx, dy) : null) ?? {};
    const patch = measuredAgain(object, moved, width, measureText);
    if (Object.keys(patch).length > 0) commands.push(updateObject(page.id, object.id, patch, label));
  }
  return asOne(label, commands);
}

/**
 * A text box that hugs its words wraps at the page's right edge, so its saved
 * width depends on how far it is from that edge. This is a change to an
 * object with such a box's width measured again, as it will be once the
 * change is made, if that comes out different. Anything else is given the
 * change as it is: so is a box the change itself gives a width to wrap at.
 */
function measuredAgain(object: LessonObject, patch: ObjectPatch, pageWidth: number, measureText: TextMeasurer): ObjectPatch {
  if (!isTextObject(object)) return patch;
  const changed = { ...object, ...patch } as TextObject;
  if (!changed.autoWidth) return patch;
  const width = hugWidth(measureText(changed, pageWidth).width);
  return width === object.width ? patch : { ...patch, width };
}

// ---- Text ----

/**
 * Adds a text box, as typing one does. It wraps at the width a new box is
 * given, which `newTextBoxWidth` says: a share of its page, or as far as the
 * page's right edge. It hugs its words only once it is told to, with
 * `setFitsWidth`. `null` if there is nothing to see in the words.
 *
 * @param at where its top-left corner is wanted, in points. It is kept on the page, as a click is.
 * @param share how much of its page's width it is given, one of `TEXT_BOX_SHARES`
 * @param runs the marks on its words, beside what `style` makes the whole box, in the form they are kept in
 */
export function addText(
  page: Page,
  id: string,
  at: { x: number; y: number },
  words: string,
  style: TextStyle,
  share?: number,
  runs: readonly TextRun[] = [],
): Command | null {
  if (isBlank(words)) return null;
  // Wherever it is wanted, it goes where a click could have put it: on the page, and on the hundredths.
  const [x, y] = newTextBoxCorner(at.x, at.y, page.size);
  const width = newTextBoxWidth(page.size[0], x, share);
  const object: TextObject = { id, type: 'text', layer: 'middle', z: nextZ(page, 'middle'), x, y, width, text: words, ...style, ...(runs.length > 0 ? { runs: [...runs] } : {}) };
  return addObject(page.id, object, 'Add Text');
}

/**
 * The marks on a text box's words once its words are changed to others,
 * with nothing said of how: each mark stays on the letters it was on. The
 * change is taken to be one stretch of the old words with others in its
 * place, found by what the two begin and end alike, as the change to a box
 * being typed in is found.
 */
function runsFollowing(text: TextObject, words: string): readonly TextRun[] {
  const change = changeBetween(text.text, words, words.length);
  return change ? runsReplaced(runsOf(text), change.start, change.end, change.text.length) : runsOf(text);
}

/**
 * Changes a text box to what was typed in it: its words, the marks on them,
 * and its formatting if that was changed on the way. A box left with nothing
 * to see is removed. `null` if nothing is different.
 *
 * How the box's marks are written is changed only if some letter looks
 * different: a box whose letters are all as they were keeps its `bold`, its
 * `italic` and its `runs` as its file had them, however the box that was
 * typed in would have written them.
 *
 * @param style the box's own formatting. Its `bold` and `italic` are the box's own fields, laid on every letter.
 * @param measuredWidth how wide the words are now, kept only by a box that hugs them
 * @param marks what is said of the marks on the words. A list is the marks of every letter as they were typed,
 *   beside what `style` makes the whole box. Otherwise the marks the box had follow its words to where they now
 *   are, and then each of `bold` and `italic` given here is put on every letter of the box or taken off every
 *   one, and a `color` given here is made the whole box's, as `restyleText` does it: `markedThroughout` and
 *   `coloredThroughout` are the one rule for both.
 */
export function editText(page: Page, text: TextObject, words: string, style: TextStyle, measuredWidth: number, marks: readonly TextRun[] | Pick<TextRestyle, 'bold' | 'italic' | 'color'> = {}): Command | null {
  if (isBlank(words)) return removed(page, [text.id], 'Delete Text');

  const { bold, italic, color, ...look } = style;
  let marked: Pick<TextObject, 'bold' | 'italic' | 'color' | 'runs'>;
  if (isList(marks)) marked = { bold, italic, color, runs: [...marks] };
  else {
    marked = { bold, italic, color, runs: [...runsFollowing(text, words)] };
    for (const mark of ['bold', 'italic'] as const) {
      const on = marks[mark];
      if (on !== undefined) marked = markedThroughout({ text: words, ...marked }, mark, on);
    }
    if (marks.color !== undefined) marked = { ...marked, ...coloredThroughout({ text: words, ...marked }, marks.color) };
  }
  const now = asSaved(markedOf({ text: words, ...marked }), words.length, marked.color);
  const looksAsItDid = words === text.text && sameLook(now, asSaved(markedOf(text), words.length, text.color));

  const patch: Record<string, unknown> = {};
  const current = text as unknown as Record<string, unknown>;
  for (const [key, value] of Object.entries({ text: words, ...look, ...(looksAsItDid ? {} : now) })) {
    if (!isSameField(current[key], value)) patch[key] = value;
  }
  if (Object.keys(patch).length === 0) return null;
  // A box that hugs its text is re-measured, but only when something changed:
  // measuring alone must not count as an edit.
  if (text.autoWidth ?? false) patch.width = measuredWidth;
  return updateObject(page.id, text.id, patch, 'Edit Text');
}

/** True if two text boxes with the same words, each as `asSaved` says its marks, draw every letter alike: the one form a box is saved in is the same for the same look. */
function sameLook(one: Pick<TextObject, 'bold' | 'italic' | 'color' | 'runs'>, other: Pick<TextObject, 'bold' | 'italic' | 'color' | 'runs'>): boolean {
  return one.bold === other.bold && one.italic === other.italic && isSameColor(one.color, other.color) && sameRuns(one.runs ?? [], other.runs ?? []);
}

/** True for a list, said so that a list that is not to be changed is known for one too. */
const isList = (value: unknown): value is readonly unknown[] => Array.isArray(value);

/** True if a field of an object is what it would be changed to. A list, as the marks on a box's words are, is the same list if it reads the same. */
function isSameField(has: unknown, wanted: unknown): boolean {
  return has === wanted || (Array.isArray(has) && Array.isArray(wanted) && JSON.stringify(has) === JSON.stringify(wanted));
}

/**
 * Changes the formatting of the text boxes among these objects, leaving any
 * that already have it. A box that hugs its words is as wide as they are, so
 * its width is measured again in the new formatting and saved with it.
 *
 * Bold, italic and underlining here are of the whole box: every letter of
 * it is made so, or none is. For bold and italic that is the box's own
 * field, with the mark taken off every word. Underlining has no field of
 * the box's, and is a mark on all its words. `markedThroughout` says both.
 */
export function restyleText(
  page: Page,
  ids: readonly string[],
  change: TextRestyle,
  measureText: TextMeasurer,
): Command | null {
  const { bold, italic, underline, color, ...look } = change;
  const commands: Command[] = [];
  for (const text of objectsOn(page, ids).filter(isTextObject)) {
    let marked: ObjectPatch = {};
    for (const [mark, on] of Object.entries({ bold, italic, underline }) as Array<['bold' | 'italic' | 'underline', boolean | undefined]>) {
      if (on !== undefined) marked = markedThroughout({ ...text, ...marked }, mark, on);
    }
    // After the marks, since a mark put on every letter says the color the box has with it.
    if (color !== undefined) marked = { ...marked, ...coloredThroughout({ ...text, ...marked }, color) };
    const current = text as unknown as Record<string, unknown>;
    const differing = Object.fromEntries(Object.entries({ ...marked, ...look }).filter(([key, value]) => !isSameField(current[key], value)));
    if (Object.keys(differing).length === 0) continue;
    commands.push(updateObject(page.id, text.id, measuredAgain(text, differing, page.size[0], measureText), 'Change Text'));
  }
  return asOne('Change Text', commands);
}

/**
 * Sets whether a text box hugs its words or wraps at its width. One told to
 * hug them is as wide as they are from then on, so it is measured and saved
 * at that width. One told to wrap does so at the width it has. `null` for a
 * box that does as it is told already: one that wraps is left as it is
 * saved, whichever way that says so.
 */
export function setFitsWidth(page: Page, text: TextObject, fits: boolean, measureText: TextMeasurer): Command | null {
  const label = 'Change Width';
  // Absent means it wraps, so a box that wraps carries no field at all.
  if (!fits) return text.autoWidth === true ? updateObject(page.id, text.id, { autoWidth: undefined }, label) : null;
  const patch = measuredAgain(text, { autoWidth: true }, page.size[0], measureText);
  return differsFrom(text, patch) ? updateObject(page.id, text.id, patch, label) : null;
}

// ---- Shapes ----

/**
 * Adds a shape, as drawing one does: on Middle while preparing, and on the
 * class layer while teaching. It is drawn no further out than a drag draws
 * one, which `roomToDraw` says: a box that runs on past that is cut off there.
 */
export function addShape(page: Page, id: string, style: ShapeStyle, box: ShapeBox, inClass = false): Command {
  const layer = inClass ? CLASS_LAYER : 'middle';
  const within = boxWithin(box, roomToDraw(page.size, page.size, inClass));
  // A drag is wherever the pointer was on the screen. What is saved is on the hundredths: its edges, or a line's two ends.
  const [x, width] = savedRun(within.x, within.width);
  const [y, height] = savedRun(within.y, within.height);
  const shape: ShapeObject = { id, type: 'shape', layer, z: nextZ(page, layer), ...style, x, y, width, height };
  return addObject(page.id, shape, 'Add Shape');
}

/**
 * Changes the look of whatever among these objects is painted with a fill
 * and an outline, which its kind says, and the kind of the shapes among them.
 * Any that already has what is asked is left. A polygon takes a fill and an
 * outline as a shape does, and has no kind of shape to change.
 *
 * A line is saved differently from a rectangle or an ellipse: it keeps no
 * angle, and its width and height say where its far end is, so they can be
 * less than nothing. So a shape that becomes a line or stops being one is
 * changed into what the other can be: see `asLine` and `asBox`.
 */
export function restyleShapes(page: Page, ids: readonly string[], change: Partial<ShapeStyle>): Command | null {
  const label = 'Change Shape';
  const { shape: _kind, ...paint } = change;
  const commands: Command[] = [];
  for (const object of objectsOn(page, ids)) {
    if (paintOf(object) === null) continue;
    if (!isShapeObject(object)) {
      if (differsFrom(object, paint)) commands.push(updateObject(page.id, object.id, paint, label));
      continue;
    }
    if (!differsFrom(object, change)) continue;
    const wasLine = object.shape === 'line';
    const isLine = (change.shape ?? object.shape) === 'line';
    const placed = wasLine === isLine ? {} : isLine ? asLine(object) : asBox(object);
    commands.push(updateObject(page.id, object.id, { ...change, ...placed }, label));
  }
  return asOne(label, commands);
}

/**
 * Where a rectangle or an ellipse is, as a line: along its diagonal as it is
 * drawn, from its top-left corner, which it turns about and so is where it
 * was, to the corner opposite. Whatever angle it had is taken off, even one
 * of 0, which a line cannot have. Nothing to change for one that has none.
 */
function asLine(shape: ShapeObject): ObjectPatch {
  if (shape.rotation === undefined) return {};
  const [endX, endY] = turnedAbout([shape.x + shape.width, shape.y + shape.height], [shape.x, shape.y], shape.rotation);
  return { width: saved(endX - shape.x), height: saved(endY - shape.y), rotation: undefined };
}

/**
 * Where a line is, as a rectangle or an ellipse: the box it covers, whichever
 * way it ran. Nothing to change for one that ran down and to the right, whose
 * box is what it already says.
 */
function asBox(line: ShapeObject): ObjectPatch {
  if (line.width >= 0 && line.height >= 0) return {};
  const { left, top, width, height } = shapeBounds(line);
  // An edge worked out from the other end is put back on the hundredths.
  return { x: saved(left), y: saved(top), width, height };
}

/** Sets the label of the shapes among these objects. An empty label removes it. */
export function labelShapes(page: Page, ids: readonly string[], label: string): Command | null {
  const change = { label: label === '' ? undefined : label };
  return restyle(page, objectsOn(page, ids).filter(isShapeObject), change, 'Change Label');
}

/** True if any field of the change is not what the object already has. */
function differsFrom(object: LessonObject, change: ObjectPatch): boolean {
  return Object.entries(change).some(([key, value]) => (object as unknown as Record<string, unknown>)[key] !== value);
}

/** The same change to each object that does not already have it, as one step. */
function restyle(page: Page, objects: readonly LessonObject[], change: ObjectPatch, label: string): Command | null {
  return asOne(
    label,
    objects.filter((object) => differsFrom(object, change)).map((object) => updateObject(page.id, object.id, change, label)),
  );
}

// ---- Polygons ----

/**
 * Adds a polygon through these corners, as drawing one does, whether it was
 * drawn with equal sides by a drag or corner by corner: on Middle while
 * preparing, and on the class layer while teaching. Its last corner is
 * joined to its first.
 *
 * The corners are kept where a drag could have drawn them, which is on the
 * page while teaching and no more than a page clear of it while preparing,
 * and put on the hundredths, with one for each place: see `roomToDraw` and
 * `cornersFrom`. `null` if that leaves fewer than three, which is no polygon.
 *
 * @param places where its corners are, in points, in the order its sides join them
 */
export function addPolygon(
  page: Page,
  id: string,
  paint: Paint,
  places: ReadonlyArray<readonly [x: number, y: number]>,
  inClass = false,
): Command | null {
  const points = cornersFrom(places, roomToDraw(page.size, page.size, inClass));
  if (points.length < 3) return null;
  const layer = inClass ? CLASS_LAYER : 'middle';
  const { fill, stroke, strokeWidth } = paint;
  const polygon: PolygonObject = { id, type: 'polygon', layer, z: nextZ(page, layer), fill, stroke, strokeWidth, points };
  return addObject(page.id, polygon, 'Add Polygon');
}

// ---- Pictures ----

/**
 * Adds a picture, as choosing, dropping or pasting one does: on Middle, on
 * top. Its file is in the lesson already, and this only places it, so the
 * same file can be placed any number of times.
 *
 * How big it is, and how a place is turned into a box that is on the page,
 * is `pictureBox` to say. A picture that was dropped has its middle where it
 * was dropped, even exactly on another. One given no place goes in the middle
 * of the page, and steps aside from a picture that is exactly there, as a
 * paste does, so that adding the same picture twice does not hide the first.
 *
 * @param stored the picture's file in the lesson, and the size of the picture in it
 * @param at where its middle goes, in points, or `null` for the middle of the page
 */
export function addPicture(
  page: Page,
  id: string,
  stored: StoredPicture,
  at: readonly [x: number, y: number] | null,
  measureText: TextMeasurer,
): Command {
  const box = pictureBox(page.size, stored, at ?? undefined);
  const picture: ImageObject = { id, type: 'image', layer: 'middle', z: nextZ(page, 'middle'), ...box, asset: stored.asset };
  const label = 'Add Picture';
  if (at) return addObject(page.id, picture, label);
  const [[dx, dy] = [0, 0]] = landing(page, [picture], measureText);
  return addObject(page.id, { ...picture, ...movePatch(picture, dx, dy) }, label);
}

/**
 * Crops a picture to the part of it that is to show, as one step: what its
 * crop handles were left at. What shows stays where it was on the page and as
 * big as it was, and the file is kept whole, so a later crop can show any of
 * it again. A picture cropped back to the whole carries no crop. What this
 * does to the picture is `cropPatch` to say.
 *
 * `null` for anything but a picture, for one that is locked, and when the
 * part is the one that shows already. A picture that is off the page is
 * moved only if the crop leaves none of it within reach of the page: see
 * `keptInReach`.
 */
export function cropPicture(
  page: Page,
  object: LessonObject,
  shows: CropSides,
  measureText: TextMeasurer,
  locks: Locks = 'kept',
): Command | null {
  if (isLocked(object, locks)) return null;
  const patch = cropPatch(object, shows);
  return patch && updateObject(page.id, object.id, keptInReach(object, patch, page, measureText), 'Crop');
}

// ---- Ink ----

/**
 * Adds a stroke of ink: permanent ink on Upper, as drawn while preparing, or
 * class ink on the class layer, as drawn while teaching.
 *
 * @param id from the lesson's ids for objects, or for class ink, to match `kind`
 */
export function drawStroke(page: Page, id: string, kind: 'permanent' | 'class', pen: PenStyle, points: InkPoint[]): Command {
  const { color, width } = pen;
  const layer = kind === 'class' ? CLASS_LAYER : 'upper';
  const stroke: InkObject = { id, type: 'ink', layer, z: nextZ(page, layer), color, width, points };
  return addObject(page.id, stroke, 'Draw');
}

/**
 * What is left of each stroke an eraser has touched so far in one rub, from
 * its press to its lift, by the stroke's id: the runs of points left of it,
 * as the stroke's own points are, and none for a stroke that is all gone. A
 * stroke the eraser has not touched is not in it.
 */
export type Rubbed = ReadonlyMap<string, readonly InkPoint[][]>;

/**
 * What an eraser has left of a page's strokes once it has moved on from one
 * point to another: class ink always, and permanent ink too when asked. It
 * takes only what it touches, which `pointsLeft` says. A locked stroke is
 * passed over. A turned stroke is rubbed where it is drawn.
 *
 * A rub is this again and again, from each place the eraser was to the next,
 * each going on from what the last left. Nothing in the lesson is changed by
 * it: `rubOut` does that, once, when the eraser lifts. The very record it
 * was given comes back if the eraser touched nothing more.
 *
 * @param rubbed what the rub has left so far: nothing, before it has touched anything
 * @param radius how far the eraser reaches, in points
 */
export function rubbedBy(
  page: Page,
  rubbed: Rubbed,
  from: readonly [number, number],
  to: readonly [number, number],
  radius: number,
  permanentToo: boolean,
  locks: Locks = 'kept',
): Rubbed {
  let now: Map<string, readonly InkPoint[][]> | null = null;
  for (const object of page.objects) {
    if (!isInkObject(object) || !(permanentToo || isClassInk(object)) || isLocked(object, locks)) continue;
    const left = rubbed.get(object.id) ?? [object.points];
    const leftNow = inkRubbed(object, left, from, to, radius);
    if (leftNow !== left) (now ??= new Map(rubbed)).set(object.id, leftNow);
  }
  return now ?? rubbed;
}

/**
 * Rubs out what an eraser took in one rub, whether of class ink or
 * permanent, as one step. A stroke with nothing left is removed. One with a
 * part left is that part. One left in several parts is the first of them,
 * and each of the others is a stroke of its own, with a new id, that is as
 * the stroke was in all but its points: its colour and width, its layer and
 * its place in it, its turn, its group, whether it starts hidden. A button
 * that showed the stroke shows them all. Each part is drawn where it was,
 * which for a turned stroke `pieceOf` sees to.
 *
 * A locked stroke is passed over, and so is anything but ink. `null` if
 * that leaves nothing to do: no stroke was touched, or each is as it was.
 *
 * @param rubbed what `rubbedBy` says is left of each stroke the rub touched
 * @param newId gives an id nothing in the lesson has, for permanent ink (`o`) or class ink (`k`). It
 *   is asked once for each part after the first, stroke by stroke in the order they are on the page.
 */
export function rubOut(page: Page, rubbed: Rubbed, newId: (prefix: 'o' | 'k') => string, locks: Locks = 'kept'): Command | null {
  const label = 'Erase';
  const commands: Command[] = [];
  const gone: string[] = [];
  /** What each stroke that is cut, and not all gone, becomes. All of them are one change: see `splitObjects`. */
  const cut = new Map<string, InkObject[]>();
  for (const stroke of page.objects) {
    const left = rubbed.get(stroke.id);
    if (!left || !isInkObject(stroke) || isLocked(stroke, locks)) continue;
    if (left.length === 0) {
      gone.push(stroke.id);
      continue;
    }
    if (left.length === 1 && left[0] === stroke.points) continue;
    const parts = left.map((run, index): InkObject => ({ ...stroke, ...(index > 0 ? { id: newId(isClassInk(stroke) ? 'k' : 'o') } : {}), points: pieceOf(stroke, run) }));
    cut.set(stroke.id, parts);
  }
  if (cut.size > 0) commands.push(splitObjects(page.id, cut, label));
  if (gone.length > 0) commands.push(removed(page, gone, label));
  return asOne(label, commands);
}

/** Removes the class ink from a page, and nothing else on the class layer. `null` if it has none. Class ink is in no group. */
export function wipeClassInk(page: Page): Command | null {
  const found = idsOf(page.objects.filter(isClassInk));
  return found.length > 0 ? removeObjects(page.id, found, 'Clear Class Ink') : null;
}

/**
 * Takes a page back to how it was prepared, for the next class: everything
 * moved while teaching goes back to its own place, and everything on the
 * class layer goes, as one step. A locked object goes back, and goes, too: it
 * may have been moved, or drawn in class, before it was locked. `null` if
 * nothing was moved and the class layer is empty.
 */
export function resetPage(page: Page): Command | null {
  const label = 'Reset Page';
  const madeInClass = idsOf(page.objects.filter(isMadeInClass));
  const commands = page.objects
    .filter((object) => object.movedInClass !== undefined && !isMadeInClass(object))
    .map((object) => updateObject(page.id, object.id, { movedInClass: undefined }, label));
  if (madeInClass.length > 0) commands.push(removed(page, madeInClass, label));
  // Always a step of its own, so that even ink alone is undone as Reset Page.
  return commands.length > 0 ? batch(label, commands) : null;
}

/**
 * Takes every page of a lesson back to how it was prepared, for the next
 * class, as one step: what `resetPage` does to a page, done to them all.
 * What a reset takes and puts back is that function's to say, and only its.
 * `null` if no page has anything moved or anything on its class layer.
 */
export function resetLesson(lesson: Lesson): Command | null {
  const commands = lesson.pages.flatMap((page) => resetPage(page) ?? []);
  // Always a step of its own, so that even one page's worth is undone as Reset Lesson.
  return commands.length > 0 ? batch('Reset Lesson', commands) : null;
}

// ---- Moving and arranging ----

/**
 * Moves each object by its own amount, as one step. A kind of object that
 * cannot be moved is passed over. A text box that hugs its words, moved
 * across, is measured again where it ends up.
 *
 * None is left further off the page than a drag would leave it, which
 * `backWithinReach` says: lined up with something that is off the page and
 * wider than itself, an object could otherwise land beyond where one may be.
 */
export function moveEach(page: Page, moves: readonly Move[], label: string, measureText: TextMeasurer): Command | null {
  const commands: Command[] = [];
  for (const move of moves) {
    const { id } = move;
    const object = findObject(page, id);
    const covered = object && boundsOf(object, page, measureText);
    const [backX, backY] = covered ? backWithinReach({ ...covered, left: covered.left + move.dx, top: covered.top + move.dy }, page.size) : [0, 0];
    const [dx, dy] = [move.dx + backX, move.dy + backY];
    // The new place is rounded to a hundredth of a point, so that a measured
    // size does not put a long tail of digits in the file.
    const patch = object && movePatch(object, dx, dy);
    if (!object || !patch) continue;
    // A move straight up or down cannot change how far it is from the right edge.
    commands.push(updateObject(page.id, id, dx === 0 ? patch : measuredAgain(object, patch, page.size[0], measureText), label));
  }
  return asOne(label, commands);
}

/**
 * Moves these objects together by one amount, as dragging them does. The move
 * is cut short as a drag is, so that none of them is left further off the
 * page than `reachOf` allows. `null` if nothing moves: a move of no distance,
 * which `limitMove` says, and that is less than half a hundredth each way.
 */
export function moveObjects(
  page: Page,
  ids: readonly string[],
  dx: number,
  dy: number,
  measureText: TextMeasurer,
  locks: Locks = 'kept',
): Command | null {
  const moving = measure(unlockedOn(page, ids, locks), page, measureText);
  const [byX, byY] = limitMove(
    moving.map(({ bounds }) => bounds),
    [dx, dy],
    page.size,
  );
  if (byX === 0 && byY === 0) return null;
  return moveEach(
    page,
    moving.map(({ id }) => ({ id, dx: byX, dy: byY })),
    'Move',
    measureText,
  );
}

/**
 * Moves objects together by one amount while teaching, as dragging them does.
 * A prepared object keeps its own place, which is where it was prepared: the
 * amount is added to how far it has been moved in class, to a hundredth of a
 * point as other moves are. One moved back to exactly where it started
 * carries no field for it. An object on the class layer was never prepared
 * anywhere, so it is simply moved.
 *
 * Only what a drag while teaching picks up is moved. Ink is passed over, and
 * so is a locked object: locks always hold while teaching. The move is cut
 * short as a drag while teaching is, so that what is moved can still be taken
 * hold of on the page: see `limitMoveInClass`. `null` if nothing moves.
 *
 * @param pressed where on the page the press landed that began the drag, for a move that a press began
 */
export function moveInClass(page: Page, ids: readonly string[], dx: number, dy: number, measureText: TextMeasurer, pressed?: readonly [number, number]): Command | null {
  const moving = objectsOn(page, ids).filter(canMoveInClass).flatMap((object) => {
    const grip = gripInClass(object, page, measureText);
    return grip ? [{ object, grip }] : [];
  });
  const [byX, byY] = limitMoveInClass(
    moving.map(({ grip }) => grip),
    [dx, dy],
    page.size,
    pressed,
  );

  const label = 'Move';
  const commands: Command[] = [];
  for (const { object } of moving) {
    if (isMadeInClass(object)) {
      const patch = byX === 0 && byY === 0 ? null : movePatch(object, byX, byY);
      if (patch) commands.push(updateObject(page.id, object.id, patch, label));
      continue;
    }
    const [wasX, wasY] = classOffset(object);
    const x = toHundredths(wasX + byX);
    const y = toHundredths(wasY + byY);
    if (x === wasX && y === wasY) continue;
    const movedInClass: [number, number] | undefined = x === 0 && y === 0 ? undefined : [x, y];
    commands.push(updateObject(page.id, object.id, { movedInClass }, label));
  }
  return asOne(label, commands);
}

/**
 * Lines these objects up with each other. `null` if they already are, or there are fewer than two.
 * A locked one takes no part: the others line up among themselves.
 */
export function alignObjects(
  page: Page,
  ids: readonly string[],
  how: Alignment,
  measureText: TextMeasurer,
  locks: Locks = 'kept',
): Command | null {
  return moveEach(page, alignMoves(measure(unlockedOn(page, ids, locks), page, measureText), how), 'Align', measureText);
}

/**
 * Puts these objects in the middle of the page, across it or down it, as one block: see `centreMoves`.
 * `null` if they are there already, or there are none. A locked one takes no part: the others are
 * centred as the block they make without it.
 */
export function centreOnPage(
  page: Page,
  ids: readonly string[],
  axis: Axis,
  measureText: TextMeasurer,
  locks: Locks = 'kept',
): Command | null {
  return moveEach(page, centreMoves(toBeCentred(page, ids, measureText, locks), page.size, axis), 'Center on Page', measureText);
}

/**
 * Spaces these objects out evenly. `null` if they already are, or there are fewer than three.
 * A locked one takes no part: the others are spaced out among themselves.
 */
export function distributeObjects(
  page: Page,
  ids: readonly string[],
  axis: Axis,
  measureText: TextMeasurer,
  locks: Locks = 'kept',
): Command | null {
  return moveEach(page, distributeMoves(measure(unlockedOn(page, ids, locks), page, measureText), axis), 'Distribute', measureText);
}

/**
 * Sets one of the numbers typed to place or size an object. `null` for a kind
 * of object that does not have it, for one that is locked, and when it is
 * the number the object has already.
 */
export function setFrameField(
  page: Page,
  object: LessonObject,
  field: FrameField,
  value: number,
  measureText: TextMeasurer,
  locks: Locks = 'kept',
): Command | null {
  if (isLocked(object, locks)) return null;
  return fitted(page, object, { [field]: value }, field === 'x' || field === 'y' ? 'Move' : 'Resize', measureText);
}

/**
 * Resizes an object as dragging one of its handles to a point on its page
 * does, as one step. The handle is kept within reach of the page and the object no smaller
 * than its kind can be, and what the drag arrives at does to the object what
 * a typed size does: that is all worked out in `resizePatch`, which is also
 * what shows the object resized while the drag is under way. `null` for a
 * handle the object does not have, for an object that is locked, and when
 * the handle is left where it was.
 *
 * @param to where the handle is dragged to, in points
 * @param keepProportions true if a rectangle, an ellipse, a polygon or a picture dragged
 *   by a corner is to stay the shape it was, and a line to keep its
 *   direction. Which of those Shift asks for is `keepsProportions` to say.
 */
export function resizeObject(
  page: Page,
  object: LessonObject,
  handle: Handle,
  to: readonly [x: number, y: number],
  keepProportions: boolean,
  measureText: TextMeasurer,
  locks: Locks = 'kept',
): Command | null {
  if (isLocked(object, locks)) return null;
  const patch = resizePatch(object, handle, to, keepProportions, page, measureText);
  return patch && differsFrom(object, patch) ? updateObject(page.id, object.id, patch, 'Resize') : null;
}

/**
 * Fits an object to new numbers for its place and size, as one step. What
 * that does to each kind of object, and how small one can be made, is its
 * kind's to say. A text box that hugs its words, moved across, is measured
 * again where it ends up. `null` for a kind of object that does not have one
 * of the numbers, and when nothing about the object would change.
 *
 * Numbers that would leave the object further off its page than one may be
 * are taken as far as that and no further, as a typed size smaller than its
 * kind can be is taken as the smallest: `keptInReach` brings it back.
 */
function fitted(page: Page, object: LessonObject, to: FrameChange, label: string, measureText: TextMeasurer): Command | null {
  const fit = fitPatch(object, to);
  if (!fit) return null;
  // Only a move across can change how far a box is from the page's right edge.
  const patch = keptInReach(object, to.x === undefined ? fit : measuredAgain(object, fit, page.size[0], measureText), page, measureText);
  return differsFrom(object, patch) ? updateObject(page.id, object.id, patch, label) : null;
}

// ---- Turning and flipping ----

/*
 * One object at a time, as one is resized. What a turn or a flip does to each
 * kind of object is its kind's to say, in the table of kinds. A stroke of
 * class ink is never turned or flipped: it is not picked up one at a time.
 */

/**
 * Turns an object about its middle by an amount, in degrees clockwise, as
 * dragging its turning handle does, as one step. Its size is not changed and
 * its middle stays where it is. A text box, a rectangle, an ellipse, a
 * picture, a stroke of ink or a polygon saves the angle it ends at. A line
 * has its ends moved. `null` for no turn, for an object that is locked, and for a kind
 * from a newer build.
 */
export function turnObject(
  page: Page,
  object: LessonObject,
  degrees: number,
  measureText: TextMeasurer,
  locks: Locks = 'kept',
): Command | null {
  if (isLocked(object, locks) || isClassInk(object)) return null;
  const patch = turnPatch(object, degrees, page, measureText);
  return patch && differsFrom(object, patch) ? updateObject(page.id, object.id, patch, 'Turn') : null;
}

/**
 * Turns an object to an angle, in degrees clockwise, as typing one does, as
 * one step. Any number will do: 400 is 40, and -30 is 330. A line typed
 * level or upright is exactly that. `null` if that leaves it as it is, for
 * an object that is locked, and for a kind from a newer build.
 */
export function setAngle(
  page: Page,
  object: LessonObject,
  angle: number,
  measureText: TextMeasurer,
  locks: Locks = 'kept',
): Command | null {
  if (isLocked(object, locks) || isClassInk(object)) return null;
  const patch = facePatch(object, angle, page, measureText);
  return patch && differsFrom(object, patch) ? updateObject(page.id, object.id, patch, 'Turn') : null;
}

/**
 * Flips a line, a stroke of ink, a polygon or a picture within the box
 * around it, left to right (`horizontal`) or top to bottom (`vertical`), as
 * one step. What a flip does to each is its kind's to say: the first three
 * have their points mirrored, and a picture saves that it is drawn mirrored.
 * `null` for a kind of object that is not flipped, for one that is locked,
 * and when flipping leaves it as it was, as a level line flipped top to
 * bottom is. One that the flip would leave out of reach of the page is
 * brought back within it, with the allowance for rounding that `keptInReach`
 * gives and no more.
 */
export function flipObject(page: Page, object: LessonObject, across: Axis, measureText: TextMeasurer, locks: Locks = 'kept'): Command | null {
  if (isLocked(object, locks) || isClassInk(object)) return null;
  const flipped = flipPatch(object, across);
  if (!flipped || !differsFrom(object, flipped)) return null;
  return updateObject(page.id, object.id, keptInReach(object, flipped, page, measureText), 'Flip');
}

// ---- Layers and order ----

/*
 * Nothing is moved onto the class layer: it holds only what was made while
 * teaching. Moving something off it, onto a prepared layer, is how it is kept.
 */

/**
 * Moves objects to a place in a layer, as dropping their rows in the layers
 * panel does. `null` for the class layer. A locked one stays in its layer
 * and its place there, and the others go without it.
 *
 * @param index where they go in the layer, counting from 0 at the top among
 *   the objects that are not being moved
 */
export function restackObjects(
  page: Page,
  ids: readonly string[],
  layer: LayerName,
  index: number,
  locks: Locks = 'kept',
): Command | null {
  if (layer === CLASS_LAYER) return null;
  return stack(page, restack(page.objects, idsOf(unlockedOn(page, ids, locks)), layer, index), 'Reorder');
}

/** Moves objects to the top of another layer. `null` for the class layer. */
export function sendToLayer(page: Page, ids: readonly string[], layer: LayerName, locks: Locks = 'kept'): Command | null {
  if (layer === CLASS_LAYER) return null;
  return stack(page, restack(page.objects, idsOf(unlockedOn(page, ids, locks)), layer, 0), 'Change Layer');
}

/** Moves objects up or down within their layer. */
export function shiftObjects(page: Page, ids: readonly string[], shift: StackShift, locks: Locks = 'kept'): Command | null {
  return stack(page, shiftInStack(page.objects, idsOf(unlockedOn(page, ids, locks)), shift), 'Reorder');
}

function stack(page: Page, patches: readonly StackPatch[], label: string): Command | null {
  return asOne(
    label,
    patches.map(({ id, layer, z }) => updateObject(page.id, id, { layer, z }, label)),
  );
}

// ---- Removing, locking, hiding and tap actions ----

/** Removes these objects, and takes them off anything that showed or hid them. `null` if none is on the page. */
export function deleteObjects(page: Page, ids: readonly string[], locks: Locks = 'kept'): Command | null {
  const found = idsOf(unlockedOn(page, ids, locks));
  return found.length > 0 ? removed(page, found, 'Delete') : null;
}

/**
 * Locks objects, so that they stay where they are while preparing and while
 * teaching, or unlocks them. Locking everything on a page is this with every
 * id on it: class ink is passed over. `null` if each is already as asked.
 */
export function setLocked(page: Page, ids: readonly string[], locked: boolean): Command | null {
  const label = locked ? 'Lock' : 'Unlock';
  // Absent means unlocked, so an unlocked object carries no field at all.
  const change = { locked: locked ? true : undefined };
  return restyle(
    page,
    objectsOn(page, ids).filter((object) => !isClassInk(object)),
    change,
    label,
  );
}

/** Sets whether an object is hidden when the lesson starts. `null` for a stroke of class ink. */
export function setStartsHidden(page: Page, id: string, hidden: boolean): Command | null {
  if (isClassInkOn(page, id)) return null;
  // Absent means shown, so a shown object carries no field at all.
  return updateObject(page.id, id, { hidden: hidden ? true : undefined }, hidden ? 'Hide at Start' : 'Show at Start');
}

/**
 * Adds an object to the ones another shows or hides when tapped, or takes it
 * out. `null` when asked to add a stroke of class ink, to add the object
 * itself, or to add anything to a kind of object that takes no tap, which
 * its kind says: the Action controls offer none of those. Taking one out is
 * never stopped, so that a file made elsewhere can be put right.
 *
 * An object does one thing when it is tapped. So one that is given something
 * to show or hide no longer jumps or opens a web link, in the same step.
 */
export function setTapTarget(page: Page, button: LessonObject, targetId: string, included: boolean): Command | null {
  if (included && (!canHaveTapAction(button) || targetId === button.id || isClassInkOn(page, targetId))) return null;
  const onTap = withTapTarget(button, targetId, included);
  // Given something to show or hide, that is the one thing it does. Taking a target out leaves the rest as it is.
  return updateObject(page.id, button.id, included ? { ...NO_TAP_ACTION, onTap } : { onTap }, 'Change Action');
}

/**
 * Makes a tap on an object go to a page, in place of whatever it did. `null`
 * if it jumps there already, for a kind of object that takes no tap, and for
 * a jump to a chosen page that is not in the lesson or is the page the
 * object is on: the Action controls offer none of those.
 */
export function setJump(lesson: Lesson, page: Page, object: LessonObject, jump: Jump): Command | null {
  if (!canHaveTapAction(object)) return null;
  if (jump.to === 'page' && (jump.page === page.id || !lesson.pages.some((each) => each.id === jump.page))) return null;
  const now = soleAction(object);
  if (now?.kind === 'jump' && now.jump.to === jump.to && (jump.to !== 'page' || (now.jump.to === 'page' && now.jump.page === jump.page))) return null;
  return updateObject(page.id, object.id, { ...NO_TAP_ACTION, jump }, 'Change Action');
}

/**
 * Makes a tap on an object open a web address, in place of whatever it did.
 * `null` if it opens that address already, and for a kind of object that
 * takes no tap. The command refuses an address a lesson may not hold: what
 * is typed is made one first, by `linkFrom`.
 */
export function setLink(page: Page, object: LessonObject, address: string): Command | null {
  if (!canHaveTapAction(object)) return null;
  const now = soleAction(object);
  if (now?.kind === 'link' && now.address === address) return null;
  return updateObject(page.id, object.id, { ...NO_TAP_ACTION, link: address }, 'Change Action');
}

/** Takes off whatever an object does when it is tapped, all of it. `null` if it does nothing. */
export function clearTapAction(page: Page, object: LessonObject): Command | null {
  if (object.onTap === undefined && object.jump === undefined && object.link === undefined) return null;
  return updateObject(page.id, object.id, NO_TAP_ACTION, 'Change Action');
}

/**
 * Every field that says what a tap does, taken off. An object does one thing
 * when it is tapped, so whatever gives it an action starts from this.
 */
const NO_TAP_ACTION = { onTap: undefined, jump: undefined, link: undefined } satisfies ObjectPatch;

/** What an object does when tapped, if that is all it holds: `null` for one that does nothing, and for one from elsewhere that holds more than one action, which any change puts right. */
function soleAction(object: LessonObject): TapDoes | null {
  const held = [object.onTap, object.jump, object.link].filter((each) => each !== undefined).length;
  return held === 1 ? tapActionOf(object) : null;
}

function isClassInkOn(page: Page, id: string): boolean {
  const object = findObject(page, id);
  return object !== undefined && isClassInk(object);
}

// ---- Groups ----

/*
 * A group is an id its members share, and nothing more: see `groups`, which
 * says what is grouped with what. Grouping moves nothing, so a lock does not
 * stop it. Class ink is never in a group.
 */

/**
 * Makes one group of these objects, as one step. They stay ordinary objects,
 * each in its own layer and place. Whatever one of them was grouped with
 * comes too, so that grouping things already in groups makes one group.
 * What cannot be grouped stays out: a kind of object from a newer build. If
 * that leaves one the only member of the group the rest came from, the
 * group is taken off it in the same step, as when members are removed.
 * `null` for fewer than two objects that can be grouped, and for objects
 * that are one group already.
 *
 * @param newId gives an id no group in the lesson has. It is asked only if there is something to do.
 */
export function groupObjects(page: Page, ids: readonly string[], newId: () => string): Command | null {
  const members = toBeGrouped(page, ids);
  if (members.length === 0) return null;
  const label = 'Group';
  const group = newId();
  // Whatever of an old group could not come, and is left the only one in it, is in no group.
  const alone = leftAlone(page, idsOf(members));
  return batch(label, [
    ...members.map((member) => updateObject(page.id, member.id, { group }, label)),
    ...alone.map((object) => updateObject(page.id, object.id, { group: undefined }, label)),
  ]);
}

/**
 * Takes these objects out of their groups, and every other member of those
 * groups with them, as one step: the groups are no more. `null` if none of
 * them is in a group.
 */
export function ungroupObjects(page: Page, ids: readonly string[]): Command | null {
  // Absent means in no group, so an object in none carries no field at all.
  return restyle(page, groupedWith(page, ids), { group: undefined }, 'Ungroup');
}

// ---- Copy, cut, paste and duplicate ----

/*
 * What can be copied, and where a pasted copy lands, are rules of their own
 * in `clipboard`. What a copy keeps of its original is here, in `copiesOnto`.
 */

/**
 * What copying these objects puts on the clipboard: the ones that can be
 * copied, as they are, in the order they sit on the page, with the files
 * they need, which is a picture's file. A locked object is copied like any
 * other. `null` if none of them can be copied.
 *
 * @param assets the lesson's files, which the copied pictures' files are taken from
 */
export function copyObjects(page: Page, ids: readonly string[], assets: AssetMap): Clip | null {
  const objects = objectsOn(page, ids).filter(canBeCopied);
  return objects.length > 0 ? clipOf(page, objects, assets) : null;
}

/**
 * Cuts objects: what goes on the clipboard, and the step that removes it from
 * the page. A cut holds exactly what it removes. So a locked object, which
 * is not removed, is not copied either, and neither is anything that cannot
 * be copied, which stays on the page. `null` if that leaves nothing.
 *
 * @param assets the lesson's files, which the cut pictures' files are taken from
 */
export function cutObjects(page: Page, ids: readonly string[], assets: AssetMap, locks: Locks = 'kept'): { clip: Clip; command: Command } | null {
  const objects = unlockedOn(page, ids, locks).filter(canBeCopied);
  if (objects.length === 0) return null;
  return { clip: clipOf(page, objects, assets), command: removed(page, idsOf(objects), 'Cut') };
}

/**
 * Adds copies of what a clip holds to a page, as one step. See `copiesOnto`
 * for what a copy is and where it lands. `null` if the clip holds nothing
 * that can be pasted.
 *
 * The files the clip brings are not added here, since a lesson's files are
 * no part of what a step changes or undoes: whoever pastes hands them to the
 * lesson first, with `LessonDocument.takeAssets`.
 *
 * @param newId gives an id nothing in the lesson has, for an object (`o`) or a group (`g`). It is asked once
 *   for each object pasted, from the bottom one up, and then once for each group among them.
 * @param from where the clip was copied from, which decides whether a jump to a chosen page is kept: see `CopiedFrom`
 */
export function pasteObjects(page: Page, clip: Clip, newId: NewCopyId, measureText: TextMeasurer, from: CopiedFrom = 'elsewhere'): Command | null {
  return added(page, copiesOnto(page, fromClip(clip, from), newId, measureText, (copies) => landing(page, copies, measureText)), 'Paste');
}

/**
 * Where what a clip holds was copied from: this lesson, or anywhere else.
 * Nothing in a clip says, so whoever pastes it does: only whoever put it on
 * the clipboard knows it for its own. A clip is taken to be from elsewhere
 * unless it is said to be from here.
 */
export type CopiedFrom = 'this-lesson' | 'elsewhere';

/**
 * What a clip holds, as it is pasted. One from another lesson loses its
 * jumps to chosen pages: those pages are in the lesson it came from, and a
 * page here with the same id is another page.
 */
function fromClip(clip: Clip, from: CopiedFrom): readonly LessonObject[] {
  return from === 'this-lesson' ? clipObjects(clip) : withoutJumpsToPages(clipObjects(clip));
}

/**
 * Adds copies of what a clip holds to a page, with the top-left corner of the
 * rectangle they cover together at a point, as one step: a paste that is told
 * where to land, as an item dragged out of the library is. See `copiesOnto`
 * for what a copy is. `null` if the clip holds nothing that can be pasted.
 *
 * They land where they are put, even exactly on another object: they do not
 * step aside as a paste does. But they are first moved by as little as keeps
 * the whole of them on the page, as a dropped picture is, and start at the
 * page's corner if they are bigger than it. They keep their places among
 * themselves.
 *
 * The rectangle they cover is the model's to say: see `coveredBy`.
 *
 * What is placed so comes out of the library or goes into it, which is never
 * the lesson it was copied in, so a jump to a chosen page is not kept: see
 * `CopiedFrom`.
 *
 * The files the clip brings are not added here: see `pasteObjects`.
 *
 * @param at where the corner is wanted, in points
 * @param newId gives an id nothing in the lesson has, for an object (`o`) or a group (`g`). It is asked once
 *   for each object pasted, from the bottom one up, and then once for each group among them.
 */
export function placeObjects(
  page: Page,
  clip: Clip,
  at: readonly [x: number, y: number],
  newId: NewCopyId,
  measureText: TextMeasurer,
): Command | null {
  const covered = coveredBy(clip, measureText);
  if (!covered) return null;
  const dx = wholeOnPage(at[0], covered.width, page.size[0]) - covered.left;
  const dy = wholeOnPage(at[1], covered.height, page.size[1]) - covered.top;
  const landingOf = (copies: readonly LessonObject[]): Array<[dx: number, dy: number]> => copies.map(() => [dx, dy]);
  return added(page, copiesOnto(page, fromClip(clip, 'elsewhere'), newId, measureText, landingOf), 'Paste');
}

/**
 * Adds copies of these objects to their own page, as one step: what copying
 * them and pasting at once would do, without touching the clipboard. So each
 * copy is ten points down and to the right of its original. `null` if none
 * of them can be copied.
 *
 * @param newId gives an id nothing in the lesson has, for an object (`o`) or a group (`g`). It is asked once
 *   for each object copied, from the bottom one up, and then once for each group among them.
 */
export function duplicateObjects(page: Page, ids: readonly string[], newId: NewCopyId, measureText: TextMeasurer): Command | null {
  return added(page, copiesOnto(page, objectsOn(page, ids), newId, measureText, (copies) => landing(page, copies, measureText)), 'Duplicate');
}

/**
 * Adds copies of these objects to their own page, each as far from its
 * original as the objects were dragged, as one step: what dragging them with
 * Option held does. The originals stay where they are. See `copiesOnto` for
 * what a copy is.
 *
 * A copy lands where it was dropped, even exactly on another object: that is
 * where it was put, so it does not step aside as a paste does. The drag is cut
 * short as a move of the same objects is, so that no copy is left out of
 * reach of the page. A locked object is copied with the rest, as duplicating
 * copies it, though a plain drag would leave it behind.
 *
 * `null` if none of them can be copied, and for no distance at all, which
 * `limitMove` says as it does for a move: a copy left exactly on its original
 * could not be seen to be there.
 *
 * @param newId gives an id nothing in the lesson has, for an object (`o`) or a group (`g`). It is asked once
 *   for each object copied, from the bottom one up, and then once for each group among them.
 */
export function dragCopies(
  page: Page,
  ids: readonly string[],
  dx: number,
  dy: number,
  newId: NewCopyId,
  measureText: TextMeasurer,
): Command | null {
  const originals = objectsOn(page, ids).filter(canBeCopied);
  const by = limitMove(
    measure(originals, page, measureText).map(({ bounds }) => bounds),
    [dx, dy],
    page.size,
  );
  if (by[0] === 0 && by[1] === 0) return null;
  return added(
    page,
    copiesOnto(page, originals, newId, measureText, (copies) => copies.map(() => by)),
    'Duplicate',
  );
}

/** These objects added to a page as one step, in order. `null` for none. */
function added(page: Page, objects: readonly LessonObject[], label: string): Command | null {
  return asOne(
    label,
    objects.map((object) => addObject(page.id, object, label)),
  );
}

/**
 * Copies of these objects as they are added to a page, in the order they are
 * drawn in, bottom first. Whatever cannot be copied is left out.
 *
 *   - Each has a new id, and a link from one of them to another points at the
 *     other's copy. A link to anything else is left out.
 *   - The copies of objects that were grouped together are a group of their
 *     own, and no part of the group they were copied from. A member copied
 *     without any other of its group is in no group.
 *   - Each is as its original was prepared: whether it starts hidden is kept,
 *     and how far it was dragged in class is not. It is not locked, even if
 *     its original is, so that it can be put where it is wanted.
 *   - Each is in the layer its original is in, on top of what is there, in
 *     the order they had among themselves. One from the class layer goes on
 *     Middle: nothing is put on the class layer while preparing.
 *   - Where each lands is for whoever adds them to say. A text box that hugs
 *     its words is measured where it lands, as the page's right edge wraps it.
 *
 * @param landingOf says how far across and down each copy is moved from where
 *   its original was, given the copies in order as they are before that
 */
function copiesOnto(
  page: Page,
  objects: readonly LessonObject[],
  newId: NewCopyId,
  measureText: TextMeasurer,
  landingOf: (copies: readonly LessonObject[]) => ReadonlyArray<readonly [dx: number, dy: number]>,
): LessonObject[] {
  const originals = drawOrder(objects.filter(canBeCopied));
  const onTop = new Map<LayerName, number>();
  const copies = copiesOf(originals, newId).map((copy): LessonObject => {
    const { locked: _locked, ...free } = asPrepared(copy);
    const layer = isMadeInClass(free) ? 'middle' : free.layer;
    const z = onTop.get(layer) ?? nextZ(page, layer);
    onTop.set(layer, z + 1);
    return { ...free, layer, z };
  });

  const moves = landingOf(copies);
  return copies.map((copy, index) => {
    const [dx, dy] = moves[index]!;
    const patch = (dx === 0 && dy === 0 ? null : movePatch(copy, dx, dy)) ?? {};
    return { ...copy, ...measuredAgain(copy, patch, page.size[0], measureText) } as LessonObject;
  });
}
