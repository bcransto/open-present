import type { Bounds } from '../model';

/** Something an object is resized by, and where it is on the page, in points. */
export interface ShownHandle {
  /** Which one it is: a corner or a side of the object's box, or an end of a line. */
  handle: string;
  at: readonly [x: number, y: number];
}

/**
 * What is drawn over the page while something is being done to it, and is no
 * part of the lesson: the box being dragged to select with, and the handles
 * the one selected object is resized by. It lies above every object, the
 * class ink and a text box being typed in. Only a handle takes a press: the
 * rest lets it through to the page. At rest, with nothing selected, it is
 * empty, so a page looks exactly as it did without it.
 */
export class Overlay {
  readonly #element: HTMLDivElement;
  #box: HTMLDivElement | null = null;
  /** What holds the handles, while there are any. */
  #handles: HTMLDivElement | null = null;
  readonly #handle = new Map<string, HTMLDivElement>();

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
   * Shows these handles, and no others: none takes them all away. A handle
   * that is still wanted keeps its element and is only moved, so one that is
   * being dragged stays under the pointer that holds it.
   */
  showHandles(handles: readonly ShownHandle[]): void {
    if (handles.length === 0) {
      this.#handles?.remove();
      this.#handles = null;
      this.#handle.clear();
      return;
    }
    if (!this.#handles) {
      this.#handles = document.createElement('div');
      this.#handles.className = 'op-handles';
      this.#element.append(this.#handles);
    }

    const wanted = new Set(handles.map(({ handle }) => handle));
    for (const [name, element] of this.#handle) {
      if (wanted.has(name)) continue;
      element.remove();
      this.#handle.delete(name);
    }
    for (const { handle, at } of handles) {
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
    }
  }

  /**
   * Shows the handles moved by an amount from where they were last put, in
   * points, to go with an object that is being shown moved and is not yet
   * moved in the lesson. No distance at all puts them back.
   */
  showHandlesMoved(by: readonly [dx: number, dy: number]): void {
    if (this.#handles) this.#handles.style.translate = by[0] === 0 && by[1] === 0 ? '' : `${by[0]}px ${by[1]}px`;
  }

  /** Takes away whatever is showing, for when another page is shown. */
  clear(): void {
    this.showSelectionBox(null);
    this.showHandles([]);
  }
}
