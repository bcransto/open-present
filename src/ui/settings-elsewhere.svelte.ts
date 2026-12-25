import { matchWith } from '../settings/place';
import type { KeptSettings, Setting } from '../settings';
import type { Matched, PlaceOffered, SettingsPlace } from '../settings/place';
import { rememberSettingsPlace, settingsPlaceAsLeft, settingsPlaceChangedBy } from '../storage/remembered';
import type { KeptOnThisMac, SettingsPlaceKept } from '../storage/remembered';

/** As much of the window's settings as matching needs: what `Settings` in `settings.svelte.ts` has. */
export interface WindowSettings {
  readonly kept: KeptSettings;
  readonly changedAt: number | null;
  /** False while the window holds settings that this Mac's storage would not take, which are the window's alone. */
  readonly keptOnThisMac: boolean;
  readonly list: readonly Setting[];
  take(kept: KeptSettings, at: number | null): void;
  whenChanged(listener: () => void): () => void;
}

/** Calls `listener` with the key of each change another window makes to the browser's storage, until what it gives back is called. */
export type StorageChanges = (listener: (key: string | null) => void) => () => void;

/** How long after the last change to the settings they are matched, in milliseconds: long enough that a run of clicks is matched once. */
export const MATCH_AFTER = 5000;

/**
 * The settings kept in a second place, as an add-on offers one, while this Mac keeps them there: when they are
 * matched, and what this Mac remembers of it. One place at a time is offered.
 *
 * They are matched only in a window signed in to the place: as the add-on says it has signed in, a few seconds after
 * any change to them in any window, and when the teacher asks. Nothing is put there until the teacher turns it on.
 */
export class SettingsElsewhere {
  readonly #settings: WindowSettings;
  readonly #storage: () => KeptOnThisMac;
  readonly #now: () => number;
  #place = $state.raw<SettingsPlace | null>(null);
  #kept = $state.raw<SettingsPlaceKept | null>(null);
  /** True when this window holds what this Mac's storage would not take of it: turned on, or off, here alone. */
  #unkept = $state(false);
  #matching = $state(false);
  #signedIn = $state(false);
  /** What turning it off came to, in words, until it is turned on again. */
  #turnedOff = $state(false);
  /** True once this window found it off in this Mac's storage while it held it on, until it is turned on again. */
  #foundOff = $state(false);
  /** Set when the settings change while they are matched, so that they are matched again after. */
  #again = false;
  /** True while what the place holds is being taken, which is no change to match. */
  #taking = false;
  #timer: ReturnType<typeof setTimeout> | null = null;
  #running: Promise<Matched | null> | null = null;
  /** Made anew each time it is turned on or off here, or the place is taken away, so that a matching under way then knows it is over. */
  #since = {};

  /**
   * @param storage gives the browser's local storage: `() => localStorage`
   * @param now this Mac's clock
   */
  constructor(settings: WindowSettings, storage: () => KeptOnThisMac, now: () => number = Date.now) {
    this.#settings = settings;
    this.#storage = storage;
    this.#now = now;
    this.#kept = settingsPlaceAsLeft(storage);
  }

  /**
   * Follows the changes to the settings, to match them a few seconds after, and what other windows remember of the
   * place, so that each says the same of it.
   *
   * @param changes the changes other windows make to the browser's storage
   * @returns stops following them
   */
  follow(changes: StorageChanges): () => void {
    const stopChanges = this.#settings.whenChanged(() => this.#changed());
    const stopStorage = changes((key) => {
      if (settingsPlaceChangedBy(key) && !this.#unkept) this.#kept = settingsPlaceAsLeft(this.#storage);
    });
    return () => {
      stopChanges();
      stopStorage();
      this.#stopTimer();
    };
  }

  /**
   * Offers a place to keep the settings in, as an add-on does while it is on. A second while one is offered is a
   * fault in whatever offered it, and is thrown.
   *
   * @returns what the add-on tells the app by, and what takes the place away again
   */
  offer(place: SettingsPlace): { offered: PlaceOffered; remove: () => void } {
    if (this.#place) throw new Error(`A place to keep the settings in is offered already: ${this.#place.label}.`);
    this.#place = place;
    this.#signedIn = place.signedIn();
    const offered: PlaceOffered = {
      signedIn: async (byHand) => {
        if (this.#place !== place) return null;
        this.#signedIn = place.signedIn();
        if (!this.on) return null;
        const matched = await this.#match(byHand);
        return matched && this.said(matched);
      },
    };
    // A window signed in already, as one reloaded, matches as it opens.
    if (this.on && this.#signedIn) void this.#match(false);
    return {
      offered,
      remove: () => {
        if (this.#place !== place) return;
        this.#place = null;
        this.#since = {};
        this.#stopTimer();
      },
    };
  }

  /** The place offered, while one is. */
  get place(): SettingsPlace | null {
    return this.#place;
  }

  /** True while this Mac keeps its settings in a second place too. */
  get on(): boolean {
    return this.#kept !== null;
  }

  get signedIn(): boolean {
    return this.#signedIn;
  }

  get matching(): boolean {
    return this.#matching;
  }

  /** True when this window holds that this Mac keeps them there, or not, which the browser's storage would not take. */
  get keptOnThisMac(): boolean {
    return !this.#unkept;
  }

  /** True once it was turned off here, until it is turned on again. */
  get turnedOff(): boolean {
    return this.#turnedOff;
  }

  /** True once it was found off on this Mac, turned off in another window or the browser's data cleared, until it is turned on again. */
  get foundOff(): boolean {
    return this.#foundOff;
  }

  /** How the last matching went, in words, or null if they have not been matched. */
  get last(): string | null {
    return this.#kept?.last ? this.said(this.#kept.last.matched, this.#kept.last.at) : null;
  }

  /** Turns it on for this Mac, and matches at once, signing in first if need be. Nothing is put there before. */
  async turnOn(): Promise<void> {
    if (!this.#place || this.on) return;
    this.#turnedOff = false;
    this.#foundOff = false;
    this.#since = {};
    this.#remember({ base: null, last: null });
    await this.matchByHand();
  }

  /** Turns it off for this Mac. What is kept there is left as it is, for any other Mac that matches with it. */
  turnOff(): void {
    if (!this.on) return;
    this.#stopTimer();
    this.#since = {};
    this.#turnedOff = true;
    this.#remember(null);
  }

  /** Matches now, as the teacher asks, signing in to the place first if this window is not, which may send the page away. */
  async matchByHand(): Promise<void> {
    this.#reread();
    const place = this.#place;
    if (!place || !this.on) return;
    this.#signedIn = place.signedIn();
    if (!this.#signedIn) {
      await place.signIn();
      return;
    }
    await this.#match(true);
  }

  /**
   * What came of matching, in words for the teacher.
   *
   * @param at when it was matched, by this Mac's clock
   */
  said(matched: Matched, at = this.#now()): string {
    return matchedSaid(matched, this.#place?.label ?? 'the other place', at, this.#now());
  }

  #changed(): void {
    if (this.#taking) return;
    if (this.#matching) {
      this.#again = true;
      return;
    }
    if (!this.#place || !this.on || !this.#place.signedIn()) return;
    this.#stopTimer();
    this.#timer = setTimeout(() => {
      this.#timer = null;
      void this.#match(false);
    }, MATCH_AFTER);
  }

  /** Matches, once any matching already under way in this window is over, so that there is never more than one at a time. */
  async #match(byHand: boolean): Promise<Matched | null> {
    while (this.#running) await this.#running;
    this.#reread();
    // Turned off, or taken away, while another matching was under way.
    const place = this.#place;
    if (!place || !this.on) return null;
    const running = this.#matchOnce(place, byHand);
    this.#running = running;
    try {
      return await running;
    } finally {
      this.#running = null;
    }
  }

  /** @returns what came of it, or null if it was turned off, or the place taken away, before it was over */
  async #matchOnce(place: SettingsPlace, byHand: boolean): Promise<Matched | null> {
    const settings = this.#settings;
    this.#stopTimer();
    this.#matching = true;
    this.#again = false;
    const since = this.#since;
    // Once over, nothing more is taken from the place or begun there: a writing already sent may still arrive.
    const over = (): boolean => {
      this.#reread();
      return this.#since !== since || this.#place !== place || !this.on;
    };
    const take = (kept: KeptSettings, at: number | null): void => {
      if (over()) return;
      this.#taking = true;
      try {
        this.#settings.take(kept, at);
      } finally {
        this.#taking = false;
      }
    };
    let matched: Matched;
    try {
      matched = await matchWith(
        {
          read: (where) => place.read(where),
          write: async (text, on) => (over() ? { kind: 'failed', message: 'It was turned off.', now: null } : place.write(text, on)),
        },
        // Read as matching goes, so that a change made here while it waits on the place is what it decides on.
        {
          get kept() {
            return settings.kept;
          },
          get changed() {
            return settings.changedAt;
          },
          take,
        },
        this.#settings.list,
        this.#kept?.base ?? null,
        byHand,
        this.#now,
      );
    } catch (error) {
      // A fault in the place, which is the add-on's: told as a failure the place answers with is, and the app goes on.
      console.error(error);
      matched = { kind: 'failed', message: 'Something went wrong in the add-on.' };
    } finally {
      this.#matching = false;
    }
    this.#signedIn = place.signedIn();
    // Turned off, or taken away, while it matched: nothing more is remembered of it, or said.
    if (over()) return null;
    // What was matched is remembered only as far as this Mac keeps it: a set held in this window alone is gone once it
    // closes, and the next matching must not take this Mac's for unchanged since. Without it, the times decide.
    const base = matched.kind !== 'matched' ? this.#kept!.base : settings.keptOnThisMac ? matched.base : null;
    this.#remember({ base, last: { at: this.#now(), matched } });
    // Changed while they were matched: matched again, a few seconds after.
    if (this.#again) {
      this.#again = false;
      this.#changed();
    }
    return matched;
  }

  /**
   * Reads again from this Mac's storage whether it keeps them in the place, and what was last matched, as the browser
   * may have cleared it with no word to this window: cleared, it is off, and what this window remembers of the last
   * matching is no longer this Mac's to go by. What this window holds that the storage would not take it goes on holding.
   */
  #reread(): void {
    if (this.#unkept) return;
    const was = this.on;
    this.#kept = settingsPlaceAsLeft(this.#storage);
    if (was && !this.on) this.#foundOff = true;
  }

  #remember(kept: SettingsPlaceKept | null): void {
    this.#kept = kept;
    this.#unkept = !rememberSettingsPlace(kept, this.#storage);
  }

  #stopTimer(): void {
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.#timer = null;
  }
}

/**
 * What came of matching with a place, in words for the teacher.
 *
 * @param label what the place is called
 * @param at when it was matched, by this Mac's clock
 * @param now the time now, by which a time today is said without its day
 */
export function matchedSaid(matched: Matched, label: string, at: number, now: number): string {
  const when = timeSaid(at, now);
  switch (matched.kind) {
    case 'matched': {
      const changed = matched.changed === null ? '' : `, changed ${timeSaid(matched.changed, now)},`;
      const how = {
        same: `the settings here and in ${label} were the same.`,
        took: {
          later: `the settings in ${label}${changed} were the newer, and are this Mac’s now`,
          changed: `only the settings in ${label}${changed} had changed since they were last matched, and are this Mac’s now`,
          untimed: `this Mac’s settings say nothing of when they were changed, so those in ${label}${changed} are this Mac’s now`,
        },
        gave: {
          later: `this Mac’s settings${changed} were the newer, and are in ${label} now.`,
          changed: `only this Mac’s settings${changed} had changed since they were last matched, and are in ${label} now.`,
          untimed: `the settings in ${label} say nothing of when they were changed, so this Mac’s${changed} are there now.`,
        },
        made: `${label} had none, so this Mac’s are there now.`,
      }[matched.way];
      const said = typeof how === 'string' ? how : how[matched.why ?? 'later'];
      const notTaken =
        matched.way !== 'took'
          ? ''
          : matched.notTaken.length === 0
            ? '.'
            : `, but for ${matched.notTaken.join(', ')}, which they give ${matched.notTaken.length === 1 ? 'a value it cannot have: that is back to its default' : 'values they cannot have: those are back to their defaults'}.`;
      return `Matched with ${label} ${when}: ${said}${notTaken}${matched.note === null ? '' : ` ${matched.note}`}`;
    }
    case 'signed-out':
      return `Not matched ${when}: the sign-in had run out. Sign In and Match Now matches them.`;
    case 'failed':
      return `Not matched with ${label} ${when}: ${matched.message} Nothing here was changed, and they are matched the next time.`;
    case 'gone':
      return matched.why === 'binned'
        ? `Not matched ${when}: the settings file in ${label} is in its trash. Take it out of the trash, or Match Now makes a new one.`
        : `Not matched ${when}: the settings file is no longer in ${label}, or is no longer this account’s own there. Match Now makes a new one.`;
    case 'unreadable':
      return `Not matched ${when}: the settings file in ${label} could not be read. ${matched.refused} It is left as it is, and nothing here was changed.`;
    case 'clock': {
      if (matched.off === null)
        return `Not matched ${when}: ${label} did not say the time by its clock, so this Mac’s could not be compared with it, and which settings are the newer cannot be told. Nothing here or there was changed.`;
      const minutes = Math.round(Math.abs(matched.off) / 60_000);
      const by = minutes < 120 ? `${minutes} minutes` : `${Math.round(minutes / 60)} hours`;
      return `Not matched ${when}: this Mac’s clock is ${by} ${matched.off > 0 ? 'ahead of' : 'behind'} ${label}’s, so which settings are the newer cannot be told. Set the time in System Settings, under General > Date & Time.`;
    }
    case 'busy':
      return `Not matched ${when}: another Mac or window was saving them in ${label} each time. They are matched the next time.`;
  }
}

/** A time, as "at 10:02", or "at 10:02 on 23 December" if it is not today. */
function timeSaid(at: number, now: number): string {
  const date = new Date(at);
  const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const today = new Date(now).toDateString() === date.toDateString();
  return today ? `at ${time}` : `at ${time} on ${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: date.getFullYear() === new Date(now).getFullYear() ? undefined : 'numeric' })}`;
}
