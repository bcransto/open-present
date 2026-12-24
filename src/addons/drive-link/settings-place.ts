/**
 * Drive, as a place to keep the settings in too, which the Settings screen lets the teacher turn on.
 *
 * The settings are matched while the tab is signed in, which it never goes to Google for by itself: as it
 * comes back signed in, for a lesson or because the teacher asked on the Settings screen.
 */

import type { SettingsPlace } from '../../settings/place';
import type { Given } from './given';
import { forgetToken, keptToken } from './kept';
import type { LessonInDrive } from './lesson-in-drive';
import { SETTINGS_NAME, readSettings, writeSettings } from './settings-file';

export function settingsPlace(given: Given, lesson: LessonInDrive): SettingsPlace {
  const { tab, drive } = given;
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
    signIn: () => lesson.signInThen('settings'),
    read: (where) => withToken((token) => readSettings(where, token, drive)),
    write: (text, over) => withToken((token) => writeSettings(text, over, token, drive)),
  };
}
