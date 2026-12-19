import { edit } from '../model';
import type { Rubbed } from '../model';
import type { PageView } from '../view/page-view';
import type { Gesture, PagePointer, Tool, Workspace } from './types';

/**
 * The Eraser tool. A drag rubs out the ink it passes over, and only that: a
 * stroke rubbed through the middle is left as two. It is the size chosen.
 * What is left shows as the eraser goes, with a ring for how far it reaches, and the lesson is changed
 * when it lifts: the whole rub, from press to lift, is one step that can be
 * undone. What it takes, and what it leaves, is the model's to say.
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

  pointerDown(pointer: PagePointer): Gesture | void {
    const workspace = this.#workspace;
    const view = this.#view;
    // A press on the grey beside the revealer's cover is not on the part that shows, and must not rub as if it were at the cover's edge.
    if (view.pastCover(pointer.clientX, pointer.clientY)) return;
    const page = workspace.page;
    const teaching = workspace.mode === 'teach';
    const radius = workspace.eraser;
    workspace.select([]);

    /** What the rub has left so far of each stroke it has touched: permanent ink and class ink alike. */
    let rubbed: Rubbed = new Map();
    let last: [number, number] | null = null;
    /** Rubs out what the eraser passed over on its way from where it last was to here, and shows what is left. */
    const sweep = (clientX: number, clientY: number): void => {
      // Held as far short of the revealer's cover as it reaches, so that it rubs nothing out under it.
      const to = view.pagePoint(clientX, clientY, radius);
      // While teaching, only class ink can be rubbed out. The lesson's own ink is safe.
      rubbed = edit.rubbedBy(page, rubbed, last ?? to, to, radius, !teaching, workspace.locks);
      last = to;
      view.showRubbed(rubbed);
      view.overlay.showEraser(to, radius);
    };
    /** Shows every stroke as the lesson has it again, and takes the ring away. */
    const takeDown = (): void => {
      view.showRubbed(null);
      view.overlay.showEraser(null);
    };

    sweep(pointer.clientX, pointer.clientY);

    return {
      move(event) {
        const samples = event.getCoalescedEvents?.() ?? [];
        for (const sample of samples.length > 0 ? samples : [event]) sweep(sample.clientX, sample.clientY);
      },

      up() {
        takeDown();
        const command = edit.rubOut(page, rubbed, (prefix) => workspace.newId(prefix), workspace.locks);
        if (command) workspace.run(command);
      },

      // Every stroke is left as it was.
      cancel: takeDown,
    };
  }
}
