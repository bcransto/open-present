import { isInkObject, isShapeObject, isTextObject } from '../format';
import type { Page } from '../format';
import { drawOrder, hasAction } from '../model';
import { createInkElement, styleInk } from './ink-element';
import { createShapeElement, styleShape } from './shape-element';
import { styleTextBox } from './text-box';

export interface ObjectLayerState {
  /** Ids of the selected objects. */
  selection: readonly string[];
  /** The object being edited in place, which is hidden while its editor stands in for it. */
  editingId: string | null;
  /** True while teaching. */
  teaching: boolean;
  /**
   * Ids of the objects that are not showing right now, while teaching. They
   * are not drawn at all. While preparing this is empty: an object that starts
   * hidden shows faintly instead, so it can be worked on.
   */
  hidden: ReadonlySet<string>;
  /** An object to point out with an outline, such as a tap target hovered in the controls. */
  highlightId: string | null;
}

function createTextElement(): HTMLDivElement {
  const element = document.createElement('div');
  element.className = 'op-text';
  return element;
}

/**
 * Draws a page's objects as HTML elements inside the page surface, where one
 * CSS pixel is one PDF point. Elements are kept between redraws and matched to
 * objects by id, so a redraw only changes what is different.
 */
export class ObjectLayer {
  readonly #surface: HTMLElement;
  readonly #elements = new Map<string, HTMLElement>();

  constructor(surface: HTMLElement) {
    this.#surface = surface;
  }

  render(page: Page, state: ObjectLayerState): void {
    const seen = new Set<string>();

    drawOrder(page.objects).forEach((object, order) => {
      let element: HTMLElement;
      if (isTextObject(object)) {
        element = this.#element(object.id, createTextElement);
        styleTextBox(element, { ...object, autoWidth: object.autoWidth ?? false }, page.size[0]);
        if (element.textContent !== object.text) element.textContent = object.text;
      } else if (isShapeObject(object)) {
        element = this.#element(object.id, createShapeElement);
        styleShape(element, object);
      } else if (isInkObject(object)) {
        element = this.#element(object.id, createInkElement);
        styleInk(element, object);
      } else {
        // An object type this build does not know is never drawn.
        return;
      }
      seen.add(object.id);

      // Stacking is set with z-index, not by moving elements around.
      element.style.zIndex = String(order);
      element.classList.toggle('is-selected', state.selection.includes(object.id));
      element.classList.toggle('is-editing', state.editingId === object.id);
      // Faint only while preparing. While teaching, an object that starts hidden
      // is either not there or, once revealed, shown plainly.
      element.classList.toggle('starts-hidden', !state.teaching && object.hidden === true);
      element.classList.toggle('has-action', hasAction(object));
      element.classList.toggle('is-highlighted', state.highlightId === object.id);
      element.hidden = state.hidden.has(object.id);
    });

    for (const [id, element] of this.#elements) {
      if (seen.has(id)) continue;
      element.remove();
      this.#elements.delete(id);
    }
  }

  /** The element drawn for an object, if it is on the page being shown. */
  elementFor(id: string): HTMLElement | undefined {
    return this.#elements.get(id);
  }

  /** Removes every element, for when another page is shown. */
  clear(): void {
    for (const element of this.#elements.values()) element.remove();
    this.#elements.clear();
  }

  #element(id: string, create: () => HTMLElement): HTMLElement {
    let element = this.#elements.get(id);
    if (!element) {
      element = create();
      element.dataset.objectId = id;
      this.#elements.set(id, element);
      this.#surface.append(element);
    }
    return element;
  }
}
