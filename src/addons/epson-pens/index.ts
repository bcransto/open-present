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
 *
 * The button on a pen's side, pressed part way through a stroke, drops the
 * stroke and nothing more. Held with no stroke under way while the pen is
 * swept along, it rubs out. Those two are fixed. What a click, two clicks
 * and a long press do are settings, apart for teaching and for preparing:
 * `pen-uses.ts` has them, and until one is changed they are
 *
 *                              preparing              teaching
 *   clicked                    undoes                 the pen's next colour
 *   clicked twice              nothing of its own     swaps Pen and Select
 *   held still                 swaps Pen and Select   undoes
 *
 * Where two clicks do nothing of their own, each click acts at once, so two
 * of them while preparing undo twice.
 */

import { flushSync } from 'svelte';
import type { Addon } from '..';
import { HAND, INK_TOOLS } from '../../model';
import type { InkTool } from '../../model';
import type { ToolId } from '../../tools/types';
import { EpsonPens } from './epson-pens';
import type { Connected } from './epson-pens';
import type { PenNumber } from './epson';
import { PenClicks } from './pen-clicks';
import type { Clicked } from './pen-clicks';
import { PEN_SETTINGS_LISTED, actsAtOnce, penAction } from './pen-uses';
import type { ButtonMode, PenAction } from './pen-uses';
import { NOT_OF_KEEPING } from '../../saving/rule';

const CONNECTED: Record<Connected, string> = {
  both: 'Both Epson pens are connected.',
  one: 'Only one Epson pen is connected. Choose Connect Epson Pens again, and pick every EPSON entry in Chrome’s list.',
  none: 'No Epson pen was connected. Choose Connect Epson Pens again, and pick every EPSON entry in Chrome’s list.',
  'no-displays':
    'The Epson pens are connected, but Chrome was not allowed to see where the displays are, so the pens cannot be placed. Choose Connect Epson Pens again, and allow it.',
  'which-display':
    'The Epson pens are connected, but none of the displays says it is the projector. Move this window to the projector, and choose Connect Epson Pens again there.',
  'alike-displays':
    'The Epson pens are connected, but another display has the same name and size as this one, so the projector cannot be told from it. Give one of them another resolution in the Mac’s settings, and choose Connect Epson Pens again.',
};
const WHICH_DISPLAY =
  'None of the displays says it is the projector, so the Epson pens cannot be placed. Move this window to the projector, and choose File > Connect Epson Pens there.';
const UNPLACED =
  'The Epson pens are there, but Chrome has not been allowed to see where the displays are, so the pens cannot be placed. Choose File > Connect Epson Pens, and allow it.';

/** Whom the add-on's words are said by: they are so only while it is on, and go as it is turned off. */
const WHILE_ON = { addon: 'epson-pens' };

const epsonPens: Addon = ({ session, screen, addFileMenuItem, addSettings, settingValue }) => {
  // What the button does is the teacher's to choose, on the Settings screen, for as long as the pens are on.
  addSettings(PEN_SETTINGS_LISTED);

  let toolBeforeErasing: ToolId | null = null;
  // The arrow from the pen or the highlighter, and from any other tool whichever of those two was last in hand.
  const swapPenAndSelect = (): void => session.setTool(session.tool === session.inkTool ? 'select' : session.inkTool);

  /**
   * Gives a pen the colour after the one it draws in, and after the last the
   * first again: the highlighter's colours while the highlighter is in hand,
   * and the pen's with any other tool.
   */
  const nextColour = (pen: PenNumber): void => {
    // The colour is this pen's, and the presets then show it.
    session.setPenHolder(`epson-${pen}`);
    const tool: InkTool = session.tool === 'highlighter' ? 'highlighter' : 'pen';
    const { colours } = INK_TOOLS[tool];
    const now = colours.findIndex((colour) => colour.value === session.inkStyle(tool).color);
    session.setInkStyle(tool, { color: colours[(now + 1) % colours.length]!.value });
  };

  /** Carries out what a use of the button is set to do, for the pen whose button it was. */
  const act = (action: PenAction, pen: PenNumber): void => {
    switch (action) {
      case 'nothing':
        return;
      case 'undo':
        return session.undo();
      case 'redo':
        return session.redo();
      case 'nextColour':
        return nextColour(pen);
      case 'swapPenAndSelect':
        return swapPenAndSelect();
      case 'nextPage':
        return session.next();
      case 'previousPage':
        return session.previous();
      case 'revealer':
        return session.toggleRevealer();
    }
  };

  // Where two clicks do something, a click waits to see whether a second follows it.
  const clicks = new PenClicks();
  let clickTimer: ReturnType<typeof setTimeout> | null = null;
  /** The mode the click that is waiting was made in. */
  let clickedIn: ButtonMode = session.mode;
  const clicked = ({ pen, times }: Clicked): void => {
    // A click that was waiting when the mode changed is dropped: it was meant by the other mode's settings.
    if (session.mode !== clickedIn) return;
    act(penAction(times, clickedIn, settingValue), pen);
  };
  const waitForClick = (): void => {
    if (clickTimer !== null) clearTimeout(clickTimer);
    clickTimer = null;
    const at = clicks.dueAt;
    if (at === null) return;
    clickTimer = setTimeout(() => {
      clickTimer = null;
      const single = clicks.due(performance.now());
      if (single) clicked(single);
      waitForClick();
    }, Math.max(0, at - performance.now()));
  };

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
    button: (did, pen) => {
      const mode: ButtonMode = session.mode;
      if (did === 'long') {
        act(penAction('long', mode, settingValue), pen);
        return;
      }
      // With nothing set for two clicks there is nothing to wait for, and the click acts at once.
      if (actsAtOnce(mode, settingValue)) {
        act(penAction(1, mode, settingValue), pen);
        return;
      }
      for (const known of clicks.take(pen, performance.now())) clicked(known);
      clickedIn = mode;
      waitForClick();
    },
    unplaced: () => session.showNotice(UNPLACED, NOT_OF_KEEPING, WHILE_ON),
    whichDisplay: () => session.showNotice(WHICH_DISPLAY, NOT_OF_KEEPING, WHILE_ON),
    onPage: screen.onPage,
    closeMenusOutside: screen.closeMenusOutside,
  });

  addFileMenuItem({
    label: 'Connect Epson Pens…',
    run: async () => {
      const came = await pens.connect();
      if (came) session.showNotice(CONNECTED[came], NOT_OF_KEEPING, WHILE_ON);
    },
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
    // What was said of the pens names this add-on's item in the File menu, which goes with it.
    session.noLongerThere(WHILE_ON);
    pens.stop();
    clicks.lose();
    waitForClick();
    window.removeEventListener('pointerdown', handPressed, true);
    session.setPenHolder(HAND);
  };
};

export default epsonPens;
