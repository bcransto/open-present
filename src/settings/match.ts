/**
 * Matching this Mac's settings with those kept in a second place, such as Google Drive: which way it goes.
 *
 * The set changed last wins, as a whole. What is known for certain is asked first: this Mac remembers what both sides
 * held when they were last matched, and the place's revision of it then. If only one side has changed since, that
 * side's is the newer, whatever any clock says. Only when both have changed since, or this Mac has never matched with
 * what the place holds, are the times kept with each set compared.
 *
 * Those times are each Mac's own clock, so three guards keep a clock that is wrong from making the wrong set win
 * unsaid: this Mac's counts as changed no later than now, as nothing is changed in the future; what the place holds
 * counts as changed no later than the place, by its own clock, says it was put there; and while this Mac's clock is
 * off from the place's by more than a few minutes, or the place gives no time to tell by, nothing is taken or given by
 * the times, and what this Mac puts there says nothing of when it was changed. A side that says nothing of when it was
 * changed is the older, with no clock asked.
 * Whoever matches says which way it went, and why.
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

/** What the place holds, with its revision, and when the place says it was put there, by the place's clock, if it says. */
export interface There extends Side {
  revision: string;
  savedAt: number | null;
}

/** What both sides held when they were last matched: the place's file, its revision then, and the settings. */
export interface Matching {
  where: string;
  revision: string;
  kept: KeptSettings;
}

/** What was last matched, as this Mac remembered it, or null if any part of it is not what it would be. */
export function matchingIn(remembered: unknown): Matching | null {
  const { where, revision, kept } = (typeof remembered === 'object' && remembered !== null ? remembered : {}) as Record<string, unknown>;
  if (typeof where !== 'string' || typeof revision !== 'string') return null;
  if (typeof kept !== 'object' || kept === null || Array.isArray(kept)) return null;
  return { where, revision, kept: kept as KeptSettings };
}

/**
 * Why one side's settings were taken for the newer.
 *
 * - `changed`: only that side changed since they were last matched, so no clock was asked.
 * - `later`: both changed since, or they were never matched, and that side's time is the later.
 * - `untimed`: the other side says nothing of when it was changed, and so counts as the older.
 * - `none`: the place holds nothing yet.
 */
export type Why = 'changed' | 'later' | 'untimed' | 'none';

export type Way =
  /** The two hold the same: nothing is to be done. */
  | { way: 'same' }
  /** What the place holds is the newer, and is to be this Mac's, changed when `at` says. */
  | { way: 'take'; at: number | null; why: Exclude<Why, 'none'> }
  /**
   * This Mac's are the newer, or the place holds none, and are to be put there, saying they were changed when `at`
   * says: null when that is not known, or this Mac's clock is not to be trusted with it.
   */
  | { way: 'give'; at: number | null; why: Why }
  /**
   * The times had to be compared, and this Mac's clock is `off` from the place's, in milliseconds, ahead if more than
   * nothing, or null when the place gave no time to compare it with: nothing is to be done.
   */
  | { way: 'clock'; off: number | null };

/**
 * Which way matching goes.
 *
 * @param there what the place holds, or null where it holds nothing yet
 * @param last what both held when they were last matched, if this Mac remembers it
 * @param clocks the time now by this Mac's clock, and by the place's if it gives it
 */
export function matchWay(here: Side, there: There | null, last: Matching | null, clocks: { here: number; there: number | null }): Way {
  const hereAt = here.changed === null ? null : Math.min(here.changed, clocks.here);
  const off = clocks.there === null ? null : clocks.here - clocks.there;
  const offTooFar = off !== null && Math.abs(off) > CLOCK_LEEWAY;
  // What this Mac gives carries its time only when its clock agrees with the place's, so that no other Mac ever
  // compares with a time from a clock that is off, or could not be checked: without one, it counts as the older.
  const givenAt = off === null || offTooFar ? null : hereAt;
  if (there && sameSettings(here.kept, there.kept)) return { way: 'same' };
  if (there && last && there.revision === last.revision) return { way: 'give', at: givenAt, why: 'changed' };
  const thereAt = there && there.changed !== null ? Math.min(there.changed, there.savedAt ?? Number.POSITIVE_INFINITY) : null;
  if (there && last && sameSettings(here.kept, last.kept)) return { way: 'take', at: thereAt, why: 'changed' };

  if (!there) return offTooFar ? { way: 'clock', off } : { way: 'give', at: givenAt, why: 'none' };
  // Both changed since, or never matched. A side that does not know when it was changed is older than one that does,
  // with no clock asked; when neither does, what the place holds is taken, so that every Mac comes to the same.
  if (hereAt === null) return { way: 'take', at: thereAt, why: 'untimed' };
  if (thereAt === null) return { way: 'give', at: givenAt, why: 'untimed' };
  // Only the times can say, and only if the clocks can be trusted.
  if (off === null || offTooFar) return { way: 'clock', off };
  // Both saying the same moment, what the place holds is taken, so that every Mac comes to the same.
  return hereAt > thereAt ? { way: 'give', at: hereAt, why: 'later' } : { way: 'take', at: thereAt, why: 'later' };
}
