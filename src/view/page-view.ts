import { isInkObject, isTextObject } from '../format';
import type { AssetMap, InkPoint, LessonObject, Page } from '../format';
import { COVER_STRIP, coverEdgeWithin, findObject, handlesOf, heldAboveCover, holdOf, isLocked, pastCover, roomAboveCover, rotationOf, showingOf, turnHandleOf } from '../model';
import type { TextMeasurer } from '../model';
import { PAGE_GUTTER, fitPage } from './fit';
import type { Size } from './fit';
import { handleHold, wordsComeFirst } from './handle-hold';
import { drawInk, drawInkLeft } from './ink-element';
import type { InkLayer } from './ink-element';
import type { ObjectLayer, ObjectLayerState } from './object-layer';
import { Overlay } from './overlay';
import type { HeldPart, ShownHandles } from './overlay';
import { Sheet } from './sheet';
import { placeDrawnBy } from './text-box';
import type { TextRuler } from './text-box';
import { FITTED, limitZoom, placePage, scrollKeeping } from './zoom';
import type { Placed } from './zoom';
import './page-view.css';

interface PageViewState extends ObjectLayerState {
  /** The active tool's id, which sets the cursor over the page and what a touch does. */
  tool: string;
  /**
   * Where the edge of the revealer's cover is, in points down the page, or
   * `null` when there is no cover. Everything below the edge is covered.
   */
  cover: number | null;
  /**
   * How many times its fitted size the page is drawn while a lesson is
   * prepared: see zoom.ts. While teaching the page is always fitted, whatever
   * this says.
   */
  zoom: number;
}

/** A part of the page to leave at a place in the page area, when the page is laid out afresh. */
interface Kept {
  /** How far across the page and down it, as a share of its width and its height: the same part of a page of another size. */
  share: readonly [across: number, down: number];
  /**
   * Where in the page area, in screen pixels from its top-left, or the
   * middle of it. The middle is asked for by name and found once the page
   * is laid out, since laying it out can change the area's size: scrollbars
   * that take up room come with a zoom and go with it.
   */
  at: readonly [x: number, y: number] | 'middle';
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
  zoom: FITTED,
};

/**
 * Shows one page at a time inside a host element, sized by the fit rules and
 * refitted whenever the host changes size. Plain DOM, no framework.
 *
 * The page itself is drawn by a `Sheet`, which is all of it that stands
 * still. What is here is what is done round one and to one: where it is put
 * and how big, zoom and scrolling, the handles, the cover, and where a
 * pointer is on it.
 *
 *   host
 *   └── .op-viewport   scrolls a portrait page, and a page that is zoomed
 *       └── .op-ground   what it scrolls over: the sheet and the grey round it. Nothing shows beyond it
 *           └── .op-page   the sheet, in CSS pixels: see sheet.ts for what it draws
 *               ├── .op-surface            the page's coordinate space, in PDF points
 *               │   └── .op-overlay                      a box being dragged, the selected object's handles, copies being dragged and the revealer's cover, empty at rest
 *               └── .op-edge               the page's edge, drawn over whatever hangs off it while a lesson is prepared
 *
 * While a lesson is prepared an object shows whole, on the page and off it,
 * and the page can be zoomed. While teaching the page is fitted and the sheet
 * cuts off what is beyond its edge, where nothing is seen or pressed: it is
 * marked `op-cut-at-edge`, which page-view.css gives the one rule for.
 *
 * However the page is zoomed or scrolled, a point on screen is the same point
 * of the page by one rule, `sheetPoint`: by where the sheet is on screen and
 * how many pixels a point takes. Everything that places a pointer asks it.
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

  readonly #drawn: Sheet;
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
  readonly #ground: HTMLDivElement;
  /** How many times its fitted size the page is drawn now. */
  #zoom = FITTED;
  /** The zoom about a point that the page is to be shown with next, if one was asked for: see `zoomAbout`. */
  #about: Kept | null = null;
  /**
   * The zoom about a point that the page was last shown with, how far the
   * page area was left scrolled, and whether the part of the page is where
   * it was to be, across and down. A pinch is many zooms about one point,
   * and each is about the same part of the page for as long as the pointer is
   * where it was in the page area, the scrolling where the last left it and the area the
   * size it was. To ask the screen afresh each time what is under the
   * pointer would be to ask what the last scroll left there, and a scroll
   * lands on a whole pixel, up to half of one from what was asked: the page
   * would creep under the pointer as it is pinched.
   *
   * The one thing asked afresh is what could not be kept: across or down,
   * where there was not the ground to scroll it there over, as round a
   * page pinched small. The next zoom is then about what is under the
   * pointer that way, and not what was under it before.
   */
  #pinned: { kept: Kept; scrolled: readonly [left: number, top: number]; isThere: readonly [across: boolean, down: boolean] } | null = null;
  /**
   * Where the page was last put, and how big the page area was then. What
   * was in the middle of the area is worked out from these and from how far
   * the area is scrolled, and not asked of the screen: by the time it is
   * wanted the area can have changed its size under the page, as it does when
   * the panels go for teaching, and the middle of it is somewhere else.
   */
  #placed: Placed | null = null;
  #laidOutIn: Size = [0, 0];
  /**
   * How far the page area was scrolled when it was last heard from while it
   * was still the size the page was laid out in. An area that grows pulls its
   * own scrolling back, if it was scrolled near the far end of the ground,
   * before anyone can ask how far that was: this is what it was.
   */
  #scrolledTo: [left: number, top: number] = [0, 0];
  /** What was in the middle of the page area when a zoomed page was fitted for teaching, to go back to. */
  #leftForClass: Kept['share'] | null = null;

  constructor(host: HTMLElement) {
    this.viewport = document.createElement('div');
    this.viewport.className = 'op-viewport';

    this.#ground = document.createElement('div');
    this.#ground.className = 'op-ground';

    this.#drawn = new Sheet();
    this.sheet = this.#drawn.element;
    // Until there is a page to show.
    this.sheet.hidden = true;
    this.surface = this.#drawn.surface;
    this.ruler = this.#drawn.ruler;
    this.measureText = this.#drawn.measureText;
    this.objects = this.#drawn.objects;
    this.ink = this.#drawn.ink;

    const edge = document.createElement('div');
    edge.className = 'op-edge';

    this.sheet.append(edge);
    this.#ground.append(this.sheet);
    this.viewport.append(this.#ground);
    host.append(this.viewport);

    this.overlay = new Overlay(this.surface);
    this.viewport.addEventListener('scroll', this.#noteScroll);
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
    const zoom = state.teaching ? FITTED : limitZoom(state.zoom);
    const keep = this.#toKeep(zoom, turned, state.teaching);
    const about = this.#about;
    this.#zoom = zoom;
    this.#about = null;
    if (turned) {
      this.#drawn.clear();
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
    this.sheet.classList.toggle('op-cut-at-edge', state.teaching);
    this.#layout(keep);
    // Only if that is what the page was laid out to keep: a zoom about a point that changed no zoom kept nothing.
    this.#pinned = about && keep === about ? { kept: about, scrolled: [this.viewport.scrollLeft, this.viewport.scrollTop], isThere: this.#isAt(keep) } : null;
    this.#drawn.draw(page, assets, state);
    // Drawing the page again draws each stroke whole. What the eraser has taken so far stays taken.
    for (const [id, left] of this.#rubbed) this.#drawRubbed(id, left);
    this.showHandlesOf(this.#handled(page, state), page);
    // Where the window has the cover. One that is being dragged stays where it is held.
    this.#cover = state.cover;
    this.#drawCover();
    // A fitted page that is turned to starts at its top.
    if (turned && zoom === FITTED) this.viewport.scrollTo(0, 0);
  }

  /**
   * Says that the next change of zoom is to be about a point on screen: the
   * part of the page under it stays under it, as under the pointer when two
   * fingers pinch on the trackpad. A zoom nobody said this of is about the
   * middle of the page area.
   */
  zoomAbout(clientX: number, clientY: number): void {
    const pinned = this.#pinned;
    const area = this.viewport.getBoundingClientRect();
    const at = [clientX - area.left - this.viewport.clientLeft, clientY - area.top - this.viewport.clientTop] as const;
    // The place is asked for in the area, and not in the window: the area can have moved under a pointer that has not.
    const still = pinned && pinned.kept.at[0] === at[0] && pinned.kept.at[1] === at[1] && pinned.scrolled[0] === this.viewport.scrollLeft && pinned.scrolled[1] === this.viewport.scrollTop;
    const under = this.#keptAt(at);
    const share = (axis: 0 | 1): number => (still && pinned.isThere[axis] ? pinned.kept.share[axis] : under!.share[axis]);
    this.#about = under && { share: [share(0), share(1)], at };
  }

  /**
   * What the page being shown is to leave in view, and where, or `null` to
   * leave the page area scrolled as it is.
   *
   * A change of zoom keeps a part of the page where it is: the part it was
   * said to be about, or else what is in the middle. A zoomed page turned to
   * has the same part of it in the middle as the page before had. And a
   * zoomed page that was fitted for teaching comes back as it was left.
   *
   * @param zoom what the page is about to be drawn at
   */
  #toKeep(zoom: number, turned: boolean, teaching: boolean): Kept | null {
    const middle = this.#inTheMiddle();
    const left = this.#leftForClass;
    if (!teaching) this.#leftForClass = null;
    if (!middle) return null;
    if (teaching && this.#zoom !== FITTED) this.#leftForClass = middle.share;
    if (!teaching && left && zoom !== FITTED) return { share: left, at: 'middle' };
    if (zoom !== this.#zoom) return this.#about ?? middle;
    return turned && zoom !== FITTED ? middle : null;
  }

  /**
   * What was in the middle of the page area as the page was last laid out
   * in it, wherever it has been scrolled to since, to be in the middle of
   * the area it is laid out in next. `null` before any page is shown.
   */
  #inTheMiddle(): Kept | null {
    const placed = this.#placed;
    if (!placed) return null;
    const scrolled = this.#scrolledBeforeResize();
    const share = (axis: 0 | 1): number => (scrolled[axis] + this.#laidOutIn[axis] / 2 - placed.at[axis]) / placed.sheet[axis];
    return { share: [share(0), share(1)], at: 'middle' };
  }

  /**
   * How far the page area was scrolled, across and down, while it was the
   * size the page was laid out in. That is how far it is scrolled now, which
   * is asked of it and not remembered, since a scroll made by the app is
   * heard of only a moment later. The one time it is not is when the area
   * has grown and is scrolled as far as it now goes: then it may have been
   * pulled back to there, and it was as far as it was last heard to be, if
   * that is further.
   */
  #scrolledBeforeResize(): [left: number, top: number] {
    const area = this.viewport;
    const now: [number, number] = [area.scrollLeft, area.scrollTop];
    const size = [area.clientWidth, area.clientHeight] as const;
    const was = (axis: 0 | 1): number => {
      const pulledBack = size[axis] > this.#laidOutIn[axis] && this.#scrolledTo[axis] > now[axis] && this.#isAtFarEnd(axis);
      return pulledBack ? this.#scrolledTo[axis] : now[axis];
    };
    return [was(0), was(1)];
  }

  /**
   * True if the page area is scrolled as far as it goes, across or down.
   * It is found by trying to scroll it further, and not by sums, for the
   * sake of one browser, which is the tests' and no teacher's: Chrome
   * started with `--hide-scrollbars`, as Playwright starts it. There the
   * gutter that page-view.css keeps for a portrait page's scrollbar, with
   * `scrollbar-gutter: stable`, is kept and yet scrolled over, so the far
   * end across is a gutter short of the ground less the area's own size.
   * Measured at 200%: the area 717 wide inside and 732 outside, its ground
   * 5480, and the furthest it scrolls 4748, where the sum gives 4763.
   */
  #isAtFarEnd(axis: 0 | 1): boolean {
    const area = this.viewport;
    const along = axis === 0 ? 'scrollLeft' : 'scrollTop';
    const now = area[along];
    area[along] = now + 2;
    const stayed = area[along] === now;
    area[along] = now;
    return stayed;
  }

  /** Takes note of how far the page area is scrolled, unless it has changed size and is waiting to be laid out afresh. */
  #noteScroll = (): void => {
    const area = this.viewport;
    if (area.clientWidth === this.#laidOutIn[0] && area.clientHeight === this.#laidOutIn[1]) this.#scrolledTo = [area.scrollLeft, area.scrollTop];
  };

  /** The part of the page that is at a place in the page area now, or `null` before any page is shown. */
  #keptAt(at: readonly [x: number, y: number]): Kept | null {
    const page = this.#page;
    if (!page) return null;
    const area = this.viewport.getBoundingClientRect();
    const [x, y] = this.sheetPoint(area.left + this.viewport.clientLeft + at[0], area.top + this.viewport.clientTop + at[1]);
    return { share: [x / page.size[0], y / page.size[1]], at };
  }

  /**
   * The object whose handles show: the selected object, when there is just
   * the one and it is there to be resized and turned. That is while preparing,
   * and not while it is being typed in or cropped. It is not asked which tool
   * is in hand: picking any but Select lets go of the selection, so what is
   * selected with another is what that tool has just made. A locked object
   * shows none unless locks are being ignored, and neither does a kind from a
   * newer build. Several objects are not resized or turned together, so
   * several selected show none.
   */
  #handled(page: Page, state: PageViewState): LessonObject | null {
    const [id, ...others] = state.selection;
    if (id === undefined || others.length > 0) return null;
    if (state.teaching || state.editingId !== null) return null;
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

  /** Resolves once the page last shown is fully drawn, and rejects if its background could not be: see `Sheet.ready`. */
  ready(): Promise<void> {
    return this.#drawn.ready();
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
   * True if a point on screen is on the sheet of paper, and not on the grey
   * round it. An object that hangs off the page is drawn on the grey too
   * while a lesson is prepared, so what was pressed does not say.
   */
  isOnPage(clientX: number, clientY: number): boolean {
    const box = this.sheet.getBoundingClientRect();
    // A sheet whose edge is part-way across a pixel has the whole of that pixel, as Chrome gives a press on it to the sheet.
    return clientX >= Math.floor(box.left) && clientX <= Math.ceil(box.right) && clientY >= Math.floor(box.top) && clientY <= Math.ceil(box.bottom);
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
   * For each text box with words drawn under a point on screen that take a
   * press of their own, the place in the box's words of the first letter
   * of the stretch that is under it, by the box's id. Which words take a
   * press is the stylesheet's to say: while teaching, those that are a web
   * link. A tap is told to the model by this, which knows places in words
   * and not where a word is on a page. Found as the browser finds what is
   * under a pointer, so a box that is turned, and a page zoomed or
   * scrolled, need nothing worked out here.
   */
  lettersAt(clientX: number, clientY: number): Map<string, number> {
    const places = new Map<string, number>();
    for (const element of document.elementsFromPoint(clientX, clientY)) {
      const box = element.closest<HTMLElement>('[data-object-id]');
      const place = box ? placeDrawnBy(box, element) : null;
      if (box && place !== null && !places.has(box.dataset.objectId!)) places.set(box.dataset.objectId!, place);
    }
    return places;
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
    this.viewport.removeEventListener('scroll', this.#noteScroll);
    this.#stopWatchingPixelRatio();
    this.#drawn.destroy();
    this.viewport.remove();
  }

  /**
   * Whether a part of the page is where it was to be left, across and
   * down, to the pixel a scroll lands on. That is one of the screen's, which
   * is more than one of the page's in a browser zoomed out. It is not where there was not
   * the ground to scroll it there over.
   */
  #isAt(kept: Kept): [across: boolean, down: boolean] {
    const placed = this.#placed;
    const there = kept.at === 'middle' ? null : this.#keptAt(kept.at);
    const pixel = Math.max(1, 1 / window.devicePixelRatio);
    const along = (axis: 0 | 1): boolean => !!placed && !!there && Math.abs(there.share[axis] - kept.share[axis]) * placed.sheet[axis] <= pixel;
    return [along(0), along(1)];
  }

  /**
   * Sizes the page for its area and its zoom: zoom.ts says how big, and what
   * there is to scroll over.
   *
   * A zoomed page laid out in an area that has changed its size since it
   * was last laid out is fitted afresh to it, and keeps what was in the
   * middle there. That is so whoever asks for the layout first: the area
   * saying it has changed, or the page being shown again meanwhile.
   *
   * @param keep a part of the page to leave at a place in the area, by scrolling, once it is laid out
   */
  #layout(keep: Kept | null = null): void {
    const page = this.#page;
    if (!page) return;
    const [pageWidth, pageHeight] = page.size;
    const zoomed = this.#zoom !== FITTED;
    const resized = this.viewport.clientWidth !== this.#laidOutIn[0] || this.viewport.clientHeight !== this.#laidOutIn[1];
    if (zoomed && resized) keep ??= this.#inTheMiddle();
    // An area of another size has the page fitted to it afresh, which moves the page under the pointer.
    if (resized) this.#pinned = null;

    // The mode depends only on the page's shape, and whether there are
    // scrollbars only on that and on whether it is zoomed. Set both before
    // measuring, because they decide what room is kept for a scrollbar.
    const mode = fitPage(page.size, [0, 0]).mode;
    this.viewport.dataset.fit = mode;
    this.viewport.toggleAttribute('data-zoomed', zoomed);

    const area: Size = [this.viewport.clientWidth, this.viewport.clientHeight];
    this.#laidOutIn = area;
    // A landscape page is fitted to the whole of its area, with no scrollbar, and is zoomed from that size:
    // the scrollbars a zoomed one has, where scrollbars take up room, do not make it smaller.
    const fitArea: Size = mode === 'page' ? [this.viewport.offsetWidth, this.viewport.offsetHeight] : area;
    const placed = placePage(page.size, fitArea, this.#zoom, area);
    this.#placed = placed;
    this.#scale = placed.scale;
    // A fitted page is put in its place by the style sheet, with its gutter round it. A zoomed one is in the middle of ground of a size.
    this.#ground.style.padding = zoomed ? '' : `${PAGE_GUTTER}px`;
    this.#ground.style.width = zoomed ? `${placed.ground[0]}px` : '';
    this.#ground.style.height = zoomed ? `${placed.ground[1]}px` : '';
    this.#drawn.layOut(page, this.#assets, placed.sheet, placed.scale);
    if (keep) {
      const at = keep.at === 'middle' ? ([area[0] / 2, area[1] / 2] as const) : keep.at;
      this.viewport.scrollTo(...scrollKeeping(placed, area, [keep.share[0] * pageWidth, keep.share[1] * pageHeight], at));
    }
    this.#noteScroll();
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
