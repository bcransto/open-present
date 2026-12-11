/**
 * The add-on for an Epson interactive projector's pens.
 *
 * It is for one setup: a Mac with the projector as a second display beside
 * its own, and Epson's driver installed. There the Mac gives no pointer for
 * the pens, and this reads them through Chrome and works the app as a mouse
 * would. `probes/EPSON-PEN.md` has what was found out about the projector.
 *
 * Here is everything the pens do to the app: whose colour is drawn in, what
 * the button on a pen's side does, and the item in the File menu. Reading the
 * pens and sending their presses to the page is `epson-pens.ts`.
 */

import { flushSync } from 'svelte';
import type { Addon } from '..';
import { HAND } from '../../model';
import type { ToolId } from '../../tools/types';
import { EpsonPens } from './epson-pens';
import type { Connected } from './epson-pens';

const CONNECTED: Record<Connected, string> = {
  both: 'Both Epson pens are connected.',
  one: 'Only one Epson pen is connected. Choose Connect Epson Pens again, and pick every EPSON entry in Chrome’s list.',
  none: 'No Epson pen was connected. Choose Connect Epson Pens again, and pick every EPSON entry in Chrome’s list.',
  'no-displays':
    'The Epson pens are connected, but Chrome was not allowed to see where the displays are, so the pens cannot be placed. Choose Connect Epson Pens again, and allow it.',
};
const UNPLACED =
  'The Epson pens are there, but Chrome has not been allowed to see where the displays are, so the pens cannot be placed. Choose File > Connect Epson Pens, and allow it.';

const epsonPens: Addon = ({ session, addFileMenuItem }) => {
  let toolBeforeErasing: ToolId | null = null;
  const pens = new EpsonPens({
    // Each pen draws in its own colour, so the session is told which one is about to press.
    press: (pen) => session.setPenHolder(`epson-${pen}`),
    // Held while the pen is swept over the page, the button rubs out.
    erasing: (on) => {
      if (on) {
        toolBeforeErasing = session.tool;
        session.setTool('eraser');
        // A change of tool drops whatever press is under way on the page, a
        // moment later. That must be over before this pen's press begins,
        // or it would be the one dropped.
        flushSync();
      } else if (toolBeforeErasing) {
        session.setTool(toolBeforeErasing);
        toolBeforeErasing = null;
      }
    },
    // A click of the button undoes, and a long press swaps the pen for the arrow and back.
    button: (did) => {
      if (did === 'click') session.undo();
      else session.setTool(session.tool === 'pen' ? 'select' : 'pen');
    },
    // Pressed part way through a stroke, the button is the Esc key.
    escape: () => session.escape(),
    unplaced: () => session.showNotice(UNPLACED),
  });

  addFileMenuItem({
    label: 'Connect Epson Pens…',
    run: async () => session.showNotice(CONNECTED[await pens.connect()]),
  });

  // A press of the real mouse, trackpad or a finger is the hand's, and draws
  // in the hand's colour. The pens' presses are made here and say so themselves.
  // This is listened for after the pens were made, so a press they keep from
  // the page, while a pen is at the screen, is not heard of here either.
  const handPressed = (event: PointerEvent): void => {
    if (event.isTrusted) session.setPenHolder(HAND);
  };
  window.addEventListener('pointerdown', handPressed, true);

  void pens.start();

  return () => {
    pens.stop();
    window.removeEventListener('pointerdown', handPressed, true);
    session.setPenHolder(HAND);
  };
};

export default epsonPens;
