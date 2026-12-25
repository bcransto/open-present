/**
 * Add-ons: extras for one setup or another, which the app is whole without.
 *
 * Each add-on lives in a folder of its own here, and the rest of the app
 * knows nothing of what is in it. To take one out, delete its folder and its
 * entry in `ADDONS` below.
 *
 * An add-on is off until it is turned on, with an item the File menu has for
 * it in any browser where it could work. That is remembered on this Mac.
 * The other kind is asked for by the page's address, as Google Drive's is: a
 * page opened for it turns it on, and until then the File menu has nothing
 * for it.
 * Until then nothing of the add-on is fetched or run, and where it could not
 * work it is not offered at all.
 *
 * What an add-on may do to the app is what a `Host` lets it: use as much of
 * the session as `AddonSession` names, as the app's own buttons do, keep a
 * lesson somewhere of its own (`ui/elsewhere.ts`), ask of the screen what
 * `AddonScreen` names, put items in the File menu, add settings of its own
 * to the Settings screen, defined as the app's own are, and offer a place
 * other than this Mac to keep the settings in too. Whatever else it needs,
 * it listens for on the window itself, and stops when it is stopped.
 */

import type { KeptOnThisMac } from '../storage/remembered';
import type { Session } from '../ui/session.svelte';
import { runAddons } from './run';
import type * as Run from './run';

export type { MenuItem } from './run';

/**
 * The lesson in the window and its tools, as much as an add-on is given of them: what the add-ons there are use,
 * and no more. An add-on that reaches for anything else of the session does not compile. To give add-ons more,
 * name it here. Each is said where the session has it.
 */
export type AddonSession = Pick<
  Session,
  // Telling the teacher.
  | 'showNotice'
  | 'dismissNotice'
  // The lesson, and where it is kept: for an add-on that keeps lessons somewhere of its own.
  | 'name'
  | 'isDirty'
  | 'file'
  | 'elsewhere'
  | 'keptElsewhere'
  | 'open'
  | 'keepElsewhere'
  | 'leaveElsewhere'
  | 'keepNew'
  | 'offerToKeepNew'
  | 'finishEditing'
  | 'refusesSaving'
  | 'toSaveAs'
  | 'markSavedElsewhere'
  | 'keepSavedElsewhere'
  // The tools, and what a button in the top bar does: for an add-on that is another way of pointing and pressing.
  | 'mode'
  | 'tool'
  | 'setTool'
  | 'inkTool'
  | 'inkStyle'
  | 'setInkStyle'
  | 'setPenHolder'
  | 'undo'
  | 'redo'
  | 'next'
  | 'previous'
  | 'toggleRevealer'
>;

/** What is on the screen, as much as an add-on is given of it: `ui/screen.ts`. */
export interface AddonScreen {
  /** True for an element of the page area, where the lesson's page is shown and drawn on. */
  onPage(element: Element): boolean;
  /** Closes every open menu that a press on this element is outside of, as Chrome does for a real mouse and for nothing else. */
  closeMenusOutside(target: Element | null): void;
}

/** The app, as much as an add-on is given of it. */
export type Host = Run.Host<AddonSession, AddonScreen>;

/** Starts an add-on. What it gives back stops it again, and leaves nothing of it behind. */
export type Addon = Run.Addon<AddonSession, AddonScreen>;

const ADDONS: readonly Run.Listed<AddonSession, AddonScreen>[] = [
  // An Epson interactive projector's pens, for a Mac with the projector as a second display.
  { name: 'epson-pens', label: 'Epson Pens', possible: () => 'hid' in navigator, load: async () => (await import('./epson-pens')).default },
  // A lesson opened from Google Drive, with Open with > OpenPresent or a link, and saved back there.
  // Opening a lesson from Drive turns it on, so anyone who never does never meets it.
  {
    name: 'drive-link',
    label: 'Google Drive',
    possible: () => true,
    wanted: openedForDrive,
    load: async () => (await import('./drive-link')).default,
  },
];

/**
 * True if the page was opened for a lesson in Google Drive. Google Drive opens it with a `state` that says what
 * to do, the app's own link has a `drive_id`, and Google sends the page back from signing in with its answer
 * after the `#`. What each says is read by the add-on, once it is fetched.
 */
function openedForDrive(): boolean {
  const query = new URLSearchParams(location.search);
  if (query.has('drive_id')) return true;
  const answer = new URLSearchParams(location.hash.replace(/^#/, ''));
  if (answer.has('state') && (answer.has('access_token') || answer.has('error'))) return true;
  try {
    const state: unknown = JSON.parse(query.get('state') ?? 'null');
    return typeof state === 'object' && state !== null && typeof (state as { action?: unknown }).action === 'string';
  } catch {
    return false;
  }
}

/**
 * True if this page was opened for an add-on to show a lesson of its own in, as by a link to one: `Listed.wanted`.
 * Such a window is for that lesson. The app asks, so as not to bring into it a lesson that another window left behind.
 */
export function openedForAnAddon(): boolean {
  return ADDONS.some((listed) => listed.possible() && listed.wanted?.() === true);
}

/** The app, as much as is needed to offer add-ons and to run them. */
export interface AddonsIn extends Run.AddonsIn<AddonSession, AddonScreen> {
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
