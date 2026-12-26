import { describe, expect, it, vi } from 'vitest';
import { CORE_SETTINGS } from '../../../src/settings/core';
import { FilesOnThisMac } from '../../../src/storage/disk';
import { Files } from '../../../src/ui/files';
import { Session } from '../../../src/ui/session.svelte';
import { Settings } from '../../../src/ui/settings.svelte';
import { measureText } from '../../helpers/editing';
import { firstWrongOf, seeds } from '../saving/runs';
import { play } from '../saving/world';
import type { Step } from '../saving/world';
import { handleTo } from './this-mac';
import type { Disk } from './this-mac';
import { app, beforeTheWindowIsPlayed, stepFor } from './window-app';

// The app's own saving, played in the world the rule of saving is played in: what is real and what stands in is said in `window-app.ts`.
vi.mock('../../../src/storage/autosave', async () => ({ Autosave: (await import('./this-mac')).Autosave }));
vi.mock('../../../src/model/blank', async (own) => (await import('./this-mac')).marked(await own()));
beforeTheWindowIsPlayed();

describe('the app’s own saving, played at random in the world the rule of saving is played in', () => {
  const playedFrom = seeds();
  it('keeps the contract through three thousand runs, with an add-on that keeps new lessons', async () => {
    expect(await firstWrongOf(playedFrom, 3000, (steps) => play(steps, app(true)), stepFor(true))).toBeNull();
  }, 120_000 * playedFrom.length);

  it('keeps the contract through three thousand runs, with no add-on, so that Save on a lesson kept nowhere asks for a file', async () => {
    expect(await firstWrongOf(playedFrom, 3000, (steps) => play(steps, app(false)), stepFor(false))).toBeNull();
  }, 120_000 * playedFrom.length);

  it('keeps it through: a lesson that came back with its file as the window was reloaded, saved with Save As to that same file, and with Save while that is still being written', async () => {
    const steps: Step[] = [{ a: 'open', kept: 0, saved: true }, { a: 'edit' }, { a: 'reload', lands: false }, { a: 'save-as' }, { a: 'choose', which: 0, place: 0 }, { a: 'edit' }, { a: 'save' }, { a: 'end', which: 0, worked: true }, { a: 'end', which: 0, worked: true }];
    expect(await play(steps, app(false))).toBeNull();
  });
});

describe('the Save window, as the File menu asks for it', () => {
  /** A window whose Save window does this, or that has none. */
  const windowWith = (showSaveFilePicker?: (options: object) => Promise<FileSystemFileHandle>): { session: Session; files: Files } => {
    vi.stubGlobal('window', { showSaveFilePicker });
    const session = new Session({ measureText, settings: new Settings(CORE_SETTINGS, () => ({ getItem: () => null, setItem: () => {}, removeItem: () => {} })) });
    return { session, files: new Files(session, new FilesOnThisMac()) };
  };
  const soon = (): Promise<void> => new Promise((turn) => setImmediate(turn));

  it('offers the lesson’s name as the file’s; closed without a choice, it saves nothing and says nothing, and the next Save asks again', async () => {
    const shown: object[] = [];
    const { session, files } = windowWith((options) => (shown.push(options), Promise.reject(new DOMException('The user aborted a request.', 'AbortError'))));
    files.save();
    await soon();
    expect(shown).toMatchObject([{ suggestedName: 'Untitled Lesson.op', startIn: 'documents' }]);
    expect([session.notice, session.isDirty, session.file]).toEqual([null, false, null]);
    files.saveAs();
    await soon();
    expect(shown).toHaveLength(2);
  });

  it('opens beside the lesson’s own file, once the lesson is kept in one', async () => {
    const shown: Array<{ startIn?: unknown }> = [];
    const disk: Disk = { written: async () => {}, read: () => new Uint8Array() };
    const { session, files } = windowWith(async (options) => (shown.push(options), handleTo({ name: 'Cells.op' }, disk)));
    files.save();
    await soon();
    const kept = session.file;
    expect(kept).not.toBeNull();
    files.saveAs();
    await soon();
    expect(shown[1]!.startIn).toBe(kept);
  });

  it('that could not be shown is said, and nothing is saved', async () => {
    const { session, files } = windowWith(() => Promise.reject(new TypeError('The window could not be shown.')));
    const logged = console.error;
    console.error = () => {};
    files.saveAs();
    await soon();
    console.error = logged;
    expect([session.notice, session.file]).toEqual(['The Save window could not be shown, so that save was not made.', null]);
  });

  it('in a browser that has none says that Google Chrome is needed', async () => {
    const { session, files } = windowWith();
    files.save();
    await soon();
    expect(session.notice).toBe('Opening and saving lesson files needs Google Chrome.');
  });
});
