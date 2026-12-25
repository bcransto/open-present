import { describe, expect, it } from 'vitest';
import { readLessonFile } from '../../../src/format';
import { CORE_SETTINGS } from '../../../src/settings/core';
import type { KeptOnThisMac } from '../../../src/storage/remembered';
import type { Elsewhere, NewPlace, Saved } from '../../../src/ui/elsewhere';
import { Session } from '../../../src/ui/session.svelte';
import { Settings } from '../../../src/ui/settings.svelte';
import { measureText } from '../../helpers/editing';
import { aStep, firstWrong } from '../saving/runs';
import { play } from '../saving/world';
import type { Asked, Lesson, Place, Step, Window } from '../saving/world';

/**
 * The session carrying out the rule of saving (`src/saving/rule.ts`). The rule itself is held to its contract
 * by a test of its own. Here it is the real session that is played, with stand-in files and places and no
 * window, no disk and no add-on: first through runs made at random, in the same world and against the same
 * checker as the rule, which is the test that the app does what the rule says; and then step by step, for
 * what the session adds of its own in carrying it out.
 */

function storage(): KeptOnThisMac {
  const held: Record<string, string> = {};
  return { getItem: (key) => held[key] ?? null, setItem: (key, value) => void (held[key] = value), removeItem: (key) => void delete held[key] };
}

function session(): Session {
  return new Session({ measureText, settings: new Settings(CORE_SETTINGS, storage) });
}

/** A file on this Mac, as much as the session asks of one. */
const file = (name: string) => ({ name }) as FileSystemFileHandle;

/** A write, a save or a making that ends when the test says, as a slow disk or a slow Drive does. */
interface Held<T> {
  readonly bytes: Uint8Array;
  works(value: T): void;
  fails(error: unknown): void;
}

/** An error written for the teacher, as the disk's and an add-on's are. */
const forTeacher = (message: string, advice: string): Error => Object.assign(new Error(message), { advice });

/** The File menu's hands, stood in for: the Save window chooses what the test says, and every write waits to be ended. */
function hands(window: Session): { choose: FileSystemFileHandle | null; asked: number; writes: Array<Held<void> & { to: FileSystemFileHandle }> } {
  const disk = { choose: null as FileSystemFileHandle | null, asked: 0, writes: [] as Array<Held<void> & { to: FileSystemFileHandle }> };
  window.saveFilesWith({
    where: async () => {
      disk.asked += 1;
      return disk.choose;
    },
    write: (to, bytes) => new Promise((works, fails) => disk.writes.push({ to, bytes, works, fails })),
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

/**
 * The real session, as the world plays a window: its files and places are stand-ins that pass every write to
 * the world's own places, which keep their own record.
 *
 * @param keepsNew whether an add-on that keeps new lessons is on: Save on a lesson kept nowhere then goes to it
 */
function real(keepsNew: boolean) {
  return (_lesson: Lesson, _kept: Place | null, _saved: boolean, asked: Asked): Window => {
    const window = session();
    /** The lesson in the window, as the world knows it, by a mark the session writes into every file of it. */
    const lessons = new Map<string, Lesson>();
    const mark = (lesson: Lesson): string => {
      const id = `p${1000 + lessons.size}`;
      lessons.set(id, lesson);
      return id;
    };
    const lessonIn = (bytes: Uint8Array): Lesson => lessons.get(readLessonFile(bytes).lesson.pages[0]!.id)!;
    const things = new Map<string, FileSystemFileHandle | Elsewhere>();
    const keys = new Map<object, string>();
    let tokens = 0;
    const ends = new Map<number, (how: { worked: true } | { worked: false; message: string; advice: string }) => void>();
    const asks = new Map<number, (place: Place | null) => void>();
    /** Sends a write to the world, and ends as the world then says. */
    const written = (to: Place, bytes: Uint8Array): Promise<void> =>
      new Promise((works, fails) => {
        const token = (tokens += 1);
        ends.set(token, (how) => (how.worked ? works() : fails(forTeacher(how.message, how.advice))));
        asked.write(token, to, lessonIn(bytes));
      });
    const thing = (key: string): FileSystemFileHandle | Elsewhere => {
      if (!things.has(key)) {
        const made: FileSystemFileHandle | Elsewhere = key.startsWith('Drive')
          ? { name: key, kept: { by: 'an-add-on', where: key }, save: (bytes) => written(key, bytes) }
          : file(key);
        things.set(key, made);
        keys.set(made, key);
      }
      return things.get(key)!;
    };
    const asking = <T>(how: 'save-as' | 'save-new', given: (place: Place) => T): Promise<T | null> =>
      new Promise((answer) => {
        const token = (tokens += 1);
        asks.set(token, (place) => answer(place === null ? null : given(place)));
        asked.ask(token, how);
      });
    window.saveFilesWith({ where: () => asking('save-as', (to) => thing(to as string) as FileSystemFileHandle), write: (to, bytes) => written(keys.get(to)!, bytes) });
    const newPlace = (to: Place): NewPlace => {
      const { as } = to as { as: string };
      return { name: as, make: async (bytes) => (await written(to, bytes), { place: thing(as) as Elsewhere }) };
    };
    if (keepsNew) window.offerToKeepNew(() => asking('save-new', newPlace));
    const opened = (lesson: Lesson, kept: Place | null, isSaved: boolean): void => {
      const pages = window.lesson.pages.slice(0, 1).map((page) => ({ ...page, id: mark(lesson) }));
      const lessonFile = { lesson: { ...window.lesson, title: lesson.name, pages }, assets: new Map() };
      const where = kept === null ? null : thing(kept as string);
      if (where && 'save' in where) window.open(lessonFile, { elsewhere: where, readOnly: false, unsaved: !isSaved });
      else if (where) window.open(lessonFile, { handle: where, unsaved: !isSaved });
      else window.open(lessonFile, { unsaved: true });
    };
    opened(_lesson, _kept, _saved);
    return {
      press: (what) => (what === 'save' ? window.save() : what === 'save-as' ? window.saveAs() : window.saveNew()),
      choose: (token, to) => asks.get(token)!(to),
      end: (token, how) => ends.get(token)!(how),
      open: opened,
      letGo: (from) => window.leaveElsewhere(thing(from as string) as Elsewhere),
      takeUp: (to) => window.keepElsewhere(thing(to as string) as Elsewhere),
      dismiss: () => window.dismissNotice(),
      reload: () => {},
      changed: (what) => (what === 'edit' ? window.duplicatePage() : window.undo()),
      settled: soon,
      get kept() {
        const kept = window.file ?? window.elsewhere;
        return kept ? keys.get(kept)! : null;
      },
      saved: () => !window.isDirty,
      get notice() {
        return window.notice;
      },
    };
  };
}

describe('the session, played at random in the world the rule of saving is played in', () => {
  /** Every step but a reload: a window that is reloaded is a new session, which begins from what the browser stored, and that is not this test's. */
  const stepFor = (keepsNew: boolean) => (random: () => number): Step => {
    for (;;) {
      const step = aStep(random);
      if (step.a === 'reload' || (!keepsNew && (step.a === 'save-new' || (step.a === 'choose' && step.place === 'new')))) continue;
      return step;
    }
  };

  it('keeps the contract through three thousand runs, with an add-on that keeps new lessons', async () => {
    expect(await firstWrong(3000, 20261225, (steps) => play(steps, real(true)), stepFor(true))).toBeNull();
  }, 60_000);

  it('keeps the contract through three thousand runs, with no add-on, so that Save on a lesson kept nowhere asks for a file', async () => {
    expect(await firstWrong(3000, 20261226, (steps) => play(steps, real(false)), stepFor(false))).toBeNull();
  }, 60_000);
});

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
      window.beginEditing({ commit: () => ((box.commits += 1), window.endEditing()), restyle: () => {} }, null, window.textStyle);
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
  it('is shown and dismissed as asked, and words that are so until the next save to a place are taken away by that save', async () => {
    const window = session();
    const disk = hands(window);
    window.showNotice('What is on the clipboard cannot be pasted.');
    expect(window.notice).toBe('What is on the clipboard cannot be pasted.');
    window.dismissNotice();
    expect(window.notice).toBeNull();

    disk.choose = file('Cells.op');
    window.save();
    await soon();
    disk.writes[0]!.works();
    await soon();
    window.showNotice('Only some of “Cells.op” is saved.', { saveTo: disk.choose });
    window.showNotice('What is on the clipboard cannot be pasted.');
    window.save();
    await soon();
    disk.writes[1]!.works();
    await soon();
    // A notice of something else, which replaced it, is left.
    expect(window.notice).toBe('What is on the clipboard cannot be pasted.');
    window.showNotice('Only some of “Cells.op” is saved.', { saveTo: disk.choose });
    window.save();
    await soon();
    disk.writes[2]!.works();
    await soon();
    expect(window.notice).toBeNull();
  });

  it('is nothing once another lesson is in the window', () => {
    const window = session();
    window.showNotice('“Cells.op” could not be saved.');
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
    drive.where = { version: 2 };
    drive.saves[0]!.works();
    await soon();

    expect(stored).toBe(1);
    // The lesson is not marked as saved: nothing keeps it there now.
    expect(window.isDirty).toBe(true);
    expect(window.keptElsewhere).toEqual({ by: 'an-add-on', where: { version: 2 } });
    // Taken up there again, it is saved as that save left it.
    window.keepElsewhere(drive);
    expect(window.isDirty).toBe(false);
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
    expect(window.leftByAnotherWindow).toBe(false);
    window.open({ lesson: window.lesson, assets: new Map() }, { unsaved: true, leftByAnotherWindow: true });
    expect(window.leftByAnotherWindow).toBe(true);
    window.open({ lesson: { ...window.lesson, title: 'Another' }, assets: new Map() });
    expect(window.leftByAnotherWindow).toBe(false);
  });
});
