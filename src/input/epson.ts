/**
 * What an Epson interactive projector says about its pens, read from the
 * reports it sends over USB.
 *
 * The projector (a BrightLink 1485Fi was the one tried) has two pens, and
 * each has a report of its own: one pen always arrives as report 1 and the
 * other as report 2. That is how the pens are told apart. Both reports are
 * seven bytes, laid out the same way:
 *
 *   byte 0     bit 0 the tip is pressed, bit 1 the button on the pen's side is
 *              pressed, bit 4 the pen is near the screen
 *   bytes 1–2  how far across the projected picture, 0 to 32767
 *   bytes 3–4  how far down it, 0 to 32767
 *   bytes 5–6  pressure, which is only ever none or full, so it is not read
 *
 * Nothing here touches the browser, so it can be tried with plain bytes.
 * `probes/EPSON-PEN.md` has how this was found out.
 */

/** Epson's number as a maker of USB devices. */
export const EPSON = 0x04b8;

/** One of the projector's two pens: the one that sends report 1, or the one that sends report 2. */
export type PenNumber = 1 | 2;

/** Where a pen is, and what it is doing. */
export interface PenReport {
  pen: PenNumber;
  /** True while the tip is pressed against the screen. */
  tip: boolean;
  /**
   * True while the button on the pen's side is pressed. The projector only
   * sees it while the pen is near. While it is pressed the projector says the
   * tip is pressed too, touching the screen or not.
   */
  barrel: boolean;
  /** True while the pen is near enough for the projector to see it, pressed or not. */
  inRange: boolean;
  /** How far across the projected picture, from 0 at the left to 1 at the right. */
  x: number;
  /** How far down it, from 0 at the top to 1 at the bottom. */
  y: number;
}

/** The far edge of the picture, in the projector's own numbers. */
const FAR = 32767;
const PEN_REPORT_BYTES = 7;

/**
 * Reads one report from a pen.
 *
 * Only give it reports from a device that describes itself as a pen. The
 * projector's touch screen also sends a report 1, of another length and
 * meaning.
 *
 * @param data the report without its number, as the browser hands it over
 * @returns null if this is not a pen's report
 */
export function readPenReport(reportId: number, data: DataView): PenReport | null {
  if ((reportId !== 1 && reportId !== 2) || data.byteLength !== PEN_REPORT_BYTES) return null;
  const switches = data.getUint8(0);
  return {
    pen: reportId,
    tip: (switches & 0x01) !== 0,
    barrel: (switches & 0x02) !== 0,
    inRange: (switches & 0x10) !== 0,
    x: Math.min(1, data.getUint16(1, true) / FAR),
    y: Math.min(1, data.getUint16(3, true) / FAR),
  };
}
