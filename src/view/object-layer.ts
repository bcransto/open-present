import { isKnownObject } from '../format';
import type { AssetMap, KnownObject, ObjectType, Page } from '../format';
import { classOffset, drawOrder, hasAction, isClassInk, isLocked, rotationOf } from '../model';
import type { Locks, TextMeasurer } from '../model';
import { createImageElement, findImageFile, styleImage } from './image-element';
import { createInkElement, styleInk } from './ink-element';
import { PictureSources } from './picture-sources';
import { createPolygonElement, stylePolygon } from './polygon-element';
import { createShapeElement, styleShape } from './shape-element';
import { stackingNumbers } from './stacking';
import { createTextElement, drawTextObject } from './text-box';

export interface ObjectLayerState {
  /** Ids of the selected objects. */
  selection: readonly string[];
  /** The object being edited in place, a text box typed in or a picture being cropped, which is hidden while its editor stands in for it. */
  editingId: string | null;
  /** True while teaching, when an object is drawn as far from its own place as it has been moved in class. */
  teaching: boolean;
  /**
   * Ids of the objects that are not showing right now, while teaching. They
   * are not drawn at all. While preparing this is empty: an object that starts
   * hidden shows faintly instead, so it can be worked on.
   */
  hidden: ReadonlySet<string>;
  /** An object to point out with an outline, such as a tap target hovered in the controls. */
  highlightId: string | null;
  /** Whether locks hold. While preparing, an object that is locked takes no clicks unless they are being ignored. */
  locks: Locks;
}

/** How one kind of object is drawn: the element made for it, and how that is kept up to date. */
interface Drawer<T extends KnownObject> {
  create(): HTMLElement;
  /**
   * @param pictures where a kind that shows a file of the lesson's finds it
   * @param measureText how text is measured, for a kind whose drawing depends on where its words fall
   */
  style(element: HTMLElement, object: T, page: Page, pictures: PictureSources, measureText: TextMeasurer): void;
  /**
   * For a kind whose drawing depends on more than the object itself: asked
   * each time the page is drawn and the object has not changed, to put right
   * what has changed around it. A picture's file may have arrived.
   */
  refresh?(element: HTMLElement, object: T, pictures: PictureSources): void;
}

/** Each kind of object is drawn once, here. A new kind does not compile until it is too. */
const DRAWERS: { [T in ObjectType]: Drawer<Extract<KnownObject, { type: T }>> } = {
  text: { create: createTextElement, style: (element, object, page, _pictures, measureText) => drawTextObject(element, object, page, measureText) },
  shape: { create: createShapeElement, style: (element, object) => styleShape(element, object) },
  ink: { create: createInkElement, style: (element, object) => styleInk(element, object) },
  image: { create: createImageElement, style: (element, object, _page, pictures) => styleImage(element, object, pictures), refresh: findImageFile },
  polygon: { create: createPolygonElement, style: (element, object) => stylePolygon(element, object) },
};

function drawerFor<T extends KnownObject>(object: T): Drawer<T> {
  // The table is keyed by type, so the entry found is the one for this object.
  return DRAWERS[object.type] as unknown as Drawer<T>;
}

/** What is drawn for one object, and what it was drawn from, so that a redraw can leave alone whatever is the same. */
interface Drawn {
  element: HTMLElement;
  /** The object as it was when last drawn. `null` until it has been. */
  object: KnownObject | null;
  /** The width of the page it was drawn on, which a text box that hugs its words is drawn to fit. */
  pageWidth: number;
  /** Its place in the stacking order. */
  order: number;
  /** How it is marked: selected, hidden and so on, as one number. */
  marks: number;
  /**
   * How it is shifted and turned from where its drawer put it, as its
   * `transform`: empty unless it is turned, or it has been moved in class and this is Teach.
   */
  placing: string;
}

/**
 * Draws a page's objects as HTML elements inside the page surface, where one
 * CSS pixel is one PDF point. Elements are kept between redraws and matched to
 * objects by id. Class ink is not drawn here, but by the page's `InkLayer`.
 * Everything else on the class layer is, above Upper.
 *
 * A redraw touches only what is different. Nothing inside a lesson is ever
 * altered: an object that changes is replaced by a fresh copy. So an object
 * that is the very same one as last time looks as it did, and its element is
 * left alone. A page can hold thousands of strokes of ink, and one change to
 * it must not cost a restyling of them all.
 */
export class ObjectLayer {
  readonly #surface: HTMLElement;
  readonly #measureText: TextMeasurer;
  readonly #drawn = new Map<string, Drawn>();
  /** The picture files of the lesson being shown. */
  readonly #pictures: PictureSources;
  /** Whether those are this layer's own to let go of, and not shared with others by whoever made it. */
  readonly #ownsPictures: boolean;
  /** Whether the page was last drawn as it is while teaching. */
  #teaching = false;

  /**
   * @param measureText how text is measured, which says where a text box's words are, and so where it is pressed
   * @param pictures the lesson's picture files, where several layers of one lesson share them. Left out, it has its own.
   */
  constructor(surface: HTMLElement, measureText: TextMeasurer, pictures?: PictureSources) {
    this.#surface = surface;
    this.#measureText = measureText;
    this.#pictures = pictures ?? new PictureSources();
    this.#ownsPictures = pictures === undefined;
  }

  /**
   * @param assets the lesson's files, which hold the pictures on the page
   */
  render(page: Page, assets: AssetMap, state: ObjectLayerState): void {
    this.#pictures.use(assets);
    const seen = new Set<string>();
    const selected = new Set(state.selection);
    const pageWidth = page.size[0];
    this.#teaching = state.teaching;

    const objects = drawOrder(page.objects.filter((object) => !isClassInk(object)));
    // Stacking is set with z-index, not by moving elements around. An object
    // keeps the number it has for as long as the numbers still run upwards.
    const orders = stackingNumbers(objects.map((object) => this.#drawn.get(object.id)?.order ?? -1));

    objects.forEach((object, index) => {
      // A kind of object this build does not know is never drawn.
      if (!isKnownObject(object)) return;
      const drawer = drawerFor(object);
      const drawn = this.#drawnFor(object.id, drawer.create);
      const { element } = drawn;
      seen.add(object.id);

      if (drawn.object !== object || drawn.pageWidth !== pageWidth) {
        drawer.style(element, object, page, this.#pictures, this.#measureText);
        drawn.object = object;
        drawn.pageWidth = pageWidth;
      } else {
        drawer.refresh?.(element, object, this.#pictures);
      }

      this.#place(drawn, object);

      const order = orders[index]!;
      if (drawn.order !== order) {
        element.style.zIndex = String(order);
        drawn.order = order;
      }

      const isSelected = selected.has(object.id);
      const isEditing = state.editingId === object.id;
      // Faint only while preparing. While teaching, an object that starts hidden
      // is either not there or, once revealed, shown plainly.
      const startsHidden = !state.teaching && object.hidden === true;
      const action = hasAction(object);
      const isHighlighted = state.highlightId === object.id;
      const isHidden = state.hidden.has(object.id);
      // Marked whatever the mode. The page's stylesheet lets it take no clicks
      // only while preparing, so a locked button still fires while teaching.
      const locked = isLocked(object, state.locks);
      const marks =
        Number(isSelected) |
        (Number(isEditing) << 1) |
        (Number(startsHidden) << 2) |
        (Number(action) << 3) |
        (Number(isHighlighted) << 4) |
        (Number(isHidden) << 5) |
        (Number(locked) << 6);
      if (drawn.marks !== marks) {
        element.classList.toggle('is-selected', isSelected);
        element.classList.toggle('is-editing', isEditing);
        element.classList.toggle('starts-hidden', startsHidden);
        element.classList.toggle('has-action', action);
        element.classList.toggle('is-highlighted', isHighlighted);
        element.classList.toggle('is-locked', locked);
        if (element.hidden !== isHidden) element.hidden = isHidden;
        drawn.marks = marks;
      }
    });

    for (const [id, { element }] of this.#drawn) {
      if (seen.has(id)) continue;
      element.remove();
      this.#drawn.delete(id);
    }
  }

  /**
   * Draws an object's element as if the object were this one: the object
   * part-way through a change that is not in the lesson yet, as it is shown
   * while a handle is dragged. Given the object as the lesson has it, it is
   * put back. The next redraw from the lesson draws whatever the lesson then
   * holds, either way.
   */
  drawAs(object: KnownObject, page: Page): void {
    const drawn = this.#drawn.get(object.id);
    if (!drawn) return;
    drawerFor(object).style(drawn.element, object, page, this.#pictures, this.#measureText);
    drawn.object = object;
    drawn.pageWidth = page.size[0];
    this.#place(drawn, object);
  }

  /**
   * Shifts and turns an object's element from where its drawer put it, which
   * is where the object's box is before it is turned and before it was moved
   * in class. It is a transform, so the object's own drawing is left alone
   * when only the mode changes, and so that a text box is measured as it is
   * laid out, upright, whatever its angle.
   *
   * What happened in class is shown only while teaching. The object is moved
   * that far across the page first, and then turned about the point its kind
   * is turned about: its own top-left corner, which is the corner of its
   * element, or for a stroke of ink or a polygon the middle of its element,
   * which the page's stylesheet says. This is the one place a saved angle is drawn, for
   * every kind that has one.
   *
   * A drag under way, in either mode, is shown with the separate `translate`
   * property, which adds to this and is cleared when the drag ends, so neither
   * undoes the other.
   */
  #place(drawn: Drawn, object: KnownObject): void {
    const [dx, dy] = this.#teaching ? classOffset(object) : [0, 0];
    const rotation = rotationOf(object);
    const shift = dx === 0 && dy === 0 ? '' : `translate(${dx}px, ${dy}px)`;
    const turn = rotation === 0 ? '' : `rotate(${rotation}deg)`;
    const placing = shift && turn ? `${shift} ${turn}` : shift || turn;
    if (drawn.placing === placing) return;
    drawn.element.style.transform = placing;
    drawn.placing = placing;
  }

  /** The element drawn for an object, if it is on the page being shown. */
  elementFor(id: string): HTMLElement | undefined {
    return this.#drawn.get(id)?.element;
  }

  /** The file of a picture as it is drawn on the page, or `null` if there is none: it is no picture, or its file is missing or cannot be drawn. */
  pictureDrawnFor(id: string): HTMLImageElement | null {
    return this.elementFor(id)?.querySelector('img') ?? null;
  }

  /** Removes every element, for when another page is shown. */
  clear(): void {
    for (const { element } of this.#drawn.values()) element.remove();
    this.#drawn.clear();
  }

  /**
   * Resolves once every picture on the page has its file drawn, or has turned
   * out to have none that can be.
   */
  async picturesReady(): Promise<void> {
    const pictures = [...this.#drawn.values()].flatMap(({ element }) => [...element.querySelectorAll('img')]);
    // One that cannot be drawn says so itself, and is taken away: see `styleImage`.
    await Promise.all(pictures.map((img) => img.decode().catch(() => undefined)));
  }

  /** Lets go of everything, for when the page view is done with. */
  destroy(): void {
    this.clear();
    if (this.#ownsPictures) this.#pictures.clear();
  }

  #drawnFor(id: string, create: () => HTMLElement): Drawn {
    let drawn = this.#drawn.get(id);
    if (!drawn) {
      const element = create();
      element.dataset.objectId = id;
      // No marks and no stacking number yet, so the first redraw sets them all.
      drawn = { element, object: null, pageWidth: 0, order: -1, marks: -1, placing: '' };
      this.#drawn.set(id, drawn);
      this.#surface.append(element);
    }
    return drawn;
  }
}
