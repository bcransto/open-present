/**
 * Where a pen on the projected picture is in the app's window.
 *
 * The projector says how far across and down its picture a pen is. The
 * picture is one of the Mac's displays, and the window is somewhere on that
 * display, so the place is found in two steps: onto the desktop, then into
 * the window.
 *
 * Chrome counts in two kinds of pixel. Everything about the desktop is in the
 * desktop's: a display's place and size, `window.screenX` and `outerWidth`,
 * and a mouse event's `screenX`. Everything inside the page is in the page's:
 * `clientX` and `innerWidth`. One of the page's is as many of the desktop's
 * as the page is magnified: by the browser's zoom, and by a pinch on the
 * trackpad. Only at 100% with no pinch are the two the same, and taking them
 * for the same put the pens a quarter out at 125%. This was read from Chrome
 * on a Mac at 90%, 100% and 125%, and pinched: the numbers are in the tests.
 *
 * Nothing here touches the browser.
 */

/** A display's place on the desktop, as the browser gives it, in the desktop's pixels. */
export interface DisplayBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** A point on the desktop, in the desktop's pixels: the top-left corner of the part of the window that shows the page. */
export interface DesktopPoint {
  x: number;
  y: number;
}

/** How much larger the page is shown than at 100%, which is what one of its pixels is in the desktop's. */
export interface Magnified {
  /** The browser's zoom, as View > Zoom In sets it: 1.25 at 125%. */
  zoom: number;
  /** How much a pinch on the trackpad has enlarged the page beyond that: `visualViewport.scale`, 1 with no pinch. */
  pinch: number;
  /** The point of the page a pinch has brought to the window's corner: `visualViewport.offsetLeft` and `offsetTop`. */
  pinchedLeft: number;
  pinchedTop: number;
}

/**
 * The browser's zoom. The window counts its own pixels to one of the page's,
 * and the display its own to one of the desktop's, and the zoom is the first
 * over the second: Chrome says it nowhere else. Where either is missing or
 * is no count, it is taken for 1.
 *
 * @param windowRatio `window.devicePixelRatio`
 * @param displayRatio the `devicePixelRatio` of the display the window is on, which the zoom does not change
 */
export function zoomOf(windowRatio: number, displayRatio: number): number {
  const zoom = windowRatio / displayRatio;
  // A browser that gave no count for the display would leave no zoom to work with, and every pen nowhere at all.
  // Taken for 100%, the pens are placed, and are right unless the page is zoomed.
  return Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
}

/**
 * @param x how far across the display, from 0 to 1
 * @param y how far down it, from 0 to 1
 * @param display the display the projector shows
 * @param corner where the page's own top-left corner is on the desktop, below the browser's bars
 * @returns the point in the window, as `clientX` and `clientY` would give it
 */
export function placeInWindow(x: number, y: number, display: DisplayBox, corner: DesktopPoint, magnified: Magnified): [number, number] {
  const larger = magnified.zoom * magnified.pinch;
  return [
    magnified.pinchedLeft + (display.left + x * display.width - corner.x) / larger,
    magnified.pinchedTop + (display.top + y * display.height - corner.y) / larger,
  ];
}

/** As much of the browser's window as is needed to find where the page's corner is: `window` itself has all of it. */
export interface WindowEdges {
  screenX: number;
  screenY: number;
  outerWidth: number;
  outerHeight: number;
  innerWidth: number;
  innerHeight: number;
  devicePixelRatio: number;
}

/** How far the page's corner is in from the window's, as a mouse said, and how much of the window the browser's bars took up then. */
export interface Measured {
  left: number;
  top: number;
  bars: Bars;
}

/** How much of the window is the browser's own and not the page: its title bar, tabs, toolbar, and any panel beside the page. */
interface Bars {
  wide: number;
  tall: number;
}

/**
 * How far, in the desktop's pixels, the browser's bars may seem to have
 * changed and still be the same. `innerWidth` is a whole number of the
 * page's pixels, so the bars cannot be known closer than one of those.
 */
const SAME_BARS = 2;

function barsOf(edges: WindowEdges, zoom: number): Bars {
  return { wide: edges.outerWidth - edges.innerWidth * zoom, tall: edges.outerHeight - edges.innerHeight * zoom };
}

/**
 * The events that say where a real mouse or finger is, on the desktop and in
 * the page both. The others a mouse sends are not believed: a click may be
 * made from the keyboard, and Chrome then says it is at the corner of the
 * desktop and of the page, which would put the page's corner at the
 * desktop's.
 */
const SAYS_WHERE: readonly string[] = ['pointerdown', 'pointermove', 'pointerup'];

/**
 * How far the page's corner is in from the window's, by a real mouse or
 * finger: its event says where it is on the desktop and where in the page,
 * and the corner is the difference.
 *
 * @param pointer the event's `type`, `screenX`, `screenY`, `clientX` and `clientY`
 * @param edges the window as it was at that event
 * @returns null if the event is not of a kind that says where the pointer is
 */
export function measureCorner(
  pointer: { type: string; screenX: number; screenY: number; clientX: number; clientY: number },
  edges: WindowEdges,
  magnified: Magnified,
): Measured | null {
  if (!SAYS_WHERE.includes(pointer.type)) return null;
  const larger = magnified.zoom * magnified.pinch;
  return {
    left: pointer.screenX - (pointer.clientX - magnified.pinchedLeft) * larger - edges.screenX,
    top: pointer.screenY - (pointer.clientY - magnified.pinchedTop) * larger - edges.screenY,
    bars: barsOf(edges, magnified.zoom),
  };
}

/**
 * Where the page's own top-left corner is on the desktop, from the window as
 * it is now. So a window that has moved, changed its zoom or gone fullscreen
 * is placed afresh, with no mouse needed to say so.
 *
 * What a mouse said is exact, and holds while the browser's bars take up as
 * much of the window as they did then, wherever the window goes. Once they
 * do not, as in fullscreen, and where no mouse has said, the corner is worked
 * out from the window's edges: the bars are taken to be all above the page,
 * and anything at its sides to be the same on both. That is right for a
 * window of Chrome's on a Mac with no panel beside the page or under it, and
 * for fullscreen, to within one of the page's pixels.
 *
 * @param measured what `measureCorner` last gave, or null if no mouse has said
 */
export function cornerOf(edges: WindowEdges, zoom: number, measured: Measured | null): DesktopPoint {
  const bars = barsOf(edges, zoom);
  if (measured && Math.abs(bars.wide - measured.bars.wide) <= SAME_BARS && Math.abs(bars.tall - measured.bars.tall) <= SAME_BARS) {
    return { x: edges.screenX + measured.left, y: edges.screenY + measured.top };
  }
  return { x: edges.screenX + bars.wide / 2, y: edges.screenY + bars.tall };
}
