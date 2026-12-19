import type { AlignmentLine, Bounds } from '../model';

/** Something an object is resized by, and where it is on the page, in points. */
export interface ShownHandle {
  /** Which one it is: a corner or a side of the object's box, or an end of a line. */
  handle: string;
  at: readonly [x: number, y: number];
}

/** The handles of the one selected object: those it is resized by, and the one it is turned by. */
export interface ShownHandles {
  /** What it is resized by. None for a kind that is not resized by dragging. */
  resize: readonly ShownHandle[];
  /** How wide the hold of each of those is, in screen pixels: see `handleHold`. */
  hold: number;
  /** Where the handle it is turned by is on the page, in points. */
  turn: readonly [x: number, y: number];
  /** How far the object is turned, in degrees clockwise, so that its handles are drawn turned with it. */
  turned: number;
  /**
   * The part of the object that is pressed before its handles are: the words
   * of a text box, when they are short. They can lie right at a side of its
   * box, under the handle there, and they are the only place it can be
   * dragged by. `null` when no part of it is: see `wordsComeFirst`.
   */
  held: HeldPart | null;
}

/** A part of an object's box, as it is drawn: where it is before the object is turned, and the point it is turned about. */
export interface HeldPart {
  /** The id of the object it is part of. */
  of: string;
  box: Bounds;
  about: readonly [x: number, y: number];
}

/** What is shown of a polygon while it is drawn corner by corner, beside the polygon its corners make so far. */
export interface PolygonGuide {
  /** The corners put down so far, on the page, in points. */
  corners: ReadonlyArray<readonly [x: number, y: number]>;
  /**
   * Where the next corner would go if the pointer pressed now, to which a
   * line runs from the last corner. `null` for no line: the pointer has not
   * been heard from, or a press now would put down no corner.
   */
  next: readonly [x: number, y: number] | null;
  /** The corner a press now would finish the polygon on, by its place among them, or `null` if it would not finish it. */
  finishesOn: number | null;
}

const SVG = 'http://www.w3.org/2000/svg';

/** The name the turning handle goes by, where a resize handle has the name of its corner, side or end. */
export const TURN_HANDLE = 'turn';

/**
 * Which way each handle of a box resizes it, as an angle in degrees from
 * level, for the cursor shown over it. A handle of a line, which goes
 * anywhere, has none.
 */
const PULLS_AT: Record<string, number> = {
  left: 0,
  right: 0,
  'top-left': 45,
  'bottom-right': 45,
  top: 90,
  bottom: 90,
  'top-right': 135,
  'bottom-left': 135,
};

/** The cursor for resizing along each direction, by its angle from level to the nearest 45 degrees. */
const CURSORS: Record<number, string> = { 0: 'ew-resize', 45: 'nwse-resize', 90: 'ns-resize', 135: 'nesw-resize' };

/**
 * The cursor to show over a handle, of either sort, of a turned object: the one for the
 * direction it now pulls in. Nothing for an object that is not turned, whose
 * handles have the cursors the stylesheet gives them.
 */
export function cursorFor(handle: string, turned: number): string {
  const pull = PULLS_AT[handle];
  if (turned === 0 || pull === undefined) return '';
  return CURSORS[(Math.round((pull + turned) / 45) * 45) % 180]!;
}

/**
 * What is drawn over the page while something is being done to it, and is no
 * part of the lesson: the box being dragged to select with, the handles the
 * one selected object is resized and turned by, the copies a drag is about to
 * leave, the corners of a polygon being drawn, the ring round the eraser, and the revealer's cover while teaching. It lies above every object,
 * the class ink and a text box being typed in. Only a handle, the words of a
 * selected text box when they are short, which lie over its handles, and the cover take a press:
 * the rest lets it through to the page. At rest, with nothing
 * selected and the revealer off, it is empty, so a page looks exactly as it
 * did without it.
 */
export class Overlay {
  readonly #element: HTMLDivElement;
  #box: HTMLDivElement | null = null;
  /** What holds the handles, while there are any. */
  #handles: HTMLDivElement | null = null;
  /** How far the handles are shown moved, as the `translate` of what holds them. Handles that are yet to be drawn are drawn so too. */
  #handlesMoved = '';
  readonly #handle = new Map<string, HTMLDivElement>();
  /** The handle the object is turned by, while it shows. */
  #turn: HTMLDivElement | null = null;
  /** The part of the object that is pressed before its handles, while it has one. */
  #held: HTMLDivElement | null = null;
  /** What holds the copies being dragged, while there are any. */
  #copies: HTMLDivElement | null = null;
  /** The revealer's cover, while there is one. */
  #cover: HTMLDivElement | null = null;
  /** The corners of a polygon being drawn, and the line to the next, while there are any. */
  #guide: SVGSVGElement | null = null;
  /** The lines that show what a drag is lined up with, while there are any. */
  #lines: SVGSVGElement | null = null;
  /** The ring that shows how far the eraser reaches, while it is down. */
  #eraser: HTMLDivElement | null = null;

  constructor(surface: HTMLElement) {
    this.#element = document.createElement('div');
    this.#element.className = 'op-overlay';
    surface.append(this.#element);
  }

  /**
   * Shows the box being dragged to select with, or takes it away when given `null`.
   *
   * @param box where it is on the page, in points
   */
  showSelectionBox(box: Bounds | null): void {
    if (!box) {
      this.#box?.remove();
      this.#box = null;
      return;
    }
    if (!this.#box) {
      this.#box = document.createElement('div');
      this.#box.className = 'op-selection-box';
      this.#element.append(this.#box);
    }
    const style = this.#box.style;
    style.left = `${box.left}px`;
    style.top = `${box.top}px`;
    style.width = `${box.width}px`;
    style.height = `${box.height}px`;
  }

  /**
   * Shows these handles, and no others: `null` takes them all away. A handle
   * that is still wanted keeps its element and is only moved, so one that is
   * being dragged stays under the pointer that holds it. The handles of a
   * turned object are drawn turned with it.
   */
  showHandles(shown: ShownHandles | null): void {
    if (!shown) {
      this.#handles?.remove();
      this.#handles = null;
      this.#handle.clear();
      this.#turn = null;
      this.#held = null;
      return;
    }
    if (!this.#handles) {
      this.#handles = document.createElement('div');
      this.#handles.className = 'op-handles';
      this.#handles.style.translate = this.#handlesMoved;
      this.#element.append(this.#handles);
    }
    const turn = shown.turned === 0 ? '' : `${shown.turned}deg`;
    // The stylesheet sizes each resize handle from this.
    this.#handles.style.setProperty('--op-hold', `${shown.hold}px`);

    const wanted = new Set(shown.resize.map(({ handle }) => handle));
    for (const [name, element] of this.#handle) {
      if (wanted.has(name)) continue;
      element.remove();
      this.#handle.delete(name);
    }
    for (const { handle, at } of shown.resize) {
      let element = this.#handle.get(handle);
      if (!element) {
        element = document.createElement('div');
        element.className = 'op-handle';
        element.dataset.handle = handle;
        this.#handle.set(handle, element);
        this.#handles.append(element);
      }
      element.style.left = `${at[0]}px`;
      element.style.top = `${at[1]}px`;
      element.style.rotate = turn;
      element.style.cursor = cursorFor(handle, shown.turned);
    }

    if (!this.#turn) {
      this.#turn = document.createElement('div');
      this.#turn.className = 'op-turn-handle';
      this.#turn.dataset.handle = TURN_HANDLE;
      this.#handles.append(this.#turn);
    }
    this.#turn.style.left = `${shown.turn[0]}px`;
    this.#turn.style.top = `${shown.turn[1]}px`;
    this.#showHeld(shown.held, turn);
  }

  /**
   * Lays the part of the object that is pressed before its handles over
   * them, or takes it away. It is empty and unseen. A press on it is a press
   * on the object, which it names, and not on a handle that lies under it.
   *
   * @param turn how far the object is turned, as the `rotate` its handles have
   */
  #showHeld(held: HeldPart | null, turn: string): void {
    if (!held) {
      this.#held?.remove();
      this.#held = null;
      return;
    }
    if (!this.#held) {
      this.#held = document.createElement('div');
      this.#held.className = 'op-held';
      this.#handles!.append(this.#held);
    }
    const { box, about } = held;
    this.#held.dataset.heldId = held.of;
    const style = this.#held.style;
    style.left = `${box.left}px`;
    style.top = `${box.top}px`;
    style.width = `${box.width}px`;
    style.height = `${box.height}px`;
    // Turned about the point the object is, which need not be a point of this part of it.
    style.transformOrigin = `${about[0] - box.left}px ${about[1] - box.top}px`;
    style.rotate = turn;
  }

  /**
   * Shows the handles moved by an amount from where they were last put, in
   * points, to go with an object that is being shown moved and is not yet
   * moved in the lesson. No distance at all puts them back.
   *
   * It holds for handles that are drawn only after this is asked: an arrow
   * key that keeps a crop moves the picture before the page has been drawn
   * again with the picture's handles in place of the crop's.
   */
  showHandlesMoved(by: readonly [dx: number, dy: number]): void {
    this.#handlesMoved = by[0] === 0 && by[1] === 0 ? '' : `${by[0]}px ${by[1]}px`;
    if (this.#handles) this.#handles.style.translate = this.#handlesMoved;
  }

  /**
   * Shows copies of objects being dragged, before there are any such objects
   * in the lesson: each looks as the element given for it does now, and is as
   * far from it as `by`, in points. They are drawn above everything on the
   * page, though each will land on top of its own layer. Calling again moves
   * the same copies. `null` takes them away.
   *
   * @param of the elements of the objects being copied, as they are drawn where the lesson has them
   */
  showCopies(of: readonly HTMLElement[] | null, by: readonly [dx: number, dy: number] = [0, 0]): void {
    if (!of || of.length === 0) {
      this.#copies?.remove();
      this.#copies = null;
      return;
    }
    if (!this.#copies) {
      this.#copies = document.createElement('div');
      this.#copies.className = 'op-copies';
      // Pictures only: nothing in them takes a press, whatever the objects they are of would.
      this.#copies.inert = true;
      for (const element of of) {
        const copy = element.cloneNode(true) as HTMLElement;
        // It is a picture of an object to come, not one a press could find.
        delete copy.dataset.objectId;
        this.#copies.append(copy);
      }
      // Under the handles, which are shown moved along with it.
      this.#element.prepend(this.#copies);
    }
    this.#copies.style.translate = `${by[0]}px ${by[1]}px`;
  }

  /**
   * Shows the corners of a polygon that is being drawn corner by corner, each
   * as a small ring, with a line from the last to where the next would go, or
   * takes them away when given `null`. The corner a press would finish the
   * polygon on is marked. None of it takes a press, and all of it lies under
   * the revealer's cover, as the polygon itself does.
   */
  showPolygonGuide(guide: PolygonGuide | null): void {
    if (!guide) {
      this.#guide?.remove();
      this.#guide = null;
      return;
    }
    if (!this.#guide) {
      // The drawing overflows this one-point svg, as a shape's does.
      this.#guide = document.createElementNS(SVG, 'svg');
      this.#guide.setAttribute('class', 'op-polygon-guide');
      this.#guide.setAttribute('width', '1');
      this.#guide.setAttribute('height', '1');
      this.#guide.setAttribute('aria-hidden', 'true');
      // Under the revealer's cover, if there is one: nothing of a drawing shows on the cover.
      this.#element.insertBefore(this.#guide, this.#cover);
    }
    const parts: SVGElement[] = [];
    const last = guide.corners.at(-1);
    if (last && guide.next) {
      const line = document.createElementNS(SVG, 'line');
      for (const [name, value] of [['x1', last[0]], ['y1', last[1]], ['x2', guide.next[0]], ['y2', guide.next[1]]] as const) line.setAttribute(name, String(value));
      parts.push(line);
    }
    guide.corners.forEach(([x, y], index) => {
      const ring = document.createElementNS(SVG, 'circle');
      ring.setAttribute('cx', String(x));
      ring.setAttribute('cy', String(y));
      if (index === guide.finishesOn) ring.setAttribute('class', 'finishes');
      parts.push(ring);
    });
    this.#guide.replaceChildren(...parts);
  }

  /**
   * Shows the lines that say what a drag is lined up with, each where the model put it on the
   * page, in points, or takes them away when given none. They take no press.
   */
  showAlignmentLines(lines: readonly AlignmentLine[]): void {
    if (lines.length === 0) {
      this.#lines?.remove();
      this.#lines = null;
      return;
    }
    if (!this.#lines) {
      // The drawing overflows this one-point svg, as a shape's does.
      this.#lines = document.createElementNS(SVG, 'svg');
      this.#lines.setAttribute('class', 'op-alignment-lines');
      this.#lines.setAttribute('width', '1');
      this.#lines.setAttribute('height', '1');
      this.#lines.setAttribute('aria-hidden', 'true');
      this.#element.append(this.#lines);
    }
    this.#lines.replaceChildren(
      ...lines.map(({ runs, at, from, to }) => {
        const line = document.createElementNS(SVG, 'line');
        const ends = runs === 'vertical' ? { x1: at, y1: from, x2: at, y2: to } : { x1: from, y1: at, x2: to, y2: at };
        for (const [name, value] of Object.entries(ends)) line.setAttribute(name, String(value));
        return line;
      }),
    );
  }

  /**
   * Shows how far the eraser reaches, as a ring about where it is, or takes
   * the ring away when given `null`.
   *
   * @param at the eraser's middle on the page, in points
   * @param radius how far it reaches, in points
   */
  showEraser(at: readonly [x: number, y: number] | null, radius = 0): void {
    if (!at) {
      this.#eraser?.remove();
      this.#eraser = null;
      return;
    }
    if (!this.#eraser) {
      this.#eraser = document.createElement('div');
      this.#eraser.className = 'op-eraser';
      // Under the revealer's cover, if there is one: the ring does not show on the cover.
      this.#element.insertBefore(this.#eraser, this.#cover);
    }
    const style = this.#eraser.style;
    style.left = `${at[0] - radius}px`;
    style.top = `${at[1] - radius}px`;
    style.width = `${radius * 2}px`;
    style.height = `${radius * 2}px`;
  }

  /**
   * Shows the revealer's cover over a part of the page, or takes it away
   * when given `null`. Unlike the rest of what is here, the cover takes a
   * press anywhere on it, so that nothing under it does.
   *
   * @param over the part of the page it covers, in points: from its edge to the bottom of the page
   */
  showCover(over: Bounds | null): void {
    if (!over) {
      this.#cover?.remove();
      this.#cover = null;
      return;
    }
    if (!this.#cover) {
      this.#cover = document.createElement('div');
      this.#cover.className = 'op-cover';
      // Last, and so above whatever else is here.
      this.#element.append(this.#cover);
    }
    const style = this.#cover.style;
    style.left = `${over.left}px`;
    style.top = `${over.top}px`;
    style.width = `${over.width}px`;
    style.height = `${over.height}px`;
  }

  /** True if a press that landed on this is a press on the revealer's cover. */
  isCover(target: EventTarget | null): boolean {
    return this.#cover !== null && target === this.#cover;
  }

  /** Takes away whatever is showing, for when another page is shown. */
  clear(): void {
    this.showSelectionBox(null);
    this.showHandles(null);
    this.showCopies(null);
    this.showPolygonGuide(null);
    this.showAlignmentLines([]);
    this.showEraser(null);
    this.showCover(null);
  }
}
