import { describe, expect, it } from 'vitest';
import { runAddons } from '../../../src/addons/run';
import type * as Run from '../../../src/addons/run';
import type { KeptOnThisMac } from '../../../src/storage/remembered';

// The session is nothing to the code that runs add-ons, so here it is nothing.
type Session = Record<string, never>;
type Addon = Run.Addon<Session>;
type Listed = Run.Listed<Session>;
type MenuItem = Run.MenuItem;
const startAddons = runAddons<Session>;

function storage(kept: Record<string, string> = {}): KeptOnThisMac & { kept: Record<string, string> } {
  return {
    kept,
    getItem: (key) => kept[key] ?? null,
    setItem: (key, value) => void (kept[key] = value),
    removeItem: (key) => void delete kept[key],
  };
}

/** An add-on that writes down what happens to it, and puts one item in the File menu. */
function addon(name: string, possible = true): Listed & { log: string[] } {
  const log: string[] = [];
  const start: Addon = (host) => {
    log.push('started');
    host.addFileMenuItem({ label: `${name}'s item`, run: () => {} });
    return () => void log.push('stopped');
  };
  return {
    log,
    name,
    label: name,
    possible: () => possible,
    load: async () => {
      log.push('fetched');
      return start;
    },
  };
}

/** The app, as add-ons see it, with the File menu's items as they were last shown. */
function app(kept: KeptOnThisMac): { menu: () => string[]; choose: (label: string) => Promise<void>; in: Run.AddonsIn<Session> } {
  let items: readonly MenuItem[] = [];
  return {
    menu: () => items.map((item) => item.label),
    choose: async (label) => {
      await items.find((item) => item.label === label)!.run();
      // Fetching an add-on takes a moment.
      await new Promise((resolve) => setTimeout(resolve));
    },
    in: { session: {}, showFileMenuItems: (shown) => (items = shown), storage: () => kept, keepLesson: async () => true },
  };
}

describe('add-ons', () => {
  it('are off, unfetched, and offered in the File menu, until one is turned on', async () => {
    const pens = addon('Pens');
    const kept = storage();
    const window = app(kept);
    startAddons(window.in, [pens]);
    await new Promise((resolve) => setTimeout(resolve));
    expect(window.menu()).toEqual(['Turn On Pens']);
    expect(pens.log).toEqual([]);
    expect(kept.kept).toEqual({});
  });

  it('are fetched and started when turned on, which is remembered, and stopped when turned off', async () => {
    const pens = addon('Pens');
    const kept = storage();
    const window = app(kept);
    startAddons(window.in, [pens]);
    await window.choose('Turn On Pens');
    expect(pens.log).toEqual(['fetched', 'started']);
    expect(window.menu()).toEqual(["Pens's item", 'Turn Off Pens']);
    expect(kept.kept['openpresent.addons']).toBe('["Pens"]');

    await window.choose('Turn Off Pens');
    expect(pens.log).toEqual(['fetched', 'started', 'stopped']);
    expect(window.menu()).toEqual(['Turn On Pens']);
    expect(kept.kept['openpresent.addons']).toBe('[]');
  });

  it('start by themselves in the next window, if they were left on', async () => {
    const pens = addon('Pens');
    const other = addon('Other');
    const window = app(storage({ 'openpresent.addons': '["Pens"]' }));
    const stop = startAddons(window.in, [pens, other]);
    await new Promise((resolve) => setTimeout(resolve));
    expect(pens.log).toEqual(['fetched', 'started']);
    expect(other.log).toEqual([]);
    expect(window.menu()).toEqual(["Pens's item", 'Turn Off Pens', 'Turn On Other']);
    stop();
    expect(pens.log).toEqual(['fetched', 'started', 'stopped']);
  });

  it('that the address asks for are turned on by a page opened for them, which is remembered, and can then be turned off', async () => {
    const drive = { ...addon('Drive'), wanted: () => true };
    const pens = addon('Pens');
    const kept = storage();
    const window = app(kept);
    startAddons(window.in, [drive, pens]);
    await new Promise((resolve) => setTimeout(resolve));
    expect(drive.log).toEqual(['fetched', 'started']);
    expect(window.menu()).toEqual(["Drive's item", 'Turn Off Drive', 'Turn On Pens']);
    expect(kept.kept['openpresent.addons']).toBe('["Drive"]');

    await window.choose('Turn Off Drive');
    expect(drive.log).toEqual(['fetched', 'started', 'stopped']);
    expect(window.menu()).toEqual(['Turn On Pens']);
    expect(kept.kept['openpresent.addons']).toBe('[]');
  });

  it('that the address asks for are not offered until a page is opened for them, and stay on in the next window', async () => {
    const never = { ...addon('Drive'), wanted: () => false };
    const first = app(storage());
    startAddons(first.in, [never]);
    await new Promise((resolve) => setTimeout(resolve));
    expect(never.log).toEqual([]);
    expect(first.menu()).toEqual([]);

    const drive = { ...addon('Drive'), wanted: () => false };
    const next = app(storage({ 'openpresent.addons': '["Drive"]' }));
    startAddons(next.in, [drive]);
    await new Promise((resolve) => setTimeout(resolve));
    expect(drive.log).toEqual(['fetched', 'started']);
    expect(next.menu()).toEqual(["Drive's item", 'Turn Off Drive']);
  });

  it('are not started for a page opened for them where they could not work', async () => {
    const drive = { ...addon('Drive', false), wanted: () => true };
    const kept = storage();
    startAddons(app(kept).in, [drive]);
    await new Promise((resolve) => setTimeout(resolve));
    expect(drive.log).toEqual([]);
    expect(kept.kept).toEqual({});
  });

  it('are not offered or fetched where they could not work, and stay as they were left for a browser where they can', async () => {
    const pens = addon('Pens', false);
    const other = addon('Other');
    const kept = storage({ 'openpresent.addons': '["Pens"]' });
    const window = app(kept);
    startAddons(window.in, [pens, other]);
    await new Promise((resolve) => setTimeout(resolve));
    expect(window.menu()).toEqual(['Turn On Other']);
    expect(pens.log).toEqual([]);
    await window.choose('Turn On Other');
    expect(JSON.parse(kept.kept['openpresent.addons']!)).toEqual(['Pens', 'Other']);
  });

  it('are done without when they cannot be fetched, and still wanted the next time', async () => {
    const pens: Listed = { name: 'Pens', label: 'Pens', possible: () => true, load: () => Promise.reject(new Error('No network.')) };
    const kept = storage({ 'openpresent.addons': '["Pens"]' });
    const window = app(kept);
    startAddons(window.in, [pens]);
    await new Promise((resolve) => setTimeout(resolve));
    expect(window.menu()).toEqual(['Turn On Pens']);
    expect(kept.kept['openpresent.addons']).toBe('["Pens"]');
  });
});
