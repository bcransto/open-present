import { settingValue } from '../settings';
import type { KeptSettings, Setting, SettingValue } from '../settings';

/**
 * The settings in force in this window, and what is kept for them. The rules are in `src/settings/`; this holds them
 * where Svelte can watch them.
 */
export class Settings {
  #kept = $state.raw<KeptSettings>({});

  /** @param kept what was kept on this Mac when the window opened */
  constructor(kept: KeptSettings) {
    this.#kept = kept;
  }

  value<V extends SettingValue>(setting: Setting<V>): V {
    return settingValue(setting, this.#kept);
  }
}
