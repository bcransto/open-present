/**
 * Where a pen on the projected picture is in the app's window.
 *
 * The projector says how far across and down its picture a pen is. The
 * picture is one of the Mac's displays, and the window is somewhere on that
 * display, so the place is found in two steps: onto the desktop, then into
 * the window.
 *
 * Everything is in the browser's own pixels, the ones `clientX` and
 * `screenX` count in.
 */

/** A display's place on the desktop, as the browser gives it. */
export interface DisplayBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** A point on the desktop: the top-left corner of the part of the window that shows the page. */
export interface DesktopPoint {
  x: number;
  y: number;
}

/**
 * @param x how far across the display, from 0 to 1
 * @param y how far down it, from 0 to 1
 * @param display the display the projector shows
 * @param corner where the window's own top-left corner is on the desktop, below its title bar
 * @returns the point in the window, as `clientX` and `clientY` would give it
 */
export function placeInWindow(x: number, y: number, display: DisplayBox, corner: DesktopPoint): [number, number] {
  return [display.left + x * display.width - corner.x, display.top + y * display.height - corner.y];
}

/** As much of the browser's window as is needed to guess where its corner is. */
export interface WindowEdges {
  screenX: number;
  screenY: number;
  outerWidth: number;
  outerHeight: number;
  innerWidth: number;
  innerHeight: number;
}

/**
 * A guess at where the window's own top-left corner is on the desktop, for
 * use until a mouse event says exactly. It takes the title bar and anything
 * else the browser adds to be at the top, and the sides to be equal.
 */
export function guessCorner(edges: WindowEdges): DesktopPoint {
  return {
    x: edges.screenX + (edges.outerWidth - edges.innerWidth) / 2,
    y: edges.screenY + edges.outerHeight - edges.innerHeight,
  };
}
