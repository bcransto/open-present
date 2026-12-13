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

import type { KeptOnThisMac } from '../storage/remembered';
import type { Session } from '../ui/session.svelte';
import { runAddons } from './run';
import type * as Run from './run';

export type { MenuItem } from './run';

/** The app, as much as an add-on is given of it. */
export type Host = Run.Host<Session>;

/** Starts an add-on. What it gives back stops it again, and leaves nothing of it behind. */
export type Addon = Run.Addon<Session>;

const ADDONS: readonly Run.Listed<Session>[] = [
  // An Epson interactive projector's pens, for a Mac with the projector as a second display.
  { name: 'epson-pens', label: 'Epson Pens', possible: () => 'hid' in navigator, load: async () => (await import('./epson-pens')).default },
  // A link to a lesson in Google Drive, opened from the Drive folder on this Mac. It needs Chrome's folder picker.
  {
    name: 'drive-link',
    label: 'Drive Links',
    possible: () => 'showDirectoryPicker' in window,
    load: async () => (await import('./drive-link')).default,
  },
];

/** The app, as much as is needed to offer add-ons and to run them. */
export interface AddonsIn extends Run.AddonsIn<Session> {
  storage: () => KeptOnThisMac;
}

/**
 * Offers every add-on listed here that could work in this browser, and starts
 * those that were turned on before.
 *
 * @returns stops them all
 */
export function startAddons(app: AddonsIn): () => void {
  return runAddons(app, ADDONS);
}
