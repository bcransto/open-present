import type { PageView } from '../view/page-view';
import type { Gesture, PagePointer, Tool, Workspace } from './types';

/** How far a press may wander and still count as a tap on a button, in screen pixels. A finger is less steady than a mouse. */
const TAP_SLOP = 10;

/**
 * What the Select tool is while teaching. Nothing on the page can be selected
 * or moved. A tap on an object that has an action fires it instead: it shows
 * or hides the action's targets.
 *
 * The tap goes to the topmost object under it that has an action, so a label
 * lying over a button does not get in the way, and nor does ink.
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
   * tap, and the button under it fires. If it wanders off, or the browser
   * takes it over to scroll the page, nothing happens.
   */
  pointerDown(pointer: PagePointer): Gesture | void {
    const workspace = this.#workspace;
    const button = this.#view.objectsAt(pointer.clientX, pointer.clientY).find((id) => workspace.canTap(id));
    if (button === undefined) return;

    return {
      up(event) {
        const wandered = Math.hypot(event.clientX - pointer.clientX, event.clientY - pointer.clientY);
        if (wandered <= TAP_SLOP) workspace.tap(button);
      },
    };
  }
}
