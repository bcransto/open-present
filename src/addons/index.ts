/**
 * Add-ons: extras for one setup or another, which the app is whole without.
 *
 * Each add-on lives in a folder of its own here, and the rest of the app
 * knows nothing of what is in it. To take one out, delete its folder and its
 * entry in `ADDONS` below.
 *
 * An add-on is off until it is turned on, with an item the File menu has for
 * it in any browser where it could work. That is remembered on this Mac.
 * Until then nothing of the add-on is fetched or run, and where it could not
 * work it is not offered at all.
 *
 * What an add-on may do to the app is what a `Host` lets it: use the session
 * as the app's own buttons do, and put items in the File menu. Whatever else
 * it needs, it listens for on the window itself, and stops when it is
 * stopped.
 */

import { addonsTurnedOn, rememberAddons } from '../storage/remembered';
import type { KeptOnThisMac } from '../storage/remembered';
import type { Session } from '../ui/session.svelte';

/** An item an add-on puts in a menu. */
export interface MenuItem {
  label: string;
  run(): void | Promise<void>;
}

/** The app, as much as an add-on is given of it. */
export interface Host {
  session: Session;
  /** Puts an item in the File menu, which is there for as long as the add-on is on. */
  addFileMenuItem(item: MenuItem): void;
}

/** Starts an add-on. What it gives back stops it again, and leaves nothing of it behind. */
export type Addon = (host: Host) => () => void;

/** An add-on, as much as is known of it before it is fetched. */
export interface Listed {
  /** What it is remembered by. */
  name: string;
  /** What it is called in the File menu: "Turn On …" and "Turn Off …". */
  label: string;
  /** True in a browser where the add-on could work. Elsewhere it is not offered. */
  possible(): boolean;
  load(): Promise<Addon>;
}

const ADDONS: readonly Listed[] = [
  // An Epson interactive projector's pens, for a Mac with the projector as a second display.
  { name: 'epson-pens', label: 'Epson Pens', possible: () => 'hid' in navigator, load: async () => (await import('./epson-pens')).default },
];

/** The app, as much as is needed to offer add-ons and to run them. */
export interface AddonsIn {
  session: Session;
  /** Shows these, and no others, as the add-ons' items in the File menu. Called again whenever they change. */
  showFileMenuItems(items: readonly MenuItem[]): void;
  /** Gives the browser's local storage: `() => localStorage`. */
  storage: () => KeptOnThisMac;
}

interface Running {
  listed: Listed;
  on: boolean;
  items: MenuItem[];
  stop: (() => void) | null;
}

/**
 * Offers every add-on that could work in this browser, and starts those that
 * were turned on before.
 *
 * @param addons the add-ons there are. Left out, they are the ones listed in this file.
 * @returns stops them all
 */
export function startAddons(app: AddonsIn, addons: readonly Listed[] = ADDONS): () => void {
  const wasOn = addonsTurnedOn(app.storage);
  const all: Running[] = addons.filter((listed) => listed.possible()).map((listed) => ({ listed, on: false, items: [], stop: null }));
  let stopped = false;

  const show = (): void => {
    app.showFileMenuItems(
      all.flatMap((addon) => [...addon.items, { label: `${addon.on ? 'Turn Off' : 'Turn On'} ${addon.listed.label}`, run: () => choose(addon) }]),
    );
  };
  const remember = (): void => {
    // An add-on that cannot work in this browser stays as it was left, for a browser where it can.
    const elsewhere = addonsTurnedOn(app.storage).filter((name) => !all.some((addon) => addon.listed.name === name));
    rememberAddons([...elsewhere, ...all.filter((addon) => addon.on).map((addon) => addon.listed.name)], app.storage);
  };
  const turnOn = async (addon: Running): Promise<void> => {
    if (addon.on) return;
    addon.on = true;
    show();
    let start: Addon;
    try {
      start = await addon.listed.load();
    } catch {
      // An add-on that cannot be fetched is done without, and is still wanted the next time.
      addon.on = false;
      show();
      return;
    }
    // It may have been turned off again, or the app closed, while it was fetched.
    if (stopped || !addon.on || addon.stop) return;
    addon.stop = start({
      session: app.session,
      addFileMenuItem: (item) => {
        addon.items.push(item);
        show();
      },
    });
  };
  const turnOff = (addon: Running): void => {
    addon.on = false;
    addon.stop?.();
    addon.stop = null;
    addon.items = [];
    show();
  };

  /** Turns an add-on on or off from the menu, which is remembered. Starting up remembers nothing, and so changes nothing that was kept. */
  const choose = (addon: Running): void => {
    if (addon.on) turnOff(addon);
    else void turnOn(addon);
    remember();
  };

  for (const addon of all) if (wasOn.includes(addon.listed.name)) void turnOn(addon);
  show();

  return () => {
    stopped = true;
    for (const addon of all) {
      addon.stop?.();
      addon.stop = null;
    }
  };
}
