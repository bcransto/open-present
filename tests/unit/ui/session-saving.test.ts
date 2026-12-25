import { describe, expect, it } from 'vitest';
import { readLessonFile } from '../../../src/format';
import { CORE_SETTINGS } from '../../../src/settings/core';
import type { KeptOnThisMac } from '../../../src/storage/remembered';
import type { Elsewhere } from '../../../src/ui/elsewhere';
import { Session } from '../../../src/ui/session.svelte';
import { Settings } from '../../../src/ui/settings.svelte';
import { measureText } from '../../helpers/editing';

/**
 * The session's own rules for a save: what is marked as saved, and where the lesson is then kept. They are run
 * here on the session itself, with no window, no disk and no add-on.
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

describe('what a lesson says of where an add-on keeps it', () => {
  it('is what its place says now, and once an add-on lets it go, what the place said then', () => {
    const window = session();
    const drive = place('Cells.op', { version: 1 });
    window.keepElsewhere(drive);
    expect(window.keptElsewhere).toEqual({ by: 'an-add-on', where: { version: 1 } });
    drive.where = { version: 2 };
    expect(window.keptElsewhere).toEqual({ by: 'an-add-on', where: { version: 2 } });

    window.leaveElsewhere(drive);
    expect(window.elsewhere).toBeNull();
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
