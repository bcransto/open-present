import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FolderStore } from '../../../mcp/store.ts';

/**
 * A save that fails as it is moved into place, as one can on a full or
 * failing disk. The disk is made to fail here, in a file of its own, as
 * nothing else can make it fail at that moment.
 */
const failing = vi.hoisted(() => ({ rename: false }));
vi.mock('node:fs/promises', async (original) => {
  const real = await original<typeof import('node:fs/promises')>();
  return {
    ...real,
    rename: (...args: Parameters<typeof real.rename>) => (failing.rename ? Promise.reject(Object.assign(new Error('EIO: i/o error, rename'), { code: 'EIO' })) : real.rename(...args)),
  };
});

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'op-store-'));
  writeFileSync(join(folder, 'Energy.op'), 'energy');
});
afterEach(() => {
  failing.rename = false;
  rmSync(folder, { recursive: true, force: true });
});

it('leaves nothing beside a lesson when it cannot be moved into place, and the lesson as it was', async () => {
  const store = await FolderStore.open(folder);
  const [energy] = await store.list();
  const { revision } = await store.read(energy!.id);
  failing.rename = true;
  await expect(store.replace(energy!.id, new TextEncoder().encode('changed'), revision)).rejects.toThrow('EIO');
  expect(readdirSync(folder)).toEqual(['Energy.op']);
  expect(readFileSync(join(folder, 'Energy.op'), 'utf8')).toBe('energy');
});
