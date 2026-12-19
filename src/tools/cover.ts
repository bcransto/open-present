import { COVER_STRIP, coverPulled } from '../model';
import type { PageView } from '../view/page-view';
import type { Gesture, PagePointer, Tool, Workspace } from './types';

/**
 * What a press on the revealer's cover does, whatever tool is in hand: a
 * drag pulls the cover down the page, or back up it. The cover moves as far
 * as the pointer goes, from wherever on it the press landed.
 *
 * How far it can go is the model's to say: see `coverPulled`. While it is
 * dragged it is only shown where it would be left. Where it is is the
 * window's to keep, and that is told when the pointer lifts.
 */
export class CoverDrag implements Tool {
  readonly #workspace: Workspace;
  readonly #view: PageView;

  constructor(workspace: Workspace, view: PageView) {
    this.#workspace = workspace;
    this.#view = view;
  }

  pointerDown(pointer: PagePointer): Gesture | void {
    const workspace = this.#workspace;
    const view = this.#view;
    const from = workspace.cover;
    if (from === null) return;
    const pageHeight = workspace.page.size[1];
    // The pointer is on the cover, where it counts for every other tool as being at the edge: here it is wherever it is.
    const [, pressedAt] = view.sheetPoint(pointer.clientX, pointer.clientY);
    /** Where the edge would be left if the pointer lifted now. */
    let edge: number | null = null;

    return {
      // The page scrolls under a cover held at the bottom of the page area, to be pulled on down a page taller than the window.
      scrollsAtEdge: true,

      move(event) {
        // How far the pointer has gone down the page, which is further than it has gone on screen once the page has scrolled under it.
        const [, y] = view.sheetPoint(event.clientX, event.clientY);
        edge = coverPulled(from, y - pressedAt, pageHeight, COVER_STRIP / view.scale);
        // Held there, so that the page being drawn again under the drag, as when a save finishes, leaves it there.
        view.holdCover(edge);
      },

      up() {
        // A press that never moved leaves the cover exactly as it was.
        if (edge !== null) workspace.pullCover(edge);
        view.showCover(workspace.cover);
      },

      // Wherever the window has the cover now: where it was, or gone, if the revealer was turned off under the drag.
      cancel() {
        view.showCover(workspace.cover);
      },
    };
  }
}
