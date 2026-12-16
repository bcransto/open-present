import { isKnownObject, isTextObject } from '../format';
import type { KnownObject, LessonObject, TextObject } from '../format';
import { boxBetween, boxSelection, edit, findObject, handlesOf, keepsProportions, resizePatch, turnDragged, turnPatch, wholeGroups } from '../model';
import type { TextMeasurer, TextSize } from '../model';
import { TURN_HANDLE } from '../view/overlay';
import type { PageView } from '../view/page-view';
import { Carry } from './carry';
import { cropPicture } from './cropping';
import { DRAG_THRESHOLD } from './follow';
import type { TextEditing } from './text-editing';
import type { Drawing, Gesture, PagePointer, Tool, Workspace } from './types';

/**
 * The Select tool, as it works while preparing a lesson. While teaching, the
 * tap tool stands in for it.
 *
 * A click selects one object. Shift and a click adds an object to the
 * selection, or takes it out. A drag moves everything that is selected, and a
 * double-click on a text box edits it, and on a picture crops it. A drag with Option held leaves
 * everything where it is and drags copies.
 *
 * A drag that starts on an empty part of the page area draws a box, and
 * selects whatever the box touches. With Shift held it adds that to what was
 * selected. A locked object takes no clicks, so a box can start on one.
 *
 * An object in a group brings its group with it: a click on it selects the
 * group, Shift and a click adds the group or takes it out, and a box that
 * touches it selects the group. Which objects that is, is the model's to
 * say: `wholeGroups`. One member is selected by its row in the layers
 * panel, and is then dragged by itself.
 *
 * The one selected object shows handles, and a drag that starts on one
 * resizes it. With Shift held a shape or a polygon keeps its proportions, and a picture,
 * which keeps them otherwise, lets go of them. A drag that starts on
 * the round handle off its top edge turns it, freely, or with Shift held to
 * steps of 15 degrees. Shift can be pressed or let go at any time before the
 * pointer lifts: what counts is whether it is held then, and what is shown
 * changes with it.
 */
export class SelectTool implements Tool {
  readonly #workspace: Workspace;
  readonly #view: PageView;
  readonly #editing: TextEditing;

  constructor(workspace: Workspace, view: PageView, editing: TextEditing) {
    this.#workspace = workspace;
    this.#view = view;
    this.#editing = editing;
  }

  pointerDown(pointer: PagePointer): Gesture | void {
    const workspace = this.#workspace;
    // A handle lies over the object it belongs to, and over anything beside it.
    if (pointer.handle === TURN_HANDLE) return this.#turn(pointer);
    if (pointer.handle !== null) return this.#resize(pointer, pointer.handle);
    const object = this.#objectAt(pointer);
    const selected = workspace.selection;

    if (!object) return this.#box(pointer);
    // The object, and with it the rest of its group if it is in one.
    const clicked = wholeGroups(workspace.page, [object.id], workspace.locks);
    if (pointer.shiftKey) {
      const others = selected.filter((id) => !clicked.includes(id));
      workspace.select(selected.includes(object.id) ? others : [...others, ...clicked]);
      return;
    }

    // A press on something already selected keeps the whole selection, so it
    // can all be dragged. If it turns out to be a click, it selects just that.
    const amongSeveral = selected.includes(object.id) && selected.length > 1;
    if (!selected.includes(object.id)) workspace.select(clicked);
    return this.#drag(pointer, amongSeveral ? clicked : null);
  }

  doubleClick(pointer: PagePointer, over: () => void): Drawing | void {
    const object = this.#objectAt(pointer);
    if (!object) return;
    if (isTextObject(object)) this.#editing.startExisting(object, pointer);
    // Only a picture is cropped. Anything else gives back nothing.
    else return cropPicture(this.#workspace, this.#view, object, over) ?? undefined;
  }

  #objectAt(pointer: PagePointer): LessonObject | undefined {
    return findObject(this.#workspace.page, pointer.objectId);
  }

  /**
   * A possible box, dragged from an empty part of the page area. What it
   * touches is selected as it goes, so the page shows what letting go would
   * leave selected. A press that lifts without moving is a click on nothing,
   * which lets go of the selection.
   *
   * Nothing here changes the lesson, so there is nothing to undo.
   */
  #box(pointer: PagePointer): Gesture {
    const workspace = this.#workspace;
    const view = this.#view;
    const before = workspace.selection;
    // Shift adds to what is selected, and held over empty page with no drag it
    // is probably a missed click. Either way, keep what is selected.
    const kept = pointer.shiftKey ? before : [];
    if (!pointer.shiftKey) workspace.select([]);
    const measureText = measuringOnce(view.measureText);
    let dragged = false;

    return {
      get scrollsAtEdge() {
        return dragged;
      },

      move(event) {
        if (!dragged && Math.hypot(event.clientX - pointer.clientX, event.clientY - pointer.clientY) < DRAG_THRESHOLD) return;
        dragged = true;
        const box = boxBetween(pointer.point, view.pagePoint(event.clientX, event.clientY));
        view.overlay.showSelectionBox(box);

        // What a box may select is the model's to say, from the page as it is now:
        // what it touches, and the rest of any group it touches a member of.
        const page = workspace.page;
        const touched = wholeGroups(page, boxSelection(page, box, measureText, workspace.locks), workspace.locks);
        const wanted = [...kept, ...touched.filter((id) => !kept.includes(id))];
        const now = workspace.selection;
        // Selecting redraws the page, so not unless it is a different selection.
        if (wanted.length !== now.length || wanted.some((id, index) => id !== now[index])) workspace.select(wanted);
      },

      up: () => view.overlay.showSelectionBox(null),

      cancel(why) {
        view.overlay.showSelectionBox(null);
        // Esc puts the selection back. A change of tool, mode or page has already settled it.
        if (why === 'let-go') workspace.select(before);
      },
    };
  }

  /**
   * A possible drag of one of the selected object's handles, to resize it.
   * Nothing reaches the lesson until the pointer lifts: until then the object
   * is only shown resized, with its handles where they would be. What a drag
   * does to each kind of object, and where it has to stop, is the model's to
   * say: `resizePatch` says it for showing, and the editing function for saving.
   *
   * The page does not scroll under it when it is held near the edge.
   *
   * @param name which handle was pressed
   */
  #resize(pointer: PagePointer, name: string): Gesture | void {
    const workspace = this.#workspace;
    const view = this.#view;
    const page = workspace.page;
    // Handles show for the one selected object, and only for a kind this build knows.
    const object = findObject(page, workspace.selection[0] ?? null);
    if (!object || !isKnownObject(object)) return;
    const held = handlesOf(object, page, view.measureText).find(({ handle }) => handle === name);
    if (!held) return;

    // A press seldom lands on the very middle of a handle. The handle stays as
    // far from the pointer as it was when pressed, so it does not jump there.
    const offset = [pointer.point[0] - held.at[0], pointer.point[1] - held.at[1]] as const;
    const handleAt = (event: PointerEvent): [x: number, y: number] => {
      const [x, y] = view.pagePoint(event.clientX, event.clientY);
      return [x - offset[0], y - offset[1]];
    };
    const show = (shown: KnownObject): void => {
      view.objects.drawAs(shown, page);
      view.showHandlesOf(shown, page);
    };
    let dragged = false;
    /** Where the handle has been dragged to, and whether Shift is held: what letting go now would save. */
    let to = held.at;
    let shift = false;
    const showResized = (): void => {
      const patch = resizePatch(object, held.handle, to, keepsProportions(object, shift), page, view.measureText);
      show(patch ? ({ ...object, ...patch } as KnownObject) : object);
    };

    return {
      move(event) {
        if (!dragged && Math.hypot(event.clientX - pointer.clientX, event.clientY - pointer.clientY) < DRAG_THRESHOLD) return;
        dragged = true;
        to = handleAt(event);
        showResized();
      },

      shift(now) {
        shift = now;
        // Nothing shows until the press has become a drag.
        if (dragged) showResized();
      },

      up(event) {
        if (!dragged) return;
        to = handleAt(event);
        // Shown as the lesson has it again. Saving then draws it as resized.
        show(object);
        const command = edit.resizeObject(page, object, held.handle, to, keepsProportions(object, shift), view.measureText, workspace.locks);
        if (command) workspace.run(command);
      },

      cancel(why) {
        if (!dragged) return;
        // After Esc nothing else has changed, so the handles go back too. A
        // change of tool, mode or page shows the handles that go with it.
        if (why === 'let-go') show(object);
        else view.objects.drawAs(object, page);
      },
    };
  }

  /**
   * A possible drag of the selected object's turning handle, to turn it about
   * its middle. Nothing reaches the lesson until the pointer lifts: until then
   * the object is only shown turned, with its handles where they would be.
   *
   * How far a drag turns it, with Shift or without, and what that does to
   * each kind of object, is the model's to say: `turnDragged` and `turnPatch`
   * say it for showing, and the editing function saves the same turn. It is
   * always worked out from the object as it was when the handle was pressed,
   * so however far round the handle goes, the object is turned once.
   *
   * The page does not scroll under it when it is held near the edge.
   */
  #turn(pointer: PagePointer): Gesture | void {
    const workspace = this.#workspace;
    const view = this.#view;
    const page = workspace.page;
    const object = findObject(page, workspace.selection[0] ?? null);
    if (!object || !isKnownObject(object)) return;

    const measureText = measuringOnce(view.measureText);
    /** Where the pointer has got to on the page, and whether Shift is held: what letting go now would save. */
    let to = pointer.point;
    let shift = false;
    const turnedBy = (): number => turnDragged(object, pointer.point, to, shift, page, measureText);
    const show = (shown: KnownObject): void => {
      view.objects.drawAs(shown, page);
      view.showHandlesOf(shown, page);
    };
    const showTurned = (): void => {
      const patch = turnPatch(object, turnedBy(), page, measureText);
      show(patch ? ({ ...object, ...patch } as KnownObject) : object);
    };
    let dragged = false;

    return {
      move(event) {
        if (!dragged && Math.hypot(event.clientX - pointer.clientX, event.clientY - pointer.clientY) < DRAG_THRESHOLD) return;
        dragged = true;
        to = view.pagePoint(event.clientX, event.clientY);
        showTurned();
      },

      shift(now) {
        shift = now;
        // Nothing shows until the press has become a drag.
        if (dragged) showTurned();
      },

      up(event) {
        if (!dragged) return;
        to = view.pagePoint(event.clientX, event.clientY);
        // Shown as the lesson has it again. Saving then draws it as turned.
        show(object);
        const command = edit.turnObject(page, object, turnedBy(), view.measureText, workspace.locks);
        if (command) workspace.run(command);
      },

      cancel(why) {
        if (!dragged) return;
        // After Esc nothing else has changed, so the handles go back too. A
        // change of tool, mode or page shows the handles that go with it.
        if (why === 'let-go') show(object);
        else view.objects.drawAs(object, page);
      },
    };
  }

  /**
   * A possible drag of everything selected. Nothing reaches the lesson until
   * the pointer lifts: until then the objects are only shown moved.
   *
   * While Option is held it is a drag of copies, and the objects are shown
   * staying where they are. Option can be pressed or let go at any time before
   * the pointer lifts: what counts is whether it is held then, and what is
   * shown changes with it, so the page always shows what letting go would leave.
   *
   * The drag is pulled into line with what stays where it is, and with the
   * page, when it comes near to lining up: see `Carry`. While Command is held
   * it is not, and that key too can change at any time.
   *
   * @param clickSelects what to select in place of everything else if the press ends without moving
   */
  #drag(pointer: PagePointer, clickSelects: readonly string[] | null): Gesture {
    const workspace = this.#workspace;
    const view = this.#view;
    const carry = new Carry(workspace, view);
    let moved = false;
    /** How far the pointer has gone on the page since the press, in points. */
    let gone: [dx: number, dy: number] = [0, 0];
    let copying = false;
    /** False while Command is held, which leaves the drag where the pointer has it. */
    let aligning = true;
    const show = (): void => carry.showMoved(gone, { copying, aligning });

    return {
      get scrollsAtEdge() {
        return moved;
      },

      move(event) {
        if (!moved && Math.hypot(event.clientX - pointer.clientX, event.clientY - pointer.clientY) < DRAG_THRESHOLD) return;
        moved = true;
        // How far the pointer has gone on the page, which is further than it
        // has gone on screen once the page has scrolled under it.
        const [x, y] = view.pagePoint(event.clientX, event.clientY);
        gone = [x - pointer.point[0], y - pointer.point[1]];
        show();
      },

      option(held) {
        copying = held;
        // Nothing shows until the press has become a drag.
        if (moved) show();
      },

      command(held) {
        aligning = !held;
        if (moved) show();
      },

      up() {
        if (moved) carry.save();
        else if (clickSelects) workspace.select(clickSelects);
      },

      cancel: () => carry.putBack(),
    };
  }
}

/**
 * A measurer that measures each text box once and remembers the answer, for
 * something that asks about the same boxes over and over, as a box being
 * dragged does on every move. Measuring means laying the text out. Nothing in
 * a lesson is altered in place, so the same object is always the same size on
 * a page of the same width.
 */
function measuringOnce(measureText: TextMeasurer): TextMeasurer {
  const measured = new Map<TextObject, { pageWidth: number; size: TextSize }>();
  return (text, pageWidth) => {
    const last = measured.get(text);
    if (last?.pageWidth === pageWidth) return last.size;
    const size = measureText(text, pageWidth);
    measured.set(text, { pageWidth, size });
    return size;
  };
}
