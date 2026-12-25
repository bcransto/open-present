/**
 * What the app knows of this add-on before it is fetched: its name, whether a page was opened for it, and
 * whether a lesson another window left behind is the lesson this page was opened for. The list of add-ons
 * (`addons/index.ts`) reads these. Everything else of the add-on is fetched only once it is on.
 */

import type { KeptElsewhere } from '../../ui/elsewhere';
import { askedFor } from './link';
import { NAME, fileSaid } from './said';

export { NAME };

/**
 * True if the page was opened for a lesson in Google Drive. Google Drive opens it with a `state` that says what
 * to do, the app's own link has a `drive_id`, and Google sends the page back from signing in with its answer
 * after the `#`. What each says is read by the add-on, once it is fetched.
 */
export function openedForDrive(): boolean {
  const query = new URLSearchParams(location.search);
  if (query.has('drive_id')) return true;
  const answer = new URLSearchParams(location.hash.replace(/^#/, ''));
  if (answer.has('state') && (answer.has('access_token') || answer.has('error'))) return true;
  try {
    const state: unknown = JSON.parse(query.get('state') ?? 'null');
    return typeof state === 'object' && state !== null && typeof (state as { action?: unknown }).action === 'string';
  } catch {
    return false;
  }
}

/**
 * True if a lesson that says this of where it is kept is the lesson of the Drive file the page's address asks
 * for. A window opened for that file takes such a lesson up, with its changes, when a window that has gone left
 * it behind: it is the teacher's unsaved work on the very lesson they are opening.
 */
export function isLessonAskedFor(kept: KeptElsewhere): boolean {
  const asked = askedFor(location.search);
  return asked.kind === 'file' && fileSaid(kept)?.id === asked.id;
}
