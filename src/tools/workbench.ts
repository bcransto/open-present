import type { PageView } from '../view/page-view';
import { NO_PRESSURE } from '../model';
import { isScreenOpen, isTextTarget } from '../text-target';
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
import type { Drawing, Gesture, PagePointer, Tool, ToolId, Workspace } from './types';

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
 * is being typed in, a press outside it saves the box and returns to Select,
 * and does nothing else.
 *
 * A press on the revealer's cover is the other: it goes to the cover, and to
 * no tool.
 *
 * It scrolls the page under a drag held near an edge of the page
 * area, for the gestures that ask for it: see `Gesture.scrollsAtEdge`.
 *
 * While a lesson is prepared, a drag with Space held moves the page about in
 * its area, whatever the tool, as the Hand tool's drag does. Space is taken
 * for that only while the pointer is over the page area, and never while
 * text is being typed, when it is a space.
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
  #drawing: { drawing: Drawing; drop: () => void; ended: () => void } | null = null;
  /**
   * True from when a press ends a drawing until the next press. If that
   * press was the second of a double-click, the double-click was the
   * drawing's, and is no tool's to act on.
   */
  #endedByPress = false;
  readonly #edge: EdgeScroller;
  /** What a drag with Space held goes to, whatever the tool. */
  readonly #hand: Tool;
  /** True while Space is held to move the page by. */
  #spaceHeld = false;
  /** True if the last thing heard from was a key that takes the keyboard from one control to another: Tab, or an arrow. */
  #lastWasStep = false;
  /**
   * The controls the keyboard has been taken to by the keyboard, by Tab or an
   * arrow, since the pointer last pressed. One of these that has the keyboard
   * is pressed by Space. It is by the control and not by the moment, because
   * the keyboard is handed about without anyone asking: a screen or a menu
   * that closes gives it back to whatever opened it, and the window coming
   * back to the front tells the control that had it that it has it again.
   * Neither makes a button that was clicked one the keyboard was taken to,
   * whatever key was pressed last, and neither undoes it for one that was.
   *
   * The browser's own word for it, `:focus-visible`, will not do: Chrome
   * makes it so of a button a click left the keyboard with as soon as any key
   * goes down, Space among them.
   */
  #ledTo = new WeakSet<EventTarget>();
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
    window.addEventListener('keydown', this.#noteKey, true);
    window.addEventListener('pointerdown', this.#notePointer, true);
    window.addEventListener('focusin', this.#noteFocus);
    window.addEventListener('blur', this.#noteLeft);
    window.addEventListener('keydown', this.#onKeyDown);
    window.addEventListener('keyup', this.#onKeyUp);
    window.addEventListener('blur', this.#letGoOfSpace);
  }

  destroy(): void {
    this.#workspace.finishEditing();
    this.finishNudge();
    this.cancelGesture();
    this.#view.viewport.removeEventListener('pointerdown', this.#onPointerDown);
    this.#view.viewport.removeEventListener('dblclick', this.#onDoubleClick);
    window.removeEventListener('keydown', this.#noteKey, true);
    window.removeEventListener('pointerdown', this.#notePointer, true);
    window.removeEventListener('focusin', this.#noteFocus);
    window.removeEventListener('blur', this.#noteLeft);
    window.removeEventListener('keydown', this.#onKeyDown);
    window.removeEventListener('keyup', this.#onKeyUp);
    window.removeEventListener('blur', this.#letGoOfSpace);
    this.#letGoOfSpace();
  }

  #noteKey = (event: KeyboardEvent): void => {
    const steps = event.key === 'Tab' || event.key.startsWith('Arrow');
    this.#lastWasStep = steps && !event.metaKey && !event.ctrlKey && !event.altKey;
  };

  #notePointer = (): void => {
    this.#lastWasStep = false;
    this.#ledTo = new WeakSet();
  };

  /** The keyboard has gone to something: taken there by the keyboard, if Tab or an arrow was the last thing heard from. */
  #noteFocus = (event: FocusEvent): void => {
    if (this.#lastWasStep && event.target) this.#ledTo.add(event.target);
  };

  /** The window is left. What is heard when it comes back was not brought about by a key pressed before. */
  #noteLeft = (): void => {
    this.#lastWasStep = false;
  };

  /**
   * Space going down. It is taken to move the page by while a lesson is
   * prepared and the pointer is over the page area, and then it does nothing
   * else: it scrolls nothing, and presses no button that a click left the
   * keyboard with. Anywhere else, and while text is typed or a screen is
   * open, it is left alone. So it is for a control the keyboard was taken to
   * by the keyboard, by Tab or an arrow: Space is how that is pressed,
   * wherever the pointer happens to rest.
   */
  #onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== ' ') return;
    if (!this.#spaceHeld) {
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      if (this.#workspace.mode !== 'prep' || this.#editing.element || isTextTarget(event.target) || isScreenOpen()) return;
      if (document.activeElement && this.#ledTo.has(document.activeElement)) return;
      if (!this.#view.viewport.matches(':hover')) return;
      this.#spaceHeld = true;
      this.#view.viewport.classList.add('is-space-held');
    }
    event.preventDefault();
  };

  #onKeyUp = (event: KeyboardEvent): void => {
    if (event.key !== ' ' || !this.#spaceHeld) return;
    // A button that has the keyboard is pressed by Space coming up. Not by this one.
    event.preventDefault();
    this.#letGoOfSpace();
  };

  /** Space is up, or may be: a key let go while another window had the keyboard is never heard. A drag it began goes on to its lift. */
  #letGoOfSpace = (): void => {
    this.#spaceHeld = false;
    this.#view.viewport.classList.remove('is-space-held');
  };

  /**
   * Drops the gesture under way, if there is one, and the drawing under way
   * over several presses, if there is one, with nothing changed. Called when
   * the tool, the mode or the page changes under them, or the page is changed
   * by anything but what was being done itself.
   */
  cancelGesture(): void {
    // The press that is held first: it is the drawing's, and must not put down a corner in a drawing that has gone.
    this.#gesture?.drop();
    this.#drawing?.drop();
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
      // A press anywhere else on the page area saves the box and returns to
      // Select. That is all this press does: it must not start another box.
      event.preventDefault();
      this.#workspace.finishEditing();
      this.#workspace.setTool('select');
      return;
    }

    // Stops the press from starting a text selection or moving keyboard focus.
    event.preventDefault();
    // With Space held while preparing the press moves the page, and is no tool's and no drawing's. Space still held
    // from before teaching began is nothing there.
    const moves = this.#spaceHeld && this.#workspace.mode === 'prep';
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

    const tool = this.#tool;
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
