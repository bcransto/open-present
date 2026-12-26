import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CORE_SETTINGS } from '../../../src/settings/core';
import { FilesOnThisMac } from '../../../src/storage/disk';
import { Autosaver } from '../../../src/ui/autosaver';
import { Session } from '../../../src/ui/session.svelte';
import { Settings } from '../../../src/ui/settings.svelte';
import { measureText } from '../../helpers/editing';

/**
 * The browser's storage, slow: each storing of a copy ends when the test says, so that a second can be asked
 * for while the first is under way. It holds whichever copy ended last, as the browser's does.
 */
const browser = vi.hoisted(() => ({ storings: [] as Array<{ pages: number; end: () => void; fail: () => void }>, holds: null as number | null, left: [] as Array<number | null> }));
vi.mock('../../../src/storage/autosave', () => ({
  Autosave: class {
    static async start(): Promise<unknown> {
      return new this();
    }
    readonly restored = null;
    save(snapshot: { lessonJson: string }): Promise<void> {
      const pages = (JSON.parse(snapshot.lessonJson) as { pages: unknown[] }).pages.length;
      return new Promise((done, failed) => browser.storings.push({ pages, end: () => ((browser.holds = pages), done()), fail: () => failed(new Error('The browser’s storage is full.')) }));
    }
    async clear(): Promise<void> {}
    async leave(): Promise<void> {
      browser.left.push(browser.holds);
    }
  },
}));

const soon = (): Promise<void> => new Promise((turn) => setImmediate(turn));
/** How many pages each copy had that the browser has been asked to store, in the order it was asked. */
const asked = (): number[] => browser.storings.map((each) => each.pages);

/** A window whose lesson has a change, so that there is a copy to store, with its storing begun at the browser. */
async function started(): Promise<{ session: Session; autosaver: Autosaver }> {
  const session = new Session({ measureText, settings: new Settings(CORE_SETTINGS, () => ({ getItem: () => null, setItem: () => {}, removeItem: () => {} })) });
  const autosaver = new Autosaver(session, new FilesOnThisMac());
  await autosaver.start(() => false);
  session.duplicatePage();
  return { session, autosaver };
}

beforeEach(() => {
  browser.storings.length = 0;
  browser.holds = null;
  browser.left.length = 0;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('the copy of the lesson that the browser stores', () => {
  // A copy is made as its storing begins, so two under way at once could end in either order, and the older be what is left.
  it('is stored one at a time, in the order asked: a second is not begun, nor made, until the first has ended, so the browser is left holding the later', async () => {
    const { session, autosaver } = await started();
    const first = autosaver.flush();
    await soon();
    session.duplicatePage();
    const second = autosaver.flush();
    await soon();
    expect(asked()).toEqual([2]);

    // Changed again while the second waits: the copy is of the lesson as it is when its turn comes.
    session.duplicatePage();
    browser.storings[0]!.end();
    await soon();
    expect(asked()).toEqual([2, 4]);
    browser.storings[1]!.end();
    await Promise.all([first, second]);
    expect(browser.holds).toBe(4);
  });

  it('is stored in its turn when it is asked to be kept, which says whether it is there; and one that fails does not stop the next', async () => {
    const { session, autosaver } = await started();
    void autosaver.flush();
    await soon();
    session.duplicatePage();
    const kept = autosaver.keep();
    const after = autosaver.keep();
    await soon();
    expect(asked()).toEqual([2]);
    browser.storings[0]!.end();
    await soon();
    expect(asked()).toEqual([2, 3]);
    browser.storings[1]!.fail();
    expect(await kept).toBe(false);
    await soon();
    expect(asked()).toEqual([2, 3, 3]);
    browser.storings[2]!.end();
    expect(await after).toBe(true);
    expect(browser.holds).toBe(3);
  });

  // It is stored as the window is about to go, with nobody to hear of it: a storing that fails must not be a fault that stops what follows.
  it('that cannot be stored as the window goes is written down for whoever mends the app and is no fault to the window: the storing ends, and the next copy is stored', async () => {
    const { session, autosaver } = await started();
    const first = autosaver.flush();
    await soon();
    browser.storings[0]!.fail();
    await expect(first).resolves.toBeUndefined();
    expect(vi.mocked(console.warn).mock.calls).toEqual([['The lesson could not be autosaved.', new Error('The browser’s storage is full.')]]);
    expect(browser.holds).toBeNull();

    session.duplicatePage();
    const second = autosaver.flush();
    await soon();
    expect(asked()).toEqual([2, 3]);
    browser.storings[1]!.end();
    await second;
    expect(browser.holds).toBe(3);
  });

  // Left before it is stored, the lesson the next window has would be an older one than the teacher last saw.
  it('is stored as it stands before the lesson is left for another window, after whatever storing is under way', async () => {
    const { session, autosaver } = await started();
    void autosaver.flush();
    await soon();
    session.duplicatePage();
    const left = autosaver.leave();
    browser.storings[0]!.end();
    await soon();
    expect([asked(), browser.left]).toEqual([[2, 3], []]);
    browser.storings[1]!.end();
    await left;
    expect(browser.left).toEqual([3]);
  });
});
