import { strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { writeLessonFile } from '../../../src/format';
import type { LessonFile } from '../../../src/format';
import { edit, libraryItemOf } from '../../../src/model';
import { LibraryError, listLibrary, removeFromLibrary, renameInLibrary, saveToLibrary } from '../../../src/storage/library';
import { allObjectsLessonFile } from '../../helpers/all-objects';
import { measureText } from '../../helpers/editing';
import { MemoryFolder } from '../../helpers/folder';

/**
 * The library folder: listing its items, and saving, removing and renaming
 * one. A folder in memory stands in for the one on disk.
 */

/** A library item: the button of the lesson that holds one of everything, or its ellipse. */
async function item(name: string, id = 'o5'): Promise<LessonFile> {
  const file = await allObjectsLessonFile();
  return libraryItemOf(edit.copyObjects(file.lesson.pages[0]!, [id], file.assets)!, name, measureText)!;
}

const bytesOf = async (name: string, id?: string): Promise<Uint8Array> => writeLessonFile(await item(name, id));

describe('listing the library folder', () => {
  it('gives each lesson file as an item, by name, in the order a person would put them', async () => {
    const folder = new MemoryFolder();
    folder.put('Item 10.op', await bytesOf('Item 10'));
    folder.put('item 2.op', await bytesOf('item 2'));
    folder.put('Arrow.op', await bytesOf('Arrow'));

    const entries = await listLibrary(folder);
    expect(entries.map((entry) => [entry.fileName, entry.name, entry.read.ok])).toEqual([
      ['Arrow.op', 'Arrow', true],
      ['item 2.op', 'item 2', true],
      ['Item 10.op', 'Item 10', true],
    ]);
    const [arrow] = entries;
    expect(arrow!.read.ok && arrow!.read.item.lesson.pages[0]!.objects).toHaveLength(1);
  });

  it('passes over what is not a lesson file by its name: other files, hidden files and folders', async () => {
    const folder = new MemoryFolder();
    folder.put('Arrow.op', await bytesOf('Arrow'));
    folder.put('notes.txt', strToU8('remember the arrows'));
    folder.put('.DS_Store', strToU8('x'));
    folder.put('._Arrow.op', strToU8('x'));
    folder.files.set('Old.op', 'folder');
    expect((await listLibrary(folder)).map((entry) => entry.fileName)).toEqual(['Arrow.op']);
  });

  it('lists a lesson file that is no item with the reason, and one that cannot be read at all', async () => {
    const folder = new MemoryFolder();
    folder.put('Broken.op', strToU8('not a zip'));
    folder.put('Whole lesson.op', writeLessonFile(await allObjectsLessonFile()));
    folder.put('Locked away.op', await bytesOf('Locked away'));
    folder.unreadable.add('Locked away.op');

    expect((await listLibrary(folder)).map((entry) => [entry.name, entry.read])).toEqual([
      ['Broken', { ok: false, why: 'This file is not an OpenPresent lesson (it is not a zip archive).' }],
      ['Locked away', { ok: false, why: 'It could not be read.' }],
      ['Whole lesson', { ok: false, why: 'It is a lesson of 2 pages. A library item has one.' }],
    ]);
  });

  it('lists a file that will not open as one that could not be read, and the rest as ever', async () => {
    const folder = new MemoryFolder();
    folder.put('Arrow.op', await bytesOf('Arrow'));
    folder.put('Shut.op', await bytesOf('Shut'));
    folder.locked.add('Shut.op');
    expect((await listLibrary(folder)).map((entry) => [entry.name, entry.read.ok || entry.read.why])).toEqual([
      ['Arrow', true],
      ['Shut', 'It could not be read.'],
    ]);
  });

  it('tries a file that could not be read again on the next look, though the file has not changed', async () => {
    const folder = new MemoryFolder();
    folder.put('Cloud.op', await bytesOf('Cloud'));
    folder.put('Shut.op', await bytesOf('Shut'));
    folder.unreadable.add('Cloud.op');
    folder.locked.add('Shut.op');
    const first = await listLibrary(folder);
    expect(first.map((entry) => entry.read.ok)).toEqual([false, false]);

    // As when a file kept in the cloud has since come down.
    folder.unreadable.clear();
    folder.locked.clear();
    const second = await listLibrary(folder, first);
    expect(second.map((entry) => entry.read.ok)).toEqual([true, true]);
  });

  it('reads a file again only when it has changed, and hands back the very item it gave before', async () => {
    const folder = new MemoryFolder();
    folder.put('Arrow.op', await bytesOf('Arrow'));
    folder.put('Button.op', await bytesOf('Button'));
    const first = await listLibrary(folder);
    expect(folder.reads).toBe(2);

    folder.put('Button.op', await bytesOf('Button', 'o7'));
    folder.put('Circle.op', await bytesOf('Circle', 'o7'));
    const second = await listLibrary(folder, first);
    expect(folder.reads).toBe(4);
    expect(second.map((entry) => entry.name)).toEqual(['Arrow', 'Button', 'Circle']);
    expect(second[0]).toBe(first[0]);
    expect(second[1]).not.toBe(first[1]);
  });

  it('leaves out a file that went between being listed and being read', async () => {
    const folder = new MemoryFolder();
    folder.put('Arrow.op', await bytesOf('Arrow'));
    folder.put('Gone.op', await bytesOf('Gone'));
    const values = folder.values.bind(folder);
    folder.values = async function* () {
      for await (const entry of values()) yield entry;
      folder.files.delete('Gone.op');
    };
    expect((await listLibrary(folder)).map((entry) => entry.name)).toEqual(['Arrow']);
  });

  it('says so when the folder itself has gone', async () => {
    const folder = new MemoryFolder('Old Library');
    folder.gone = true;
    await expect(listLibrary(folder)).rejects.toEqual(new LibraryError('The folder “Old Library” could not be read. It may have been moved or deleted.'));
  });
});

describe('saving an item to the library folder', () => {
  it('writes it as a file of its name', async () => {
    const folder = new MemoryFolder();
    const bytes = await bytesOf('Number line');
    expect(await saveToLibrary(folder, 'Number line', bytes)).toEqual({ ok: true, fileName: 'Number line.op' });
    expect(folder.files.get('Number line.op')).toEqual(bytes);
  });

  it('gives the file a name a file can have', async () => {
    const folder = new MemoryFolder();
    expect(await saveToLibrary(folder, 'Halves: 1/2', await bytesOf('x'))).toEqual({ ok: true, fileName: 'Halves- 1-2.op' });
  });

  it('refuses a name with nothing in it, and writes nothing', async () => {
    const folder = new MemoryFolder();
    expect(await saveToLibrary(folder, '  ', await bytesOf('x'))).toEqual({ ok: false, why: 'no-name' });
    expect(folder.names).toEqual([]);
  });

  it('never writes over an item of that name, whatever its capitals, unless told to replace it', async () => {
    const folder = new MemoryFolder();
    const old = await bytesOf('Arrow');
    const replacement = await bytesOf('arrow', 'o7');
    folder.put('Arrow.op', old);

    expect(await saveToLibrary(folder, 'arrow', replacement)).toEqual({ ok: false, why: 'taken', fileName: 'Arrow.op' });
    expect(folder.files.get('Arrow.op')).toEqual(old);

    // Replaced, it keeps the file it had, and so the name as it was written.
    expect(await saveToLibrary(folder, 'arrow', replacement, 'replace')).toEqual({ ok: true, fileName: 'Arrow.op' });
    expect(folder.names).toEqual(['Arrow.op']);
    expect(folder.files.get('Arrow.op')).toEqual(replacement);
  });

  it('takes a name for taken when a folder inside the folder has it, and leaves that folder alone', async () => {
    const folder = new MemoryFolder();
    folder.files.set('Arrow.op', 'folder');
    for (const ifTaken of ['refuse', 'replace'] as const) {
      await expect(saveToLibrary(folder, 'Arrow', await bytesOf('Arrow'), ifTaken)).rejects.toEqual(
        new LibraryError('“Arrow” could not be saved to the library: there is a folder called “Arrow.op” in the way.'),
      );
    }
    expect(folder.files.get('Arrow.op')).toBe('folder');
  });

  it('asks the folder itself whether a name is taken, since a disk can hold two names to be one that look different', async () => {
    const folder = new MemoryFolder();
    folder.asAMac = true;
    const old = await bytesOf('Mass');
    folder.put('Mass.op', old);
    // A long s is no s to the app, and is to this disk.
    expect(await saveToLibrary(folder, 'Maſs', await bytesOf('Maſs', 'o7'))).toEqual({ ok: false, why: 'taken', fileName: 'Maſs.op' });
    expect(folder.files.get('Mass.op')).toEqual(old);
    expect(folder.names).toEqual(['Mass.op']);
  });

  it('says plainly when the folder will not have a file of that name at all', async () => {
    const folder = new MemoryFolder();
    folder.refused.add('Con.op');
    await expect(saveToLibrary(folder, 'Con', await bytesOf('Con'))).rejects.toEqual(
      new LibraryError('Chrome will not make a file called “Con.op” in the library’s folder. Give the item another name.'),
    );
    folder.put('Arrow.op', await bytesOf('Arrow'));
    await expect(renameInLibrary(folder, 'Arrow.op', 'Con')).rejects.toEqual(
      new LibraryError('Chrome will not make a file called “Con.op” in the library’s folder. Give the item another name.'),
    );
    expect(folder.names).toEqual(['Arrow.op']);
  });

  it('says so when the file cannot be written, and leaves no empty file of that name', async () => {
    const folder = new MemoryFolder();
    folder.unwritable.add('Arrow.op');
    await expect(saveToLibrary(folder, 'Arrow', await bytesOf('Arrow'))).rejects.toEqual(new LibraryError('“Arrow” could not be saved to the library.'));
    expect(folder.names).toEqual([]);
  });

  it('leaves an item as it was when a replacement for it cannot be written', async () => {
    const folder = new MemoryFolder();
    const old = await bytesOf('Arrow');
    folder.put('Arrow.op', old);
    folder.unwritable.add('Arrow.op');
    await expect(saveToLibrary(folder, 'Arrow', await bytesOf('Arrow', 'o7'), 'replace')).rejects.toBeInstanceOf(LibraryError);
    expect(folder.files.get('Arrow.op')).toEqual(old);
  });
});

describe('removing an item from the library folder', () => {
  it('deletes its file and no other', async () => {
    const folder = new MemoryFolder();
    folder.put('Arrow.op', await bytesOf('Arrow'));
    folder.put('Button.op', await bytesOf('Button'));
    await removeFromLibrary(folder, 'Arrow.op');
    expect(folder.names).toEqual(['Button.op']);
  });

  it('has nothing to do for a file that has gone already', async () => {
    const folder = new MemoryFolder();
    await expect(removeFromLibrary(folder, 'Arrow.op')).resolves.toBeUndefined();
  });

  it('says so when the folder has gone', async () => {
    const folder = new MemoryFolder();
    folder.gone = true;
    await expect(removeFromLibrary(folder, 'Arrow.op')).rejects.toEqual(new LibraryError('“Arrow” could not be removed from the library.'));
  });
});

describe('renaming an item in the library folder', () => {
  it('leaves the same file under the new name, and nothing under the old', async () => {
    const folder = new MemoryFolder();
    const bytes = await bytesOf('Arrow');
    folder.put('Arrow.op', bytes);
    expect(await renameInLibrary(folder, 'Arrow.op', 'Big arrow?')).toEqual({ ok: true, fileName: 'Big arrow-.op' });
    expect(folder.names).toEqual(['Big arrow-.op']);
    expect(folder.files.get('Big arrow-.op')).toEqual(bytes);
  });

  it('has nothing to do for the name it has', async () => {
    const folder = new MemoryFolder();
    folder.put('Arrow.op', await bytesOf('Arrow'));
    expect(await renameInLibrary(folder, 'Arrow.op', ' Arrow ')).toEqual({ ok: true, fileName: 'Arrow.op' });
    expect(folder.names).toEqual(['Arrow.op']);
  });

  it('refuses a name with nothing in it, and one another item has', async () => {
    const folder = new MemoryFolder();
    folder.put('Arrow.op', await bytesOf('Arrow'));
    folder.put('Button.op', await bytesOf('Button'));
    expect(await renameInLibrary(folder, 'Arrow.op', ' ')).toEqual({ ok: false, why: 'no-name' });
    expect(await renameInLibrary(folder, 'Arrow.op', 'BUTTON')).toEqual({ ok: false, why: 'taken', fileName: 'Button.op' });
    expect(folder.names).toEqual(['Arrow.op', 'Button.op']);
  });

  it('refuses a change of capitals alone, which on a Mac would be the same file', async () => {
    const folder = new MemoryFolder();
    const bytes = await bytesOf('arrow');
    folder.put('arrow.op', bytes);
    expect(await renameInLibrary(folder, 'arrow.op', 'Arrow')).toEqual({ ok: false, why: 'capitals-only' });
    expect(folder.files.get('arrow.op')).toEqual(bytes);
  });

  it('refuses a name the disk holds to be the item’s own, or another’s, though it looks different, and loses nothing', async () => {
    const folder = new MemoryFolder();
    folder.asAMac = true;
    const mass = await bytesOf('Mass');
    const other = await bytesOf('Glass', 'o7');
    folder.put('Mass.op', mass);
    folder.put('Glass.op', other);
    expect(await renameInLibrary(folder, 'Mass.op', 'Maſs')).toEqual({ ok: false, why: 'taken', fileName: 'Maſs.op' });
    expect(await renameInLibrary(folder, 'Mass.op', 'Glaſs')).toEqual({ ok: false, why: 'taken', fileName: 'Glaſs.op' });
    expect(folder.names).toEqual(['Mass.op', 'Glass.op']);
    expect([folder.files.get('Mass.op'), folder.files.get('Glass.op')]).toEqual([mass, other]);
  });

  it('refuses a name a folder inside the folder has, and leaves that folder alone', async () => {
    const folder = new MemoryFolder();
    folder.put('Arrow.op', await bytesOf('Arrow'));
    folder.files.set('Pointer.op', 'folder');
    expect(await renameInLibrary(folder, 'Arrow.op', 'Pointer')).toEqual({ ok: false, why: 'taken', fileName: 'Pointer.op' });
    expect(folder.files.get('Pointer.op')).toBe('folder');
    expect(folder.names).toEqual(['Arrow.op', 'Pointer.op']);
  });

  it('keeps the item under its old name when the new file cannot be written', async () => {
    const folder = new MemoryFolder();
    const bytes = await bytesOf('Arrow');
    folder.put('Arrow.op', bytes);
    folder.unwritable.add('Pointer.op');
    await expect(renameInLibrary(folder, 'Arrow.op', 'Pointer')).rejects.toEqual(new LibraryError('“Arrow” could not be renamed.'));
    expect(folder.names).toEqual(['Arrow.op']);
    expect(folder.files.get('Arrow.op')).toEqual(bytes);
  });
});
