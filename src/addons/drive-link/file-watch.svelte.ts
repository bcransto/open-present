/**
 * Tells the add-on whenever the window's lesson is saved as, or opened from, another file.
 *
 * The session's `file` is Svelte state, so it is watched with an effect of the
 * add-on's own, which stops when the add-on does.
 */

import { untrack } from 'svelte';

/**
 * Calls `changed` each time the session's file is another, though not for the file it has at the start.
 *
 * @returns stops watching
 */
export function whenFileChanges(
  session: { readonly file: FileSystemFileHandle | null },
  changed: (file: FileSystemFileHandle | null) => void,
): () => void {
  let first = true;
  return $effect.root(() => {
    $effect(() => {
      const file = session.file;
      if (first) {
        first = false;
        return;
      }
      untrack(() => changed(file));
    });
  });
}
