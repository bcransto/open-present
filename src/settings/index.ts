/**
 * Settings: choices about this Mac and the teacher's hands, which belong to no
 * lesson and are never saved in one.
 *
 * A setting is defined once, by whoever has it: the app's own are in
 * `core.ts`, and an add-on adds its own while it is on. Each is a choice
 * among listed values, with one of them the default. What is kept for each,
 * on this Mac or in a settings file, is read by one rule, `settingValue`.
 *
 * Nothing here uses the browser. Whoever keeps settings gives what was kept;
 * the model is given values, and never reads settings itself.
 */

/** What a setting can be set to. */
export type SettingValue = string | number;

/** One of the values a setting can take, with what it is called on the Settings screen. */
export interface Choice<V extends SettingValue> {
  readonly value: V;
  readonly label: string;
}

export interface Setting<V extends SettingValue = SettingValue> {
  /**
   * What it is kept by, on this Mac and in a settings file. It never changes once a setting is in use,
   * or what was kept for it is lost. An add-on's begin with the add-on's name and a dot.
   */
  readonly name: string;
  /** What it is called on the Settings screen. */
  readonly label: string;
  /** The values it can take, in the order the Settings screen lists them. */
  readonly choices: readonly Choice<V>[];
  /** What it is while nothing is kept for it: one of its choices. */
  readonly default: V;
}

/**
 * What is kept: a value for each setting changed from its default, by its name. It may hold names nobody defines
 * now, such as an add-on's while it is off, and values that are no setting's choices, such as one a newer version
 * offers. Both are left as they are.
 */
export type KeptSettings = Readonly<Record<string, unknown>>;

/** True if a name is one of what was kept, and not one every object answers to, such as `constructor`. */
function isKept(kept: KeptSettings, name: string): boolean {
  return Object.hasOwn(kept, name);
}

/**
 * The value of a setting: what is kept for it, when that is one of its choices, and its default otherwise. So a
 * value from another version, or from a store that was damaged, is never taken, and never stops anything working.
 */
export function settingValue<V extends SettingValue>(setting: Setting<V>, kept: KeptSettings): V {
  if (!isKept(kept, setting.name)) return setting.default;
  const value = kept[setting.name];
  return setting.choices.some((choice) => choice.value === value) ? (value as V) : setting.default;
}

/**
 * What is kept once a setting is changed, with all else kept left as it was, or `null` if the value is not one of
 * its choices. A setting changed to its default is kept as nothing, so that it follows the default from then on.
 */
export function withSetting<V extends SettingValue>(kept: KeptSettings, setting: Setting<V>, value: V): KeptSettings | null {
  if (!setting.choices.some((choice) => choice.value === value)) return null;
  if (value === setting.default) return withoutSetting(kept, setting);
  return { ...kept, [setting.name]: value };
}

/** What is kept once a setting is put back to its default, with all else kept left as it was. */
export function withoutSetting(kept: KeptSettings, setting: Setting): KeptSettings {
  if (!isKept(kept, setting.name)) return kept;
  const { [setting.name]: _gone, ...rest } = kept;
  return rest;
}

/**
 * A whole set of what is kept, as the settings in force read it: on its way in from a settings file, and when this
 * Mac's own is matched with one. Each setting has what the set gives it if it may have that, and otherwise its
 * default, which is kept as nothing. What the set holds for names no setting here has is left as it is, for an add-on
 * turned on later or a newer version. So two sets that every setting reads alike come out the same, whatever either
 * held that no setting takes.
 *
 * @returns what is kept so read, the settings given a value they may not have, and the names no setting here has
 */
export function keptAsRead(values: KeptSettings, settings: readonly Setting[]): { kept: KeptSettings; notTaken: Setting[]; unknown: string[] } {
  const known = new Set(settings.map((setting) => setting.name));
  const unknown = Object.keys(values).filter((name) => !known.has(name));
  let kept: KeptSettings = Object.fromEntries(unknown.map((name) => [name, values[name]]));
  const notTaken: Setting[] = [];
  for (const setting of settings) {
    if (!isKept(values, setting.name)) continue;
    const value = settingValue(setting, values);
    // What the rule gives back as the default, when that is not what the set said, was not taken.
    if (value !== values[setting.name]) notTaken.push(setting);
    kept = withSetting(kept, setting, value)!;
  }
  return { kept, notTaken, unknown };
}

/**
 * True if two sets of what is kept hold the same values for the same names, in whatever order they were written, so
 * that the same settings kept in two places are known to be the same.
 */
export function sameSettings(one: KeptSettings, other: KeptSettings): boolean {
  return written(one) === written(other);
}

/** A value as JSON, with every object's names in one order. */
function written(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(written).join(',')}]`;
  if (typeof value === 'object' && value !== null) {
    const names = Object.keys(value).sort();
    return `{${names.map((name) => `${JSON.stringify(name)}:${written((value as Record<string, unknown>)[name])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/**
 * Why a list of settings cannot be used, in words for whoever wrote it, or `null` if it can: a name twice, a setting
 * with no choices or one of them twice, or a default that is not one of its choices. Only a fault in the code that
 * defines them could give one, so it is for that code's author, not for the teacher.
 */
export function settingsRefused(settings: readonly Setting[]): string | null {
  const names = new Set<string>();
  for (const setting of settings) {
    if (names.has(setting.name)) return `The setting ${setting.name} is defined twice.`;
    names.add(setting.name);
    if (setting.choices.length === 0) return `The setting ${setting.name} has no choices.`;
    const values = setting.choices.map((choice) => choice.value);
    const twice = values.find((value, index) => values.indexOf(value) !== index);
    if (twice !== undefined) return `The setting ${setting.name} has ${String(twice)} among its choices twice.`;
    if (!values.includes(setting.default)) return `The setting ${setting.name} has a default that is not one of its choices.`;
  }
  return null;
}
