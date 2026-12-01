import type { InkObject, InkPoint } from '../format';
import { NO_PRESSURE, addClassInk, addObject, clampToPage, inkPoint, nextZ } from '../model';
import type { PageView } from '../view/page-view';
import type { PagePointer, Tool, Workspace } from './types';

interface Drawing {
  points: InkPoint[];
  stop(): void;
}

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
  #drawing: Drawing | null = null;

  constructor(workspace: Workspace, view: PageView) {
    this.#workspace = workspace;
    this.#view = view;
  }

  pointerDown(pointer: PagePointer): void {
    if (!pointer.onPage) return;
    this.cancel();

    const workspace = this.#workspace;
    const page = workspace.page;
    const { color, width } = workspace.pen;
    const teaching = workspace.mode === 'teach';
    workspace.select([]);

    const points: InkPoint[] = [];
    const add = (clientX: number, clientY: number, pressure: number): void => {
      const [x, y] = clampToPage(this.#view.pagePoint(clientX, clientY), page.size);
      const point = inkPoint(x, y, pressure);
      const last = points.at(-1);
      // A pointer reports many times without moving. One point for each place is enough.
      if (last && last[0] === point[0] && last[1] === point[1]) return;
      points.push(point);
    };
    const show = (): void => this.#view.ink.showDrawing({ color, width, points });

    const onMove = (event: PointerEvent): void => {
      if (event.pointerId !== pointer.pointerId) return;
      const pressure = (sample: PointerEvent): number => (sample.pointerType === 'pen' ? sample.pressure : NO_PRESSURE);
      // The browser hands over one event for each frame. The ones it held back
      // in between make for a smoother line when the pen moves fast.
      const samples = event.getCoalescedEvents?.() ?? [];
      for (const sample of samples.length > 0 ? samples : [event]) add(sample.clientX, sample.clientY, pressure(sample));
      show();
    };

    const onUp = (event: PointerEvent): void => {
      if (event.pointerId !== pointer.pointerId) return;
      this.cancel();
      if (teaching) {
        workspace.run(addClassInk(page.id, { id: workspace.newId('k'), color, width, points }));
      } else {
        const stroke: InkObject = { id: workspace.newId('o'), type: 'ink', layer: 'upper', z: nextZ(page, 'upper'), color, width, points };
        workspace.run(addObject(page.id, stroke, 'Draw'));
      }
    };

    const onCancel = (event: PointerEvent): void => {
      if (event.pointerId === pointer.pointerId) this.cancel();
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    this.#drawing = {
      points,
      stop: () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
      },
    };

    add(pointer.clientX, pointer.clientY, pointer.pressure);
    show();
  }

  /** Drops the stroke being drawn without adding it. */
  cancel(): void {
    const drawing = this.#drawing;
    if (!drawing) return;
    drawing.stop();
    this.#view.ink.showDrawing(null);
    this.#drawing = null;
  }
}
