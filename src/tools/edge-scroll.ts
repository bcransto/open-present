/** How near an edge of the page area the pointer must be for the page to scroll, in screen pixels. */
export const EDGE_ZONE = 48;

/** The fastest the page scrolls under a drag held at the edge, in screen pixels a second. */
export const FASTEST_EDGE_SCROLL = 720;

/**
 * The least distance over which the scrolling gets up to full speed, in
 * screen pixels, for a press that landed almost on the edge.
 */
const SHORTEST_RUN = 16;

/**
 * How fast a drag scrolls the page one way of the screen, down it or across
 * it, in screen pixels a second: above zero to bring up what is further down
 * the page or further to the right, below zero for what is further up or to
 * the left. It is asked once for each way, and is said here as for down.
 *
 * Within `EDGE_ZONE` of the top or bottom of the page area the page scrolls,
 * faster the nearer the pointer is to the edge. Past the edge, where a mouse
 * can go and a finger on the panel cannot, it is no faster.
 *
 * A press that lands inside that distance must not send the page off at
 * once: something near the bottom of the window is picked up to be dragged,
 * as often as not, back up the page. So at that edge the scrolling starts
 * from where the press landed, and only once the pointer goes nearer the edge
 * than that.
 *
 * @param y where the pointer is now, down the screen, or across it
 * @param pressedY where it was when it pressed
 * @param top the top of the page area on screen, or its left side
 * @param bottom its bottom, or its right side
 */
export function edgeScrollSpeed(y: number, pressedY: number, top: number, bottom: number): number {
  const startsDown = Math.min(Math.max(bottom - EDGE_ZONE, pressedY), bottom);
  const startsUp = Math.max(Math.min(top + EDGE_ZONE, pressedY), top);
  const down = share(y - startsDown, bottom - startsDown);
  const up = share(startsUp - y, startsUp - top);
  return (down - up) * FASTEST_EDGE_SCROLL;
}

/** How far along the way to full speed, from 0 to 1. */
function share(gone: number, run: number): number {
  return Math.min(Math.max(gone / Math.max(run, SHORTEST_RUN), 0), 1);
}
