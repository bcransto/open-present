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
    const saving = window.toSaveAs('Cells.op')!;
    expect(readLessonFile(saving.bytes).lesson.title).toBe('Cells');
    expect(window.lesson.title).toBe('Untitled Lesson');

    expect(window.markSaved(file('Cells.op'), saving.written)).toBe(true);
    expect(window.isDirty).toBe(false);
    expect(window.name).toBe('Cells');
    expect(window.lesson.title).toBe('Cells');
  });

  it('leaves a lesson that was changed since it was written still to be saved', () => {
    const window = session();
    window.duplicatePage();
    const saving = window.toSaveAs('Cells.op')!;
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
      const saving = window.toSaveAs('First.op')!;
      window.open({ lesson: { ...window.lesson, title: 'Second' }, assets: new Map() }, { unsaved: true });

      expect(record(window, saving.written)).toBe(false);
      expect(window.name).toBe('Second');
      expect(window.isDirty).toBe(true);
      expect(window.file).toBeNull();
      expect(window.elsewhere).toBeNull();
    }
  });

  it('in the place an add-on keeps the lesson is not recorded if the lesson is no longer kept there', () => {
    const window = session();
    const drive = place('Cells.op');
    window.keepElsewhere(drive);
    window.duplicatePage();
    const saving = window.toSaveAs('Cells.op')!;
    // Saved as a file on this Mac while the save to the add-on's place was under way.
    const onThisMac = window.toSaveAs('Other.op')!;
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
    const toDrive = window.toSaveAs('Second.op')!;
    const toThisMac = window.toSaveAs('OnMac.op')!;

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
    const toDrive = window.toSaveAs('Second.op')!;
    const toThisMac = window.toSaveAs('OnMac.op')!;

    expect(window.keepSavedElsewhere(toDrive.written, place('Second.op'))).toBe(true);
    expect(window.name).toBe('Second');
    expect(window.markSaved(file('OnMac.op'), toThisMac.written)).toBe(true);
    expect(window.name).toBe('OnMac');
    expect(window.elsewhere).toBeNull();
  });

  it('is the same the other way about: a save to a new file on this Mac does not take back a lesson since saved to an add-on’s place', () => {
    const window = session();
    window.duplicatePage();
    const toThisMac = window.toSaveAs('OnMac.op')!;
    const toDrive = window.toSaveAs('Second.op')!;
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
    const before = window.toSaveAs('OnMac.op')!;
    const drive = place('Cells.op');
    window.keepElsewhere(drive);
    expect(window.markSaved(file('OnMac.op'), before.written)).toBe(false);
    expect(window.elsewhere).toBe(drive);

    const again = window.toSaveAs('Again.op')!;
    window.leaveElsewhere(drive);
    expect(window.keepSavedElsewhere(again.written, place('Again.op'))).toBe(false);
    expect(window.elsewhere).toBeNull();
  });

  it('is changed as ever by a save to a new place that is the only one under way', () => {
    const window = session();
    const first = file('First.op');
    window.duplicatePage();
    window.markSaved(first, window.toSaveAs('First.op')!.written);
    // In place, and then Save As.
    expect(window.markSaved(first, window.toSaveAs('First.op')!.written)).toBe(true);
    expect(window.markSaved(file('Copy.op'), window.toSaveAs('Copy.op')!.written)).toBe(true);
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
    window.markSaved(file('OnMac.op'), window.toSaveAs('OnMac.op')!.written);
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

describe('saves to one place', () => {
  it('take turns: one asked for while another is under way begins when that one is over', async () => {
    const window = session();
    const there = {};
    const first = slow();
    const order: string[] = [];
    const one = window.saveInTurn(there, async () => {
      order.push('first begun');
      await first.done;
      order.push('first over');
    });
    await expect.poll(() => order).toEqual(['first begun']);
    const two = window.saveInTurn(there, async () => void order.push('second begun'));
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
    const under = window.saveInTurn(there, save);
    await expect.poll(() => made).toBe(1);
    const all = [under, window.saveInTurn(there, save), window.saveInTurn(there, save), window.saveInTurn(there, save)];
    first.finish();
    await Promise.all(all);
    expect(made).toBe(2);
    // And with none under way, the next is made at once.
    await window.saveInTurn(there, save);
    expect(made).toBe(3);
  });

  it('are made in turn though the one before failed', async () => {
    const window = session();
    const there = {};
    const first = slow();
    const one = window.saveInTurn(there, async () => {
      await first.done;
      throw new Error('The disk is full.');
    });
    await new Promise((soon) => setTimeout(soon, 0));
    let made = false;
    const two = window.saveInTurn(there, async () => void (made = true));
    first.finish();
    await expect(one).rejects.toThrow('The disk is full.');
    await two;
    expect(made).toBe(true);
    // And one asked for after a save has failed, with none under way.
    made = false;
    await window.saveInTurn(there, async () => void (made = true));
    expect(made).toBe(true);
  });

  it('do not wait for a save to another place, so a lesson can be saved on this Mac while a save somewhere slow is stuck', async () => {
    const window = session();
    const stuck = slow();
    void window.saveInTurn({}, () => stuck.done);
    let made = false;
    await window.saveInTurn({}, async () => void (made = true));
    expect(made).toBe(true);
    stuck.finish();
  });
});
