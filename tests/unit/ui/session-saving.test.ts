import { describe, expect, it } from 'vitest';
import { readLessonFile } from '../../../src/format';
import { CORE_SETTINGS } from '../../../src/settings/core';
import type { KeptOnThisMac } from '../../../src/storage/remembered';
import type { Elsewhere } from '../../../src/ui/elsewhere';
import { Session } from '../../../src/ui/session.svelte';
import { Settings } from '../../../src/ui/settings.svelte';
import { measureText } from '../../helpers/editing';

/**
 * The session's own rules for a save: what is marked as saved, where the lesson is then kept, and that saves
 * to one place take turns. They are run here on the session itself, with no window, no disk and no add-on,
 * so that saves can be made to overlap exactly as wanted.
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

/** A place an add-on keeps a lesson in, which says this of itself. */
function place(name: string, where: unknown = name): Elsewhere & { where: unknown } {
  const made = {
    name,
    where,
    get kept() {
      return { by: 'an-add-on', where: made.where };
    },
    save: async () => {},
  };
  return made;
}

/** Something that settles when the test says, as a slow disk or a slow Drive does. */
function slow(): { done: Promise<void>; finish: () => void } {
  let finish!: () => void;
  const done = new Promise<void>((resolve) => (finish = resolve));
  return { done, finish };
}

describe('a save recorded in the session', () => {
  it('marks the lesson as saved as it stood when it was written, and gives it the title of its file', () => {
    const window = session();
    window.duplicatePage();
    const saving = window.toSaveAs('Cells.op', window.pressSave())!;
    expect(readLessonFile(saving.bytes).lesson.title).toBe('Cells');
    expect(window.lesson.title).toBe('Untitled Lesson');

    expect(window.markSaved(file('Cells.op'), saving.written)).toBe(true);
    expect(window.isDirty).toBe(false);
    expect(window.name).toBe('Cells');
    expect(window.lesson.title).toBe('Cells');
  });

  it('has what is stored of the lesson brought up to date, each time, as part of recording it', () => {
    const window = session();
    let stored = 0;
    window.whenSaved(() => (stored += 1));
    const [there, drive] = [file('Cells.op'), place('Cells.op')];
    window.markSaved(there, window.toSaveAs('Cells.op', window.pressSave())!.written);
    expect(stored).toBe(1);
    window.keepSavedElsewhere(window.toSaveAs('Cells.op', window.pressSave())!.written, drive);
    expect(stored).toBe(2);
    window.markSavedElsewhere(window.toSaveAs('Cells.op', window.pressSave())!.written, drive);
    expect(stored).toBe(3);
  });

  it('is not made ready of a lesson this version cannot save, and the teacher is told why', () => {
    const window = session();
    window.open({ lesson: window.lesson, assets: new Map() }, { readOnly: true });
    expect(window.toSaveAs('Cells.op', window.pressSave())).toBeNull();
    expect(window.notice).toBe('This lesson was saved by a newer version of OpenPresent, and this version cannot save it.');
  });

  it('leaves a lesson that was changed since it was written still to be saved', () => {
    const window = session();
    window.duplicatePage();
    const saving = window.toSaveAs('Cells.op', window.pressSave())!;
    window.duplicatePage();
    window.markSaved(file('Cells.op'), saving.written);
    expect(window.isDirty).toBe(true);
    expect(window.file?.name).toBe('Cells.op');
  });

  it('does nothing at all to another lesson that is in the window by then, for a file or for a place of an add-on’s', () => {
    for (const record of [
      (window: Session, written: Parameters<Session['markSaved']>[1]) => window.markSaved(file('First.op'), written),
      (window: Session, written: Parameters<Session['markSaved']>[1]) => window.keepSavedElsewhere(written, place('First.op')),
    ]) {
      const window = session();
      window.duplicatePage();
      const saving = window.toSaveAs('First.op', window.pressSave())!;
      window.open({ lesson: { ...window.lesson, title: 'Second' }, assets: new Map() }, { unsaved: true });

      expect(record(window, saving.written)).toBe(false);
      expect(window.name).toBe('Second');
      expect(window.isDirty).toBe(true);
      expect(window.file).toBeNull();
      expect(window.elsewhere).toBeNull();
    }
  });

  // Nothing stops an add-on from keeping the next lesson in the place it kept the last one in: the place alone does not say which lesson was saved.
  it('in the place an add-on keeps the lesson is not recorded for another lesson that has since been opened in that same place', () => {
    const window = session();
    const there = place('Cells.op');
    window.keepElsewhere(there);
    const saving = window.toSaveAs('Cells.op', window.pressSave())!;
    window.open({ lesson: { ...window.lesson, title: 'Another' }, assets: new Map() }, { elsewhere: there, readOnly: false });
    window.duplicatePage();
    expect(window.markSavedElsewhere(saving.written, there)).toBe(false);
    expect(window.isDirty).toBe(true);
  });

  it('in the place an add-on keeps the lesson is not recorded if the lesson is no longer kept there', () => {
    const window = session();
    const drive = place('Cells.op');
    window.keepElsewhere(drive);
    window.duplicatePage();
    const saving = window.toSaveAs('Cells.op', window.pressSave())!;
    // Saved as a file on this Mac while the save to the add-on's place was under way.
    const onThisMac = window.toSaveAs('Other.op', window.pressSave())!;
    window.markSaved(file('Other.op'), onThisMac.written);
    window.duplicatePage();

    expect(window.markSavedElsewhere(saving.written, drive)).toBe(false);
    expect(window.name).toBe('Other');
    expect(window.lesson.title).toBe('Other');
    expect(window.isDirty).toBe(true);
  });
});

describe('where a lesson is kept, when two saves that would each put it somewhere are under way at once', () => {
  // The later choice of the teacher stands, whichever save finishes first.
  it('is where the later save put it, when the earlier finishes last', () => {
    const window = session();
    window.duplicatePage();
    const toDrive = window.toSaveAs('Second.op', window.pressSave())!;
    const toThisMac = window.toSaveAs('OnMac.op', window.pressSave())!;

    expect(window.markSaved(file('OnMac.op'), toThisMac.written)).toBe(true);
    expect(window.keepSavedElsewhere(toDrive.written, place('Second.op'))).toBe(false);
    expect(window.name).toBe('OnMac');
    expect(window.file?.name).toBe('OnMac.op');
    expect(window.elsewhere).toBeNull();
    expect(window.keptElsewhere).toBeNull();
  });

  it('is where the later save put it, when the earlier finishes first', () => {
    const window = session();
    window.duplicatePage();
    const toDrive = window.toSaveAs('Second.op', window.pressSave())!;
    const toThisMac = window.toSaveAs('OnMac.op', window.pressSave())!;

    expect(window.keepSavedElsewhere(toDrive.written, place('Second.op'))).toBe(true);
    expect(window.name).toBe('Second');
    expect(window.markSaved(file('OnMac.op'), toThisMac.written)).toBe(true);
    expect(window.name).toBe('OnMac');
    expect(window.elsewhere).toBeNull();
  });

  it('is the same the other way about: a save to a new file on this Mac does not take back a lesson since saved to an add-on’s place', () => {
    const window = session();
    window.duplicatePage();
    const toThisMac = window.toSaveAs('OnMac.op', window.pressSave())!;
    const toDrive = window.toSaveAs('Second.op', window.pressSave())!;
    const drive = place('Second.op');

    expect(window.keepSavedElsewhere(toDrive.written, drive)).toBe(true);
    expect(window.markSaved(file('OnMac.op'), toThisMac.written)).toBe(false);
    expect(window.elsewhere).toBe(drive);
    expect(window.file).toBeNull();
    expect(window.name).toBe('Second');
  });

  it('is not changed by a save that was begun before an add-on took the lesson up, or let it go', () => {
    const window = session();
    window.duplicatePage();
    const before = window.toSaveAs('OnMac.op', window.pressSave())!;
    const drive = place('Cells.op');
    window.keepElsewhere(drive);
    expect(window.markSaved(file('OnMac.op'), before.written)).toBe(false);
    expect(window.elsewhere).toBe(drive);

    const again = window.toSaveAs('Again.op', window.pressSave())!;
    window.leaveElsewhere(drive);
    expect(window.keepSavedElsewhere(again.written, place('Again.op'))).toBe(false);
    expect(window.elsewhere).toBeNull();
  });

  it('is changed as ever by a save to a new place that is the only one under way', () => {
    const window = session();
    const first = file('First.op');
    window.duplicatePage();
    window.markSaved(first, window.toSaveAs('First.op', window.pressSave())!.written);
    // In place, and then Save As.
    expect(window.markSaved(first, window.toSaveAs('First.op', window.pressSave())!.written)).toBe(true);
    expect(window.markSaved(file('Copy.op'), window.toSaveAs('Copy.op', window.pressSave())!.written)).toBe(true);
    expect(window.name).toBe('Copy');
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

  it('is stored again when a save to a place ends after the add-on let go of the lesson, since that place has then learned more', () => {
    const window = session();
    let stored = 0;
    window.whenSaved(() => void (stored += 1));
    const drive = place('Cells.op', { version: 1 });
    window.keepElsewhere(drive);
    window.duplicatePage();
    const saving = window.toSaveAs('Cells.op', window.pressSave())!;
    window.leaveElsewhere(drive);
    drive.where = { version: 2 };

    expect(window.markSavedElsewhere(saving.written, drive)).toBe(false);
    expect(stored).toBe(1);
    // The lesson is not marked as saved: nothing keeps it there now.
    expect(window.isDirty).toBe(true);
    expect(window.keptElsewhere).toEqual({ by: 'an-add-on', where: { version: 2 } });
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

  it('is nothing once the lesson is saved to a file on this Mac, or another lesson is opened', () => {
    const window = session();
    const drive = place('Cells.op');
    window.keepElsewhere(drive);
    window.leaveElsewhere(drive);
    window.markSaved(file('OnMac.op'), window.toSaveAs('OnMac.op', window.pressSave())!.written);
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

/** Another lesson put in the window, as New Lesson or File > Open does. */
const replace = (window: Session): void => window.open({ lesson: { ...window.lesson, title: 'Another' }, assets: new Map() }, { unsaved: true });

describe('a save, which is of the lesson and to the place that Save was pressed for', () => {
  it('is not made ready of another lesson that is in the window by then, and nothing is said', () => {
    const window = session();
    window.duplicatePage();
    const pressed = window.pressSave();
    replace(window);
    expect(window.toSaveAs('First.op', pressed)).toBeNull();
    expect(window.notice).toBeNull();
    // The lesson that is in the window is saved by a press of its own.
    expect(window.toSaveAs('Another.op', window.pressSave())).not.toBeNull();
  });

  it('is made of the lesson as it is when its turn comes, so that what was typed while it waited goes in', async () => {
    const window = session();
    const there = file('First.op');
    window.markSaved(there, window.toSaveAs('First.op', window.pressSave())!.written);
    const first = slow();
    void window.saveInTurn(there, window.pressSave(), () => first.done);
    await new Promise((soon) => setTimeout(soon, 0));
    const pressed = window.pressSave();
    let pages = 0;
    const waiting = window.saveInTurn(there, pressed, async () => void (pages = readLessonFile(window.toSaveAs('First.op', pressed)!.bytes).lesson.pages.length));
    window.duplicatePage();
    first.finish();
    await waiting;
    expect(pages).toBe(2);
  });

  it('takes in the words being typed when Save is pressed, and closes that box then: made ready later, it leaves a box begun since as it is', () => {
    const window = session();
    const typing = (): { commits: number } => {
      const box = { commits: 0 };
      window.beginEditing({ commit: () => ((box.commits += 1), window.endEditing()), restyle: () => {} }, null, window.textStyle);
      return box;
    };
    const first = typing();
    const pressed = window.pressSave();
    expect(first.commits).toBe(1);
    expect(window.isEditing).toBe(false);

    const second = typing();
    expect(window.toSaveAs('Cells.op', pressed)).not.toBeNull();
    expect(second.commits).toBe(0);
    expect(window.isEditing).toBe(true);
  });

  it('that waited its turn is dropped if another lesson is in the window when its turn comes', async () => {
    const window = session();
    const there = file('First.op');
    window.markSaved(there, window.toSaveAs('First.op', window.pressSave())!.written);
    const first = slow();
    void window.saveInTurn(there, window.pressSave(), () => first.done);
    await new Promise((soon) => setTimeout(soon, 0));
    let made = false;
    const waiting = window.saveInTurn(there, window.pressSave(), async () => void (made = true));
    replace(window);
    first.finish();
    await waiting;
    expect(made).toBe(false);
    expect(window.notice).toBeNull();
  });

  it('that waited its turn is dropped if the lesson has since been put somewhere else than where it was kept', async () => {
    const window = session();
    const there = file('First.op');
    window.markSaved(there, window.toSaveAs('First.op', window.pressSave())!.written);
    const first = slow();
    void window.saveInTurn(there, window.pressSave(), () => first.done);
    await new Promise((soon) => setTimeout(soon, 0));
    let made = false;
    const waiting = window.saveInTurn(there, window.pressSave(), async () => void (made = true));
    // Save As, which finishes first.
    window.markSaved(file('Second.op'), window.toSaveAs('Second.op', window.pressSave())!.written);
    first.finish();
    await waiting;
    expect(made).toBe(false);
    expect(window.file?.name).toBe('Second.op');
  });

  it('to a new place that waited its turn is made, wherever the lesson is kept by then', async () => {
    const window = session();
    const there = file('Copy.op');
    const first = slow();
    void window.saveInTurn(there, window.pressSave(), () => first.done);
    await new Promise((soon) => setTimeout(soon, 0));
    let made = false;
    const waiting = window.saveInTurn(there, window.pressSave(), async () => void (made = true));
    window.keepElsewhere(place('Cells.op'));
    first.finish();
    await waiting;
    expect(made).toBe(true);
  });

  it('asked for again for another lesson while one waits, is a save of its own, after that one', async () => {
    const window = session();
    const there = {};
    const first = slow();
    const order: string[] = [];
    void window.saveInTurn(there, window.pressSave(), () => first.done);
    await new Promise((soon) => setTimeout(soon, 0));
    const waiting = window.saveInTurn(there, window.pressSave(), async () => void order.push('first lesson'));
    replace(window);
    const other = window.saveInTurn(there, window.pressSave(), async () => void order.push('second lesson'));
    expect(other).not.toBe(waiting);
    first.finish();
    await Promise.all([waiting, other]);
    // The first lesson is no longer in the window, so its save is dropped. The second lesson's is made.
    expect(order).toEqual(['second lesson']);
  });

  // A file can be chosen for a new lesson while the lesson before it is still being written there.
  it('of a second lesson to a place the first is still being saved to is made once that save is over, once for all the times it was asked, and never beside another', async () => {
    const window = session();
    const there = {};
    const [first, second] = [slow(), slow()];
    const order: string[] = [];
    let atOnce = 0;
    const saving = (name: string, until: Promise<void>) => async (): Promise<void> => {
      order.push(`${name} begun`);
      atOnce += 1;
      expect(atOnce).toBe(1);
      await until;
      atOnce -= 1;
      order.push(`${name} over`);
    };
    const one = window.saveInTurn(there, window.pressSave(), saving('first lesson', first.done));
    await new Promise((soon) => setTimeout(soon, 0));
    const waited = window.saveInTurn(there, window.pressSave(), saving('first lesson again', Promise.resolve()));
    replace(window);
    const other = window.saveInTurn(there, window.pressSave(), saving('second lesson', second.done));
    // Asked for again before its turn has come, it is that same save.
    expect(window.saveInTurn(there, window.pressSave(), saving('second lesson twice', Promise.resolve()))).toBe(other);
    await new Promise((soon) => setTimeout(soon, 0));
    expect(order).toEqual(['first lesson begun']);

    first.finish();
    await Promise.all([one, waited]);
    await new Promise((soon) => setTimeout(soon, 0));
    expect(order).toEqual(['first lesson begun', 'first lesson over', 'second lesson begun']);
    // Asked for while it is under way, it is one more save, after this one.
    const again = window.saveInTurn(there, window.pressSave(), saving('second lesson again', Promise.resolve()));
    expect(again).not.toBe(other);
    expect(window.saveInTurn(there, window.pressSave(), saving('second lesson a fourth time', Promise.resolve()))).toBe(again);
    second.finish();
    await Promise.all([other, again]);
    expect(order).toEqual(['first lesson begun', 'first lesson over', 'second lesson begun', 'second lesson over', 'second lesson again begun', 'second lesson again over']);
  });

  // A press for a lesson that has left the window can still come to a place, late: as when it waited on something else first.
  it('of a lesson that has left the window, come late to a place another lesson is being saved to, is dropped and changes no turn there: the saves of the lesson in the window still follow one another', async () => {
    const window = session();
    const there = {};
    const gone = window.pressSave();
    replace(window);
    const first = slow();
    const order: string[] = [];
    let atOnce = 0;
    const saving = (name: string, until: Promise<void>) => async (): Promise<void> => {
      order.push(`${name} begun`);
      atOnce += 1;
      expect(atOnce).toBe(1);
      await until;
      atOnce -= 1;
    };
    const one = window.saveInTurn(there, window.pressSave(), saving('first', first.done));
    await new Promise((soon) => setTimeout(soon, 0));
    const two = window.saveInTurn(there, window.pressSave(), saving('second', Promise.resolve()));
    // The late press, between a save that waits and the next one asked for.
    await window.saveInTurn(there, gone, async () => void order.push('the lesson that left'));
    await new Promise((soon) => setTimeout(soon, 0));
    expect(window.saveInTurn(there, window.pressSave(), saving('second again', Promise.resolve()))).toBe(two);
    const late = window.saveInTurn(there, gone, async () => void order.push('the lesson that left'));
    await new Promise((soon) => setTimeout(soon, 0));
    expect(order).toEqual(['first begun']);
    first.finish();
    await Promise.all([one, two, late]);
    expect(order).toEqual(['first begun', 'second begun']);
    // And one more, pressed with none waiting, still waits for one under way.
    const third = slow();
    const three = window.saveInTurn(there, window.pressSave(), saving('third', third.done));
    await new Promise((soon) => setTimeout(soon, 0));
    await window.saveInTurn(there, gone, async () => void order.push('the lesson that left'));
    const four = window.saveInTurn(there, window.pressSave(), saving('fourth', Promise.resolve()));
    await new Promise((soon) => setTimeout(soon, 0));
    expect(order).toEqual(['first begun', 'second begun', 'third begun']);
    third.finish();
    await Promise.all([three, four]);
    expect(order).toEqual(['first begun', 'second begun', 'third begun', 'fourth begun']);
  });

  it('takes its place among the choices of where to keep the lesson when it is pressed, not when it is made', () => {
    const window = session();
    window.duplicatePage();
    // Save to an add-on's place is pressed first, and made ready last.
    const toDrive = window.pressSave();
    const toThisMac = window.pressSave();
    window.markSaved(file('OnMac.op'), window.toSaveAs('OnMac.op', toThisMac)!.written);
    expect(window.keepSavedElsewhere(window.toSaveAs('Second.op', toDrive)!.written, place('Second.op'))).toBe(false);
    expect(window.name).toBe('OnMac');
  });

  it('to the file the lesson is kept in is no choice of where to keep it: a save begun before it, to a new place, still takes the lesson there', () => {
    const window = session();
    const onThisMac = file('OnMac.op');
    window.markSaved(onThisMac, window.toSaveAs('OnMac.op', window.pressSave())!.written);
    window.duplicatePage();
    // Save to Google Drive is pressed, and then plain Save, which finishes first.
    const toDrive = window.toSaveAs('Second.op', window.pressSave())!;
    window.markSaved(onThisMac, window.toSaveAs('OnMac.op', window.pressSave())!.written);
    const drive = place('Second.op');
    expect(window.keepSavedElsewhere(toDrive.written, drive)).toBe(true);
    // Kept in the add-on's place, and in no file on this Mac. Nothing was changed since it was written there, so it is saved.
    expect(window.elsewhere).toBe(drive);
    expect(window.file).toBeNull();
    expect(window.isDirty).toBe(false);
  });
});

describe('a notice that says how a save to a place went', () => {
  it('is taken away by the next save to that place that is recorded, and a notice of anything else is left', () => {
    const window = session();
    const there = file('Cells.op');
    window.showNotice('“Cells.op” could not be saved.', { saveTo: there });
    window.markSaved(there, window.toSaveAs('Cells.op', window.pressSave())!.written);
    expect(window.notice).toBeNull();

    window.showNotice('What is on the clipboard cannot be pasted.');
    window.markSaved(there, window.toSaveAs('Cells.op', window.pressSave())!.written);
    expect(window.notice).toBe('What is on the clipboard cannot be pasted.');
  });

  // A save to this Mac that failed is not made good by a save to Drive that worked: the file on this Mac still has nothing of the lesson.
  it('is left by a save to another place that is recorded, for a file and for a place of an add-on’s', () => {
    const window = session();
    const [onMac, other, drive] = [file('OnMac.op'), file('Other.op'), place('Cells.op')];
    window.keepElsewhere(drive);
    window.showNotice('“OnMac.op” could not be saved.', { saveTo: onMac });
    window.markSavedElsewhere(window.toSaveAs('Cells.op', window.pressSave())!.written, drive);
    expect(window.notice).toBe('“OnMac.op” could not be saved.');
    window.markSaved(other, window.toSaveAs('Other.op', window.pressSave())!.written);
    expect(window.notice).toBe('“OnMac.op” could not be saved.');

    window.showNotice('“Cells.op” could not be saved to Google Drive.', { saveTo: drive });
    window.markSaved(other, window.toSaveAs('Other.op', window.pressSave())!.written);
    expect(window.notice).toBe('“Cells.op” could not be saved to Google Drive.');
  });

  it('is taken away by a save recorded in a place of an add-on’s, whether the lesson was kept there or is from then on', () => {
    const window = session();
    const [first, second] = [place('Cells.op'), place('Plants.op')];
    window.showNotice('Only some of “Cells.op” is saved.', { saveTo: first });
    window.keepSavedElsewhere(window.toSaveAs('Cells.op', window.pressSave())!.written, first);
    expect(window.notice).toBeNull();
    window.showNotice('“Cells.op” could not be saved.', { saveTo: first });
    window.markSavedElsewhere(window.toSaveAs('Cells.op', window.pressSave())!.written, first);
    expect(window.notice).toBeNull();
    window.showNotice('“Plants.op” could not be saved.', { saveTo: second });
    window.markSavedElsewhere(window.toSaveAs('Cells.op', window.pressSave())!.written, first);
    expect(window.notice).toBe('“Plants.op” could not be saved.');
  });

  it('that was replaced by a notice of something else does not make that one go at the next save', () => {
    const window = session();
    const there = file('Cells.op');
    window.showNotice('“Cells.op” could not be saved.', { saveTo: there });
    window.showNotice('What is on the clipboard cannot be pasted.');
    window.markSaved(there, window.toSaveAs('Cells.op', window.pressSave())!.written);
    expect(window.notice).toBe('What is on the clipboard cannot be pasted.');
  });

  it('is left by a save that is not recorded, as one of another lesson is not', () => {
    const window = session();
    const there = file('First.op');
    const saving = window.toSaveAs('First.op', window.pressSave())!;
    window.open({ lesson: { ...window.lesson, title: 'Second' }, assets: new Map() }, { unsaved: true });
    window.showNotice('“First.op” could not be saved.', { saveTo: there });
    window.markSaved(there, saving.written);
    expect(window.notice).toBe('“First.op” could not be saved.');
  });
});

describe('a save that failed', () => {
  const failure = { message: '“Cells.op” could not be saved.', advice: 'Use Save As to save a copy somewhere else.' };

  it('is told with what the teacher can do about it, as a notice of a save to its place, while its lesson is still in the window', () => {
    const window = session();
    const there = file('Cells.op');
    const pressed = window.pressSave();
    expect(window.holds(pressed)).toBe(true);
    window.tellSaveFailed(pressed, failure, there);
    expect(window.notice).toBe('“Cells.op” could not be saved. Use Save As to save a copy somewhere else.');
    window.markSaved(there, window.toSaveAs('Cells.op', window.pressSave())!.written);
    expect(window.notice).toBeNull();

    window.tellSaveFailed(pressed, { message: 'This lesson could not be saved.' });
    expect(window.notice).toBe('This lesson could not be saved.');
  });

  // The advice is about "the lesson in this window", which is by then another lesson.
  it('is told as what happened and no more once another lesson is in the window, and a save of that lesson to the same place leaves it said', () => {
    const window = session();
    const there = file('Cells.op');
    const pressed = window.pressSave();
    replace(window);
    expect(window.holds(pressed)).toBe(false);
    window.tellSaveFailed(pressed, failure, there);
    expect(window.notice).toBe('“Cells.op” could not be saved.');
    window.markSaved(there, window.toSaveAs('Cells.op', window.pressSave())!.written);
    expect(window.notice).toBe('“Cells.op” could not be saved.');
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

describe('saves to one place', () => {
  it('take turns: one asked for while another is under way begins when that one is over', async () => {
    const window = session();
    const there = {};
    const first = slow();
    const order: string[] = [];
    const one = window.saveInTurn(there, window.pressSave(), async () => {
      order.push('first begun');
      await first.done;
      order.push('first over');
    });
    await expect.poll(() => order).toEqual(['first begun']);
    const two = window.saveInTurn(there, window.pressSave(), async () => void order.push('second begun'));
    await new Promise((soon) => setTimeout(soon, 0));
    expect(order).toEqual(['first begun']);
    first.finish();
    await Promise.all([one, two]);
    expect(order).toEqual(['first begun', 'first over', 'second begun']);
  });

  it('asked for again and again while one is under way, make one save more, not one for each asking', async () => {
    const window = session();
    const there = {};
    const first = slow();
    let made = 0;
    const save = async (): Promise<void> => {
      made += 1;
      if (made === 1) await first.done;
    };
    const under = window.saveInTurn(there, window.pressSave(), save);
    await expect.poll(() => made).toBe(1);
    const all = [under, window.saveInTurn(there, window.pressSave(), save), window.saveInTurn(there, window.pressSave(), save), window.saveInTurn(there, window.pressSave(), save)];
    first.finish();
    await Promise.all(all);
    expect(made).toBe(2);
    // And with none under way, the next is made at once.
    await window.saveInTurn(there, window.pressSave(), save);
    expect(made).toBe(3);
  });

  it('are made in turn though the one before failed', async () => {
    const window = session();
    const there = {};
    const first = slow();
    const one = window.saveInTurn(there, window.pressSave(), async () => {
      await first.done;
      throw new Error('The disk is full.');
    });
    await new Promise((soon) => setTimeout(soon, 0));
    let made = false;
    const two = window.saveInTurn(there, window.pressSave(), async () => void (made = true));
    first.finish();
    await expect(one).rejects.toThrow('The disk is full.');
    await two;
    expect(made).toBe(true);
    // And one asked for after a save has failed, with none under way.
    made = false;
    await window.saveInTurn(there, window.pressSave(), async () => void (made = true));
    expect(made).toBe(true);
  });

  it('do not wait for a save to another place, so a lesson can be saved on this Mac while a save somewhere slow is stuck', async () => {
    const window = session();
    const stuck = slow();
    void window.saveInTurn({}, window.pressSave(), () => stuck.done);
    let made = false;
    await window.saveInTurn({}, window.pressSave(), async () => void (made = true));
    expect(made).toBe(true);
    stuck.finish();
  });
});
