import { PictureError, takeInPicture } from '../view/picture-file';
import type { Session } from './session.svelte';

/**
 * Adding pictures to the lesson in the window, from a file: one chosen with
 * the Add Picture button, dropped on the page, or pasted from the clipboard.
 * Each is one step to undo. It tells the teacher, in a notice, when a file
 * could not be used, and leaves the lesson as it was.
 *
 * Pictures are added while preparing a lesson, never while teaching it.
 */
export class Pictures {
  readonly #session: Session;

  constructor(session: Session) {
    this.#session = session;
  }

  /**
   * Adds a picture file to the page in view: its file goes into the lesson,
   * once however many times it is added, and the picture goes on the page.
   *
   * @param at where its middle goes, in points, for a picture dropped on the page. Left out, it goes in the middle of the page.
   */
  async add(file: Blob, at: readonly [x: number, y: number] | null = null): Promise<void> {
    const session = this.#session;
    if (session.mode === 'teach') return;
    if (session.readOnly) {
      session.showNotice('This lesson was saved by a newer version of OpenPresent. It is open read-only.');
      return;
    }
    // Reading the file takes a moment. The picture goes on the page that was in view when it was given.
    const assets = session.assets;
    const pageId = session.page.id;
    try {
      const stored = await takeInPicture(assets, new Uint8Array(await file.arrayBuffer()));
      // Another lesson may have been opened meanwhile. The picture was not for that one.
      if (session.assets === assets) session.addPicture(stored, at, pageId);
    } catch (error) {
      const name = file instanceof File && file.name !== '' ? `${file.name}: ` : '';
      if (!(error instanceof PictureError)) console.error(error);
      session.showNotice(error instanceof PictureError ? `${name}${error.message}` : `${name}This picture could not be added.`);
    }
  }


  /**
   * Adds the picture that was pasted, if a picture is what the clipboard
   * holds: one copied in another app, or a screenshot. Anything else there is
   * passed over without a word, as a paste of what is not this app's is.
   */
  paste(clipboard: DataTransfer): void {
    const picture = [...clipboard.files].find((file) => file.type.startsWith('image/'));
    if (picture) void this.add(picture);
  }
}
