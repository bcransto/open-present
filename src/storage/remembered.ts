/**
 * What the app remembers on this Mac that belongs to no lesson and to no one
 * window: whether the revealer is on, the colour and width each holder of a
 * pen draws with, and highlights with, which of the side panels are hidden,
 * which add-ons have been turned on, and the settings, the eraser's size among them,
 * with when they were last changed and whether they are kept in a second place too.
 *
 * It is kept in the browser's local storage, which every window of the app
 * shares and which outlasts them all. The autosaved copy of a lesson would
 * not do: that is one window's, and goes when its lesson is saved and closed.
 * Local storage is also read at once, with no waiting, so a window knows
 * before it draws its first page whether to cover it.
 *
 * Nothing here reaches for the browser's storage itself. Whoever calls is
 * asked for it, each time, because where a page may not use its storage even
 * reaching for it fails: so that failure is caught here, with the rest.
 *
 * A window reads this when it starts, and writes it when its own switch is
 * turned. Windows already open are not told: each keeps its own until it is
 * next opened.
 */

import { DEFAULT_INK_STYLES, penRefused } from '../model';
import type { InkStyles, InkTool, PenStyle, PenStyles } from '../model';
import { BOTH_PANELS } from '../panels';
import type { PanelSide, PanelsShown } from '../panels';
import { withSetting } from '../settings';
import type { KeptSettings } from '../settings';
import { ERASER_SIZE } from '../settings/core';
import { matchingIn } from '../settings/match';
import type { Matching } from '../settings/match';
import type { Matched } from '../settings/place';

const ADDONS_KEY = 'openpresent.addons';
/**
 * Where the eraser's size was kept before it was a setting. What is still kept there is read as the setting, by its
 * rule, until the settings are next kept, which takes it away.
 */
const ERASER_KEY = 'openpresent.eraser';
/** The sides whose panel is hidden, as a list. While both show nothing is kept. */
const PANELS_KEY = 'openpresent.panels';
/** Where each tool that draws ink has its holders' colours and widths kept. The pen's are where they were before there was a highlighter. */
const INK_KEYS: Readonly<Record<InkTool, string>> = { pen: 'openpresent.pens', highlighter: 'openpresent.highlighters' };
const REVEALER_KEY = 'openpresent.revealer';
/** What is kept for each setting changed from its default, by its name. While none is, nothing is kept. */
const SETTINGS_KEY = 'openpresent.settings';
/**
 * When the settings were last changed on this Mac, by its clock, in milliseconds since 1970: so that, kept in a second
 * place too, the set changed last can be told. Kept apart from them, so that it is never taken for a setting's name.
 */
const SETTINGS_CHANGED_KEY = 'openpresent.settingsChanged';
/** Whether this Mac's settings are kept in a second place too, such as Google Drive, and how matching with it went. While they are not, nothing is kept. */
const SETTINGS_PLACE_KEY = 'openpresent.settingsPlace';
/** What is kept while the revealer is on. While it is off nothing is kept, and anything else found there counts as off. */
const ON = 'on';

/** As much of the browser's local storage as is used here. */
export interface KeptOnThisMac {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * True if the revealer was on when it was last turned on or off, in any window on this Mac.
 *
 * @param storage gives the browser's local storage: `() => localStorage`
 */
export function revealerWasOn(storage: () => KeptOnThisMac): boolean {
  try {
    return storage().getItem(REVEALER_KEY) === ON;
  } catch {
    // Without the browser's storage the app still works. It just starts with the revealer off.
    return false;
  }
}

/**
 * Remembers whether the revealer is on, for the next window that starts.
 *
 * @param storage gives the browser's local storage: `() => localStorage`
 */
export function rememberRevealer(on: boolean, storage: () => KeptOnThisMac): void {
  try {
    if (on) storage().setItem(REVEALER_KEY, ON);
    else storage().removeItem(REVEALER_KEY);
  } catch {
    // Nothing to be done: it will not be remembered.
  }
}

/**
 * A colour and width as they were kept, or null if what was kept is not one
 * the tool has: something unreadable, or a colour or width that an earlier
 * version offered and this one does not. The model says which each tool has.
 */
function penStyle(kept: unknown, tool: InkTool): PenStyle | null {
  if (typeof kept !== 'object' || kept === null) return null;
  const { color, width } = kept as Record<string, unknown>;
  if (penRefused({ color, width }, tool) !== null) return null;
  return { color, width } as PenStyle;
}

/** What each holder drew with one tool when it was last changed, over what the tool starts with. */
function stylesAsLeft(storage: () => KeptOnThisMac, tool: InkTool): PenStyles {
  let kept: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(storage().getItem(INK_KEYS[tool]) ?? '{}');
    if (typeof parsed === 'object' && parsed !== null) kept = parsed as Record<string, unknown>;
  } catch {
    // Without the browser's storage, or with something unreadable in it, every holder starts as new.
  }
  const styles: Record<string, PenStyle> = { ...DEFAULT_INK_STYLES[tool] };
  for (const [holder, style] of Object.entries(kept)) {
    const read = penStyle(style, tool);
    if (read) styles[holder] = read;
  }
  return styles;
}

/**
 * The colour and width each holder of a pen drew with, and highlighted with,
 * when one was last changed, in any window on this Mac. The two are kept
 * apart. A holder with nothing kept for a tool, with something that cannot
 * be read, or with a colour or width the tool does not have, by the model's
 * rule, has what the tool starts with in every lesson.
 *
 * @param storage gives the browser's local storage: `() => localStorage`
 */
export function inkStylesAsLeft(storage: () => KeptOnThisMac): InkStyles {
  return { pen: stylesAsLeft(storage, 'pen'), highlighter: stylesAsLeft(storage, 'highlighter') };
}

/**
 * Remembers what each holder of a pen draws with and highlights with, for the next window that starts.
 *
 * @param storage gives the browser's local storage: `() => localStorage`
 */
export function rememberInkStyles(styles: InkStyles, storage: () => KeptOnThisMac): void {
  try {
    for (const [tool, key] of Object.entries(INK_KEYS)) storage().setItem(key, JSON.stringify(styles[tool as InkTool]));
  } catch {
    // Nothing to be done: they will not be remembered.
  }
}

/**
 * Which side panels showed when one was last hidden or shown, in any window
 * on this Mac. A panel shows unless what was kept says plainly that it is
 * hidden: so both show with nothing kept, or with something that cannot be read.
 *
 * @param storage gives the browser's local storage: `() => localStorage`
 */
export function panelsAsLeft(storage: () => KeptOnThisMac): PanelsShown {
  try {
    const hidden: unknown = JSON.parse(storage().getItem(PANELS_KEY) ?? '[]');
    if (!Array.isArray(hidden)) return BOTH_PANELS;
    return { left: !hidden.includes('left'), right: !hidden.includes('right') };
  } catch {
    // Without the browser's storage, or with something unreadable in it, both panels show.
    return BOTH_PANELS;
  }
}

/**
 * Remembers which side panels show, for the next window that starts.
 *
 * @param storage gives the browser's local storage: `() => localStorage`
 */
export function rememberPanels(shown: PanelsShown, storage: () => KeptOnThisMac): void {
  const hidden = (['left', 'right'] satisfies PanelSide[]).filter((side) => !shown[side]);
  try {
    if (hidden.length > 0) storage().setItem(PANELS_KEY, JSON.stringify(hidden));
    else storage().removeItem(PANELS_KEY);
  } catch {
    // Nothing to be done: it will not be remembered.
  }
}

/**
 * The names of the add-ons that have been turned on, in any window on this
 * Mac. None is on until someone turns it on.
 *
 * @param storage gives the browser's local storage: `() => localStorage`
 */
export function addonsTurnedOn(storage: () => KeptOnThisMac): string[] {
  try {
    const kept: unknown = JSON.parse(storage().getItem(ADDONS_KEY) ?? '[]');
    return Array.isArray(kept) ? kept.filter((name): name is string => typeof name === 'string') : [];
  } catch {
    // Without the browser's storage, or with something unreadable in it, no add-on is on.
    return [];
  }
}

/**
 * Remembers which add-ons are turned on, for the next window that starts.
 *
 * @param storage gives the browser's local storage: `() => localStorage`
 */
export function rememberAddons(names: readonly string[], storage: () => KeptOnThisMac): void {
  try {
    storage().setItem(ADDONS_KEY, JSON.stringify(names));
  } catch {
    // Nothing to be done: they will not be remembered.
  }
}

/**
 * What was kept for the settings when one was last changed, in any window on this Mac, as it was kept: what each
 * is read as is for the settings' own rule to say. Anything that cannot be read as settings counts as none kept.
 *
 * @param storage gives the browser's local storage: `() => localStorage`
 */
export function settingsAsLeft(storage: () => KeptOnThisMac): KeptSettings {
  try {
    return settingsIn(storage());
  } catch {
    // Without the browser's storage every setting is its default.
    return {};
  }
}

/** What is kept for the settings in the browser's storage. Thrown only where the storage cannot be used. */
function settingsIn(store: KeptOnThisMac): KeptSettings {
  let settings: KeptSettings = {};
  const text = store.getItem(SETTINGS_KEY);
  try {
    const kept: unknown = JSON.parse(text ?? '{}');
    if (typeof kept === 'object' && kept !== null && !Array.isArray(kept)) settings = kept as KeptSettings;
  } catch {
    // Something unreadable is as nothing kept, and the next change is kept over it.
  }
  if (Object.hasOwn(settings, ERASER_SIZE.name)) return settings;
  const eraser = store.getItem(ERASER_KEY);
  try {
    // Taken as a change to the setting: Medium, its default, is kept as nothing, and what is no size of its is not kept.
    return withSetting(settings, ERASER_SIZE, JSON.parse(eraser ?? 'null') as number) ?? settings;
  } catch {
    // The size kept the old way cannot be read, and the eraser is Medium.
    return settings;
  }
}

/**
 * True if a change another window made to the browser's storage, by the key it changed, may have changed the
 * settings: a change to where they are kept, the eraser's size kept the old way taken away, which is the only change
 * when that size is put back to its default and nothing else is kept, or the storage cleared, which the browser tells
 * without a key.
 */
export function settingsChangedBy(key: string | null): boolean {
  return key === null || key === SETTINGS_KEY || key === ERASER_KEY || key === SETTINGS_CHANGED_KEY;
}

/**
 * When the settings were last changed, in any window on this Mac, or null if that is not known: as where nothing says,
 * on a Mac whose settings were kept before the time was, or what is kept is no time.
 *
 * @param storage gives the browser's local storage: `() => localStorage`
 */
export function settingsChangedAt(storage: () => KeptOnThisMac): number | null {
  try {
    const text = storage().getItem(SETTINGS_CHANGED_KEY);
    const at = text === null || text === '' ? Number.NaN : Number(text);
    return Number.isSafeInteger(at) && at >= 0 ? at : null;
  } catch {
    return null;
  }
}

/**
 * Keeps when the settings were last changed, for every window on this Mac. Kept once the settings themselves are, so
 * that it never says of settings that were not kept that they are newer than those that were.
 *
 * @param at milliseconds since 1970, or null where it is not known, as for settings taken from a place that did not know
 * @param storage gives the browser's local storage: `() => localStorage`
 * @returns false where the browser's storage would not take it
 */
export function rememberSettingsChangedAt(at: number | null, storage: () => KeptOnThisMac): boolean {
  try {
    if (at === null) storage().removeItem(SETTINGS_CHANGED_KEY);
    else storage().setItem(SETTINGS_CHANGED_KEY, String(at));
    return true;
  } catch {
    return false;
  }
}

/**
 * The settings a window holds: what it has of each, and the names of those it holds that this Mac's storage did not
 * take, as when it was full. Those are the window's alone, and are held over what other windows keep, until kept.
 */
export interface HeldSettings {
  readonly kept: KeptSettings;
  readonly unkept: ReadonlySet<string>;
}

/** The names of the settings that `held` has otherwise than `stored`: a value for one the other has not, or another. */
export function settingsUnkept(stored: KeptSettings, held: KeptSettings): ReadonlySet<string> {
  const names = new Set([...Object.keys(stored), ...Object.keys(held)]);
  return new Set([...names].filter((name) => Object.hasOwn(stored, name) !== Object.hasOwn(held, name) || stored[name] !== held[name]));
}

/**
 * What a window holds once what is kept on this Mac is changed, as by another window: what is kept, with what the
 * window holds that was not kept laid over it, which is the window's alone until what is kept is the same.
 */
export function settingsHeld(stored: KeptSettings, held: HeldSettings): HeldSettings {
  const kept: Record<string, KeptSettings[string]> = { ...stored };
  for (const name of held.unkept) {
    if (Object.hasOwn(held.kept, name)) kept[name] = held.kept[name];
    else delete kept[name];
  }
  return { kept, unkept: settingsUnkept(stored, kept) };
}

/**
 * Changes the settings kept on this Mac, making the change to what is kept there now and not to what one window
 * read when it opened, so that two windows open at once do not lose each other's changes; what the window holds that
 * was not kept is laid over it first, so that a change does not lose the one before it. Where the storage cannot be
 * read, the change is made to what the window has.
 *
 * @param change what the change makes of what is kept
 * @param held what the window holds
 * @param storage gives the browser's local storage: `() => localStorage`
 * @returns what the window holds once changed: all of it kept, or those that are not kept named
 */
export function changeSettings(change: (kept: KeptSettings) => KeptSettings, held: HeldSettings, storage: () => KeptOnThisMac): HeldSettings {
  let stored: KeptSettings | null = null;
  try {
    stored = settingsIn(storage());
  } catch {
    // Nothing can be kept either, as `rememberSettings` will find.
  }
  const before = stored ? settingsHeld(stored, held).kept : held.kept;
  const kept = change(before);
  if (rememberSettings(kept, storage)) return { kept, unkept: new Set() };
  // Where nothing can be read, a window opened now would have every setting at its default.
  return { kept, unkept: settingsUnkept(stored ?? {}, kept) };
}

/**
 * Keeps what is kept for the settings, all of it, for the next window that starts.
 *
 * @param storage gives the browser's local storage: `() => localStorage`
 * @returns false where the browser's storage would not take them, as when it is full or may not be used
 */
export function rememberSettings(kept: KeptSettings, storage: () => KeptOnThisMac): boolean {
  try {
    if (Object.keys(kept).length > 0) storage().setItem(SETTINGS_KEY, JSON.stringify(kept));
    else storage().removeItem(SETTINGS_KEY);
    // The eraser's size is among them now, so what was kept of it the old way is no longer what it is.
    storage().removeItem(ERASER_KEY);
    return true;
  } catch {
    return false;
  }
}

/** What this Mac remembers of a second place its settings are kept in, while they are. */
export interface SettingsPlaceKept {
  /** What both sides held when last matched, for the next matching to tell which has changed since. */
  readonly base: Matching | null;
  /** How the last matching went, and when, by this Mac's clock, in milliseconds since 1970. */
  readonly last: { readonly at: number; readonly matched: Matched } | null;
}

/**
 * What this Mac remembers of a second place its settings are kept in, or null while they are kept on this Mac alone. A
 * part of it that cannot be read is as nothing known of it.
 *
 * @param storage gives the browser's local storage: `() => localStorage`
 */
export function settingsPlaceAsLeft(storage: () => KeptOnThisMac): SettingsPlaceKept | null {
  let kept: unknown;
  try {
    kept = JSON.parse(storage().getItem(SETTINGS_PLACE_KEY) ?? 'null');
  } catch {
    // Without the browser's storage, or with something unreadable in it, they are kept on this Mac alone.
    return null;
  }
  if (typeof kept !== 'object' || kept === null || Array.isArray(kept)) return null;
  const { base, last } = kept as { base?: unknown; last?: unknown };
  const { at, matched } = (typeof last === 'object' && last !== null ? last : {}) as { at?: unknown; matched?: unknown };
  const readable = typeof at === 'number' && typeof matched === 'object' && matched !== null && typeof (matched as { kind?: unknown }).kind === 'string';
  return { base: matchingIn(base), last: readable ? { at, matched: matched as Matched } : null };
}

/**
 * Remembers for every window on this Mac that its settings are kept in a second place, and how matching went, or,
 * given null, that they are kept on this Mac alone.
 *
 * @param storage gives the browser's local storage: `() => localStorage`
 * @returns false where the browser's storage would not take it
 */
export function rememberSettingsPlace(kept: SettingsPlaceKept | null, storage: () => KeptOnThisMac): boolean {
  try {
    if (kept) storage().setItem(SETTINGS_PLACE_KEY, JSON.stringify(kept));
    else storage().removeItem(SETTINGS_PLACE_KEY);
    return true;
  } catch {
    return false;
  }
}

/** True if a change another window made to the browser's storage, by the key it changed, may have changed what is remembered of a second place. */
export function settingsPlaceChangedBy(key: string | null): boolean {
  return key === null || key === SETTINGS_PLACE_KEY;
}
