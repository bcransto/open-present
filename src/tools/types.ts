import type { Page, TextMarks } from '../format';
import type { Command, DraftColor, DraftLink, IdPrefix, InkTool, Locks, Paint, PenStyle, ShapeToDraw, TextMark, TextStyle } from '../model';

export type ToolId = 'select' | 'text' | 'shape' | 'pen' | 'highlighter' | 'eraser' | 'hand';

/**
 * `prep` is for building a lesson: objects can be selected, moved and edited,
 * and the pen and the highlighter draw permanent ink. `teach` is for giving it: they draw
 * class ink and the Shape tool draws shapes and polygons, all on the class
 * layer, and a text box, shape, picture or polygon that is not locked can be
 * dragged, which keeps where a prepared one was prepared and saves how far
 * it was moved in class.
 */
export type Mode = 'prep' | 'teach';

/** The tools on offer in each mode. Text is for building a lesson, not for giving one. */
export const TOOLS_IN: Readonly<Record<Mode, readonly ToolId[]>> = {
  prep: ['select', 'text', 'shape', 'pen', 'highlighter', 'eraser', 'hand'],
  teach: ['select', 'shape', 'pen', 'highlighter', 'eraser', 'hand'],
};

/**
 * The tool in hand once something has been made with one, or a text box has
 * been finished: the same one, so that several can be made one after another.
 *
 * This is the one place that says so. Tools do not choose: they say what they
 * have made (`Workspace.made`), and the window asks this. To go back to Select
 * after each, give back `'select'` for the tools that should.
 */
export function toolAfterMaking(tool: ToolId): ToolId {
  return tool;
}

/** A text box that is being typed in. The workspace holds one while editing. */
export interface EditingHandle {
  /** Saves the box (or discards it, if it is empty) and ends the editing. */
  commit(): void;
  /** Shows a change to the formatting of the whole box in the box straight away: its size, how it is aligned. A color picked while it is typed in is for words, and goes to `color`. */
  restyle(style: TextStyle): void;
  /** A mark pressed: put on the words selected in the box or taken off them, or with only a caret, set for what is typed next. */
  format(mark: TextMark): void;
  /** A web link given for words of the box, or with `null` taken off them: the words selected in it, or the whole link its caret is in. */
  link(address: string | null): void;
  /** A color picked for words of the box: put on the words selected in it, or with only a caret, made the color of what is typed next. */
  color(color: string): void;
  /** Gives the keyboard back to the box, after a field outside it had it. */
  resume(): void;
  /** Takes back the last step of what was typed in the box since it was opened, if there is one. Nothing else in the lesson. */
  undo(): void;
  /** Puts back the step last taken back, if there is one. */
  redo(): void;
}

/** A picture that is being cropped. The workspace holds one while it is. */
export interface CroppingHandle {
  /** Saves the crop, if it changed what shows, and ends the cropping. */
  commit(): void;
}

/**
 * What a tool can see and do in the window. The Svelte session provides it, so
 * tools stay plain TypeScript.
 */
export interface Workspace {
  /** The page in view. */
  readonly page: Page;

  readonly mode: Mode;

  readonly tool: ToolId;

  /** Ids of the selected objects on the page in view. */
  readonly selection: readonly string[];
  select(ids: readonly string[]): void;
  /**
   * A tool has added an object to the page. While preparing it is left
   * selected. While teaching nothing ever is. Which tool is then in hand is
   * not the tool's to say: see `toolAfterMaking`.
   */
  made(id: string): void;

  /** Whether locks hold, or are being ignored for a moment so that locked objects can be moved. */
  readonly locks: Locks;

  /**
   * Runs a command on the lesson, as one step that can be undone.
   *
   * @returns false if the lesson would not take it and is as it was, as one that is open read-only will not
   */
  run(command: Command): boolean;
  newId(prefix: IdPrefix): string;

  readonly isEditing: boolean;
  /**
   * Starts a text edit. Any edit already open is saved first.
   *
   * @param objectId the box being edited, or `null` for a new one
   * @param style the formatting the box starts with
   */
  beginEditing(handle: EditingHandle, objectId: string | null, style: TextStyle): void;
  /**
   * Told by the box being typed in which marks the buttons for them should
   * show, those at its caret or of the words selected in it, and what the
   * control for a web link on words and the control for a color should show
   * there.
   */
  showTextMarks(marks: TextMarks, link: DraftLink, color: DraftColor): void;
  /** Called by the handle once its box has been saved or discarded. */
  endEditing(): void;
  /**
   * Starts the cropping of a picture, which is then the one object selected.
   * Whatever is open already, a text edit or another crop, is saved first.
   */
  beginCropping(handle: CroppingHandle, objectId: string): void;
  /** Called once the crop has been saved or dropped. */
  endCropping(): void;
  /** Saves the open edit, if there is one: a text box being typed in, or a picture being cropped. */
  finishEditing(): void;
  /**
   * Finishes the text box being typed in, as Esc does and a press outside it.
   * Which tool is then in hand is not the tool's to say: see `toolAfterMaking`.
   */
  finishTyping(): void;

  /**
   * Applies what is being typed in a field of the controls to what it was
   * typed for, and gives the keyboard back to the page. A text box typed in on
   * the page is not one of these: see `finishTyping`.
   */
  leaveField(): void;

  /** The formatting in force: the open edit's, else the selected box's, else the default for new boxes. */
  readonly textStyle: TextStyle;

  /** The fill and outline in force: the selected shape's or polygon's, else what the next one drawn gets. */
  readonly paint: Paint;

  /** What the Shape tool draws next: a kind of shape, or a polygon. */
  readonly shapeToDraw: ShapeToDraw;

  /** How many equal sides a polygon is drawn with by a drag. */
  readonly polygonSides: number;

  /** The colour and width the pen draws with, or the highlighter. */
  inkStyle(tool: InkTool): PenStyle;

  /** How much of its page's width a text box made by a click is given: one of `TEXT_BOX_SHARES`. */
  readonly newTextBoxShare: number;

  /** How far the eraser reaches from its middle, in points on the page: one of its sizes. */
  readonly eraser: number;

  /**
   * Where the edge of the revealer's cover is on the page in view, in points
   * down from its top, or `null` when there is no cover.
   */
  readonly cover: number | null;
  /** Leaves the cover's edge at a place on the page in view, when a drag of it ends. */
  pullCover(to: number): void;

  /**
   * True if tapping this object while teaching would do something: show or hide, go to a page, or open a web link.
   *
   * @param letter the place in a text box's words of the letter the tap is on, if it is on one that the page says takes a press
   */
  canTap(objectId: string, letter?: number): boolean;
  /**
   * Fires an object's tap action: shows its hidden targets and hides its shown ones, or goes to a page, or opens a web
   * link in a new tab. A tap on words of a text box that are a web link opens theirs.
   */
  tap(objectId: string, letter?: number): void;
}

/** A pointer event on the page area, in the terms tools think in. */
export interface PagePointer {
  /** Where it is, in PDF points from the page's top-left. */
  point: [x: number, y: number];
  /** Where it is on screen. */
  clientX: number;
  clientY: number;
  /** The object under it, if any. */
  objectId: string | null;
  /** The handle under it, if any, by its name: one of those the selected object is resized by. */
  handle: string | null;
  /** True if Shift is held, which adds to the selection instead of replacing it. */
  shiftKey: boolean;
  /** How hard a pen is pressing, from 0 to 1. A mouse or a finger gives 0.5. */
  pressure: number;
  /** Which pointer this is, so a drag can follow it and ignore any other touch. */
  pointerId: number;
  /** False when it is on the grey area around the page. */
  onPage: boolean;
}

/**
 * Why a gesture was dropped before its pointer lifted.
 *
 * `let-go`: Esc was pressed, or the browser took the pointer away. Nothing
 * else has changed, so whatever the gesture showed or selected is its own to
 * put back.
 *
 * `overtaken`: the tool, the mode or the page changed under it, the page
 * itself was changed by something else, as by Delete or Undo, or its
 * pointer pressed again without ever lifting. What is selected now was
 * decided by whatever overtook it, and is not the gesture's to put back.
 */
export type Dropped = 'let-go' | 'overtaken';

/**
 * What a tool does with a press once it is down: a drag of a shape, a stroke
 * of the pen. The tool only says what happens. Following the pointer, and
 * deciding when the gesture is over, is done for it in one place: see
 * `followPointer`.
 *
 * It ends exactly once, with `up` or with `cancel`, and never both.
 */
export interface Gesture {
  /**
   * True while the page should scroll under this gesture when the pointer is
   * held near an edge of the page area: while an object or a
   * selection box is being dragged. Not for the pen, whose handwriting a
   * moving page would stretch. It is asked each time the pointer moves, so a
   * press that has not yet become a drag can say no.
   *
   * The pointer is still while the page scrolls, so after each scroll `move`
   * is told again with the event it was last given. A gesture that says yes
   * must work from where the pointer is on the page, not on the screen.
   */
  readonly scrollsAtEdge?: boolean;
  /** The pointer moved, or the page was scrolled under it. */
  move?(event: PointerEvent): void;
  /**
   * Option was pressed or let go while the gesture is under way, for a
   * gesture that Option changes: a drag that leaves copies while it is held.
   * A key can change with the pointer still, so this is told apart from
   * `move`, and a gesture goes by what it was last told here, not by the
   * events it is given. It starts as not held, and is told before the first
   * `move`, and before `up`, if that is not so.
   */
  option?(held: boolean): void;
  /**
   * Shift was pressed or let go while the gesture is under way, for a
   * gesture that Shift changes: a drag of a handle, which it holds to a
   * shape or to a step. Told as `option` is, and for the same reason: what
   * is shown must be what letting go would save, and the pointer need not
   * move for the key to change.
   */
  shift?(held: boolean): void;
  /**
   * Command was pressed or let go while the gesture is under way, for a
   * gesture that Command changes: a drag of objects, which is not pulled into
   * line with anything while it is held. Told as `option` is.
   */
  command?(held: boolean): void;
  /** The pointer lifted. Finish what was started. */
  up?(event: PointerEvent): void;
  /**
   * The gesture was dropped: Esc was pressed, the browser took the pointer
   * away, or the tool, the mode or the page changed under it. Put back
   * whatever was shown, and change nothing in the lesson.
   *
   * @param why which of those it was, for a gesture that changes what is selected
   */
  cancel?(why: Dropped): void;
}

/**
 * Something done over several presses: a polygon drawn corner by corner, or a
 * picture cropped by its handles. It is
 * under way from the press that starts it until it is finished or dropped,
 * with the pointer up or down, and nothing reaches the lesson before it is
 * finished. The tool only says what happens. Following it is done in one
 * place, as a gesture is followed: see `followDrawing`.
 *
 * It keeps the rules a gesture keeps. It ends exactly once: finished, by
 * Return or by one of its own presses, or dropped, with `cancel` or by
 * itself when its only press is dropped. Esc drops it
 * with nothing changed, and so does a change of tool, mode or page under it.
 * It learns of Shift through `shift`, at any time, and never from a pointer
 * event. What it shows is what finishing it would save.
 *
 * Each press while it is under way is its own, the first included, and is
 * followed to its lift as any press is. Esc while a press is held drops that
 * press alone, as it drops any gesture. With the pointer up it drops the drawing.
 */
export interface Drawing {
  /**
   * A press on the page area while the drawing is under way. Gives back the
   * gesture that follows it until it lifts, if the press is for the drawing.
   * That gesture is not told of Shift: the drawing is, here.
   */
  press(pointer: PagePointer): Gesture | void;
  /** The pointer moved with nothing pressed, or the page was scrolled under it. */
  hover?(event: PointerEvent): void;
  /** Shift was pressed or let go, whether or not a press is held. It starts as not held. */
  shift?(held: boolean): void;
  /** Return was pressed with nothing held: finish with what there is so far. */
  finish(): void;
  /**
   * The drawing was dropped. Take away whatever was shown, and change nothing in the lesson.
   *
   * @param why as for a gesture
   */
  cancel(why: Dropped): void;
}

export interface Tool {
  /** A press on the page area. Gives back a gesture if the press starts one. */
  pointerDown(pointer: PagePointer): Gesture | void;
  /**
   * A press on the page area with no drawing under way, asked before
   * `pointerDown`. Gives back a drawing if the press starts one that is made
   * over several presses. The press itself is then handed to the drawing as
   * its first, and `pointerDown` is not asked.
   *
   * @param over for the drawing to call when it has ended itself, before it
   *   changes the lesson: by one of its presses that finished it, by its only
   *   press being dropped, which leaves nothing of it, or because it was kept
   *   by what was done next. It is then no longer under way, and a press of it
   *   that is still held is dropped
   */
  begin?(pointer: PagePointer, over: () => void): Drawing | void;
  /**
   * A double-click on the page area. Gives back a drawing if it starts one,
   * as a double-click on a picture starts cropping it. The two presses that
   * made the double-click were not the drawing's: its first is the next.
   *
   * @param over as for `begin`
   */
  doubleClick?(pointer: PagePointer, over: () => void): Drawing | void;
}
