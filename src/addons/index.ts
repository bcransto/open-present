/**
 * Add-ons: extras for one setup or another, which the app is whole without.
 *
 * Each add-on lives in a folder of its own here, and the rest of the app
 * knows nothing of what is in it. An add-on is fetched only in a browser
 * where it could work, so nobody else is sent it. To take one out, delete its
 * folder and its entry in `ADDONS` below.
 *
 * What an add-on may do to the app is what a `Host` lets it: use the session
 * as the app's own buttons do, and put items in the File menu. Whatever else
 * it needs, it listens for on the window itself.
 */

import type { Session } from '../ui/session.svelte';

/** An item an add-on puts in a menu. */
export interface MenuItem {
  label: string;
  run(): void | Promise<void>;
}

/** The app, as much as an add-on is given of it. */
export interface Host {
  session: Session;
  /** Puts an item at the end of the File menu. */
  addFileMenuItem(item: MenuItem): void;
}

/** Starts an add-on. What it gives back, if anything, stops it again. */
export type Addon = (host: Host) => void | (() => void);

interface Listed {
  /** True in a browser where the add-on could work. Elsewhere it is not fetched. */
  wanted(): boolean;
  load(): Promise<Addon>;
}

const ADDONS: readonly Listed[] = [
  // An Epson interactive projector's pens, for a Mac with the projector as a second display.
  { wanted: () => 'hid' in navigator, load: async () => (await import('./epson-pens')).default },
];

/**
 * Starts every add-on that could work in this browser.
 *
 * @returns stops them all
 */
export function startAddons(host: Host): () => void {
  let stopped = false;
  const stops: Array<() => void> = [];
  for (const addon of ADDONS) {
    if (!addon.wanted()) continue;
    void addon.load().then(
      (start) => {
        if (stopped) return;
        const stop = start(host);
        if (stop) stops.push(stop);
      },
      // An add-on that cannot be fetched is done without.
      () => {},
    );
  }
  return () => {
    stopped = true;
    for (const stop of stops) stop();
  };
}
