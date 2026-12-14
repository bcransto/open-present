/**
 * Tells the add-on whenever the window's lesson is kept somewhere else: saved as a file
 * on this Mac, or replaced by a new lesson or by one opened some other way.
 *
 * Where a lesson is kept is Svelte state in the session, so it is watched with an effect
 * of the add-on's own, which stops when the add-on does.
 */

import { untrack } from 'svelte';

/**
 * Calls `changed` each time the session's lesson is kept somewhere else, though not for where it is at the start.
 *
 * @returns stops watching
 */
export function whenKeptElsewhere(session: { readonly file: unknown; readonly elsewhere: unknown }, changed: () => void): () => void {
  let first = true;
  return $effect.root(() => {
    $effect(() => {
      void session.file;
      void session.elsewhere;
      if (first) {
        first = false;
        return;
      }
      untrack(changed);
    });
  });
}
