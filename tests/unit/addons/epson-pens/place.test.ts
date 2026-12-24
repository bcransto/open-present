import { describe, expect, it } from 'vitest';
import { cornerOf, measureCorner, placeInWindow, zoomOf } from '../../../../src/addons/epson-pens/place';
import type { DisplayBox, Magnified, WindowEdges } from '../../../../src/addons/epson-pens/place';

/**
 * What Chrome 159 on a Mac really reported, read on 24 December 2026 with a display of 1920 by 1080 that counts two
 * of its own pixels to each of the desktop's. Each is a window as Chrome described it, and a mouse event in it: where
 * the event said the mouse was on the desktop, and where in the page. A pen at that place on the desktop has to land
 * at that place in the page.
 *
 * The page's zoom was set as View > Zoom In sets it. `kiosk` is a window with fewer of Chrome's bars above the page,
 * and `pinched` one whose page two fingers on the trackpad had spread to twice its size.
 */
const DISPLAY: DisplayBox = { left: 0, top: 0, width: 1920, height: 1080 };
const DISPLAY_RATIO = 2;
interface Seen {
  name: string;
  edges: WindowEdges;
  pinch?: { pinch: number; pinchedLeft: number; pinchedTop: number };
  mouse: { type: string; screenX: number; screenY: number; clientX: number; clientY: number };
}
const SEEN: Seen[] = [
  {
    name: 'at 100%',
    edges: { screenX: 120, screenY: 90, outerWidth: 1000, outerHeight: 700, innerWidth: 1000, innerHeight: 557, devicePixelRatio: 2 },
    mouse: { type: 'pointermove', screenX: 270, screenY: 363, clientX: 150, clientY: 130 },
  },
  {
    name: 'at 125%',
    edges: { screenX: 120, screenY: 90, outerWidth: 1000, outerHeight: 700, innerWidth: 800, innerHeight: 445, devicePixelRatio: 2.5 },
    mouse: { type: 'pointermove', screenX: 307.5, screenY: 395.5, clientX: 150, clientY: 130 },
  },
  {
    name: 'at 90%',
    edges: { screenX: 120, screenY: 90, outerWidth: 1000, outerHeight: 700, innerWidth: 1111, innerHeight: 619, devicePixelRatio: 1.7999999523162842 },
    mouse: { type: 'pointermove', screenX: 255, screenY: 350, clientX: 150, clientY: 130 },
  },
  {
    name: 'in a larger window at 125%',
    edges: { screenX: 22, screenY: 52, outerWidth: 1200, outerHeight: 917, innerWidth: 960, innerHeight: 619, devicePixelRatio: 2.5 },
    mouse: { type: 'pointermove', screenX: 272, screenY: 382.5, clientX: 200, clientY: 150 },
  },
  {
    name: 'in a kiosk window at 125%',
    edges: { screenX: 22, screenY: 52, outerWidth: 1200, outerHeight: 917, innerWidth: 960, innerHeight: 664, devicePixelRatio: 2.5 },
    mouse: { type: 'pointermove', screenX: 272, screenY: 326.5, clientX: 200, clientY: 150 },
  },
  {
    name: 'pinched to twice its size at 125%',
    edges: { screenX: 120, screenY: 90, outerWidth: 1000, outerHeight: 700, innerWidth: 800, innerHeight: 445, devicePixelRatio: 2.5 },
    pinch: { pinch: 1.9999996423721313, pinchedLeft: 150, pinchedTop: 100 },
    mouse: { type: 'pointermove', screenX: 619.9998779296875, screenY: 607.9999389648438, clientX: 350, clientY: 250 },
  },
];
const magnifiedIn = (seen: Seen): Magnified => ({
  zoom: zoomOf(seen.edges.devicePixelRatio, DISPLAY_RATIO),
  ...(seen.pinch ?? { pinch: 1, pinchedLeft: 0, pinchedTop: 0 }),
});
/** A pen at a place on the desktop, as the projector would report it: how far across and down its display. */
const penAt = (screenX: number, screenY: number, display: DisplayBox): [number, number] => [
  (screenX - display.left) / display.width,
  (screenY - display.top) / display.height,
];

describe('where a pen on the projected picture is in the window, at 100%', () => {
  /** The projector as a second display to the right of a laptop's own, as it was when tried. */
  const projector = { left: 1470, top: 0, width: 1920, height: 1080 };
  const plain: Magnified = { zoom: 1, pinch: 1, pinchedLeft: 0, pinchedTop: 0 };

  it('is found from where the display is on the desktop and where the window is on it', () => {
    // The window's corner is 100 across and 50 down the projector's display.
    const corner = { x: 1570, y: 50 };
    expect(placeInWindow(0, 0, projector, corner, plain)).toEqual([-100, -50]);
    expect(placeInWindow(0.5, 0.5, projector, corner, plain)).toEqual([860, 490]);
    expect(placeInWindow(1, 1, projector, corner, plain)).toEqual([1820, 1030]);
  });

  it('is worked out from the window’s edges, until a mouse says better, with the title bar at the top', () => {
    const edges = { screenX: 1500, screenY: 40, outerWidth: 1200, outerHeight: 828, innerWidth: 1200, innerHeight: 800, devicePixelRatio: 1 };
    expect(cornerOf(edges, 1, null)).toEqual({ x: 1500, y: 68 });
  });
});

describe('the zoom of the page', () => {
  it('is how many of its own pixels the window counts to one of the page’s, over how many the display counts to one of the desktop’s', () => {
    expect(zoomOf(2.5, 2)).toBe(1.25);
    expect(zoomOf(2, 2)).toBe(1);
    expect(zoomOf(1.7999999523162842, 2)).toBeCloseTo(0.9, 6);
    // A projector counts one to one, as most do.
    expect(zoomOf(1.25, 1)).toBe(1.25);
  });

  it('is taken for 100% where either count is missing or is no count at all, so that the pens are still placed', () => {
    for (const [windowRatio, displayRatio] of [
      [2, 0],
      [2, undefined],
      [2, Number.NaN],
      [2, -1],
      [0, 2],
      [Number.NaN, 2],
      [Number.POSITIVE_INFINITY, 2],
    ] as const) {
      expect(zoomOf(windowRatio, displayRatio as number)).toBe(1);
    }
  });
});


describe('what says where the page’s corner is', () => {
  const edges: WindowEdges = { screenX: 120, screenY: 90, outerWidth: 1000, outerHeight: 700, innerWidth: 1000, innerHeight: 557, devicePixelRatio: 2 };
  const plain: Magnified = { zoom: 1, pinch: 1, pinchedLeft: 0, pinchedTop: 0 };
  const at = { screenX: 270, screenY: 363, clientX: 150, clientY: 130 };

  it('is a real pointer pressing, moving or letting go', () => {
    for (const type of ['pointerdown', 'pointermove', 'pointerup']) {
      expect(measureCorner({ type, ...at }, edges, plain)).toEqual({ left: 0, top: 143, bars: { wide: 0, tall: 143 } });
    }
  });

  it('is not a click made from the keyboard, which Chrome was seen to say is at the corner of the desktop and of the page both', () => {
    const fromKeyboard = { type: 'click', screenX: 0, screenY: 0, clientX: 0, clientY: 0 };
    expect(measureCorner(fromKeyboard, edges, plain)).toBeNull();
    // Believed, it would put the page's corner at the desktop's, and every pen out by where the window is and its bars.
    const believed = { left: -120, top: -90 };
    expect(cornerOf(edges, 1, { ...believed, bars: { wide: 0, tall: 143 } })).toEqual({ x: 0, y: 0 });
    expect(cornerOf(edges, 1, measureCorner(fromKeyboard, edges, plain))).toEqual({ x: 120, y: 233 });
  });

  it('is no other event a mouse sends, which may be made from the keyboard too or come after one that said already', () => {
    for (const type of ['click', 'dblclick', 'auxclick', 'contextmenu', 'mousedown', 'mousemove', 'mouseup', 'pointercancel']) {
      expect(measureCorner({ type, ...at }, edges, plain)).toBeNull();
    }
  });
});

describe('where a pen is in the window, by what Chrome really reported', () => {
  for (const seen of SEEN) {
    it(`is under the pen ${seen.name}, to within a pixel, with no mouse having said where the window's corner is`, () => {
      const magnified = magnifiedIn(seen);
      const [x, y] = penAt(seen.mouse.screenX, seen.mouse.screenY, DISPLAY);
      const [clientX, clientY] = placeInWindow(x, y, DISPLAY, cornerOf(seen.edges, magnified.zoom, null), magnified);
      expect(Math.abs(clientX - seen.mouse.clientX)).toBeLessThan(1);
      expect(Math.abs(clientY - seen.mouse.clientY)).toBeLessThan(1);
    });

    it(`is exactly under the pen ${seen.name}, anywhere in the window, once a mouse has said where the corner is`, () => {
      const magnified = magnifiedIn(seen);
      const measured = measureCorner(seen.mouse, seen.edges, magnified);
      expect(measured).not.toBeNull();
      const corner = cornerOf(seen.edges, magnified.zoom, measured);
      const [x, y] = penAt(seen.mouse.screenX, seen.mouse.screenY, DISPLAY);
      const [clientX, clientY] = placeInWindow(x, y, DISPLAY, corner, magnified);
      expect(clientX).toBeCloseTo(seen.mouse.clientX, 6);
      expect(clientY).toBeCloseTo(seen.mouse.clientY, 6);
      // A hundred of the desktop's pixels further on is that many fewer of the page's as the page is larger.
      const [further] = placeInWindow(...penAt(seen.mouse.screenX + 100, seen.mouse.screenY, DISPLAY), DISPLAY, corner, magnified);
      expect(further - clientX).toBeCloseTo(100 / (magnified.zoom * magnified.pinch), 6);
    });
  }

  it('was a quarter out at 125% by the rule there was before, which took the two kinds of pixel for one', () => {
    const seen = SEEN[1]!;
    const before = seen.mouse.screenX - seen.mouse.clientX;
    // The corner that rule read from this mouse event, against where the window's corner is: its left edge, on a Mac.
    expect(before - seen.edges.screenX).toBe(37.5);
    const magnified = magnifiedIn(seen);
    expect(cornerOf(seen.edges, magnified.zoom, measureCorner(seen.mouse, seen.edges, magnified)).x).toBe(seen.edges.screenX);
  });

  it('is on a display that is not at the desktop’s corner, such as a projector to the right of the Mac’s own', () => {
    const projector: DisplayBox = { left: 1470, top: 0, width: 1920, height: 1080 };
    const edges: WindowEdges = { screenX: 1570, screenY: 100, outerWidth: 1200, outerHeight: 800, innerWidth: 960, innerHeight: 618, devicePixelRatio: 1.25 };
    const magnified: Magnified = { zoom: zoomOf(edges.devicePixelRatio, 1), pinch: 1, pinchedLeft: 0, pinchedTop: 0 };
    // Half way across the projector's picture and half way down it.
    const [clientX, clientY] = placeInWindow(0.5, 0.5, projector, cornerOf(edges, magnified.zoom, null), magnified);
    // The page's corner is 100 in and 127.5 down from the window's: 860 and 412.5 of the desktop's pixels from the pen.
    expect(clientX).toBeCloseTo(860 / 1.25, 6);
    expect(clientY).toBeCloseTo(412.5 / 1.25, 6);
  });
});

/**
 * Fullscreen could not be brought about on the Mac these were read on, so these numbers are worked out by the same
 * rule and not read from Chrome: a window that fills its display, with none of Chrome's bars.
 */
describe('where a pen is in a window gone fullscreen', () => {
  const projector: DisplayBox = { left: 1470, top: 0, width: 1920, height: 1080 };
  const inWindow: WindowEdges = { screenX: 1500, screenY: 40, outerWidth: 1600, outerHeight: 900, innerWidth: 1600, innerHeight: 813, devicePixelRatio: 1 };
  const fullscreen: WindowEdges = { screenX: 1470, screenY: 0, outerWidth: 1920, outerHeight: 1080, innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 1 };
  const plain: Magnified = { zoom: 1, pinch: 1, pinchedLeft: 0, pinchedTop: 0 };

  it('is by the display alone, the page’s corner being the display’s, at any zoom', () => {
    expect(cornerOf(fullscreen, 1, null)).toEqual({ x: 1470, y: 0 });
    expect(placeInWindow(0.25, 0.5, projector, cornerOf(fullscreen, 1, null), plain)).toEqual([480, 540]);
    for (const [zoom, innerWidth, innerHeight] of [
      [0.9, 2133, 1200],
      [1.25, 1536, 864],
    ] as const) {
      const edges = { ...fullscreen, innerWidth, innerHeight, devicePixelRatio: zoom };
      const [clientX, clientY] = placeInWindow(0.25, 0.5, projector, cornerOf(edges, zoom, null), { ...plain, zoom });
      expect(Math.abs(clientX - 480 / zoom)).toBeLessThan(1);
      expect(Math.abs(clientY - 540 / zoom)).toBeLessThan(1);
    }
  });

  it('is right on going fullscreen and on leaving it with the mouse not moved: what the mouse said holds only while Chrome’s bars are as they were', () => {
    // The mouse said the page's corner is 60 in from the window's left, as with a panel of Chrome's on that side of the
    // page, and 87 down. From the window's edges alone the panel would be taken to be half on each side.
    const withPanel = { ...inWindow, innerWidth: 1540 };
    expect(cornerOf(withPanel, 1, null)).toEqual({ x: 1530, y: 127 });
    const measured = measureCorner({ type: 'pointerdown', screenX: 1660, screenY: 227, clientX: 100, clientY: 100 }, withPanel, plain);
    expect(cornerOf(withPanel, 1, measured)).toEqual({ x: 1560, y: 127 });
    // Fullscreen, the bars are gone, and what the mouse said of them with them.
    expect(cornerOf(fullscreen, 1, measured)).toEqual({ x: 1470, y: 0 });
    // Back in its window, with the bars as they were, the mouse's word is good again.
    expect(cornerOf(withPanel, 1, measured)).toEqual({ x: 1560, y: 127 });
    // And it holds when the window is moved, which moves the page with it.
    expect(cornerOf({ ...withPanel, screenX: 1700, screenY: 140 }, 1, measured)).toEqual({ x: 1760, y: 227 });
  });

  it('keeps what the mouse said through a change of zoom, which does not move the page’s corner', () => {
    const measured = measureCorner({ type: 'pointerup', screenX: 1600, screenY: 227, clientX: 100, clientY: 100 }, inWindow, plain);
    const zoomed = { ...inWindow, innerWidth: 1280, innerHeight: 650, devicePixelRatio: 1.25 };
    expect(cornerOf(zoomed, 1.25, measured)).toEqual({ x: 1500, y: 127 });
  });
});
