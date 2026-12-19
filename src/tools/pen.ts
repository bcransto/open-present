import type { InkPoint } from '../format';
import { NO_PRESSURE, addPenPoint, edit } from '../model';
import type { InkTool } from '../model';
import type { PageView } from '../view/page-view';
import type { Gesture, PagePointer, Tool, Workspace } from './types';

/**
 * The Pen tool, and the Highlighter tool, which is a pen with colours and
 * widths of its own. A drag on the page draws one stroke, in the colour and
 * width chosen for the tool. A tap leaves a dot.
 *
 * Which kind of ink it is depends on the mode. While preparing it is permanent
 * ink, on the Upper layer. While teaching it is class ink, on the class layer,
 * which is drawn above everything and cleared between classes.
 */
export class PenTool implements Tool {
  readonly #workspace: Workspace;
  readonly #view: PageView;
  readonly #tool: InkTool;

  /** @param tool which of the two it is: whose colour and width it draws with */
  constructor(workspace: Workspace, view: PageView, tool: InkTool) {
    this.#workspace = workspace;
    this.#view = view;
    this.#tool = tool;
  }

  pointerDown(pointer: PagePointer): Gesture | void {
    if (!pointer.onPage) return;

    const workspace = this.#workspace;
    const view = this.#view;
    const page = workspace.page;
    const { color, width } = workspace.inkStyle(this.#tool);
    // Held off the top of the page: less of it shows above the revealer's cover than half the line is wide, so there is no room to draw.
    if (view.pagePoint(pointer.clientX, pointer.clientY, width / 2)[1] < 0) return;
    const teaching = workspace.mode === 'teach';
    workspace.select([]);

    const points: InkPoint[] = [];
    // Held half the line's width short of the revealer's cover, so that none of the line is under it.
    const add = (clientX: number, clientY: number, pressure: number): void =>
      addPenPoint(points, view.pagePoint(clientX, clientY, width / 2), pressure, page.size);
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
        // Ink drawn while teaching is class ink. Drawn while preparing, it is permanent ink.
        const id = workspace.newId(teaching ? 'k' : 'o');
        workspace.run(edit.drawStroke(page, id, teaching ? 'class' : 'permanent', { color, width }, points));
      },

      cancel: takeDown,
    };
  }
}
