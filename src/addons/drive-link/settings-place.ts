/**
 * Drive, as a place to keep the settings in too, which the Settings screen lets the teacher turn on.
 *
 * The settings are matched while the tab is signed in, which it never goes to Google for by itself: as it
 * comes back signed in, for a lesson or because the teacher asked on the Settings screen.
 */

import type { SettingsPlace } from '../../settings/place';
import type { Fetch } from './drive';
import { forgetToken, keptToken } from './kept';
import { SETTINGS_NAME, readSettings, writeSettings } from './settings-file';
import type { Tab } from './tab';

/**
 * @param signIn sends the page to Google to sign in, for the settings to be matched when it is back: false if the page stays
 */
export function settingsPlace(tab: Tab, drive: Fetch, signIn: () => Promise<boolean>): SettingsPlace {
  /** The token for asking Drive of the settings, or null where this tab is not signed in: a token Drive would not take is dropped. */
  const withToken = async <T extends { kind: string; now: number | null }>(asking: (token: string) => Promise<T>): Promise<T | { kind: 'signed-out'; now: null }> => {
    const token = keptToken(tab);
    const answer = token ? await asking(token) : ({ kind: 'signed-out', now: null } as const);
    if (answer.kind === 'signed-out') forgetToken(tab);
    return answer;
  };
  return {
    label: 'Google Drive',
    about: `in “${SETTINGS_NAME}”, which is made at the top of My Drive and is found in whatever folder you move it to. This window is signed in to Google once a lesson is opened from Google Drive or saved to it.`,
    signedIn: () => keptToken(tab) !== null,
    signIn,
    read: (where) => withToken((token) => readSettings(where, token, drive)),
    write: (text, over) => withToken((token) => writeSettings(text, over, token, drive)),
  };
}
