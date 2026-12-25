/**
 * What a lesson says of the Drive file it is kept in: what is stored in the browser with the lesson itself
 * (`KeptElsewhere`), and read back when the lesson is found in a window.
 *
 * It is small and uses nothing of Google's, because it is read before the add-on is fetched: a window opened
 * for a Drive lesson asks here whether a lesson another window left behind is that lesson (`listed.ts`).
 */

import { isLessonFileName } from '../../model';
import type { KeptElsewhere } from '../../ui/elsewhere';
import type { DriveFile } from './drive';
import { isDriveId } from './link';

/** The name this add-on is listed under, which is what it signs a lesson it keeps with. It is said here and nowhere else. */
export const NAME = 'drive-link';

/**
 * What a lesson kept in this Drive file says of where it is kept, to be stored with it.
 *
 * @param sent what tells the bytes last sent to the file in a save that has not been answered, if there is one: `sentSaid`
 */
export function saying(file: DriveFile, sent: string | null): KeptElsewhere {
  return { by: NAME, where: sent === null ? { file } : { file, sent } };
}

/**
 * What a lesson says was last sent to its Drive file in a save that was not answered: the SHA-256 of those
 * bytes, as Drive gives it for a file, or `null` if it says none. Such a save may have reached Drive all the
 * same, as when the window was reloaded while it was on its way. It is stored with the lesson so that the
 * window that comes back knows its own save for its own.
 */
export function sentSaid(kept: KeptElsewhere | null): string | null {
  if (kept?.by !== NAME) return null;
  const sent = (kept.where as { sent?: unknown } | null)?.sent;
  return typeof sent === 'string' && /^[0-9a-f]{64}$/.test(sent) ? sent : null;
}

/**
 * The Drive file a lesson says it is kept in, or `null` if it does not say so in this add-on's terms. What was
 * stored is checked as anything stored is: the file's ID must be one a Drive file can have, and its name a
 * lesson's. Anything else, and the lesson is kept nowhere.
 */
export function fileSaid(kept: KeptElsewhere | null): DriveFile | null {
  if (kept?.by !== NAME) return null;
  const file = (kept.where as { file?: Partial<DriveFile> } | null)?.file;
  if (!file || !isDriveId(file.id) || typeof file.name !== 'string' || !isLessonFileName(file.name) || typeof file.mimeType !== 'string') return null;
  return {
    id: file.id,
    name: file.name,
    mimeType: file.mimeType,
    revision: typeof file.revision === 'string' ? file.revision : null,
    // Whether the teacher may save over it is not taken from what was stored. The saving itself asks Drive.
    canEdit: true,
    // A file in the trash is not opened, so a lesson is not one's. The saving itself asks Drive.
    trashed: false,
    sha256: null,
  };
}
