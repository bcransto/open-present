/**
 * Matching this Mac's settings with those kept in a second place, such as Google Drive: which way it goes.
 *
 * The set changed last wins, as a whole, by the time kept with each. Those times are each Mac's own clock, so two
 * guards keep a clock that is wrong from making the wrong set win unsaid: what the place holds counts as changed no
 * later than the place, by its own clock, says it was put there; and while this Mac's clock is off from the place's
 * by more than a few minutes, nothing is taken or given. This Mac's own counts as changed no later than now, as
 * nothing is changed in the future: so a time stamped while its clock ran fast, and put right since, cannot win either.
 * Whoever matches says which way it went.
 *
 * Nothing here uses the browser.
 */

import { sameSettings } from '.';
import type { KeptSettings } from '.';

/** How far this Mac's clock may be from the place's before neither set is taken for the newer, in milliseconds. */
export const CLOCK_LEEWAY = 5 * 60_000;

/** One side's settings: all that is kept, and when it was changed, in milliseconds since 1970, if that is known. */
export interface Side {
  kept: KeptSettings;
  changed: number | null;
}

/** What the place holds, with when the place says it was put there, by the place's clock, if it says. */
export interface There extends Side {
  savedAt: number | null;
}

export type Way =
  /** The two hold the same: nothing is to be done. */
  | { way: 'same' }
  /** What the place holds is the newer, and is to be this Mac's, changed when `at` says. */
  | { way: 'take'; at: number | null }
  /** This Mac's are the newer, or the place holds none, and are to be put there, saying they were changed when `at` says. */
  | { way: 'give'; at: number | null }
  /** This Mac's clock is `off` from the place's, in milliseconds, ahead if more than nothing: nothing is to be done. */
  | { way: 'clock'; off: number };

/**
 * Which way matching goes.
 *
 * @param there what the place holds, or null where it holds nothing yet
 * @param clocks the time now by this Mac's clock, and by the place's if it gives it
 */
export function matchWay(here: Side, there: There | null, clocks: { here: number; there: number | null }): Way {
  if (there && sameSettings(here.kept, there.kept)) return { way: 'same' };
  if (clocks.there !== null) {
    const off = clocks.here - clocks.there;
    if (Math.abs(off) > CLOCK_LEEWAY) return { way: 'clock', off };
  }
  const hereAt = here.changed === null ? null : Math.min(here.changed, clocks.here);
  if (!there) return { way: 'give', at: hereAt };
  const thereAt = there.changed === null ? null : Math.min(there.changed, there.savedAt ?? Number.POSITIVE_INFINITY);
  // A side that does not know when it was changed is older than one that does. When neither does, or both say the
  // same moment, what the place holds is taken, so that every Mac comes to the same.
  if (hereAt === null) return { way: 'take', at: thereAt };
  if (thereAt === null || hereAt > thereAt) return { way: 'give', at: hereAt };
  return { way: 'take', at: thereAt };
}
