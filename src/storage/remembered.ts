/**
 * What the app remembers on this Mac that belongs to no lesson and to no one
 * window: whether the revealer is on, the colour and width each holder of a
 * pen draws with, and highlights with, the eraser's size, which of the side panels are hidden,
 * which add-ons have been turned on, and the settings.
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

import { DEFAULT_ERASER, DEFAULT_INK_STYLES, eraserRefused, penRefused } from '../model';
import type { InkStyles, InkTool, PenStyle, PenStyles } from '../model';
import { BOTH_PANELS } from '../panels';
import type { PanelSide, PanelsShown } from '../panels';
import type { KeptSettings } from '../settings';

const ADDONS_KEY = 'openpresent.addons';
const ERASER_KEY = 'openpresent.eraser';
/** The sides whose panel is hidden, as a list. While both show nothing is kept. */
const PANELS_KEY = 'openpresent.panels';
/** Where each tool that draws ink has its holders' colours and widths kept. The pen's are where they were before there was a highlighter. */
const INK_KEYS: Readonly<Record<InkTool, string>> = { pen: 'openpresent.pens', highlighter: 'openpresent.highlighters' };
const REVEALER_KEY = 'openpresent.revealer';
/** What is kept for each setting changed from its default, by its name. While none is, nothing is kept. */
const SETTINGS_KEY = 'openpresent.settings';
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
 * The eraser's size when it was last changed, in any window on this Mac. With
 * nothing kept, with something that cannot be read, or with a size the
 * eraser does not have, by the model's rule, it is the size it starts at.
 *
 * @param storage gives the browser's local storage: `() => localStorage`
 */
export function eraserAsLeft(storage: () => KeptOnThisMac): number {
  try {
    const kept: unknown = JSON.parse(storage().getItem(ERASER_KEY) ?? 'null');
    return eraserRefused(kept) === null ? (kept as number) : DEFAULT_ERASER;
  } catch {
    // Without the browser's storage, or with something unreadable in it, the eraser starts as new.
    return DEFAULT_ERASER;
  }
}

/**
 * Remembers the eraser's size, for the next window that starts.
 *
 * @param storage gives the browser's local storage: `() => localStorage`
 */
export function rememberEraser(size: number, storage: () => KeptOnThisMac): void {
  try {
    storage().setItem(ERASER_KEY, JSON.stringify(size));
  } catch {
    // Nothing to be done: it will not be remembered.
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
    const kept: unknown = JSON.parse(storage().getItem(SETTINGS_KEY) ?? '{}');
    return typeof kept === 'object' && kept !== null && !Array.isArray(kept) ? (kept as KeptSettings) : {};
  } catch {
    // Without the browser's storage, or with something unreadable in it, every setting is its default.
    return {};
  }
}

/**
 * Keeps what is kept for the settings, for the next window that starts.
 *
 * @param storage gives the browser's local storage: `() => localStorage`
 */
export function rememberSettings(kept: KeptSettings, storage: () => KeptOnThisMac): void {
  try {
    if (Object.keys(kept).length > 0) storage().setItem(SETTINGS_KEY, JSON.stringify(kept));
    else storage().removeItem(SETTINGS_KEY);
  } catch {
    // Nothing to be done: they will not be remembered.
  }
}
