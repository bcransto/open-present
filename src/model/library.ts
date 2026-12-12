import { FORMAT, FORMAT_VERSION, LessonFormatError, clipAssets, clipPage, readLessonAlone, readLessonFile } from '../format';
import type { Clip, LessonFile, Page } from '../format';
import { boundsOfAll, measure } from './arrange';
import { canBeCopied } from './clipboard';
import { LessonDocument } from './document';
import { copyObjects, placeObjects } from './edit';
import { LESSON_EXTENSION, forFileName } from './file-name';
import { titleFromFileName } from './from-pdf';
import type { TextMeasurer } from './geometry';

/**
 * The library: objects saved to be used again, in any lesson. Each item is a
 * file in a folder the teacher chose, and that file is an ordinary lesson of
 * one page. So the library adds nothing to the lesson format, an item can be
 * opened, changed and saved as any lesson can, and anything that writes a
 * lesson can add to the library.
 *
 * Saving to the library is a copy, and placing an item is a paste. What a
 * copy carries, and what a pasted copy is, are said once, in `edit`: this
 * only turns the clip a copy gives into a lesson, and a lesson back into a
 * clip. Nothing here knows about the folder: see `storage/library`.
 */

/**
 * The room left beyond what an item holds, to the right and below, before
 * its page's size is taken up to a whole point: half a point. A text box
 * that hugs its words wraps at the page's right edge, and one that ended
 * exactly on that edge could be tipped onto a second line by the last
 * fraction of a pixel.
 */
const ITEM_ROOM = 0.5;

/**
 * The library item that a copy of some objects makes: a lesson of one blank
 * page, holding what pasting the clip at the page's corner leaves. So the
 * objects are copies as a paste makes them, with their links, their groups
 * and their pictures' files, and they keep their places among themselves.
 *
 * The page is the size of the rectangle they cover, taken up to a whole
 * point each way with `ITEM_ROOM` to spare. `null` if the clip holds nothing
 * that can be pasted.
 *
 * @param name the item's name, which the lesson has as its title, as a lesson has its file's name
 */
export function libraryItemOf(clip: Clip, name: string, measureText: TextMeasurer): LessonFile | null {
  // Placed first on a page the size of the one they came from, where each measures as it did there.
  const [width, height] = clipPage(clip).size;
  const start: Page = { id: 'p1', size: [width, height], background: null, objects: [] };
  const doc = new LessonDocument({
    lesson: { format: FORMAT, formatVersion: FORMAT_VERSION, title: name, pages: [start] },
    assets: clipAssets(clip),
  });
  const placing = placeObjects(start, clip, [0, 0], (kind) => doc.newId(kind), measureText);
  if (!placing) return null;
  doc.execute(placing);

  const page = doc.lesson.pages[0]!;
  const covered = boundsOfAll(measure(page.objects, page, measureText));
  const side = (extent: number): number => Math.ceil(extent + ITEM_ROOM);
  const size: [number, number] = [side(covered.left + covered.width), side(covered.top + covered.height)];
  return { lesson: { ...doc.lesson, pages: [{ ...page, size }] }, assets: doc.assets };
}

/** A file from the library folder, read: the item it is, or why it is not one. `why` is fit to show. */
export type ItemRead = { ok: true; item: LessonFile } | { ok: false; why: string };

/**
 * Reads the bytes of a file from the library folder. Any lesson of one page
 * that this build can open, with something on it that can be pasted, is an
 * item, whoever made it. Anything else is refused, with the reason, and
 * nothing is thrown for it.
 */
export function readLibraryItem(bytes: Uint8Array): ItemRead {
  try {
    // Its lesson alone says whether it can be an item. Only one that can has its files unpacked: the folder
    // may hold whole lessons, each with a PDF, and those are not unpacked to be told they have twelve pages.
    const { lesson, readOnly } = readLessonAlone(bytes);
    // A lesson from a newer build can be shown, but what its objects mean cannot be relied on.
    if (readOnly) return { ok: false, why: 'It was saved by a newer version of OpenPresent.' };
    if (lesson.pages.length !== 1) return { ok: false, why: `It is a lesson of ${lesson.pages.length} pages. A library item has one.` };
    if (!lesson.pages[0]!.objects.some(canBeCopied)) return { ok: false, why: 'There is nothing on its page to place.' };
    return { ok: true, item: { lesson, assets: readLessonFile(bytes).assets } };
  } catch (error) {
    if (!(error instanceof LessonFormatError)) throw error;
    return { ok: false, why: error.message };
  }
}

/**
 * What placing an item pastes: a copy of everything on its page that can be
 * copied, with the files those need. It is the clip that copying them all
 * in the item's own lesson would put on the clipboard.
 *
 * @param item a lesson that `readLibraryItem` took for an item
 */
export function clipOfItem(item: LessonFile): Clip {
  const page = item.lesson.pages[0]!;
  const clip = copyObjects(
    page,
    page.objects.map((object) => object.id),
    item.assets,
  );
  if (!clip) throw new Error('A library item holds something to place.');
  return clip;
}

/**
 * The name of the file an item of this name is kept in, or `null` if nothing
 * is left of the name once it is made fit for a file.
 */
export function itemFileName(name: string): string | null {
  const fit = forFileName(name).trim();
  return fit === '' ? null : `${fit}${LESSON_EXTENSION}`;
}

/** The name of the item a file holds: its file's name without the ending. */
export function itemNameOf(fileName: string): string {
  return titleFromFileName(fileName);
}

/**
 * True if a file in the library folder is to be read as an item: a lesson
 * file by its ending. A file whose name starts with a dot is passed over.
 * A Mac hides those, and leaves some of its own beside files on a disk that
 * is not its own, such as `._Arrow.op`.
 */
export function isItemFile(fileName: string): boolean {
  return !fileName.startsWith('.') && fileName.toLowerCase().endsWith(LESSON_EXTENSION);
}

/**
 * The file among these that already has a name, or `null` if none has. A
 * Mac's folder holds one file of a name whatever its capitals, and however
 * its accented letters were typed, so two names that differ only in those
 * are the same file there.
 */
export function takenAs(fileNames: readonly string[], fileName: string): string | null {
  const plain = (name: string): string => name.normalize('NFC').toLowerCase();
  return fileNames.find((existing) => plain(existing) === plain(fileName)) ?? null;
}

/**
 * Which file an item is to be saved in, or why it is not to be saved. `no-name`
 * is a name with nothing left of it once it is made fit for a file. `taken`
 * is a name an item already has, in the file `fileName`.
 */
export type Named = { ok: true; fileName: string } | { ok: false; why: 'no-name' } | { ok: false; why: 'taken'; fileName: string };

/**
 * The file an item of a name is saved in, in a folder that holds these
 * files. An item of that name already there is never written over unless
 * that is asked for: the answer is then `taken`, for whoever saves to ask
 * first. Replacing one keeps its file, and so its name as it was first
 * written. The app and the command line tool both ask here.
 *
 * @param ifTaken `replace` to write over an item of the same name
 */
export function fileForItem(fileNames: readonly string[], name: string, ifTaken: 'refuse' | 'replace'): Named {
  const fileName = itemFileName(name);
  if (fileName === null) return { ok: false, why: 'no-name' };
  const taken = takenAs(fileNames, fileName);
  if (taken !== null && ifTaken === 'refuse') return { ok: false, why: 'taken', fileName: taken };
  return { ok: true, fileName: taken ?? fileName };
}
