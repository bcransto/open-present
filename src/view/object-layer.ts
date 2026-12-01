import { isTextObject } from '../format';
import type { Page } from '../format';
import { drawOrder } from '../model';
import { styleTextBox } from './text-box';

export interface ObjectLayerState {
  /** Ids of the selected objects. */
  selection: readonly string[];
  /** The object being edited in place, which is hidden while its editor stands in for it. */
  editingId: string | null;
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
      // Shapes and ink arrive in later steps. An object type this build does
      // not know is never drawn.
      if (!isTextObject(object)) return;
      seen.add(object.id);

      let element = this.#elements.get(object.id);
      if (!element) {
        element = document.createElement('div');
        element.className = 'op-text';
        element.dataset.objectId = object.id;
        this.#elements.set(object.id, element);
        this.#surface.append(element);
      }

      styleTextBox(element, { ...object, autoWidth: object.autoWidth ?? false }, page.size[0]);
      if (element.textContent !== object.text) element.textContent = object.text;
      // Stacking is set with z-index, not by moving elements around.
      element.style.zIndex = String(order);
      element.classList.toggle('is-selected', state.selection.includes(object.id));
      element.classList.toggle('is-editing', state.editingId === object.id);
      element.classList.toggle('starts-hidden', object.hidden === true);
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
}
