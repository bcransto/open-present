import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { UsageError } from '../../../cli/engine.ts';
import { FolderStore } from '../../../mcp/store.ts';
import { bytes, lessonStoreContract, refusal, text } from './store-contract.ts';

/**
 * The folder of lessons the MCP server keeps, on a real disk. These hold that
 * nothing it is asked reaches outside the folder, and what it refuses. The
 * server's own tests hold the same through the tools, as Claude would ask.
 */

lessonStoreContract('a folder of lessons', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'op-store-'));
  writeFileSync(join(folder, 'Energy.op'), 'energy');
  const store = await FolderStore.open(folder);
  return {
    store,
    put: async (name, saved) => writeFileSync(join(folder, name), saved),
    contentsOf: async (name) => (existsSync(join(folder, name)) ? [new Uint8Array(readFileSync(join(folder, name)))] : []),
    names: async () => readdirSync(folder).sort(),
    end: async () => rmSync(folder, { recursive: true, force: true }),
  };
});

let place: string;
let folder: string;
let outside: string;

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

describe('the folder of lessons', () => {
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

  it('creates a lesson under a name, and never over one that is taken, in any capitals, by a file, a link or a folder', async () => {
    symlinkSync(join(outside, 'Secret.op'), join(folder, 'Linked.op'));
    symlinkSync(join(outside, 'Nowhere.op'), join(folder, 'Dangling.op'));
    mkdirSync(join(folder, 'Folder.op'));
    const store = await FolderStore.open(folder);
    const made = await store.create('Momentum.op', bytes('momentum'));
    expect(made.revision).toBe((await store.read(made.id!)).revision);
    expect(made.name).toBe('Momentum.op');
    expect(text((await store.read(made.id!)).bytes)).toBe('momentum');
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

  it('will not open on a folder that is not there', async () => {
    await expect(FolderStore.open(join(place, 'Missing'))).rejects.toThrow('There is no folder of lessons at');
    await expect(FolderStore.open(join(folder, 'Energy.op'))).rejects.toThrow('is not a folder');
  });
});
