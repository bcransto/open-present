import { describe, expect, it } from 'vitest';
import { readPenReport } from '../../../../src/addons/epson-pens/epson';
import { guessCorner, placeInWindow } from '../../../../src/addons/epson-pens/place';

/** A report as the browser hands it over, from the bytes written out in hex. */
const report = (hex: string): DataView => new DataView(Uint8Array.from(hex.split(' ').map((byte) => parseInt(byte, 16))).buffer);

describe("a report from one of the projector's pens", () => {
  // These three are from a real projector: see probes/EPSON-PEN.md.
  it('says the tip is down, and where', () => {
    expect(readPenReport(1, report('11 78 49 78 4c ff 7f'))).toEqual({
      pen: 1,
      tip: true,
      barrel: false,
      inRange: true,
      x: 18808 / 32767,
      y: 19576 / 32767,
    });
  });

  it('says the pen is near the screen but not touching it', () => {
    expect(readPenReport(2, report('10 e6 32 f1 75 00 00'))).toEqual({
      pen: 2,
      tip: false,
      barrel: false,
      inRange: true,
      x: 13030 / 32767,
      y: 30193 / 32767,
    });
  });

  it('says the pen has gone', () => {
    expect(readPenReport(1, report('00 04 05 ba 7f 00 00'))).toMatchObject({ tip: false, inRange: false });
  });

  it('says the button on its side is pressed, touching the screen or not', () => {
    expect(readPenReport(1, report('12 78 49 78 4c 00 00'))).toMatchObject({ tip: false, barrel: true, inRange: true });
    expect(readPenReport(1, report('13 78 49 78 4c ff 7f'))).toMatchObject({ tip: true, barrel: true, inRange: true });
  });

  it('runs from 0 at one edge of the picture to 1 at the other', () => {
    expect(readPenReport(1, report('10 00 00 ff 7f 00 00'))).toMatchObject({ x: 0, y: 1 });
  });

  it('is not read from a report of another number or another length', () => {
    expect(readPenReport(3, report('11 78 49 78 4c ff 7f'))).toBeNull();
    expect(readPenReport(16, report('11 78 49 78 4c ff 7f'))).toBeNull();
    // The touch screen's report 1 is longer.
    expect(readPenReport(1, report('11 78 49 78 4c ff 7f 00'))).toBeNull();
  });
});

describe('where a pen on the projected picture is in the window', () => {
  /** The projector as a second display to the right of a laptop's own, as it was when tried. */
  const projector = { left: 1470, top: 0, width: 1920, height: 1080 };

  it('is found from where the display is on the desktop and where the window is on it', () => {
    // The window's corner is 100 across and 50 down the projector's display.
    const corner = { x: 1570, y: 50 };
    expect(placeInWindow(0, 0, projector, corner)).toEqual([-100, -50]);
    expect(placeInWindow(0.5, 0.5, projector, corner)).toEqual([860, 490]);
    expect(placeInWindow(1, 1, projector, corner)).toEqual([1820, 1030]);
  });

  it('is guessed, until a mouse says better, with the title bar at the top', () => {
    const corner = guessCorner({ screenX: 1500, screenY: 40, outerWidth: 1200, outerHeight: 828, innerWidth: 1200, innerHeight: 800 });
    expect(corner).toEqual({ x: 1500, y: 68 });
  });
});
