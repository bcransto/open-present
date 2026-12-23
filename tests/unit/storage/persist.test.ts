import { describe, expect, it } from 'vitest';
import { keepStorage } from '../../../src/storage/persist';
import type { StorageKeeper } from '../../../src/storage/persist';

/** A stand-in for the browser's `navigator.storage`, which says what it was asked. */
function keeper(already: boolean, agrees: boolean): StorageKeeper & { asked: number } {
  const it = {
    asked: 0,
    persisted: async () => already,
    persist: async () => {
      it.asked += 1;
      return agrees;
    },
  };
  return it;
}

describe('asking the browser to keep what is kept on this Mac', () => {
  it('asks once where it has not agreed, and says whether it agrees', async () => {
    const yes = keeper(false, true);
    expect(await keepStorage(yes)).toBe('kept');
    expect(yes.asked).toBe(1);
    expect(await keepStorage(keeper(false, false))).toBe('not kept');
  });

  it('does not ask again where it has agreed already, as some browsers ask the teacher', async () => {
    const already = keeper(true, true);
    expect(await keepStorage(already)).toBe('kept');
    expect(already.asked).toBe(0);
  });

  it('says it cannot be asked in a browser that has no way to ask', async () => {
    expect(await keepStorage(undefined)).toBe('cannot ask');
    expect(await keepStorage({})).toBe('cannot ask');
  });

  it('takes a browser that fails to answer as not keeping it, and does not throw', async () => {
    const failing: StorageKeeper = {
      persisted: async () => false,
      persist: () => Promise.reject(new DOMException('The page may not ask.', 'NotAllowedError')),
    };
    expect(await keepStorage(failing)).toBe('not kept');
    const throwing: StorageKeeper = {
      persisted: () => {
        throw new TypeError('Not in this context.');
      },
      persist: async () => true,
    };
    expect(await keepStorage(throwing)).toBe('not kept');
  });
});
