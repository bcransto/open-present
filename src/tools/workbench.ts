import type { PageView } from '../view/page-view';
import { NO_PRESSURE } from '../model';
import { EraserTool } from './eraser';
import { HandTool } from './hand';
import { PenTool } from './pen';
import { SelectTool } from './select';
import { ShapeTool } from './shape';
import { TextTool } from './text';
import { TextEditing } from './text-editing';
import type { PagePointer, Tool, ToolId, Workspace } from './types';

/**
 * Connects the page to the tools: it listens for the pointer on the page area
 * and hands each press to the active tool.
 *
 * It also holds the one rule that applies whatever the tool: while a text box
 * is being typed in, a press outside it saves the box and returns to Select,
 * and does nothing else.
 */
export class Workbench {
  readonly #workspace: Workspace;
  readonly #view: PageView;
  readonly #editing: TextEditing;
  readonly #tools: Record<ToolId, Tool>;

  constructor(workspace: Workspace, view: PageView) {
    this.#workspace = workspace;
    this.#view = view;
    this.#editing = new TextEditing(workspace, view);
    this.#tools = {
      select: new SelectTool(workspace, view, this.#editing),
      text: new TextTool(workspace, this.#editing),
      shape: new ShapeTool(workspace, view),
      pen: new PenTool(workspace, view),
      eraser: new EraserTool(workspace, view),
      hand: new HandTool(view),
    };

    view.viewport.addEventListener('pointerdown', this.#onPointerDown);
    view.viewport.addEventListener('dblclick', this.#onDoubleClick);
  }

  destroy(): void {
    this.#workspace.finishEditing();
    for (const tool of Object.values(this.#tools)) tool.cancel?.();
    this.#view.viewport.removeEventListener('pointerdown', this.#onPointerDown);
    this.#view.viewport.removeEventListener('dblclick', this.#onDoubleClick);
  }

  #onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || this.#isOnScrollbar(event)) return;

    const box = this.#editing.element;
    if (box) {
      // A press inside the box being typed in moves the caret, as usual.
      if (event.target instanceof Node && box.contains(event.target)) return;
      // A press anywhere else on the page area saves the box and returns to
      // Select. That is all this press does: it must not start another box.
      event.preventDefault();
      this.#workspace.finishEditing();
      this.#workspace.setTool('select');
      return;
    }

    // Stops the press from starting a text selection or moving keyboard focus.
    event.preventDefault();
    this.#tools[this.#workspace.tool].pointerDown(this.#pointer(event));
  };

  #onDoubleClick = (event: MouseEvent): void => {
    if (this.#editing.element) return;
    this.#tools[this.#workspace.tool].doubleClick?.(this.#pointer(event));
  };

  #pointer(event: MouseEvent): PagePointer {
    const pointer = event instanceof PointerEvent ? event : null;
    const target = event.target instanceof Element ? event.target : null;
    const objectElement = target?.closest<HTMLElement>('[data-object-id]');
    return {
      point: this.#view.pagePoint(event.clientX, event.clientY),
      clientX: event.clientX,
      clientY: event.clientY,
      objectId: objectElement?.dataset.objectId ?? null,
      shiftKey: event.shiftKey,
      // Only a pen reports how hard it is pressing.
      pressure: pointer?.pointerType === 'pen' ? pointer.pressure : NO_PRESSURE,
      pointerId: pointer?.pointerId ?? -1,
      onPage: target !== null && this.#view.sheet.contains(target),
    };
  }

  /** A press on the page area's own scrollbar is for scrolling, not for a tool. */
  #isOnScrollbar(event: PointerEvent): boolean {
    const viewport = this.#view.viewport;
    if (event.target !== viewport) return false;
    const box = viewport.getBoundingClientRect();
    return event.clientX - box.left >= viewport.clientWidth || event.clientY - box.top >= viewport.clientHeight;
  }
}
