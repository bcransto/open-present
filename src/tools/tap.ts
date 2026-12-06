import type { LessonObject } from '../format';
import { canMoveInClass, edit, findObject, footingInClass, limitMove } from '../model';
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
    const element = object && view.objects.elementFor(object.id);
    const footing = object && footingInClass(object, page, view.measureText);
    if (button === undefined && !(object && element && footing)) return;

    let dragging = false;
    /** How far the object would move if dropped now, in points. */
    let by: [dx: number, dy: number] = [0, 0];
    const showInPlace = (): void => {
      if (element) element.style.translate = '';
    };

    return {
      // Only for a drag. A button held near the edge of the page area is still a tap.
      get scrollsAtEdge() {
        return dragging;
      },

      move(event) {
        if (!object || !element || !footing) return;
        if (!dragging && Math.hypot(event.clientX - pointer.clientX, event.clientY - pointer.clientY) <= TAP_SLOP) return;
        dragging = true;
        // How far the pointer has gone on the page, which is further than it
        // has gone on screen once the page has scrolled under it.
        const [x, y] = view.pagePoint(event.clientX, event.clientY);
        by = limitMove([footing], [x - pointer.point[0], y - pointer.point[1]], page.size);
        // Shown on top of where it is drawn while teaching, without touching the lesson. It is saved on release.
        element.style.translate = `${by[0]}px ${by[1]}px`;
      },

      up(event) {
        if (dragging && object) {
          showInPlace();
          const command = edit.moveInClass(page, [object.id], by[0], by[1], view.measureText);
          if (command) workspace.run(command);
          return;
        }
        const wandered = Math.hypot(event.clientX - pointer.clientX, event.clientY - pointer.clientY);
        if (button !== undefined && wandered <= TAP_SLOP) workspace.tap(button);
      },

      cancel: showInPlace,
    };
  }
}
