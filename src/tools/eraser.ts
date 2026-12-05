import { edit } from '../model';
import type { PageView } from '../view/page-view';
import type { Gesture, PagePointer, Tool, Workspace } from './types';

/** How close the eraser must come to a stroke to take it, in screen pixels. */
const REACH = 7;

/**
 * The Eraser tool. A drag removes every stroke it touches, whole. The strokes
 * fade as they are touched and go when the eraser lifts, as one step that can
 * be undone.
 *
 * While teaching it only touches class ink, so nothing built into the lesson
 * can be rubbed out by accident. While preparing it takes permanent ink too,
 * but for strokes that are locked. It never takes anything but ink.
 */
export class EraserTool implements Tool {
  readonly #workspace: Workspace;
  readonly #view: PageView;

  constructor(workspace: Workspace, view: PageView) {
    this.#workspace = workspace;
    this.#view = view;
  }

  pointerDown(pointer: PagePointer): Gesture {
    const workspace = this.#workspace;
    const view = this.#view;
    const page = workspace.page;
    const teaching = workspace.mode === 'teach';
    workspace.select([]);

    /** Ids of the strokes touched so far: permanent ink and class ink alike. */
    const touched = new Set<string>();
    let last: [number, number] | null = null;
    /** Takes every stroke the eraser passed over on its way from where it last was to here. */
    const sweep = (clientX: number, clientY: number): void => {
      const to = view.pagePoint(clientX, clientY);
      const from = last ?? to;
      last = to;
      const radius = REACH / view.scale;
      // While teaching, only class ink can be rubbed out. The lesson's own ink is safe.
      for (const id of edit.strokesTouched(page, from, to, radius, !teaching, workspace.locks)) touched.add(id);
      view.markErasing(touched);
    };
    const unmark = (): void => view.markErasing(new Set());

    sweep(pointer.clientX, pointer.clientY);

    return {
      move(event) {
        const samples = event.getCoalescedEvents?.() ?? [];
        for (const sample of samples.length > 0 ? samples : [event]) sweep(sample.clientX, sample.clientY);
      },

      up() {
        unmark();
        const command = edit.eraseStrokes(page, touched, workspace.locks);
        if (command) workspace.run(command);
      },

      // Every stroke is left where it was.
      cancel: unmark,
    };
  }
}
