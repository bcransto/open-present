/**
 * What a lesson says of the Drive file it is kept in: what is stored in the browser with the lesson itself
 * (`KeptElsewhere`), and read back when the lesson is found in a window.
 *
 * It is small and uses nothing of Google's, because it is read before the add-on is fetched: a window opened
 * for a Drive lesson asks here whether a lesson another window left behind is that lesson (`listed.ts`).
 */

import type { KeptElsewhere } from '../../ui/elsewhere';
import type { DriveFile } from './drive';

/** The name this add-on is listed under, which is what it signs a lesson it keeps with. It is said here and nowhere else. */
export const NAME = 'drive-link';

/** What a lesson kept in this Drive file says of where it is kept, to be stored with it. */
export function saying(file: DriveFile): KeptElsewhere {
  return { by: NAME, where: { file } };
}

/**
 * The Drive file a lesson says it is kept in, or `null` if it does not say so in this add-on's terms.
 */
export function fileSaid(kept: KeptElsewhere | null): DriveFile | null {
  if (kept?.by !== NAME) return null;
  const file = (kept.where as { file?: Partial<DriveFile> } | null)?.file;
  if (!file || typeof file.id !== 'string' || typeof file.name !== 'string' || typeof file.mimeType !== 'string') return null;
  return {
    id: file.id,
    name: file.name,
    mimeType: file.mimeType,
    revision: typeof file.revision === 'string' ? file.revision : null,
    // Not known is taken for yes. The saving itself asks Drive.
    canEdit: file.canEdit !== false,
    // A file in the trash is not opened, so a lesson is not one's. The saving itself asks Drive.
    trashed: false,
  };
}
