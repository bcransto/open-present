/**
 * A place other than this Mac where the settings are kept too, so that they outlast the browser being cleared and
 * follow the teacher to another Mac: such as Google Drive, which an add-on offers. The app knows of no one place.
 *
 * What is kept there is a settings file (`file.ts`) that says when its settings were last changed. Matching reads it,
 * and either takes it or puts this Mac's there in its place, by the rule in `match.ts`. A place need not let a file be
 * written on a condition: it says when what it holds has moved on since it was read, and matching then begins again
 * from what it holds then, so that two Macs matching at once both come to the set changed last.
 *
 * Nothing here uses the browser.
 */

import { keptAsRead } from '.';
import type { KeptSettings, Setting } from '.';
import { readSettingsFile, settingsFile } from './file';
import { matchWay, matchingIn } from './match';
import type { Matching, Side, Why } from './match';

/** Why a place did not do what was asked. */
export type Trouble =
  /** This window is not signed in to it, or its sign-in has run out. */
  | { kind: 'signed-out' }
  /** It said no, or could not be reached: `message` says why, in words for the teacher. */
  | { kind: 'failed'; message: string };

/** What a place holds, as read. Each answer also gives the time by the place's own clock, if it gives it. */
export type PlaceRead = (
  | { kind: 'none' }
  /** What this Mac matched with before is in the bin, or is gone or no longer the account's own, and nothing else is kept there. */
  | { kind: 'gone'; why: 'binned' | 'deleted' }
  | {
      kind: 'found';
      text: string;
      /** Where it is, for the next read to look first: a file's ID. */
      where: string;
      /** What tells one saving of it from the next. */
      revision: string;
      /** When the place, by its own clock, says what it holds was put there. */
      savedAt: number | null;
      /** Anything more the place has to say of what it holds, as that it holds others left alone, in a sentence for the teacher. */
      note: string | null;
    }
  | Trouble
) & { now: number | null };

export type PlaceWrite = (
  /** Where it is, and the revision it is, which the next read gives while no one has saved it since. */
  | { kind: 'written'; where: string; revision: string }
  /** What it holds is no longer what was read: another saved it since. Nothing was written over it. */
  | { kind: 'moved-on' }
  | Trouble
) & { now: number | null };

export interface SettingsPlace {
  /** What the place is called, as on the Settings screen: "Google Drive". */
  readonly label: string;
  /** Where in it they are kept, in a sentence for the teacher. */
  readonly about: string;
  /** True while this window can reach the place without sending the page anywhere. */
  signedIn(): boolean;
  /** Signs in, which may send the page away and back. Resolves to false if it cannot be done now. */
  signIn(): Promise<boolean>;
  /** @param where where it was found when last matched, if it was, for it to look first */
  read(where: string | null): Promise<PlaceRead>;
  /**
   * Puts a settings file there: over what was read, unless that has moved on since, or, with nothing read, as a new
   * file, unless one has come since.
   */
  write(text: string, over: { where: string; revision: string } | null): Promise<PlaceWrite>;
}

/** What an add-on that offers a place to keep the settings in tells the app by. */
export interface PlaceOffered {
  /**
   * Says this window has just signed in to the place, so that the settings are matched with it if this Mac keeps them
   * there. Once the add-on is turned off it does nothing.
   *
   * @param byHand whether the teacher asked to match, as the Settings screen's button does before the page goes to sign in
   * @returns what came of it, in words for the teacher, or null if they were not matched
   */
  signedIn(byHand: boolean): Promise<string | null>;
}

/** This Mac's settings, as matching is given them. */
export interface Here {
  readonly kept: KeptSettings;
  readonly changed: number | null;
  /** Makes these all of this Mac's settings, changed when `at` says. */
  take(kept: KeptSettings, at: number | null): void;
}

/** What came of matching. */
export type Matched =
  | {
      kind: 'matched';
      /** Nothing to do; what the place held was taken; this Mac's were put there over it; or in a new file there. */
      way: 'same' | 'took' | 'gave' | 'made';
      /** Why the side whose set both hold now was taken for the newer, as `Why` in `match.ts` says, or null when there was no choosing. */
      why: Exclude<Why, 'none'> | null;
      /** When the settings both sides hold now were changed, if that is known. */
      changed: number | null;
      /** What both sides held once matched, for the next matching to tell which has changed since. */
      base: Matching;
      /** What more the place said of what it holds, in a sentence for the teacher. */
      note: string | null;
      /** What the settings are called that what was taken gave a value they may not have, which are at their defaults. */
      notTaken: string[];
    }
  | Trouble
  /** What was matched with before is in the bin, or gone or no longer the account's own. A new file is made only when the teacher asks. */
  | { kind: 'gone'; why: 'binned' | 'deleted' }
  /** What the place holds is not a settings file this version can read: `refused` says why. It is left as it is. */
  | { kind: 'unreadable'; refused: string }
  /** This Mac's clock is off from the place's by `off` milliseconds, or null when the place gave no time to compare it with. */
  | { kind: 'clock'; off: number | null }
  /** Another Mac or window saved there each time this one went to. */
  | { kind: 'busy' };

/** What came of matching, as this Mac remembered it, or null if any part of it is not what it would be. */
export function matchedIn(remembered: unknown): Matched | null {
  const given = (typeof remembered === 'object' && remembered !== null ? remembered : {}) as Record<string, unknown>;
  const said = (value: unknown): value is string => typeof value === 'string';
  switch (given.kind) {
    case 'matched': {
      const { way, why, changed, note, notTaken } = given;
      const base = matchingIn(given.base);
      if (way !== 'same' && way !== 'took' && way !== 'gave' && way !== 'made') return null;
      if (why !== null && why !== 'changed' && why !== 'later' && why !== 'untimed') return null;
      if ((changed !== null && typeof changed !== 'number') || (note !== null && !said(note)) || !base) return null;
      if (!Array.isArray(notTaken) || !notTaken.every(said)) return null;
      return { kind: 'matched', way, why, changed, base, note, notTaken };
    }
    case 'signed-out':
    case 'busy':
      return { kind: given.kind };
    case 'failed':
      return said(given.message) ? { kind: 'failed', message: given.message } : null;
    case 'gone':
      return given.why === 'binned' || given.why === 'deleted' ? { kind: 'gone', why: given.why } : null;
    case 'unreadable':
      return said(given.refused) ? { kind: 'unreadable', refused: given.refused } : null;
    case 'clock':
      return given.off === null || typeof given.off === 'number' ? { kind: 'clock', off: given.off } : null;
    default:
      return null;
  }
}

/** How many times matching begins again when what the place holds has moved on while it matched. */
const TRIES = 3;

/**
 * Matches this Mac's settings with those kept in a place, once.
 *
 * @param settings the settings in force, by which what is read there is read
 * @param last what was matched the last time, if they were, by which a side that has not changed since gives way
 * @param byHand whether the teacher asked, as only then is a new file made in place of one in the bin or gone
 * @param now this Mac's clock
 */
export async function matchWith(
  place: Pick<SettingsPlace, 'read' | 'write'>,
  here: Here,
  settings: readonly Setting[],
  last: Matching | null,
  byHand: boolean,
  now: () => number = Date.now,
): Promise<Matched> {
  /**
   * What this Mac keeps, read by the rule what the place holds is read by. A value kept here that a setting may no
   * longer have is that setting's default to this Mac, and is compared and given as that: compared as it was kept,
   * it would never be the same as what is read back from the place, and every matching would write it again.
   */
  const held = (): Side => ({ kept: keptAsRead(here.kept, settings).kept, changed: here.changed });
  for (let tried = 0; tried < TRIES; tried += 1) {
    const read = await place.read(last?.where ?? null);
    if (read.kind === 'signed-out' || read.kind === 'failed') return trouble(read);
    if (read.kind === 'gone' && !byHand) return { kind: 'gone', why: read.why };

    if (read.kind !== 'found') {
      const mine = held();
      const way = matchWay(mine, null, null, { here: now(), there: read.now });
      if (way.way === 'clock') return { kind: 'clock', off: way.off };
      const kept = mine.kept;
      const changed = way.way === 'give' ? way.at : here.changed;
      const written = await place.write(settingsFile(kept, changed ?? undefined), null);
      if (written.kind === 'moved-on') continue;
      if (written.kind !== 'written') return trouble(written);
      return { kind: 'matched', way: 'made', why: null, changed, base: { where: written.where, revision: written.revision, kept }, note: null, notTaken: [] };
    }

    const there = readSettingsFile(read.text, settings);
    if ('refused' in there) return { kind: 'unreadable', refused: there.refused };
    // Decided and done with no waiting between, so that a change made here meanwhile is never taken over.
    const mine = held();
    const way = matchWay(
      mine,
      { kept: there.kept, changed: there.changed ?? null, revision: read.revision, savedAt: read.savedAt },
      // What was matched is read by that rule too, as it may have been remembered before a setting lost a value it
      // then had: compared as it was remembered, a Mac that has changed nothing would seem to have, and could win.
      last?.where === read.where ? { ...last, kept: keptAsRead(last.kept, settings).kept } : null,
      { here: now(), there: read.now },
    );
    if (way.way === 'clock') return { kind: 'clock', off: way.off };
    const found = { where: read.where, revision: read.revision, kept: there.kept };
    if (way.way === 'same') return { kind: 'matched', way: 'same', why: null, changed: here.changed, base: found, note: read.note, notTaken: [] };
    if (way.way === 'take') {
      here.take(there.kept, way.at);
      return { kind: 'matched', way: 'took', why: way.why, changed: way.at, base: found, note: read.note, notTaken: there.notTaken.map((setting) => setting.label) };
    }
    const kept = mine.kept;
    const written = await place.write(settingsFile(kept, way.at ?? undefined), { where: read.where, revision: read.revision });
    if (written.kind === 'moved-on') continue;
    if (written.kind !== 'written') return trouble(written);
    return { kind: 'matched', way: 'gave', why: way.why === 'none' ? null : way.why, changed: way.at, base: { where: written.where, revision: written.revision, kept }, note: read.note, notTaken: [] };
  }
  return { kind: 'busy' };
}

/** Why a place did not do what was asked, as it answered, without the time it gave, which is no part of what came of matching. */
function trouble({ now: _, ...why }: Trouble & { now: number | null }): Trouble {
  return why;
}
