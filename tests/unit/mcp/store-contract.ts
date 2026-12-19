import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { UsageError } from '../../../cli/engine.ts';
import type { LessonStore } from '../../../mcp/store.ts';

/**
 * What every kind of lesson store holds to, as the MCP server's tools count
 * on it: one set of tests, run on each kind, so that no kind can come to
 * keep lessons another way without a test saying so. What only one kind can
 * be asked, such as a link in a folder or a binned file in Drive, is tested
 * beside that kind.
 */

/** A store on a new place that holds `Energy.op`, saved as the app would have saved it, holding `energy`. */
export interface Place {
  store: LessonStore;
  /** Saves a file into the place as something other than the store would, such as the app: a lesson or not. */
  put(name: string, bytes: Uint8Array): Promise<void>;
  /** What every file of the name holds, as the place has it now. */
  contentsOf(name: string): Promise<Uint8Array[]>;
  /** The names of every file in the place, sorted. */
  names(): Promise<string[]>;
  /** Takes the place away. */
  end(): Promise<void>;
}

export const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);
export const text = (read: Uint8Array): string => new TextDecoder().decode(read);

/** What a call was refused with: it fails the test if the call was not refused. */
export const refusal = (call: Promise<unknown>): Promise<unknown> =>
  call.then(
    () => {
      throw new Error('It was not refused.');
    },
    (error: unknown) => error,
  );

/** The names a new lesson cannot have, whatever keeps it. */
export const UNFIT_NAMES = [
  '../Elsewhere/Escaped.op',
  'Sub/Lesson.op',
  '/Absolute.op',
  '..\\Escaped.op',
  '.Hidden.op',
  '.op',
  ' Spaced.op',
  'Spaced.op ',
  'Notes.txt',
  'Energy',
  'Line\nbreak.op',
  'Nul\u0000.op',
  'Colon:.op',
  'Energy​.op',
  'Lesson‮po.txt.op',
  'Two lines.op',
  // A space just before the ending, which the app never gives a name, as it trims the title it is made from.
  'Energy .op',
  'Energy　.op',
  `${'x'.repeat(260)}.op`,
];

export function lessonStoreContract(kind: string, makePlace: () => Promise<Place>): void {
  describe(`${kind}, as every store of lessons is`, () => {
    let place: Place;
    beforeEach(async () => {
      place = await makePlace();
    });
    afterEach(() => place.end());

    it('lists its lessons by ids that are not their names, and reads one by its id, and nothing that is not a lesson', async () => {
      await place.put('notes.txt', bytes('not a lesson'));
      const lessons = await place.store.list();
      expect(lessons.map((lesson) => lesson.name)).toEqual(['Energy.op']);
      expect(lessons[0]!.id).not.toContain('Energy');
      const read = await place.store.read(lessons[0]!.id);
      expect(text(read.bytes)).toBe('energy');
      expect(read.name).toBe('Energy.op');
      expect(read.id).toBe(lessons[0]!.id);
    });

    it('reads nothing by an id it did not give out, whatever it is', async () => {
      for (const id of ['Energy.op', 'notes.txt', '../Elsewhere/Secret.op', '/etc/passwd', '..', '', "x' or name contains '", 'x?alt=media', 'x/../y']) {
        const refused = await refusal(place.store.read(id));
        expect(refused, id).toBeInstanceOf(UsageError);
        expect((refused as Error).message, id).toContain('There is no lesson');
      }
    });

    it('replaces a lesson with new bytes and gives the revision it then is, and leaves nothing beside it', async () => {
      const [energy] = await place.store.list();
      const { revision } = await place.store.read(energy!.id);
      const now = await place.store.replace(energy!.id, bytes('changed'), revision);
      const again = await place.store.read(energy!.id);
      expect(text(again.bytes)).toBe('changed');
      expect(again.revision).not.toBe(revision);
      expect(again.revision).toBe(now.revision);
      expect(now).toMatchObject({ changed: 'yes', id: energy!.id, name: 'Energy.op', told: [] });
      expect(await place.names()).toEqual(['Energy.op']);
    });

    it('gives a lesson the same revision for as long as it is the same, and reads it unchanged byte for byte', async () => {
      const lesson = new Uint8Array(256).map((_, index) => index);
      await place.put('Every byte.op', lesson);
      const id = (await place.store.list()).find((each) => each.name === 'Every byte.op')!.id;
      const first = await place.store.read(id);
      const second = await place.store.read(id);
      expect(first.bytes).toEqual(lesson);
      expect(second.revision).toBe(first.revision);
      const now = await place.store.replace(id, first.bytes, first.revision);
      expect(await place.contentsOf('Every byte.op')).toEqual([lesson]);
      expect(now.revision).toBe(first.revision);
    });

    it('refuses to replace a lesson that has changed since it was read, and leaves the change', async () => {
      const [energy] = await place.store.list();
      const { revision } = await place.store.read(energy!.id);
      await place.put('Energy.op', bytes('changed in the app'));
      const refused = await refusal(place.store.replace(energy!.id, bytes('from Claude'), revision));
      expect(refused).toBeInstanceOf(UsageError);
      expect((refused as Error).message).toContain('Energy.op is not that revision, so nothing was saved. Either it has changed since that revision was read, and saving would lose what changed it, or');
      expect((await place.contentsOf('Energy.op')).map(text)).toEqual(['changed in the app']);
    });

    it('refuses to replace a lesson with a revision it has never had, and a lesson that is not there', async () => {
      const [energy] = await place.store.list();
      const refused = await refusal(place.store.replace(energy!.id, bytes('from Claude'), 'made-up'));
      expect((refused as Error).message).toContain('or "made-up" is not a revision it has had');
      expect((await refusal(place.store.replace('nothing-of-that-id', bytes('from Claude'), 'made-up'))) as Error).toBeInstanceOf(UsageError);
      expect((await place.contentsOf('Energy.op')).map(text)).toEqual(['energy']);
    });

    it('creates a lesson under a name, and never over one that is taken', async () => {
      const made = await place.store.create('Momentum.op', bytes('momentum'));
      expect(made.name).toBe('Momentum.op');
      expect(made).toMatchObject({ changed: 'yes', told: [] });
      const read = await place.store.read(made.id!);
      expect(made.revision).toBe(read.revision);
      expect(text(read.bytes)).toBe('momentum');
      expect((await place.store.list()).map((lesson) => lesson.name)).toEqual(['Energy.op', 'Momentum.op']);
      // A name written with a joiner is a name like any other.
      expect((await place.store.create('\u{1f469}‍\u{1f3eb} Class rules.op', bytes('rules'))).name).toBe('\u{1f469}‍\u{1f3eb} Class rules.op');

      for (const name of ['Energy.op', 'Momentum.op']) {
        const refused = await refusal(place.store.create(name, bytes('again')));
        expect(refused, name).toBeInstanceOf(UsageError);
        expect((refused as Error).message).toContain(`There is a lesson called ${name} already. It has not been changed: give the new one another name.`);
      }
      expect((await place.contentsOf('Energy.op')).map(text)).toEqual(['energy']);
      expect((await place.contentsOf('Momentum.op')).map(text)).toEqual(['momentum']);
    });

    it('refuses a name that is a path, is hidden, is not a lesson’s, or that a file could not have as it is', async () => {
      for (const name of UNFIT_NAMES) {
        const refused = await refusal(place.store.create(name, bytes('x')));
        expect(refused, JSON.stringify(name)).toBeInstanceOf(UsageError);
      }
      // And the refusal says all that a name cannot have, so that the caller can tell which it was.
      const unseen = (await refusal(place.store.create('Energy​.op', bytes('x')))) as Error;
      expect(unseen.message).toContain('a character that cannot be seen or that turns the text around, such as a zero-width space or a right-to-left override');
      expect(unseen.message).toContain('a space at its start or just before .op');
      expect(await place.names()).toEqual(['Energy.op']);
    });
  });
}
