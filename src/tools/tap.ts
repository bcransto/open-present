import type { LessonObject } from '../format';
import type { HeldInClass } from '../model';
import { canMoveInClass, edit, findObject, heldInClass, limitMoveInClass, movedTogetherInClass } from '../model';
import type { PageView } from '../view/page-view';
import type { Gesture, PagePointer, Tool, Workspace } from './types';

/** How far a press may wander and still count as a tap on a button, in screen pixels. A finger is less steady than a mouse. */
const TAP_SLOP = 10;

/**
 * What the Select tool is while teaching. Nothing on the page can be
 * selected. A tap on an object that has an action fires it: it shows or hides
 * the action's targets. A drag on a text box or a shape that is not locked
 * moves it, as far as the class is concerned: where it was prepared is kept.
 *
 * The tap goes to the topmost object under it that has an action, so a label
 * lying over a button does not get in the way, and nor does ink. The drag
 * picks up the topmost object under it that can be moved, so an unlocked
 * button can be both tapped and dragged, and a locked one only tapped.
 *
 * An object in a group is dragged with the rest of its group that is moved
 * in class, which the model says: `movedTogetherInClass`. A locked member
 * and ink stay where they are, as they would on their own.
 */
export class TapTool implements Tool {
  readonly #workspace: Workspace;
  readonly #view: PageView;

  constructor(workspace: Workspace, view: PageView) {
    this.#workspace = workspace;
    this.#view = view;
  }

  /**
   * Watches a press. If it lifts again about where it went down, it was a
   * tap, and the button under it fires. If it wanders further than that on
   * something that can be moved, it is a drag of that, saved when it lifts.
   * Otherwise, or if the browser takes it over to scroll the page, nothing happens.
   */
  pointerDown(pointer: PagePointer): Gesture | void {
    const workspace = this.#workspace;
    const view = this.#view;
    const page = workspace.page;
    // Only what is showing is under the pointer: an object hidden while teaching is not drawn at all.
    const under = view.objectsAt(pointer.clientX, pointer.clientY);
    const button = under.find((id) => workspace.canTap(id));
    const object = under
      .map((id) => findObject(page, id))
      .find((each): each is LessonObject => each !== undefined && canMoveInClass(each));
    // What is hidden as the drag begins: nothing is shown or hidden while a drag goes on.
    const hidden = workspace.hiddenNow;
    const picked = object && this.#pickUp(object, hidden);
    if (button === undefined && !picked) return;

    let dragging = false;
    /** How far everything picked up would move if dropped now, in points. */
    let by: [dx: number, dy: number] = [0, 0];
    const showInPlace = (): void => {
      for (const element of picked?.elements ?? []) element.style.translate = '';
    };

    return {
      // Only for a drag. A button held near the edge of the page area is still a tap.
      get scrollsAtEdge() {
        return dragging;
      },

      move(event) {
        if (!picked) return;
        if (!dragging && Math.hypot(event.clientX - pointer.clientX, event.clientY - pointer.clientY) <= TAP_SLOP) return;
        dragging = true;
        // How far the pointer has gone on the page, which is further than it
        // has gone on screen once the page has scrolled under it.
        const [x, y] = view.pagePoint(event.clientX, event.clientY);
        by = limitMoveInClass(picked.held, [x - pointer.point[0], y - pointer.point[1]], page.size);
        // Shown on top of where each is drawn while teaching, without touching the lesson. It is saved on release.
        for (const element of picked.elements) element.style.translate = `${by[0]}px ${by[1]}px`;
      },

      up(event) {
        if (dragging && picked) {
          showInPlace();
          const command = edit.moveInClass(page, picked.ids, by[0], by[1], view.measureText, hidden);
          if (command) workspace.run(command);
          return;
        }
        const wandered = Math.hypot(event.clientX - pointer.clientX, event.clientY - pointer.clientY);
        if (button !== undefined && wandered <= TAP_SLOP) workspace.tap(button);
      },

      cancel: showInPlace,
    };
  }

  /**
   * What a drag that starts on this object picks up: the object, and the
   * rest of its group that is moved in class. For each, what the rule for
   * the drag needs of it, which is what the editing function goes by too,
   * so that what is shown stops where saving it will. And each one's
   * element, to show it moved: a member that is not showing has none, and
   * is moved all the same, to be where its group is when it is shown.
   *
   * `null` if the object itself is not drawn, or has no place to move from.
   *
   * @param hidden the ids of the objects on the page that are not showing now
   */
  #pickUp(object: LessonObject, hidden: ReadonlySet<string>): { ids: string[]; held: HeldInClass[]; elements: HTMLElement[] } | null {
    const view = this.#view;
    const page = this.#workspace.page;
    if (!view.objects.elementFor(object.id) || !heldInClass(object, page, hidden, view.measureText)) return null;

    const ids: string[] = [];
    const held: HeldInClass[] = [];
    const elements: HTMLElement[] = [];
    for (const each of movedTogetherInClass(page, object)) {
      const its = heldInClass(each, page, hidden, view.measureText);
      if (!its) continue;
      ids.push(each.id);
      held.push(its);
      const element = view.objects.elementFor(each.id);
      if (element) elements.push(element);
    }
    return { ids, held, elements };
  }
}
