/**
 * Writing a file so that it is never found half written. All of it is
 * written to a new file beside where it goes, and that file is then moved
 * into place, which a disk does whole or not at all: so whoever reads the
 * place finds what was there before or all of what is there now, and a write
 * cut short leaves what was there as it was.
 *
 * The new file is made, never opened over one that is there, and no link in
 * its place is followed. Moving it into place replaces a link there rather
 * than writing through it.
 *
 * Node runs this file as it is, with its types stripped, so it uses nothing
 * that needs compiling.
 */
import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { open, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';

/** The name of every file written beside its place: hidden, and never one a lesson has. */
export const WRITTEN_BESIDE = /^\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.saving$/;

/**
 * Writes all of a new file in a folder, on to the disk, and gives back its
 * path, for it to be put in its place. One that cannot be written whole is
 * taken away.
 *
 * @param mode who may read and write it, as `open` takes it
 */
export async function writtenBeside(folder: string, content: Uint8Array | string, mode: number): Promise<string> {
  const path = join(folder, `.${randomUUID()}.saving`);
  const file = await open(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, mode);
  try {
    await file.writeFile(content);
    await file.sync();
    await file.close();
  } catch (error) {
    await file.close().catch(() => undefined);
    await rm(path, { force: true });
    throw error;
  }
  return path;
}

/** Moves a file written beside its place into it, in place of what is there. One that cannot be moved is taken away. */
export async function movedIntoPlace(beside: string, place: string): Promise<void> {
  try {
    await rename(beside, place);
  } catch (error) {
    await rm(beside, { force: true });
    throw error;
  }
}
