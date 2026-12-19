import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { UsageError } from '../../../cli/engine.ts';
import { FolderStore } from '../../../mcp/store.ts';

/**
 * The folder of lessons the MCP server keeps, on a real disk. These hold that
 * nothing it is asked reaches outside the folder, and what it refuses. The
 * server's own tests hold the same through the tools, as Claude would ask.
 */

let place: string;
let folder: string;
let outside: string;
const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);
const text = (read: Uint8Array): string => new TextDecoder().decode(read);

beforeEach(() => {
  place = mkdtempSync(join(tmpdir(), 'op-store-'));
  folder = join(place, 'Lessons');
  outside = join(place, 'Elsewhere');
  mkdirSync(folder);
  mkdirSync(outside);
  writeFileSync(join(folder, 'Energy.op'), 'energy');
  writeFileSync(join(outside, 'Secret.op'), 'secret');
});
afterEach(() => rmSync(place, { recursive: true, force: true }));

const refusal = (call: Promise<unknown>): Promise<unknown> =>
  call.then(
    () => {
      throw new Error('It was not refused.');
    },
    (error: unknown) => error,
  );

describe('the folder of lessons', () => {
  it('lists the lesson files in it by ids that are not their paths, and reads one by its id', async () => {
    writeFileSync(join(folder, 'notes.txt'), 'not a lesson');
    const store = await FolderStore.open(folder);
    const lessons = await store.list();
    expect(lessons.map((lesson) => lesson.name)).toEqual(['Energy.op']);
    expect(lessons[0]!.id).toMatch(/^[0-9a-f]{16}$/);
    const read = await store.read(lessons[0]!.id);
    expect(text(read.bytes)).toBe('energy');
    expect(read.name).toBe('Energy.op');
  });

  it('lists no link, no folder and no hidden file, and reads none of them by any id', async () => {
    symlinkSync(join(outside, 'Secret.op'), join(folder, 'Linked.op'));
    symlinkSync(outside, join(folder, 'Linked folder.op'));
    mkdirSync(join(folder, 'Folder.op'));
    writeFileSync(join(folder, '.Hidden.op'), 'hidden');
    const store = await FolderStore.open(folder);
    expect((await store.list()).map((lesson) => lesson.name)).toEqual(['Energy.op']);
    for (const id of ['Linked.op', '../Elsewhere/Secret.op', join(outside, 'Secret.op'), '.Hidden.op', 'Folder.op', '..', '', 'Energy.op']) {
      const refused = await refusal(store.read(id));
      expect(refused, id).toBeInstanceOf(UsageError);
      expect((refused as Error).message).toContain('There is no lesson');
    }
  });

  it('reads no file put in a lesson’s place as a link after the folder was listed, and writes through none', async () => {
    const store = await FolderStore.open(folder);
    const [energy] = await store.list();
    const { revision } = await store.read(energy!.id);
    rmSync(join(folder, 'Energy.op'));
    symlinkSync(join(outside, 'Secret.op'), join(folder, 'Energy.op'));
    expect(await refusal(store.read(energy!.id))).toBeInstanceOf(UsageError);
    expect(await refusal(store.replace(energy!.id, bytes('changed'), revision))).toBeInstanceOf(UsageError);
    expect(readFileSync(join(outside, 'Secret.op'), 'utf8')).toBe('secret');
  });

  it('replaces a lesson with new bytes, and leaves nothing beside it', async () => {
    const store = await FolderStore.open(folder);
    const [energy] = await store.list();
    const { revision } = await store.read(energy!.id);
    const now = await store.replace(energy!.id, bytes('changed'), revision);
    const again = await store.read(energy!.id);
    expect(text(again.bytes)).toBe('changed');
    expect(again.revision).not.toBe(revision);
    expect(again.revision).toBe(now);
    expect(readdirSync(folder)).toEqual(['Energy.op']);
  });

  it('clears away, when it opens, what a save cut short left beside a lesson, and nothing else', async () => {
    const left = '.0b8d2f35-6f3c-4c3e-9a49-2f1d6a1e0c11.saving';
    writeFileSync(join(folder, left), 'half a lesson');
    writeFileSync(join(folder, '.notes'), 'mine');
    writeFileSync(join(folder, 'Plans.saving'), 'mine');
    mkdirSync(join(folder, '.1c9e3046-7a4d-4d4f-8b5a-3e2e7b2f1d22.saving'));
    symlinkSync(join(outside, 'Secret.op'), join(folder, '.2da04157-8b5e-4e50-9c6b-4f3f8c3a2e33.saving'));
    await FolderStore.open(folder);
    expect(readdirSync(folder).sort()).toEqual(['.1c9e3046-7a4d-4d4f-8b5a-3e2e7b2f1d22.saving', '.2da04157-8b5e-4e50-9c6b-4f3f8c3a2e33.saving', '.notes', 'Energy.op', 'Plans.saving']);
    expect(readFileSync(join(outside, 'Secret.op'), 'utf8')).toBe('secret');
  });

  it('refuses to replace a lesson that has changed since it was read, and leaves the change', async () => {
    const store = await FolderStore.open(folder);
    const [energy] = await store.list();
    const { revision } = await store.read(energy!.id);
    writeFileSync(join(folder, 'Energy.op'), 'changed in the app');
    const refused = await refusal(store.replace(energy!.id, bytes('from Claude'), revision));
    expect(refused).toBeInstanceOf(UsageError);
    expect((refused as Error).message).toContain('Energy.op is not that revision, so nothing was saved. Either it has changed since that revision was read, and saving would lose what changed it, or');
    expect(readFileSync(join(folder, 'Energy.op'), 'utf8')).toBe('changed in the app');
  });

  it('creates a lesson under a name, and never over one that is taken, in any capitals, by a file, a link or a folder', async () => {
    symlinkSync(join(outside, 'Secret.op'), join(folder, 'Linked.op'));
    symlinkSync(join(outside, 'Nowhere.op'), join(folder, 'Dangling.op'));
    mkdirSync(join(folder, 'Folder.op'));
    const store = await FolderStore.open(folder);
    const made = await store.create('Momentum.op', bytes('momentum'));
    expect(made.revision).toBe((await store.read(made.id)).revision);
    expect(made.name).toBe('Momentum.op');
    expect(text((await store.read(made.id)).bytes)).toBe('momentum');
    // A name written with a joiner is a name like any other.
    expect((await store.create('\u{1f469}\u200d\u{1f3eb} Class rules.op', bytes('rules'))).name).toBe('\u{1f469}\u200d\u{1f3eb} Class rules.op');

    const taken = ['Energy.op', 'Momentum.op', 'Linked.op', 'Dangling.op', 'Folder.op'];
    for (const name of taken) {
      const refused = await refusal(store.create(name, bytes('again')));
      expect(refused, name).toBeInstanceOf(UsageError);
      expect((refused as Error).message).toContain('already');
    }
    expect(readFileSync(join(folder, 'Energy.op'), 'utf8')).toBe('energy');
    expect(readFileSync(join(outside, 'Secret.op'), 'utf8')).toBe('secret');
    expect(readdirSync(outside)).toEqual(['Secret.op']);
    expect(readdirSync(folder).filter((name) => name.endsWith('.saving'))).toEqual([]);
  });

  it('refuses a name that is a path, is hidden, is not a lesson’s, or that a file could not have as it is', async () => {
    const store = await FolderStore.open(folder);
    const names = [
      '../Elsewhere/Escaped.op',
      'Sub/Lesson.op',
      join(outside, 'Absolute.op'),
      '..\\Escaped.op',
      '.Hidden.op',
      '.op',
      ' Spaced.op',
      'Spaced.op ',
      'Notes.txt',
      'Energy',
      'Line\nbreak.op',
      'Nul\u0000.op',
      'Colon:.op',
      'Energy\u200b.op',
      'Lesson\u202epo.txt.op',
      'Two\u2028lines.op',
      // A space just before the ending, which the app never gives a name, as it trims the title it is made from.
      'Energy .op',
      'Energy\u3000.op',
      `${'x'.repeat(260)}.op`,
    ];
    for (const name of names) {
      const refused = await refusal(store.create(name, bytes('x')));
      expect(refused, JSON.stringify(name)).toBeInstanceOf(UsageError);
    }
    // And the refusal says all that a name cannot have, so that the caller can tell which it was.
    const unseen = (await refusal(store.create('Energy\u200b.op', bytes('x')))) as Error;
    expect(unseen.message).toContain('a character that cannot be seen or that turns the text around, such as a zero-width space or a right-to-left override');
    expect(unseen.message).toContain('a space at its start or just before .op');
    expect(readdirSync(folder)).toEqual(['Energy.op']);
    expect(readdirSync(outside)).toEqual(['Secret.op']);
    expect(readdirSync(place).sort()).toEqual(['Elsewhere', 'Lessons']);
  });

  it('will not open on a folder that is not there', async () => {
    await expect(FolderStore.open(join(place, 'Missing'))).rejects.toThrow('There is no folder of lessons at');
    await expect(FolderStore.open(join(folder, 'Energy.op'))).rejects.toThrow('is not a folder');
  });
});
