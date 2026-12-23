import { sameSettings, settingValue, settingsRefused, withSetting, withoutSetting } from '../settings';
import type { KeptSettings, Setting, SettingValue } from '../settings';
import { readSettingsFile, settingsFile, settingsFileSizeRefused } from '../settings/file';
import type { ReadSettings } from '../settings/file';
import { changeSettings, rememberSettingsChangedAt, settingsAsLeft, settingsChangedAt, settingsChangedBy, settingsHeld } from '../storage/remembered';
import type { HeldSettings, KeptOnThisMac } from '../storage/remembered';

/**
 * The settings in force in this window, and what is kept for them: the app's own, and those of the add-ons that are
 * on. The rules are in `src/settings/`; this holds them where Svelte can watch them, and keeps each change on this
 * Mac as it is made.
 */
export class Settings {
  readonly #own: readonly Setting[];
  /** The lists added since, as by the add-ons that are on, in the order they were added. */
  #added = $state.raw<ReadonlyArray<readonly Setting[]>>([]);
  #kept = $state.raw<KeptSettings>({});
  /** The names of those this window holds that the browser's storage would not take, as when it was full: they are its alone. */
  #unkept = $state.raw<ReadonlySet<string>>(new Set());
  /** When what this window holds was last changed, in any window on this Mac, or null if that is not known. */
  #changedAt = $state.raw<number | null>(null);
  readonly #storage: () => KeptOnThisMac;
  readonly #listeners = new Set<() => void>();

  /**
   * @param own the app's own settings
   * @param storage gives the browser's local storage, where they are kept: `() => localStorage`
   */
  constructor(own: readonly Setting[], storage: () => KeptOnThisMac) {
    const refused = settingsRefused(own);
    if (refused) throw new Error(refused);
    this.#own = own;
    this.#storage = storage;
    this.#kept = settingsAsLeft(storage);
    this.#changedAt = settingsChangedAt(storage);
  }

  /**
   * Follows the changes other windows make to the settings, so that every window shows and does what is kept on this
   * Mac, and none exports what it read when it opened. The browser tells every window of a change but the one that
   * made it. What this window holds that could not be kept it goes on holding, as the teacher was told it would.
   *
   * @returns stops following them
   */
  follow(): () => void {
    const changed = (event: StorageEvent): void => {
      if (!settingsChangedBy(event.key)) return;
      this.#hold(settingsHeld(settingsAsLeft(this.#storage), { kept: this.#kept, unkept: this.#unkept }));
      // What this window holds that was not kept was changed here, and when, as far as it knows, is its own.
      if (this.keptOnThisMac) this.#changedAt = settingsChangedAt(this.#storage);
      this.#told();
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }

  /** Every setting in force, the app's own first, in the order the Settings screen lists them. */
  get list(): readonly Setting[] {
    return [...this.#own, ...this.#added.flat()];
  }

  /**
   * Adds settings that are not the app's own, such as an add-on's, listed after the app's own until they are taken
   * away. What is kept for them is kept either way. A list that would give a name twice, or breaks another rule every
   * setting keeps to, is a fault in whatever added it, and is thrown.
   *
   * @returns takes them away again
   */
  add(settings: readonly Setting[]): () => void {
    const refused = settingsRefused([...this.list, ...settings]);
    if (refused) throw new Error(refused);
    this.#added = [...this.#added, settings];
    return () => {
      this.#added = this.#added.filter((each) => each !== settings);
    };
  }

  value<V extends SettingValue>(setting: Setting<V>): V {
    return settingValue(setting, this.#kept);
  }

  /** Changes a setting, and that one alone of what is kept on this Mac. A value it may not have is not taken. */
  set<V extends SettingValue>(setting: Setting<V>, value: V): void {
    if (withSetting(this.#kept, setting, value) === null) return;
    this.#change((kept) => withSetting(kept, setting, value)!);
  }

  /** Puts a setting back to its default, and that one alone of what is kept on this Mac. */
  reset(setting: Setting): void {
    this.#change((kept) => withoutSetting(kept, setting));
  }

  /** True unless this window holds settings that could not be kept on this Mac, as when the browser's storage is full. */
  get keptOnThisMac(): boolean {
    return this.#unkept.size === 0;
  }

  /** What this window holds for the settings, all of it: a value for each setting changed from its default, by its name. */
  get kept(): KeptSettings {
    return this.#kept;
  }

  /** When the settings were last changed, in any window on this Mac, in milliseconds since 1970, or null if that is not known. */
  get changedAt(): number | null {
    return this.#changedAt;
  }

  /**
   * Calls `listener` after each change to what this window holds, made here or in another window.
   *
   * @returns stops calling it
   */
  whenChanged(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /**
   * Makes a whole set of settings this Mac's in place of all that is kept, changed when it says: as one kept in a
   * second place, and changed there later than here, is taken.
   *
   * @param at when it was changed, in milliseconds since 1970, or null if the place does not know
   */
  take(kept: KeptSettings, at: number | null): void {
    this.#change(() => kept, at);
  }

  /** What is kept, as a settings file to take to another Mac. */
  get file(): string {
    return settingsFile(this.#kept);
  }

  /**
   * Reads a settings file, and keeps what it says in place of all that was kept, unless it is refused.
   *
   * @returns what was taken, or why nothing was, in words for the teacher
   */
  async import(file: Blob): Promise<ReadSettings | { refused: string }> {
    const tooLarge = settingsFileSizeRefused(file.size);
    if (tooLarge) return { refused: tooLarge };
    let text: string;
    try {
      text = await file.text();
    } catch {
      return { refused: 'It could not be read: it may have been moved or deleted.' };
    }
    const read = readSettingsFile(text, this.list);
    if ('kept' in read) {
      // A file is all the settings of the Mac it came from, so it takes the place of all that is kept here.
      this.#change(() => read.kept);
    }
    return read;
  }

  /** @param at when the change was made, by this Mac's clock unless it is said otherwise */
  #change(change: (kept: KeptSettings) => KeptSettings, at: number | null = Date.now()): void {
    const before = this.#kept;
    this.#hold(changeSettings(change, { kept: before, unkept: this.#unkept }, this.#storage));
    // Choosing again what a setting is already is no change, and makes this Mac's settings no newer.
    if (sameSettings(before, this.#kept)) return;
    this.#changedAt = at;
    if (this.keptOnThisMac) rememberSettingsChangedAt(at, this.#storage);
    this.#told();
  }

  #told(): void {
    for (const listener of this.#listeners) listener();
  }

  #hold(held: HeldSettings): void {
    this.#kept = held.kept;
    this.#unkept = held.unkept;
  }
}
