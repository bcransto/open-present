import { describe, expect, it, vi } from 'vitest';
import { folderToStartIn, keepThen, keepToken, keptToken, newIn, takeThen } from '../../../../src/addons/drive-link/kept';
import { LessonInDrive } from '../../../../src/addons/drive-link/lesson-in-drive';
import { startInDrive } from '../../../../src/addons/drive-link/starting';
import { WHILE_ON } from '../../../../src/addons/drive-link/telling';
import { answer, driveSaying, fileKept, given } from './stand-ins';
import type { Answer, Asked, FakeGiven } from './stand-ins';

/**
 * Drive's New > OpenPresent: what the teacher is asked, what Drive is sent, and what is said when the lesson
 * could not be made. That the lesson in the window is asked about and left first is the app's
 * (`tests/unit/ui/new-lesson.test.ts`), and that the lesson is kept in the file is the rule of saving's.
 */

const SAVE_AS = 'File > Save As keeps the lesson in this window on this Mac.';
const file = { id: 'new-id', name: 'Plants.op', mimeType: 'application/octet-stream', headRevisionId: 'rev-1' };
const ids = (): Answer => answer(200, { ids: ['new-id'] });
const where = (): Answer => answer(200, {}, { Location: 'https://www.googleapis.com/upload/there' });

const FOLDER = { id: 'folder-1' };
/** Said as Drive is asked whether the folder has the name, and again as the new lesson, which is in the window by then, is sent. */
const MAKING = 'Making “Plants.op” in Google Drive…';

interface Started {
  all: FakeGiven;
  asked: Asked[];
  start(justSignedIn?: boolean): Promise<void>;
}

/** A window signed in, with nothing in it, whose teacher types “Plants”. The folder has no file of that name unless it is said to. */
function signedIn(answers: (Answer | Error)[], has = false): Started {
  const drive = driveSaying(...answers);
  const all: FakeGiven = given(async (url, init) => (new URL(url).searchParams.has('q') ? answer(200, { files: has ? [{ id: 'other' }] : [] }) : drive.fetch(url, init)));
  Object.assign(all.session, { name: 'The last lesson', isDirty: false });
  keepToken(all.tab, 'a-token', 3600);
  all.tab.answers.push('Plants');
  const lesson = new LessonInDrive(all);
  return { all, asked: drive.asked, start: async (justSignedIn = false) => (await startInDrive(all, lesson, FOLDER, justSignedIn), all.session.saving) };
}

describe('a new lesson begun from Google Drive', () => {
  it('is named first, and is a file in that folder from the first, made with an ID Drive gave', async () => {
    const { all, asked, start } = signedIn([ids(), where(), answer(200, file)]);
    const ask = vi.spyOn(all.tab, 'ask');
    await start();
    expect(ask.mock.calls).toEqual([['Name the new lesson:', 'Untitled Lesson']]);
    expect(all.tab.questions).toEqual(['Name the new lesson:']);
    expect(asked[0]!.url).toContain('/files/generateIds?count=1&space=drive&type=files');
    expect(JSON.parse(new TextDecoder().decode(asked[1]!.body))).toEqual({ id: 'new-id', name: 'Plants.op', parents: ['folder-1'] });
    expect(fileKept(all)).toMatchObject({ id: 'new-id' });
    expect(all.tab.at.search).toBe('?drive_id=new-id');
    expect(all.session.notices).toEqual([MAKING, MAKING, '“Plants.op” is saved in Google Drive.']);
  });

  it('with Cancel at its name, or at the question of a second lesson of that name, is not begun, and Drive is sent nothing', async () => {
    const unnamed = signedIn([]);
    unnamed.all.tab.answers.length = 0;
    await unnamed.start();
    const second = signedIn([], true);
    second.all.tab.answers.push(false);
    await second.start();
    expect(second.all.tab.questions).toEqual(['Name the new lesson:', 'This folder already has a lesson of that name. Make another?']);
    for (const { all, asked } of [unnamed, second]) expect([all.begun, asked]).toEqual([[null], []]);
    // Drive was asked whether the folder has the name, and the teacher was told so meanwhile, and is told it no longer.
    expect([unnamed.all.session.notices, second.all.session.notices, second.all.session.gone]).toEqual([[], [MAKING], [WHILE_ON]]);
    // With nothing said, nothing is taken back: what the add-on said before of the last lesson is so still.
    expect(unnamed.all.session.gone).toEqual([]);
  });

  it('with no sign-in goes to Google before anything is asked, to be begun in that folder when the page is back', async () => {
    const { all, start } = signedIn([]);
    all.tab.holds.clear();
    await start();
    expect([all.tab.left.length, all.tab.questions, all.begun]).toEqual([1, [], []]);
    expect(folderToStartIn(takeThen(all.tab))).toEqual(FOLDER);
  });

  it('whose sign-in has run out by then goes to Google to begin again; with something done in it meanwhile, it is kept, to be saved when the page is back', async () => {
    const untouched = signedIn([answer(401)]);
    void untouched.start();
    await vi.waitFor(() => expect(untouched.all.tab.left).toHaveLength(1));
    expect(folderToStartIn(takeThen(untouched.all.tab))).toEqual(FOLDER);

    const touched = signedIn([answer(401)]);
    const { showNotice } = touched.all.session;
    touched.all.session.showNotice = (...said) => ((touched.all.session.typing = true), showNotice(...said));
    void touched.start();
    await vi.waitFor(() => expect(touched.all.tab.left).toHaveLength(1));
    expect(takeThen(touched.all.tab)).toBe('save');
    expect(touched.all.held).toBe(1);
  });

  it('whose sign-in is just had, and Drive will not take, is said not to have been made, and the page does not go to Google again', async () => {
    const { all, start } = signedIn([answer(401)]);
    await start(true);
    expect(all.tab.left).toEqual([]);
    expect(keptToken(all.tab)).toBeNull();
    expect(all.session.notices.at(-1)).toBe(`“Plants.op” could not be made in Google Drive: Google signed you in, but Drive would not take it. Choose File > Save to try again. ${SAVE_AS}`);
  });

  it('in a folder Google Drive will not let the app use, is said not to have been made, with the way that lets it', async () => {
    const { all, start } = signedIn([ids(), answer(404)]);
    await start();
    expect(all.session.notices.at(-1)).toBe(`“Plants.op” could not be made: Google Drive will not let OpenPresent use that folder. Choose File > Save, and choose the folder in Google’s window. ${SAVE_AS}`);
    expect(all.session.elsewhere).toBeNull();
  });

  it('that Drive cannot be reached for at all, or refuses in its own words, is said not to have been made, in those words', async () => {
    const unreached = signedIn([new Error('offline')]);
    await unreached.start();
    expect(unreached.asked).toHaveLength(1);
    expect(unreached.all.session.notices.at(-1)).toContain('“Plants.op” could not be made in Google Drive: Google Drive could not be reached.');
    const refused = signedIn([ids(), answer(403, { error: { message: 'The storage quota has been exceeded.' } }), answer(404)]);
    await refused.start();
    expect(refused.all.session.notices.at(-1)).toContain('“Plants.op” could not be made in Google Drive: The storage quota has been exceeded.');
  });

  it('whose making was not answered, but was done, is that file’s: Drive is asked by the ID, and it is not made again', async () => {
    const { all, asked, start } = signedIn([ids(), where(), new Error('the answer was lost'), answer(200, file)]);
    await start();
    expect(asked.at(-1)!.url).toContain('/files/new-id?');
    expect(asked.filter((each) => each.method === 'POST')).toHaveLength(1);
    expect(fileKept(all)).toMatchObject({ id: 'new-id' });
    expect(all.session.notices.at(-1)).toBe('“Plants.op” is saved in Google Drive.');
  });

  it('whose making was not answered, and Drive will not say, is said to be not known, and is kept nowhere', async () => {
    const { all, start } = signedIn([ids(), where(), new Error('the answer was lost'), new Error('offline')]);
    await start();
    expect(all.session.notices.at(-1)).toBe(`Google Drive did not say whether “Plants.op” was made. Look for it in the folder in Google Drive. If it is not there, choose File > Save. ${SAVE_AS}`);
    expect(all.session.elsewhere).toBeNull();
  });

  it('with the add-on turned off while the file is made, is not kept there, and the file is said to be in Drive', async () => {
    const { all, start } = signedIn([ids(), where(), answer(200, file)]);
    const { showNotice } = all.session;
    all.session.showNotice = (...said) => ((all.off = all.session.notices.length > 0), showNotice(...said));
    await start();
    expect(all.session.elsewhere).toBeNull();
    expect(all.tab.at.search).toBe('');
    expect(all.session.notices.at(-1)).toBe('“Plants.op” is in Google Drive, as it was when it was sent. The lesson in this window is not kept there.');
  });

  it('with the add-on turned off while the file is not made, is said not to have been, with only what can be done then; while it is on, its advice goes with it', async () => {
    for (const off of [true, false]) {
      const { all, start } = signedIn([ids(), answer(404)]);
      const { showNotice } = all.session;
      all.session.showNotice = (...said) => ((all.off = off && all.session.notices.length > 0), showNotice(...said));
      await start();
      const said = '“Plants.op” could not be made: Google Drive will not let OpenPresent use that folder.';
      expect(all.session.notices.at(-1)).toBe(off ? `${said} ${SAVE_AS}` : `${said} Choose File > Save, and choose the folder in Google’s window. ${SAVE_AS}`);
      expect(all.session.noticesBy.at(-1)).toBe(off ? null : WHILE_ON);
    }
  });
});

describe('the folder a new lesson is to be begun in, kept for the page that comes back from Google', () => {
  it('is read back only as a folder’s ID, and is no folder for anything else that was asked for', () => {
    const { all } = signedIn([]);
    keepThen(all.tab, newIn(FOLDER));
    expect(folderToStartIn(takeThen(all.tab))).toEqual(FOLDER);
    expect(takeThen(all.tab)).toBeNull();
    keepThen(all.tab, newIn({ id: "x' or '" }));
    expect(folderToStartIn(takeThen(all.tab))).toBeNull();
    keepThen(all.tab, newIn({ id: 'folder-1', key: '0-a_Key' }));
    expect(folderToStartIn(takeThen(all.tab))).toEqual({ id: 'folder-1', key: '0-a_Key' });
    expect(folderToStartIn('save')).toBeNull();
    expect(folderToStartIn(null)).toBeNull();
  });
});
