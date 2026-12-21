import { settingValue, settingsRefused, withSetting, withoutSetting } from '../settings';
import type { KeptSettings, Setting, SettingValue } from '../settings';
import { LARGEST_SETTINGS_FILE, NOT_SETTINGS, readSettingsFile, settingsFile } from '../settings/file';
import type { ReadSettings } from '../settings/file';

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
  readonly #remember: (kept: KeptSettings) => void;

  /**
   * @param own the app's own settings
   * @param kept what was kept on this Mac when the window opened
   * @param remember keeps on this Mac what is kept, once it changes
   */
  constructor(own: readonly Setting[], kept: KeptSettings, remember: (kept: KeptSettings) => void) {
    const refused = settingsRefused(own);
    if (refused) throw new Error(refused);
    this.#own = own;
    this.#kept = kept;
    this.#remember = remember;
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

  /** Changes a setting. A value it may not have is not taken. */
  set<V extends SettingValue>(setting: Setting<V>, value: V): void {
    const kept = withSetting(this.#kept, setting, value);
    if (kept) this.#keep(kept);
  }

  /** Puts a setting back to its default. */
  reset(setting: Setting): void {
    this.#keep(withoutSetting(this.#kept, setting));
  }

  /** What is kept, as a settings file to take to another Mac. */
  get file(): string {
    return settingsFile(this.#kept);
  }

  /** Reads a settings file, and keeps what it says in place of all that was kept, unless it is refused. */
  async import(file: Blob): Promise<ReadSettings | { refused: string }> {
    if (file.size > LARGEST_SETTINGS_FILE) return { refused: NOT_SETTINGS };
    const read = readSettingsFile(await file.text(), this.list);
    if ('kept' in read) this.#keep(read.kept);
    return read;
  }

  #keep(kept: KeptSettings): void {
    this.#kept = kept;
    this.#remember(kept);
  }
}
