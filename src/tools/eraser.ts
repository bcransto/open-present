import { edit } from '../model';
import type { PageView } from '../view/page-view';
import type { PagePointer, Tool, Workspace } from './types';

/** How close the eraser must come to a stroke to take it, in screen pixels. */
const REACH = 7;

interface Erasing {
  /** Ids of the strokes touched so far: ink objects and class ink alike. */
  touched: Set<string>;
  stop(): void;
}

/**
 * The Eraser tool. A drag removes every stroke it touches, whole. The strokes
 * fade as they are touched and go when the eraser lifts, as one step that can
 * be undone.
 *
 * While teaching it only touches class ink, so nothing built into the lesson
 * can be rubbed out by accident. While preparing it takes permanent ink too.
 */
export class EraserTool implements Tool {
  readonly #workspace: Workspace;
  readonly #view: PageView;
  #erasing: Erasing | null = null;

  constructor(workspace: Workspace, view: PageView) {
    this.#workspace = workspace;
    this.#view = view;
  }

  pointerDown(pointer: PagePointer): void {
    this.cancel();
    const workspace = this.#workspace;
    const page = workspace.page;
    const teaching = workspace.mode === 'teach';
    workspace.select([]);

    const touched = new Set<string>();
    let last: [number, number] | null = null;
    /** Takes every stroke the eraser passed over on its way from where it last was to here. */
    const sweep = (clientX: number, clientY: number): void => {
      const to = this.#view.pagePoint(clientX, clientY);
      const from = last ?? to;
      last = to;
      const radius = REACH / this.#view.scale;
      // While teaching, only class ink can be rubbed out. The lesson's own ink is safe.
      for (const id of edit.strokesTouched(page, from, to, radius, !teaching)) touched.add(id);
      this.#view.markErasing(touched);
    };

    const onMove = (event: PointerEvent): void => {
      if (event.pointerId !== pointer.pointerId) return;
      const samples = event.getCoalescedEvents?.() ?? [];
      for (const sample of samples.length > 0 ? samples : [event]) sweep(sample.clientX, sample.clientY);
    };

    const onUp = (event: PointerEvent): void => {
      if (event.pointerId !== pointer.pointerId) return;
      this.cancel();
      const command = edit.eraseStrokes(page, touched);
      if (command) workspace.run(command);
    };

    const onCancel = (event: PointerEvent): void => {
      if (event.pointerId === pointer.pointerId) this.cancel();
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    this.#erasing = {
      touched,
      stop: () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
      },
    };

    sweep(pointer.clientX, pointer.clientY);
  }

  /** Stops erasing and leaves every stroke where it was. */
  cancel(): void {
    const erasing = this.#erasing;
    if (!erasing) return;
    erasing.stop();
    this.#view.markErasing(new Set());
    this.#erasing = null;
  }
}
