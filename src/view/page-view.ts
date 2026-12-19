import { isInkObject, isTextObject } from '../format';
import type { AssetMap, InkPoint, LessonObject, Page } from '../format';
import { COVER_STRIP, classInkOn, coverEdgeWithin, findObject, handlesOf, heldAboveCover, holdOf, isLocked, pastCover, roomAboveCover, rotationOf, showingOf, turnHandleOf } from '../model';
import type { TextMeasurer } from '../model';
import { PAGE_GUTTER, fitPage } from './fit';
import { handleHold, wordsComeFirst } from './handle-hold';
import { InkLayer, drawInk, drawInkLeft } from './ink-element';
import { ObjectLayer } from './object-layer';
import { Overlay } from './overlay';
import type { HeldPart, ShownHandles } from './overlay';
import type { ObjectLayerState } from './object-layer';
import { PdfBackground } from './pdf-background';
import { createTextRuler } from './text-box';
import type { TextRuler } from './text-box';
import './page-view.css';

export interface PageViewState extends ObjectLayerState {
  /** The active tool's id, which sets the cursor over the page and what a touch does. */
  tool: string;
  /**
   * Where the edge of the revealer's cover is, in points down the page, or
   * `null` when there is no cover. Everything below the edge is covered.
   */
  cover: number | null;
}

/** How far the turning handle is from the edge of the object it turns, in screen pixels. */
const TURN_HANDLE_REACH = 28;

const NOTHING: PageViewState = {
  tool: '',
  selection: [],
  editingId: null,
  teaching: false,
  hidden: new Set(),
  highlightId: null,
  locks: 'kept',
  cover: null,
};

/**
 * Shows one page at a time inside a host element, sized by the fit rules and
 * refitted whenever the host changes size. Plain DOM, no framework.
 *
 *   host
 *   └── .op-viewport   scrolls a portrait page
 *       └── .op-page   the sheet, in CSS pixels
 *           ├── canvas.op-background   the PDF page, in device pixels
 *           └── .op-surface            the page's coordinate space, in PDF points
 *               ├── .op-object …                     the page's objects, each also .op-text, .op-shape, .op-ink or .op-image
 *               ├── svg.op-class-ink                 class ink, above them all, and not among them
 *               └── .op-overlay                      a box being dragged, the selected object's handles, copies being dragged and the revealer's cover, empty at rest
 */
export class PageView {
  /** The area the page sits in. Tools listen here for the pointer. */
  readonly viewport: HTMLDivElement;
  /** The sheet of paper. A pointer event inside it is on the page. */
  readonly sheet: HTMLDivElement;
  /** The page's coordinate space, where objects and the text editor live. */
  readonly surface: HTMLDivElement;
  readonly objects: ObjectLayer;
  /** The page's class ink, and the stroke being drawn. */
  readonly ink: InkLayer;
  /** What is drawn over the page while something is being done to it, and the selected object's handles. Empty at rest. */
  readonly overlay: Overlay;
  /** Measures text as it is drawn here, which only the page that draws it can do. */
  readonly ruler: TextRuler;
  /** How big a saved text box is when drawn here. This is what the model asks for. */
  readonly measureText: TextMeasurer;

  readonly #background: PdfBackground;
  /** The strokes shown part rubbed out, while the eraser is down: what is left of each, by its id. */
  #rubbed: ReadonlyMap<string, readonly InkPoint[][]> = new Map();
  readonly #resizeObserver: ResizeObserver;
  #stopWatchingPixelRatio = (): void => {};
  #page: Page | null = null;
  /** The object whose handles are showing, as it was last given, if any are. */
  #withHandles: LessonObject | null = null;
  /** Where the window has the edge of the revealer's cover, if there is a cover. */
  #cover: number | null = null;
  /** Where a drag is holding that edge, while one is. It is drawn there, whatever the window says, until the drag is over. */
  #coverHeld: number | null = null;
  #assets: AssetMap = new Map();
  #scale = 1;

  constructor(host: HTMLElement) {
    this.viewport = document.createElement('div');
    this.viewport.className = 'op-viewport';
    this.viewport.style.padding = `${PAGE_GUTTER}px`;

    this.sheet = document.createElement('div');
    this.sheet.className = 'op-page';
    this.sheet.hidden = true;

    this.surface = document.createElement('div');
    this.surface.className = 'op-surface';

    this.sheet.append(this.surface);
    this.viewport.append(this.sheet);
    host.append(this.viewport);

    this.ruler = createTextRuler(this.sheet);
    this.measureText = this.ruler.measureText;
    this.objects = new ObjectLayer(this.surface, this.measureText);
    this.ink = new InkLayer(this.surface);
    this.overlay = new Overlay(this.surface);
    this.#background = new PdfBackground(this.sheet);
    this.#resizeObserver = new ResizeObserver(() => {
      this.#layout();
      // The handles are sized and placed in screen pixels, which the page's new size has changed.
      if (this.#page) this.showHandlesOf(this.#withHandles, this.#page);
      // So has the strip of the cover that is always left.
      this.#drawCover();
    });
    this.#resizeObserver.observe(this.viewport);
    this.#watchPixelRatio();
  }

  /**
   * Shows a page. Call it again after anything about it changes to redraw it.
   *
   * @param assets the lesson's assets, which hold the PDF behind the page and the pictures on it
   */
  show(page: Page, assets: AssetMap, state: PageViewState = NOTHING): void {
    const turned = this.#page?.id !== page.id || this.#assets !== assets;
    if (turned) {
      this.objects.clear();
      this.ink.clear();
      this.overlay.clear();
      this.#coverHeld = null;
      this.#rubbed = new Map();
    }
    this.#page = page;
    this.#assets = assets;
    this.sheet.hidden = false;
    this.sheet.dataset.pageId = page.id;
    this.viewport.dataset.tool = state.tool;
    this.viewport.dataset.mode = state.teaching ? 'teach' : 'prep';
    this.#layout();
    this.objects.render(page, assets, state);
    this.ink.render(classInkOn(page));
    // Drawing the page again draws each stroke whole. What the eraser has taken so far stays taken.
    for (const [id, left] of this.#rubbed) this.#drawRubbed(id, left);
    this.showHandlesOf(this.#handled(page, state), page);
    // Where the window has the cover. One that is being dragged stays where it is held.
    this.#cover = state.cover;
    this.#drawCover();
    if (turned) this.viewport.scrollTop = 0;
  }

  /**
   * The object whose handles show: the selected object, when there is just
   * the one and it is there to be resized and turned. That is while preparing
   * with the Select tool, and not while it is being typed in or cropped. A locked object
   * shows none unless locks are being ignored, and neither does a kind from a
   * newer build. Several objects are not resized or turned together, so
   * several selected show none.
   */
  #handled(page: Page, state: PageViewState): LessonObject | null {
    const [id, ...others] = state.selection;
    if (id === undefined || others.length > 0) return null;
    if (state.teaching || state.tool !== 'select' || state.editingId !== null) return null;
    const object = findObject(page, id);
    return object && !isLocked(object, state.locks) ? object : null;
  }

  /**
   * Shows the handles of an object: those it is resized by, on the corners
   * and sides of its box, and the one it is turned by, which stays the same
   * distance off its top edge on screen whatever the page's size. `null`
   * takes them away. Where they all are is the model's to say. The object
   * need not be as the lesson has it: one shown part-way through a drag of a
   * handle is given, to keep its handles on it.
   */
  showHandlesOf(object: LessonObject | null, page: Page): void {
    this.#withHandles = object;
    this.overlay.showHandles(object && this.#handlesOf(object, page));
  }

  #handlesOf(object: LessonObject, page: Page): ShownHandles | null {
    const turn = turnHandleOf(object, page, this.measureText, TURN_HANDLE_REACH / this.#scale);
    if (!turn) return null;
    const resize = handlesOf(object, page, this.measureText);
    const turned = rotationOf(object);
    return { resize, hold: handleHold(resize, this.#scale, turned), turn, turned, held: this.#heldBeforeHandles(object, page) };
  }

  /**
   * The part of an object that is pressed before its handles are: where a
   * text box's words are, which the model says, when they are too short on
   * screen to be dragged by with a handle over them, which `wordsComeFirst`
   * says. `null` otherwise, and for every other kind, which is picked up by
   * the whole of its box and has its middle clear of its handles.
   */
  #heldBeforeHandles(object: LessonObject, page: Page): HeldPart | null {
    const held = isTextObject(object) ? holdOf(object, page, this.measureText) : null;
    if (!held || !wordsComeFirst(held.box.width, this.#scale)) return null;
    return { of: object.id, box: held.box, about: held.about };
  }

  /**
   * Holds the revealer's cover with its edge at a place, in points down the
   * page, while it is being dragged: where it would be left if the pointer
   * lifted now. The page can be drawn again while it is held, as when a save
   * finishes, and that leaves it where it is held: only `showCover`, or a
   * turn of the page, lets go of it.
   */
  holdCover(edge: number): void {
    this.#coverHeld = edge;
    this.#drawCover();
  }

  /**
   * Shows the revealer's cover with its edge where the window now has it, in
   * points down the page, or takes it away when given `null`, and lets go of
   * it if it was held. For whoever held it, when the drag is over.
   */
  showCover(edge: number | null): void {
    this.#cover = edge;
    this.#coverHeld = null;
    this.#drawCover();
  }

  /**
   * Draws the cover from its edge to the bottom of the page: where it is
   * held, if it is, and otherwise where the window has it. With no cover
   * there is nothing to hold.
   *
   * It is drawn where the model says it can be at the page's size now: a
   * strip is always left to take hold of, which is so many screen pixels
   * deep whatever the page's size.
   */
  #drawCover(): void {
    const page = this.#page;
    const top = this.#coverEdge();
    if (!page || top === null) return this.overlay.showCover(null);
    const [width, height] = page.size;
    this.overlay.showCover({ left: 0, top, width, height: height - top });
  }

  /** How far down the page the cover's edge is drawn, or `null` with no cover. */
  #coverEdge(): number | null {
    const page = this.#page;
    const edge = this.#cover === null ? null : (this.#coverHeld ?? this.#cover);
    if (!page || edge === null) return null;
    return coverEdgeWithin(edge, page.size[1], COVER_STRIP / this.#scale);
  }

  /**
   * Resolves once the page last shown is fully drawn: its fonts are loaded,
   * its pictures have their files drawn, and its PDF background, if it has
   * one, is on the sheet at the size it is now. Rejects if the background
   * could not be drawn. Until then a picture of the page could be of a page
   * half drawn.
   */
  async ready(): Promise<void> {
    await document.fonts.ready;
    await this.objects.picturesReady();
    await this.#background.whenDrawn();
  }

  /** Screen pixels per PDF point at the page's current size. */
  get scale(): number {
    return this.#scale;
  }

  /**
   * Where a pointer at a point on screen counts as being on the page, in PDF
   * points from its top-left: the point under it, unless that is under the
   * revealer's cover, when it is at the cover's edge. Every tool asks here,
   * so whatever is done on the page stops at the cover.
   *
   * @param room how far what the pointer carries reaches from it, in points,
   *   to keep all of that clear of the cover: see `heldAboveCover`
   */
  pagePoint(clientX: number, clientY: number, room = 0): [x: number, y: number] {
    return heldAboveCover(this.sheetPoint(clientX, clientY), this.#coverEdge(), room);
  }

  /** True unless the revealer's cover leaves less of the page showing than what a pointer carries reaches, in points: see `roomAboveCover`. */
  hasRoomFor(room: number): boolean {
    return roomAboveCover(this.#coverEdge(), room);
  }

  /** True if a point on screen is further down the page than the revealer's cover's edge: on the cover, or on the grey beside it. */
  pastCover(clientX: number, clientY: number): boolean {
    return pastCover(this.sheetPoint(clientX, clientY), this.#coverEdge());
  }

  /**
   * The size of the part of the page that shows, from its top-left, in PDF
   * points: the page's own size unless the revealer's cover is over some of
   * it. A tool that keeps what it makes on the page keeps it within this.
   */
  get showing(): [width: number, height: number] {
    return showingOf(this.#page?.size ?? [0, 0], this.#coverEdge());
  }

  /**
   * The point on the page under a point on screen, cover or no cover. For
   * the cover's own drag, which is by a pointer that is on the cover.
   */
  sheetPoint(clientX: number, clientY: number): [x: number, y: number] {
    const box = this.sheet.getBoundingClientRect();
    return [(clientX - box.left) / this.#scale, (clientY - box.top) / this.#scale];
  }

  /**
   * The objects under a point on screen, top one first. Ink is never among
   * them while teaching, because it takes no clicks: a tap goes through it.
   */
  objectsAt(clientX: number, clientY: number): string[] {
    const ids: string[] = [];
    for (const element of document.elementsFromPoint(clientX, clientY)) {
      const id = element.closest<HTMLElement>('[data-object-id]')?.dataset.objectId;
      if (id !== undefined && !ids.includes(id)) ids.push(id);
    }
    return ids;
  }

  /**
   * Shows strokes part rubbed out, while the eraser is down: of each, by its
   * id, only the runs of points that are left, whether it is permanent ink
   * or class ink. The lesson is not touched. A stroke that was shown so and
   * is no longer among them is shown whole again, as the lesson has it, and
   * `null` shows them all whole. The page can be drawn again meanwhile, as
   * when a save finishes, and they stay as they are shown.
   */
  showRubbed(rubbed: ReadonlyMap<string, readonly InkPoint[][]> | null): void {
    const was = this.#rubbed;
    this.#rubbed = rubbed ?? new Map();
    for (const id of was.keys()) if (!this.#rubbed.has(id)) this.#drawRubbed(id, null);
    for (const [id, left] of this.#rubbed) if (was.get(id) !== left) this.#drawRubbed(id, left);
  }

  /** Draws what is left of one stroke, or with `null` the stroke as the page has it. One that is no longer on the page is passed over. */
  #drawRubbed(id: string, left: readonly InkPoint[][] | null): void {
    const stroke = this.#page && findObject(this.#page, id);
    const path = this.objects.elementFor(id)?.querySelector('path') ?? this.ink.pathFor(id);
    if (!stroke || !isInkObject(stroke) || !path) return;
    if (left) drawInkLeft(path, stroke.width, left);
    else drawInk(path, stroke);
  }

  destroy(): void {
    this.#resizeObserver.disconnect();
    this.#stopWatchingPixelRatio();
    this.#background.destroy();
    this.objects.destroy();
    this.viewport.remove();
  }

  #layout(): void {
    const page = this.#page;
    if (!page) return;
    const [pageWidth, pageHeight] = page.size;

    // The mode depends only on the page's shape. Set it before measuring,
    // because it decides whether room is kept for a scrollbar.
    const mode = fitPage(page.size, [0, 0]).mode;
    this.viewport.dataset.fit = mode;

    const fit = fitPage(page.size, [this.viewport.clientWidth, this.viewport.clientHeight]);
    this.#scale = fit.scale;
    this.sheet.style.width = `${fit.width}px`;
    this.sheet.style.height = `${fit.height}px`;
    this.surface.style.width = `${pageWidth}px`;
    this.surface.style.height = `${pageHeight}px`;
    this.surface.style.transform = `scale(${fit.scale})`;
    this.surface.style.setProperty('--op-scale', String(fit.scale));

    this.#background.update(page.background, this.#assets, fit.width, fit.height);
  }

  /**
   * Redraws when the screen's pixel density changes, as it does when the window
   * moves from a Retina display to a classroom panel. Nothing else reports it.
   */
  #watchPixelRatio(): void {
    const query = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    const onChange = (): void => {
      this.#layout();
      this.#watchPixelRatio();
    };
    query.addEventListener('change', onChange, { once: true });
    this.#stopWatchingPixelRatio = () => query.removeEventListener('change', onChange);
  }
}
