import { describe, expect, it } from 'vitest';
import { findOnThisMac, isLesson } from '../../../../src/addons/drive-link/on-this-mac';
import type { Folder } from '../../../../src/addons/drive-link/on-this-mac';

type Tree = { [name: string]: Tree | 'file' };

/** A folder on disk, as Chrome gives it, holding this tree. */
function folder(name: string, tree: Tree): Folder<{ name: string }> {
  const missing = () => new DOMException(`${name} has no such entry`, 'NotFoundError');
  const wrongKind = () => new DOMException('wrong kind', 'TypeMismatchError');
  return {
    name,
    getDirectoryHandle: async (child) => {
      const entry = tree[child];
      if (entry === undefined) throw missing();
      if (entry === 'file') throw wrongKind();
      return folder(child, entry);
    },
    getFileHandle: async (child) => {
      const entry = tree[child];
      if (entry === undefined) throw missing();
      if (entry !== 'file') throw wrongKind();
      return { name: child };
    },
  };
}

const MY_DRIVE = folder('My Drive', {
  Science: { OpenPresent: { 'sample_lesson.op': 'file', Old: {} } },
  'loose.op': 'file',
});

describe('a Drive file on this Mac', () => {
  it('is found down its folders from My Drive', async () => {
    const found = await findOnThisMac(MY_DRIVE, ['Science', 'OpenPresent', 'sample_lesson.op']);
    expect(found).toMatchObject({ kind: 'file', handle: { name: 'sample_lesson.op' } });
    expect(await findOnThisMac(MY_DRIVE, ['loose.op'])).toMatchObject({ kind: 'file', handle: { name: 'loose.op' } });
  });

  it('says which name is not there, and how far it got', async () => {
    expect(await findOnThisMac(MY_DRIVE, ['Science', 'OpenPresent', 'new.op'])).toEqual({ kind: 'missing', name: 'new.op', folders: ['Science', 'OpenPresent'] });
    expect(await findOnThisMac(MY_DRIVE, ['Maths', 'a.op'])).toEqual({ kind: 'missing', name: 'Maths', folders: [] });
  });

  it('is not a folder of the same name, nor found through a file', async () => {
    expect(await findOnThisMac(MY_DRIVE, ['Science', 'OpenPresent', 'Old'])).toMatchObject({ kind: 'missing', name: 'Old' });
    expect(await findOnThisMac(MY_DRIVE, ['loose.op', 'x.op'])).toMatchObject({ kind: 'missing', name: 'loose.op' });
  });

  it('lets any other trouble through', async () => {
    const broken: Folder<{ name: string }> = { ...MY_DRIVE, getFileHandle: async () => Promise.reject(new DOMException('no', 'NotAllowedError')) };
    await expect(findOnThisMac(broken, ['loose.op'])).rejects.toThrow('no');
  });

  it('knows a lesson by its name', () => {
    expect(isLesson('sample_lesson.op')).toBe(true);
    expect(isLesson('LESSON.OP')).toBe(true);
    expect(isLesson('notes.docx')).toBe(false);
    expect(isLesson('op')).toBe(false);
  });
});
