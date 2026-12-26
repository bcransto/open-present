import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CORE_SETTINGS } from '../../../src/settings/core';
import { FilesOnThisMac } from '../../../src/storage/disk';
import type { NewPlace } from '../../../src/ui/elsewhere';
import { Files } from '../../../src/ui/files';
import { Session } from '../../../src/ui/session.svelte';
import { Settings } from '../../../src/ui/settings.svelte';
import { measureText } from '../../helpers/editing';

/** What the teacher has been asked, with what they answer. */
let questions: string[];
let answers: boolean;

beforeEach(() => {
  questions = [];
  answers = true;
  vi.stubGlobal('window', { confirm: (question: string) => (questions.push(question), answers) });
});

/** A window, with what its page is told to do written down in the order it was told. */
function aWindow(): { session: Session; files: Files; page: { leave(): Promise<void>; openPlainly(): void }; done: string[] } {
  const session = new Session({ measureText, settings: new Settings(CORE_SETTINGS, () => ({ getItem: () => null, setItem: () => {}, removeItem: () => {} })) });
  const done: string[] = [];
  const page = { leave: async () => void done.push(`left ${session.lesson.pages.length} pages`), openPlainly: () => void done.push('opened plainly') };
  return { session, files: new Files(session, new FilesOnThisMac()), page, done };
}

const soon = (): Promise<void> => new Promise((turn) => setImmediate(turn));

/** A place an add-on makes a new lesson in, with what was sent to it, and how the sending ends. */
function aPlace(): { place: NewPlace; sent: Uint8Array[]; end: (error?: Error) => void } {
  const sent: Uint8Array[] = [];
  let end!: (error?: Error) => void;
  const made = new Promise<void>((works, fails) => (end = (error) => (error ? fails(error) : works())));
  const elsewhere = { name: 'Cells.op', kept: { by: 'an-add-on', where: 'Cells' }, save: async () => {} };
  return { sent, end, place: { name: 'Cells.op', make: async (bytes) => (sent.push(bytes), await made, { place: elsewhere }) } };
}

describe('a new lesson that the page was opened to begin', () => {
  it('is begun at once over a lesson with nothing unsaved, which is left first for a page opened plainly', async () => {
    const { session, files, page, done } = aWindow();
    session.open({ lesson: { ...session.lesson, title: 'The last' }, assets: new Map() });
    await files.beginNewLesson(page);
    expect(questions).toEqual([]);
    expect(done).toEqual(['left 1 pages']);
    expect([session.name, session.isDirty, session.notice]).toEqual(['Untitled Lesson', false, null]);
  });

  it('is asked about over changes that are not saved, in the words of File > New Lesson; with Cancel nothing is left or begun, and no place is asked for', async () => {
    const { session, files, page, done } = aWindow();
    session.duplicatePage();
    answers = false;
    const where = vi.fn(async () => aPlace().place);
    await files.beginNewLesson(page, where);
    files.newLesson();
    expect(questions).toHaveLength(2);
    expect(questions[0]).toBe(questions[1]);
    expect(where).not.toHaveBeenCalled();
    expect(done).toEqual([]);
    expect(session.lesson.pages).toHaveLength(2);
  });

  it('is asked about again if the lesson was changed while the place was asked for, or while it was being left', async () => {
    const { session, files, page } = aWindow();
    await files.beginNewLesson(page, async () => (session.duplicatePage(), (answers = false), aPlace().place));
    expect(questions).toHaveLength(1);
    expect(session.lesson.pages).toHaveLength(2);

    const second = aWindow();
    questions = [];
    second.page.leave = async () => second.session.duplicatePage();
    await second.files.beginNewLesson(second.page);
    expect(questions).toHaveLength(1);
    expect(second.session.lesson.pages).toHaveLength(2);
  });

  it('for a place, with none given and nothing in the window, opens the page plainly, which has the last lesson, and does no more', async () => {
    const { files, page, done } = aWindow();
    let over = false;
    void files.beginNewLesson(page, async () => null).then(() => (over = true));
    await soon();
    expect(done).toEqual(['opened plainly']);
    expect(over).toBe(false);
  });

  it('for a place, with none given over a lesson in the window, leaves that lesson where it is', async () => {
    const { session, files, page, done } = aWindow();
    session.duplicatePage();
    await files.beginNewLesson(page, async () => null);
    expect(done).toEqual([]);
    expect(session.lesson.pages).toHaveLength(2);
  });

  it('for a place, is saved there as any new lesson is, once, with nothing more asked, and is kept there once it is made and not before', async () => {
    const { session, files, page } = aWindow();
    const ask = vi.fn(async () => null);
    session.offerToKeepNew(ask);
    const { place, sent, end } = aPlace();
    await files.beginNewLesson(page, async () => place);
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(session.elsewhere).toBeNull();
    // Save meanwhile: the lesson is on its way there, so it is no second place, and nothing is asked.
    session.save();
    await soon();
    end();
    await vi.waitFor(() => expect(session.elsewhere?.name).toBe('Cells.op'));
    expect(sent).toHaveLength(1);
    expect(ask).not.toHaveBeenCalled();
    expect(session.isDirty).toBe(false);
  });

  it('for a place that cannot be made, is said not to have been saved, and is kept nowhere: Save asks', async () => {
    const { session, files, page } = aWindow();
    const ask = vi.fn(async () => null);
    session.offerToKeepNew(ask);
    const { place, end } = aPlace();
    await files.beginNewLesson(page, async () => place);
    end(Object.assign(new Error('Not made.'), { advice: '' }));
    await vi.waitFor(() => expect(session.notice).toContain('Not made.'));
    expect(session.elsewhere).toBeNull();
    session.save();
    await vi.waitFor(() => expect(ask).toHaveBeenCalledTimes(1));
  });
});
