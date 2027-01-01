import { describe, expect, it } from 'vitest';
import { readLessonFile } from '../../../src/format';
import { addObject } from '../../../src/model';
import { NOT_OF_KEEPING } from '../../../src/saving/rule';
import { CORE_SETTINGS } from '../../../src/settings/core';
import type { FileOnThisMac } from '../../../src/storage/disk';
import type { KeptOnThisMac } from '../../../src/storage/remembered';
import type { Elsewhere, Saved } from '../../../src/ui/elsewhere';
import { Session } from '../../../src/ui/session.svelte';
import { Settings } from '../../../src/ui/settings.svelte';
import { measureText } from '../../helpers/editing';
import { forTeacher } from './this-mac';

/**
 * The session carrying out the rule of saving (`src/saving/rule.ts`), step by step, for what the session adds
 * of its own in carrying it out. The rule itself is held to its contract by a test of its own, and the session
 * with the File menu and the files of this Mac is played at random against that contract in
 * `window-saving.test.ts`. Here the files and places are stand-ins, with no window, no disk and no add-on.
 */

function storage(): KeptOnThisMac {
  const held: Record<string, string> = {};
  return { getItem: (key) => held[key] ?? null, setItem: (key, value) => void (held[key] = value), removeItem: (key) => void delete held[key] };
}

function session(): Session {
  return new Session({ measureText, settings: new Settings(CORE_SETTINGS, storage) });
}

/** A file on this Mac, as much as the session asks of one. */
const file = (name: string) => ({ name }) as FileOnThisMac;

/** A write, a save or a making that ends when the test says, as a slow disk or a slow Drive does. */
interface Held<T> {
  readonly bytes: Uint8Array;
  works(value: T): void;
  fails(error: unknown): void;
}

/** The File menu's hands, stood in for: the Save window chooses what the test says, and every write waits to be ended. */
function hands(window: Session): { choose: FileOnThisMac | null; asked: number; writes: Array<Held<void> & { to: FileOnThisMac; slow(message: string, advice: string): void }> } {
  const disk = { choose: null as FileOnThisMac | null, asked: 0, writes: [] as Array<Held<void> & { to: FileOnThisMac; slow(message: string, advice: string): void }> };
  window.saveFilesWith({
    where: async () => {
      disk.asked += 1;
      return disk.choose;
    },
    write: (to, bytes, slow) => new Promise((works, fails) => disk.writes.push({ to, bytes, slow, works, fails })),
  });
  return disk;
}

/** A place an add-on keeps a lesson in, which says this of itself, and whose saves wait to be ended. */
function place(name: string, where: unknown = name): Elsewhere & { where: unknown; saves: Array<Held<Saved | void>> } {
  const made = {
    name,
    where,
    saves: [] as Array<Held<Saved | void>>,
    get kept() {
      return { by: 'an-add-on', where: made.where };
    },
    save: (bytes: Uint8Array) => new Promise<Saved | void>((works, fails) => made.saves.push({ bytes, works, fails })),
  };
  return made;
}

/** Lets everything that was waiting on a promise go on. */
const soon = async (): Promise<void> => {
  for (let turn = 0; turn < 20; turn++) await Promise.resolve();
};

/** Another lesson put in the window, as New Lesson or File > Open does. */
const replace = (window: Session): void => window.open({ lesson: { ...window.lesson, title: 'Another' }, assets: new Map() }, { unsaved: true });

describe('a save, as the session carries it out', () => {
  it('writes the lesson with the title its file’s name gives it, and changes nothing of the lesson in the window until the write has worked', async () => {
    const window = session();
    const disk = hands(window);
    window.duplicatePage();
    disk.choose = file('Cells.op');
    window.saveAs();
    await soon();
    expect(disk.asked).toBe(1);
    expect(disk.writes.map((write) => write.to)).toEqual([disk.choose]);
    expect(readLessonFile(disk.writes[0]!.bytes).lesson.title).toBe('Cells');
    expect([window.lesson.title, window.name, window.isDirty, window.file]).toEqual(['Untitled Lesson', 'Untitled Lesson', true, null]);

    disk.writes[0]!.works();
    await soon();
    expect([window.lesson.title, window.name, window.isDirty, window.file]).toEqual(['Cells', 'Cells', false, disk.choose]);
  });

  it('that worked leaves a lesson changed since it was written still to be saved', async () => {
    const window = session();
    const disk = hands(window);
    disk.choose = file('Cells.op');
    window.save();
    await soon();
    window.duplicatePage();
    disk.writes[0]!.works();
    await soon();
    expect(window.isDirty).toBe(true);
    expect(window.file).toBe(disk.choose);
  });

  it('that worked leaves what is selected selected, and the page in view in view', async () => {
    const window = session();
    const disk = hands(window);
    window.duplicatePage();
    const pageId = window.lesson.pages[window.pageIndex]!.id;
    window.run(addObject(pageId, { id: 'o1', type: 'text', layer: 'middle', z: 1, x: 10, y: 20, width: 200, text: 'Cells', fontSize: 14, bold: false, italic: false, align: 'left', color: '#000000' }));
    window.select(['o1']);
    disk.choose = file('Cells.op');
    window.save();
    await soon();
    disk.writes[0]!.works();
    await soon();
    expect([window.isDirty, window.selection, window.pageIndex]).toEqual([false, ['o1'], 1]);
  });

  it('that failed leaves the lesson as it was, name and all, and tells the teacher in the error’s own words with what they can do', async () => {
    const window = session();
    const disk = hands(window);
    window.duplicatePage();
    disk.choose = file('Cells.op');
    window.save();
    await soon();
    disk.writes[0]!.fails(forTeacher('“Cells.op” could not be saved.', 'Use Save As to save a copy somewhere else.'));
    await soon();
    expect(window.notice).toBe('“Cells.op” could not be saved. Use Save As to save a copy somewhere else.');
    expect([window.name, window.isDirty, window.file]).toEqual(['Untitled Lesson', true, null]);
  });

  it('that failed for no reason written for the teacher says which file could not be saved', async () => {
    const window = session();
    const disk = hands(window);
    disk.choose = file('Cells.op');
    window.save();
    await soon();
    const logged = console.error;
    console.error = () => {};
    disk.writes[0]!.fails(new TypeError('undefined is not a function'));
    await soon();
    console.error = logged;
    expect(window.notice).toBe('“Cells.op” could not be saved.');
  });

  it('that whatever writes the file says is taking long is said to the teacher, and no longer once it has ended', async () => {
    const window = session();
    const disk = hands(window);
    disk.choose = file('Cells.op');
    window.save();
    await soon();
    disk.writes[0]!.slow('“Cells.op” is taking a long time to save.', 'Save As saves the lesson somewhere else meanwhile.');
    expect(window.notice).toBe('“Cells.op” is taking a long time to save. Save As saves the lesson somewhere else meanwhile.');
    disk.writes[0]!.works();
    await soon();
    expect([window.notice, window.isDirty]).toEqual([null, false]);
  });

  it('that is taking long while a notice that another save failed is showing is said to be once that notice has gone', async () => {
    const window = session();
    const disk = hands(window);
    disk.choose = file('Cells.op');
    window.save();
    await soon();
    disk.writes[0]!.works();
    await soon();
    window.duplicatePage();
    window.save();
    disk.choose = file('Copy.op');
    window.saveAs();
    await soon();
    disk.writes[2]!.fails(forTeacher('“Copy.op” could not be saved.', 'Use Save As to save a copy somewhere else.'));
    await soon();
    disk.writes[1]!.slow('“Cells.op” is taking a long time to save.', 'Save As saves the lesson somewhere else meanwhile.');
    expect(window.notice).toBe('“Copy.op” could not be saved. Use Save As to save a copy somewhere else.');
    window.dismissNotice();
    expect(window.notice).toBe('“Cells.op” is taking a long time to save. Save As saves the lesson somewhere else meanwhile.');
    disk.writes[1]!.works();
    await soon();
    expect([window.notice, window.isDirty]).toEqual([null, false]);
  });

  it('is not made, nor asked a place for, of a lesson this version cannot save, and the teacher is told why', async () => {
    const window = session();
    const disk = hands(window);
    window.open({ lesson: window.lesson, assets: new Map() }, { readOnly: true });
    for (const press of [() => window.save(), () => window.saveAs(), () => window.saveNew()]) {
      window.dismissNotice();
      press();
      await soon();
      expect(window.notice).toBe('This lesson was saved by a newer version of OpenPresent, and this version cannot save it.');
    }
    expect(disk.asked).toBe(0);
  });

  it('takes in the words being typed when Save is pressed, and closes that box then: a save that waited leaves a box begun since as it is', async () => {
    const window = session();
    const disk = hands(window);
    const typing = (): { commits: number } => {
      const box = { commits: 0 };
      window.beginEditing({ commit: () => ((box.commits += 1), window.endEditing()), restyle: () => {}, format: () => {}, link: () => {}, color: () => {}, resume: () => {}, undo: () => {}, redo: () => {} }, null, window.textStyle);
      return box;
    };
    disk.choose = file('Cells.op');
    window.save();
    await soon();
    disk.writes[0]!.works();
    await soon();

    window.save();
    await soon();
    const first = typing();
    // Pressed while a write is under way: this save waits its turn, and the box is closed now.
    window.save();
    expect(first.commits).toBe(1);
    expect(window.isEditing).toBe(false);

    const second = typing();
    disk.writes[1]!.works();
    await soon();
    // The save that waited has begun, and the box begun since is as it was.
    expect(disk.writes).toHaveLength(3);
    expect(second.commits).toBe(0);
    expect(window.isEditing).toBe(true);
  });

  it('has what is stored of the lesson brought up to date each time one ends, as part of taking it in', async () => {
    const window = session();
    const disk = hands(window);
    let stored = 0;
    window.whenSaved(() => (stored += 1));
    disk.choose = file('Cells.op');
    window.save();
    await soon();
    expect(stored).toBe(0);
    disk.writes[0]!.works();
    await soon();
    expect(stored).toBe(1);
    const drive = place('Cells.op');
    window.open({ lesson: window.lesson, assets: new Map() }, { elsewhere: drive, readOnly: false });
    window.save();
    await soon();
    drive.saves[0]!.works();
    await soon();
    expect(stored).toBe(2);
  });

  it('in a place of an add-on’s tells whoever saved it, once it is taken in, whether the lesson is kept there: it is not if another lesson is in the window by then', async () => {
    const window = session();
    hands(window);
    const drive = place('Cells.op');
    window.open({ lesson: window.lesson, assets: new Map() }, { elsewhere: drive, readOnly: false });
    const told: Array<[kept: boolean, saved: boolean]> = [];
    const after: Saved = (kept) => void told.push([kept, !window.isDirty]);
    window.duplicatePage();
    window.save();
    await soon();
    drive.saves[0]!.works(after);
    await soon();
    // Told after the lesson was marked as saved.
    expect(told).toEqual([[true, true]]);

    window.duplicatePage();
    window.save();
    await soon();
    // The same place again, as when its file is opened afresh: but it is another lesson.
    window.open({ lesson: { ...window.lesson, title: 'Another' }, assets: new Map() }, { elsewhere: drive, readOnly: false });
    drive.saves[1]!.works(after);
    await soon();
    expect(told).toEqual([[true, true], [false, false]]);
  });

  it('with Save As is to a file on this Mac, though an add-on keeps new lessons, and a lesson an add-on kept is from then on kept in that file alone', async () => {
    const window = session();
    const disk = hands(window);
    let askedOfAddOn = 0;
    window.offerToKeepNew(async () => ((askedOfAddOn += 1), null));
    const drive = place('Cells.op');
    window.open({ lesson: window.lesson, assets: new Map() }, { elsewhere: drive, readOnly: false });
    disk.choose = file('OnMac.op');
    window.saveAs();
    await soon();
    expect([disk.asked, askedOfAddOn]).toEqual([1, 0]);
    disk.writes[0]!.works();
    await soon();
    expect([window.file, window.elsewhere, window.keptElsewhere, window.name]).toEqual([disk.choose, null, null, 'OnMac']);
  });

  it('as new, in a place an add-on is to make, is kept in the place that was made, under its name there', async () => {
    const window = session();
    hands(window);
    const drive = place('Plants.op');
    const makings: Array<Held<{ place: Elsewhere; after?: Saved }>> = [];
    const told: boolean[] = [];
    window.offerToKeepNew(async () => ({ name: 'Plants.op', make: (bytes) => new Promise((works, fails) => makings.push({ bytes, works, fails })) }));
    window.saveNew();
    await soon();
    expect(readLessonFile(makings[0]!.bytes).lesson.title).toBe('Plants');
    expect(window.elsewhere).toBeNull();
    makings[0]!.works({ place: drive, after: (kept) => void told.push(kept) });
    await soon();
    expect([window.elsewhere, window.file, window.name, window.isDirty]).toEqual([drive, null, 'Plants', false]);
    expect(told).toEqual([true]);
    // And Save from then on goes to the place that was made.
    window.save();
    await soon();
    expect(drive.saves).toHaveLength(1);
  });

  it('with no add-on that keeps new lessons, is not made as new, and Save on a lesson kept nowhere asks for a file', async () => {
    const window = session();
    const disk = hands(window);
    window.saveNew();
    await soon();
    expect(disk.asked).toBe(0);
    window.save();
    await soon();
    expect(disk.asked).toBe(1);
  });

  it('whose asking of where to save goes wrong is not made, and holds nothing up', async () => {
    const window = session();
    const disk = hands(window);
    const logged = console.error;
    console.error = () => {};
    window.offerToKeepNew(() => Promise.reject(new Error('The window could not be shown.')));
    window.save();
    await soon();
    console.error = logged;
    window.offerToKeepNew(null);
    disk.choose = file('Cells.op');
    window.save();
    await soon();
    expect(disk.writes).toHaveLength(1);
  });

  it('leaves the lesson marked as not saved when the place it is kept in has just been written with another lesson', async () => {
    const window = session();
    const disk = hands(window);
    const there = file('Cells.op');
    disk.choose = there;
    window.save();
    await soon();
    // The file is opened as a lesson while the lesson before is still being written to it.
    window.open({ lesson: { ...window.lesson, title: 'Cells' }, assets: new Map() }, { handle: there });
    expect(window.isDirty).toBe(false);
    disk.writes[0]!.works();
    await soon();
    expect(window.isDirty).toBe(true);
    expect(window.file).toBe(there);
  });
});

describe('what the teacher is told, which the rule of saving keeps', () => {
  it('is shown and dismissed as asked; and words that the lesson has been changed since its file was written go when a save there has all of it, when a Save As elsewhere works, and when the change is undone', async () => {
    const window = session();
    const disk = hands(window);
    window.showNotice('What is on the clipboard cannot be pasted.', NOT_OF_KEEPING);
    expect(window.notice).toBe('What is on the clipboard cannot be pasted.');
    window.dismissNotice();
    expect(window.notice).toBeNull();

    const cells = (disk.choose = file('Cells.op'));
    window.save();
    await soon();
    disk.writes[0]!.works();
    await soon();
    // Said when nothing has changed since, they are not shown.
    window.showNotice('Only some of “Cells.op” is saved.', { changedSince: cells });
    expect(window.notice).toBeNull();
    window.duplicatePage();
    window.showNotice('Only some of “Cells.op” is saved.', { changedSince: cells });
    expect(window.notice).toBe('Only some of “Cells.op” is saved.');
    window.save();
    await soon();
    disk.writes[1]!.works();
    await soon();
    expect(window.notice).toBeNull();

    // A Save As elsewhere that works: the lesson is kept there, all of it.
    window.duplicatePage();
    window.showNotice('Only some of “Cells.op” is saved.', { changedSince: cells });
    const copy = (disk.choose = file('Copy.op'));
    window.saveAs();
    await soon();
    expect(window.notice).toBe('Only some of “Cells.op” is saved.');
    disk.writes[2]!.works();
    await soon();
    expect([window.notice, window.file, window.isDirty]).toEqual([null, copy, false]);

    // The change undone: the lesson is as its file holds it. Changed again, the words are not said again.
    window.duplicatePage();
    window.showNotice('Only some of “Copy.op” is saved.', { changedSince: copy });
    window.undo();
    expect([window.notice, window.isDirty]).toEqual([null, false]);
    window.redo();
    expect([window.notice, window.isDirty]).toEqual([null, true]);
  });

  it('on where the lesson is kept, as that it is kept nowhere, stays through a change to the lesson and the undoing of it, and goes as a Save As for the lesson is given its file', async () => {
    const window = session();
    const disk = hands(window);
    window.showNotice('“Cells” in this window is no longer kept in Google Drive. Save will ask where to keep this lesson.', { kept: null });
    window.duplicatePage();
    window.undo();
    expect(window.notice).toBe('“Cells” in this window is no longer kept in Google Drive. Save will ask where to keep this lesson.');
    disk.choose = file('Cells.op');
    window.saveAs();
    await soon();
    // The file is being written: Save would go into it now, and ask nothing.
    expect(window.notice).toBeNull();
    disk.writes[0]!.works();
    await soon();
    expect([window.notice, window.file]).toEqual([null, disk.choose]);
  });

  it('is nothing once another lesson is in the window', () => {
    const window = session();
    window.showNotice('“Cells.op” could not be saved.', NOT_OF_KEEPING);
    replace(window);
    expect(window.notice).toBeNull();
  });
});

describe('what a lesson says of where an add-on keeps it', () => {
  it('is what its place says now, and still what that place says once an add-on has let it go', () => {
    const window = session();
    const drive = place('Cells.op', { version: 1 });
    window.keepElsewhere(drive);
    expect(window.keptElsewhere).toEqual({ by: 'an-add-on', where: { version: 1 } });
    drive.where = { version: 2 };
    expect(window.keptElsewhere).toEqual({ by: 'an-add-on', where: { version: 2 } });

    window.leaveElsewhere(drive);
    expect(window.elsewhere).toBeNull();
    expect(window.keptElsewhere).toEqual({ by: 'an-add-on', where: { version: 2 } });
    // A save that was under way when the add-on let go finishes, and the place says the newer version: so does the lesson.
    drive.where = { version: 3 };
    expect(window.keptElsewhere).toEqual({ by: 'an-add-on', where: { version: 3 } });
  });

  it('is stored again when a save to a place ends after the add-on let go of the lesson, since that place has then learned more', async () => {
    const window = session();
    hands(window);
    let stored = 0;
    window.whenSaved(() => void (stored += 1));
    const drive = place('Cells.op', { version: 1 });
    window.keepElsewhere(drive);
    window.duplicatePage();
    window.save();
    await soon();
    window.leaveElsewhere(drive);
    // Let go, the lesson is kept nowhere, which is stored at once.
    expect(stored).toBe(1);
    drive.where = { version: 2 };
    drive.saves[0]!.works();
    await soon();

    expect(stored).toBe(2);
    // The lesson is not marked as saved: nothing keeps it there now.
    expect(window.isDirty).toBe(true);
    expect(window.keptElsewhere).toEqual({ by: 'an-add-on', where: { version: 2 } });
    // Taken up there again, it is saved as that save left it, and that it is saved is stored.
    window.keepElsewhere(drive);
    expect(window.isDirty).toBe(false);
    expect(stored).toBe(3);
  });

  it('taken up again in a place that says something newer, is what that place says, and not what was said when it was let go', () => {
    const window = session();
    const old = place('Cells.op', { version: 1 });
    window.keepElsewhere(old);
    window.leaveElsewhere(old);
    const taken = place('Cells.op', { version: 1 });
    window.keepElsewhere(taken);
    taken.where = { version: 2 };
    expect(window.keptElsewhere).toEqual({ by: 'an-add-on', where: { version: 2 } });
    // And let go once more, it says the newer.
    window.leaveElsewhere(taken);
    expect(window.keptElsewhere).toEqual({ by: 'an-add-on', where: { version: 2 } });
  });

  it('let go by the add-on that kept it is kept nowhere, so it is not saved, whatever that place holds: it is marked Edited, and stored as such', async () => {
    const window = session();
    hands(window);
    let stored = 0;
    window.whenSaved(() => void (stored += 1));
    const drive = place('Cells.op');
    window.open({ lesson: window.lesson, assets: new Map() }, { elsewhere: drive, readOnly: false });
    expect(window.isDirty).toBe(false);
    window.leaveElsewhere(drive);
    expect([window.isDirty, window.elsewhere, stored]).toEqual([true, null, 1]);
  });

  it('is let go only by the place it is kept in', () => {
    const window = session();
    const drive = place('Cells.op');
    window.keepElsewhere(drive);
    window.leaveElsewhere(place('Other.op'));
    expect(window.elsewhere).toBe(drive);
  });

  it('is nothing once the lesson is saved to a file on this Mac, or another lesson is opened', async () => {
    const window = session();
    const disk = hands(window);
    const drive = place('Cells.op');
    window.keepElsewhere(drive);
    window.leaveElsewhere(drive);
    disk.choose = file('OnMac.op');
    window.saveAs();
    await soon();
    disk.writes[0]!.works();
    await soon();
    expect(window.keptElsewhere).toBeNull();

    window.keepElsewhere(drive);
    window.leaveElsewhere(drive);
    window.open({ lesson: { ...window.lesson, title: 'Another' }, assets: new Map() });
    expect(window.keptElsewhere).toBeNull();
  });

  it('is what a lesson brought back from the browser’s storage was stored with, unless it has a file', () => {
    const window = session();
    const said = { by: 'an-add-on', where: 7 };
    window.open({ lesson: window.lesson, assets: new Map() }, { keptElsewhere: said, unsaved: true });
    expect(window.keptElsewhere).toEqual(said);
    window.open({ lesson: window.lesson, assets: new Map() }, { keptElsewhere: said, handle: file('OnMac.op') });
    expect(window.keptElsewhere).toBeNull();
  });
});

describe('a lesson that another window left behind', () => {
  it('is known for one while it is the lesson in the window, and no longer once another lesson is', () => {
    const window = session();
    expect(window.leftBehind).toBe(false);
    window.open({ lesson: window.lesson, assets: new Map() }, { unsaved: true, leftBehind: true });
    expect(window.leftBehind).toBe(true);
    window.open({ lesson: { ...window.lesson, title: 'Another' }, assets: new Map() });
    expect(window.leftBehind).toBe(false);
  });
});
