import { isKnownObject } from '../format';
import type { KnownObject, ObjectType, Page } from '../format';
import { drawOrder, hasAction } from '../model';
import { createInkElement, styleInk } from './ink-element';
import { createShapeElement, styleShape } from './shape-element';
import { createTextElement, styleTextBox } from './text-box';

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

/** How one kind of object is drawn: the element made for it, and how that is kept up to date. */
interface Drawer<T extends KnownObject> {
  create(): HTMLElement;
  style(element: HTMLElement, object: T, page: Page): void;
}

/** Each kind of object is drawn once, here. A new kind does not compile until it is too. */
const DRAWERS: { [T in ObjectType]: Drawer<Extract<KnownObject, { type: T }>> } = {
  text: {
    create: createTextElement,
    style(element, object, page) {
      styleTextBox(element, { ...object, autoWidth: object.autoWidth ?? false }, page.size[0]);
      if (element.textContent !== object.text) element.textContent = object.text;
    },
  },
  shape: { create: createShapeElement, style: (element, object) => styleShape(element, object) },
  ink: { create: createInkElement, style: (element, object) => styleInk(element, object) },
};

function drawerFor<T extends KnownObject>(object: T): Drawer<T> {
  // The table is keyed by type, so the entry found is the one for this object.
  return DRAWERS[object.type] as unknown as Drawer<T>;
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
      // A kind of object this build does not know is never drawn.
      if (!isKnownObject(object)) return;
      const drawer = drawerFor(object);
      const element = this.#element(object.id, drawer.create);
      drawer.style(element, object, page);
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
