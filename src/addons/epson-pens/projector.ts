/**
 * Which of the Mac's displays is the projector.
 *
 * Most often its name says so. Where it does not, it is the display the
 * teacher had the window on when they chose Connect Epson Pens, which is
 * remembered on this Mac. It is never guessed: a window that took its own
 * display for the projector would be drawn on from across the room.
 *
 * Nothing here touches the browser.
 */

import type { DisplayBox } from './place';

/** One of the Mac's displays, as Chrome describes it. */
export interface Display extends DisplayBox {
  label: string;
  /** True for the display with the menu bar. The projector may be that one. */
  isPrimary?: boolean;
  /** True for a laptop's own. */
  isInternal?: boolean;
}

/** A display as it is remembered, by what does not change when the displays are rearranged. */
interface Chosen {
  label: string;
  width: number;
  height: number;
}

/**
 * What the teacher has chosen. The only display there is, as when the Mac is
 * mirrored, is remembered apart: it may be the laptop's own, and must not be
 * taken for the projector once there are two.
 */
export interface ChosenDisplays {
  alone?: Chosen;
  among?: Chosen;
}

const isLike = (display: Display, chosen: Chosen): boolean =>
  display.label === chosen.label && display.width === chosen.width && display.height === chosen.height;
const named = (display: Display): boolean => /epson/i.test(display.label);

/** The display the projector shows, or null if that is not known. */
export function findProjector<D extends Display>(all: readonly D[], chosen: ChosenDisplays): D | null {
  const byName = all.find(named);
  if (byName) return byName;
  const wanted = all.length === 1 ? chosen.alone : chosen.among;
  if (!wanted) return null;
  const alike = all.filter((one) => isLike(one, wanted));
  // Two displays alike cannot be told apart.
  return alike.length === 1 ? alike[0]! : null;
}

/**
 * Takes the display a window is on for the projector, at the teacher's word.
 * The Mac's main display may be it. A laptop's own, beside another, is not.
 *
 * @returns what is now chosen, or why that display cannot be: it is the laptop's `own`, or another is just
 *   `alike`, and the two could not be told apart afterwards
 */
export function chooseProjector(here: Display, all: readonly Display[], chosen: ChosenDisplays): ChosenDisplays | 'own' | 'alike' {
  const choice: Chosen = { label: here.label, width: here.width, height: here.height };
  if (all.length === 1) return { ...chosen, alone: choice };
  if (here.isInternal) return 'own';
  if (all.filter((one) => isLike(one, choice)).length > 1) return 'alike';
  return { ...chosen, among: choice };
}

/** Reads what was remembered. Anything unreadable counts as nothing chosen. */
export function readChosen(kept: string | null): ChosenDisplays {
  try {
    const parsed: unknown = JSON.parse(kept ?? '{}');
    if (typeof parsed !== 'object' || parsed === null) return {};
    const { alone, among } = parsed as Record<string, unknown>;
    return { ...(isChosen(alone) ? { alone } : {}), ...(isChosen(among) ? { among } : {}) };
  } catch {
    return {};
  }
}

function isChosen(kept: unknown): kept is Chosen {
  if (typeof kept !== 'object' || kept === null) return false;
  const { label, width, height } = kept as Record<string, unknown>;
  return typeof label === 'string' && typeof width === 'number' && typeof height === 'number';
}
