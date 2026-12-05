import { isInkObject, isShapeObject, isTextObject } from '../format';
import type { InkObject, InkPoint, LayerName, Lesson, LessonObject, Page, ShapeObject, TextObject } from '../format';
import { withTapTarget } from './actions';
import { KEEP_ON_PAGE, alignMoves, distributeMoves, limitMove, measure } from './arrange';
import type { Alignment, Axis, Move } from './arrange';
import { blankPage } from './blank';
import type { Orientation } from './blank';
import type { Command } from './command';
import {
  addObject,
  addPage,
  batch,
  removeObjects,
  removePage,
  reorderPage,
  resizePage,
  updateObject,
} from './commands';
import type { ObjectPatch } from './commands';
import type { TextMeasurer } from './geometry';
import { canMoveInClass, classOffset, isClassInk, positionInClass } from './in-class';
import { strokeTouches, toHundredths } from './ink';
import type { PenStyle } from './ink';
import { fitPatch, movePatch, positionOf } from './kinds';
import type { FrameChange, FrameField } from './kinds';
import { isLocked } from './locks';
import type { Locks } from './locks';
import { findObject } from './lookup';
import { nextZ } from './order';
import { copiesOf } from './references';
import { resizePatch } from './resize';
import type { Handle } from './resize';
import type { ShapeBox, ShapeStyle } from './shape';
import { restack, shiftInStack } from './stack';
import type { StackPatch, StackShift } from './stack';
import { hugWidth, isBlank } from './text';
import type { TextStyle } from './text';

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
 */

/** One step from several: `null` for none, the command itself for one, and one that runs them all for more. */
export function asOne(label: string, commands: readonly Command[]): Command | null {
  const [only] = commands;
  if (!only) return null;
  return commands.length === 1 ? only : batch(label, commands);
}

/** The objects with these ids, in the order they sit on the page. */
function objectsOn(page: Page, ids: readonly string[]): LessonObject[] {
  const wanted = new Set(ids);
  return page.objects.filter((object) => wanted.has(object.id));
}

const idsOf = (objects: readonly LessonObject[]): string[] => objects.map((object) => object.id);

/** The objects with these ids that the hand may move, size or delete, in the order they sit on the page. */
function unlockedOn(page: Page, ids: readonly string[], locks: Locks): LessonObject[] {
  return objectsOn(page, ids).filter((object) => !isLocked(object, locks));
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
 * Everything on its prepared layers is copied, with ids of its own, and a
 * copied button shows the copied answer. Nothing on the class layer comes
 * with it, and nothing on the copy has been moved in class: that happened on
 * the original.
 *
 * @param newId gives an id nothing in the lesson has, for a page (`p`) or an
 *   object (`o`). It is asked for the page's first, then once for each object copied, in order.
 */
export function duplicatePage(lesson: Lesson, page: Page, newId: (prefix: 'p' | 'o') => string): Command {
  const id = newId('p');
  const prepared = page.objects.filter((object) => object.layer !== 'class');
  const objects = copiesOf(prepared, () => newId('o')).map(({ movedInClass: _moved, ...object }) => object);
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
 * Objects stay where they are. But the same ten points of each must stay on
 * the page as when it is dragged, so that it can always be found again: one
 * that the new edge would leave further out is brought back to there. And a
 * text box that hugs its words wraps at the page's right edge, so each is
 * measured again on the new page.
 */
export function setPageSize(page: Page, size: readonly [width: number, height: number], measureText: TextMeasurer): Command | null {
  const [width, height] = size;
  if (page.size[0] === width && page.size[1] === height) return null;

  const label = 'Change Page Size';
  const commands: Command[] = [resizePage(page.id, size)];
  for (const object of page.objects) {
    const position = positionOf(object);
    if (!position) continue;
    const dx = Math.min(0, width - KEEP_ON_PAGE - position[0]);
    const dy = Math.min(0, height - KEEP_ON_PAGE - position[1]);
    const moved = (dx < 0 || dy < 0 ? movePatch(object, dx, dy) : null) ?? {};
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
 * Adds a text box, as typing one does. It hugs its words until it is given a
 * width. `null` if there is nothing to see in the words.
 *
 * @param measuredWidth how wide the words were when typed, kept as the box's width
 */
export function addText(
  page: Page,
  id: string,
  at: { x: number; y: number },
  words: string,
  style: TextStyle,
  measuredWidth: number,
): Command | null {
  if (isBlank(words)) return null;
  const object: TextObject = {
    id,
    type: 'text',
    layer: 'middle',
    z: nextZ(page, 'middle'),
    x: at.x,
    y: at.y,
    width: measuredWidth,
    autoWidth: true,
    text: words,
    ...style,
  };
  return addObject(page.id, object, 'Add Text');
}

/**
 * Changes a text box to what was typed in it: its words, and its formatting if
 * that was changed on the way. A box left with nothing to see is removed.
 * `null` if nothing is different.
 *
 * @param measuredWidth how wide the words are now, kept only by a box that hugs them
 */
export function editText(page: Page, text: TextObject, words: string, style: TextStyle, measuredWidth: number): Command | null {
  if (isBlank(words)) return removeObjects(page.id, [text.id], 'Delete Text');

  const patch: Record<string, unknown> = {};
  const current = text as unknown as Record<string, unknown>;
  for (const [key, value] of Object.entries({ text: words, ...style })) {
    if (current[key] !== value) patch[key] = value;
  }
  if (Object.keys(patch).length === 0) return null;
  // A box that hugs its text is re-measured, but only when something changed:
  // measuring alone must not count as an edit.
  if (text.autoWidth ?? false) patch.width = measuredWidth;
  return updateObject(page.id, text.id, patch, 'Edit Text');
}

/**
 * Changes the formatting of the text boxes among these objects, leaving any
 * that already have it. A box that hugs its words is as wide as they are, so
 * its width is measured again in the new formatting and saved with it.
 */
export function restyleText(
  page: Page,
  ids: readonly string[],
  change: Partial<TextStyle>,
  measureText: TextMeasurer,
): Command | null {
  const commands: Command[] = [];
  for (const text of objectsOn(page, ids).filter(isTextObject)) {
    if (!differsFrom(text, change)) continue;
    const patch: ObjectPatch = { ...change };
    if (text.autoWidth) patch.width = hugWidth(measureText({ ...text, ...change }, page.size[0]).width);
    commands.push(updateObject(page.id, text.id, patch, 'Change Text'));
  }
  return asOne('Change Text', commands);
}

/** Sets whether a text box hugs its words or wraps at its width. */
export function setFitsWidth(page: Page, text: TextObject, fits: boolean): Command {
  // Absent means it wraps, so a box that wraps carries no field at all.
  return updateObject(page.id, text.id, { autoWidth: fits ? true : undefined }, 'Change Width');
}

// ---- Shapes ----

/**
 * Adds a shape, as drawing one does: on Middle while preparing, and on the
 * class layer while teaching.
 */
export function addShape(page: Page, id: string, style: ShapeStyle, box: ShapeBox, inClass = false): Command {
  const layer = inClass ? 'class' : 'middle';
  const shape: ShapeObject = { id, type: 'shape', layer, z: nextZ(page, layer), ...style, ...box };
  return addObject(page.id, shape, 'Add Shape');
}

/** Changes the kind or look of the shapes among these objects, leaving any that already have it. */
export function restyleShapes(page: Page, ids: readonly string[], change: Partial<ShapeStyle>): Command | null {
  return restyle(page, objectsOn(page, ids).filter(isShapeObject), change, 'Change Shape');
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

// ---- Ink ----

/**
 * Adds a stroke of ink: permanent ink on Upper, as drawn while preparing, or
 * class ink on the class layer, as drawn while teaching.
 *
 * @param id from the lesson's ids for objects, or for class ink, to match `kind`
 */
export function drawStroke(page: Page, id: string, kind: 'permanent' | 'class', pen: PenStyle, points: InkPoint[]): Command {
  const { color, width } = pen;
  const layer = kind === 'class' ? 'class' : 'upper';
  const stroke: InkObject = { id, type: 'ink', layer, z: nextZ(page, layer), color, width, points };
  return addObject(page.id, stroke, 'Draw');
}

/**
 * The ids of the strokes an eraser touches as it moves from one point to
 * another: class ink always, and permanent ink too when asked. A locked
 * stroke is passed over.
 *
 * @param radius how far the eraser reaches, in points
 */
export function strokesTouched(
  page: Page,
  from: readonly [number, number],
  to: readonly [number, number],
  radius: number,
  permanentToo: boolean,
  locks: Locks = 'kept',
): string[] {
  return page.objects
    .filter(
      (object) =>
        isInkObject(object) &&
        (permanentToo || isClassInk(object)) &&
        !isLocked(object, locks) &&
        strokeTouches(object.points, object.width, from, to, radius),
    )
    .map((object) => object.id);
}

/** Removes strokes by id, whether class ink or permanent. `null` if none of them is on the page. */
export function eraseStrokes(page: Page, ids: ReadonlySet<string>, locks: Locks = 'kept'): Command | null {
  const found = idsOf(unlockedOn(page, [...ids], locks));
  return found.length > 0 ? removeObjects(page.id, found, 'Erase') : null;
}

/** Removes the class ink from a page, and nothing else on the class layer. `null` if it has none. */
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
  const madeInClass = idsOf(page.objects.filter((object) => object.layer === 'class'));
  const commands = page.objects
    .filter((object) => object.movedInClass !== undefined && object.layer !== 'class')
    .map((object) => updateObject(page.id, object.id, { movedInClass: undefined }, label));
  if (madeInClass.length > 0) commands.push(removeObjects(page.id, madeInClass, label));
  // Always a step of its own, so that even ink alone is undone as Reset Page.
  return commands.length > 0 ? batch(label, commands) : null;
}

// ---- Moving and arranging ----

/**
 * Moves each object by its own amount, as one step. A kind of object that
 * cannot be moved is passed over. A text box that hugs its words, moved
 * across, is measured again where it ends up.
 */
export function moveEach(page: Page, moves: readonly Move[], label: string, measureText: TextMeasurer): Command | null {
  const commands: Command[] = [];
  for (const { id, dx, dy } of moves) {
    const object = findObject(page, id);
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
 * is cut short as a drag is, so that ten points of each object stay on the
 * page. `null` if nothing moves.
 */
export function moveObjects(
  page: Page,
  ids: readonly string[],
  dx: number,
  dy: number,
  measureText: TextMeasurer,
  locks: Locks = 'kept',
): Command | null {
  const moving = unlockedOn(page, ids, locks).flatMap((object) => {
    const position = positionOf(object);
    return position ? [{ id: object.id, position }] : [];
  });
  const [byX, byY] = limitMove(
    moving.map(({ position }) => position),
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
 * short as a drag is, so that ten points of each object stay on the page,
 * counted from where it is drawn while teaching. `null` if nothing moves.
 */
export function moveInClass(page: Page, ids: readonly string[], dx: number, dy: number): Command | null {
  const moving = objectsOn(page, ids).filter(canMoveInClass).flatMap((object) => {
    const position = positionInClass(object);
    return position ? [{ object, position }] : [];
  });
  const [byX, byY] = limitMove(
    moving.map(({ position }) => position),
    [dx, dy],
    page.size,
  );

  const label = 'Move';
  const commands: Command[] = [];
  for (const { object } of moving) {
    if (object.layer === 'class') {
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
 * does, as one step. The handle is kept on the page and the object no smaller
 * than its kind can be, and what the drag arrives at does to the object what
 * a typed size does: that is all worked out in `resizePatch`, which is also
 * what shows the object resized while the drag is under way. `null` for a
 * handle the object does not have, for an object that is locked, and when
 * the handle is left where it was.
 *
 * @param to where the handle is dragged to, in points
 * @param keepProportions what holding Shift does: a rectangle or an ellipse
 *   dragged by a corner stays the shape it was, and a line keeps its direction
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
 */
function fitted(page: Page, object: LessonObject, to: FrameChange, label: string, measureText: TextMeasurer): Command | null {
  const fit = fitPatch(object, to);
  if (!fit) return null;
  // Only a move across can change how far a box is from the page's right edge.
  const patch = to.x === undefined ? fit : measuredAgain(object, fit, page.size[0], measureText);
  return differsFrom(object, patch) ? updateObject(page.id, object.id, patch, label) : null;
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
  if (layer === 'class') return null;
  return stack(page, restack(page.objects, idsOf(unlockedOn(page, ids, locks)), layer, index), 'Reorder');
}

/** Moves objects to the top of another layer. `null` for the class layer. */
export function sendToLayer(page: Page, ids: readonly string[], layer: LayerName, locks: Locks = 'kept'): Command | null {
  if (layer === 'class') return null;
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
  return found.length > 0 ? removeObjects(page.id, found, 'Delete') : null;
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
 * out. `null` when asked to add a stroke of class ink.
 */
export function setTapTarget(page: Page, button: LessonObject, targetId: string, included: boolean): Command | null {
  if (included && isClassInkOn(page, targetId)) return null;
  return updateObject(page.id, button.id, { onTap: withTapTarget(button, targetId, included) }, 'Change Action');
}

function isClassInkOn(page: Page, id: string): boolean {
  const object = findObject(page, id);
  return object !== undefined && isClassInk(object);
}
