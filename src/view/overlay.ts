import type { Bounds } from '../model';

/**
 * What is drawn over the page while something is being done to it, and is no
 * part of the lesson: the box being dragged to select with. It lies above
 * every object, the class ink and a text box being typed in, and takes no
 * clicks. At rest it is empty, so a page looks exactly as it did without it.
 */
export class Overlay {
  readonly #element: HTMLDivElement;
  #box: HTMLDivElement | null = null;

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

  /** Takes away whatever is showing, for when another page is shown. */
  clear(): void {
    this.showSelectionBox(null);
  }
}
