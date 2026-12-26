import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { runAddons } from '../../../src/addons/run';
import type * as Run from '../../../src/addons/run';
import { withoutAddon } from '../../without-addons';
import { settingValue, settingsRefused } from '../../../src/settings';
import type { KeptSettings, Setting } from '../../../src/settings';
import { CORE_SETTINGS } from '../../../src/settings/core';
import type { SettingsPlace } from '../../../src/settings/place';
import type { KeptOnThisMac } from '../../../src/storage/remembered';

// The session and the screen are nothing to the code that runs add-ons, so here they are nothing.
type Session = Record<string, never>;
type Screen = Record<string, never>;
type Addon = Run.Addon<Session, Screen>;
type Listed = Run.Listed<Session, Screen>;
type MenuItem = Run.MenuItem;
const startAddons = runAddons<Session, Screen>;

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
function app(kept: KeptOnThisMac): { menu: () => string[]; choose: (label: string) => Promise<void>; in: Run.AddonsIn<Session, Screen> } {
  let items: readonly MenuItem[] = [];
  return {
    menu: () => items.map((item) => item.label),
    choose: async (label) => {
      await items.find((item) => item.label === label)!.run();
      // Fetching an add-on takes a moment.
      await new Promise((resolve) => setTimeout(resolve));
    },
    in: { session: {}, screen: {}, showFileMenuItems: (shown) => (items = shown), storage: () => kept, keepLesson: async () => true, beginNewLesson: async () => {}, settings: settings() },
  };
}

/**
 * The app's settings, by the rules the window's own keep them by: the app's own, and those added since, with what
 * is kept for each read by the one rule.
 */
function settings(kept: KeptSettings = {}): Run.SettingsDoor & { list: () => readonly Setting[]; places: SettingsPlace[] } {
  let added: (readonly Setting[])[] = [];
  const list = (): readonly Setting[] => [...CORE_SETTINGS, ...added.flat()];
  const places: SettingsPlace[] = [];
  return {
    list,
    places,
    offerPlace: (place) => {
      places.push(place);
      return {
        offered: { signedIn: async () => `matched with ${place.label}` },
        remove: () => void places.splice(places.indexOf(place), 1),
      };
    },
    add: (more) => {
      const refused = settingsRefused([...list(), ...more]);
      if (refused) throw new Error(refused);
      added = [...added, more];
      return () => void (added = added.filter((each) => each !== more));
    },
    value: (setting) => settingValue(setting, kept),
  };
}

/** A setting an add-on named Pens could have. */
const presses: Setting<string> = {
  name: 'Pens.press',
  label: 'A press of the button',
  choices: [
    { value: 'undo', label: 'Undo' },
    { value: 'next', label: 'Next page' },
  ],
  default: 'undo',
};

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

/** An add-on named Pens that keeps what it is given, to use after it has started, as one that waits on a device does. */
function keeping(): Listed & { hosts: Run.Host<Session, Screen>[] } {
  const hosts: Run.Host<Session, Screen>[] = [];
  const start: Addon = (host) => {
    hosts.push(host);
    return () => {};
  };
  return { hosts, name: 'Pens', label: 'Pens', possible: () => true, load: async () => start };
}

describe('an add-on’s settings', () => {
  /** An add-on named Pens with settings of its own, which writes down what they were when it started. */
  function withSettings(own: readonly Setting[]): Listed & { log: string[] } {
    const log: string[] = [];
    const start: Addon = (host) => {
      try {
        host.addSettings(own);
        log.push(`started with ${own.map((setting) => `${setting.name} = ${String(host.settingValue(setting))}`).join(', ')}`);
      } catch (error) {
        log.push(`refused: ${(error as Error).message}`);
      }
      return () => {};
    };
    return { log, name: 'Pens', label: 'Pens', possible: () => true, load: async () => start };
  }

  it('are added to the app’s own through the same door while it is on, read with what is kept for them, and go when it is turned off', async () => {
    const pens = withSettings([presses]);
    const window = app(storage());
    const door = settings({ 'Pens.press': 'next' });
    startAddons({ ...window.in, settings: door }, [pens]);
    expect(door.list()).toEqual(CORE_SETTINGS);

    await window.choose('Turn On Pens');
    expect(pens.log).toEqual(['started with Pens.press = next']);
    expect(door.list()).toEqual([...CORE_SETTINGS, presses]);

    await window.choose('Turn Off Pens');
    expect(door.list()).toEqual(CORE_SETTINGS);
  });

  it('are read as their default where nothing is kept for them, or what is kept is not one of their values', async () => {
    for (const kept of [{}, { 'Pens.press': 'redo' }]) {
      const pens = withSettings([presses]);
      const window = app(storage());
      startAddons({ ...window.in, settings: settings(kept) }, [pens]);
      await window.choose('Turn On Pens');
      expect(pens.log).toEqual(['started with Pens.press = undo']);
    }
  });

  it('are refused, and none of them added, unless each name begins with the add-on’s own name and a dot', async () => {
    for (const name of ['press', 'Pensive.press', 'text.newBoxWidth']) {
      const pens = withSettings([{ ...presses, name: `${presses.name}.too` }, { ...presses, name }]);
      const window = app(storage());
      const door = settings();
      startAddons({ ...window.in, settings: door }, [pens]);
      await window.choose('Turn On Pens');
      expect(pens.log).toEqual([`refused: The add-on Pens gave a setting the name ${name}, which does not begin with Pens and a dot.`]);
      expect(door.list()).toEqual(CORE_SETTINGS);
    }
  });

  it('are refused by the same rule as the app’s own, such as for a default that is not one of their values', async () => {
    const pens = withSettings([{ ...presses, default: 'redo' }]);
    const window = app(storage());
    startAddons(window.in, [pens]);
    await window.choose('Turn On Pens');
    expect(pens.log).toEqual(['refused: The setting Pens.press has a default that is not one of its choices.']);
  });

  it('added once it has been turned off are not added', async () => {
    const pens = keeping();
    const window = app(storage());
    const door = settings();
    startAddons({ ...window.in, settings: door }, [pens]);
    await window.choose('Turn On Pens');
    await window.choose('Turn Off Pens');
    pens.hosts[0]!.addSettings([presses]);
    expect(door.list()).toEqual(CORE_SETTINGS);
  });

  it('added by a start that has been turned off are not added when it is turned on again, and that start’s own are', async () => {
    const pens = keeping();
    const window = app(storage());
    const door = settings();
    startAddons({ ...window.in, settings: door }, [pens]);
    await window.choose('Turn On Pens');
    await window.choose('Turn Off Pens');
    await window.choose('Turn On Pens');
    pens.hosts[0]!.addSettings([presses]);
    expect(door.list()).toEqual(CORE_SETTINGS);
    pens.hosts[1]!.addSettings([presses]);
    expect(door.list()).toEqual([...CORE_SETTINGS, presses]);
    await window.choose('Turn Off Pens');
    expect(door.list()).toEqual(CORE_SETTINGS);
  });

  it('go, with its items in the File menu, when its start fails after adding them, and it is done without and still wanted the next time', async () => {
    const failed = new Error('The projector could not be found.');
    const start: Addon = (host) => {
      host.addFileMenuItem({ label: 'Choose Projector…', run: () => {} });
      host.addSettings([presses]);
      throw failed;
    };
    const pens: Listed = { name: 'Pens', label: 'Pens', possible: () => true, load: async () => start };
    const kept = storage();
    const window = app(kept);
    const door = settings();
    const told = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      startAddons({ ...window.in, settings: door }, [pens]);
      await window.choose('Turn On Pens');
      expect(door.list()).toEqual(CORE_SETTINGS);
      expect(window.menu()).toEqual(['Turn On Pens']);
      expect(kept.kept['openpresent.addons']).toBe('["Pens"]');
      expect(told).toHaveBeenCalledWith(failed);
    } finally {
      told.mockRestore();
    }
  });
});

describe('a place an add-on offers to keep the settings in', () => {
  const drive: SettingsPlace = {
    label: 'Drive',
    about: 'in a file.',
    signedIn: () => true,
    signIn: async () => true,
    read: async () => ({ kind: 'none', now: null }),
    write: async () => ({ kind: 'moved-on', now: null }),
  };

  it('is offered through the app’s door while it is on, and goes when it is turned off', async () => {
    const pens = keeping();
    const window = app(storage());
    const door = settings();
    startAddons({ ...window.in, settings: door }, [pens]);
    await window.choose('Turn On Pens');
    const offered = pens.hosts[0]!.addSettingsPlace(drive);
    expect(door.places).toEqual([drive]);
    expect(await offered.signedIn(false)).toBe('matched with Drive');
    await window.choose('Turn Off Pens');
    expect(door.places).toEqual([]);
  });

  it('offered once it has been turned off is not offered, and what it is given back does nothing', async () => {
    const pens = keeping();
    const window = app(storage());
    const door = settings();
    startAddons({ ...window.in, settings: door }, [pens]);
    await window.choose('Turn On Pens');
    await window.choose('Turn Off Pens');
    const offered = pens.hosts[0]!.addSettingsPlace(drive);
    expect(door.places).toEqual([]);
    expect(await offered.signedIn(true)).toBeNull();
  });
});

describe('an add-on’s items in the File menu', () => {
  it('put there once it has been turned off are not put there', async () => {
    const pens = keeping();
    const window = app(storage());
    startAddons(window.in, [pens]);
    await window.choose('Turn On Pens');
    await window.choose('Turn Off Pens');
    pens.hosts[0]!.addFileMenuItem({ label: 'Choose Projector…', run: () => {} });
    expect(window.menu()).toEqual(['Turn On Pens']);
  });

  it('put there by a start that has been turned off are not put there when it is turned on again, and that start’s own are', async () => {
    const pens = keeping();
    const window = app(storage());
    startAddons(window.in, [pens]);
    await window.choose('Turn On Pens');
    await window.choose('Turn Off Pens');
    await window.choose('Turn On Pens');
    pens.hosts[0]!.addFileMenuItem({ label: 'Choose Projector…', run: () => {} });
    expect(window.menu()).toEqual(['Turn Off Pens']);
    pens.hosts[1]!.addFileMenuItem({ label: 'Choose Projector…', run: () => {} });
    expect(window.menu()).toEqual(['Choose Projector…', 'Turn Off Pens']);
  });

  it('are each taken away again by what putting it there gives back, and the others are left', async () => {
    const pens = keeping();
    const window = app(storage());
    startAddons(window.in, [pens]);
    await window.choose('Turn On Pens');
    const takeAway = pens.hosts[0]!.addFileMenuItem({ label: 'Choose Projector…', run: () => {} });
    pens.hosts[0]!.addFileMenuItem({ label: 'Calibrate…', run: () => {} });
    expect(window.menu()).toEqual(['Choose Projector…', 'Calibrate…', 'Turn Off Pens']);
    takeAway();
    expect(window.menu()).toEqual(['Calibrate…', 'Turn Off Pens']);
    // Taken away twice, or after the add-on is off, it does nothing.
    takeAway();
    expect(window.menu()).toEqual(['Calibrate…', 'Turn Off Pens']);
    await window.choose('Turn Off Pens');
    takeAway();
    expect(window.menu()).toEqual(['Turn On Pens']);
  });

  it('taken away by an earlier start do not take away an item of the same words that a later start put there', async () => {
    const pens = keeping();
    const window = app(storage());
    startAddons(window.in, [pens]);
    await window.choose('Turn On Pens');
    const takeAway = pens.hosts[0]!.addFileMenuItem({ label: 'Choose Projector…', run: () => {} });
    await window.choose('Turn Off Pens');
    await window.choose('Turn On Pens');
    pens.hosts[1]!.addFileMenuItem({ label: 'Choose Projector…', run: () => {} });
    takeAway();
    expect(window.menu()).toEqual(['Choose Projector…', 'Turn Off Pens']);
  });

  it('put there, or settings added, once the app has stopped its add-ons, are not', async () => {
    const pens = keeping();
    const window = app(storage());
    const door = settings();
    const stop = startAddons({ ...window.in, settings: door }, [pens]);
    await window.choose('Turn On Pens');
    stop();
    pens.hosts[0]!.addFileMenuItem({ label: 'Choose Projector…', run: () => {} });
    pens.hosts[0]!.addSettings([presses]);
    expect(window.menu()).toEqual(['Turn Off Pens']);
    expect(door.list()).toEqual(CORE_SETTINGS);
  });
});

describe('the tests', () => {
  /** Every file under a folder, by its path from the top of the project. */
  const top = resolve(__dirname, '../../..');
  const under = (folder: string): string[] =>
    readdirSync(join(top, folder), { withFileTypes: true }).flatMap((each) => (each.isDirectory() ? under(join(folder, each.name)) : /\.(ts|svelte)$/.test(each.name) ? [relative(top, join(top, folder, each.name))] : []));

  // An add-on can be taken out (README, Add-ons). That the app's own code and tests then still compile and pass is held by
  // doing it, to a copy: `tests/without-addons.ts`. This is the quick warning of the commonest way to break it.
  it('of the app itself need no add-on: only an add-on’s own tests, in its own folder, and the render tests named for it, take anything from its code', () => {
    const addons = readdirSync(join(top, 'src/addons'), { withFileTypes: true }).flatMap((each) => (each.isDirectory() ? [each.name] : []));
    // The folder itself brings in its `index.ts`, so its name can end what is asked for.
    const named = (code: string): string[] => [...code.matchAll(/src\/addons\/([a-z-]+)(?![\w.-])/g)].map(([, addon]) => addon!);
    const needing = under('tests').flatMap((file) =>
      named(readFileSync(join(top, file), 'utf8'))
        .filter((addon) => addons.includes(addon) && !file.startsWith(`tests/unit/addons/${addon}/`) && !file.startsWith(`tests/render/${addon.split('-')[0]}-`))
        .map((addon) => `${file} needs ${addon}`),
    );
    expect([...new Set(needing)]).toEqual([]);
    expect(named("import pens from '../../src/addons/pens';\nimport { near } from '../../src/addons/pen-rules/near';\nimport { run } from '../../src/addons/run.ts';")).toEqual(['pens', 'pen-rules']);
  });

  it('can have an add-on taken out of the list of add-ons, with what brings it in and the notes above each, and the others left', () => {
    const index = readFileSync(join(top, 'src/addons/index.ts'), 'utf8');
    const addons = readdirSync(join(top, 'src/addons'), { withFileTypes: true }).flatMap((each) => (each.isDirectory() ? [each.name] : []));
    // There may be none: with every one of them taken out this is run too, and the sample below is then what is tried.
    for (const name of addons) {
      const without = withoutAddon(index, name);
      expect(without, name).not.toContain(`./${name}`);
      expect(without, name).not.toContain(`'${name}'`);
      for (const other of addons) if (other !== name) expect(without, other).toContain(`./${other}`);
    }
    const sample = ["import * as pens from './pens/listed';", "import { run } from './run';", 'const ADDONS = [', "  // The pens.", "  { name: pens.NAME, load: async () => (await import('./pens')).default },", "  // The other.", "  { name: 'other', load: async () => (await import('./other')).default },", '];'].join('\n');
    expect(withoutAddon(sample, 'pens')).toBe(["", "import { run } from './run';", 'const ADDONS = [', "  // The other.", "  { name: 'other', load: async () => (await import('./other')).default },", '];'].join('\n'));
    expect(withoutAddon(sample, 'other')).toBe(["import * as pens from './pens/listed';", "import { run } from './run';", 'const ADDONS = [', "  // The pens.", "  { name: pens.NAME, load: async () => (await import('./pens')).default },", '];'].join('\n'));
  });
});
