import type { PageView } from '../view/page-view';
import { NO_PRESSURE } from '../model';
import { Carry } from './carry';
import { CoverDrag } from './cover';
import { EdgeScroller } from './edge-scroller';
import { EraserTool } from './eraser';
import { followDrawing, followPointer } from './follow';
import { HandTool } from './hand';
import { PenTool } from './pen';
import { SelectTool } from './select';
import { ShapeTool } from './shape';
import { TapTool } from './tap';
import { TextTool } from './text';
import { TextEditing } from './text-editing';
import type { Drawing, Dropped, Gesture, PagePointer, Tool, ToolId, Workspace } from './types';

/**
 * Connects the page to the tools: it listens for the pointer on the page area
 * and hands each press to the active tool.
 *
 * If the press starts a gesture, such as a drag or a stroke, this follows it
 * to its end. There is one gesture at a time, and it belongs to the pointer
 * that started it: another pointer pressing meanwhile starts nothing.
 *
 * A tool can also start a drawing that is made over several presses, as a
 * polygon is drawn corner by corner, and a picture is cropped by its handles.
 * While one is under way every press on
 * the page is the drawing's, and each is followed to its lift as a gesture.
 * The drawing is followed between them too, until it is finished or dropped.
 *
 * It also holds the two rules that apply whatever the tool. One: while a text box
 * is being typed in, a press outside it finishes the box first. If that leaves
 * the Text tool in hand the press is then its own, and types in another box.
 * With any other tool it does nothing else.
 *
 * A press on the revealer's cover is the other: it goes to the cover, and to
 * no tool.
 *
 * It scrolls the page under a drag held near an edge of the page
 * area, for the gestures that ask for it: see `Gesture.scrollsAtEdge`.
 *
 * While a lesson is prepared and the page is held, a drag moves the page
 * about in its area, whatever the tool, as the Hand tool's drag does. The
 * page is held by a key, which the keymap says: see `holdPage`.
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
  /**
   * The drawing under way over several presses, if there is one: what its
   * presses go to, how to drop it, and what to do when one of its own presses
   * has ended it.
   */
  #drawing: { drawing: Drawing; drop: (why: Dropped) => void; ended: () => void } | null = null;
  /**
   * True from when a press ends a drawing until the next press. If that
   * press was the second of a double-click, the double-click was the
   * drawing's, and is no tool's to act on.
   */
  #endedByPress = false;
  /** True if the press before the last one ended a drawing: `#endedByPress`, as the last press found it. */
  #followsEnd = false;
  readonly #edge: EdgeScroller;
  /** What a drag with the page held goes to, whatever the tool. */
  readonly #hand: Tool;
  /** True while the page is held, to be moved by a drag. */
  #pageHeld = false;
  /** The selection being moved with the arrow keys, until the key is let go. */
  #nudging: Carry | null = null;

  constructor(workspace: Workspace, view: PageView) {
    this.#workspace = workspace;
    this.#view = view;
    this.#editing = new TextEditing(workspace, view);
    this.#hand = new HandTool(view);
    this.#tools = {
      select: new SelectTool(workspace, view, this.#editing),
      text: new TextTool(workspace, this.#editing),
      shape: new ShapeTool(workspace, view),
      pen: new PenTool(workspace, view, 'pen'),
      highlighter: new PenTool(workspace, view, 'highlighter'),
      eraser: new EraserTool(workspace, view),
      hand: this.#hand,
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
    this.holdPage(false);
  }

  /** True while the pointer is over the page area. */
  get pointerIsOver(): boolean {
    return this.#view.viewport.matches(':hover');
  }

  /**
   * Holds the page, or lets it go. While it is held and a lesson is prepared,
   * a drag moves the page and is no tool's. Which key holds it, and when, is
   * the keymap's to say. A drag begun while it was held goes on to its lift.
   */
  holdPage(held: boolean): void {
    this.#pageHeld = held;
    this.#view.viewport.classList.toggle('is-page-held', held);
  }

  /**
   * Drops the gesture under way, if there is one, and the drawing under way
   * over several presses, if there is one, with nothing changed. Called when
   * the tool, the mode or the page changes under them, or the page is changed
   * by anything but what was being done itself.
   */
  cancelGesture(): void {
    // The press that is held first: it is the drawing's, and must not put down a corner in a drawing that has gone.
    this.#gesture?.drop();
    this.#drawing?.drop('overtaken');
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
    this.#followsEnd = this.#endedByPress;
    this.#endedByPress = false;

    if (this.#gesture) {
      // A second pointer, such as another finger, starts nothing while the first is at work.
      if (event.pointerId !== this.#gesture.pointerId) return;
      // The same pointer pressing again never lifted as far as this page knows. Start afresh:
      // the press that was held is dropped, and a drawing it was part of goes on.
      this.#gesture.drop();
    }

    const box = this.#editing.element;
    if (box) {
      // A press inside the box being typed in moves the caret, as usual.
      if (event.target instanceof Node && box.contains(event.target)) return;
    }
    // First, while what a field was typed for is still selected, or being typed in. The browser would take the
    // keyboard from the field after this press was acted on, and here it is kept from doing it at all.
    this.#workspace.leaveField();
    if (box) this.#workspace.finishTyping();

    // Stops the press from starting a text selection or moving keyboard focus.
    event.preventDefault();
    // A box opened by a double-click with Select is finished by a press that must not also pick something up.
    if (box && this.#workspace.tool !== 'text') return;
    // With the page held while preparing the press moves the page, and is no tool's and no drawing's. A page still
    // held from before teaching began is nothing there.
    const moves = this.#pageHeld && this.#workspace.mode === 'prep';
    const gesture = moves ? this.#hand.pointerDown(this.#pointer(event)) : this.#press(event);
    if (gesture) this.#follow(event, gesture);
  };

  /** What a press on the page area is for, and the gesture it starts, if it starts one. */
  #press(event: PointerEvent): Gesture | void {
    const pointer = this.#pointer(event);
    // A press on the revealer's cover is for the cover, whatever tool is in
    // hand. Nothing under it is written on, tapped or picked up.
    if (this.#view.overlay.isCover(event.target)) return this.#cover.pointerDown(pointer);

    if (this.#drawing) {
      // While something is being drawn over several presses, a press is its next one. Only the
      // first pointer down counts: a second finger on a touch screen puts nothing down.
      return event.isPrimary ? this.#drawing.drawing.press(pointer) : undefined;
    }

    // A handle is the Select tool's to drag, whatever is in hand: it lies over the page, and over what a tool would do there.
    const tool = pointer.handle === null ? this.#tool : this.#tools.select;
    const drawing = tool.begin?.(pointer, this.#drawingOver);
    if (!drawing) return tool.pointerDown(pointer);
    this.#followDrawing(drawing);
    // The press that started it is its first.
    return drawing.press(pointer);
  }

  /** For a drawing to say that it has ended itself. A press of its own that is still held goes with it. */
  #drawingOver = (): void => {
    if (!this.#drawing) return;
    this.#gesture?.drop();
    this.#drawing.ended();
  };

  /**
   * Follows a drawing made over several presses until it is finished or
   * dropped, and forgets it the moment it is over, before it changes the
   * lesson: a drawing's own change never drops it.
   */
  #followDrawing(drawing: Drawing): void {
    const over = (): void => {
      this.#drawing = null;
    };
    const following = followDrawing(
      {
        hover: (event) => drawing.hover?.(event),
        shift: (held) => drawing.shift?.(held),
        finish: () => {
          over();
          drawing.finish();
        },
        cancel: (why) => {
          over();
          drawing.cancel(why);
        },
      },
      () => this.#gesture === null,
    );
    this.#drawing = {
      drawing,
      drop: following.drop,
      ended: () => {
        following.end();
        over();
        this.#endedByPress = true;
      },
    };
  }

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
    edge.start(press.clientX, press.clientY, () => gesture.move?.(last));
    const over = (): void => {
      this.#gesture = null;
      edge.stop();
    };
    const drop = followPointer(pointerId, {
      move: (event) => {
        last = event;
        gesture.move?.(event);
        edge.pointerAt(event.clientX, event.clientY, gesture.scrollsAtEdge === true);
      },
      option: (held) => gesture.option?.(held),
      shift: (held) => gesture.shift?.(held),
      command: (held) => gesture.command?.(held),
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
    // The double-click that finished a drawing did that and nothing else, whatever tool finishing left in hand.
    if (this.#endedByPress) return;
    // Nor is its second press the start of another, if its first is what finished one: whatever that began is taken
    // back. Only now is it known to have been a double-click, by the Mac's own measure of one.
    if (this.#followsEnd && this.#drawing) return this.#drawing.drop('let-go');
    if (this.#editing.element || this.#view.overlay.isCover(event.target)) return;
    const drawing = this.#tool.doubleClick?.(this.#pointer(event), this.#drawingOver);
    if (drawing) this.#followDrawing(drawing);
  };

  #pointer(event: MouseEvent): PagePointer {
    const pointer = event instanceof PointerEvent ? event : null;
    const target = event.target instanceof Element ? event.target : null;
    const objectElement = target?.closest<HTMLElement>('[data-object-id]');
    // The words of the selected text box are laid over its handles, and say whose they are.
    const held = target?.closest<HTMLElement>('[data-held-id]');
    return {
      point: this.#view.pagePoint(event.clientX, event.clientY),
      clientX: event.clientX,
      clientY: event.clientY,
      objectId: objectElement?.dataset.objectId ?? held?.dataset.heldId ?? null,
      handle: target?.closest<HTMLElement>('[data-handle]')?.dataset.handle ?? null,
      shiftKey: event.shiftKey,
      // Only a pen reports how hard it is pressing.
      pressure: pointer?.pointerType === 'pen' ? pointer.pressure : NO_PRESSURE,
      pointerId: pointer?.pointerId ?? -1,
      onPage: this.#view.isOnPage(event.clientX, event.clientY),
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
