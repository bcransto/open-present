import type { InkPoint } from '../format';
import { NO_PRESSURE, clampToPage, edit, inkPoint } from '../model';
import type { PageView } from '../view/page-view';
import type { Gesture, PagePointer, Tool, Workspace } from './types';

/**
 * The Pen tool. A drag on the page draws one stroke, in the colour and width
 * chosen. A tap leaves a dot.
 *
 * Which kind of ink it is depends on the mode. While preparing it is permanent
 * ink: an object on the Upper layer. While teaching it is class ink, which
 * sits above everything and is cleared between classes.
 */
export class PenTool implements Tool {
  readonly #workspace: Workspace;
  readonly #view: PageView;

  constructor(workspace: Workspace, view: PageView) {
    this.#workspace = workspace;
    this.#view = view;
  }

  pointerDown(pointer: PagePointer): Gesture | void {
    if (!pointer.onPage) return;

    const workspace = this.#workspace;
    const view = this.#view;
    const page = workspace.page;
    const { color, width } = workspace.pen;
    const teaching = workspace.mode === 'teach';
    workspace.select([]);

    const points: InkPoint[] = [];
    const add = (clientX: number, clientY: number, pressure: number): void => {
      const [x, y] = clampToPage(view.pagePoint(clientX, clientY), page.size);
      const point = inkPoint(x, y, pressure);
      const last = points.at(-1);
      // A pointer reports many times without moving. One point for each place is enough.
      if (last && last[0] === point[0] && last[1] === point[1]) return;
      points.push(point);
    };
    // The stroke as drawn so far. It is not part of the lesson until the pointer lifts.
    const show = (): void => view.ink.showDrawing({ color, width, points });
    const takeDown = (): void => view.ink.showDrawing(null);

    add(pointer.clientX, pointer.clientY, pointer.pressure);
    show();

    return {
      move(event) {
        const pressure = (sample: PointerEvent): number => (sample.pointerType === 'pen' ? sample.pressure : NO_PRESSURE);
        // The browser hands over one event for each frame. The ones it held back
        // in between make for a smoother line when the pen moves fast.
        const samples = event.getCoalescedEvents?.() ?? [];
        for (const sample of samples.length > 0 ? samples : [event]) add(sample.clientX, sample.clientY, pressure(sample));
        show();
      },

      up() {
        takeDown();
        // Ink drawn while teaching is class ink. Drawn while preparing, it is an object like any other.
        const id = workspace.newId(teaching ? 'k' : 'o');
        workspace.run(edit.drawStroke(page, id, teaching ? 'class' : 'permanent', { color, width }, points));
      },

      cancel: takeDown,
    };
  }
}
