import type { PageView } from '../view/page-view';
import { NO_PRESSURE } from '../model';
import { Carry } from './carry';
import { CoverDrag } from './cover';
import { EdgeScroller } from './edge-scroller';
import { EraserTool } from './eraser';
import { followPointer } from './follow';
import { HandTool } from './hand';
import { PenTool } from './pen';
import { SelectTool } from './select';
import { ShapeTool } from './shape';
import { TapTool } from './tap';
import { TextTool } from './text';
import { TextEditing } from './text-editing';
import type { Gesture, PagePointer, Tool, ToolId, Workspace } from './types';

/**
 * Connects the page to the tools: it listens for the pointer on the page area
 * and hands each press to the active tool.
 *
 * If the press starts a gesture, such as a drag or a stroke, this follows it
 * to its end. There is one gesture at a time, and it belongs to the pointer
 * that started it: another pointer pressing meanwhile starts nothing.
 *
 * It also holds the two rules that apply whatever the tool. One: while a text box
 * is being typed in, a press outside it saves the box and returns to Select,
 * and does nothing else.
 *
 * A press on the revealer's cover is the other: it goes to the cover, and to
 * no tool.
 *
 * It scrolls the page under a drag held near the top or bottom of the page
 * area, for the gestures that ask for it: see `Gesture.scrollsAtEdge`.
 *
 * And it moves the selection with the arrow keys. A key held down repeats,
 * and each repeat moves it further. As with a drag, nothing reaches the
 * lesson until the key is let go: then the whole move is one step.
 */
export class Workbench {
  readonly #workspace: Workspace;
  readonly #view: PageView;
  readonly #editing: TextEditing;
  readonly #tools: Record<ToolId, Tool>;
  /** What the Select tool is while teaching. */
  readonly #tap: Tool;
  /** What a press on the revealer's cover goes to, whatever the tool. */
  readonly #cover: Tool;
  /** The gesture under way, if there is one: whose it is, and how to drop it. */
  #gesture: { pointerId: number; drop: () => void } | null = null;
  readonly #edge: EdgeScroller;
  /** The selection being moved with the arrow keys, until the key is let go. */
  #nudging: Carry | null = null;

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
    this.#tap = new TapTool(workspace, view);
    this.#cover = new CoverDrag(workspace, view);
    this.#edge = new EdgeScroller(view.viewport);

    view.viewport.addEventListener('pointerdown', this.#onPointerDown);
    view.viewport.addEventListener('dblclick', this.#onDoubleClick);
  }

  destroy(): void {
    this.#workspace.finishEditing();
    this.finishNudge();
    this.cancelGesture();
    this.#view.viewport.removeEventListener('pointerdown', this.#onPointerDown);
    this.#view.viewport.removeEventListener('dblclick', this.#onDoubleClick);
  }

  /**
   * Drops the gesture under way, if there is one, with nothing changed. Called
   * when the tool, the mode or the page changes under it, or the page is
   * changed by anything but the gesture itself.
   */
  cancelGesture(): void {
    this.#gesture?.drop();
  }

  /**
   * Moves the selection a step, on from wherever the arrow keys have moved it
   * so far, and shows it there. Nothing is moved while the pointer is at work
   * on the page: the objects are its to move.
   */
  nudge(dx: number, dy: number): void {
    if (this.#gesture) return;
    const carry = (this.#nudging ??= new Carry(this.#workspace, this.#view));
    carry.showMoved([carry.by[0] + dx, carry.by[1] + dy]);
  }

  /** Saves the move made with the arrow keys, if one is under way, as one step. */
  finishNudge(): void {
    const carry = this.#nudging;
    this.#nudging = null;
    carry?.save();
  }

  /** The tool a press goes to. While teaching, tapping stands in for selecting. */
  get #tool(): Tool {
    const { tool, mode } = this.#workspace;
    return mode === 'teach' && tool === 'select' ? this.#tap : this.#tools[tool];
  }

  #onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || this.#isOnScrollbar(event)) return;

    if (this.#gesture) {
      // A second pointer, such as another finger, starts nothing while the first is at work.
      if (event.pointerId !== this.#gesture.pointerId) return;
      // The same pointer pressing again never lifted as far as this page knows. Start afresh.
      this.cancelGesture();
    }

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
    // A press on the revealer's cover is for the cover, whatever tool is in
    // hand. Nothing under it is written on, tapped or picked up.
    const tool = this.#view.overlay.isCover(event.target) ? this.#cover : this.#tool;
    const gesture = tool.pointerDown(this.#pointer(event));
    if (gesture) this.#follow(event, gesture);
  };

  /**
   * Follows a gesture to its end, and forgets it the moment it is over.
   * Meanwhile the page scrolls under it near the edge, if it asks for that.
   *
   * @param press the press that started it
   */
  #follow(press: PointerEvent, gesture: Gesture): void {
    const pointerId = press.pointerId;
    const edge = this.#edge;
    /** The last the pointer was heard from. It is where the pointer still is while the page scrolls. */
    let last = press;
    edge.start(press.clientY, () => gesture.move?.(last));
    const over = (): void => {
      this.#gesture = null;
      edge.stop();
    };
    const drop = followPointer(pointerId, {
      move: (event) => {
        last = event;
        gesture.move?.(event);
        edge.pointerAt(event.clientY, gesture.scrollsAtEdge === true);
      },
      option: (held) => gesture.option?.(held),
      shift: (held) => gesture.shift?.(held),
      up: (event) => {
        over();
        gesture.up?.(event);
      },
      cancel: (why) => {
        over();
        gesture.cancel?.(why);
      },
    });
    this.#gesture = { pointerId, drop };
  }

  #onDoubleClick = (event: MouseEvent): void => {
    if (this.#editing.element || this.#view.overlay.isCover(event.target)) return;
    this.#tool.doubleClick?.(this.#pointer(event));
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
      handle: target?.closest<HTMLElement>('[data-handle]')?.dataset.handle ?? null,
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
