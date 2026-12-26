import { describe, expect, it, vi } from 'vitest';
import { contentHash } from '../../../../src/addons/drive-link/drive';
import type { DriveFile, Fetch } from '../../../../src/addons/drive-link/drive';
import { keepToken } from '../../../../src/addons/drive-link/kept';
import type { Given } from '../../../../src/addons/drive-link/given';
import { PickerError } from '../../../../src/addons/drive-link/choosing';
import { LessonInDrive } from '../../../../src/addons/drive-link/lesson-in-drive';
import { newFileInDrive } from '../../../../src/addons/drive-link/saving-new';
import { startInDrive } from '../../../../src/addons/drive-link/starting';
import { SAVE_AS, TRY_AGAIN, WHILE_ON, WORDS } from '../../../../src/addons/drive-link/telling';
import { fileNameFor } from '../../../../src/model';
import type { Elsewhere } from '../../../../src/ui/elsewhere';
import { firstWrongOf, seeds } from '../../saving/runs';
import { play } from '../../saving/world';
import type { Place, Step, WordsOnMaking } from '../../saving/world';
import { app, beforeTheWindowIsPlayed, stepFor } from '../../ui/window-app';
import type { AddonPlaces, Written } from '../../ui/window-app';
import { answer, fakeTab } from './stand-ins';
import type { Answer } from './stand-ins';

/**
 * The app's own saving with the Drive add-on's own keeping of a lesson in a Drive file (`LessonInDrive`),
 * played at random in the world the rule of saving is played in (`../../ui/window-app.ts`, which says what is
 * real there and what stands in). Here a Drive of the test's own is behind the add-on. A file is a new thing
 * each time it is opened, as a handle is, and what makes it one place is the add-on's code.
 */

vi.mock('../../../../src/storage/autosave', async () => ({ Autosave: (await import('../../ui/this-mac')).Autosave }));
vi.mock('../../../../src/model/blank', async (own) => (await import('../../ui/this-mac')).marked(await own()));
beforeTheWindowIsPlayed();

/** What the teacher calls each new file, and the folder they choose for it. Drive gives the file the world's name for it, by which the two are told apart. */
const TYPED = 'Typed';
const FOLDER = 'Science';

function inDrive(written: Written): AddonPlaces {
  // ---- Google Drive: its files, by ID, and what it answers the add-on ----
  const driveFiles = new Map<string, { key: string; revision: number; sha256: string | null }>();
  const idFor = (key: string): string => key.replace(/[^A-Za-z0-9]/g, '-');
  const driveFile = (key: string): DriveFile => {
    const id = idFor(key);
    if (!driveFiles.has(id)) driveFiles.set(id, { key, revision: 1, sha256: null });
    const { revision, sha256 } = driveFiles.get(id)!;
    return { id, name: `${key}.op`, mimeType: 'application/octet-stream', revision: `rev-${revision}`, canEdit: true, trashed: false, sha256 };
  };
  const driveSays = (key: string): Answer => {
    const { id, name, mimeType, revision, sha256 } = driveFile(key);
    return answer(200, { id, name, mimeType, headRevisionId: revision, sha256Checksum: sha256 });
  };
  /** The place the file that is next made is to be in the world's own terms, and the files being made, by ID. */
  let begunIn: ({ as: string } & Place) | null = null;
  const beingMade = new Map<string, { as: string } & Place>();
  /** Drive takes a file when the world says the write has ended, and is not reached at all when the world says it failed. */
  const drive: Fetch = async (url, init) => {
    if (url.includes('/generateIds?')) {
      const id = idFor(begunIn!.as);
      beingMade.set(id, begunIn!);
      return answer(200, { ids: [id] });
    }
    // No folder has a file of the name: what is asked when one has is held by the add-on's own tests.
    if (new URL(url).searchParams.has('q')) return answer(200, { files: [] });
    if (init?.method === 'POST') {
      const { id } = JSON.parse(new TextDecoder().decode(init.body)) as { id: string };
      return answer(200, {}, { Location: `https://upload.example/${id}` });
    }
    const madeAs = beingMade.get(/\/(Drive-[A-Za-z0-9-]+)(\?|$)/.exec(url)![1]!);
    if (madeAs) {
      // Asked about when its making was not answered: the world said it failed, so there is none.
      if (init?.method === undefined) return answer(404);
      const bytes = init.body as Uint8Array;
      const heard = await written(madeAs, bytes);
      beingMade.delete(idFor(madeAs.as));
      driveFile(madeAs.as);
      driveFiles.get(idFor(madeAs.as))!.sha256 = await contentHash(bytes);
      if (heard === 'lost') throw new Error('The answer was lost.');
      return driveSays(madeAs.as);
    }
    const { key } = driveFiles.get(/\/(Drive-[A-Za-z0-9-]+)(\?|$)/.exec(url)![1]!)!;
    if (init?.method === undefined) return driveSays(key);
    if (init.method === 'PATCH') return answer(200, {}, { Location: `https://upload.example/${idFor(key)}` });
    const bytes = init.body as Uint8Array;
    await written(key, bytes);
    Object.assign(driveFiles.get(idFor(key))!, { revision: driveFiles.get(idFor(key))!.revision + 1, sha256: await contentHash(bytes) });
    return driveSays(key);
  };


  /** The add-on's keeping of a lesson in a Drive file, for the page as it is loaded now. */
  let lessonInDrive!: LessonInDrive;
  let given!: Given;
  const placeNamed = (name: string): Elsewhere => ({ name }) as Elsewhere;
  const made = (as: string, folder?: string): WordsOnMaking['made'] => (how) => {
    const place = placeNamed(`${as}.op`);
    return (how === 'not-kept' ? WORDS.madeNotKept(place, folder) : how === 'as-it-was' ? WORDS.savedAsSent(place, folder) : WORDS.saved(place, folder)).text;
  };
  return {
    load: ({ session, keepLesson }) => {
      // Signed in, and answering OK to whatever the add-on asks: what it asks, and when, is held by its own tests.
      const tab = Object.assign(fakeTab(), { confirm: () => true });
      keepToken(tab, 'a-token', 3600);
      const choosing = { chooseLesson: async () => null, chooseFolder: async () => null };
      given = { session, keepLesson, beginNewLesson: async () => {}, addFileMenuItem: () => () => {}, tab, drive, choosing, stopped: () => false };
      lessonInDrive = new LessonInDrive(given);
    },
    // Each time, the file as Drive now has it: that it is the one place is the add-on's to see to.
    placeCalled: (key) => lessonInDrive.keptIn(driveFile(key)),
    takeUp: () => lessonInDrive.takeUp(),
    letGo: () => lessonInDrive.letGo(),
    wordsOnLettingGo: (key) => WORDS.keptNoLonger(key).text,
    keepNew: (ask) => async () => {
      const tab = Object.assign(given.tab, { ask: () => TYPED });
      const chooseFolder = async (): Promise<{ id: string; name: string } | null> => {
        // Google's window that cannot be shown is told in the add-on's words, which here are the world's.
        const to = await ask().catch((error: Error) => Promise.reject(new PickerError(error.message)));
        begunIn = to;
        return to && { id: 'a-folder', name: FOLDER };
      };
      return newFileInDrive(Object.assign(given, { tab, choosing: { ...given.choosing, chooseFolder } }), lessonInDrive)();
    },
    wordsOnSavingNew: (as) => ({
      underWay: `Saving “${TYPED}.op” to Google Drive…`,
      made: made(as, FOLDER),
      failed: [`“${TYPED}.op” could not be saved to Google Drive: Google Drive could not be reached.`, SAVE_AS],
    }),
    startNew: (begin, to) => {
      begunIn = to;
      const tab = Object.assign(given.tab, { ask: () => to.as });
      return startInDrive(Object.assign(given, { beginNewLesson: begin, tab }), lessonInDrive, { id: 'a-folder' }, false);
    },
    wordsOnStarting: (as) => ({
      underWay: `Making “${fileNameFor(as)}” in Google Drive…`,
      made: made(as),
      failed: [`“${fileNameFor(as)}” could not be made in Google Drive: Google Drive could not be reached.`, TRY_AGAIN, true],
    }),
    wordsOnComingBack: (key) => WORDS.leftBehind(placeNamed(`${key}.op`)).text,
    onceGone: SAVE_AS,
    sayerGone: () => given.session.noLongerThere(WHILE_ON),
    wordsOfFailure: (key) => [`“${key}.op” may not have been saved to Google Drive: Google Drive could not be reached.`, SAVE_AS],
  };
}

describe('the app’s own saving with the Drive add-on, played at random in the world the rule of saving is played in', () => {
  const playedFrom = seeds();

  it('keeps the contract through two thousand runs, with the Drive add-on’s own keeping of a lesson in a Drive file, which is a new thing each time it is opened', async () => {
    expect(await firstWrongOf(playedFrom, 2000, (steps) => play(steps, app(true, inDrive)), stepFor(true, false))).toBeNull();
  }, 120_000 * playedFrom.length);

  it('keeps it through: a Drive file opened as a lesson while the lesson before is still being sent to it, and saved: the two saves follow one another', async () => {
    const steps: Step[] = [{ a: 'open', kept: 2, saved: true }, { a: 'edit' }, { a: 'save' }, { a: 'open', kept: 2, saved: true }, { a: 'edit' }, { a: 'save' }, { a: 'end', which: 0, worked: true }, { a: 'end', which: 0, worked: true }];
    expect(await play(steps, app(true, inDrive))).toBeNull();
  });

  it('keeps it through: Save to Drive, and the add-on turned off while the lesson is sent: what is said of that is still said once the save has landed', async () => {
    const steps: Step[] = [{ a: 'open', kept: 2, saved: true }, { a: 'edit' }, { a: 'save' }, { a: 'let-go' }, { a: 'end', which: 0, worked: true }];
    expect(await play(steps, app(true, inDrive))).toBeNull();
  });
});
