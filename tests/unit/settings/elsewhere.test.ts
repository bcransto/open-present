import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CORE_SETTINGS, ERASER_SIZE, NEW_TEXT_BOX_WIDTH } from '../../../src/settings/core';
import { settingsFile } from '../../../src/settings/file';
import type { PlaceRead, PlaceWrite, SettingsPlace } from '../../../src/settings/place';
import type { KeptOnThisMac } from '../../../src/storage/remembered';
import type { KeptSettings, Setting, SettingValue } from '../../../src/settings';
import { withSetting } from '../../../src/settings';
import { MATCH_AFTER, SettingsElsewhere, matchedSaid } from '../../../src/ui/settings-elsewhere.svelte';
import type { StorageChanges, WindowSettings } from '../../../src/ui/settings-elsewhere.svelte';

/** A time on this Mac's clock, as the screen says it. */
const at = (time: string): number => new Date(time).getTime();

function storage(held: Record<string, string> = {}): KeptOnThisMac & { held: Record<string, string> } {
  return { held, getItem: (key) => held[key] ?? null, setItem: (key, value) => void (held[key] = value), removeItem: (key) => void delete held[key] };
}

/** A place holding one file, or none, which writes down what it was asked and can be signed in to or not. */
class Place implements SettingsPlace {
  readonly label = 'Google Drive';
  readonly about = 'in a file.';
  text: string | null = null;
  revision = 0;
  in = true;
  signIns = 0;
  readonly asked: string[] = [];
  signedIn = () => this.in;
  signIn = async () => {
    this.signIns += 1;
    return true;
  };
  async read(): Promise<PlaceRead> {
    this.asked.push('read');
    if (!this.in) return { kind: 'signed-out', now: null };
    return this.text === null ? { kind: 'none', now: Date.now() } : { kind: 'found', text: this.text, where: 'file-1', revision: String(this.revision), savedAt: null, note: null, now: Date.now() };
  }
  async write(text: string, over: { where: string; revision: string } | null): Promise<PlaceWrite> {
    this.asked.push('write');
    // Another saved it since it was read, or made it since nothing was.
    if (over ? over.revision !== String(this.revision) : this.text !== null) return { kind: 'moved-on', now: Date.now() };
    this.text = text;
    this.revision += 1;
    return { kind: 'written', where: 'file-1', revision: String(this.revision), now: Date.now() };
  }
}

/** A window's settings, as `Settings` holds them, without the browser: a change made here is told, and keeps its time. */
class Settings implements WindowSettings {
  readonly list = CORE_SETTINGS;
  kept: KeptSettings;
  changedAt: number | null;
  keptOnThisMac = true;
  readonly #listeners = new Set<() => void>();
  constructor(kept: KeptSettings = {}, changedAt: number | null = null) {
    this.kept = kept;
    this.changedAt = changedAt;
  }
  set<V extends SettingValue>(setting: Setting<V>, value: V): void {
    this.take(withSetting(this.kept, setting, value)!, Date.now());
  }
  take(kept: KeptSettings, at: number | null): void {
    this.kept = kept;
    this.changedAt = at;
    for (const listener of this.#listeners) listener();
  }
  whenChanged(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }
}

/** A Mac whose windows keep their settings in one store, as `Settings` keeps them in the browser's storage. */
class Mac {
  kept: KeptSettings = {};
  changedAt: number | null = null;
  readonly windows = new Set<MacWindow>();
}

/**
 * A window of a `Mac`, as `Settings` is: a change is made to what the Mac keeps now, and the other windows are told of
 * it a moment after, as the browser tells them.
 */
class MacWindow implements WindowSettings {
  readonly list = CORE_SETTINGS;
  readonly keptOnThisMac = true;
  kept: KeptSettings;
  changedAt: number | null;
  readonly #listeners = new Set<() => void>();
  constructor(readonly mac: Mac) {
    this.kept = mac.kept;
    this.changedAt = mac.changedAt;
    mac.windows.add(this);
  }
  set<V extends SettingValue>(setting: Setting<V>, value: V): void {
    this.take(withSetting(this.mac.kept, setting, value)!, Date.now());
  }
  take(kept: KeptSettings, at: number | null): void {
    this.mac.kept = kept;
    this.mac.changedAt = at;
    this.#hold();
    for (const other of this.mac.windows) if (other !== this) setTimeout(() => other.#hold(), 0);
  }
  whenChanged(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }
  #hold(): void {
    this.kept = this.mac.kept;
    this.changedAt = this.mac.changedAt;
    for (const listener of this.#listeners) listener();
  }
}

/** No other window changes anything. */
const noChanges: StorageChanges = () => () => {};

let kept: ReturnType<typeof storage>;
let settings: Settings;
let elsewhere: SettingsElsewhere;
let place: Place;
let stop: () => void;

beforeEach(() => {
  vi.useFakeTimers({ now: at('2026-12-23T12:00:00') });
  kept = storage();
  settings = new Settings();
  elsewhere = new SettingsElsewhere(settings, () => kept);
  stop = elsewhere.follow(noChanges);
  place = new Place();
});

afterEach(() => {
  stop();
  vi.useRealTimers();
});

describe('settings kept in a second place', () => {
  it('are not, and nothing is put there or read, until the teacher turns it on', async () => {
    const { offered } = elsewhere.offer(place);
    settings.set(ERASER_SIZE, 24);
    await vi.advanceTimersByTimeAsync(MATCH_AFTER * 2);
    expect(await offered.signedIn(false)).toBeNull();
    expect(place.asked).toEqual([]);
    expect(elsewhere.on).toBe(false);
  });

  it('are put there when it is turned on, which this Mac remembers', async () => {
    elsewhere.offer(place);
    settings.set(ERASER_SIZE, 24);
    await elsewhere.turnOn();
    expect(JSON.parse(place.text!)).toMatchObject({ settings: { 'eraser.size': 24 } });
    expect(JSON.parse(kept.held['openpresent.settingsPlace']!)).toMatchObject({ base: { where: 'file-1', revision: '1', kept: { 'eraser.size': 24 } }, last: { matched: { kind: 'matched', way: 'made' } } });
    expect(elsewhere.last).toBe('Matched with Google Drive at 12:00: Google Drive had none, so this Mac’s are there now.');
  });

  it('turned on in a window not signed in, sign in first, and are matched once the add-on says it has', async () => {
    place.in = false;
    const { offered } = elsewhere.offer(place);
    await elsewhere.turnOn();
    expect(place.signIns).toBe(1);
    expect(place.asked).toEqual([]);
    place.in = true;
    expect(await offered.signedIn(true)).toBe('Matched with Google Drive at 12:00: Google Drive had none, so this Mac’s are there now.');
  });

  it('are matched a few seconds after the last of a run of changes, once', async () => {
    elsewhere.offer(place);
    await elsewhere.turnOn();
    place.asked.length = 0;
    settings.set(ERASER_SIZE, 24);
    await vi.advanceTimersByTimeAsync(MATCH_AFTER - 100);
    settings.set(NEW_TEXT_BOX_WIDTH, 1);
    await vi.advanceTimersByTimeAsync(MATCH_AFTER - 100);
    expect(place.asked).toEqual([]);
    await vi.advanceTimersByTimeAsync(200);
    expect(place.asked).toEqual(['read', 'write']);
    expect(JSON.parse(place.text!)).toMatchObject({ settings: { 'eraser.size': 24, 'text.newBoxWidth': 1 } });
  });

  it('are not matched after a change in a window not signed in, which matches them once it is', async () => {
    const { offered } = elsewhere.offer(place);
    await elsewhere.turnOn();
    place.in = false;
    place.asked.length = 0;
    settings.set(ERASER_SIZE, 24);
    await vi.advanceTimersByTimeAsync(MATCH_AFTER * 2);
    expect(place.asked).toEqual([]);
    place.in = true;
    await offered.signedIn(false);
    expect(JSON.parse(place.text!)).toMatchObject({ settings: { 'eraser.size': 24 } });
  });

  it('take what is there, changed later on another Mac, with no matching again for that', async () => {
    place.text = settingsFile({ 'text.newBoxWidth': 1 }, at('2026-12-23T11:00:00'));
    const fresh = new Settings({ 'eraser.size': 24 }, at('2026-12-23T10:00:00'));
    const other = new SettingsElsewhere(fresh, () => kept);
    const stopOther = other.follow(noChanges);
    other.offer(place);
    await other.turnOn();
    expect(fresh.kept).toEqual({ 'text.newBoxWidth': 1 });
    expect(fresh.changedAt).toBe(at('2026-12-23T11:00:00'));
    expect(other.last).toBe('Matched with Google Drive at 12:00: the settings in Google Drive, changed at 11:00, were the newer, and are this Mac’s now.');
    await vi.advanceTimersByTimeAsync(MATCH_AFTER * 2);
    expect(place.asked).toEqual(['read']);
    stopOther();
  });

  it('take what another Mac put there since they were last matched, when nothing here has changed since, whatever this Mac’s time says', async () => {
    elsewhere.offer(place);
    // Changed here while this Mac's clock ran an hour fast, and put right since.
    settings.take({ 'eraser.size': 24 }, at('2026-12-23T13:00:00'));
    await elsewhere.turnOn();
    place.text = settingsFile({ 'text.newBoxWidth': 1 }, at('2026-12-23T11:30:00'));
    place.revision += 1;
    await elsewhere.matchByHand();
    expect(settings.kept).toEqual({ 'text.newBoxWidth': 1 });
  });

  it('changed while they are written, are written again a few seconds after, the change in Drive too', async () => {
    elsewhere.offer(place);
    await elsewhere.turnOn();
    const write = place.write.bind(place);
    let answer = (): void => {};
    place.write = (text, over) => new Promise((resolve) => void (answer = () => void write(text, over).then(resolve)));
    settings.set(ERASER_SIZE, 24);
    await vi.advanceTimersByTimeAsync(MATCH_AFTER);
    // Changed again while the first set is on its way.
    settings.set(NEW_TEXT_BOX_WIDTH, 1);
    place.write = write;
    answer();
    await vi.advanceTimersByTimeAsync(0);
    expect(JSON.parse(kept.held['openpresent.settingsPlace']!).base.kept).toEqual({ 'eraser.size': 24 });
    place.asked.length = 0;
    await vi.advanceTimersByTimeAsync(MATCH_AFTER);
    expect(place.asked).toEqual(['read', 'write']);
    expect(JSON.parse(place.text!)).toMatchObject({ settings: { 'eraser.size': 24, 'text.newBoxWidth': 1 } });
  });

  it('not matched, go on remembering what was matched before', async () => {
    elsewhere.offer(place);
    await elsewhere.turnOn();
    const before = JSON.parse(kept.held['openpresent.settingsPlace']!).base;
    place.read = async () => ({ kind: 'failed', message: 'Google Drive could not be reached.', now: null });
    await elsewhere.matchByHand();
    expect(JSON.parse(kept.held['openpresent.settingsPlace']!)).toMatchObject({ base: before, last: { matched: { kind: 'failed' } } });
  });

  it('matched by two windows of this Mac at once, come to one set, the one changed last, which both hold and remember as matched', async () => {
    const mac = new Mac();
    const first = new MacWindow(mac);
    const second = new MacWindow(mac);
    const one = new SettingsElsewhere(first, () => kept);
    const other = new SettingsElsewhere(second, () => kept);
    const stops = [one.follow(noChanges), other.follow(noChanges)];
    one.offer(place);
    other.offer(place);
    await one.turnOn();
    first.set(ERASER_SIZE, 24);
    await vi.advanceTimersByTimeAsync(1000);
    // Made in the second window on what this Mac keeps, before the browser has told the first of either.
    second.set(NEW_TEXT_BOX_WIDTH, 1);
    place.asked.length = 0;
    await Promise.all([one.matchByHand(), other.matchByHand()]);
    // Both read the same; the first window writes its set, and the second, finding it moved on, reads again and,
    // its set changed later, writes it over.
    expect(place.asked).toEqual(['read', 'read', 'write', 'write', 'read', 'write']);
    const both = { 'eraser.size': 24, 'text.newBoxWidth': 1 };
    expect(JSON.parse(place.text!).settings).toEqual(both);
    // Told by the browser, and matched again a few seconds after: nothing more is written.
    place.asked.length = 0;
    await vi.advanceTimersByTimeAsync(MATCH_AFTER * 2);
    expect(first.kept).toEqual(both);
    expect(second.kept).toEqual(both);
    expect(place.asked.filter((asked) => asked === 'write')).toEqual([]);
    await one.matchByHand();
    expect(one.last).toContain('were the same');
    expect(JSON.parse(kept.held['openpresent.settingsPlace']!).base).toMatchObject({ revision: String(place.revision), kept: both });
    for (const stop of stops) stop();
  });

  it('are matched as the place is offered in a window signed in already, as one reloaded', async () => {
    kept.held['openpresent.settingsPlace'] = JSON.stringify({ base: null, last: null });
    const reloaded = new SettingsElsewhere(settings, () => kept);
    reloaded.offer(place);
    await vi.advanceTimersByTimeAsync(0);
    expect(place.asked).toEqual(['read', 'write']);
  });

  it('turned off are no longer matched, and what is there is left as it is', async () => {
    elsewhere.offer(place);
    await elsewhere.turnOn();
    const there = place.text;
    elsewhere.turnOff();
    expect(kept.held['openpresent.settingsPlace']).toBeUndefined();
    expect(elsewhere.turnedOff).toBe(true);
    settings.set(ERASER_SIZE, 24);
    await vi.advanceTimersByTimeAsync(MATCH_AFTER * 2);
    expect(place.text).toBe(there);
  });

  it('turned off, or taken away, while they are matched, take nothing and write nothing after', async () => {
    for (const stopping of ['turned off', 'taken away'] as const) {
      const fresh = new Settings({ 'eraser.size': 24 }, at('2026-12-23T10:00:00'));
      const store = storage();
      const held = new SettingsElsewhere(fresh, () => store);
      const there = new Place();
      const { remove } = held.offer(there);
      await held.turnOn();
      const read = there.read.bind(there);
      let answer = (): void => {};
      there.read = () => new Promise((resolve) => void (answer = () => void read().then(resolve)));
      // Newer there, so it would be taken; and changed here after, so it would be written.
      there.text = settingsFile({ 'text.newBoxWidth': 1 }, at('2026-12-23T11:00:00'));
      there.revision += 1;
      const matching = held.matchByHand();
      await vi.advanceTimersByTimeAsync(0);
      if (stopping === 'turned off') held.turnOff();
      else remove();
      there.asked.length = 0;
      answer();
      await matching;
      expect(fresh.kept, stopping).toEqual({ 'eraser.size': 24 });
      expect(there.asked, stopping).toEqual(['read']);
    }
  });

  it('turned off while they are matched and on again at once, take nothing from the first matching, which the second does over', async () => {
    elsewhere.offer(place);
    await elsewhere.turnOn();
    const read = place.read.bind(place);
    let answer = (): void => {};
    place.read = () => new Promise((resolve) => void (answer = () => void read().then(resolve)));
    place.text = settingsFile({ 'text.newBoxWidth': 1 }, at('2026-12-23T11:00:00'));
    place.revision += 1;
    const matching = elsewhere.matchByHand();
    await vi.advanceTimersByTimeAsync(0);
    elsewhere.turnOff();
    let taken: KeptSettings | null = null;
    const again = elsewhere.turnOn();
    place.read = async () => {
      taken = settings.kept;
      return read();
    };
    answer();
    await matching;
    await again;
    // The second began from this Mac's settings as they were, untouched by the first.
    expect(taken).toEqual({});
    expect(settings.kept).toEqual({ 'text.newBoxWidth': 1 });
  });

  it('are no longer matched once the browser’s storage is cleared under the window, which is not told of it', async () => {
    elsewhere.offer(place);
    await elsewhere.turnOn();
    place.asked.length = 0;
    for (const key of Object.keys(kept.held)) delete kept.held[key];
    // Made on what the storage holds now, nothing, as Settings makes a change: one setting alone.
    settings.take({ 'eraser.size': 24 }, Date.now());
    await vi.advanceTimersByTimeAsync(MATCH_AFTER * 2);
    await elsewhere.matchByHand();
    expect(place.asked).toEqual([]);
    expect(elsewhere.on).toBe(false);
  });

  it('asked to match once the browser’s storage was cleared under the window, say they are off, and go to no sign-in', async () => {
    elsewhere.offer(place);
    await elsewhere.turnOn();
    place.in = false;
    place.asked.length = 0;
    for (const key of Object.keys(kept.held)) delete kept.held[key];
    await elsewhere.matchByHand();
    expect(place.signIns).toBe(0);
    expect(place.asked).toEqual([]);
    expect(elsewhere.on).toBe(false);
    expect(elsewhere.foundOff).toBe(true);
    await elsewhere.turnOn();
    expect(elsewhere.foundOff).toBe(false);
  });

  it('with the browser’s storage cleared while they are matched, remember nothing of it, and are off', async () => {
    elsewhere.offer(place);
    await elsewhere.turnOn();
    const read = place.read.bind(place);
    let answer = (): void => {};
    place.read = () => new Promise((resolve) => void (answer = () => void read().then(resolve)));
    const matching = elsewhere.matchByHand();
    await vi.advanceTimersByTimeAsync(0);
    for (const key of Object.keys(kept.held)) delete kept.held[key];
    answer();
    await matching;
    expect(kept.held).toEqual({});
    expect(elsewhere.on).toBe(false);
  });

  it('are no longer matched once the place is taken away, as when its add-on is turned off', async () => {
    const { offered, remove } = elsewhere.offer(place);
    await elsewhere.turnOn();
    remove();
    place.asked.length = 0;
    settings.set(ERASER_SIZE, 24);
    await vi.advanceTimersByTimeAsync(MATCH_AFTER * 2);
    expect(await offered.signedIn(true)).toBeNull();
    expect(place.asked).toEqual([]);
    expect(elsewhere.place).toBeNull();
    // Still on for this Mac, for when the add-on is on again.
    expect(elsewhere.on).toBe(true);
  });

  it('are offered in one place at a time', () => {
    elsewhere.offer(place);
    expect(() => elsewhere.offer(new Place())).toThrow('A place to keep the settings in is offered already: Google Drive.');
  });

  it('say so when this Mac’s storage would not keep that they are kept there', async () => {
    const refusing: KeptOnThisMac = { ...storage(), setItem: () => { throw new DOMException('Full.', 'QuotaExceededError'); } };
    const held = new SettingsElsewhere(new Settings(), () => refusing);
    held.offer(place);
    await held.turnOn();
    expect(held.on).toBe(true);
    expect(held.keptOnThisMac).toBe(false);
  });

  it('say what went wrong when the place did, and leave this Mac’s settings as they were', async () => {
    elsewhere.offer(place);
    await elsewhere.turnOn();
    place.read = async () => { throw new Error('A fault in the add-on.'); };
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await elsewhere.matchByHand();
    expect(elsewhere.last).toBe('Not matched with Google Drive at 12:00: Something went wrong in the add-on. Nothing here was changed, and they are matched the next time.');
    expect(error).toHaveBeenCalled();
  });
});

describe('what came of matching, in words', () => {
  const NOW = new Date(2026, 11, 23, 12, 0).getTime();
  const today = new Date(2026, 11, 23, 10, 2).getTime();
  const before = new Date(2026, 11, 20, 9, 5).getTime();
  const said = (matched: Parameters<typeof matchedSaid>[0]) => matchedSaid(matched, 'Google Drive', today, NOW);
  const matched = { kind: 'matched' as const, why: 'later' as const, changed: before, base: { where: 'f', revision: 'r', kept: {} }, note: null, notTaken: [] as string[] };

  it('says which way it went, and when each was changed', () => {
    expect(said({ ...matched, way: 'same' })).toBe('Matched with Google Drive at 10:02: the settings here and in Google Drive were the same.');
    expect(said({ ...matched, way: 'took' })).toBe('Matched with Google Drive at 10:02: the settings in Google Drive, changed at 09:05 on 20 December, were the newer, and are this Mac’s now.');
    expect(said({ ...matched, way: 'gave' })).toBe('Matched with Google Drive at 10:02: this Mac’s settings, changed at 09:05 on 20 December, were the newer, and are in Google Drive now.');
  });

  it('says why one side was the newer as it was: only it changed since, or the other says nothing of when', () => {
    expect(said({ ...matched, way: 'took', why: 'changed' })).toBe(
      'Matched with Google Drive at 10:02: only the settings in Google Drive, changed at 09:05 on 20 December, had changed since they were last matched, and are this Mac’s now.',
    );
    expect(said({ ...matched, way: 'gave', why: 'changed' })).toBe(
      'Matched with Google Drive at 10:02: only this Mac’s settings, changed at 09:05 on 20 December, had changed since they were last matched, and are in Google Drive now.',
    );
    expect(said({ ...matched, way: 'took', why: 'untimed', changed: null })).toBe(
      'Matched with Google Drive at 10:02: this Mac’s settings say nothing of when they were changed, so those in Google Drive are this Mac’s now.',
    );
    expect(said({ ...matched, way: 'gave', why: 'untimed' })).toBe(
      'Matched with Google Drive at 10:02: the settings in Google Drive say nothing of when they were changed, so this Mac’s, changed at 09:05 on 20 December, are there now.',
    );
  });

  it('names the settings taken at their defaults, and says what more the place said', () => {
    expect(said({ ...matched, way: 'took', notTaken: ['Size of the eraser'] })).toBe(
      'Matched with Google Drive at 10:02: the settings in Google Drive, changed at 09:05 on 20 December, were the newer, and are this Mac’s now, but for Size of the eraser, which they give a value it cannot have: that is back to its default.',
    );
    expect(said({ ...matched, way: 'same', note: 'There is more to say.' })).toBe('Matched with Google Drive at 10:02: the settings here and in Google Drive were the same. There is more to say.');
  });

  it('says plainly why they were not matched, and what to do', () => {
    expect(said({ kind: 'signed-out' })).toBe('Not matched at 10:02: the sign-in had run out. Sign In and Match Now matches them.');
    expect(said({ kind: 'gone', why: 'binned' })).toBe('Not matched at 10:02: the settings file in Google Drive is in its trash. Take it out of the trash, or Match Now makes a new one.');
    expect(said({ kind: 'gone', why: 'deleted' })).toBe('Not matched at 10:02: the settings file is no longer in Google Drive, or is no longer this account’s own there. Match Now makes a new one.');
    expect(said({ kind: 'unreadable', refused: 'This settings file is of a kind this version of OpenPresent cannot read.' })).toBe(
      'Not matched at 10:02: the settings file in Google Drive could not be read. This settings file is of a kind this version of OpenPresent cannot read. It is left as it is, and nothing here was changed.',
    );
    expect(said({ kind: 'clock', off: -3 * 3_600_000 })).toBe(
      'Not matched at 10:02: this Mac’s clock is 3 hours behind Google Drive’s, so which settings are the newer cannot be told. Set the time in System Settings, under General > Date & Time.',
    );
    expect(said({ kind: 'clock', off: 7 * 60_000 })).toContain('7 minutes ahead of');
    expect(said({ kind: 'clock', off: null })).toBe(
      'Not matched at 10:02: Google Drive did not say the time by its clock, so this Mac’s could not be compared with it, and which settings are the newer cannot be told. Nothing here or there was changed.',
    );
    expect(said({ kind: 'busy' })).toBe('Not matched at 10:02: another Mac or window was saving them in Google Drive each time. They are matched the next time.');
  });
});
