/**
 * The revealer: a cover over the page while teaching, which is pulled down to
 * show the page from the top.
 *
 * All there is to say about where the cover is is one number, its edge: how
 * far down the page its top is, in points. Everything from there to the
 * bottom of the page is covered, and everything above it shows. None of it is
 * part of a lesson, and none of it is saved in one.
 */

/** The edge of a cover that covers the whole page. */
export const COVERS_ALL = 0;

/**
 * How much of the cover is always left at the bottom of the page, in screen
 * pixels: a strip deep enough for a finger, so that there is always some of
 * it to take hold of and pull back up.
 */
export const COVER_STRIP = 48;

/**
 * The furthest down a page the cover's edge can be pulled, in points.
 *
 * @param pageHeight the page's height, in points
 * @param strip how deep the strip that is always left is on this page, in
 *   points: `COVER_STRIP` over the screen pixels the page is drawn at to the point
 */
export function furthestCoverEdge(pageHeight: number, strip: number): number {
  // With no page height or strip to go by, the cover is not pulled at all. A
  // strip of less than nothing is none to go by: it would let the edge off the page.
  if (!Number.isFinite(pageHeight) || !Number.isFinite(strip) || strip < 0) return COVERS_ALL;
  return Math.max(COVERS_ALL, pageHeight - strip);
}

/**
 * Where a cover's edge is shown: where it was left, unless that is off the
 * top of the page or into the strip that is always left, as it can be once
 * the page is drawn smaller than it was.
 *
 * Whatever is wrong with what it is given, it errs towards covering: an edge,
 * a page height or a strip that is no number, or a strip of less than
 * nothing, covers the whole page, which shows nothing that was not meant to
 * be shown.
 */
export function coverEdgeWithin(edge: number, pageHeight: number, strip: number): number {
  if (!Number.isFinite(edge)) return COVERS_ALL;
  return Math.min(Math.max(edge, COVERS_ALL), furthestCoverEdge(pageHeight, strip));
}

/**
 * Where a drag leaves the cover's edge: as far from where it was shown as the
 * pointer has gone down the page, and no further than the cover can go.
 *
 * @param from where the edge was when the pointer pressed
 * @param by how far the pointer has gone down the page since, in points: below zero for back up it
 */
export function coverPulled(from: number, by: number, pageHeight: number, strip: number): number {
  return coverEdgeWithin(coverEdgeWithin(from, pageHeight, strip) + by, pageHeight, strip);
}

/**
 * Where a pointer counts as being on a page with a cover: where it is, while
 * it is on the part that shows, and at the cover's edge once it has gone
 * under the cover. So whatever a pointer does on the page, it does on the
 * part that shows and stops at the edge: a line drawn, ink rubbed out, an
 * object dragged. This is the one place that says so.
 *
 * @param point where the pointer is, in points from the page's top-left
 * @param edge the cover's edge as it is shown, or `null` with no cover
 * @param room how far what the pointer carries reaches from it, in points:
 *   half the width of a line, or as far as an eraser reaches. The pointer is
 *   held that far short of the edge, so that none of what it carries is under
 *   the cover. Where less of the page shows than that, it is held off the top
 *   of the page: an eraser there still reaches the edge and no further, and a
 *   pen has no room to draw at all.
 */
export function heldAboveCover(point: readonly [x: number, y: number], edge: number | null, room = 0): [x: number, y: number] {
  if (edge === null) return [point[0], point[1]];
  return [point[0], Math.min(point[1], edge - room)];
}

/**
 * True if there is room on the part of the page that shows for what a
 * pointer carries: always with no cover, and with one when the cover's edge
 * is at least as far down the page as that reaches. A pen with no room for
 * its line draws nothing, where `heldAboveCover` would hold it off the page.
 *
 * @param room how far what the pointer carries reaches from it, in points
 */
export function roomAboveCover(edge: number | null, room: number): boolean {
  return edge === null || edge >= room;
}

/**
 * True if a point is further down the page than the cover's edge: under the
 * cover, or on the grey beside it. A press there is not a press on the part
 * that shows, though `heldAboveCover` would hold it at the edge.
 */
export function pastCover(point: readonly [x: number, y: number], edge: number | null): boolean {
  return edge !== null && point[1] > edge;
}

/**
 * The size of the part of a page that shows, from the page's top-left: the
 * page itself with no cover, and the page down to the cover's edge with one.
 * It is the room there is for whatever is made on the page, where the page's
 * own size would be the room with no revealer: what a shape held with Shift
 * is kept within, where holding the pointer above the cover is not enough.
 *
 * @param edge the cover's edge as it is shown, or `null` with no cover
 */
export function showingOf(pageSize: readonly [number, number], edge: number | null): [width: number, height: number] {
  if (edge === null) return [pageSize[0], pageSize[1]];
  return [pageSize[0], Math.min(pageSize[1], Math.max(COVERS_ALL, edge))];
}
