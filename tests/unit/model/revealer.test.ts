import { describe, expect, it } from 'vitest';
import { COVERS_ALL, COVER_STRIP, coverEdgeWithin, coverPulled, furthestCoverEdge, heldAboveCover, pastCover, roomAboveCover, showingOf } from '../../../src/model';

/** A Letter page, upright, in points. */
const HEIGHT = 792;
/** The strip on a page drawn at one screen pixel to the point. */
const STRIP = COVER_STRIP;

describe('the cover of the revealer', () => {
  it('covers the whole page when its edge is at the top', () => {
    expect(COVERS_ALL).toBe(0);
    expect(coverEdgeWithin(COVERS_ALL, HEIGHT, STRIP)).toBe(0);
  });

  it('always leaves a strip at the bottom of the page to take hold of, 48 screen pixels deep', () => {
    expect(COVER_STRIP).toBe(48);
    expect(furthestCoverEdge(HEIGHT, STRIP)).toBe(744);
    // On a page drawn twice the size, the same strip on screen is half as many points.
    expect(furthestCoverEdge(HEIGHT, COVER_STRIP / 2)).toBe(768);
    // And on one drawn half the size, twice as many.
    expect(furthestCoverEdge(HEIGHT, COVER_STRIP / 0.5)).toBe(696);
  });

  it('cannot be pulled at all on a page no deeper than the strip', () => {
    expect(furthestCoverEdge(40, STRIP)).toBe(0);
    expect(furthestCoverEdge(48, STRIP)).toBe(0);
    expect(coverPulled(0, 30, 40, STRIP)).toBe(0);
  });

  it('keeps an edge between the top of the page and the strip', () => {
    expect(coverEdgeWithin(300, HEIGHT, STRIP)).toBe(300);
    expect(coverEdgeWithin(-5, HEIGHT, STRIP)).toBe(0);
    expect(coverEdgeWithin(744, HEIGHT, STRIP)).toBe(744);
    expect(coverEdgeWithin(790, HEIGHT, STRIP)).toBe(744);
    // An edge that was within the strip on a bigger page is brought back up on a smaller one.
    expect(coverEdgeWithin(760, HEIGHT, 96)).toBe(696);
  });

  it('takes an edge that is no number at all as covering the whole page', () => {
    expect(coverEdgeWithin(Number.NaN, HEIGHT, STRIP)).toBe(0);
    expect(coverEdgeWithin(Number.POSITIVE_INFINITY, HEIGHT, STRIP)).toBe(0);
  });

  it('covers the whole page when the strip or the page\u2019s height is no number, or the strip is less than nothing', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(coverEdgeWithin(300, HEIGHT, bad), `strip ${bad}`).toBe(0);
      expect(coverEdgeWithin(300, bad, STRIP), `height ${bad}`).toBe(0);
      expect(furthestCoverEdge(HEIGHT, bad), `strip ${bad}`).toBe(0);
      expect(furthestCoverEdge(bad, STRIP), `height ${bad}`).toBe(0);
      expect(coverPulled(300, 50, HEIGHT, bad), `strip ${bad}`).toBe(0);
      expect(coverPulled(300, 50, bad, STRIP), `height ${bad}`).toBe(0);
    }
    // A strip of less than nothing would let the edge off the bottom of the page.
    expect(furthestCoverEdge(HEIGHT, -100)).toBe(0);
    expect(coverEdgeWithin(850, HEIGHT, -100)).toBe(0);
    expect(coverPulled(700, 150, HEIGHT, -100)).toBe(0);
    // A page of no height, or less, has nothing to show.
    expect(coverEdgeWithin(300, -792, STRIP)).toBe(0);
    // No strip at all is a strip: the edge then stops at the bottom of the page and no further.
    expect(furthestCoverEdge(HEIGHT, 0)).toBe(HEIGHT);
    expect(coverEdgeWithin(850, HEIGHT, 0)).toBe(HEIGHT);
  });

  it('covers the whole page when the drag has gone no distance that is a number', () => {
    expect(coverPulled(300, Number.NaN, HEIGHT, STRIP)).toBe(0);
    expect(coverPulled(300, Number.POSITIVE_INFINITY, HEIGHT, STRIP)).toBe(0);
  });

  it('is pulled as far as the pointer has gone down the page, from wherever it was', () => {
    expect(coverPulled(0, 250, HEIGHT, STRIP)).toBe(250);
    expect(coverPulled(250, 100.5, HEIGHT, STRIP)).toBe(350.5);
    // Back up again, which covers what was showing.
    expect(coverPulled(350, -150, HEIGHT, STRIP)).toBe(200);
    expect(coverPulled(350, 0, HEIGHT, STRIP)).toBe(350);
  });

  it('stops at the top of the page and at the strip, however far the pointer goes', () => {
    expect(coverPulled(200, -500, HEIGHT, STRIP)).toBe(0);
    expect(coverPulled(200, 5000, HEIGHT, STRIP)).toBe(744);
    expect(coverPulled(744, 1, HEIGHT, STRIP)).toBe(744);
  });

  it('is pulled from where it is shown, when the page has been made smaller since it was left', () => {
    // Left at 740 on a page then drawn smaller, so that the strip is 96 points: it shows at 696, and moves from there at once.
    expect(coverPulled(740, -10, HEIGHT, 96)).toBe(686);
  });
});

describe('a pointer on a page with a cover', () => {
  it('is where it is on the part that shows, and at the cover’s edge once it has gone under the cover', () => {
    expect(heldAboveCover([120, 399], 400)).toEqual([120, 399]);
    expect(heldAboveCover([120, 400], 400)).toEqual([120, 400]);
    expect(heldAboveCover([120, 650], 400)).toEqual([120, 400]);
    // Across the page it is wherever it is: the cover has no side edges.
    expect(heldAboveCover([-30, 650], 400)).toEqual([-30, 400]);
    expect(heldAboveCover([900, 10], 400)).toEqual([900, 10]);
  });

  it('is held further up by as much room as what it carries needs, so that none of that is under the cover', () => {
    // An eraser that reaches 24 points, and a line 14 points wide.
    expect(heldAboveCover([120, 650], 400, 24)).toEqual([120, 376]);
    expect(heldAboveCover([120, 390], 400, 24)).toEqual([120, 376]);
    expect(heldAboveCover([120, 396], 400, 7)).toEqual([120, 393]);
    expect(heldAboveCover([120, 300], 400, 24)).toEqual([120, 300]);
  });

  it('is held off the top of the page when the part that shows is not as deep as the room asked for', () => {
    // An eraser that reaches 24 points, with 12 points of the page showing: its middle is 12 above the page, and it reaches the edge and no further.
    expect(heldAboveCover([120, 8], 12, 24)).toEqual([120, -12]);
    expect(heldAboveCover([120, 300], 12, 24)).toEqual([120, -12]);
    expect(heldAboveCover([120, 300], COVERS_ALL, 7)).toEqual([120, -7]);
  });

  it('has room for what it carries when as much of the page shows as that reaches, and always with no cover', () => {
    expect(roomAboveCover(400, 7)).toBe(true);
    expect(roomAboveCover(7, 7)).toBe(true);
    expect(roomAboveCover(5, 7)).toBe(false);
    expect(roomAboveCover(COVERS_ALL, 0.75)).toBe(false);
    expect(roomAboveCover(null, 7)).toBe(true);
    expect(roomAboveCover(null, 5000)).toBe(true);
  });

  it('is past the cover when it is further down the page than the cover’s edge, on the page or beside it', () => {
    expect(pastCover([120, 401], 400)).toBe(true);
    expect(pastCover([-8, 600], 400)).toBe(true);
    expect(pastCover([120, 400], 400)).toBe(false);
    expect(pastCover([120, 20], 400)).toBe(false);
    expect(pastCover([120, 600], null)).toBe(false);
  });

  it('is wherever it is when there is no cover', () => {
    expect(heldAboveCover([120, 650], null)).toEqual([120, 650]);
    expect(heldAboveCover([120, 650], null, 24)).toEqual([120, 650]);
  });

  it('is at the top of the page when the whole page is covered', () => {
    expect(heldAboveCover([120, 650], COVERS_ALL)).toEqual([120, 0]);
  });
});

describe('the part of a page that shows', () => {
  it('is the whole page with no cover, and the page down to the cover’s edge with one', () => {
    expect(showingOf([612, 792], null)).toEqual([612, 792]);
    expect(showingOf([612, 792], 400)).toEqual([612, 400]);
    expect(showingOf([612, 792], COVERS_ALL)).toEqual([612, 0]);
  });

  it('is never more than the page, nor less than nothing', () => {
    expect(showingOf([612, 792], 900)).toEqual([612, 792]);
    expect(showingOf([612, 792], -5)).toEqual([612, 0]);
  });
});
