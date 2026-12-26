/**
 * Offers add-ons in the File menu, starts and stops them, and remembers which
 * were left on.
 *
 * It knows nothing of what add-ons are given of the session, `S`, or of the
 * screen, `P`, nor of any one add-on, and uses nothing of the browser's. So
 * the unit tests can run it as it is.
 * Which add-ons there are is in `index.ts`.
 */

import type { Setting, SettingValue } from '../settings';
import type { PlaceOffered, SettingsPlace } from '../settings/place';
import { addonsTurnedOn, rememberAddons } from '../storage/remembered';
import type { KeptOnThisMac } from '../storage/remembered';
import type { KeepNew, KeptElsewhere } from '../ui/elsewhere';

/** An item an add-on puts in a menu. */
export interface MenuItem {
  label: string;
  run(): void | Promise<void>;
}

/** As much of the app's settings as add-ons are given. */
export interface SettingsDoor {
  /**
   * Adds settings to those the Settings screen lists, defined as the app's own are. Thrown if any would be refused
   * among those there are already, as for a name that is taken.
   *
   * @returns takes them away again
   */
  add(settings: readonly Setting[]): () => void;
  value<V extends SettingValue>(setting: Setting<V>): V;
  /**
   * Offers a place other than this Mac to keep the settings in too, which the Settings screen lets the teacher turn
   * on. One at a time: a second is thrown.
   *
   * @returns what the add-on tells the app by, and what takes the place away again
   */
  offerPlace(place: SettingsPlace): { offered: PlaceOffered; remove: () => void };
}

/** The app, as much as an add-on is given of it. */
export interface Host<S, P> {
  /** The lesson in the window and its tools, as much as add-ons are given of them. */
  session: S;
  /** What is on the screen, as much as add-ons are given of it. */
  screen: P;
  /**
   * Puts an item in the File menu, which is there for as long as the add-on is on, or until it is taken away.
   *
   * @returns takes the item away again, for one that is offered only for a time. It does nothing once the item is gone.
   */
  addFileMenuItem(item: MenuItem): () => void;
  /**
   * Adds settings of the add-on's own, which the Settings screen lists for as long as it is on. What is kept for them
   * is kept while it is off. Each name begins with the add-on's name and a dot, so that no add-on's can be taken for
   * the app's own or another's: a list that breaks that, or the rules every setting keeps to, is thrown.
   */
  addSettings(settings: readonly Setting[]): void;
  /**
   * Offers a place of the add-on's own to keep the settings in too, such as a file in Google Drive, for as long as it
   * is on. The Settings screen offers to keep them there, and nothing is put there until the teacher turns it on.
   */
  addSettingsPlace(place: SettingsPlace): PlaceOffered;
  /** What a setting is now, by what is kept for it: its default unless that is one of its values. */
  settingValue<V extends SettingValue>(setting: Setting<V>): V;
  /**
   * Stores the window's lesson in the browser now, changes and all, as it is stored when the window closes.
   * For an add-on about to send the page somewhere it will come back from.
   *
   * @returns false if it could not be stored, so that leaving the page would lose it
   */
  keepLesson(): Promise<boolean>;
  /**
   * Begins the new lesson this page was opened to begin, for an add-on whose address asked for one, as the
   * app's own address does (`Files.beginNewLesson`). The teacher is asked first about changes that are not
   * saved, and then `where`. Its place is made with the new lesson in it, by a save as any other; with `null`
   * nothing is begun.
   */
  beginNewLesson(where: KeepNew): Promise<void>;
}

/** Starts an add-on. What it gives back stops it again, and leaves nothing of it behind. */
export type Addon<S, P> = (host: Host<S, P>) => () => void;

/** An add-on, as much as is known of it before it is fetched. */
export interface Listed<S, P> {
  /** What it is remembered by. */
  name: string;
  /** What it is called in the File menu: "Turn On …" and "Turn Off …". */
  label: string;
  /** True in a browser where the add-on could work. Elsewhere it is not offered. */
  possible(): boolean;
  /**
   * For an add-on that the page's address asks for, such as from Google Drive: true when this page was opened for it.
   * Such an add-on is turned on by a page opened for it, which is remembered, and is not offered in the File menu
   * until then. Once on, the menu has an item to turn it off.
   */
  wanted?(): boolean;
  /**
   * For such an add-on, on a page opened for it: whether a lesson that says this of where it is kept is the
   * lesson the page was opened for. A window opened for a lesson takes up no lesson that another window left
   * behind, but that one: the teacher's unsaved work on the lesson they are opening.
   */
  opensLessonKept?(kept: KeptElsewhere): boolean;
  load(): Promise<Addon<S, P>>;
}

/** The app, as much as is needed to offer add-ons and to run them. */
export interface AddonsIn<S, P> {
  session: S;
  screen: P;
  /** Shows these, and no others, as the add-ons' items in the File menu. Called again whenever they change. */
  showFileMenuItems(items: readonly MenuItem[]): void;
  /** Gives the browser's local storage: `() => localStorage`. */
  storage: () => KeptOnThisMac;
  /** Stores the window's lesson in the browser now. Resolves to false if it could not be stored. */
  keepLesson(): Promise<boolean>;
  /** Begins the new lesson this page was opened to begin: `Host.beginNewLesson`. */
  beginNewLesson(where: KeepNew): Promise<void>;
  settings: SettingsDoor;
}

interface Running<S, P> {
  listed: Listed<S, P>;
  on: boolean;
  items: MenuItem[];
  /** Takes away the settings it added, and the place to keep them it offered. */
  unsettle: (() => void)[];
  /** Stands for the start that is running, until the add-on is turned off. A start that is over can add nothing. */
  run: object | null;
  stop: (() => void) | null;
}

/**
 * Offers every add-on that could work in this browser, and starts those that
 * were turned on before.
 *
 * @param addons the add-ons there are
 * @returns stops them all
 */
export function runAddons<S, P>(app: AddonsIn<S, P>, addons: readonly Listed<S, P>[]): () => void {
  const wasOn = addonsTurnedOn(app.storage);
  const all: Running<S, P>[] = addons.filter((listed) => listed.possible()).map((listed) => ({ listed, on: false, items: [], unsettle: [], run: null, stop: null }));
  /** True for an add-on that has an item in the File menu now: one the page's address asks for has none until it is on. */
  const offered = (addon: Running<S, P>): boolean => addon.on || !addon.listed.wanted;
  let stopped = false;

  const show = (): void => {
    app.showFileMenuItems(
      all.flatMap((addon) => [
        ...addon.items,
        ...(offered(addon) ? [{ label: `${addon.on ? 'Turn Off' : 'Turn On'} ${addon.listed.label}`, run: () => choose(addon) }] : []),
      ]),
    );
  };
  const remember = (): void => {
    // An add-on that cannot work in this browser stays as it was left, for a browser where it can.
    const elsewhere = addonsTurnedOn(app.storage).filter((name) => !all.some((addon) => addon.listed.name === name));
    rememberAddons([...elsewhere, ...all.filter((addon) => addon.on).map((addon) => addon.listed.name)], app.storage);
  };
  const turnOn = async (addon: Running<S, P>): Promise<void> => {
    if (addon.on) return;
    addon.on = true;
    show();
    let start: Addon<S, P>;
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
    const run = {};
    addon.run = run;
    /** True until this start is over, as when the add-on is turned off or the app stops them all: what it adds then, nothing would take away. */
    const running = (): boolean => !stopped && addon.run === run;
    const host: Host<S, P> = {
      session: app.session,
      screen: app.screen,
      keepLesson: () => app.keepLesson(),
      beginNewLesson: (where) => app.beginNewLesson(where),
      addFileMenuItem: (item) => {
        if (!running()) return () => {};
        addon.items.push(item);
        show();
        return () => {
          // Turned off, the add-on has no items left, and those of a later start are not this one's to take.
          if (!addon.items.includes(item)) return;
          addon.items = addon.items.filter((each) => each !== item);
          show();
        };
      },
      addSettings: (settings) => {
        const prefix = `${addon.listed.name}.`;
        const stray = settings.find((setting) => !setting.name.startsWith(prefix));
        if (stray) throw new Error(`The add-on ${addon.listed.name} gave a setting the name ${stray.name}, which does not begin with ${addon.listed.name} and a dot.`);
        if (!running()) return;
        addon.unsettle.push(app.settings.add(settings));
      },
      addSettingsPlace: (place) => {
        if (!running()) return { signedIn: async () => null };
        const { offered, remove } = app.settings.offerPlace(place);
        addon.unsettle.push(remove);
        return offered;
      },
      settingValue: (setting) => app.settings.value(setting),
    };
    try {
      addon.stop = start(host);
    } catch (error) {
      // An add-on that fails to start is done without, as one that cannot be fetched is, and leaves nothing of itself.
      console.error(error);
      turnOff(addon);
    }
  };
  const turnOff = (addon: Running<S, P>): void => {
    addon.on = false;
    addon.run = null;
    addon.stop?.();
    addon.stop = null;
    addon.items = [];
    for (const unsettle of addon.unsettle.splice(0)) unsettle();
    show();
  };

  /** Turns an add-on on or off from the menu, which is remembered. Starting up remembers nothing, and so changes nothing that was kept. */
  const choose = (addon: Running<S, P>): void => {
    if (addon.on) turnOff(addon);
    else void turnOn(addon);
    remember();
  };

  let asked = false;
  for (const addon of all) {
    const on = wasOn.includes(addon.listed.name);
    if (!on && !addon.listed.wanted?.()) continue;
    void turnOn(addon);
    asked ||= !on;
  }
  // A page opened for an add-on turns it on for the next window too.
  if (asked) remember();
  show();

  return () => {
    stopped = true;
    for (const addon of all) {
      addon.stop?.();
      addon.stop = null;
    }
  };
}
