/**
 * A settings file: this Mac's settings written out, to be read on another Mac so that the two match.
 *
 * ```json
 * { "openpresent": "settings", "version": 1, "settings": { "text.newBoxWidth": 0.75 } }
 * ```
 *
 * `settings` holds what is kept on this Mac, as it is kept: a value for each setting changed from its default.
 *
 * A file kept in a second place, such as Google Drive, also says when its settings were last changed, as
 * `"changed": "2026-12-23T10:02:00.000Z"`, so that the set changed last can be told. A file without it is read as
 * ever, and one with it by a version that does not know it, so that it is version 1 still.
 */

import { settingValue, withSetting } from '.';
import type { KeptSettings, Setting } from '.';

/** What a settings file says it is, so that no other file is taken for one. */
const KIND = 'settings';
/** The one shape of the file there is yet. A file of another is not read. */
const VERSION = 1;
/** The most a settings file can be, in bytes, and far more than one ever is. */
const LARGEST = 1024 * 1024;

/** What a settings file says once read: what to keep on this Mac in place of what is kept there now, and what of it was not taken. */
export interface ReadSettings {
  /** What this Mac is to keep, all of it: a setting it has nothing for is its default. */
  kept: KeptSettings;
  /** Settings the file gave a value they may not have. Each is left at its default. */
  notTaken: Setting[];
  /** The names in the file that no setting here has, kept as they are for an add-on turned on later or a newer version. */
  unknown: string[];
  /** When the file says its settings were last changed, in milliseconds since 1970, if it says so plainly. */
  changed?: number;
}

/**
 * What is kept on this Mac, as a settings file.
 *
 * @param changed when the settings were last changed, in milliseconds since 1970, for a file that is to say so
 */
export function settingsFile(kept: KeptSettings, changed?: number): string {
  const when = changed === undefined ? {} : { changed: new Date(changed).toISOString() };
  return `${JSON.stringify({ openpresent: KIND, version: VERSION, ...when, settings: kept }, null, 2)}\n`;
}

/**
 * Why a file of this many bytes is not imported, in words for the teacher, or `null` if it may be read. A larger file
 * than a settings file can be is refused before it is read, so that choosing a film by mistake cannot hold the
 * window up.
 */
export function settingsFileSizeRefused(bytes: number): string | null {
  return bytes > LARGEST ? 'This file is too large to be a settings file, which is never more than a mebibyte.' : null;
}

/**
 * Reads a settings file against the settings there are, or says in words for the teacher why it is not taken. A file
 * that is not one, is damaged or is of another version is not taken at all.
 *
 * One that is taken is all the settings of the Mac it came from. So each setting takes what the file gives it if it
 * may have that, and is otherwise its default: those it gave a value they may not have are named. What the file holds
 * for names no setting here has is kept as it is, and those are named too.
 */
export function readSettingsFile(text: string, settings: readonly Setting[]): ReadSettings | { refused: string } {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    file = null;
  }
  if (typeof file !== 'object' || file === null || (file as { openpresent?: unknown }).openpresent !== KIND) {
    return { refused: 'This is not an OpenPresent settings file.' };
  }
  const { version, settings: given, changed: said } = file as { version?: unknown; settings?: unknown; changed?: unknown };
  if (version !== VERSION) return { refused: 'This settings file is of a kind this version of OpenPresent cannot read.' };
  if (typeof given !== 'object' || given === null || Array.isArray(given)) {
    return { refused: 'This settings file is damaged: it has no settings in it to read.' };
  }

  const values = given as KeptSettings;
  const known = new Set(settings.map((setting) => setting.name));
  const unknown = Object.keys(values).filter((name) => !known.has(name));
  let kept: KeptSettings = Object.fromEntries(unknown.map((name) => [name, values[name]]));
  const notTaken: Setting[] = [];
  for (const setting of settings) {
    if (!Object.hasOwn(values, setting.name)) continue;
    const value = settingValue(setting, values);
    // What the rule gives back as the default, when that is not what the file said, was not taken.
    if (value !== values[setting.name]) notTaken.push(setting);
    kept = withSetting(kept, setting, value)!;
  }
  // Only a time written as a file writes one is taken: anything else is not known, rather than taken for some other time.
  const changed = typeof said === 'string' ? Date.parse(said) : Number.NaN;
  const plainly = Number.isFinite(changed) && new Date(changed).toISOString() === said;
  return { kept, notTaken, unknown, ...(plainly ? { changed } : {}) };
}
